import { useCanonicalStore } from "../store/canonicalStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";
import type {
  CanonicalSymbolSnapshot,
  DataHealthClass,
  ReleaseLifecycleState,
  SimplifiedReadinessLabel,
  UIAKComponents,
} from "../types";

// ─── Helpers ─────────────────────────────────────────────────────────────────

function fmtAge(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ago`;
}

function fmtTs(ts: number | null): string {
  if (!ts) return "—";
  return fmtAge(Date.now() - ts);
}

function fmtPrice(p: number): string {
  if (p >= 1000) return p.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (p >= 1) return p.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return p.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

// ─── Score bar ───────────────────────────────────────────────────────────────

function ScoreBar({ value, max = 100 }: { value: number; max?: number }) {
  const pct = Math.min(100, Math.max(0, (value / max) * 100));
  return (
    <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
      <div
        className="h-full rounded-full bg-primary transition-smooth"
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

// ─── Pass/fail chip ──────────────────────────────────────────────────────────

function PassFail({ pass }: { pass: boolean }) {
  return pass ? (
    <span className="text-[10px] font-mono font-bold text-success">PASS</span>
  ) : (
    <span className="text-[10px] font-mono font-bold text-destructive">
      FAIL
    </span>
  );
}

// ─── Readiness label color ────────────────────────────────────────────────────

function readinessColor(label: SimplifiedReadinessLabel): string {
  switch (label) {
    case "LOADED":
      return "text-info border-info/40 bg-info/10";
    case "ARMED":
      return "text-primary border-primary/40 bg-primary/10";
    case "IGNITING":
      return "text-success border-success bg-success-subtle";
    case "EXPANDING":
      return "text-success border-success bg-success-subtle";
    case "EXHAUSTING":
      return "text-destructive border-destructive/40 bg-destructive/10";
    case "COMPRESSING":
      return "text-warning border-warning bg-warning-subtle";
    case "ACCUMULATING":
      return "text-warning border-warning bg-warning-subtle";
    default:
      return "text-muted-foreground border-border bg-muted";
  }
}

function stateColor(state: ReleaseLifecycleState): string {
  if (
    state === "ENTRY_NOW" ||
    state === "IGNITION" ||
    state === "EXPANSION_ACTIVE"
  )
    return "text-success";
  if (state === "LOADED" || state === "ARMED") return "text-info";
  if (state === "INVALIDATED" || state === "EXIT_NOW")
    return "text-destructive";
  if (
    state === "BLOW_OFF_RISK" ||
    state === "EXHAUST_RISK" ||
    state === "EXIT_PRESSURE"
  )
    return "text-warning";
  return "text-muted-foreground";
}

function dataHealthColor(cls: DataHealthClass): string {
  switch (cls) {
    case "DATA_READY":
      return "text-success border-success bg-success-subtle";
    case "DATA_PARTIAL":
      return "text-warning border-warning bg-warning-subtle";
    case "DATA_BOOTSTRAPPING":
      return "text-info border-info/40 bg-info/10";
    case "DATA_STALE":
      return "text-warning border-warning bg-warning-subtle";
    case "FETCH_FAILED":
      return "text-destructive border-destructive/40 bg-destructive/10";
    case "DATA_DEGRADED":
      return "text-destructive border-destructive/40 bg-destructive/10";
  }
}

// ─── Section wrapper ─────────────────────────────────────────────────────────

function Section({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-lg border border-border bg-card p-4 space-y-3 ${className}`}
    >
      <h3 className="text-[11px] font-mono font-bold tracking-widest text-muted-foreground uppercase">
        {title}
      </h3>
      {children}
    </div>
  );
}

// ─── Component row ────────────────────────────────────────────────────────────

function ComponentRow({
  label,
  value,
  threshold,
  isLimiting = false,
  hideThreshold = false,
}: {
  label: string;
  value: number;
  threshold?: number;
  isLimiting?: boolean;
  hideThreshold?: boolean;
}) {
  const pass = threshold !== undefined ? value >= threshold : true;
  return (
    <div
      className={`space-y-1 rounded px-2 py-1.5 ${isLimiting ? "bg-warning/5 border border-warning/30" : ""}`}
    >
      <div className="flex items-center justify-between text-xs">
        <span
          className={`font-mono ${isLimiting ? "text-warning" : "text-muted-foreground"}`}
        >
          {isLimiting && "⚠ "}
          {label}
        </span>
        <div className="flex items-center gap-2">
          <span
            className={`font-mono font-bold tabular-nums ${
              value >= 70
                ? "text-success"
                : value >= 50
                  ? "text-warning"
                  : "text-destructive"
            }`}
          >
            {value.toFixed(1)}
          </span>
          {!hideThreshold && threshold !== undefined && (
            <PassFail pass={pass} />
          )}
        </div>
      </div>
      <ScoreBar value={value} />
      {!hideThreshold && threshold !== undefined && (
        <div className="text-[10px] font-mono text-muted-foreground">
          threshold: ≥{threshold}
        </div>
      )}
    </div>
  );
}

