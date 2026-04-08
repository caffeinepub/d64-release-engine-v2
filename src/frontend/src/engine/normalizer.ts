import type { KlineBar } from "../types";

/**
 * Strict normalization of Binance kline arrays.
 * Each row: [openTime, open, high, low, close, volume, closeTime, quoteAssetVolume, numberOfTrades, ...]
 */
export function normalizeKlines(raw: unknown[][]): KlineBar[] {
  const now = Date.now();

  return raw.map((row) => {
    const openTime = Number(row[0]);
    const open = Number.parseFloat(String(row[1]));
    const high = Number.parseFloat(String(row[2]));
    const low = Number.parseFloat(String(row[3]));
    const close = Number.parseFloat(String(row[4]));
    const volume = Number.parseFloat(String(row[5]));
    const closeTime = Number(row[6]);
    const quoteVolume = Number.parseFloat(String(row[7]));
    const numTrades = Number(row[8]);
    const isClosed = closeTime < now;

    return {
      openTime,
      open,
      high,
      low,
      close,
      volume,
      closeTime,
      quoteVolume,
      numTrades,
      isClosed,
    };
  });
}
