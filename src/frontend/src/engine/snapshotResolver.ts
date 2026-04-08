import { getSymbolLane, getSymbolTier } from "../data/symbolUniverse";
import type {
  CanonicalSymbolSnapshot,
  EngTruth,
  PresentationTruth,
  RawSymbolData,
  ScoringTruth,
  SymbolLane,
} from "../types";
import { resolveDataTruth, resolveMarketTruth } from "./validator";

// ─── Pre-scored data contract ─────────────────────────────────────────────────

export interface PreScoredData {
  scoring: ScoringTruth;
  engine: EngTruth;
}

// ─── Presentation truth ───────────────────────────────────────────────────────

export function resolvePresentationTruth(
  engine: EngTruth,
  lane: SymbolLane,
): PresentationTruth {
  return {
    isBoardEligible: engine.isRankingEligible,
    isPressureEligible: engine.isDecisionEligible && !engine.isRankingEligible,
    isActionableEligible: engine.isActionable,
    isDegradedWatchlist: !engine.isDecisionEligible && !engine.isInvalidated,
    lane,
  };
}

// ─── Canonical snapshot assembly ─────────────────────────────────────────────

export function resolveCanonicalSnapshot(
  raw: RawSymbolData,
  preScoredData: PreScoredData,
  cycleId: number,
): CanonicalSymbolSnapshot {
  const lane = getSymbolLane(raw.symbol);
  const tier = getSymbolTier(raw.symbol);

  const market = resolveMarketTruth(raw);
  const data = resolveDataTruth(raw);
  const presentation = resolvePresentationTruth(preScoredData.engine, lane);

  return {
    symbol: raw.symbol,
    lane,
    tier,
    isTracked: true,
    market,
    data,
    engine: preScoredData.engine,
    scoring: preScoredData.scoring,
    presentation,
    resolvedAt: Date.now(),
    cycleId,
  };
}
