import React, { useState, useEffect, useMemo } from 'react';
import {
  Eye,
  EyeOff,
  ArrowDownToLine,
  ArrowUpFromLine,
  Send,
  ChevronRight,
  ArrowRightLeft,
  Star,
} from 'lucide-react';
import { TradingPair, Portfolio, Position } from '../types';
import { soundFx } from '../utils/audio';
import { calculateTotalEquity } from '../utils/calc';
import { CoinIcon } from './CoinIcon';
import { PortfolioHistoryWidget } from './PortfolioHistoryWidget';

interface HomePageProps {
  pairs: TradingPair[];
  portfolio: Portfolio;
  positions: Position[];
  onSelectPair: (pair: TradingPair) => void;
  onNavigateToFutures: () => void;
  onNavigateToSpot?: () => void;
  onOpenDeposit: () => void;
  onOpenTransfer?: () => void;
  favorites?: string[];
  onToggleFavorite?: (symbol: string) => void;
  onRequestSparklines?: (symbols: string[]) => void;
}

const PAGE_SIZE = 60;

export const HomePage: React.FC<HomePageProps> = ({
  pairs,
  portfolio,
  positions,
  onSelectPair,
  onNavigateToFutures,
  onNavigateToSpot,
  onOpenDeposit,
  onOpenTransfer,
  favorites = [],
  onToggleFavorite,
  onRequestSparklines,
}) => {
  const [hideBalance, setHideBalance] = useState(false);
  const [activeMarketTab, setActiveMarketTab] = useState<'favorites' | 'hot' | 'gainers' | 'losers' | 'vol'>('hot');
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    setDisplayLimit(PAGE_SIZE);
  }, [activeMarketTab]);

  const toggleFavorite = (symbol: string, e: React.MouseEvent) => {
    e.stopPropagation();
    soundFx.playClick();
    onToggleFavorite?.(symbol);
  };

  const totalEquity = calculateTotalEquity(portfolio, positions, pairs);

  let spotBalance = 0;
  if (portfolio.spotBalances) {
    Object.entries(portfolio.spotBalances).forEach(([asset, val]) => {
      const amount = Number(val) || 0;
      if (amount > 0) {
        if (asset === 'USDT') {
          spotBalance += amount;
        } else {
          const pair = pairs.find((p) => p.baseAsset === asset && p.quoteAsset === 'USDT');
          spotBalance += amount * (pair ? pair.price : 0);
        }
      }
    });
  }

  const futuresBalance =
    (portfolio.usdtBalance || 0) +
    positions.reduce((acc, pos) => acc + (pos.margin || 0) + (pos.pnl || 0), 0);
  const earnBalance = portfolio.earnUsdt || 0;
  const btcPrice = pairs.find((p) => p.baseAsset === 'BTC' && p.quoteAsset === 'USDT')?.price || 0;
  const btcEq = btcPrice > 0 ? (totalEquity / btcPrice).toFixed(4) : '0.0000';

  const portfolioSyncKey = useMemo(() => {
    const spotSum = Object.entries(portfolio.spotBalances || {})
      .map(([k, v]) => `${k}:${Number(v || 0).toFixed(6)}`)
      .sort()
      .join('|');
    return `${(portfolio.usdtBalance || 0).toFixed(2)}:${(portfolio.fundingUsdt || 0).toFixed(2)}:${(
      portfolio.earnUsdt || 0
    ).toFixed(2)}:${(portfolio.copyUsdt || 0).toFixed(2)}:${positions.length}:${spotSum}`;
  }, [portfolio, positions.length]);

  const displayPairs = useMemo(() => {
    return [...pairs]
      .filter((p) => {
        if (activeMarketTab === 'favorites') return favorites.includes(p.symbol);
        if (activeMarketTab === 'gainers') return p.change24h >= 0;
        if (activeMarketTab === 'losers') return p.change24h < 0;
        return true;
      })
      .sort((a, b) => {
        if (activeMarketTab === 'vol') return (b.volume24h || 0) - (a.volume24h || 0);
        if (activeMarketTab === 'gainers') return (b.change24h || 0) - (a.change24h || 0);
        if (activeMarketTab === 'losers') return (a.change24h || 0) - (b.change24h || 0);
        return (b.volume24h || 0) - (a.volume24h || 0);
      });
  }, [pairs, activeMarketTab, favorites]);

  const carouselPairs = useMemo(() => displayPairs.slice(0, 6), [displayPairs]);

  useEffect(() => {
    if (!onRequestSparklines || carouselPairs.length === 0) return;
    const missing = carouselPairs
      .filter((p) => !p.sparkline || p.sparkline.length < 2)
      .map((p) => p.symbol);
    if (missing.length > 0) {
      onRequestSparklines(missing);
    }
  }, [carouselPairs, onRequestSparklines]);

  const visibleTablePairs = displayPairs.slice(0, displayLimit);
  const remainingCount = Math.max(0, displayPairs.length - visibleTablePairs.length);

  return (
    <div className="flex-1 overflow-y-auto overflow-x-hidden bg-[#0d1117] dark:bg-[#0d1117] text-zinc-100 font-sans px-3 sm:px-4 pt-2 pb-24 max-w-4xl mx-auto w-full select-none relative">
      {/* 1. Total Balance Card */}
      <div className="relative overflow-hidden rounded-2xl bg-[#181a20] border border-white/10 p-3.5 sm:p-4 mb-3.5">
        <div className="flex items-start justify-between relative z-10">
          <div>
            <div className="flex items-center gap-1.5 text-zinc-400 text-xs font-medium mb-1">
              <span>Total Balance</span>
              <button
                onClick={() => {
                  soundFx.playClick();
                  setHideBalance(!hideBalance);
                }}
                className="hover:text-zinc-200 cursor-pointer transition-colors"
              >
                {hideBalance ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              </button>
            </div>

            <div className="flex items-baseline gap-2 mb-1">
              <span className="text-2xl sm:text-3xl font-black tracking-tight text-white font-sans">
                {hideBalance
                  ? '••••••'
                  : totalEquity.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
              <span className="text-xs font-bold text-[#00c076]">USD</span>
            </div>

            <div className="text-xs text-zinc-400 font-medium font-sans">
              ≈ {hideBalance ? '••••' : btcEq} BTC
            </div>
          </div>

          <div className="text-right text-[11px] text-zinc-300 space-y-1 bg-black/40 px-3 py-2 rounded-xl">
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">Spot</span>
              <span className="font-bold text-white">
                {spotBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">Futures</span>
              <span className="font-bold text-white">
                {futuresBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
            <div className="flex justify-between gap-3">
              <span className="text-zinc-400">Earn</span>
              <span className="font-bold text-[#00c076]">
                {earnBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Quick Action Buttons */}
      <div className="grid grid-cols-4 gap-2.5 mb-3.5">
        <button
          onClick={() => {
            soundFx.playClick();
            onOpenDeposit();
          }}
          className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-[#181a20] hover:bg-[#202630] transition-colors group cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-[#00c076]/15 text-[#00c076] flex items-center justify-center transition-colors">
            <ArrowDownToLine className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-zinc-200">Deposit</span>
        </button>

        <button
          onClick={() => {
            soundFx.playClick();
            if (onNavigateToSpot) onNavigateToSpot();
            else onNavigateToFutures();
          }}
          className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-[#181a20] hover:bg-[#202630] transition-colors group cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-[#00c076]/15 text-[#00c076] flex items-center justify-center transition-colors">
            <ArrowRightLeft className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-zinc-200">Spot</span>
        </button>

        <button
          onClick={() => {
            soundFx.playClick();
            if (onOpenTransfer) onOpenTransfer();
            else onOpenDeposit();
          }}
          className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-[#181a20] hover:bg-[#202630] transition-colors group cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-[#00c076]/15 text-[#00c076] flex items-center justify-center transition-colors">
            <Send className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-zinc-200">Send</span>
        </button>

        <button
          onClick={() => {
            soundFx.playClick();
            if (onOpenTransfer) onOpenTransfer();
            else onOpenDeposit();
          }}
          className="flex flex-col items-center gap-1.5 p-2.5 rounded-2xl bg-[#181a20] hover:bg-[#202630] transition-colors group cursor-pointer"
        >
          <div className="w-9 h-9 rounded-full bg-[#00c076]/15 text-[#00c076] flex items-center justify-center transition-colors">
            <ArrowUpFromLine className="w-4 h-4" />
          </div>
          <span className="text-xs font-semibold text-zinc-200">Withdraw</span>
        </button>
      </div>

      {/* 3. 30-Day Historical Portfolio Balance Widget */}
      <PortfolioHistoryWidget
        totalEquity={totalEquity}
        hideBalance={hideBalance}
        portfolioSyncKey={portfolioSyncKey}
      />

      {/* 4. Markets & Favorites Section */}
      <div className="mb-4">
        <div className="flex items-center justify-between border-b border-white/10 mb-3 pb-0.5">
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar pt-1">
            <button
              onClick={() => {
                soundFx.playClick();
                setActiveMarketTab('favorites');
              }}
              className={`cursor-pointer pb-2 flex items-center gap-1.5 text-xs shrink-0 ${
                activeMarketTab === 'favorites' ? 'app-subtab-active' : 'app-subtab-inactive'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${activeMarketTab === 'favorites' ? 'text-[#00c076] fill-[#00c076]' : 'text-[#848e9c]'}`} />
              <span>Favorites</span>
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setActiveMarketTab('hot');
              }}
              className={`cursor-pointer pb-2 text-xs shrink-0 ${
                activeMarketTab === 'hot' ? 'app-subtab-active' : 'app-subtab-inactive'
              }`}
            >
              Hot
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setActiveMarketTab('gainers');
              }}
              className={`cursor-pointer pb-2 text-xs shrink-0 ${
                activeMarketTab === 'gainers' ? 'app-subtab-active' : 'app-subtab-inactive'
              }`}
            >
              Gainers
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setActiveMarketTab('losers');
              }}
              className={`cursor-pointer pb-2 text-xs shrink-0 ${
                activeMarketTab === 'losers' ? 'app-subtab-active' : 'app-subtab-inactive'
              }`}
            >
              Losers
            </button>
            <button
              onClick={() => {
                soundFx.playClick();
                setActiveMarketTab('vol');
              }}
              className={`cursor-pointer pb-2 text-xs shrink-0 ${
                activeMarketTab === 'vol' ? 'app-subtab-active' : 'app-subtab-inactive'
              }`}
            >
              24h Vol
            </button>
          </div>

          <button
            onClick={() => {
              soundFx.playClick();
              onNavigateToFutures();
            }}
            className="text-xs text-[#848e9c] hover:text-[#00c076] flex items-center gap-1 font-semibold transition-colors shrink-0 pb-2 pl-2"
          >
            <span>More</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Markets Carousel Cards */}
        <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-2 mb-3">
          {carouselPairs.map((pair) => {
            const isPos = pair.change24h >= 0;
            const isFav = favorites.includes(pair.symbol);
            const hasSpark = Array.isArray(pair.sparkline) && pair.sparkline.length >= 2;
            const pts = hasSpark ? pair.sparkline : [];
            const minVal = hasSpark ? Math.min(...pts) : 0;
            const maxVal = hasSpark ? Math.max(...pts) : 1;
            const range = maxVal - minVal || 1;
            const linePoints = hasSpark
              ? pts.map((val, idx) => {
                  const x = (idx / (pts.length - 1)) * 100;
                  const y = 26 - ((val - minVal) / range) * 22;
                  return `${x.toFixed(1)},${y.toFixed(1)}`;
                })
              : [];
            const linePath = hasSpark ? `M ${linePoints.join(' L ')}` : '';
            const areaPath = hasSpark ? `${linePath} L 100,30 L 0,30 Z` : '';

            return (
              <div
                key={pair.symbol}
                onClick={() => {
                  soundFx.playClick();
                  onSelectPair(pair);
                  onNavigateToFutures();
                }}
                className="min-w-[145px] flex-1 bg-[#181a20] rounded-xl p-3 hover:bg-[#202630] transition-all cursor-pointer group shrink-0 relative"
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-1">
                    <span className="font-bold text-xs text-white group-hover:text-[#00c076] transition-colors">
                      {pair.symbol}
                    </span>
                  </div>
                  <button
                    onClick={(e) => toggleFavorite(pair.symbol, e)}
                    className="text-zinc-500 hover:text-[#00c076] transition-colors p-0.5"
                  >
                    <Star className={`w-3.5 h-3.5 ${isFav ? 'text-[#00c076] fill-[#00c076]' : ''}`} />
                  </button>
                </div>

                <div className="font-bold text-sm text-white mb-1 tabular-nums">
                  {(() => {
                    const safePrec = Math.min(8, Math.max(0, Math.floor(pair.precision ?? 2)));
                    return pair.price.toLocaleString('en-US', {
                      minimumFractionDigits: safePrec,
                      maximumFractionDigits: safePrec,
                    });
                  })()}
                </div>

                <div className="flex items-center justify-between mb-1.5">
                  <span className={`text-[10px] font-black px-2 py-0.5 rounded-md text-white tabular-nums ${isPos ? 'bg-[#00c076]' : 'bg-[#f6465d]'}`}>
                    {isPos ? '+' : ''}{pair.change24h.toFixed(2)}%
                  </span>
                </div>

                {/* Live SVG Sparkline (Flat fill, rendered only from real endpoints) */}
                <div className="w-full h-6 flex items-center">
                  {hasSpark ? (
                    <svg className="w-full h-full overflow-visible" viewBox="0 0 100 30" preserveAspectRatio="none">
                      <path
                        d={areaPath}
                        fill={isPos ? 'rgba(0, 192, 118, 0.14)' : 'rgba(246, 70, 93, 0.14)'}
                      />
                      <path
                        d={linePath}
                        fill="none"
                        stroke={isPos ? '#00c076' : '#f6465d'}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    <div className="w-full h-0.5 rounded-full bg-zinc-700/50" />
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Detailed Markets List Table */}
        <div className="bg-[#181a20] rounded-2xl p-2.5 space-y-1">
          <div className="flex items-center justify-between px-2 py-1 text-[11px] font-semibold text-zinc-400 border-b border-white/5">
            <span>Name / 24h Vol ({displayPairs.length})</span>
            <div className="flex items-center gap-8">
              <span>Last Price</span>
              <span>24h Change</span>
            </div>
          </div>

          {pairs.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              Loading live trading coins from exchange endpoint...
            </div>
          ) : visibleTablePairs.length === 0 ? (
            <div className="py-8 text-center text-xs text-zinc-400">
              No pairs found in this tab.
            </div>
          ) : (
            <>
              {visibleTablePairs.map((pair) => {
                const isPos = pair.change24h >= 0;
                const isFav = favorites.includes(pair.symbol);
                const safePrec = Math.min(8, Math.max(0, Math.floor(pair.precision ?? 2)));
                return (
                  <div
                    key={pair.symbol}
                    onClick={() => {
                      soundFx.playClick();
                      onSelectPair(pair);
                      onNavigateToFutures();
                    }}
                    className="flex items-center justify-between p-2 rounded-xl hover:bg-white/[0.04] transition-colors cursor-pointer group"
                  >
                    <div className="flex items-center gap-2.5">
                      <button
                        onClick={(e) => toggleFavorite(pair.symbol, e)}
                        className="text-zinc-500 hover:text-[#00c076] transition-colors p-1"
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'text-[#00c076] fill-[#00c076]' : ''}`} />
                      </button>
                      <CoinIcon symbol={pair.baseAsset} size={28} />
                      <div>
                        <div className="flex items-baseline gap-1">
                          <span className="font-bold text-sm text-white group-hover:text-[#00c076] transition-colors">
                            {pair.baseAsset}
                          </span>
                          <span className="text-[10px] text-zinc-400 font-semibold">/{pair.quoteAsset}</span>
                        </div>
                        <div className="text-[11px] text-zinc-400 font-sans">
                          Vol {(pair.volume24h / 1e6).toFixed(1)}M
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 text-right">
                      <div>
                        <div className="font-bold text-sm text-white tabular-nums">
                          {pair.price.toLocaleString('en-US', {
                            minimumFractionDigits: safePrec,
                            maximumFractionDigits: safePrec,
                          })}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-sans tabular-nums">
                          ≈ ${pair.price.toLocaleString('en-US', {
                            minimumFractionDigits: Math.min(2, safePrec),
                            maximumFractionDigits: safePrec,
                          })}
                        </div>
                      </div>

                      <div className={`min-w-[72px] px-2.5 py-1 rounded-md text-xs font-black text-center text-white tabular-nums ${isPos ? 'bg-[#00c076]' : 'bg-[#f6465d]'}`}>
                        {isPos ? '+' : ''}{pair.change24h.toFixed(2)}%
                      </div>
                    </div>
                  </div>
                );
              })}

              {remainingCount > 0 && (
                <div className="pt-2 pb-1 flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setDisplayLimit((n) => n + PAGE_SIZE);
                    }}
                    className="px-4 py-1.5 rounded-xl bg-[#161b22] hover:bg-white/10 border border-white/10 text-xs font-bold text-[#00c076] cursor-pointer transition-colors"
                  >
                    Load More ({Math.min(PAGE_SIZE, remainingCount)} of {remainingCount} more)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setDisplayLimit(displayPairs.length);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#161b22] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 cursor-pointer transition-colors"
                  >
                    Show All ({displayPairs.length})
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
