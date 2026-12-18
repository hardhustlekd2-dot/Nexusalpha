import { TradingPair, Candle, OrderBookEntry, Trade } from '../types';
import { resolveApiUrl } from './api';
import { logAppError } from '../utils/errorLogger';

export interface RealMarketDataResult {
  candles: Candle[];
  ticker?: {
    price: number;
    change24h: number;
    high24h: number;
    low24h: number;
    volume24h: number;
  };
  orderBook?: {
    asks: OrderBookEntry[];
    bids: OrderBookEntry[];
  };
  trades?: Trade[];
}

export interface Ticker24hInfo {
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;
  sparkline?: number[];
}

// Convert timeframe string to Binance interval string
export function mapTimeframeToBinanceInterval(tf: string): string {
  switch (tf) {
    case '1m': return '1m';
    case '3m': return '3m';
    case '5m': return '5m';
    case '15m': return '15m';
    case '30m': return '30m';
    case '1h': return '1h';
    case '2h': return '2h';
    case '4h': return '4h';
    case '1d':
    case '1D': return '1d';
    case '3d': return '3d';
    case '1w': return '1w';
    case '1M': return '1M';
    default: return '1h';
  }
}

// Helper to convert pair symbol to Binance symbol (e.g. BTC/USDT -> BTCUSDT)
export function getBinanceSymbol(symbol: string): string {
  return symbol.replace('/', '').toUpperCase();
}

export function calculate24hMetrics(candles: Candle[]) {
  if (!candles || candles.length === 0) {
    return { price: 0, change24h: 0, high24h: 0, low24h: 0, volume24h: 0 };
  }

  const latestCandle = candles[candles.length - 1];
  const latestPrice = latestCandle.close;
  const latestTime = latestCandle.time;
  const twentyFourHoursAgo = latestTime - 24 * 60 * 60 * 1000;

  let refCandle = candles[0];
  for (const c of candles) {
    if (c.time <= twentyFourHoursAgo) {
      refCandle = c;
    } else {
      break;
    }
  }

  const openPrice = refCandle.open > 0 ? refCandle.open : (candles[0].open || latestPrice);
  const change24h = openPrice > 0 ? ((latestPrice - openPrice) / openPrice) * 100 : 0;

  const recentCandles = candles.filter((c) => c.time >= twentyFourHoursAgo);
  const targetCandles = recentCandles.length > 0 ? recentCandles : candles;

  const high24h = Math.max(...targetCandles.map((c) => c.high));
  const low24h = Math.min(...targetCandles.map((c) => c.low));
  const volume24h = targetCandles.reduce((sum, c) => sum + (c.volume || 0), 0);

  return {
    price: latestPrice,
    change24h: Number(change24h.toFixed(2)),
    high24h: Number(high24h.toFixed(latestPrice < 1 ? 6 : 2)),
    low24h: Number(low24h.toFixed(latestPrice < 1 ? 6 : 2)),
    volume24h: Number(volume24h.toFixed(2)),
  };
}

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries: number = 2
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (options.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    try {
      const res = await fetch(url, options);
      if (res.status >= 502 && res.status <= 504 && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      return res;
    } catch (err: any) {
      if (err?.name === 'AbortError' || options.signal?.aborted) {
        throw err;
      }
      lastError = err;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
      }
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Network request failed');
}

// Fetch ALL live available pairs directly from /api/market/pairs
export async function fetchAllLiveMarketPairs(): Promise<TradingPair[]> {
  try {
    const res = await fetchWithRetry(resolveApiUrl('/api/market/pairs'));
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.success || !Array.isArray(data.pairs)) {
      throw new Error(data?.error || `Failed to load live markets (${res.status})`);
    }
    return data.pairs;
  } catch (err: any) {
    logAppError({
      level: 'error',
      source: 'api',
      title: 'Market Pairs Feed Error',
      message: err?.message || 'Failed to load live markets',
      details: err?.stack,
    });
    throw err;
  }
}

