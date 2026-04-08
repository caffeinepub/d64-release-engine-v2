import { ChevronDown, ChevronRight } from "lucide-react";
import { useCallback, useState } from "react";
import { useCanonicalStore } from "../store/canonicalStore";
import { useDiagnosticsStore } from "../store/diagnosticsStore";
import { useRankingStore } from "../store/rankingStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";

// ── Helpers ────────────────────────────────────────────────────────────────

function fmtTs(ts: number | null, fallback = "Never"): string {
  if (!ts) return fallback;
  const age = Date.now() - ts;
  if (age < 60_000) return `${Math.floor(age / 1000)}s ago`;
  if (age < 3_600_000) return `${Math.floor(age / 60_000)}m ago`;
  return new Date(ts).toLocaleTimeString();
}

function fmtMs(ms: number | null, fallback = "N/A"): string {
  if (ms === null || ms === undefined) return fallback;
  return `${ms}ms`;
}

function fmtPct(n: number): string {
  return `${n.toFixed(1)}%`;
}

// ── Sub-components ─────────────────────────────────────────────────────────

function SectionRow({
  label,
  value,
  mono = true,
  accent,
}: {
  label: string;
  value: string | number;
  mono?: boolean;
  accent?: "success" | "warning" | "destructive" | "muted";
}) {
  const accentClass =
    {
      success: "text-success",
      warning: "text-warning",
      destructive: "text-destructive",
      muted: "text-muted-foreground",
    }[accent ?? ""] ?? "text-foreground";

  return (
    <div className="flex items-baseline gap-2 py-0.5">
      <span className="text-xs text-muted-foreground w-44 shrink-0">
        {label}
      </span>
      <span className={`text-xs ${mono ? "font-mono" : ""} ${accentClass}`}>
        {value}
      </span>
    </div>
  );
}

