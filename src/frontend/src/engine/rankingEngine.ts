/**
 * Ranking Engine
 * Resolves Top 5 release candidates from canonical snapshots with hysteresis,
 * deterministic tie-breaking, and real radar event emission.
 *
 * Board reorders only on completed-cycle canonical ranking changes.
 * Selected symbol fast path does NOT call this — it is a separate channel.
 */

import { useCanonicalStore } from "../store/canonicalStore";
import { useDiagnosticsStore } from "../store/diagnosticsStore";
import { useRankingStore } from "../store/rankingStore";
import type {
  CanonicalSymbolSnapshot,
  DataHealthClass,
  RankingState,
  ReleaseLifecycleState,
  SymbolId,
} from "../types";
import { emitRadarEvent, recordNoChangeCycle } from "./radarEmitter";

// ─── Hysteresis config ────────────────────────────────────────────────────────

const MIN_HOLD_CYCLES = 4;
const UIAK_CHANGE_THRESHOLD = 3;
const TOP5_SIZE = 5;

// UIAK threshold bands for radar events
const UIAK_THRESHOLDS = [20, 35, 50, 65, 80];

// DataHealth classes eligible for ranking (stale penalized in UIAK but allowed)
const RANKABLE_HEALTH: Set<DataHealthClass> = new Set([
  "DATA_READY",
  "DATA_PARTIAL",
  "DATA_STALE",
]);

// States eligible for pressure candidates
const PRESSURE_STATES: Set<ReleaseLifecycleState> = new Set([
  "ACCUMULATING",
  "COMPRESSING",
  "BUILDING",
  "LOADED",
  "ARMED",
]);

// ─── Module-level state ───────────────────────────────────────────────────────

// Tracks how many completed cycles each current Top5 symbol has been held
const holdCounters: Map<SymbolId, number> = new Map();

// Previous Top 5 for comparison
let lastTop5: SymbolId[] = [];

// Tracks last known UIAK + state per symbol for change detection
const previousStates: Map<
  SymbolId,
  {
    state: ReleaseLifecycleState;
    uiak: number;
    blocker: string | null;
    dataHealthClass: DataHealthClass;
  }
> = new Map();

// UIAK at time of entry into Top5 (for eviction on large drop)
const uiakAtEntry: Map<SymbolId, number> = new Map();

let lastRecomputeAt = 0;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function crossedThreshold(prev: number, curr: number): number | null {
  for (const t of UIAK_THRESHOLDS) {
    if ((prev < t && curr >= t) || (prev >= t && curr < t)) return t;
  }
  return null;
}

// ─── Ranking sort comparator ──────────────────────────────────────────────────

function compareByRank(
  a: CanonicalSymbolSnapshot,
  b: CanonicalSymbolSnapshot,
): number {
  // Primary: UIAK descending
  const uiakDiff = b.scoring.uiak - a.scoring.uiak;
  if (Math.abs(uiakDiff) > 0.001) return uiakDiff;
  // Secondary: asymmetry descending
  const asymDiff =
    b.scoring.uiakComponents.asymmetry - a.scoring.uiakComponents.asymmetry;
  if (Math.abs(asymDiff) > 0.001) return asymDiff;
  // Tertiary: accumulationQuality descending
  return (
    b.scoring.uiakComponents.accumulationQuality -
    a.scoring.uiakComponents.accumulationQuality
  );
}

// ─── Eviction check ───────────────────────────────────────────────────────────

function mustEvict(
  symbol: SymbolId,
  snap: CanonicalSymbolSnapshot | undefined,
): boolean {
  if (!snap) return true;
  if (snap.engine.canonicalState === "INVALIDATED") return true;
  if (
    snap.data.dataHealthClass === "FETCH_FAILED" ||
    snap.data.dataHealthClass === "DATA_DEGRADED"
  )
    return true;
  if (!snap.engine.isRankingEligible) return true;
  const entryUIAK = uiakAtEntry.get(symbol) ?? snap.scoring.uiak;
  if (entryUIAK - snap.scoring.uiak > 15) return true;
  return false;
}

