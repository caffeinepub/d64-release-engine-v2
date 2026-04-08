import { ALL_SYMBOLS, getSymbolTier } from "../data/symbolUniverse";
import { useCanonicalStore } from "../store/canonicalStore";
import { useDiagnosticsStore } from "../store/diagnosticsStore";
import type {
  RawSymbolData,
  SymbolId,
  SymbolTier,
  TierRuntimeMetrics,
} from "../types";
import {
  fetchKlines,
  fetchTicker24h,
  validateSymbolsAgainstExchangeInfo,
} from "./binanceClient";
import { recomputeRanking, shouldRecomputeRanking } from "./rankingEngine";
import { computePreScoredData } from "./scoringEngine";
import { resolveCanonicalSnapshot } from "./snapshotResolver";

// ─── Tier cadences ────────────────────────────────────────────────────────────

const TIER_CADENCE_MS: Record<SymbolTier, number> = {
  CRITICAL: 15_000,
  HOT: 30_000,
  WARM: 60_000,
  COLD: 120_000,
};

// ─── Module-level state ───────────────────────────────────────────────────────

let validatedUniverse: SymbolId[] = [];
const activeIntervals: Map<
  SymbolTier,
  ReturnType<typeof setInterval>
> = new Map();
const lastCycleStartMs: Map<SymbolTier, number> = new Map();
const cycleRunning: Map<SymbolTier, boolean> = new Map();
let globalCycleId = 0;

// Raw data cache for symbols (persists last-good across failures)
const rawDataCache: Map<SymbolId, RawSymbolData> = new Map();

// ─── Raw data initializer ─────────────────────────────────────────────────────

function getOrCreateRawData(symbol: SymbolId): RawSymbolData {
  const existing = rawDataCache.get(symbol);
  if (existing) return existing;

  const fresh: RawSymbolData = {
    symbol,
    klines15m: [],
    klines5m: [],
    klines1m: [],
    ticker24h: null,
    fetchedAt15m: null,
    fetchedAt5m: null,
    fetchedAt1m: null,
    failureCount: 0,
    lastFailedAt: null,
    isBootstrapping: true,
  };
  rawDataCache.set(symbol, fresh);
  return fresh;
}

// ─── Symbol data fetcher ──────────────────────────────────────────────────────

async function fetchSymbolData(symbol: SymbolId): Promise<void> {
  const now = Date.now();
  const prev = getOrCreateRawData(symbol);
  const diag = useDiagnosticsStore.getState();
  const store = useCanonicalStore.getState();

  try {
    // Fetch all timeframes concurrently; each fetchKlines/fetchTicker24h already
    // uses the internal concurrency limiter — no outer wrapper needed here.
    // Capture per-timeframe timestamps independently after each fetch resolves.
    const [
      [klines15m, fetchedAt15m],
      [klines5m, fetchedAt5m],
      [klines1m, fetchedAt1m],
      ticker24h,
    ] = await Promise.all([
      fetchKlines(symbol, "15m", 100).then(
        (k) => [k, Date.now()] as [typeof k, number],
      ),
      fetchKlines(symbol, "5m", 100).then(
        (k) => [k, Date.now()] as [typeof k, number],
      ),
      fetchKlines(symbol, "1m", 60).then(
        (k) => [k, Date.now()] as [typeof k, number],
      ),
      fetchTicker24h(symbol),
    ]);

    const raw: RawSymbolData = {
      symbol,
      klines15m,
      klines5m,
      klines1m,
      ticker24h: ticker24h ?? prev.ticker24h,
      fetchedAt15m,
      fetchedAt5m,
      fetchedAt1m,
      failureCount: 0, // successful fetch resets failure count
      lastFailedAt: prev.lastFailedAt,
      isBootstrapping:
        klines15m.length < 10 || klines5m.length < 10 || klines1m.length < 10,
    };

    rawDataCache.set(symbol, raw);
    store.setRawData(symbol, raw);

    // Update fetch health diagnostics
    const current = useDiagnosticsStore.getState().fetchHealth;
    const newHealthy = current.healthyFetchCount + 1;
    const total = newHealthy + current.failedFetchCount;
    diag.updateFetchHealth({
      healthyFetchCount: newHealthy,
      healthPercent: Math.round((newHealthy / total) * 100),
      recoveryStatus: current.failedFetchCount === 0 ? "healthy" : "recovering",
    });

    // Wire real scoring engine — no stub
    const preScoredData = computePreScoredData(raw);
    const snapshot = resolveCanonicalSnapshot(
      raw,
      preScoredData,
      globalCycleId,
    );
    store.setSnapshot(snapshot);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);

    // Preserve last good raw data, increment failure count
    const updated: RawSymbolData = {
      ...prev,
      failureCount: prev.failureCount + 1,
      lastFailedAt: now,
    };
    rawDataCache.set(symbol, updated);
    store.setRawData(symbol, updated);

    // Update fetch health diagnostics
    const current = useDiagnosticsStore.getState().fetchHealth;
    const newFailed = current.failedFetchCount + 1;
    const total = current.healthyFetchCount + newFailed;
    const healthPercent = Math.round((current.healthyFetchCount / total) * 100);

    diag.updateFetchHealth({
      failedFetchCount: newFailed,
      lastFailure: { symbol, at: now, reason },
      healthPercent,
      recoveryStatus: healthPercent < 50 ? "degraded" : "recovering",
    });

    diag.addErrorLog({
      type: "FETCH_FAILURE",
      symbol,
      at: now,
      reason,
      count: updated.failureCount,
    });

    console.warn(
      `[Scheduler] fetchSymbolData failed symbol=${symbol} attempt=${updated.failureCount} reason=${reason}`,
    );
  }
}

