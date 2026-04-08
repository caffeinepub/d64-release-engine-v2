import { create } from "zustand";
import type {
  DiagnosticsState,
  HotPathTrace,
  RadarEventType,
  SymbolId,
  SymbolTier,
  TierRuntimeMetrics,
} from "../types";

interface DiagnosticsStoreActions {
  updateHotPathTrace: (trace: Partial<HotPathTrace>) => void;
  updateTierRuntime: (metrics: TierRuntimeMetrics[]) => void;
  updateEligibilityCounts: (
    counts: Partial<DiagnosticsState["eligibilityCounts"]>,
  ) => void;
  updateFreshnessCounts: (
    counts: Partial<DiagnosticsState["freshnessCounts"]>,
  ) => void;
  updateEventTruth: (truth: Partial<DiagnosticsState["eventTruth"]>) => void;
  updateFetchHealth: (health: Partial<DiagnosticsState["fetchHealth"]>) => void;
  addErrorLog: (entry: DiagnosticsState["errorLog"][number]) => void;
  clearOldErrors: (olderThanMs: number) => void;
}

type DiagnosticsStore = DiagnosticsState & DiagnosticsStoreActions;

const TIERS: SymbolTier[] = ["CRITICAL", "HOT", "WARM", "COLD"];
const TIER_CADENCE: Record<SymbolTier, number> = {
  CRITICAL: 15000,
  HOT: 30000,
  WARM: 60000,
  COLD: 120000,
};

const initialTierRuntime: TierRuntimeMetrics[] = TIERS.map((tier) => ({
  tier,
  targetCadenceMs: TIER_CADENCE[tier],
  actualCadenceMs: 0,
  avgComputeMs: 0,
  skippedCycles: 0,
  cycleBacklog: 0,
}));

const initialState: DiagnosticsState = {
  hotPathTrace: {
    selectedSymbol: null,
    lastTickAt: null,
    fastPathStartAt: null,
    conditionFired: null,
    stateBefore: null,
    stateAfter: null,
    elapsedMs: null,
  },
  tierRuntime: initialTierRuntime,
  eligibilityCounts: {
    tracked: 0,
    discoveryOnly: 0,
    bootstrapping: 0,
    partial: 0,
    ready: 0,
    decisionEligible: 0,
    rankingEligible: 0,
    actionable: 0,
    excluded: 0,
  },
  freshnessCounts: {
    fresh15m: 0,
    stale15m: 0,
    failed15m: 0,
    fresh5m: 0,
    stale5m: 0,
    failed5m: 0,
    fresh1m: 0,
    stale1m: 0,
    failed1m: 0,
    top3Stale: [],
  },
  eventTruth: {
    consideredCount: 0,
    emittedCount: 0,
    suppressedCount: 0,
    noChangeCycles: 0,
    lastEventType: null as RadarEventType | null,
    lastEventAt: null,
  },
  fetchHealth: {
    healthyFetchCount: 0,
    failedFetchCount: 0,
    lastFailure: null,
    recoveryStatus: "healthy",
    healthPercent: 0,
  },
  errorLog: [],
};

export const useDiagnosticsStore = create<DiagnosticsStore>((set, _get) => ({
  ...initialState,

  updateHotPathTrace: (trace) => {
    set((state) => ({
      hotPathTrace: { ...state.hotPathTrace, ...trace },
    }));
  },

  updateTierRuntime: (metrics) => {
    set({ tierRuntime: metrics });
  },

  updateEligibilityCounts: (counts) => {
    set((state) => ({
      eligibilityCounts: { ...state.eligibilityCounts, ...counts },
    }));
  },

  updateFreshnessCounts: (counts) => {
    set((state) => ({
      freshnessCounts: { ...state.freshnessCounts, ...counts },
    }));
  },

  updateEventTruth: (truth) => {
    set((state) => ({
      eventTruth: { ...state.eventTruth, ...truth },
    }));
  },

  updateFetchHealth: (health) => {
    set((state) => ({
      fetchHealth: { ...state.fetchHealth, ...health },
    }));
  },

  addErrorLog: (entry) => {
    set((state) => ({
      errorLog: [entry, ...state.errorLog].slice(0, 100), // keep last 100
    }));
  },

  clearOldErrors: (olderThanMs) => {
    const cutoff = Date.now() - olderThanMs;
    set((state) => ({
      errorLog: state.errorLog.filter((e) => e.at > cutoff),
    }));
  },
}));

// Selectors
export function selectFetchHealthStatus(
  store: DiagnosticsState,
): "healthy" | "degraded" | "failed" {
  const { healthPercent } = store.fetchHealth;
  if (healthPercent >= 90) return "healthy";
  if (healthPercent >= 50) return "degraded";
  return "failed";
}
