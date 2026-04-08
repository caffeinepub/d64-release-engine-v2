import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { startFastPath, stopFastPath } from "../engine/fastPath";
import {
  selectFetchHealthStatus,
  useDiagnosticsStore,
} from "../store/diagnosticsStore";
import { useSelectedSymbolStore } from "../store/selectedSymbolStore";

const NAV_TABS = [
  { label: "BOARD", path: "/board" },
  { label: "RADAR", path: "/radar" },
  { label: "ENTRY", path: "/entry" },
  { label: "DIAGNOSTICS", path: "/diagnostics" },
] as const;

function FetchHealthIndicator() {
  const diagnostics = useDiagnosticsStore();
  const status = selectFetchHealthStatus(diagnostics);
  const { healthPercent } = diagnostics.fetchHealth;

  const dotClass =
    status === "healthy"
      ? "bg-[oklch(var(--success))]"
      : status === "degraded"
        ? "bg-[oklch(var(--warning))]"
        : "bg-destructive";

  const labelClass =
    status === "healthy"
      ? "text-success"
      : status === "degraded"
        ? "text-warning"
        : "text-destructive";

  const labelText =
    status === "healthy"
      ? "HEALTHY"
      : status === "degraded"
        ? "DEGRADED"
        : "FAILED";

  return (
    <div className="flex items-center gap-2" data-ocid="fetch-health-indicator">
      <span className={`text-xs font-mono ${labelClass}`}>{labelText}</span>
      {status !== "healthy" && (
        <span className={`text-xs font-mono ${labelClass}`}>
          {healthPercent.toFixed(0)}%
        </span>
      )}
      <div className={`w-2 h-2 rounded-full ${dotClass} animate-pulse`} />
    </div>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const location = useLocation();
  const currentPath = location.pathname;

  // Fast path wiring — start/stop when selected symbol changes
  const selectedSymbol = useSelectedSymbolStore((s) => s.selectedSymbol);
  const prevSymbolRef = useRef<string | null>(null);

  useEffect(() => {
    const prev = prevSymbolRef.current;

    // Stop previous symbol's fast path
    if (prev !== null && prev !== selectedSymbol) {
      stopFastPath(prev);
    }

    // Start new symbol's fast path
    if (selectedSymbol !== null) {
      startFastPath(selectedSymbol);
    }

    prevSymbolRef.current = selectedSymbol;

    // Cleanup on unmount or symbol cleared
    return () => {
      if (selectedSymbol !== null) {
        stopFastPath(selectedSymbol);
      }
    };
  }, [selectedSymbol]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Fixed header */}
      <header className="fixed top-0 left-0 right-0 z-50 bg-card border-b border-border h-12">
        <div className="flex items-center h-full px-4 gap-0">
          {/* Brand */}
          <div className="flex items-center gap-2 min-w-0 mr-4">
            <span className="text-xs font-mono font-bold text-primary tracking-widest whitespace-nowrap">
              D64
            </span>
            <span className="text-xs font-mono text-muted-foreground tracking-wider whitespace-nowrap hidden sm:block">
              RELEASE ENGINE V2
            </span>
          </div>

          {/* Nav tabs */}
          <nav className="flex items-center h-full flex-1" data-ocid="main-nav">
            {NAV_TABS.map((tab) => {
              const isActive =
                currentPath === tab.path ||
                (currentPath === "/" && tab.path === "/board");
              return (
                <Link
                  key={tab.path}
                  to={tab.path}
                  className={[
                    "flex items-center h-full px-4 text-xs font-mono tracking-widest transition-colors duration-150 border-b-2",
                    isActive
                      ? "text-primary border-primary bg-primary/5"
                      : "text-muted-foreground border-transparent hover:text-foreground hover:border-border",
                  ].join(" ")}
                  data-ocid={`nav-${tab.label.toLowerCase()}`}
                >
                  [{tab.label}]
                </Link>
              );
            })}
          </nav>

          {/* Fetch health */}
          <div className="ml-auto pl-4">
            <FetchHealthIndicator />
          </div>
        </div>
      </header>

      {/* Page content — offset by header height */}
      <main className="flex-1 pt-12 bg-background">{children}</main>

      {/* Footer */}
      <footer className="bg-card border-t border-border px-4 py-2 text-center">
        <span className="text-xs text-muted-foreground font-mono">
          © {new Date().getFullYear()}. Built with love using{" "}
          <a
            href={`https://caffeine.ai?utm_source=caffeine-footer&utm_medium=referral&utm_content=${encodeURIComponent(typeof window !== "undefined" ? window.location.hostname : "")}`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary hover:underline"
          >
            caffeine.ai
          </a>
        </span>
      </footer>
    </div>
  );
}
