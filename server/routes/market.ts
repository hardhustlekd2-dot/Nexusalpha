import { Router, Request, Response } from "express";
import {
  fetchBinanceJson,
  getExchangeUsdtPairs,
  getAll24hTickersRaw,
  getCachedSparkline,
  getSparklineForSymbol,
} from "../services/binance";

const router = Router();

router.get("/market/pairs", async (_req: Request, res: Response) => {
  try {
    const [metaList, rawTickers] = await Promise.all([
      getExchangeUsdtPairs(),
      getAll24hTickersRaw(),
    ]);

    const tickerMap = new Map<string, any>();
    for (const t of rawTickers) {
      if (t?.symbol) {
        tickerMap.set(String(t.symbol).toUpperCase(), t);
      }
    }

    const pairs: any[] = [];
    for (const meta of metaList) {
      const t = tickerMap.get(meta.binanceSymbol);
      if (!t) continue;

      const price = parseFloat(t.lastPrice);
      const volume24h = parseFloat(t.quoteVolume || t.volume);
      if (!Number.isFinite(price) || price <= 0) continue;
      if (!Number.isFinite(volume24h) || volume24h <= 0) continue;

      let change24h = parseFloat(t.priceChangePercent);
      if (!Number.isFinite(change24h)) {
        const open = parseFloat(t.openPrice);
        change24h = open > 0 ? ((price - open) / open) * 100 : 0;
      }

      const high24h = parseFloat(t.highPrice);
      const low24h = parseFloat(t.lowPrice);
      const cachedSpark = getCachedSparkline(meta.binanceSymbol);

      pairs.push({
        symbol: meta.symbol,
        baseAsset: meta.baseAsset,
        quoteAsset: meta.quoteAsset,
        price,
        change24h: Number(change24h.toFixed(2)),
        high24h: Number.isFinite(high24h) && high24h > 0 ? high24h : price,
        low24h: Number.isFinite(low24h) && low24h > 0 ? low24h : price,
        volume24h,
        precision: meta.precision,
        amountPrecision: meta.amountPrecision,
        category: meta.category,
        sparkline: cachedSpark,
      });
    }

    pairs.sort((a, b) => b.volume24h - a.volume24h);
    res.json({ success: true, count: pairs.length, pairs });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err.message || "Failed to fetch available market pairs",
    });
  }
});

router.get("/market/sparklines", async (req: Request, res: Response) => {
  try {
    const rawSymbols = String(req.query.symbols || "");
    const symbolList = Array.from(
      new Set(
        rawSymbols
          .split(",")
          .map((s) => s.trim().toUpperCase().replace("/", ""))
          .filter((s) => /^[A-Z0-9]{4,20}$/.test(s))
      )
    ).slice(0, 30);

    if (symbolList.length === 0) {
      return res.json({ success: true, sparklines: {} });
    }

    const sparklines: Record<string, number[]> = {};
    const concurrency = 6;
    for (let i = 0; i < symbolList.length; i += concurrency) {
      const batch = symbolList.slice(i, i + concurrency);
      await Promise.all(
        batch.map(async (sym) => {
          sparklines[sym] = await getSparklineForSymbol(sym);
        })
      );
    }

    res.json({ success: true, sparklines });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err.message || "Failed to fetch live sparklines",
    });
  }
});

router.get("/market/tickers", async (req: Request, res: Response) => {
  try {
    const rawSymbols = String(req.query.symbols || "");
    const symbolList = Array.from(
      new Set(
        rawSymbols
          .split(",")
          .map((s) => s.trim().toUpperCase().replace("/", ""))
          .filter((s) => /^[A-Z0-9]{4,20}$/.test(s))
      )
    ).slice(0, 40);

    if (symbolList.length === 0) {
      return res.status(400).json({ success: false, error: "symbols query parameter is required" });
    }

    const includeSparklines = String(req.query.sparklines || "0") === "1";
    const encodedSymbols = encodeURIComponent(JSON.stringify(symbolList));
    const rawTickers = await fetchBinanceJson(`/ticker/24hr?symbols=${encodedSymbols}`);

    const sparkMap: Record<string, number[]> = {};
    if (includeSparklines) {
      const concurrency = 6;
      for (let i = 0; i < symbolList.length; i += concurrency) {
        const batch = symbolList.slice(i, i + concurrency);
        await Promise.all(
          batch.map(async (sym) => {
            sparkMap[sym] = await getSparklineForSymbol(sym);
          })
        );
      }
    }

    const tickers: Record<
      string,
      {
        price: number;
        change24h: number;
        high24h: number;
        low24h: number;
        volume24h: number;
        sparkline?: number[];
      }
    > = {};
    if (Array.isArray(rawTickers)) {
      for (const t of rawTickers) {
        let change = parseFloat(t.priceChangePercent);
        if (!Number.isFinite(change)) {
          const open = parseFloat(t.openPrice);
          const last = parseFloat(t.lastPrice);
          change = open > 0 ? ((last - open) / open) * 100 : 0;
        }
        tickers[t.symbol] = {
          price: parseFloat(t.lastPrice),
          change24h: Number(change.toFixed(2)),
          high24h: parseFloat(t.highPrice),
          low24h: parseFloat(t.lowPrice),
          volume24h: parseFloat(t.quoteVolume || t.volume),
          sparkline: sparkMap[t.symbol],
        };
      }
    }

    res.json({ success: true, tickers });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err.message || "Failed to fetch live tickers",
    });
  }
});