// ─── UIAK component row ───────────────────────────────────────────────────────

function UIAKRow({
  label,
  weight,
  value,
}: { label: string; weight: string; value: number }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-mono text-muted-foreground">{label}</span>
        <div className="flex items-center gap-3">
          <span className="text-[10px] text-muted-foreground/60 font-mono">
            {weight}
          </span>
          <span
            className={`font-mono font-bold tabular-nums text-sm ${
              value >= 70
                ? "text-success"
                : value >= 50
                  ? "text-warning"
                  : "text-destructive"
            }`}
          >
            {value.toFixed(1)}
          </span>
        </div>
      </div>
      <ScoreBar value={value} />
    </div>
  );
}

// ─── Entry coefficient logic ──────────────────────────────────────────────────

interface EntrySubcomponents {
  context15m: number;
  compression5m: number;
  accumulation5m: number;
  trigger1m: number;
  orderflow: number;
  reliability: number;
  entryCoefficient: number;
  limitingFactor:
    | "context15m"
    | "compression5m"
    | "accumulation5m"
    | "trigger1m"
    | "orderflow"
    | "entryCoefficient"
    | null;
}

function computeEntrySubcomponents(c: UIAKComponents): EntrySubcomponents {
  const context15m = c.asymmetry * 0.6 + c.moveWorthTrading * 0.4;
  const compression5m = c.compressionQuality;
  const accumulation5m = c.accumulationQuality;
  const trigger1m = c.triggerProximity;
  const orderflow = c.asymmetry * 0.5 + c.continuationPotential * 0.5;
  const reliability = c.reliability;

  // EntryCoefficient: weighted average of the 5 subcomponents
  // Weights must match scoringEngine.ts exactly: context×0.20, compression×0.25, accumulation×0.25, trigger×0.20, orderflow×0.10
  const entryCoefficient =
    context15m * 0.2 +
    compression5m * 0.25 +
    accumulation5m * 0.25 +
    trigger1m * 0.2 +
    orderflow * 0.1;

  // Thresholds: compression≥50, accumulation≥65, trigger≥55, orderflow≥60, entry≥70
  const thresholds: Record<string, { val: number; req: number }> = {
    compression5m: { val: compression5m, req: 50 },
    accumulation5m: { val: accumulation5m, req: 65 },
    trigger1m: { val: trigger1m, req: 55 },
    orderflow: { val: orderflow, req: 60 },
    entryCoefficient: { val: entryCoefficient, req: 70 },
  };

  // Find most limiting factor (lowest pct to threshold among failing ones, or overall lowest gap)
  let worstKey: string | null = null;
  let worstRatio = Number.POSITIVE_INFINITY;
  for (const [key, { val, req }] of Object.entries(thresholds)) {
    const ratio = val / req; // <1 means failing, lower = worse
    if (ratio < worstRatio) {
      worstRatio = ratio;
      worstKey = key;
    }
  }

  return {
    context15m,
    compression5m,
    accumulation5m,
    trigger1m,
    orderflow,
    reliability,
    entryCoefficient,
    limitingFactor: worstKey as EntrySubcomponents["limitingFactor"],
  };
}

// ─── No symbol state ──────────────────────────────────────────────────────────

function NoSymbolState() {
  return (
    <div
      className="flex flex-col items-center justify-center min-h-[40vh] text-center gap-3 p-8"
      data-ocid="entry-no-symbol"
    >
      <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-2">
        <span className="text-2xl text-muted-foreground">↗</span>
      </div>
      <p className="text-muted-foreground text-sm max-w-xs leading-relaxed">
        No symbol selected — click a symbol from the Board or Pressure
        Candidates to analyze it.
      </p>
    </div>
  );
}

// ─── Entry coefficient section ────────────────────────────────────────────────

