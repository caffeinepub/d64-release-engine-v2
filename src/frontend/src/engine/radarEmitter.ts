/**
 * Radar Event Emitter
 * Emits real semantic events only — no spam, no dead silence without explanation.
 * Deduplicates events per symbol+type within a 30-second window.
 */

import { useDiagnosticsStore } from "../store/diagnosticsStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";
import type { RadarEvent, RadarEventType, SymbolId } from "../types";

// ─── Module-level counters ────────────────────────────────────────────────────

let consideredCount = 0;
let emittedCount = 0;
let suppressedCount = 0;
let noChangeCycles = 0;

// ─── Dedup window ─────────────────────────────────────────────────────────────

const DEDUP_WINDOW_MS = 30_000;
const lastEmittedAt: Map<string, number> = new Map();

function dedupKey(symbol: SymbolId, eventType: RadarEventType): string {
  return `${symbol}:${eventType}`;
}

// ─── Description formatter ────────────────────────────────────────────────────

function formatEventDescription(candidate: {
  symbol: SymbolId;
  eventType: RadarEventType;
  oldValue: string | number | null;
  newValue: string | number | null;
}): string {
  const { symbol, eventType, oldValue, newValue } = candidate;
  switch (eventType) {
    case "TOP5_ENTRY":
      return `${symbol}: entered Release TOP`;
    case "TOP5_EXIT":
      return `${symbol}: exited Release TOP`;
    case "STATE_TRANSITION":
      return `${symbol}: ${oldValue} → ${newValue}`;
    case "UIAK_THRESHOLD_CROSS":
      return `${symbol}: UIAK ${oldValue} → ${newValue}`;
    case "BLOCKER_APPEARED":
      return `${symbol}: blocker — ${newValue}`;
    case "BLOCKER_RESOLVED":
      return `${symbol}: blocker cleared`;
    case "DATA_HEALTH_CHANGE":
      return `${symbol}: data ${oldValue} → ${newValue}`;
    default:
      return `${symbol}: ${eventType}`;
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function emitRadarEvent(candidate: {
  symbol: SymbolId;
  eventType: RadarEventType;
  oldValue: string | number | null;
  newValue: string | number | null;
}): void {
  consideredCount++;
  const { symbol, eventType } = candidate;
  const key = dedupKey(symbol, eventType);
  const now = Date.now();
  const last = lastEmittedAt.get(key) ?? 0;

  if (now - last < DEDUP_WINDOW_MS) {
    suppressedCount++;
    useDiagnosticsStore.getState().updateEventTruth({
      consideredCount,
      emittedCount,
      suppressedCount,
      noChangeCycles,
    });
    return;
  }

  const event: RadarEvent = {
    id: `${now}-${symbol}-${eventType}`,
    timestamp: now,
    symbol,
    eventType,
    oldValue: candidate.oldValue,
    newValue: candidate.newValue,
    description: formatEventDescription(candidate),
  };

  lastEmittedAt.set(key, now);
  useSelectedSymbolStore.getState().addRadarEvent(event);
  emittedCount++;

  useDiagnosticsStore.getState().updateEventTruth({
    consideredCount,
    emittedCount,
    suppressedCount,
    noChangeCycles,
    lastEventType: eventType,
    lastEventAt: now,
  });
}

export function recordNoChangeCycle(): void {
  noChangeCycles++;
  useDiagnosticsStore.getState().updateEventTruth({
    consideredCount,
    emittedCount,
    suppressedCount,
    noChangeCycles,
  });
}