// ─── shouldRecomputeRanking ───────────────────────────────────────────────────

export function shouldRecomputeRanking(): boolean {
  if (lastRecomputeAt === 0) return true;

  const allSnaps = useCanonicalStore.getState().getAllSnapshots();

  for (const snap of allSnaps) {
    const prev = previousStates.get(snap.symbol);
    if (!prev) return true; // new symbol appeared

    if (Math.abs(snap.scoring.uiak - prev.uiak) > UIAK_CHANGE_THRESHOLD)
      return true;
    if (snap.data.dataHealthClass !== prev.dataHealthClass) return true;
    if (snap.engine.blocker !== prev.blocker) return true;
    if (snap.engine.isRankingEligible !== (prev.state !== "INVALIDATED"))
      return true;
    if (snap.presentation.lane !== snap.lane) return true; // shouldn't happen but guard
  }

  return false;
}

// ─── Main recompute ───────────────────────────────────────────────────────────

export function recomputeRanking(): void {
  const now = Date.now();
  const store = useCanonicalStore.getState();
  const rankStore = useRankingStore.getState();

  // ── 1. Get all release-lane eligible candidates ──
  const releaseSnaps = store
    .getReleaseSnapshots()
    .filter(
      (s) =>
        s.presentation.isBoardEligible &&
        RANKABLE_HEALTH.has(s.data.dataHealthClass),
    );

  // ── 2. Sort by rank ──
  const sorted = [...releaseSnaps].sort(compareByRank);

  // ── 3. Resolve Top 5 with hysteresis ──
  const currentTop5 = rankStore.top5;

  // Increment hold counters for existing Top5 members
  for (const sym of currentTop5) {
    holdCounters.set(sym, (holdCounters.get(sym) ?? 0) + 1);
  }

  // Build a map of snapshot by symbol for quick lookup
  const snapBySymbol = new Map(releaseSnaps.map((s) => [s.symbol, s]));

  // Force-evict any current Top5 member that must be evicted
  const evictable = new Set<SymbolId>();
  for (const sym of currentTop5) {
    if (mustEvict(sym, snapBySymbol.get(sym))) {
      evictable.add(sym);
    }
  }

  // Compute desired new Top 5 from sorted list
  const desiredTop5: SymbolId[] = [];
  for (const snap of sorted) {
    if (desiredTop5.length >= TOP5_SIZE) break;
    desiredTop5.push(snap.symbol);
  }

  // Apply hysteresis: protect current Top5 members with hold < MIN_HOLD_CYCLES
  // unless they are force-evicted or a genuinely stronger candidate displaces them
  const resultTop5: SymbolId[] = [];

  // Start with current Top5, minus force-evictions
  const surviving = currentTop5.filter((sym) => !evictable.has(sym));

  for (const sym of surviving) {
    if (resultTop5.length >= TOP5_SIZE) break;
    resultTop5.push(sym);
  }

  // Fill remaining slots from sorted list (candidates not already in resultTop5)
  for (const snap of sorted) {
    if (resultTop5.length >= TOP5_SIZE) break;
    if (resultTop5.includes(snap.symbol)) continue;

    // Check if this candidate would displace a surviving member below MIN_HOLD_CYCLES
    const currentMemberBeingDisplaced =
      resultTop5.length < surviving.length
        ? surviving[resultTop5.length]
        : null;

    if (currentMemberBeingDisplaced !== null) {
      const dispSnap = snapBySymbol.get(currentMemberBeingDisplaced);
      const dispUIAK = dispSnap?.scoring.uiak ?? 0;
      const candUIAK = snap.scoring.uiak;
      const holdCount = holdCounters.get(currentMemberBeingDisplaced) ?? 0;

      if (holdCount < MIN_HOLD_CYCLES && candUIAK - dispUIAK < 5) {
        // Keep current member — candidate not significantly better
        resultTop5.push(currentMemberBeingDisplaced);
        continue;
      }
    }

    resultTop5.push(snap.symbol);
  }

  // ── 4. Compute pressure candidates ──
  const top5Min =
    resultTop5.length > 0
      ? Math.min(
          ...resultTop5.map((sym) => snapBySymbol.get(sym)?.scoring.uiak ?? 0),
        )
      : 0;

  const pressureCandidates = store
    .getReleaseSnapshots()
    .filter(
      (s) =>
        !resultTop5.includes(s.symbol) &&
        s.engine.isDecisionEligible &&
        s.scoring.uiak >= 20 &&
        s.scoring.uiak <= top5Min &&
        PRESSURE_STATES.has(s.engine.canonicalState),
    )
    .sort(compareByRank)
    .slice(0, 15)
    .map((s) => s.symbol);

  // ── 5. Emit radar events ──
  let anyChange = false;

  // TOP5_ENTRY / TOP5_EXIT
  const prevSet = new Set(lastTop5);
  const nextSet = new Set(resultTop5);

  for (const sym of resultTop5) {
    if (!prevSet.has(sym)) {
      emitRadarEvent({
        symbol: sym,
        eventType: "TOP5_ENTRY",
        oldValue: null,
        newValue: sym,
      });
      anyChange = true;
    }
  }
  for (const sym of lastTop5) {
    if (!nextSet.has(sym)) {
      emitRadarEvent({
        symbol: sym,
        eventType: "TOP5_EXIT",
        oldValue: sym,
        newValue: null,
      });
      anyChange = true;
    }
  }

  // State transitions, UIAK crosses, blocker changes for all ranked snaps
  for (const snap of sorted.slice(0, TOP5_SIZE + 5)) {
    const prev = previousStates.get(snap.symbol);
    if (!prev) continue;

    if (snap.engine.canonicalState !== prev.state) {
      emitRadarEvent({
        symbol: snap.symbol,
        eventType: "STATE_TRANSITION",
        oldValue: prev.state,
        newValue: snap.engine.canonicalState,
      });
      anyChange = true;
    }

    const crossed = crossedThreshold(prev.uiak, snap.scoring.uiak);
    if (crossed !== null) {
      emitRadarEvent({
        symbol: snap.symbol,
        eventType: "UIAK_THRESHOLD_CROSS",
        oldValue: Math.round(prev.uiak),
        newValue: Math.round(snap.scoring.uiak),
      });
      anyChange = true;
    }

    if (snap.engine.blocker !== null && prev.blocker === null) {
      emitRadarEvent({
        symbol: snap.symbol,
        eventType: "BLOCKER_APPEARED",
        oldValue: null,
        newValue: snap.engine.blocker,
      });
      anyChange = true;
    } else if (snap.engine.blocker === null && prev.blocker !== null) {
      emitRadarEvent({
        symbol: snap.symbol,
        eventType: "BLOCKER_RESOLVED",
        oldValue: prev.blocker,
        newValue: null,
      });
      anyChange = true;
    }

    if (snap.data.dataHealthClass !== prev.dataHealthClass) {
      emitRadarEvent({
        symbol: snap.symbol,
        eventType: "DATA_HEALTH_CHANGE",
        oldValue: prev.dataHealthClass,
        newValue: snap.data.dataHealthClass,
      });
      anyChange = true;
    }
  }

  if (!anyChange) recordNoChangeCycle();

  // ── 6. Update ranking store ──
  const top5Changed = JSON.stringify(resultTop5) !== JSON.stringify(lastTop5);

  const newRankingState: RankingState = {
    top5: resultTop5,
    pressureCandidates,
    lastRecomputeAt: now,
    lastInvalidationReason: null,
    lastTop5ChangeAt: top5Changed ? now : rankStore.lastTop5ChangeAt,
    isBoardLive: true,
    cycleId: store.cycleId,
  };

  rankStore.updateRanking(newRankingState);

  // ── 7. Update diagnostics eligibility + freshness counts ──
  const allSnaps = store.getAllSnapshots();
  const diag = useDiagnosticsStore.getState();

  const eligibility = {
    tracked: allSnaps.length,
    discoveryOnly: 0,
    bootstrapping: allSnaps.filter((s) => s.data.isBootstrapping).length,
    partial: allSnaps.filter((s) => s.data.dataHealthClass === "DATA_PARTIAL")
      .length,
    ready: allSnaps.filter((s) => s.data.dataHealthClass === "DATA_READY")
      .length,
    decisionEligible: allSnaps.filter((s) => s.engine.isDecisionEligible)
      .length,
    rankingEligible: allSnaps.filter((s) => s.engine.isRankingEligible).length,
    actionable: allSnaps.filter((s) => s.engine.isActionable).length,
    excluded: allSnaps.filter(
      (s) =>
        s.engine.isInvalidated || s.data.dataHealthClass === "FETCH_FAILED",
    ).length,
  };
  diag.updateEligibilityCounts(eligibility);

  const freshness = {
    fresh15m: allSnaps.filter((s) => s.market.freshness15m.isFresh).length,
    stale15m: allSnaps.filter(
      (s) =>
        !s.market.freshness15m.isFresh &&
        s.market.freshness15m.lastUpdatedAt > 0,
    ).length,
    failed15m: allSnaps.filter((s) => s.market.freshness15m.lastUpdatedAt === 0)
      .length,
    fresh5m: allSnaps.filter((s) => s.market.freshness5m.isFresh).length,
    stale5m: allSnaps.filter(
      (s) =>
        !s.market.freshness5m.isFresh && s.market.freshness5m.lastUpdatedAt > 0,
    ).length,
    failed5m: allSnaps.filter((s) => s.market.freshness5m.lastUpdatedAt === 0)
      .length,
    fresh1m: allSnaps.filter((s) => s.market.freshness1m.isFresh).length,
    stale1m: allSnaps.filter(
      (s) =>
        !s.market.freshness1m.isFresh && s.market.freshness1m.lastUpdatedAt > 0,
    ).length,
    failed1m: allSnaps.filter((s) => s.market.freshness1m.lastUpdatedAt === 0)
      .length,
    top3Stale: allSnaps
      .filter((s) => s.data.staleReason !== null)
      .sort(
        (a, b) =>
          (b.market.freshness15m.ageMs ?? 0) -
          (a.market.freshness15m.ageMs ?? 0),
      )
      .slice(0, 3)
      .map((s) => ({
        symbol: s.symbol,
        reason: s.data.staleReason ?? "unknown",
        ageMs: s.market.freshness15m.ageMs,
      })),
  };
  diag.updateFreshnessCounts(freshness);

  // ── 8. Update module-level state ──
  lastTop5 = resultTop5;
  lastRecomputeAt = now;

  // Update previousStates for all release snapshots
  for (const snap of store.getReleaseSnapshots()) {
    previousStates.set(snap.symbol, {
      state: snap.engine.canonicalState,
      uiak: snap.scoring.uiak,
      blocker: snap.engine.blocker,
      dataHealthClass: snap.data.dataHealthClass,
    });
  }

  // Track UIAK at entry for new Top5 members
  for (const sym of resultTop5) {
    if (!uiakAtEntry.has(sym)) {
      uiakAtEntry.set(sym, snapBySymbol.get(sym)?.scoring.uiak ?? 0);
    }
  }
  // Clear UIAK-at-entry for symbols that left Top5
  for (const sym of lastTop5) {
    if (!nextSet.has(sym)) {
      uiakAtEntry.delete(sym);
      holdCounters.delete(sym);
    }
  }
}
