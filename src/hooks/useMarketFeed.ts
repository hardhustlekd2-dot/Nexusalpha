import { useState, useEffect, useCallback, useRef } from 'react';
import {
  TradingPair,
  Candle,
  OrderBookEntry,
  Trade,
  ChartTimeframe,
} from '../types';
import {
  fetchAllLiveMarketPairs,
  fetchSparklinesBatch,
  fetchRealMarketData,
  getBinanceSymbol,
  calculate24hMetrics,
  subscribeMarketStream,
} from '../services/marketFeed';

interface UseMarketFeedOptions {
  timeframe: ChartTimeframe;
  onEvaluateTriggers: (priceMap: Record<string, number>) => void;
  onMarketDataError: (message: string) => void;
}

export function useMarketFeed({
  timeframe,
  onEvaluateTriggers,
  onMarketDataError,
}: UseMarketFeedOptions) {
  const [pairs, setPairs] = useState<TradingPair[]>([]);
  const [activePair, setActivePair] = useState<TradingPair | null>(null);
  const [isMarketsLoading, setIsMarketsLoading] = useState(true);
  const [marketsError, setMarketsError] = useState<string | null>(null);

  const [isChartLoading, setIsChartLoading] = useState(true);
  const [candles, setCandles] = useState<Candle[]>([]);
  const [orderBook, setOrderBook] = useState<{ asks: OrderBookEntry[]; bids: OrderBookEntry[] }>({
    asks: [],
    bids: [],
  });
  const [trades, setTrades] = useState<Trade[]>([]);

  const preferredSymbolRef = useRef<string>('BTC/USDT');
  const pairsRef = useRef<TradingPair[]>(pairs);
  const activePairRef = useRef<TradingPair | null>(activePair);
  const inFlightSparklinesRef = useRef<Set<string>>(new Set());
  const sparklineCooldownRef = useRef<Map<string, number>>(new Map());

  const onEvaluateTriggersRef = useRef(onEvaluateTriggers);
  const onMarketDataErrorRef = useRef(onMarketDataError);

  useEffect(() => {
    pairsRef.current = pairs;
  }, [pairs]);

  useEffect(() => {
    activePairRef.current = activePair;
  }, [activePair]);

  useEffect(() => {
    onEvaluateTriggersRef.current = onEvaluateTriggers;
  }, [onEvaluateTriggers]);

  useEffect(() => {
    onMarketDataErrorRef.current = onMarketDataError;
  }, [onMarketDataError]);

  const requestSparklines = useCallback(async (symbols: string[]) => {
    const now = Date.now();
    const needed = Array.from(new Set(symbols.map(getBinanceSymbol))).filter((binSym) => {
      if (inFlightSparklinesRef.current.has(binSym)) return false;
      const lastTry = sparklineCooldownRef.current.get(binSym) || 0;
      return now - lastTry > 120_000;
    });
    if (needed.length === 0) return;

    const batch = needed.slice(0, 30);
    batch.forEach((s) => {
      inFlightSparklinesRef.current.add(s);
      sparklineCooldownRef.current.set(s, now);
    });

    try {
      const sparkMap = await fetchSparklinesBatch(batch);
      if (Object.keys(sparkMap).length > 0) {
        setPairs((prev) =>
          prev.map((p) => {
            const bin = getBinanceSymbol(p.symbol);
            const sp = sparkMap[bin];
            return sp && sp.length >= 2 ? { ...p, sparkline: sp } : p;
          })
        );
        setActivePair((prev) => {
          if (!prev) return prev;
          const sp = sparkMap[getBinanceSymbol(prev.symbol)];
          return sp && sp.length >= 2 ? { ...prev, sparkline: sp } : prev;
        });
      }
    } finally {
      batch.forEach((s) => inFlightSparklinesRef.current.delete(s));
    }
  }, []);

  const loadLivePairs = useCallback(
    async (isInitial: boolean = false) => {
      try {
        const livePairs = await fetchAllLiveMarketPairs();
        setMarketsError(null);
        setIsMarketsLoading(false);

        const existingSparks = new Map<string, number[]>();
        pairsRef.current.forEach((p) => {
          if (p.sparkline && p.sparkline.length >= 2) {
            existingSparks.set(p.symbol, p.sparkline);
          }
        });

        const mergedPairs = livePairs.map((lp) => {
          const prevSpark = existingSparks.get(lp.symbol);
          return {
            ...lp,
            sparkline: lp.sparkline && lp.sparkline.length >= 2 ? lp.sparkline : prevSpark || [],
          };
        });

        setPairs(mergedPairs);

        const currentActive = activePairRef.current;
        if (!currentActive) {
          const preferred =
            mergedPairs.find((p) => p.symbol === preferredSymbolRef.current) ||
            mergedPairs.find((p) => p.symbol === 'BTC/USDT') ||
            mergedPairs[0] ||
            null;
          if (preferred) {
            setActivePair(preferred);
          }
        } else {
          const updatedActive = mergedPairs.find((p) => p.symbol === currentActive.symbol);
          if (updatedActive) {
            setActivePair((prev) =>
              prev
                ? {
                    ...updatedActive,
                    sparkline:
                      updatedActive.sparkline.length >= 2
                        ? updatedActive.sparkline
                        : prev.sparkline,
                  }
                : updatedActive
            );
          }
        }

        const priceMap: Record<string, number> = {};
        mergedPairs.forEach((p) => {
          priceMap[p.symbol] = p.price;
        });

        if (isInitial) {
          requestSparklines(mergedPairs.slice(0, 18).map((p) => p.symbol));
        }

        if (Object.keys(priceMap).length > 0) {
          onEvaluateTriggersRef.current(priceMap);
        }
      } catch (err: any) {
        setIsMarketsLoading(false);
        setMarketsError(err?.message || 'Unable to load live trading markets');
      }
    },
    [requestSparklines]
  );

  useEffect(() => {
    loadLivePairs(true);
    const interval = setInterval(() => loadLivePairs(false), 15000);
    return () => clearInterval(interval);
  }, [loadLivePairs]);

  useEffect(() => {
    if (!activePair?.symbol) return;
    let isCancelled = false;
    let initialSnapshotLoaded = false;
    const currentSymbol = activePair.symbol;
    const abortController = new AbortController();

    async function loadMarketData(showSpinner: boolean) {
      if (showSpinner) setIsChartLoading(true);
      try {
        const data = await fetchRealMarketData(
          currentSymbol,
          timeframe,
          250,
          abortController.signal
        );
        if (isCancelled) return;

        initialSnapshotLoaded = true;
        setCandles(data.candles);
        if (data.orderBook) setOrderBook(data.orderBook);
        if (data.trades) setTrades(data.trades);

        const ticker = data.ticker || calculate24hMetrics(data.candles);
        if (ticker && ticker.price > 0) {
          const { price, change24h, high24h, low24h, volume24h } = ticker;
          setActivePair((prev) =>
            prev && prev.symbol === currentSymbol
              ? { ...prev, price, change24h, high24h, low24h, volume24h }
              : prev
          );

          setPairs((prevPairs) =>
            prevPairs.map((p) =>
              p.symbol === currentSymbol
                ? { ...p, price, change24h, high24h, low24h, volume24h }
                : p
            )
          );

          onEvaluateTriggersRef.current({ [currentSymbol]: price });
        }
      } catch (err: any) {
        if (!isCancelled && err?.name !== 'AbortError' && showSpinner) {
          onMarketDataErrorRef.current(
            err?.message || 'Failed to fetch market data from Binance feed.'
          );
        }
      } finally {
        if (!isCancelled && showSpinner) {
          setIsChartLoading(false);
        }
      }
    }

    loadMarketData(true);

    const unsubscribe = subscribeMarketStream(currentSymbol, timeframe, {
      onTicker: (t) => {
        if (isCancelled) return;
        setActivePair((prev) =>
          prev && prev.symbol === currentSymbol
            ? {
                ...prev,
                price: t.price,
                change24h: t.change24h,
                high24h: t.high24h,
                low24h: t.low24h,
                volume24h: t.volume24h,
              }
            : prev
        );
        setPairs((prev) =>
          prev.map((p) =>
            p.symbol === currentSymbol
              ? {
                  ...p,
                  price: t.price,
                  change24h: t.change24h,
                  high24h: t.high24h,
                  low24h: t.low24h,
                  volume24h: t.volume24h,
                }
              : p
          )
        );
        onEvaluateTriggersRef.current({ [currentSymbol]: t.price });
      },
      onCandle: (candle) => {
        if (isCancelled || !initialSnapshotLoaded) return;
        setCandles((prevCandles) => {
          if (prevCandles.length === 0) return [candle];
          const updated = [...prevCandles];
          const last = updated[updated.length - 1];
          if (last.time === candle.time) {
            updated[updated.length - 1] = candle;
          } else if (candle.time > last.time) {
            updated.push(candle);
            if (updated.length > 300) updated.shift();
          }
          return updated;
        });
      },
      onOrderBook: (book) => {
        if (isCancelled) return;
        setOrderBook(book);
      },
      onTrade: (trade) => {
        if (isCancelled) return;
        setTrades((prev) => [trade, ...prev].slice(0, 25));
      },
    });

    const marketRefreshPoll = setInterval(() => loadMarketData(false), 20000);

    return () => {
      isCancelled = true;
      abortController.abort();
      unsubscribe();
      clearInterval(marketRefreshPoll);
    };
  }, [activePair?.symbol, timeframe]);

  return {
    pairs,
    activePair,
    setActivePair,
    pairsRef,
    activePairRef,
    preferredSymbolRef,
    candles,
    setCandles,
    orderBook,
    trades,
    isMarketsLoading,
    marketsError,
    isChartLoading,
    setIsChartLoading,
    requestSparklines,
    loadLivePairs,
  };
}
