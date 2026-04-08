/**
 * UIAK Scoring Engine
 * All scores are derived from real Binance kline data — no seeded or hardcoded values.
 */

import type {
  DataHealthClass,
  EngTruth,
  KlineBar,
  RELModel,
  RawSymbolData,
  ScoringTruth,
  UIAKComponents,
  UIAKPenalties,
} from "../types";
import { resolveEngTruth } from "./stateMachine";
import { resolveDataHealthClass } from "./validator";

export interface PreScoredData {
  scoring: ScoringTruth;
  engine: EngTruth;
}

const EPS = 1e-9;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  return arr.reduce((s, v) => s + v, 0) / arr.length;
}

/** Linear regression slope, normalized to 0..100 (positive slope = higher score). */
function linearRegressionSlopeNorm(values: number[]): number {
  const n = values.length;
  if (n < 2) return 50;
  const meanX = (n - 1) / 2;
  const meanY = mean(values);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (i - meanX) * (values[i] - meanY);
    den += (i - meanX) ** 2;
  }
  if (den === 0) return 50;
  const slope = num / den;
  // Normalize: slope as % of mean per step → scale up
  const relSlope = (slope / (Math.abs(meanY) + EPS)) * 100;
  return clamp(relSlope * 5 + 50, 0, 100);
}

// ─── Component A: Asymmetry ────────────────────────────────────────────────────

function computeAsymmetry(klines15m: KlineBar[]): number {
  const bars = klines15m.slice(-20);
  let upMoves = 0;
  let downMoves = 0;
  for (const b of bars) {
    const delta = b.close - b.open;
    if (delta > 0) upMoves += delta;
    else downMoves += Math.abs(delta);
  }
  const total = upMoves + downMoves;
  if (total < EPS) return 50;
  return (upMoves / total) * 100;
}

// ─── Component B: AccumulationQuality ─────────────────────────────────────────

function computeAccumulationQuality(klines5m: KlineBar[]): number {
  const bars = klines5m.slice(-20);
  const volumes = bars.map((b) => b.volume);
  const volumeTrend = linearRegressionSlopeNorm(volumes);
  const firstClose = bars[0]?.close ?? 0;
  const lastClose = bars[bars.length - 1]?.close ?? 0;
  const closeTrend =
    firstClose > EPS ? ((lastClose - firstClose) / firstClose) * 100 : 0;
  const accumQuality =
    0.6 * clamp(volumeTrend, 0, 100) + 0.4 * clamp(closeTrend * 2, 0, 100);
  return clamp(accumQuality, 0, 100);
}

// ─── Component C: CompressionQuality ──────────────────────────────────────────

function computeCompressionQuality(klines5m: KlineBar[]): number {
  const bars = klines5m.slice(-15);
  if (bars.length < 8) return 0;
  const ranges = bars.map((b) => b.high - b.low);
  const firstHalf = ranges.slice(0, 7);
  const secondHalf = ranges.slice(7);
  const avgFirst = mean(firstHalf);
  const avgLast = mean(secondHalf);
  if (avgFirst <= EPS) return 0;
  return clamp((1 - avgLast / avgFirst) * 200, 0, 100);
}

// ─── Component D: TriggerProximity ────────────────────────────────────────────

function computeTriggerProximity(klines1m: KlineBar[]): number {
  const bars = klines1m.slice(-10);
  if (bars.length === 0) return 0;
  const recentHigh = Math.max(...bars.map((b) => b.high));
  const currentClose = bars[bars.length - 1]?.close ?? 0;
  if (recentHigh <= EPS) return 0;
  const ratio = currentClose / recentHigh;
  if (ratio >= 0.99) {
    return clamp(85 + (ratio - 0.99) * 1000, 0, 100);
  }
  return clamp(ratio * 100, 0, 100);
}

// ─── Component E: MoveWorthTrading ────────────────────────────────────────────

function computeMoveWorthTrading(klines15m: KlineBar[]): number {
  const bars = klines15m.slice(-30);
  if (bars.length === 0) return 20;
  const barRangePcts = bars.map((b) => {
    const mid = b.close + EPS;
    return ((b.high - b.low) / mid) * 100;
  });
  const avgPct = mean(barRangePcts);
  // Scale: avgPct of ~0.1% → score ≈ 100 (multiply by 1000 then scale)
  return clamp(avgPct * 1000, 20, 95);
}

// ─── Component F: ContinuationPotential ───────────────────────────────────────

function computeContinuationPotential(klines5m: KlineBar[]): number {
  const bars = klines5m.slice(-20);
  if (bars.length === 0) return 0;
  const closes = bars.map((b) => b.close);
  const peakClose = Math.max(...closes);
  const currentClose = closes[closes.length - 1] ?? 0;
  if (peakClose <= EPS) return 0;
  const retention = (currentClose / peakClose) * 100;
  return clamp((retention - 70) * 3, 0, 100);
}

// ─── Component G: RoomToExpand ────────────────────────────────────────────────

