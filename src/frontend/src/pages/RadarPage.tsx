import { useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useDiagnosticsStore } from "../store/diagnosticsStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";
import type { RadarEvent, RadarEventType } from "../types";

// ─── Badge config per event type ────────────────────────────────────────────

interface BadgeMeta {
  label: string;
  className: string;
}

const BADGE_META: Record<RadarEventType, BadgeMeta> = {
  TOP5_ENTRY: {
    label: "ENTERED",
    className: "bg-success-subtle border-success text-success",
  },
  TOP5_EXIT: {
    label: "EXITED",
    className: "bg-warning-subtle border-warning text-warning",
  },
  STATE_TRANSITION: {
    label: "STATE",
    className:
      "bg-[oklch(var(--info)/_0.1)] border-[oklch(var(--info))] text-info",
  },
  UIAK_THRESHOLD_CROSS: {
    label: "UIAK",
    className:
      "bg-[oklch(0.55_0.18_290/_0.12)] border-[oklch(0.65_0.18_290)] text-[oklch(0.72_0.18_290)]",
  },
  BLOCKER_APPEARED: {
    label: "BLOCKER",
    className: "bg-destructive/10 border-destructive text-destructive",
  },
  BLOCKER_RESOLVED: {
    label: "CLEARED",
    className: "bg-success-subtle border-success text-success",
  },
  DATA_HEALTH_CHANGE: {
    label: "DATA",
    className: "bg-warning-subtle border-warning text-warning",
  },
};

// ─── Counter pill ────────────────────────────────────────────────────────────

function CounterPill({
  label,
  value,
  dim = false,
}: {
  label: string;
  value: number;
  dim?: boolean;
}) {
  return (
    <div
      className={`flex flex-col items-center gap-0.5 px-4 py-2 rounded border border-border bg-card min-w-[90px] ${dim ? "opacity-60" : ""}`}
    >
      <span className="font-mono text-xl font-semibold text-foreground tabular-nums">
        {value.toLocaleString()}
      </span>
      <span className="text-[10px] uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
    </div>
  );
}

// ─── Relative time helper ────────────────────────────────────────────────────

