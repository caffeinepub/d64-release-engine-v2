# Design Brief

**D64 Release Engine V2** — Dark premium trading instrument for Binance Futures release hunting.

## Aesthetic

Utilitarian precision data instrument. High information density. No decoration. Color semantics: green=healthy, orange=warning/stale, red=invalid/blocker, blue=selected, neutral=context.

## Tone

Technical, direct, honest. Trading logic visible and auditable. Diagnostics expose engine state; board reflects canonical ranking truth only.

## Differentiation

Ranked release candidates (UIAK scoring) + macro core context + pressure watchlist + full 8-section diagnostics (collapsed by default). All surfaces read single canonical symbol snapshot. Stable board, fast selected-symbol path.

## Palette (Dark OKLCH)

| Role             | L     | C    | H   | Usage                           |
|------------------|-------|------|-----|--------------------------------|
| background       | 0.145 | 0    | 0   | Page background                 |
| card             | 0.18  | 0    | 0   | Card surfaces, elevation        |
| foreground       | 0.95  | 0    | 0   | Body text                       |
| primary (info)   | 0.72  | 0.18 | 268 | Selected symbol, primary CTAs   |
| success          | 0.65  | 0.18 | 142 | Green: healthy, positive signal |
| warning          | 0.72  | 0.22 | 70  | Orange: stale, warning, caution |
| destructive      | 0.65  | 0.22 | 25  | Red: failed, invalid, blocker   |
| muted            | 0.22  | 0    | 0   | Macro/context, disabled         |
| border           | 0.25  | 0    | 0   | Subtle division                 |

## Typography

- **Display**: DM Sans 700 (16–24px) — section headers, symbol names, UIAK values
- **Body**: DM Sans 400 (14px) — card text, labels, descriptions
- **Mono**: Geist Mono 400 (12–13px) — diagnostics, data tables, timestamps

## Elevation & Depth

- Background: 0.145 L (near-black)
- Card: 0.18 L (subtle raise)
- Popover: 0.22 L (further lift)
- Borders: 0.25 L (dark but visible)
- No shadows; use lightness and border for depth

## Structural Zones

| Zone              | Treatment                              |
|-------------------|----------------------------------------|
| Header/Nav        | bg-card, border-b, center tabs         |
| BOARD tab         | Macro Core (neutral), Top 5 (featured) |
| RADAR tab         | Pressure Candidates, watchlist         |
| ENTRY tab         | Selected symbol entry coefficients     |
| DIAGNOSTICS tabs  | Monospace, compact/collapsed default   |
| Card content      | Bordered, 1px solid border-warning/destructive for stale/invalid |
| Stale badge       | bg-warning-subtle, text-warning, border-warning, px-2 py-1 rounded-sm |
| Blocker text      | Always visible; red if present          |

## Spacing & Rhythm

- Section gap: 1.5rem
- Card gap: 1rem
- Internal padding: 1rem
- Mono data: monospace line-height, no extra spacing clutter

## Component Patterns

- **Card**: border-l 3px (primary for selected, warning for stale, destructive for invalid)
- **Badge**: inline-block, px-2 py-1, text-xs font-mono, rounded-sm
- **Accordion**: collapse/expand for Diagnostics sections; default closed
- **Readiness Label**: simplified state (BUILDING, LOADED, ARMED, IGNITING, EXPANDING, EXHAUSTING)

## Motion

- Transition default: all 0.3s cubic-bezier(0.4, 0, 0.2, 1)
- Tab change: fade-in/out
- Accordion: smooth height 0.2s ease-out
- No jitter; board stable, selected-symbol only fast

## Constraints

- Dark mode only
- No light mode
- No gradients or decorative elements
- High contrast: L >= 0.7 for text on backgrounds
- Monospace forced for diagnostics (font-mono)
- Semantic color in every stateful element

## Signature Detail

Diagnostics sections collapse/expand with no default open; when expanded, monospace data renders with full technical honesty (timestamps, fetch counts, invalidation reasons, eligibility gates). Board Top 5 never shows fake placeholders — only valid, ranked candidates. Stale/degraded symbols display explicit badges and are never ranked above fresh ones.