function computeRoomToExpand(klines15m: KlineBar[]): number {
  const bars = klines15m.slice(-50);
  if (bars.length === 0) return 0;
  const majorResistance = Math.max(...bars.map((b) => b.high));
  const currentClose = bars[bars.length - 1]?.close ?? 0;
  if (majorResistance <= EPS) return 0;
  const distancePct = (1 - currentClose / majorResistance) * 100;
  return clamp(distancePct * 2, 0, 100);
}

// ─── Component H: NotTooLate ──────────────────────────────────────────────────

function computeNotTooLate(klines15m: KlineBar[]): number {
  const bars = klines15m.slice(-20);
  if (bars.length === 0) return 50;
  const lowestLow = Math.min(...bars.map((b) => b.low));
  const highestHigh = Math.max(...bars.map((b) => b.high));
  const currentClose = bars[bars.length - 1]?.close ?? 0;
  const range = highestHigh - lowestLow;
  if (range <= EPS) return 50;
  const posInRange = (currentClose - lowestLow) / range;
  return clamp((1 - posInRange) * 100 + 20, 0, 100);
}

// ─── Component I: NotTooSpent ─────────────────────────────────────────────────

function computeNotTooSpent(klines1m: KlineBar[]): number {
  const bars = klines1m.slice(-10);
  if (bars.length === 0) return 70;
  const bodies = bars.map((b) => Math.abs(b.close - b.open));
  const avgBody = mean(bodies);
  const recentBodies = bodies.slice(-3);
  const recentBody = mean(recentBodies);
  if (avgBody > EPS && recentBody > avgBody * 2.5) return 10;
  return clamp(100 - (recentBody / (avgBody + EPS)) * 20, 40, 100);
}

// ─── Component J: Reliability ─────────────────────────────────────────────────

function computeReliability(raw: RawSymbolData): number {
  const f15Fresh = raw.fetchedAt15m !== null;
  const f5Fresh = raw.fetchedAt5m !== null;
  const f1Fresh = raw.fetchedAt1m !== null;

  let score: number;
  if (raw.failureCount === 0) score = 85;
  else if (raw.failureCount === 1) score = 65;
  else if (raw.failureCount === 2) score = 40;
  else score = 10;

  if (!f15Fresh) score -= 10;
  if (!f5Fresh) score -= 10;
  if (!f1Fresh) score -= 10;

  return clamp(score, 0, 100);
}

// ─── REL Model ────────────────────────────────────────────────────────────────

function computeREL(
  reliability: number,
  asymmetry: number,
  accumulationQuality: number,
  failureCount: number,
): RELModel {
  const runtimeCap = 1.0;
  let dataCap: number;
  if (failureCount === 0) dataCap = 1.0;
  else if (failureCount === 1) dataCap = 0.85;
  else if (failureCount === 2) dataCap = 0.6;
  else dataCap = 0.2;

  const signalRel = clamp(
    (reliability + asymmetry * 0.3 + accumulationQuality * 0.2) / 1.5,
    0,
    100,
  );
  const finalRel = clamp(signalRel * runtimeCap * dataCap, 0, 100);

  return { runtimeCap, dataCap, signalRel, finalRel };
}

// ─── Penalties ────────────────────────────────────────────────────────────────

function computePenalties(
  macroRegimeScore: number,
  dataHealthClass: DataHealthClass,
  notTooSpent: number,
  moveWorthTrading: number,
): UIAKPenalties {
  // A. MacroDominancePenalty
  const macroDominancePenalty =
    macroRegimeScore < 40 ? (40 - macroRegimeScore) * 0.5 : 0;

  // B. DataInvalidPenalty
  let dataInvalidPenalty = 0;
  if (
    dataHealthClass === "DATA_BOOTSTRAPPING" ||
    dataHealthClass === "FETCH_FAILED"
  ) {
    dataInvalidPenalty = 30;
  } else if (dataHealthClass === "DATA_PARTIAL") {
    dataInvalidPenalty = 15;
  } else if (
    dataHealthClass === "DATA_STALE" ||
    dataHealthClass === "DATA_DEGRADED"
  ) {
    dataInvalidPenalty = 10;
  }

  // C. BlowOffPenalty
  let blowOffPenalty = 0;
  if (notTooSpent < 20) blowOffPenalty = 15;
  else if (notTooSpent < 40) blowOffPenalty = 7;

  // D. NoisePenalty
  const noisePenalty = moveWorthTrading < 25 ? 10 : 0;

  return {
    macroDominancePenalty: clamp(macroDominancePenalty, 0, 20),
    dataInvalidPenalty: clamp(dataInvalidPenalty, 0, 30),
    blowOffPenalty: clamp(blowOffPenalty, 0, 15),
    noisePenalty: clamp(noisePenalty, 0, 10),
  };
}

// ─── Zero / minimal scoring for insufficient data ──────────────────────────────