router.get("/market/data", async (req: Request, res: Response) => {
  try {
    const symbol = String(req.query.symbol || "BTCUSDT").trim().toUpperCase().replace("/", "");
    const interval = String(req.query.interval || "1h").trim();
    const limit = Math.min(500, Math.max(24, Number(req.query.limit) || 250));

    if (!/^[A-Z0-9]{4,20}$/.test(symbol)) {
      return res.status(400).json({ error: "Invalid Binance symbol" });
    }

    const [rawKlines, rawTicker, rawDepth, rawTrades] = await Promise.all([
      fetchBinanceJson(`/klines?symbol=${symbol}&interval=${encodeURIComponent(interval)}&limit=${limit}`),
      fetchBinanceJson(`/ticker/24hr?symbol=${symbol}`).catch(() => null),
      fetchBinanceJson(`/depth?symbol=${symbol}&limit=20`).catch(() => null),
      fetchBinanceJson(`/trades?symbol=${symbol}&limit=25`).catch(() => null),
    ]);

    if (!Array.isArray(rawKlines) || rawKlines.length === 0) {
      return res.status(502).json({ error: "Empty klines returned from Binance" });
    }

    const candles = rawKlines.map((k: any) => ({
      time: Number(k[0]),
      open: parseFloat(k[1]),
      high: parseFloat(k[2]),
      low: parseFloat(k[3]),
      close: parseFloat(k[4]),
      volume: parseFloat(k[5]),
    }));

    let ticker: any = null;
    if (rawTicker && rawTicker.lastPrice) {
      let change = parseFloat(rawTicker.priceChangePercent);
      if (!Number.isFinite(change)) {
        const open = parseFloat(rawTicker.openPrice);
        const last = parseFloat(rawTicker.lastPrice);
        change = open > 0 ? ((last - open) / open) * 100 : 0;
      }
      ticker = {
        price: parseFloat(rawTicker.lastPrice),
        change24h: Number(change.toFixed(2)),
        high24h: parseFloat(rawTicker.highPrice),
        low24h: parseFloat(rawTicker.lowPrice),
        volume24h: parseFloat(rawTicker.quoteVolume || rawTicker.volume),
      };
    }

    let orderBook = { asks: [] as any[], bids: [] as any[] };
    if (rawDepth && Array.isArray(rawDepth.asks) && Array.isArray(rawDepth.bids)) {
      let askRunning = 0;
      const asksAsc = rawDepth.asks.slice(0, 15).map((row: [string, string]) => {
        const price = parseFloat(row[0]);
        const amount = parseFloat(row[1]);
        askRunning += amount;
        return { price, amount, total: Number(askRunning.toFixed(4)) };
      });
      const asks = asksAsc.reverse();

      let bidRunning = 0;
      const bids = rawDepth.bids.slice(0, 15).map((row: [string, string]) => {
        const price = parseFloat(row[0]);
        const amount = parseFloat(row[1]);
        bidRunning += amount;
        return { price, amount, total: Number(bidRunning.toFixed(4)) };
      });
      orderBook = { asks, bids };
    }

    const trades = Array.isArray(rawTrades)
      ? rawTrades
          .slice(-25)
          .reverse()
          .map((t: any) => ({
            id: `trd-${t.id}`,
            price: parseFloat(t.price),
            amount: parseFloat(t.qty),
            time: new Date(Number(t.time)).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            }),
            type: t.isBuyerMaker ? "sell" : "buy",
          }))
      : [];

    res.json({ success: true, candles, ticker, orderBook, trades });
  } catch (err: any) {
    res.status(502).json({
      success: false,
      error: err.message || "Failed to fetch live market data",
    });
  }
});

export default router;
