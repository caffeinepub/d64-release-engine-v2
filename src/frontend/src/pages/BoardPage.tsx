import { useNavigate } from "@tanstack/react-router";
import { useCanonicalStore } from "../store/canonicalStore";
import { useRankingStore } from "../store/rankingStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";
import type {
  CanonicalSymbolSnapshot,
  DataHealthClass,
  SimplifiedReadinessLabel,
} from "../types";

// ─── Constants ────────────────────────────────────────────────────────────────

const MACRO_SYMBOLS = ["BTCUSDT", "ETHUSDT", "BNBUSDT", "SOLUSDT"] as const;

// ─── Utility helpers ──────────────────────────────────────────────────────────

function formatPrice(price: number): string {
  if (price >= 10_000)
    return `$${price.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
  if (price >= 1_000)
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (price >= 1)
    return `$${price.toLocaleString("en-US", { minimumFractionDigits: 3, maximumFractionDigits: 4 })}`;
  return `$${price.toFixed(6)}`;
}

function formatTimeAgo(epochMs: number): string {
  const secs = Math.round((Date.now() - epochMs) / 1000);
  if (secs < 60) return `${secs}s ago`;
  const mins = Math.round(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  return `${Math.round(mins / 60)}h ago`;
}

function stripUsdt(symbol: string): string {
  return symbol.replace(/USDT$/, "");
}

// ─── Label color mapping ──────────────────────────────────────────────────────

function readinessLabelClass(
  label: SimplifiedReadinessLabel | undefined,
): string {
  switch (label) {
    case "IGNITING":
      return "text-success font-semibold";
    case "EXPANDING":
      return "text-[oklch(var(--success))]";
    case "ARMED":
      return "text-info font-semibold";
    case "LOADED":
      return "text-info";
    case "EXHAUSTING":
      return "text-warning";
    default:
      return "text-muted-foreground";
  }
}

function readinessBgClass(label: SimplifiedReadinessLabel | undefined): string {
  switch (label) {
    case "IGNITING":
      return "bg-success-subtle border-[oklch(var(--success)/_0.4)]";
    case "EXPANDING":
      return "bg-success-subtle border-[oklch(var(--success)/_0.3)]";
    case "ARMED":
      return "bg-[oklch(var(--info)/_0.08)] border-[oklch(var(--info)/_0.4)]";
    case "LOADED":
      return "bg-[oklch(var(--info)/_0.05)] border-[oklch(var(--info)/_0.25)]";
    case "EXHAUSTING":
      return "bg-warning-subtle border-warning";
    default:
      return "bg-card border-border";
  }
}

// ─── Data health badge ────────────────────────────────────────────────────────

function DataHealthBadge({ health }: { health: DataHealthClass }) {
  if (health === "DATA_READY") return null;
  const cls =
    health === "DATA_STALE" || health === "DATA_DEGRADED"
      ? "badge-stale"
      : health === "FETCH_FAILED"
        ? "badge-invalid"
        : "badge-partial";
  const label =
    health === "DATA_BOOTSTRAPPING"
      ? "BOOTSTRAP"
      : health === "DATA_PARTIAL"
        ? "PARTIAL"
        : health === "DATA_STALE"
          ? "STALE"
          : health === "DATA_DEGRADED"
            ? "DEGRADED"
            : "FAILED";
  return <span className={cls}>{label}</span>;
}

// ─── MACRO CORE CARD ──────────────────────────────────────────────────────────

function MacroCoreCard({
  symbol,
  snap,
}: { symbol: string; snap: CanonicalSymbolSnapshot | undefined }) {
  const ticker = stripUsdt(symbol);
  const isBootstrapping =
    !snap || snap.data.dataHealthClass === "DATA_BOOTSTRAPPING";

  if (isBootstrapping) {
    return (
      <div
        className="bg-card border border-border rounded p-3 flex flex-col gap-1 opacity-60"
        data-ocid={`macro-card-${ticker.toLowerCase()}`}
      >
        <span className="text-xs font-mono font-bold text-muted-foreground">
          {ticker}
        </span>
        <span className="text-xs font-mono text-muted-foreground/60">
          Bootstrapping...
        </span>
      </div>
    );
  }

  const change = snap.market.priceChangePercent;
  const changeClass =
    change > 0
      ? "text-success"
      : change < 0
        ? "text-destructive"
        : "text-muted-foreground";
  const changePrefix = change > 0 ? "+" : "";

  return (
    <div
      className="bg-card border border-border rounded p-3 flex flex-col gap-1"
      data-ocid={`macro-card-${ticker.toLowerCase()}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-mono font-bold text-muted-foreground">
          {ticker}
        </span>
        {snap.data.dataHealthClass !== "DATA_READY" && (
          <DataHealthBadge health={snap.data.dataHealthClass} />
        )}
      </div>
      <span className="text-sm font-mono font-semibold text-foreground tabular-nums leading-tight">
        {formatPrice(snap.market.lastPrice)}
      </span>
      <div className="flex items-center gap-2">
        <span className={`text-xs font-mono tabular-nums ${changeClass}`}>
          {changePrefix}
          {change.toFixed(2)}%
        </span>
        {snap.scoring.uiak > 0 && (
          <span className="text-xs font-mono text-muted-foreground/60">
            {snap.scoring.uiak.toFixed(1)}
          </span>
        )}
        <span
          className={`text-xs font-mono ml-auto ${readinessLabelClass(snap.engine.simplifiedLabel)}`}
        >
          {snap.engine.simplifiedLabel}
        </span>
      </div>
    </div>
  );
}

