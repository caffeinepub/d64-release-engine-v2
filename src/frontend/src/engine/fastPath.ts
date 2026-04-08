/**
 * Selected Symbol Fast Path
 * Provides high-reactivity intrabar updates for the selected symbol only.
 * Does NOT reorder the board — that is the scheduler's completed-cycle domain.
 *
 * Integration note: To avoid circular dependencies (store → fastPath → store),
 * wire fast path start/stop from a React useEffect in Layout.tsx or main.tsx
 * that watches `useSelectedSymbolStore(s => s.selectedSymbol)` and calls
 * startFastPath / stopFastPath accordingly.
 */

import { useCanonicalStore } from "../store/canonicalStore";
import { useDiagnosticsStore } from "../store/diagnosticsStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";
import type { SymbolId } from "../types";
import {
  fetchKlines,
  fetchWithConcurrencyLimit,
  fetchWithRetry,
} from "./binanceClient";
import { emitRadarEvent } from "./radarEmitter";
import { computePreScoredData } from "./scoringEngine";
import { resolveCanonicalSnapshot } from "./snapshotResolver";

// ─── Module-level interval map ────────────────────────────────────────────────

const FAST_PATH_INTERVAL_MS = 5_000;
const MEANINGFUL_CHANGE_THRESHOLD = 0.0005; // 0.05%

const intervals: Map<SymbolId, ReturnType<typeof setInterval>> = new Map();

// ─── Core fast path logic ─────────────────────────────────────────────────────

export async function runFastPath(symbol: SymbolId): Promise<void> {
  const startAt = Date.now();
  const canonStore = useCanonicalStore.getState();
  const diagStore = useDiagnosticsStore.getState();
  const selStore = useSelectedSymbolStore.getState();

  // Record fast path start in hot path trace
  diagStore.updateHotPathTrace({
    selectedSymbol: symbol,
    fastPathStartAt: startAt,
    conditionFired: null,
  });

  const existingSnap = canonStore.getSnapshot(symbol);
  const existingRaw = canonStore.rawData.get(symbol);

  if (!existingRaw) {
    // No raw data available yet — fast path cannot run
    diagStore.updateHotPathTrace({
      conditionFired: "NO_RAW_DATA",
      elapsedMs: Date.now() - startAt,
    });
    return;
  }

  try {
    // Fetch latest 5 1m klines quickly
    const latest1m = await fetchWithConcurrencyLimit(() =>
      fetchWithRetry(() => fetchKlines(symbol, "1m", 5)),
    );

    if (latest1m.length === 0) {
      diagStore.updateHotPathTrace({
        conditionFired: "EMPTY_1M_RESPONSE",
        elapsedMs: Date.now() - startAt,
        lastTickAt: Date.now(),
      });
      return;
    }

    // Check for meaningful close change on last bar
    const prevLastClose =
      existingRaw.klines1m[existingRaw.klines1m.length - 1]?.close ?? 0;
    const newLastClose = latest1m[latest1m.length - 1]?.close ?? 0;

    if (prevLastClose <= 0) {
      // First data — always process
    } else {
      const changePct = Math.abs(newLastClose - prevLastClose) / prevLastClose;
      if (changePct < MEANINGFUL_CHANGE_THRESHOLD) {
        diagStore.updateHotPathTrace({
          conditionFired: "NO_MEANINGFUL_CHANGE",
          lastTickAt: Date.now(),
          elapsedMs: Date.now() - startAt,
        });
        selStore.recordFastPathEvent(Date.now());
        return;
      }
    }

    // Merge new 1m bars into existing raw data (replace last N bars)
    const merged1m = [...existingRaw.klines1m];
    for (const bar of latest1m) {
      const idx = merged1m.findIndex((b) => b.openTime === bar.openTime);
      if (idx >= 0) merged1m[idx] = bar;
      else merged1m.push(bar);
    }
    // Keep sorted and trim to 60
    merged1m.sort((a, b) => a.openTime - b.openTime);
    const trimmed1m = merged1m.slice(-60);

    const updatedRaw = {
      ...existingRaw,
      klines1m: trimmed1m,
      fetchedAt1m: Date.now(),
    };

    // Recompute scoring for this symbol
    const preScoredData = computePreScoredData(updatedRaw);
    const cycleId = canonStore.cycleId;
    const updatedSnap = resolveCanonicalSnapshot(
      updatedRaw,
      preScoredData,
      cycleId,
    );

    // Store updated snapshot
    canonStore.setSnapshot(updatedSnap);
    canonStore.setRawData(symbol, updatedRaw);

    // Detect state change and emit radar event if needed
    const prevState = existingSnap?.engine.canonicalState ?? null;
    const newState = updatedSnap.engine.canonicalState;
    let conditionFired = "TICK_PROCESSED";

    if (prevState !== null && prevState !== newState) {
      conditionFired = `STATE_CHANGE:${prevState}->${newState}`;
      emitRadarEvent({
        symbol,
        eventType: "STATE_TRANSITION",
        oldValue: prevState,
        newValue: newState,
      });
    }

    const elapsedMs = Date.now() - startAt;
    selStore.activateFastPath();
    selStore.recordFastPathEvent(Date.now());

    diagStore.updateHotPathTrace({
      selectedSymbol: symbol,
      lastTickAt: Date.now(),
      fastPathStartAt: startAt,
      conditionFired,
      stateBefore: prevState,
      stateAfter: newState,
      elapsedMs,
    });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    diagStore.updateHotPathTrace({
      conditionFired: `FAST_PATH_ERROR:${reason}`,
      elapsedMs: Date.now() - startAt,
    });
  }
}

// ─── Public start/stop API ────────────────────────────────────────────────────

export function startFastPath(symbol: SymbolId): void {
  if (intervals.has(symbol)) return; // already running

  useSelectedSymbolStore.getState().activateFastPath();

  const id = setInterval(() => {
    runFastPath(symbol).catch((err) => {
      console.warn(`[FastPath] runFastPath failed symbol=${symbol}`, err);
    });
  }, FAST_PATH_INTERVAL_MS);

  intervals.set(symbol, id);

  // Run immediately on start
  runFastPath(symbol).catch((err) => {
    console.warn(`[FastPath] initial run failed symbol=${symbol}`, err);
  });
}

export function stopFastPath(symbol: SymbolId): void {
  const id = intervals.get(symbol);
  if (id !== undefined) {
    clearInterval(id);
    intervals.delete(symbol);
  }
  useSelectedSymbolStore.getState().deactivateFastPath();
  useDiagnosticsStore.getState().updateHotPathTrace({
    selectedSymbol: null,
    fastPathStartAt: null,
    conditionFired: null,
  });
}
