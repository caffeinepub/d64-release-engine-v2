export type SymbolId = string; // e.g. "BTCUSDT"

export type SymbolLane = "macro" | "release";

export type DataHealthClass =
  | "DATA_BOOTSTRAPPING"
  | "DATA_PARTIAL"
  | "DATA_READY"
  | "DATA_STALE"
  | "FETCH_FAILED"
  | "DATA_DEGRADED";

export type ReleaseLifecycleState =
  | "IDLE"
  | "BUILDING"
  | "COMPRESSING"
  | "ACCUMULATING"
  | "LOADED"
  | "ARMED"
  | "ENTRY_NOW"
  | "IGNITION"
  | "EXPANSION_ACTIVE"
  | "CONTINUATION_BUILD"
  | "SECONDARY_IGNITION"
  | "PARABOLIC"
  | "BLOW_OFF_RISK"
  | "EXHAUST_RISK"
  | "EXIT_PRESSURE"
  | "EXIT_NOW"
  | "INVALIDATED";

export type SimplifiedReadinessLabel =
  | "BUILDING"
  | "COMPRESSING"
  | "ACCUMULATING"
  | "LOADED"
  | "ARMED"
  | "IGNITING"
  | "EXPANDING"
  | "EXHAUSTING";

export type SymbolTier = "CRITICAL" | "HOT" | "WARM" | "COLD";

export interface PerTimeframeFreshness {
  isFresh: boolean;
  lastUpdatedAt: number; // epoch ms
  ageMs: number;
}

export interface MarketTruth {
  lastPrice: number;
  priceChangePercent: number; // 24h
  lastSuccessfulFetchAt: number | null; // epoch ms
  lastFailedFetchAt: number | null; // epoch ms
  freshness15m: PerTimeframeFreshness;
  freshness5m: PerTimeframeFreshness;
  freshness1m: PerTimeframeFreshness;
}

export interface DataTruth {
  dataHealthClass: DataHealthClass;
  staleReason: string | null;
  fetchHealthState: "healthy" | "degraded" | "failed";
  isBootstrapping: boolean;
  isDegraded: boolean;
  fetchFailureCount: number;
}

export interface EngTruth {
  canonicalState: ReleaseLifecycleState;
  simplifiedLabel: SimplifiedReadinessLabel;
  blocker: string | null;
  isInvalidated: boolean;
  isDecisionEligible: boolean;
  isRankingEligible: boolean;
  isActionable: boolean;
}

export interface UIAKComponents {
  asymmetry: number; // 0..100
  accumulationQuality: number; // 0..100
  compressionQuality: number; // 0..100
  triggerProximity: number; // 0..100
  moveWorthTrading: number; // 0..100
  continuationPotential: number; // 0..100
  roomToExpand: number; // 0..100
  notTooLate: number; // 0..100
  notTooSpent: number; // 0..100
  reliability: number; // 0..100
}

export interface UIAKPenalties {
  macroDominancePenalty: number; // 0..100
  dataInvalidPenalty: number; // 0..100
  blowOffPenalty: number; // 0..100
  noisePenalty: number; // 0..100
}

export interface RELModel {
  runtimeCap: number; // 0..1
  dataCap: number; // 0..1
  signalRel: number; // 0..100
  finalRel: number; // 0..100
}

export interface ScoringTruth {
  uiak: number; // 0..100 final normalized
  uiakComponents: UIAKComponents;
  uiakPenalties: UIAKPenalties;
  rel: RELModel;
}

export interface PresentationTruth {
  isBoardEligible: boolean;
  isPressureEligible: boolean;
  isActionableEligible: boolean;
  isDegradedWatchlist: boolean;
  lane: SymbolLane;
}

export interface CanonicalSymbolSnapshot {
  // Identity
  symbol: SymbolId;
  lane: SymbolLane;
  tier: SymbolTier;
  isTracked: boolean;
  // Sub-objects
  market: MarketTruth;
  data: DataTruth;
  engine: EngTruth;
  scoring: ScoringTruth;
  presentation: PresentationTruth;
  // Meta
  resolvedAt: number; // epoch ms
  cycleId: number; // monotonic cycle counter
}