// ─── Diagnostics updater ──────────────────────────────────────────────────────

function updateDiagnosticsAfterCycle(
  tier: SymbolTier,
  startMs: number,
  endMs: number,
  symbols: SymbolId[],
): void {
  const diag = useDiagnosticsStore.getState();
  const elapsedMs = endMs - startMs;
  const prev = diag.tierRuntime.find((t) => t.tier === tier);
  const prevActual = prev?.actualCadenceMs ?? 0;

  // Running average of compute time (simple EMA-ish)
  const prevAvg = prev?.avgComputeMs ?? 0;
  const newAvg =
    prevAvg === 0 ? elapsedMs : Math.round(prevAvg * 0.7 + elapsedMs * 0.3);

  const updated = diag.tierRuntime.map((t): TierRuntimeMetrics => {
    if (t.tier !== tier) return t;
    return {
      ...t,
      actualCadenceMs:
        prevActual > 0
          ? Math.round(
              prevActual * 0.7 +
                (startMs - (lastCycleStartMs.get(tier) ?? startMs)) * 0.3,
            )
          : TIER_CADENCE_MS[tier],
      avgComputeMs: newAvg,
      cycleBacklog: symbols.length,
    };
  });

  diag.updateTierRuntime(updated);
}

// ─── Tier cycle runner ────────────────────────────────────────────────────────

async function runTierCycle(tier: SymbolTier): Promise<void> {
  if (cycleRunning.get(tier)) {
    // Previous cycle still running — record skipped
    const diag = useDiagnosticsStore.getState();
    const updated = diag.tierRuntime.map((t): TierRuntimeMetrics => {
      if (t.tier !== tier) return t;
      return { ...t, skippedCycles: t.skippedCycles + 1 };
    });
    diag.updateTierRuntime(updated);
    return;
  }

  const startMs = Date.now();
  lastCycleStartMs.set(tier, startMs);
  cycleRunning.set(tier, true);
  globalCycleId++;

  const symbols = validatedUniverse.filter((s) => getSymbolTier(s) === tier);

  try {
    await Promise.all(symbols.map((s) => fetchSymbolData(s)));
  } finally {
    const endMs = Date.now();
    cycleRunning.set(tier, false);
    updateDiagnosticsAfterCycle(tier, startMs, endMs, symbols);
    useCanonicalStore.getState().incrementCycle();
    // Recompute ranking only when meaningful changes detected, or always on first run
    if (shouldRecomputeRanking()) {
      recomputeRanking();
    }
  }
}

// ─── Engine start/stop ────────────────────────────────────────────────────────

export async function startEngine(): Promise<void> {
  if (activeIntervals.size > 0) {
    console.warn("[Scheduler] Engine already running — skipping start");
    return;
  }

  console.info(
    "[Scheduler] Starting — validating symbol universe against Binance exchangeInfo...",
  );

  // Validate all symbols against Binance exchangeInfo on startup
  validatedUniverse = await validateSymbolsAgainstExchangeInfo(ALL_SYMBOLS);

  console.info(
    `[Scheduler] Validated universe: ${validatedUniverse.length} / ${ALL_SYMBOLS.length} symbols`,
  );

  const tiers: SymbolTier[] = ["CRITICAL", "HOT", "WARM", "COLD"];

  for (const tier of tiers) {
    const cadence = TIER_CADENCE_MS[tier];

    // Run first cycle immediately on startup
    runTierCycle(tier).catch((err) => {
      console.error(`[Scheduler] Initial cycle failed tier=${tier}`, err);
    });

    const id = setInterval(() => {
      runTierCycle(tier).catch((err) => {
        console.error(`[Scheduler] Cycle failed tier=${tier}`, err);
      });
    }, cadence);

    activeIntervals.set(tier, id);
    console.info(
      `[Scheduler] Started tier=${tier} cadence=${cadence}ms symbols=${validatedUniverse.filter((s) => getSymbolTier(s) === tier).length}`,
    );
  }
}

export function stopEngine(): void {
  for (const [tier, id] of activeIntervals.entries()) {
    clearInterval(id);
    console.info(`[Scheduler] Stopped tier=${tier}`);
  }
  activeIntervals.clear();
}