// Fetch real 24h sparklines in batches for requested symbols
export async function fetchSparklinesBatch(symbols: string[]): Promise<Record<string, number[]>> {
  const unique = Array.from(new Set(symbols.map(getBinanceSymbol))).slice(0, 30);
  if (unique.length === 0) return {};

  try {
    const res = await fetch(
      resolveApiUrl(`/api/market/sparklines?symbols=${encodeURIComponent(unique.join(','))}`)
    );
    if (!res.ok) return {};
    const data = await res.json().catch(() => ({}));
    if (!data?.success || !data.sparklines) return {};
    return data.sparklines;
  } catch {
    return {};
  }
}

// Fetch real candlestick, ticker, orderbook & recent trades via backend Binance proxy
export async function fetchRealMarketData(
  symbol: string,
  timeframe: string = '1h',
  count: number = 250,
  signal?: AbortSignal
): Promise<RealMarketDataResult> {
  const binanceSymbol = getBinanceSymbol(symbol);
  const interval = mapTimeframeToBinanceInterval(timeframe);
  let data: any = null;

  try {
    const res = await fetchWithRetry(
      resolveApiUrl(
        `/api/market/data?symbol=${encodeURIComponent(binanceSymbol)}&interval=${encodeURIComponent(interval)}&limit=${count}`
      ),
      { signal }
    );
    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      throw new Error(errBody.error || `Market data request failed (${res.status})`);
    }

    data = await res.json();
    if (!data?.success || !Array.isArray(data.candles) || data.candles.length === 0) {
      throw new Error(data?.error || 'Empty klines returned from Binance feed');
    }
  } catch (err: any) {
    if (err?.name !== 'AbortError' && !signal?.aborted) {
      logAppError({
        level: 'error',
        source: 'api',
        title: `Market Chart Feed Error (${symbol} ${timeframe})`,
        message: err?.message || 'Failed to load market candles',
        details: err?.stack,
      });
    }
    throw err;
  }

  return {
    candles: data.candles,
    ticker: data.ticker || calculate24hMetrics(data.candles),
    orderBook: data.orderBook || { asks: [], bids: [] },
    trades: Array.isArray(data.trades) ? data.trades : [],
  };
}

// Fetch live 24h ticker updates & optional sparklines for explicit symbol list
export async function fetchAll24hTickers(
  symbols: string[],
  includeSparklines: boolean = false
): Promise<Record<string, Ticker24hInfo>> {
  if (!symbols || symbols.length === 0) return {};
  try {
    const symList = Array.from(new Set(symbols.map(getBinanceSymbol))).slice(0, 40);
    const res = await fetch(
      resolveApiUrl(
        `/api/market/tickers?symbols=${encodeURIComponent(symList.join(','))}&sparklines=${includeSparklines ? '1' : '0'}`
      )
    );
    if (!res.ok) return {};
    const data = await res.json();
    if (!data?.success || !data.tickers) return {};
    return data.tickers;
  } catch {
    return {};
  }
}

export interface MarketStreamCallbacks {
  onTicker?: (ticker: {
    price: number;
    change24h: number;
    high24h: number;
    low24h: number;
    volume24h: number;
  }) => void;
  onCandle?: (candle: Candle) => void;
  onOrderBook?: (book: { asks: OrderBookEntry[]; bids: OrderBookEntry[] }) => void;
  onTrade?: (trade: Trade) => void;
  onError?: (err: string) => void;
}

const BINANCE_WS_BASES = [
  'wss://data-stream.binance.vision/stream',
  'wss://stream.binance.com:9443/stream',
];