function EntryCoefficientSection({ snap }: { snap: CanonicalSymbolSnapshot }) {
  const c = snap.scoring.uiakComponents;
  const sub = computeEntrySubcomponents(c);
  const state = snap.engine.canonicalState;
  const reliabilityPass = sub.reliability >= 60;

  const entryColor =
    sub.entryCoefficient >= 70
      ? "text-success"
      : sub.entryCoefficient >= 50
        ? "text-warning"
        : "text-destructive";

  return (
    <Section title="ENTRY COEFFICIENT">
      {/* Big number */}
      <div
        className="flex items-baseline gap-3"
        data-ocid="entry-coefficient-value"
      >
        <span
          className={`text-4xl font-display font-bold tabular-nums ${entryColor}`}
        >
          {sub.entryCoefficient.toFixed(1)}
        </span>
        <span className="text-muted-foreground text-sm font-mono">/ 100</span>
      </div>

      {/* State banner */}
      {(state === "LOADED" || state === "ARMED" || state === "ENTRY_NOW") && (
        <div
          className={`rounded px-3 py-2 text-sm font-mono font-bold border ${
            state === "LOADED"
              ? "text-info border-info/40 bg-info/10"
              : state === "ARMED"
                ? "text-primary border-primary/40 bg-primary/10"
                : "text-success border-success bg-success-subtle"
          }`}
          data-ocid="entry-state-banner"
        >
          {state === "LOADED" && "LOADED — All conditions met"}
          {state === "ARMED" && "ARMED — Trigger proximity active"}
          {state === "ENTRY_NOW" && "ENTRY_NOW — Enter here"}
        </div>
      )}

      {/* Subcomponents */}
      <div className="space-y-1.5 pt-1">
        <ComponentRow
          label="Context 15m"
          value={sub.context15m}
          hideThreshold
          isLimiting={sub.limitingFactor === "context15m"}
        />
        <ComponentRow
          label="Compression 5m"
          value={sub.compression5m}
          threshold={50}
          isLimiting={sub.limitingFactor === "compression5m"}
        />
        <ComponentRow
          label="Accumulation 5m"
          value={sub.accumulation5m}
          threshold={65}
          isLimiting={sub.limitingFactor === "accumulation5m"}
        />
        <ComponentRow
          label="Trigger 1m"
          value={sub.trigger1m}
          threshold={55}
          isLimiting={sub.limitingFactor === "trigger1m"}
        />
        <ComponentRow
          label="Orderflow Confirm"
          value={sub.orderflow}
          threshold={60}
          isLimiting={sub.limitingFactor === "orderflow"}
        />
        <ComponentRow
          label="Entry Coefficient"
          value={sub.entryCoefficient}
          threshold={70}
          isLimiting={sub.limitingFactor === "entryCoefficient"}
        />
      </div>

      {/* Reliability gate */}
      <div className="flex items-center justify-between rounded border border-border px-3 py-2 bg-muted/30">
        <span className="text-xs font-mono text-muted-foreground">
          RELIABILITY GATE
        </span>
        <div className="flex items-center gap-2">
          <span
            className={`text-sm font-mono font-bold tabular-nums ${reliabilityPass ? "text-success" : "text-destructive"}`}
          >
            {sub.reliability.toFixed(1)}
          </span>
          <span
            className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
              reliabilityPass
                ? "text-success border border-success bg-success-subtle"
                : "text-destructive border border-destructive/40 bg-destructive/10"
            }`}
          >
            {reliabilityPass ? "PASS" : "FAIL"} ≥60
          </span>
        </div>
      </div>
    </Section>
  );
}

// ─── Blocker & invalidation section ──────────────────────────────────────────

function BlockerSection({ snap }: { snap: CanonicalSymbolSnapshot }) {
  const { engine } = snap;
  const hasContent = engine.blocker || engine.isInvalidated;
  if (!hasContent) {
    return (
      <Section title="BLOCKER & INVALIDATION">
        <div className="space-y-2">
          <p className="text-xs text-success font-mono">
            No blockers — symbol is clear
          </p>
          <EligibilityGrid engine={engine} />
        </div>
      </Section>
    );
  }

  return (
    <Section title="BLOCKER & INVALIDATION">
      <div className="space-y-3">
        {engine.isInvalidated && (
          <div
            className="rounded border border-destructive/50 bg-destructive/10 px-3 py-2"
            data-ocid="entry-invalidated-banner"
          >
            <span className="text-sm font-mono font-bold text-destructive">
              INVALIDATED
            </span>
            <p className="text-xs text-muted-foreground mt-0.5">
              Setup structure is no longer valid. No entry or ranking decisions
              valid.
            </p>
          </div>
        )}
        {engine.blocker && (
          <div
            className="rounded border border-destructive/30 bg-destructive/5 px-3 py-2 space-y-1"
            data-ocid="entry-blocker"
          >
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-mono font-bold text-destructive uppercase tracking-wider">
                Primary Blocker
              </span>
            </div>
            <p className="text-sm font-mono text-warning">{engine.blocker}</p>
          </div>
        )}
        <EligibilityGrid engine={engine} />
      </div>
    </Section>
  );
}

function EligibilityGrid({
  engine,
}: { engine: CanonicalSymbolSnapshot["engine"] }) {
  return (
    <div className="grid grid-cols-3 gap-2" data-ocid="entry-eligibility-grid">
      {[
        { label: "Decision", val: engine.isDecisionEligible },
        { label: "Ranking", val: engine.isRankingEligible },
        { label: "Actionable", val: engine.isActionable },
      ].map(({ label, val }) => (
        <div
          key={label}
          className="rounded border border-border bg-background p-2 text-center"
        >
          <div className="text-[10px] font-mono text-muted-foreground">
            {label}
          </div>
          <div
            className={`text-xs font-mono font-bold mt-0.5 ${val ? "text-success" : "text-destructive"}`}
          >
            {val ? "YES" : "NO"}
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── UIAK breakdown section ───────────────────────────────────────────────────

function UIAKSection({ snap }: { snap: CanonicalSymbolSnapshot }) {
  const { scoring } = snap;
  const { uiakComponents: c, uiakPenalties: p, rel } = scoring;

  const uiakColor =
    scoring.uiak >= 66
      ? "text-success"
      : scoring.uiak >= 51
        ? "text-info"
        : scoring.uiak >= 36
          ? "text-warning"
          : "text-destructive";

  const relColor =
    rel.finalRel >= 60
      ? "text-success"
      : rel.finalRel >= 30
        ? "text-warning"
        : "text-destructive";

  const penalties: { label: string; val: number }[] = [
    { label: "MacroDominance Penalty", val: p.macroDominancePenalty },
    { label: "Data Invalid Penalty", val: p.dataInvalidPenalty },
    { label: "BlowOff Penalty", val: p.blowOffPenalty },
    { label: "Noise Penalty", val: p.noisePenalty },
  ].filter((x) => x.val > 0);

  return (
    <Section title={`UIAK SCORE: ${scoring.uiak.toFixed(1)}`}>
      {/* Big score */}
      <div className="flex items-baseline gap-3" data-ocid="entry-uiak-score">
        <span
          className={`text-4xl font-display font-bold tabular-nums ${uiakColor}`}
        >
          {scoring.uiak.toFixed(1)}
        </span>
        <span className="text-muted-foreground text-sm font-mono">/ 100</span>
      </div>

      {/* Components */}
      <div className="space-y-2 pt-1">
        <UIAKRow label="Asymmetry" weight="18%" value={c.asymmetry} />
        <UIAKRow
          label="Accumulation Quality"
          weight="16%"
          value={c.accumulationQuality}
        />
        <UIAKRow
          label="Compression Quality"
          weight="14%"
          value={c.compressionQuality}
        />
        <UIAKRow
          label="Trigger Proximity"
          weight="12%"
          value={c.triggerProximity}
        />
        <UIAKRow
          label="Move Worth Trading"
          weight="10%"
          value={c.moveWorthTrading}
        />
        <UIAKRow
          label="Continuation Potential"
          weight="10%"
          value={c.continuationPotential}
        />
        <UIAKRow label="Room To Expand" weight="8%" value={c.roomToExpand} />
        <UIAKRow label="Not Too Late" weight="6%" value={c.notTooLate} />
        <UIAKRow label="Not Too Spent" weight="4%" value={c.notTooSpent} />
        <UIAKRow label="Reliability" weight="2%" value={c.reliability} />
      </div>

      {/* Penalties */}
      {penalties.length > 0 && (
        <div
          className="rounded border border-destructive/20 bg-destructive/5 p-3 space-y-1.5"
          data-ocid="entry-uiak-penalties"
        >
          <div className="text-[10px] font-mono font-bold text-destructive uppercase tracking-wider mb-2">
            Active Penalties
          </div>
          {penalties.map(({ label, val }) => (
            <div
              key={label}
              className="flex items-center justify-between text-xs"
            >
              <span className="font-mono text-muted-foreground">{label}</span>
              <span className="font-mono font-bold text-destructive tabular-nums">
                −{val.toFixed(1)}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* REL Model */}
      <div
        className="rounded border border-border bg-muted/20 p-3 space-y-2"
        data-ocid="entry-rel-model"
      >
        <div className="text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider">
          REL Model
        </div>

        {rel.finalRel === 0 && (
          <div className="rounded bg-destructive/10 border border-destructive/30 px-2 py-1.5">
            <p className="text-xs font-mono text-destructive">
              REL = 0: Symbol unreliable — no ranking or entry decisions valid
            </p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          {[
            {
              label: "RuntimeCap",
              val: rel.runtimeCap,
              fmt: (v: number) => v.toFixed(2),
            },
            {
              label: "DataCap",
              val: rel.dataCap,
              fmt: (v: number) => v.toFixed(2),
            },
            {
              label: "Signal REL",
              val: rel.signalRel,
              fmt: (v: number) => v.toFixed(1),
            },
          ].map(({ label, val, fmt }) => (
            <div key={label} className="flex flex-col">
              <span className="text-[10px] font-mono text-muted-foreground">
                {label}
              </span>
              <span className="text-sm font-mono font-bold text-foreground tabular-nums">
                {fmt(val)}
              </span>
            </div>
          ))}
          <div className="flex flex-col">
            <span className="text-[10px] font-mono text-muted-foreground">
              Final REL
            </span>
            <span
              className={`text-sm font-mono font-bold tabular-nums ${relColor}`}
            >
              {rel.finalRel.toFixed(1)}
            </span>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ─── Runtime / data truth section ────────────────────────────────────────────

function RuntimeDataSection({ snap }: { snap: CanonicalSymbolSnapshot }) {
  const { market, data } = snap;

  const freshIcon = (fresh: boolean) =>
    fresh ? (
      <span className="text-success text-[10px] font-mono">FRESH</span>
    ) : (
      <span className="text-warning text-[10px] font-mono">STALE</span>
    );

  const fetchHealthColor =
    data.fetchHealthState === "healthy"
      ? "text-success"
      : data.fetchHealthState === "degraded"
        ? "text-warning"
        : "text-destructive";

  return (
    <Section title="RUNTIME & DATA TRUTH">
      {/* Data health class */}
      <div className="flex items-center gap-2" data-ocid="entry-data-health">
        <span className="text-[10px] font-mono text-muted-foreground">
          Health Class
        </span>
        <span
          className={`inline-block px-2 py-0.5 text-xs font-mono font-bold rounded border ${dataHealthColor(data.dataHealthClass)}`}
        >
          {data.dataHealthClass}
        </span>
      </div>

      {/* Bootstrapping warning */}
      {data.isBootstrapping && (
        <div className="rounded border border-info/40 bg-info/10 px-3 py-2">
          <p className="text-xs font-mono text-info">
            BOOTSTRAPPING — Awaiting sufficient data
          </p>
        </div>
      )}

      {/* Stale reason */}
      {data.staleReason && (
        <div className="rounded border border-warning bg-warning-subtle px-3 py-2">
          <span className="text-[10px] font-mono text-muted-foreground block mb-0.5">
            Stale Reason
          </span>
          <p className="text-xs font-mono text-warning">{data.staleReason}</p>
        </div>
      )}

      {/* Per-timeframe freshness */}
      <div
        className="rounded border border-border bg-background p-3 space-y-2"
        data-ocid="entry-freshness"
      >
        <div className="text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider mb-1">
          Timeframe Freshness
        </div>
        {[
          { tf: "15m", f: market.freshness15m },
          { tf: "5m", f: market.freshness5m },
          { tf: "1m", f: market.freshness1m },
        ].map(({ tf, f }) => (
          <div key={tf} className="flex items-center justify-between text-xs">
            <span className="font-mono text-muted-foreground w-6">{tf}</span>
            <div className="flex items-center gap-2">
              {freshIcon(f.isFresh)}
              <span className="font-mono text-muted-foreground text-[10px]">
                {fmtAge(f.ageMs)}
              </span>
            </div>
          </div>
        ))}
      </div>

      {/* Fetch health */}
      <div
        className="rounded border border-border bg-background p-3 space-y-2"
        data-ocid="entry-fetch-health"
      >
        <div className="text-[10px] font-mono font-bold text-muted-foreground uppercase tracking-wider mb-1">
          Fetch Health
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div>
            <div className="text-[10px] font-mono text-muted-foreground">
              Failure Count
            </div>
            <div
              className={`font-mono font-bold tabular-nums ${data.fetchFailureCount > 0 ? "text-warning" : "text-success"}`}
            >
              {data.fetchFailureCount}
            </div>
          </div>
          <div>
            <div className="text-[10px] font-mono text-muted-foreground">
              Last Success
            </div>
            <div className="font-mono text-foreground">
              {fmtTs(market.lastSuccessfulFetchAt)}
            </div>
          </div>
          {market.lastFailedFetchAt && (
            <div className="col-span-2">
              <div className="text-[10px] font-mono text-muted-foreground">
                Last Failure
              </div>
              <div className="font-mono text-warning">
                {fmtTs(market.lastFailedFetchAt)} · {data.fetchFailureCount}{" "}
                failures
              </div>
            </div>
          )}
          <div className="col-span-2">
            <div className="text-[10px] font-mono text-muted-foreground">
              Fetch Health State
            </div>
            <div
              className={`font-mono font-bold uppercase ${fetchHealthColor}`}
            >
              {data.fetchHealthState}
            </div>
          </div>
        </div>
      </div>
    </Section>
  );
}

// ─── Header section ───────────────────────────────────────────────────────────

function SymbolHeader({ snap }: { snap: CanonicalSymbolSnapshot }) {
  const changePos = snap.market.priceChangePercent >= 0;

  return (
    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-border">
      <div className="space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <h2
            className="text-2xl font-display font-bold text-foreground"
            data-ocid="entry-symbol-name"
          >
            {snap.symbol}
          </h2>
          <span
            className={`inline-block px-2 py-0.5 rounded border text-xs font-mono font-bold ${readinessColor(snap.engine.simplifiedLabel)}`}
          >
            {snap.engine.simplifiedLabel}
          </span>
          <span
            className={`inline-block px-2 py-0.5 rounded border text-[10px] font-mono ${dataHealthColor(snap.data.dataHealthClass)}`}
          >
            {snap.data.dataHealthClass}
          </span>
        </div>
        <div
          className={`text-[11px] font-mono uppercase tracking-wider ${stateColor(snap.engine.canonicalState)}`}
        >
          {snap.engine.canonicalState}
        </div>
      </div>
      <div className="text-right">
        <div
          className="text-xl font-display font-bold tabular-nums text-foreground"
          data-ocid="entry-price"
        >
          ${fmtPrice(snap.market.lastPrice)}
        </div>
        <div
          className={`text-sm font-mono font-bold tabular-nums ${changePos ? "text-success" : "text-destructive"}`}
          data-ocid="entry-change"
        >
          {changePos ? "+" : ""}
          {snap.market.priceChangePercent.toFixed(2)}%
        </div>
      </div>
    </div>
  );
}

// ─── Phase 2 deferred note ────────────────────────────────────────────────────

function Phase2DeferredNote() {
  return (
    <div
      className="rounded border border-border bg-muted/20 px-4 py-3 text-center"
      data-ocid="entry-phase2-deferred"
    >
      <span className="text-[10px] font-mono text-muted-foreground/60 uppercase tracking-wider">
        PHASE 2 (DEFERRED):{" "}
        <span className="opacity-70">
          HoldCoefficient · ContinuationCoefficient · ExitCoefficient ·
          BlowOffRisk
        </span>
      </span>
    </div>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function EntryPage() {
  const selectedSymbol = useSelectedSymbolStore((s) => s.selectedSymbol);
  const getSnapshot = useCanonicalStore((s) => s.getSnapshot);

  const snap: CanonicalSymbolSnapshot | undefined = selectedSymbol
    ? getSnapshot(selectedSymbol)
    : undefined;

  if (!selectedSymbol || !snap) {
    return <NoSymbolState />;
  }

  return (
    <div className="p-4 space-y-4 max-w-2xl mx-auto" data-ocid="entry-page">
      <SymbolHeader snap={snap} />
      <EntryCoefficientSection snap={snap} />
      <BlockerSection snap={snap} />
      <UIAKSection snap={snap} />
      <RuntimeDataSection snap={snap} />
      <Phase2DeferredNote />
    </div>
  );
}