function CompactTable({
  headers,
  rows,
}: {
  headers: string[];
  rows: (string | number)[][];
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs font-mono">
        <thead>
          <tr className="border-b border-border">
            {headers.map((h) => (
              <th
                key={h}
                className="text-left text-muted-foreground py-1 pr-4 font-normal"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              key={String(row[0])}
              className="border-b border-border/40 hover:bg-muted/20"
            >
              {row.map((cell, j) => (
                <td key={headers[j] ?? j} className="py-1 pr-4">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusDot({
  status,
}: { status: "healthy" | "recovering" | "degraded" }) {
  const cls = {
    healthy: "bg-[oklch(var(--success))]",
    recovering: "bg-[oklch(var(--warning))]",
    degraded: "bg-destructive",
  }[status];
  return <span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${cls}`} />;
}

// ── Section Shell ──────────────────────────────────────────────────────────

interface SectionProps {
  id: string;
  title: string;
  summary: string;
  expanded: boolean;
  onToggle: (id: string) => void;
  children: React.ReactNode;
  badge?: React.ReactNode;
}

function Section({
  id,
  title,
  summary,
  expanded,
  onToggle,
  children,
  badge,
}: SectionProps) {
  return (
    <div
      className="border border-border rounded-md overflow-hidden"
      data-ocid={`diag-section-${id}`}
    >
      <button
        type="button"
        onClick={() => onToggle(id)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3 bg-card hover:bg-muted/30 transition-colors text-left"
        aria-expanded={expanded}
      >
        <div className="flex items-center gap-2 min-w-0">
          {expanded ? (
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          )}
          <span className="text-xs font-mono font-medium text-foreground tracking-wide">
            {title}
          </span>
          {badge}
        </div>
        <span className="text-xs font-mono text-muted-foreground shrink-0 truncate max-w-[50%] text-right">
          {summary}
        </span>
      </button>

      {expanded && (
        <div className="px-4 py-3 bg-background border-t border-border space-y-2">
          {children}
        </div>
      )}
    </div>
  );
}

// ── Section A: Hot Path Trace ──────────────────────────────────────────────

function SectionHotPath({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const trace = useDiagnosticsStore((s) => s.hotPathTrace);
  const sym = trace.selectedSymbol ?? "None";
  const tickAge = fmtTs(trace.lastTickAt);
  const summary = `Selected: ${sym} | Last tick: ${tickAge}`;

  return (
    <Section
      id="hot-path"
      title="A. HOT PATH TRACE"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <SectionRow
        label="Selected symbol"
        value={trace.selectedSymbol ?? "None"}
      />
      <SectionRow label="Last tick received" value={fmtTs(trace.lastTickAt)} />
      <SectionRow
        label="Fast path started"
        value={fmtTs(trace.fastPathStartAt, "N/A")}
      />
      <SectionRow
        label="Condition fired"
        value={trace.conditionFired ?? "None"}
      />
      <SectionRow label="State before" value={trace.stateBefore ?? "N/A"} />
      <SectionRow label="State after" value={trace.stateAfter ?? "N/A"} />
      <SectionRow label="Elapsed to UI update" value={fmtMs(trace.elapsedMs)} />
    </Section>
  );
}

// ── Section B: Tier Runtime Truth ─────────────────────────────────────────

function SectionTierRuntime({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const tierRuntime = useDiagnosticsStore((s) => s.tierRuntime);
  const totalSkipped = tierRuntime.reduce((acc, t) => acc + t.skippedCycles, 0);
  const summary = `Skipped: ${totalSkipped} cycles total`;

  const rows = tierRuntime.map((t) => [
    t.tier,
    `${t.targetCadenceMs / 1000}s`,
    t.actualCadenceMs ? `${t.actualCadenceMs}ms` : "—",
    t.avgComputeMs ? `${t.avgComputeMs}ms` : "—",
    t.skippedCycles,
    t.cycleBacklog,
  ]);

  return (
    <Section
      id="tier-runtime"
      title="B. TIER RUNTIME TRUTH"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <CompactTable
        headers={[
          "Tier",
          "Target",
          "Actual",
          "Avg Compute",
          "Skipped",
          "Backlog",
        ]}
        rows={rows}
      />
    </Section>
  );
}

// ── Section C: Eligibility Truth ──────────────────────────────────────────

function SectionEligibility({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const c = useDiagnosticsStore((s) => s.eligibilityCounts);
  const summary = `Ready: ${c.ready} | Decision: ${c.decisionEligible} | Ranking: ${c.rankingEligible} | Actionable: ${c.actionable}`;

  return (
    <Section
      id="eligibility"
      title="C. ELIGIBILITY TRUTH"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <div className="grid grid-cols-2 gap-x-8">
        <div>
          <SectionRow label="Tracked" value={c.tracked} />
          <SectionRow label="Discovery only" value={c.discoveryOnly} />
          <SectionRow label="Bootstrapping" value={c.bootstrapping} />
          <SectionRow label="Partial data" value={c.partial} />
          <SectionRow label="Data ready" value={c.ready} />
        </div>
        <div>
          <SectionRow
            label="Decision eligible"
            value={c.decisionEligible}
            accent="success"
          />
          <SectionRow
            label="Ranking eligible"
            value={c.rankingEligible}
            accent="success"
          />
          <SectionRow
            label="Actionable"
            value={c.actionable}
            accent={c.actionable > 0 ? "success" : "muted"}
          />
          <SectionRow label="Excluded" value={c.excluded} accent="muted" />
        </div>
      </div>
    </Section>
  );
}

// ── Section D: Freshness Truth ─────────────────────────────────────────────

function SectionFreshness({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const f = useDiagnosticsStore((s) => s.freshnessCounts);
  const summary = `15m: ${f.fresh15m}/${f.stale15m}/${f.failed15m} | 5m: ${f.fresh5m}/${f.stale5m}/${f.failed5m} | 1m: ${f.fresh1m}/${f.stale1m}/${f.failed1m}`;

  const rows = [
    ["15m", f.fresh15m, f.stale15m, f.failed15m],
    ["5m", f.fresh5m, f.stale5m, f.failed5m],
    ["1m", f.fresh1m, f.stale1m, f.failed1m],
  ];

  return (
    <Section
      id="freshness"
      title="D. FRESHNESS TRUTH"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <CompactTable headers={["TF", "Fresh", "Stale", "Failed"]} rows={rows} />

      {f.top3Stale.length > 0 && (
        <div className="mt-3">
          <p className="text-xs text-muted-foreground mb-1">
            Top stale symbols:
          </p>
          <div className="space-y-0.5">
            {f.top3Stale.map((entry) => (
              <div
                key={entry.symbol}
                className="text-xs font-mono text-warning"
              >
                {entry.symbol} — {entry.reason} —{" "}
                {Math.floor(entry.ageMs / 60_000)}m old
              </div>
            ))}
          </div>
        </div>
      )}
    </Section>
  );
}

// ── Section E: Event Truth ─────────────────────────────────────────────────

function SectionEventTruth({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const e = useDiagnosticsStore((s) => s.eventTruth);
  const summary = `Emitted: ${e.emittedCount} | Suppressed: ${e.suppressedCount}`;

  return (
    <Section
      id="event-truth"
      title="E. EVENT TRUTH"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <SectionRow label="Considered" value={e.consideredCount} />
      <SectionRow
        label="Emitted"
        value={e.emittedCount}
        accent={e.emittedCount > 0 ? "success" : "muted"}
      />
      <SectionRow label="Suppressed" value={e.suppressedCount} />
      <SectionRow label="No-change cycles" value={e.noChangeCycles} />
      <SectionRow label="Last event type" value={e.lastEventType ?? "None"} />
      <SectionRow label="Last event at" value={fmtTs(e.lastEventAt)} />
    </Section>
  );
}

// ── Section F: Ranking Truth ───────────────────────────────────────────────

const UIAK_COMPONENT_LABELS: [string, string][] = [
  ["asymmetry", "Asymmetry (×0.18)"],
  ["accumulationQuality", "Accum Quality (×0.16)"],
  ["compressionQuality", "Compr Quality (×0.14)"],
  ["triggerProximity", "Trigger Prox (×0.12)"],
  ["moveWorthTrading", "Move Worth (×0.10)"],
  ["continuationPotential", "Continuation (×0.10)"],
  ["roomToExpand", "Room to Expand (×0.08)"],
  ["notTooLate", "Not Too Late (×0.06)"],
  ["notTooSpent", "Not Too Spent (×0.04)"],
  ["reliability", "Reliability (×0.02)"],
];

const PENALTY_LABELS: [string, string][] = [
  ["macroDominancePenalty", "Macro Dominance"],
  ["dataInvalidPenalty", "Data Invalid"],
  ["blowOffPenalty", "Blow-Off"],
  ["noisePenalty", "Noise"],
];

function SectionRankingTruth({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const ranking = useRankingStore((s) => s);
  const snapshots = useCanonicalStore((s) => s.snapshots);
  const selectedSymbol = useSelectedSymbolStore((s) => s.selectedSymbol);

  const boardStatus = ranking.isBoardLive ? "LIVE" : "CACHED";
  const summary = `Board: ${boardStatus} | Last recompute: ${fmtTs(ranking.lastRecomputeAt, "Never")}`;

  const selectedSnap = selectedSymbol
    ? snapshots.get(selectedSymbol)
    : undefined;
  const top3 = ranking.top5
    .slice(0, 3)
    .map((sym) => snapshots.get(sym))
    .filter(Boolean);

  return (
    <Section
      id="ranking-truth"
      title="F. RANKING TRUTH"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <SectionRow
        label="Last recompute"
        value={fmtTs(ranking.lastRecomputeAt, "Never")}
      />
      <SectionRow
        label="Last invalidation reason"
        value={ranking.lastInvalidationReason ?? "None"}
      />
      <SectionRow
        label="Last Top 5 change"
        value={fmtTs(ranking.lastTop5ChangeAt, "Never")}
      />
      <SectionRow
        label="Board status"
        value={boardStatus}
        accent={ranking.isBoardLive ? "success" : "warning"}
      />

      {/* Selected symbol UIAK breakdown */}
      {selectedSnap ? (
        <div className="mt-3 pt-3 border-t border-border/60">
          <p className="text-xs text-muted-foreground mb-2">
            UIAK breakdown —{" "}
            <span className="font-mono text-foreground">
              {selectedSnap.symbol}
            </span>{" "}
            <span className="font-mono text-primary">
              {selectedSnap.scoring.uiak.toFixed(1)}
            </span>
          </p>
          <div className="grid grid-cols-2 gap-x-6">
            <div>
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wide">
                Components
              </p>
              {UIAK_COMPONENT_LABELS.map(([key, label]) => (
                <div key={key} className="flex justify-between gap-2 py-0.5">
                  <span className="text-[11px] text-muted-foreground">
                    {label}
                  </span>
                  <span className="text-[11px] font-mono">
                    {(
                      selectedSnap.scoring.uiakComponents[
                        key as keyof typeof selectedSnap.scoring.uiakComponents
                      ] ?? 0
                    ).toFixed(1)}
                  </span>
                </div>
              ))}
            </div>
            <div>
              <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wide">
                Penalties
              </p>
              {PENALTY_LABELS.map(([key, label]) => (
                <div key={key} className="flex justify-between gap-2 py-0.5">
                  <span className="text-[11px] text-muted-foreground">
                    {label}
                  </span>
                  <span className="text-[11px] font-mono text-destructive">
                    -
                    {(
                      selectedSnap.scoring.uiakPenalties[
                        key as keyof typeof selectedSnap.scoring.uiakPenalties
                      ] ?? 0
                    ).toFixed(1)}
                  </span>
                </div>
              ))}
              <div className="mt-2 pt-2 border-t border-border/60">
                <p className="text-[10px] text-muted-foreground mb-1 uppercase tracking-wide">
                  REL Model
                </p>
                <SectionRow
                  label="Runtime cap"
                  value={selectedSnap.scoring.rel.runtimeCap.toFixed(2)}
                />
                <SectionRow
                  label="Data cap"
                  value={selectedSnap.scoring.rel.dataCap.toFixed(2)}
                />
                <SectionRow
                  label="Signal REL"
                  value={selectedSnap.scoring.rel.signalRel.toFixed(1)}
                />
                <SectionRow
                  label="Final REL"
                  value={selectedSnap.scoring.rel.finalRel.toFixed(1)}
                  accent={
                    selectedSnap.scoring.rel.finalRel === 0
                      ? "destructive"
                      : "success"
                  }
                />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground mt-2">
          No symbol selected — select one in the Board tab for UIAK breakdown.
        </p>
      )}

      {/* Top 3 inline */}
      {top3.length > 0 && (
        <div className="mt-3 pt-3 border-t border-border/60">
          <p className="text-xs text-muted-foreground mb-2">
            Top {top3.length} ranking snapshot
          </p>
          <div className="space-y-2">
            {top3.map((snap, idx) => {
              if (!snap) return null;
              const c = snap.scoring.uiakComponents;
              return (
                <div
                  key={snap.symbol}
                  className="flex items-baseline gap-3 text-xs font-mono"
                >
                  <span className="text-muted-foreground w-4 shrink-0">
                    #{idx + 1}
                  </span>
                  <span className="text-foreground font-medium w-24 shrink-0">
                    {snap.symbol}
                  </span>
                  <span className="text-primary w-10 shrink-0">
                    {snap.scoring.uiak.toFixed(1)}
                  </span>
                  <span className="text-muted-foreground text-[11px]">
                    Asym: {c.asymmetry.toFixed(1)} | Accum:{" "}
                    {c.accumulationQuality.toFixed(1)} | Compr:{" "}
                    {c.compressionQuality.toFixed(1)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </Section>
  );
}

// ── Section G: Fetch Health ───────────────────────────────────────────────

function SectionFetchHealth({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const fh = useDiagnosticsStore((s) => s.fetchHealth);
  const total = fh.healthyFetchCount + fh.failedFetchCount;
  const pct =
    total > 0
      ? fmtPct((fh.healthyFetchCount / total) * 100)
      : `${fh.healthPercent}%`;
  const summary = `Healthy: ${fh.healthyFetchCount} | Failed: ${fh.failedFetchCount} | Health: ${pct}`;

  const statusAccent = (
    {
      healthy: "success",
      recovering: "warning",
      degraded: "destructive",
    } as const
  )[fh.recoveryStatus];

  const statusLabel = fh.recoveryStatus.toUpperCase();
  const barPct = Math.max(0, Math.min(100, fh.healthPercent));

  return (
    <Section
      id="fetch-health"
      title="G. FETCH HEALTH"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
    >
      <SectionRow label="Healthy fetch count" value={fh.healthyFetchCount} />
      <SectionRow
        label="Failed fetch count"
        value={fh.failedFetchCount}
        accent={fh.failedFetchCount > 0 ? "warning" : "muted"}
      />
      <SectionRow
        label="Last fetch failure"
        value={
          fh.lastFailure
            ? `${fh.lastFailure.symbol} at ${fmtTs(fh.lastFailure.at)} — ${fh.lastFailure.reason}`
            : "None"
        }
        accent={fh.lastFailure ? "warning" : "muted"}
      />
      <div className="flex items-center gap-2 py-0.5">
        <span className="text-xs text-muted-foreground w-44 shrink-0">
          Recovery status
        </span>
        <StatusDot status={fh.recoveryStatus} />
        <span className={`text-xs font-mono text-${statusAccent}`}>
          {statusLabel}
        </span>
      </div>

      {/* Health bar */}
      <div className="mt-2">
        <div className="flex justify-between text-xs text-muted-foreground mb-1">
          <span>Overall fetch health</span>
          <span className="font-mono">{barPct.toFixed(0)}%</span>
        </div>
        <div className="h-1.5 bg-muted rounded-full overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-500 ${
              barPct >= 90
                ? "bg-[oklch(var(--success))]"
                : barPct >= 50
                  ? "bg-[oklch(var(--warning))]"
                  : "bg-destructive"
            }`}
            style={{ width: `${barPct}%` }}
          />
        </div>
      </div>
    </Section>
  );
}

// ── Section H: Error Log ──────────────────────────────────────────────────

function SectionErrorLog({
  expanded,
  onToggle,
}: { expanded: boolean; onToggle: (id: string) => void }) {
  const errors = useDiagnosticsStore((s) => s.errorLog);
  const recent = errors.slice(0, 20);
  const summary = `${errors.length} error${errors.length !== 1 ? "s" : ""} logged`;

  return (
    <Section
      id="error-log"
      title="H. ERROR LOG"
      summary={summary}
      expanded={expanded}
      onToggle={onToggle}
      badge={
        errors.length > 0 ? (
          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-destructive/20 text-destructive border border-destructive/30">
            {errors.length}
          </span>
        ) : undefined
      }
    >
      {recent.length === 0 ? (
        <p className="text-xs text-success">
          No errors logged — engine running cleanly.
        </p>
      ) : (
        <div className="space-y-1">
          {recent.map((entry) => (
            <div
              key={`${entry.at}-${entry.type}-${entry.symbol ?? "global"}`}
              className="flex gap-2 items-baseline text-xs font-mono"
            >
              <span className="text-muted-foreground shrink-0 w-16">
                {fmtTs(entry.at)}
              </span>
              <span className="text-warning shrink-0 w-24 truncate">
                {entry.type}
              </span>
              <span className="text-muted-foreground shrink-0 w-24 truncate">
                {entry.symbol ?? "—"}
              </span>
              <span className="text-foreground flex-1 truncate">
                {entry.reason}
              </span>
              {entry.count > 1 && (
                <span className="text-muted-foreground shrink-0">
                  ×{entry.count}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
    </Section>
  );
}

// ── Main Page ──────────────────────────────────────────────────────────────

const ALL_SECTION_IDS = [
  "hot-path",
  "tier-runtime",
  "eligibility",
  "freshness",
  "event-truth",
  "ranking-truth",
  "fetch-health",
  "error-log",
];

export default function DiagnosticsPage() {
  const [expandedSections, setExpandedSections] = useState<string[]>([]);

  const toggleSection = useCallback((id: string) => {
    setExpandedSections((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id],
    );
  }, []);

  const allExpanded = expandedSections.length === ALL_SECTION_IDS.length;

  const toggleAll = useCallback(() => {
    setExpandedSections(allExpanded ? [] : [...ALL_SECTION_IDS]);
  }, [allExpanded]);

  const isExpanded = (id: string) => expandedSections.includes(id);

  return (
    <div
      className="p-4 md:p-6 space-y-4 max-w-5xl mx-auto"
      data-ocid="diagnostics-page"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-lg font-mono font-semibold tracking-widest text-foreground uppercase">
            Diagnostics
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Full engine runtime transparency. All sections collapsed by default.
          </p>
        </div>
        <button
          type="button"
          onClick={toggleAll}
          className="shrink-0 text-xs font-mono px-3 py-1.5 border border-border rounded hover:bg-muted/40 transition-colors text-muted-foreground"
          data-ocid="diag-toggle-all"
        >
          {allExpanded ? "COLLAPSE ALL" : "EXPAND ALL"}
        </button>
      </div>

      {/* Sections */}
      <div className="space-y-2">
        <SectionHotPath
          expanded={isExpanded("hot-path")}
          onToggle={toggleSection}
        />
        <SectionTierRuntime
          expanded={isExpanded("tier-runtime")}
          onToggle={toggleSection}
        />
        <SectionEligibility
          expanded={isExpanded("eligibility")}
          onToggle={toggleSection}
        />
        <SectionFreshness
          expanded={isExpanded("freshness")}
          onToggle={toggleSection}
        />
        <SectionEventTruth
          expanded={isExpanded("event-truth")}
          onToggle={toggleSection}
        />
        <SectionRankingTruth
          expanded={isExpanded("ranking-truth")}
          onToggle={toggleSection}
        />
        <SectionFetchHealth
          expanded={isExpanded("fetch-health")}
          onToggle={toggleSection}
        />
        <SectionErrorLog
          expanded={isExpanded("error-log")}
          onToggle={toggleSection}
        />
      </div>
    </div>
  );
}