// ─── TOP 5 RELEASE CARD ───────────────────────────────────────────────────────

interface Top5CardProps {
  rank: number;
  snap: CanonicalSymbolSnapshot;
  onClick: () => void;
}

function Top5Card({ rank, snap, onClick }: Top5CardProps) {
  const ticker = stripUsdt(snap.symbol);
  const change = snap.market.priceChangePercent;
  const changeClass =
    change > 0
      ? "text-success"
      : change < 0
        ? "text-destructive"
        : "text-muted-foreground";
  const changePrefix = change > 0 ? "+" : "";

  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "w-full text-left rounded border p-4 transition-smooth cursor-pointer",
        "hover:brightness-110 active:scale-[0.99]",
        readinessBgClass(snap.engine.simplifiedLabel),
      ].join(" ")}
      data-ocid={`top5-card-${ticker.toLowerCase()}`}
    >
      <div className="flex items-start gap-3">
        {/* Rank number */}
        <span className="text-2xl font-mono font-bold text-muted-foreground/40 leading-none mt-1 w-7 shrink-0">
          #{rank}
        </span>

        {/* Main content */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <span className="text-base font-mono font-bold text-foreground">
              {ticker}
            </span>
            <span
              className={`text-xs font-mono ${readinessLabelClass(snap.engine.simplifiedLabel)}`}
            >
              {snap.engine.simplifiedLabel}
            </span>
            {snap.data.dataHealthClass !== "DATA_READY" && (
              <DataHealthBadge health={snap.data.dataHealthClass} />
            )}
          </div>

          <div className="flex items-baseline gap-3 flex-wrap">
            <span className="text-xl font-mono font-semibold text-foreground tabular-nums">
              {formatPrice(snap.market.lastPrice)}
            </span>
            <span className={`text-sm font-mono tabular-nums ${changeClass}`}>
              {changePrefix}
              {change.toFixed(2)}%
            </span>
          </div>

          {snap.engine.blocker && (
            <p className="text-xs font-mono text-warning mt-1 break-words">
              BLOCKER: {snap.engine.blocker}
            </p>
          )}
        </div>

        {/* UIAK score */}
        <div className="shrink-0 text-right">
          <span className="text-2xl font-mono font-bold text-foreground tabular-nums">
            {snap.scoring.uiak.toFixed(1)}
          </span>
          <p className="text-[10px] font-mono text-muted-foreground/60 uppercase tracking-wider">
            UIAK
          </p>
        </div>
      </div>
    </button>
  );
}

// ─── PRESSURE ROW ─────────────────────────────────────────────────────────────

interface PressureRowProps {
  index: number;
  snap: CanonicalSymbolSnapshot;
  onClick: () => void;
}

function PressureRow({ index, snap, onClick }: PressureRowProps) {
  const ticker = stripUsdt(snap.symbol);
  const change = snap.market.priceChangePercent;
  const changeClass =
    change > 0
      ? "text-success"
      : change < 0
        ? "text-destructive"
        : "text-muted-foreground";
  const changePrefix = change > 0 ? "+" : "";

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full text-left flex items-center gap-3 px-3 py-2 rounded hover:bg-muted/40 transition-colors duration-150 group"
      data-ocid={`pressure-row-${ticker.toLowerCase()}`}
    >
      <span className="text-xs font-mono text-muted-foreground/40 w-5 shrink-0 tabular-nums">
        {index + 1}
      </span>
      <span className="text-xs font-mono font-semibold text-foreground w-16 shrink-0">
        {ticker}
      </span>
      <span
        className={`text-xs font-mono ${readinessLabelClass(snap.engine.simplifiedLabel)} w-28 shrink-0`}
      >
        {snap.engine.simplifiedLabel}
      </span>
      <span
        className={`text-xs font-mono tabular-nums ${changeClass} w-16 shrink-0`}
      >
        {changePrefix}
        {change.toFixed(2)}%
      </span>
      {snap.data.dataHealthClass !== "DATA_READY" && (
        <DataHealthBadge health={snap.data.dataHealthClass} />
      )}
      <span className="ml-auto text-sm font-mono font-semibold text-foreground tabular-nums">
        {snap.scoring.uiak.toFixed(1)}
      </span>
    </button>
  );
}