function relativeTime(ts: number | null): string {
  if (ts === null) return "Never";
  const diffMs = Date.now() - ts;
  const s = Math.floor(diffMs / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

function formatTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

// ─── Single event row ────────────────────────────────────────────────────────

function EventRow({
  event,
  onSymbolClick,
}: {
  event: RadarEvent;
  onSymbolClick: (symbol: string) => void;
}) {
  const meta = BADGE_META[event.eventType];

  return (
    <div
      className="flex items-start gap-3 px-4 py-3 border-b border-border/50 hover:bg-card transition-colors duration-150"
      data-ocid="radar-event-row"
    >
      {/* Timestamp */}
      <span className="font-mono text-xs text-muted-foreground whitespace-nowrap pt-0.5 w-[68px] shrink-0">
        {formatTime(event.timestamp)}
      </span>

      {/* Symbol */}
      <button
        type="button"
        onClick={() => onSymbolClick(event.symbol)}
        className="font-mono text-xs font-bold text-foreground hover:text-primary transition-colors duration-150 whitespace-nowrap pt-0.5 w-[100px] shrink-0 text-left"
        data-ocid="radar-symbol-link"
      >
        {event.symbol}
      </button>

      {/* Badge */}
      <span
        className={`inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono font-semibold tracking-widest rounded-sm border shrink-0 mt-0.5 ${meta.className}`}
      >
        {meta.label}
      </span>

      {/* Old → New */}
      {(event.oldValue !== null || event.newValue !== null) && (
        <span className="font-mono text-xs text-muted-foreground whitespace-nowrap pt-0.5 shrink-0">
          {event.oldValue !== null ? String(event.oldValue) : "—"}
          <span className="mx-1 text-border">→</span>
          {event.newValue !== null ? String(event.newValue) : "—"}
        </span>
      )}

      {/* Description */}
      <span className="text-xs text-muted-foreground min-w-0 truncate pt-0.5">
        {event.description}
      </span>
    </div>
  );
}

// ─── Main page ───────────────────────────────────────────────────────────────

export default function RadarPage() {
  const navigate = useNavigate();
  const radarEvents = useSelectedSymbolStore((s) => s.radarEvents);
  const selectSymbol = useSelectedSymbolStore((s) => s.selectSymbol);
  const eventTruth = useDiagnosticsStore((s) => s.eventTruth);

  const displayEvents = useMemo(() => radarEvents.slice(0, 100), [radarEvents]);

  const handleSymbolClick = (symbol: string) => {
    selectSymbol(symbol);
    navigate({ to: "/entry" });
  };

  return (
    <div className="flex flex-col min-h-full" data-ocid="radar-page">
      {/* ── A. Header ── */}
      <div className="px-6 py-5 border-b border-border bg-card">
        <h1 className="text-2xl font-display font-semibold tracking-tight text-foreground uppercase">
          Radar
        </h1>
        <p className="mt-1 text-xs text-muted-foreground">
          Real semantic event stream — state transitions, UIAK changes, board
          movement
        </p>
      </div>

      {/* ── B. Event counters bar ── */}
      <div
        className="px-6 py-4 border-b border-border bg-background"
        data-ocid="radar-counters"
      >
        <div className="flex flex-wrap items-center gap-3">
          <CounterPill label="Considered" value={eventTruth.consideredCount} />
          <CounterPill label="Emitted" value={eventTruth.emittedCount} />
          <CounterPill
            label="Suppressed"
            value={eventTruth.suppressedCount}
            dim
          />
          <CounterPill
            label="No-change cycles"
            value={eventTruth.noChangeCycles}
            dim
          />

          {/* Last event info */}
          {eventTruth.lastEventType !== null && (
            <div className="ml-auto flex items-center gap-2 text-xs text-muted-foreground font-mono">
              <span className="text-foreground/60">last:</span>
              <span
                className={`inline-flex items-center px-1.5 py-0.5 text-[9px] font-mono font-semibold tracking-widest rounded-sm border ${BADGE_META[eventTruth.lastEventType].className}`}
              >
                {BADGE_META[eventTruth.lastEventType].label}
              </span>
              {eventTruth.lastEventAt !== null && (
                <span className="tabular-nums">
                  {relativeTime(eventTruth.lastEventAt)}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ── C. Event list ── */}
      <div className="flex-1 bg-background" data-ocid="radar-event-list">
        {displayEvents.length === 0 ? (
          /* ── D. Empty state ── */
          <div
            className="flex flex-col items-center justify-center py-24 px-8 text-center gap-3"
            data-ocid="radar-empty-state"
          >
            <div className="w-10 h-10 rounded-full bg-card border border-border flex items-center justify-center mb-2">
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                className="text-muted-foreground"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="5" />
                <circle cx="12" cy="12" r="1" />
              </svg>
            </div>
            <p className="text-sm font-medium text-foreground">No events yet</p>
            <p className="text-xs text-muted-foreground max-w-sm leading-relaxed">
              Engine is scanning the universe. Events appear when release
              candidates cross meaningful thresholds.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/30">
            {displayEvents.map((event) => (
              <EventRow
                key={event.id}
                event={event}
                onSymbolClick={handleSymbolClick}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── E. Footer stats ── */}
      <div
        className="px-6 py-3 border-t border-border bg-card flex items-center justify-between gap-4 text-xs text-muted-foreground font-mono"
        data-ocid="radar-footer"
      >
        <span>
          Last event:{" "}
          <span className="text-foreground">
            {relativeTime(eventTruth.lastEventAt)}
          </span>
        </span>
        <span>
          Total captured:{" "}
          <span className="text-foreground tabular-nums">
            {radarEvents.length.toLocaleString()}
          </span>
        </span>
      </div>
    </div>
  );
}