function zeroScoring(dataHealthClass: DataHealthClass): ScoringTruth {
  return {
    uiak: 0,
    uiakComponents: {
      asymmetry: 0,
      accumulationQuality: 0,
      compressionQuality: 0,
      triggerProximity: 0,
      moveWorthTrading: 0,
      continuationPotential: 0,
      roomToExpand: 0,
      notTooLate: 50,
      notTooSpent: 70,
      reliability: 0,
    },
    uiakPenalties: {
      macroDominancePenalty: 0,
      dataInvalidPenalty:
        dataHealthClass === "FETCH_FAILED" ||
        dataHealthClass === "DATA_BOOTSTRAPPING"
          ? 30
          : 15,
      blowOffPenalty: 0,
      noisePenalty: 0,
    },
    rel: { runtimeCap: 1.0, dataCap: 0.2, signalRel: 0, finalRel: 0 },
  };
}

// ─── Main entry point ─────────────────────────────────────────────────────────

export function computePreScoredData(
  raw: RawSymbolData,
  macroRegimeScore = 50,
): PreScoredData {
  const dataHealthClass = resolveDataHealthClass(raw);
  const insufficient =
    raw.klines15m.length < 10 ||
    raw.klines5m.length < 10 ||
    raw.klines1m.length < 10;

  if (insufficient) {
    const scoring = zeroScoring(dataHealthClass);
    const engine = resolveEngTruth({
      entryCoefficient: 0,
      compressionScore5m: 0,
      accumulationScore5m: 0,
      triggerScore1m: 0,
      orderflowConfirmScore: 0,
      reliabilityScore: 0,
      uiak: 0,
      finalRel: 0,
      dataHealthClass,
      isBootstrapping: raw.isBootstrapping || raw.klines15m.length < 10,
      failureCount: raw.failureCount,
      raw,
    });
    return { scoring, engine };
  }

  // Step 2 — compute components
  const asymmetry = computeAsymmetry(raw.klines15m);
  const accumulationQuality = computeAccumulationQuality(raw.klines5m);
  const compressionQuality = computeCompressionQuality(raw.klines5m);
  const triggerProximity = computeTriggerProximity(raw.klines1m);
  const moveWorthTrading = computeMoveWorthTrading(raw.klines15m);
  const continuationPotential = computeContinuationPotential(raw.klines5m);
  const roomToExpand = computeRoomToExpand(raw.klines15m);
  const notTooLate = computeNotTooLate(raw.klines15m);
  const notTooSpent = computeNotTooSpent(raw.klines1m);
  const reliability = computeReliability(raw);

  const components: UIAKComponents = {
    asymmetry,
    accumulationQuality,
    compressionQuality,
    triggerProximity,
    moveWorthTrading,
    continuationPotential,
    roomToExpand,
    notTooLate,
    notTooSpent,
    reliability,
  };

  // Step 3 — REL model
  const rel = computeREL(
    reliability,
    asymmetry,
    accumulationQuality,
    raw.failureCount,
  );

  // Step 4 — penalties
  const penalties = computePenalties(
    macroRegimeScore,
    dataHealthClass,
    notTooSpent,
    moveWorthTrading,
  );

  const totalPenalty =
    penalties.macroDominancePenalty +
    penalties.dataInvalidPenalty +
    penalties.blowOffPenalty +
    penalties.noisePenalty;

  // Step 5 — raw UIAK
  const rawUIAK =
    0.18 * asymmetry +
    0.16 * accumulationQuality +
    0.14 * compressionQuality +
    0.12 * triggerProximity +
    0.1 * moveWorthTrading +
    0.1 * continuationPotential +
    0.08 * roomToExpand +
    0.06 * notTooLate +
    0.04 * notTooSpent +
    0.02 * reliability -
    totalPenalty;

  const clampedRaw = clamp(rawUIAK, 0, 100);

  // Apply REL dampening: 70% REL weight, 30% undamped
  const finalUIAK = clamp(
    clampedRaw * (rel.finalRel / 100) * 0.7 + clampedRaw * 0.3,
    0,
    100,
  );

  // Step 6 — EntryCoefficient sub-components
  const contextScore15m = asymmetry * 0.6 + moveWorthTrading * 0.4;
  const compressionScore5m = compressionQuality;
  const accumulationScore5m = accumulationQuality;
  const triggerScore1m = triggerProximity;
  const orderflowConfirmScore = asymmetry * 0.5 + continuationPotential * 0.5;

  const entryCoefficient = clamp(
    0.2 * contextScore15m +
      0.25 * compressionScore5m +
      0.25 * accumulationScore5m +
      0.2 * triggerScore1m +
      0.1 * orderflowConfirmScore,
    0,
    100,
  );

  const scoring: ScoringTruth = {
    uiak: finalUIAK,
    uiakComponents: components,
    uiakPenalties: penalties,
    rel,
  };

  // Step 7 — delegate to state machine
  const engine = resolveEngTruth({
    entryCoefficient,
    compressionScore5m,
    accumulationScore5m,
    triggerScore1m,
    orderflowConfirmScore,
    reliabilityScore: reliability,
    uiak: finalUIAK,
    finalRel: rel.finalRel,
    dataHealthClass,
    isBootstrapping: raw.isBootstrapping,
    failureCount: raw.failureCount,
    raw,
  });

  return { scoring, engine };
}
