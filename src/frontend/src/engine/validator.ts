import type {
  DataHealthClass,
  DataTruth,
  KlineBar,
  MarketTruth,
  PerTimeframeFreshness,
  RawSymbolData,
} from "../types";

// ─── Freshness thresholds ─────────────────────────────────────────────────────

export const FRESHNESS_THRESHOLDS: Record<"15m" | "5m" | "1m", number> = {
  "15m": 20 * 60 * 1_000, // 20 minutes
  "5m": 8 * 60 * 1_000, //  8 minutes
  "1m": 3 * 60 * 1_000, //  3 minutes
};

// ─── Kline validation ─────────────────────────────────────────────────────────

export function validateKlines(
  klines: KlineBar[],
  _expectedInterval: "15m" | "5m" | "1m",
): boolean {
  return klines.length >= 10;
}

// ─── Per-timeframe freshness ──────────────────────────────────────────────────

export function computeFreshness(
  lastFetchAt: number | null,
  interval: "15m" | "5m" | "1m",
): PerTimeframeFreshness {
  if (lastFetchAt === null) {
    return {
      isFresh: false,
      lastUpdatedAt: 0,
      ageMs: Number.POSITIVE_INFINITY,
    };
  }

  const ageMs = Date.now() - lastFetchAt;
  const threshold = FRESHNESS_THRESHOLDS[interval];

  return {
    isFresh: ageMs <= threshold,
    lastUpdatedAt: lastFetchAt,
    ageMs,
  };
}

// ─── Data health class ────────────────────────────────────────────────────────

export function resolveDataHealthClass(raw: RawSymbolData): DataHealthClass {
  const has15m = raw.klines15m.length >= 10;
  const has5m = raw.klines5m.length >= 10;
  const has1m = raw.klines1m.length >= 10;

  // Bootstrapping: any timeframe below minimum
  if (!has15m || !has5m || !has1m) {
    return "DATA_BOOTSTRAPPING";
  }

  // Hard failure: repeated failures and no usable data at all
  if (
    raw.failureCount >= 3 &&
    raw.klines15m.length === 0 &&
    raw.klines5m.length === 0 &&
    raw.klines1m.length === 0
  ) {
    return "FETCH_FAILED";
  }

  const f15 = computeFreshness(raw.fetchedAt15m, "15m");
  const f5 = computeFreshness(raw.fetchedAt5m, "5m");
  const f1 = computeFreshness(raw.fetchedAt1m, "1m");

  // All fresh
  if (f15.isFresh && f5.isFresh && f1.isFresh) {
    return "DATA_READY";
  }

  // Any timeframe stale by >2x threshold with data present
  const staleBy2x =
    (!f15.isFresh && f15.ageMs > FRESHNESS_THRESHOLDS["15m"] * 2 && has15m) ||
    (!f5.isFresh && f5.ageMs > FRESHNESS_THRESHOLDS["5m"] * 2 && has5m) ||
    (!f1.isFresh && f1.ageMs > FRESHNESS_THRESHOLDS["1m"] * 2 && has1m);

  if (staleBy2x) {
    if (raw.failureCount >= 1) return "DATA_DEGRADED";
    return "DATA_STALE";
  }

  // Failures with stale data
  if (raw.failureCount >= 1 && (!f15.isFresh || !f5.isFresh || !f1.isFresh)) {
    return "DATA_DEGRADED";
  }

  // Data present but not all timeframes fresh
  return "DATA_PARTIAL";
}

// ─── DataTruth resolver ───────────────────────────────────────────────────────

export function resolveDataTruth(raw: RawSymbolData): DataTruth {
  const dataHealthClass = resolveDataHealthClass(raw);

  const f15 = computeFreshness(raw.fetchedAt15m, "15m");
  const f5 = computeFreshness(raw.fetchedAt5m, "5m");
  const f1 = computeFreshness(raw.fetchedAt1m, "1m");

  const staleReasons: string[] = [];
  if (!f15.isFresh && raw.fetchedAt15m !== null) staleReasons.push("15m stale");
  if (!f5.isFresh && raw.fetchedAt5m !== null) staleReasons.push("5m stale");
  if (!f1.isFresh && raw.fetchedAt1m !== null) staleReasons.push("1m stale");
  if (raw.failureCount > 0)
    staleReasons.push(`${raw.failureCount} fetch failure(s)`);

  const staleReason = staleReasons.length > 0 ? staleReasons.join("; ") : null;

  let fetchHealthState: "healthy" | "degraded" | "failed";
  if (raw.failureCount === 0) {
    fetchHealthState = "healthy";
  } else if (raw.failureCount <= 2) {
    fetchHealthState = "degraded";
  } else {
    fetchHealthState = "failed";
  }

  const isDegraded: boolean =
    dataHealthClass === "DATA_STALE" ||
    dataHealthClass === "FETCH_FAILED" ||
    dataHealthClass === "DATA_DEGRADED";

  return {
    dataHealthClass,
    staleReason,
    fetchHealthState,
    isBootstrapping: raw.klines15m.length < 10,
    isDegraded,
    fetchFailureCount: raw.failureCount,
  };
}

// ─── MarketTruth resolver ─────────────────────────────────────────────────────

export function resolveMarketTruth(raw: RawSymbolData): MarketTruth {
  // Most recent successful fetch across all timeframes
  const fetchTimes = [
    raw.fetchedAt15m,
    raw.fetchedAt5m,
    raw.fetchedAt1m,
  ].filter((t): t is number => t !== null);
  const lastSuccessfulFetchAt =
    fetchTimes.length > 0 ? Math.max(...fetchTimes) : null;

  return {
    lastPrice: raw.ticker24h?.lastPrice ?? 0,
    priceChangePercent: raw.ticker24h?.priceChangePercent ?? 0,
    lastSuccessfulFetchAt,
    lastFailedFetchAt: raw.lastFailedAt,
    freshness15m: computeFreshness(raw.fetchedAt15m, "15m"),
    freshness5m: computeFreshness(raw.fetchedAt5m, "5m"),
    freshness1m: computeFreshness(raw.fetchedAt1m, "1m"),
  };
}