export function subscribeMarketStream(
  symbol: string,
  timeframe: string,
  callbacks: MarketStreamCallbacks
): () => void {
  const s = getBinanceSymbol(symbol).toLowerCase();
  const interval = mapTimeframeToBinanceInterval(timeframe);
  const streams = `${s}@ticker/${s}@kline_${interval}/${s}@depth20@1000ms/${s}@trade`;

  let ws: WebSocket | null = null;
  let closed = false;
  let hostIndex = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  const connect = () => {
    if (closed) return;
    const base = BINANCE_WS_BASES[hostIndex % BINANCE_WS_BASES.length];
    try {
      ws = new WebSocket(`${base}?streams=${streams}`);
    } catch {
      hostIndex++;
      reconnectTimer = setTimeout(connect, 3000);
      return;
    }

    let opened = false;

    ws.onopen = () => {
      opened = true;
    };

    ws.onmessage = (event) => {
      if (closed) return;
      try {
        const msg = JSON.parse(event.data);
        const stream = String(msg?.stream || '');
        const d = msg?.data;
        if (!d) return;

        if (stream.endsWith('@ticker')) {
          const price = parseFloat(d.c);
          const change24h = Number(parseFloat(d.P).toFixed(2));
          const high24h = parseFloat(d.h);
          const low24h = parseFloat(d.l);
          const volume24h = parseFloat(d.q || d.v);
          if (Number.isFinite(price) && price > 0) {
            callbacks.onTicker?.({
              price,
              change24h: Number.isFinite(change24h) ? change24h : 0,
              high24h: Number.isFinite(high24h) ? high24h : price,
              low24h: Number.isFinite(low24h) ? low24h : price,
              volume24h: Number.isFinite(volume24h) ? volume24h : 0,
            });
          }
        } else if (stream.includes('@kline_')) {
          const k = d.k;
          if (k) {
            const candle: Candle = {
              time: Number(k.t),
              open: parseFloat(k.o),
              high: parseFloat(k.h),
              low: parseFloat(k.l),
              close: parseFloat(k.c),
              volume: parseFloat(k.v),
            };
            if (Number.isFinite(candle.close) && candle.close > 0) {
              callbacks.onCandle?.(candle);
            }
          }
        } else if (stream.includes('@depth20')) {
          if (Array.isArray(d.asks) && Array.isArray(d.bids)) {
            let askRunning = 0;
            const asksAsc: OrderBookEntry[] = d.asks.slice(0, 15).map((row: [string, string]) => {
              const price = parseFloat(row[0]);
              const amount = parseFloat(row[1]);
              askRunning += amount;
              return { price, amount, total: Number(askRunning.toFixed(4)) };
            });
            const asks = asksAsc.reverse();

            let bidRunning = 0;
            const bids: OrderBookEntry[] = d.bids.slice(0, 15).map((row: [string, string]) => {
              const price = parseFloat(row[0]);
              const amount = parseFloat(row[1]);
              bidRunning += amount;
              return { price, amount, total: Number(bidRunning.toFixed(4)) };
            });
            callbacks.onOrderBook?.({ asks, bids });
          }
        } else if (stream.endsWith('@trade')) {
          const price = parseFloat(d.p);
          const amount = parseFloat(d.q);
          if (Number.isFinite(price) && Number.isFinite(amount)) {
            callbacks.onTrade?.({
              id: `trd-${d.t ?? Date.now()}`,
              price,
              amount,
              time: new Date(Number(d.T || Date.now())).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              }),
              type: d.m ? 'sell' : 'buy',
            });
          }
        }
      } catch {
        // Ignore malformed frame
      }
    };

    ws.onerror = () => {
      const msg = `Live WebSocket feed interrupted (${symbol} ${timeframe})`;
      logAppError({
        level: 'warn',
        source: 'websocket',
        title: 'WebSocket Stream Notice',
        message: msg,
        details: `${base}?streams=${streams}`,
      });
      callbacks.onError?.('Live WebSocket feed interrupted');
    };

    ws.onclose = () => {
      if (closed) return;
      if (!opened) {
        hostIndex++;
      }
      reconnectTimer = setTimeout(connect, 2500);
    };
  };

  connect();

  return () => {
    closed = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (ws) {
      try {
        ws.close();
      } catch {
        // Ignore close error
      }
    }
  };
}
