/**
 * Release Lifecycle State Machine
 * Resolves canonical EngTruth from scoring inputs.
 * State resolution is structure-first: data health → entry gates → lifecycle position.
 */

import type {
  DataHealthClass,
  EngTruth,
  RawSymbolData,
  ReleaseLifecycleState,
  SimplifiedReadinessLabel,
} from "../types";

export interface StateMachineInput {
  entryCoefficient: number;
  compressionScore5m: number;
  accumulationScore5m: number;
  triggerScore1m: number;
  orderflowConfirmScore: number;
  reliabilityScore: number;
  uiak: number;
  finalRel: number;
  dataHealthClass: DataHealthClass;
  isBootstrapping: boolean;
  failureCount: number;
  raw: RawSymbolData;
}

// ─── Simplified label mapping ─────────────────────────────────────────────────

function toSimplifiedLabel(
  state: ReleaseLifecycleState,
): SimplifiedReadinessLabel {
  switch (state) {
    case "IDLE":
    case "BUILDING":
    case "INVALIDATED":
      return "BUILDING";
    case "COMPRESSING":
      return "COMPRESSING";
    case "ACCUMULATING":
      return "ACCUMULATING";
    case "LOADED":
      return "LOADED";
    case "ARMED":
      return "ARMED";
    case "ENTRY_NOW":
    case "IGNITION":
      return "IGNITING";
    case "EXPANSION_ACTIVE":
    case "CONTINUATION_BUILD":
    case "SECONDARY_IGNITION":
    case "PARABOLIC":
      return "EXPANDING";
    case "BLOW_OFF_RISK":
    case "EXHAUST_RISK":
    case "EXIT_PRESSURE":
    case "EXIT_NOW":
      return "EXHAUSTING";
    default:
      return "BUILDING";
  }
}

// ─── Blocker resolution ───────────────────────────────────────────────────────

function resolveBlocker(
  state: ReleaseLifecycleState,
  input: StateMachineInput,
  isDecisionEligible: boolean,
  isRankingEligible: boolean,
): string | null {
  // ACCUMULATING when LOADED was expected — compression gate blocked
  if (
    state === "ACCUMULATING" &&
    input.accumulationScore5m >= 65 &&
    input.entryCoefficient >= 70
  ) {
    return `Compression5m=${input.compressionScore5m.toFixed(0)}, requires ≥50`;
  }

  // BUILDING — entry coefficient too low
  if (state === "BUILDING" && input.entryCoefficient < 55) {
    return `EntryCoeff=${input.entryCoefficient.toFixed(0)}, requires ≥55`;
  }

  // Not ranking eligible — surface why
  if (!isRankingEligible && isDecisionEligible) {
    if (input.uiak <= 20) return `UIAK too low (${input.uiak.toFixed(0)})`;
    if (input.finalRel <= 25)
      return `REL too low (${input.finalRel.toFixed(0)})`;
  }

  return null;
}

// ─── Core state resolution ────────────────────────────────────────────────────

function resolveState(input: StateMachineInput): ReleaseLifecycleState {
  const {
    entryCoefficient,
    compressionScore5m,
    accumulationScore5m,
    triggerScore1m,
    orderflowConfirmScore,
    reliabilityScore,
    uiak,
    dataHealthClass,
    isBootstrapping,
    failureCount,
  } = input;

  // Hard data failure — IDLE (no usable truth)
  if (failureCount >= 3 || dataHealthClass === "FETCH_FAILED") {
    return "IDLE";
  }

  // Bootstrapping — structure forming
  if (isBootstrapping) {
    return "BUILDING";
  }

  // Full LOADED criteria met
  if (
    entryCoefficient >= 70 &&
    accumulationScore5m >= 65 &&
    compressionScore5m >= 50 &&
    triggerScore1m >= 55 &&
    orderflowConfirmScore >= 60 &&
    reliabilityScore >= 60
  ) {
    // LOADED → ARMED upgrade
    if (triggerScore1m >= 75) {
      // ARMED → ENTRY_NOW
      if (triggerScore1m >= 85) return "ENTRY_NOW";
      return "ARMED";
    }
    return "LOADED";
  }

  // LOADED discipline: strong accumulation but compression gate failed → ACCUMULATING
  if (
    entryCoefficient >= 70 &&
    accumulationScore5m >= 65 &&
    compressionScore5m < 50
  ) {
    return "ACCUMULATING";
  }

  // ARMED path: high UIAK + near-trigger without full LOADED gate
  if (uiak > 55 && triggerScore1m >= 80) {
    return "ARMED";
  }

  // COMPRESSING: entryCoeff improving, compression building
  if (entryCoefficient >= 55 && compressionScore5m >= 40) {
    return "COMPRESSING";
  }

  // BUILDING: some structure present
  if (entryCoefficient >= 40) {
    return "BUILDING";
  }

  // Weak / developing watchlist
  if (uiak > 20) {
    return "ACCUMULATING";
  }

  return "IDLE";
}

// ─── Main export ──────────────────────────────────────────────────────────────

export function resolveEngTruth(input: StateMachineInput): EngTruth {
  const {
    uiak,
    finalRel,
    dataHealthClass,
    isBootstrapping,
    failureCount,
    entryCoefficient,
    reliabilityScore,
  } = input;

  // Eligibility gates
  const isDecisionEligible: boolean =
    !isBootstrapping && failureCount < 3 && dataHealthClass !== "FETCH_FAILED";

  const isRankingEligible: boolean =
    isDecisionEligible && uiak > 20 && finalRel > 25;

  const isActionable: boolean =
    isRankingEligible &&
    entryCoefficient >= 65 &&
    reliabilityScore >= 55 &&
    uiak >= 55;

  // Canonical state
  const canonicalState = resolveState(input);

  // Invalidation: structure-first — only hard FETCH_FAILED with persistent failure
  const isInvalidated: boolean =
    dataHealthClass === "FETCH_FAILED" && failureCount >= 5;

  const simplifiedLabel = toSimplifiedLabel(canonicalState);
  const blocker = resolveBlocker(
    canonicalState,
    input,
    isDecisionEligible,
    isRankingEligible,
  );

  return {
    canonicalState,
    simplifiedLabel,
    blocker,
    isInvalidated,
    isDecisionEligible,
    isRankingEligible,
    isActionable,
  };
}