// ─── MAIN BOARD PAGE ──────────────────────────────────────────────────────────

export default function BoardPage() {
  const navigate = useNavigate();
  const selectSymbol = useSelectedSymbolStore((s) => s.selectSymbol);
  const snapshots = useCanonicalStore((s) => s.snapshots);

  const top5Ids = useRankingStore((s) => s.top5);
  const pressureIds = useRankingStore((s) => s.pressureCandidates);
  const lastRecomputeAt = useRankingStore((s) => s.lastRecomputeAt);
  const isBoardLive = useRankingStore((s) => s.isBoardLive);

  // Resolve snapshots for top5 and pressure lists
  const top5Snaps = top5Ids
    .map((id) => snapshots.get(id))
    .filter((s): s is CanonicalSymbolSnapshot => s !== undefined);

  const pressureSnaps = pressureIds
    .slice(0, 15)
    .map((id) => snapshots.get(id))
    .filter((s): s is CanonicalSymbolSnapshot => s !== undefined);

  function handleSymbolClick(symbol: string) {
    selectSymbol(symbol);
    navigate({ to: "/entry" });
  }

  return (
    <div className="p-4 lg:p-6 flex flex-col gap-6" data-ocid="board-page">
      {/* ── MACRO CORE ── */}
      <section data-ocid="macro-core-section">
        <p className="text-[10px] font-mono tracking-widest text-muted-foreground/50 uppercase mb-2">
          Macro Core
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {MACRO_SYMBOLS.map((symbol) => (
            <MacroCoreCard
              key={symbol}
              symbol={symbol}
              snap={snapshots.get(symbol)}
            />
          ))}
        </div>
      </section>

      {/* ── RELEASE TOP ── */}
      <section data-ocid="release-top-section">
        <div className="mb-3">
          <h2 className="text-xs font-mono font-bold text-foreground tracking-widest uppercase">
            Release Top
          </h2>
          <p className="text-[10px] font-mono text-muted-foreground/60 mt-0.5">
            Non-macro release candidates ranked by UIAK
          </p>
        </div>

        {top5Snaps.length === 0 ? (
          <div
            className="border border-dashed border-border rounded p-6 text-center"
            data-ocid="release-top-empty"
          >
            <p className="text-xs font-mono text-muted-foreground">
              No valid release candidates — data loading or all symbols
              bootstrapping
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            {top5Snaps.map((snap, i) => (
              <Top5Card
                key={snap.symbol}
                rank={i + 1}
                snap={snap}
                onClick={() => handleSymbolClick(snap.symbol)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── PRESSURE CANDIDATES ── */}
      <section data-ocid="pressure-candidates-section">
        <div className="mb-2">
          <h2 className="text-xs font-mono font-bold text-foreground tracking-widest uppercase">
            Pressure Candidates
          </h2>
        </div>

        {pressureSnaps.length === 0 ? (
          <div
            className="border border-dashed border-border rounded p-4 text-center"
            data-ocid="pressure-candidates-empty"
          >
            <p className="text-xs font-mono text-muted-foreground">
              No pressure candidates — universe building or all below threshold
            </p>
          </div>
        ) : (
          <div className="bg-card border border-border rounded divide-y divide-border">
            {pressureSnaps.map((snap, i) => (
              <PressureRow
                key={snap.symbol}
                index={i}
                snap={snap}
                onClick={() => handleSymbolClick(snap.symbol)}
              />
            ))}
          </div>
        )}
      </section>

      {/* ── STATUS FOOTER ── */}
      <footer
        className="flex items-center gap-3 pt-2 border-t border-border"
        data-ocid="board-status-footer"
      >
        {lastRecomputeAt > 0 ? (
          <span className="text-[10px] font-mono text-muted-foreground/60">
            Ranked {formatTimeAgo(lastRecomputeAt)}
          </span>
        ) : (
          <span className="text-[10px] font-mono text-muted-foreground/40">
            Awaiting first rank cycle
          </span>
        )}

        {!isBoardLive && (
          <span className="badge-stale text-[10px] py-0.5 px-1.5">CACHED</span>
        )}

        <span className="ml-auto text-[10px] font-mono text-muted-foreground/30">
          {top5Snaps.length > 0 ? `${top5Snaps.length} ranked` : "0 ranked"}
          {pressureSnaps.length > 0
            ? ` · ${pressureSnaps.length} pressure`
            : ""}
        </span>
      </footer>
    </div>
  );
}
