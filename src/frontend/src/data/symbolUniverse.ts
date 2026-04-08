import type { SymbolId, SymbolLane, SymbolTier } from "../types";

export const MACRO_CORE: SymbolId[] = [
  "BTCUSDT",
  "ETHUSDT",
  "BNBUSDT",
  "SOLUSDT",
];

// ~65 real Binance USDT perpetuals, non-macro, verified real contracts
export const RELEASE_CANDIDATES: SymbolId[] = [
  // Layer 1 / infrastructure
  "AVAXUSDT",
  "DOTUSDT",
  "LINKUSDT",
  "MATICUSDT",
  "ADAUSDT",
  "ATOMUSDT",
  "NEARUSDT",
  "FTMUSDT",
  "OPUSDT",
  "ARBUSDT",
  // DeFi & liquid staking
  "INJUSDT",
  "SUIUSDT",
  "SEIUSDT",
  "TIAUSDT",
  "STXUSDT",
  "RUNEUSDT",
  "LDOUSDT",
  "SNXUSDT",
  "AAVEUSDT",
  "UNIUSDT",
  "MKRUSDT",
  "CRVUSDT",
  "GMXUSDT",
  "DYDXUSDT",
  "GRTUSDT",
  // Metaverse / gaming
  "SANDUSDT",
  "MANAUSDT",
  "AXSUSDT",
  "IMXUSDT",
  "GALAUSDT",
  "APEUSDT",
  // Large-cap alts
  "XRPUSDT",
  "LTCUSDT",
  "BCHUSDT",
  "DOGEUSDT",
  // Meme / community
  "SHIBUSDT",
  "PEPEUSDT",
  "FLOKIUSDT",
  // AI / compute
  "FETUSDT",
  "AGIXUSDT",
  "RENDERUSDT",
  "WLDUSDT",
  // New cycle tokens
  "CFXUSDT",
  "TRBUSDT",
  "HIGHUSDT",
  "ONDOUSDT",
  "ENAUSDT",
  "NOTUSDT",
  "TURBOUSDT",
  "MOODENGUSDT",
  "ACTUSDT",
  "PNUTUSDT",
  "EIGENUSDT",
  "MOVEUSDT",
  "LISTAUSDT",
  // Additional liquid release candidates
  "JUPUSDT",
  "WIFUSDT",
  "TAOUSDT",
  "HYPEUSDT",
];

export const ALL_SYMBOLS: SymbolId[] = [...MACRO_CORE, ...RELEASE_CANDIDATES];

export function isMacroCore(symbol: SymbolId): boolean {
  return MACRO_CORE.includes(symbol);
}

export function getSymbolLane(symbol: SymbolId): SymbolLane {
  return isMacroCore(symbol) ? "macro" : "release";
}

// Top-20 release candidates by typical liquidity → HOT
const HOT_RELEASE: Set<SymbolId> = new Set([
  "AVAXUSDT",
  "DOTUSDT",
  "LINKUSDT",
  "MATICUSDT",
  "ADAUSDT",
  "ATOMUSDT",
  "NEARUSDT",
  "OPUSDT",
  "ARBUSDT",
  "INJUSDT",
  "SUIUSDT",
  "XRPUSDT",
  "LTCUSDT",
  "DOGEUSDT",
  "AAVEUSDT",
  "UNIUSDT",
  "MKRUSDT",
  "LDOUSDT",
  "RUNEUSDT",
  "SEIUSDT",
]);

export function getSymbolTier(symbol: SymbolId): SymbolTier {
  if (MACRO_CORE.includes(symbol)) return "CRITICAL";
  if (HOT_RELEASE.has(symbol)) return "HOT";
  if (RELEASE_CANDIDATES.includes(symbol)) return "WARM";
  return "COLD";
}