// Kline bar from Binance API
export interface KlineBar {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  quoteVolume: number;
  numTrades: number;
  isClosed: boolean;
}

// Raw symbol data from Binance
export interface RawSymbolData {
  symbol: SymbolId;
  klines15m: KlineBar[];
  klines5m: KlineBar[];
  klines1m: KlineBar[];
  ticker24h: {
    lastPrice: number;
    priceChangePercent: number;
    fetchedAt: number;
  } | null;
  fetchedAt15m: number | null;
  fetchedAt5m: number | null;
  fetchedAt1m: number | null;
  failureCount: number;
  lastFailedAt: number | null;
  isBootstrapping: boolean;
}

// Radar event types
export type RadarEventType =
  | "TOP5_ENTRY"
  | "TOP5_EXIT"
  | "STATE_TRANSITION"
  | "UIAK_THRESHOLD_CROSS"
  | "BLOCKER_APPEARED"
  | "BLOCKER_RESOLVED"
  | "DATA_HEALTH_CHANGE";

export interface RadarEvent {
  id: string; // uuid or timestamp-based
  timestamp: number;
  symbol: SymbolId;
  eventType: RadarEventType;
  oldValue: string | number | null;
  newValue: string | number | null;
  description: string;
}

// Ranking state
export interface RankingState {
  top5: SymbolId[]; // ordered by UIAK desc, non-macro only
  pressureCandidates: SymbolId[]; // non-macro, below strict threshold
  lastRecomputeAt: number;
  lastInvalidationReason: string | null;
  lastTop5ChangeAt: number;
  isBoardLive: boolean; // false if cached/stale
  cycleId: number;
}

// Diagnostics state
export interface TierRuntimeMetrics {
  tier: SymbolTier;
  targetCadenceMs: number;
  actualCadenceMs: number;
  avgComputeMs: number;
  skippedCycles: number;
  cycleBacklog: number;
}

export interface HotPathTrace {
  selectedSymbol: SymbolId | null;
  lastTickAt: number | null;
  fastPathStartAt: number | null;
  conditionFired: string | null;
  stateBefore: ReleaseLifecycleState | null;
  stateAfter: ReleaseLifecycleState | null;
  elapsedMs: number | null;
}

export interface DiagnosticsState {
  hotPathTrace: HotPathTrace;
  tierRuntime: TierRuntimeMetrics[];
  eligibilityCounts: {
    tracked: number;
    discoveryOnly: number;
    bootstrapping: number;
    partial: number;
    ready: number;
    decisionEligible: number;
    rankingEligible: number;
    actionable: number;
    excluded: number;
  };
  freshnessCounts: {
    fresh15m: number;
    stale15m: number;
    failed15m: number;
    fresh5m: number;
    stale5m: number;
    failed5m: number;
    fresh1m: number;
    stale1m: number;
    failed1m: number;
    top3Stale: Array<{ symbol: SymbolId; reason: string; ageMs: number }>;
  };
  eventTruth: {
    consideredCount: number;
    emittedCount: number;
    suppressedCount: number;
    noChangeCycles: number;
    lastEventType: RadarEventType | null;
    lastEventAt: number | null;
  };
  fetchHealth: {
    healthyFetchCount: number;
    failedFetchCount: number;
    lastFailure: { symbol: SymbolId; at: number; reason: string } | null;
    recoveryStatus: "healthy" | "recovering" | "degraded";
    healthPercent: number; // 0..100
  };
  errorLog: Array<{
    type: string;
    symbol: SymbolId | null;
    at: number;
    reason: string;
    count: number;
  }>;
}

// Selected symbol store
export interface SelectedSymbolState {
  selectedSymbol: SymbolId | null;
  fastPathActive: boolean;
  lastFastPathEventAt: number | null;
}
