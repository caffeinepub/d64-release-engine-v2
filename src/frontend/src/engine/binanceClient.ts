import type { KlineBar, SymbolId } from "../types";

const BASE_URL = "https://fapi.binance.com";
const FETCH_TIMEOUT_MS = 8_000;
const MAX_CONCURRENT = 5;
const RETRY_DELAYS_MS = [500, 1_000, 2_000];

// ─── Concurrency limiter ──────────────────────────────────────────────────────

let activeCount = 0;
const waitQueue: Array<() => void> = [];

function onSlotFreed(): void {
  if (waitQueue.length > 0) {
    const next = waitQueue.shift();
    if (next) next();
  } else {
    activeCount--;
  }
}

export async function fetchWithConcurrencyLimit<T>(
  fn: () => Promise<T>,
): Promise<T> {
  if (activeCount < MAX_CONCURRENT) {
    activeCount++;
    try {
      return await fn();
    } finally {
      onSlotFreed();
    }
  }

  return new Promise<T>((resolve, reject) => {
    waitQueue.push(async () => {
      try {
        resolve(await fn());
      } catch (err) {
        reject(err);
      } finally {
        onSlotFreed();
      }
    });
  });
}

// ─── Retry with exponential backoff ──────────────────────────────────────────

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function fetchWithRetry<T>(
  fn: () => Promise<T>,
  maxRetries = 3,
): Promise<T> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;

      // Do not retry on 4xx client errors
      if (
        err instanceof BinanceHttpError &&
        err.status >= 400 &&
        err.status < 500
      ) {
        throw err;
      }

      if (attempt < maxRetries) {
        const delay = RETRY_DELAYS_MS[attempt] ?? 2_000;
        await sleep(delay);
      }
    }
  }

  throw lastError;
}

// ─── HTTP error type ──────────────────────────────────────────────────────────

class BinanceHttpError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "BinanceHttpError";
  }
}

// ─── Core fetch with timeout ──────────────────────────────────────────────────

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) {
      throw new BinanceHttpError(res.status, `HTTP ${res.status}: ${url}`);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

// ─── Klines ──────────────────────────────────────────────────────────────────

export async function fetchKlines(
  symbol: SymbolId,
  interval: "15m" | "5m" | "1m",
  limit = 100,
): Promise<KlineBar[]> {
  return fetchWithConcurrencyLimit(() =>
    fetchWithRetry(async () => {
      const url = `${BASE_URL}/fapi/v1/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`;
      const res = await fetchWithTimeout(url);
      const raw = (await res.json()) as unknown[][];
      return normalizeKlinesRaw(raw);
    }),
  );
}

function normalizeKlinesRaw(raw: unknown[][]): KlineBar[] {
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

// ─── Ticker 24h ──────────────────────────────────────────────────────────────

export async function fetchTicker24h(symbol: SymbolId): Promise<{
  lastPrice: number;
  priceChangePercent: number;
  fetchedAt: number;
} | null> {
  try {
    return await fetchWithConcurrencyLimit(() =>
      fetchWithRetry(async () => {
        const url = `${BASE_URL}/fapi/v1/ticker/24hr?symbol=${symbol}`;
        const res = await fetchWithTimeout(url);
        const data = (await res.json()) as Record<string, string>;
        return {
          lastPrice: Number.parseFloat(data.lastPrice),
          priceChangePercent: Number.parseFloat(data.priceChangePercent),
          fetchedAt: Date.now(),
        };
      }),
    );
  } catch {
    return null;
  }
}

// ─── Exchange info validation ─────────────────────────────────────────────────

interface ExchangeInfoSymbol {
  symbol: string;
  contractType?: string;
  quoteAsset?: string;
  status?: string;
}

interface ExchangeInfoResponse {
  symbols: ExchangeInfoSymbol[];
}

export async function validateSymbolsAgainstExchangeInfo(
  candidates: SymbolId[],
): Promise<SymbolId[]> {
  try {
    const url = `${BASE_URL}/fapi/v1/exchangeInfo`;
    const res = await fetchWithTimeout(url);
    const data = (await res.json()) as ExchangeInfoResponse;

    const validSet = new Set(
      data.symbols
        .filter(
          (s) =>
            s.contractType === "PERPETUAL" &&
            s.quoteAsset === "USDT" &&
            s.status === "TRADING",
        )
        .map((s) => s.symbol),
    );

    return candidates.filter((c) => validSet.has(c));
  } catch (err) {
    console.error("[BinanceClient] exchangeInfo validation failed:", err);
    // On failure return candidates unfiltered — engine will mark fetch failures
    return candidates;
  }
}
