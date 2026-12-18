import React, { useState, useEffect, useMemo } from 'react';
import { Search, SquarePen, ArrowUpDown, Flame, Star, TrendingUp, TrendingDown, BarChart3 } from 'lucide-react';
import { TradingPair } from '../types';
import { soundFx } from '../utils/audio';
import { CoinIcon } from './CoinIcon';

interface MarketsPageProps {
  pairs: TradingPair[];
  onSelectPair: (pair: TradingPair) => void;
  onNavigateToFutures: () => void;
  onNavigateToSpot?: () => void;
  favorites?: string[];
  onToggleFavorite?: (symbol: string) => void;
}

const PAGE_SIZE = 60;

export const MarketsPage: React.FC<MarketsPageProps> = ({
  pairs,
  onSelectPair,
  onNavigateToFutures,
  onNavigateToSpot,
  favorites = [],
  onToggleFavorite,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [topTab, setTopTab] = useState<'markets' | 'insights' | 'data' | 'bubbles'>('markets');
  const [subTab, setSubTab] = useState<'favorites' | 'futures' | 'tradfi' | 'spot'>('futures');
  const [isEditingFavorites, setIsEditingFavorites] = useState(false);
  const [sortBy, setSortBy] = useState<'volume' | 'pair' | 'price' | 'change'>('volume');
  const [sortAsc, setSortAsc] = useState(false);
  const [displayLimit, setDisplayLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    setDisplayLimit(PAGE_SIZE);
  }, [searchTerm, topTab, subTab]);

  const toggleFavorite = (symbol: string, e: React.MouseEvent) => {
    e.stopPropagation();
    soundFx.playClick();
    onToggleFavorite?.(symbol);
  };

  const formatVol = (num: number) => {
    if (num >= 1e9) return (num / 1e9).toFixed(2) + 'B';
    if (num >= 1e6) return (num / 1e6).toFixed(2) + 'M';
    if (num >= 1e3) return (num / 1e3).toFixed(2) + 'K';
    return num.toFixed(0);
  };

  const formatSymbolName = (sym: string) => sym.replace('/', '');

  const searchFilteredPairs = useMemo(() => {
    const query = searchTerm.trim().toLowerCase().replace('/', '');
    return pairs.filter((p) => {
      if (!query) return true;
      const raw = formatSymbolName(p.symbol).toLowerCase();
      return raw.includes(query) || p.baseAsset.toLowerCase().includes(query);
    });
  }, [pairs, searchTerm]);

  const subTabFilteredPairs = useMemo(() => {
    return searchFilteredPairs.filter((p) => {
      if (subTab === 'favorites') return favorites.includes(p.symbol);
      if (subTab === 'tradfi') return false;
      return true;
    });
  }, [searchFilteredPairs, subTab, favorites]);

  const sortedPairs = useMemo(() => {
    return [...subTabFilteredPairs].sort((a, b) => {
      if (sortBy === 'volume') {
        return sortAsc ? a.volume24h - b.volume24h : b.volume24h - a.volume24h;
      }
      if (sortBy === 'price') {
        return sortAsc ? a.price - b.price : b.price - a.price;
      }
      if (sortBy === 'change') {
        return sortAsc ? a.change24h - b.change24h : b.change24h - a.change24h;
      }
      return sortAsc ? a.symbol.localeCompare(b.symbol) : b.symbol.localeCompare(a.symbol);
    });
  }, [subTabFilteredPairs, sortBy, sortAsc]);

  const handleSort = (type: 'pair' | 'price' | 'change') => {
    soundFx.playClick();
    if (sortBy === type) {
      setSortAsc(!sortAsc);
    } else {
      setSortBy(type);
      setSortAsc(false);
    }
  };

  const handleOpenPair = (pair: TradingPair) => {
    soundFx.playClick();
    onSelectPair(pair);
    if (subTab === 'spot' && onNavigateToSpot) {
      onNavigateToSpot();
    } else {
      onNavigateToFutures();
    }
  };

  const sortedByChange = useMemo(
    () => [...searchFilteredPairs].sort((a, b) => b.change24h - a.change24h),
    [searchFilteredPairs]
  );
  const topGainer = sortedByChange[0];
  const topLoser = sortedByChange[sortedByChange.length - 1];
  const volumeLeader = useMemo(
    () => [...searchFilteredPairs].sort((a, b) => b.volume24h - a.volume24h)[0],
    [searchFilteredPairs]
  );
  const totalVolume = useMemo(
    () => searchFilteredPairs.reduce((sum, p) => sum + (p.volume24h || 0), 0),
    [searchFilteredPairs]
  );
  const advancingCount = useMemo(
    () => searchFilteredPairs.filter((p) => p.change24h >= 0).length,
    [searchFilteredPairs]
  );

  const visibleMarkets = sortedPairs.slice(0, displayLimit);
  const remainingMarkets = Math.max(0, sortedPairs.length - visibleMarkets.length);
  const visibleInsights = sortedByChange.slice(0, displayLimit);
  const visibleData = searchFilteredPairs.slice(0, displayLimit);
  const bubblePairs = useMemo(
    () => [...searchFilteredPairs].sort((a, b) => b.volume24h - a.volume24h).slice(0, 60),
    [searchFilteredPairs]
  );

  return (
    <div className="flex-1 bg-[#0d1117] text-[#f0f3f8] flex flex-col overflow-y-auto overflow-x-hidden select-none pb-24 font-sans relative w-full">
      <div className="max-w-5xl mx-auto w-full px-1 sm:px-6 md:px-8 flex-1 flex flex-col">
        {/* Primary Header Tabs: Markets | Insights | Data | Bubbles */}
        <div className="px-3 border-b border-white/10 flex items-center justify-between gap-2 py-1.5 text-sm font-semibold overflow-x-auto overflow-y-hidden no-scrollbar w-full max-w-full shrink-0 bg-[#0d1117] sticky top-0 z-20">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar min-w-0">
            <button
              onClick={() => {
                soundFx.playClick();
                setTopTab('markets');
              }}
              className={`py-1.5 px-3.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                topTab === 'markets' ? 'app-tab-active' : 'app-tab-inactive'
              }`}
            >
              Markets ({pairs.length})
            </button>

            <button
              onClick={() => {
                soundFx.playClick();
                setTopTab('insights');
              }}
              className={`py-1.5 px-3.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                topTab === 'insights' ? 'app-tab-active' : 'app-tab-inactive'
              }`}
            >
              Insights
            </button>

            <button
              onClick={() => {
                soundFx.playClick();
                setTopTab('data');
              }}
              className={`py-1.5 px-3.5 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                topTab === 'data' ? 'app-tab-active' : 'app-tab-inactive'
              }`}
            >
              Data
            </button>

            <button
              onClick={() => {
                soundFx.playClick();
                setTopTab('bubbles');
              }}
              className={`py-1.5 px-3.5 transition-all flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                topTab === 'bubbles' ? 'app-tab-active' : 'app-tab-inactive'
              }`}
            >
              <span>Bubbles</span>
              <div className="w-2 h-2 rounded-full bg-[#00c076]" />
            </button>
          </div>

          <div className="bg-[#161b22] border border-white/10 h-7 rounded-full px-2.5 flex items-center gap-1.5 text-zinc-400 text-xs shrink-0 max-w-[130px] sm:max-w-[180px]">
            <Search className="w-3 h-3 text-[#00c076] shrink-0" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search coin..."
              className="bg-transparent text-[11px] font-medium text-white placeholder-zinc-500 focus:outline-none w-full min-w-0"
            />
          </div>
        </div>

        {/* TOP TAB 1: MARKETS */}
        {topTab === 'markets' && (
          <>
            <div className="px-3 py-2 flex items-center justify-between gap-2 border-b border-white/5 w-full max-w-full shrink-0">
              <div className="flex items-center gap-2 text-xs font-medium overflow-x-auto overflow-y-hidden no-scrollbar min-w-0 flex-1">
                <button
                  onClick={() => {
                    soundFx.playClick();
                    setSubTab('favorites');
                  }}
                  className={`px-3 py-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    subTab === 'favorites' ? 'app-subtab-active' : 'app-subtab-inactive'
                  }`}
                >
                  Favorites ({favorites.length})
                </button>
                <button
                  onClick={() => {
                    soundFx.playClick();
                    setSubTab('futures');
                  }}
                  className={`px-3 py-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    subTab === 'futures' ? 'app-subtab-active' : 'app-subtab-inactive'
                  }`}
                >
                  Futures
                </button>
                <button
                  onClick={() => {
                    soundFx.playClick();
                    setSubTab('tradfi');
                  }}
                  className={`px-3 py-1 flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    subTab === 'tradfi' ? 'app-subtab-active' : 'app-subtab-inactive'
                  }`}
                >
                  <span>TradFi</span>
                  <Flame className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                </button>
                <button
                  onClick={() => {
                    soundFx.playClick();
                    setSubTab('spot');
                  }}
                  className={`px-3 py-1 transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                    subTab === 'spot' ? 'app-subtab-active' : 'app-subtab-inactive'
                  }`}
                >
                  Spot
                </button>
              </div>

              <button
                onClick={() => {
                  soundFx.playClick();
                  setIsEditingFavorites((v) => !v);
                }}
                className={`p-1.5 rounded-lg cursor-pointer transition-colors shrink-0 ${
                  isEditingFavorites
                    ? 'bg-[#00c076]/20 text-[#00c076]'
                    : 'text-zinc-400 hover:text-white'
                }`}
                title={isEditingFavorites ? 'Done editing favorites' : 'Edit favorite pairs'}
              >
                <SquarePen className="w-4 h-4" />
              </button>
            </div>

            <div className="px-3 sm:px-4 py-2 border-b border-white/5 flex items-center justify-between text-[11px] text-zinc-400 font-medium w-full max-w-full shrink-0">
              <button
                onClick={() => handleSort('pair')}
                className="flex items-center gap-1 hover:text-zinc-300 cursor-pointer min-w-0 shrink"
              >
                <span className="truncate">Pair / Vol ({sortedPairs.length})</span>
                <ArrowUpDown className="w-3 h-3 text-zinc-500 shrink-0" />
              </button>

              <div className="flex items-center gap-4 sm:gap-8 shrink-0">
                <button
                  onClick={() => handleSort('price')}
                  className="flex items-center gap-1 hover:text-zinc-300 cursor-pointer"
                >
                  <span>Price</span>
                  <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                </button>

                <button
                  onClick={() => handleSort('change')}
                  className="flex items-center gap-1 hover:text-zinc-300 cursor-pointer"
                >
                  <span>24h Chg</span>
                  <ArrowUpDown className="w-3 h-3 text-zinc-500" />
                </button>
              </div>
            </div>

            {subTab === 'tradfi' ? (
              <div className="p-8 text-center space-y-3 bg-[#161b22]/50 rounded-2xl m-3 border border-white/5">
                <Flame className="w-8 h-8 text-amber-400 mx-auto opacity-80" />
                <div className="text-sm font-bold text-white">TradFi Markets Coming Soon</div>
                <p className="text-xs text-zinc-400 max-w-sm mx-auto">
                  Gold, FX, and Equity Index perpetual contracts are being onboarded. Switch to Futures or Spot for live Binance market feeds.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      soundFx.playClick();
                      setSubTab('futures');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-[#00c076] text-black font-bold text-xs cursor-pointer hover:bg-[#00d684]"
                  >
                    Browse Futures
                  </button>
                  <button
                    onClick={() => {
                      soundFx.playClick();
                      setSubTab('spot');
                    }}
                    className="px-3.5 py-1.5 rounded-xl bg-white/10 text-white font-bold text-xs cursor-pointer hover:bg-white/15"
                  >
                    Browse Spot
                  </button>
                </div>
              </div>
            ) : pairs.length === 0 ? (
              <div className="p-8 text-center text-zinc-400 text-xs">
                Loading live trading coins from exchange endpoint...
              </div>
            ) : sortedPairs.length === 0 ? (
              <div className="p-8 text-center space-y-2 text-zinc-400 text-xs">
                <Star className="w-7 h-7 mx-auto text-zinc-500 opacity-50" />
                <div className="font-semibold text-zinc-300">
                  {subTab === 'favorites' ? 'No favorite pairs yet' : 'No matching pairs found'}
                </div>
                {subTab === 'favorites' && (
                  <button
                    onClick={() => {
                      soundFx.playClick();
                      setSubTab('futures');
                    }}
                    className="mt-2 px-3 py-1.5 rounded-xl bg-[#00c076]/15 text-[#00c076] font-bold cursor-pointer hover:bg-[#00c076]/25"
                  >
                    Star Pairs from Futures
                  </button>
                )}
              </div>
            ) : (
              <>
                <div className="divide-y divide-white/5 w-full max-w-full">
                  {visibleMarkets.map((pair) => {
                    const formattedSym = formatSymbolName(pair.symbol);
                    const isNegative = pair.change24h < 0;
                    const isFav = favorites.includes(pair.symbol);

                    return (
                      <div
                        key={pair.symbol}
                        onClick={() => handleOpenPair(pair)}
                        className="px-3 sm:px-4 py-2.5 flex items-center justify-between hover:bg-zinc-900/40 cursor-pointer transition-colors w-full max-w-full min-w-0"
                      >
                        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 shrink">
                          <button
                            type="button"
                            onClick={(e) => toggleFavorite(pair.symbol, e)}
                            className={`p-1 transition-colors cursor-pointer shrink-0 ${
                              isEditingFavorites ? 'text-[#00c076]' : ''
                            }`}
                            title={isFav ? 'Remove from favorites' : 'Add to favorites'}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isFav ? 'text-[#00c076] fill-[#00c076]' : 'text-zinc-600 hover:text-zinc-300'
                              }`}
                            />
                          </button>
                          <CoinIcon symbol={pair.baseAsset} size={30} />
                          <div className="flex flex-col min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-xs text-white tracking-wide truncate">
                                {formattedSym}
                              </span>
                              <span className="text-[9px] px-1 py-0.5 rounded bg-white/5 text-zinc-400 font-bold">
                                {subTab === 'spot' ? 'SPOT' : 'PERP'}
                              </span>
                            </div>
                            <span className="text-[10px] text-zinc-400 font-medium font-sans tabular-nums truncate">
                              Vol {formatVol(pair.volume24h)}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 sm:gap-4 text-right font-sans tabular-nums shrink-0">
                          <div className="flex flex-col text-right">
                            {(() => {
                              const safePrec = Math.min(8, Math.max(0, Math.floor(pair.precision ?? 2)));
                              return (
                                <>
                                  <span className="font-extrabold text-xs text-white">
                                    {pair.price >= 1000
                                      ? pair.price.toLocaleString('en-US', { minimumFractionDigits: Math.min(1, safePrec), maximumFractionDigits: safePrec })
                                      : pair.price.toFixed(safePrec)}
                                  </span>
                                  <span className="text-[10px] text-zinc-400 font-medium">
                                    ${pair.price >= 1000 ? pair.price.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : pair.price.toFixed(safePrec)}
                                  </span>
                                </>
                              );
                            })()}
                          </div>

                          <div
                            className={`min-w-[64px] sm:min-w-[70px] py-1 px-1.5 sm:px-2 rounded-md text-[11px] font-black text-center text-white transition-colors shrink-0 ${
                              isNegative ? 'bg-[#f6465d]' : 'bg-[#00c076]'
                            }`}
                          >
                            {isNegative ? '' : '+'}
                            {pair.change24h.toFixed(2)}%
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {remainingMarkets > 0 && (
                  <div className="py-3 flex items-center justify-center gap-2 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playClick();
                        setDisplayLimit((n) => n + PAGE_SIZE);
                      }}
                      className="px-4 py-1.5 rounded-xl bg-[#181a20] hover:bg-[#202630] border border-white/10 text-xs font-bold text-[#00c076] cursor-pointer"
                    >
                      Load More ({Math.min(PAGE_SIZE, remainingMarkets)} of {remainingMarkets} remaining)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        soundFx.playClick();
                        setDisplayLimit(sortedPairs.length);
                      }}
                      className="px-3 py-1.5 rounded-xl bg-[#161b22] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 cursor-pointer"
                    >
                      Show All ({sortedPairs.length})
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {/* TOP TAB 2: INSIGHTS */}
        {topTab === 'insights' && (
          <div className="p-3 sm:p-4 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {topGainer && (
                <div
                  onClick={() => handleOpenPair(topGainer)}
                  className="bg-[#181a20] rounded-2xl p-3.5 border border-white/10 hover:border-[#00c076]/40 cursor-pointer transition-all"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span className="font-semibold">Top 24h Gainer</span>
                    <TrendingUp className="w-4 h-4 text-[#00c076]" />
                  </div>
                  <div className="text-base font-extrabold text-white">{topGainer.symbol}</div>
                  <div className="flex items-center justify-between mt-1 tabular-nums">
                    <span className="text-xs text-zinc-300 font-semibold">${topGainer.price.toFixed(topGainer.precision)}</span>
                    <span className="text-xs font-black text-[#00c076]">
                      {topGainer.change24h >= 0 ? '+' : ''}{topGainer.change24h.toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}

              {topLoser && (
                <div
                  onClick={() => handleOpenPair(topLoser)}
                  className="bg-[#181a20] rounded-2xl p-3.5 border border-white/10 hover:border-[#f6465d]/40 cursor-pointer transition-all"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span className="font-semibold">Top 24h Pullback</span>
                    <TrendingDown className="w-4 h-4 text-[#f6465d]" />
                  </div>
                  <div className="text-base font-extrabold text-white">{topLoser.symbol}</div>
                  <div className="flex items-center justify-between mt-1 tabular-nums">
                    <span className="text-xs text-zinc-300 font-semibold">${topLoser.price.toFixed(topLoser.precision)}</span>
                    <span className={`text-xs font-black ${topLoser.change24h >= 0 ? 'text-[#00c076]' : 'text-[#f6465d]'}`}>
                      {topLoser.change24h >= 0 ? '+' : ''}{topLoser.change24h.toFixed(2)}%
                    </span>
                  </div>
                </div>
              )}

              {volumeLeader && (
                <div
                  onClick={() => handleOpenPair(volumeLeader)}
                  className="bg-[#181a20] rounded-2xl p-3.5 border border-white/10 hover:border-amber-400/40 cursor-pointer transition-all"
                >
                  <div className="flex items-center justify-between text-[11px] text-zinc-400 mb-1">
                    <span className="font-semibold">Highest 24h Volume</span>
                    <BarChart3 className="w-4 h-4 text-amber-400" />
                  </div>
                  <div className="text-base font-extrabold text-white">{volumeLeader.symbol}</div>
                  <div className="flex items-center justify-between mt-1 tabular-nums">
                    <span className="text-xs text-zinc-300 font-semibold">${formatVol(volumeLeader.volume24h)}</span>
                    <span className="text-xs font-bold text-amber-400">{volumeLeader.category}</span>
                  </div>
                </div>
              )}
            </div>

            <div className="bg-[#181a20] rounded-2xl p-4 border border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white">Market Breadth ({searchFilteredPairs.length} Live Pairs)</span>
                <span className="text-zinc-400 tabular-nums">
                  Advancing: <span className="text-[#00c076] font-bold">{advancingCount}</span> / Declining:{' '}
                  <span className="text-[#f6465d] font-bold">{Math.max(0, searchFilteredPairs.length - advancingCount)}</span>
                </span>
              </div>
              <div className="w-full h-2.5 rounded-full bg-[#f6465d]/40 overflow-hidden">
                <div
                  className="h-full bg-[#00c076] transition-all"
                  style={{
                    width: `${searchFilteredPairs.length > 0 ? (advancingCount / searchFilteredPairs.length) * 100 : 50}%`,
                  }}
                />
              </div>
              <div className="text-[11px] text-zinc-400 tabular-nums">
                Combined 24h Quote Volume: <span className="text-white font-bold">${formatVol(totalVolume)}</span>
              </div>
            </div>

            <div className="bg-[#181a20] rounded-2xl border border-white/10 divide-y divide-white/5">
              {visibleInsights.map((pair) => {
                const isPos = pair.change24h >= 0;
                return (
                  <div
                    key={pair.symbol}
                    onClick={() => handleOpenPair(pair)}
                    className="px-4 py-2.5 flex items-center justify-between hover:bg-white/[0.03] cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5">
                      <CoinIcon symbol={pair.baseAsset} size={28} />
                      <div>
                        <div className="text-xs font-bold text-white">{pair.symbol}</div>
                        <div className="text-[10px] text-zinc-400">{pair.category}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 tabular-nums">
                      <span className="text-xs font-bold text-white">${pair.price.toFixed(pair.precision)}</span>
                      <span className={`min-w-[68px] py-1 px-2 rounded-md text-[11px] font-black text-center text-white ${isPos ? 'bg-[#00c076]' : 'bg-[#f6465d]'}`}>
                        {isPos ? '+' : ''}{pair.change24h.toFixed(2)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            {sortedByChange.length > visibleInsights.length && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    setDisplayLimit((n) => n + PAGE_SIZE);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#181a20] hover:bg-[#202630] border border-white/10 text-xs font-bold text-[#00c076] cursor-pointer"
                >
                  Load More ({sortedByChange.length - visibleInsights.length} more)
                </button>
              </div>
            )}
          </div>
        )}

        {/* TOP TAB 3: DATA */}
        {topTab === 'data' && (
          <div className="p-3 sm:p-4 space-y-2.5">
            <div className="text-xs text-zinc-400 px-1 flex items-center justify-between">
              <span>24h Range & Liquidity Metrics ({searchFilteredPairs.length} Live Coins)</span>
              <span className="tabular-nums">Total Vol: ${formatVol(totalVolume)}</span>
            </div>
            <div className="bg-[#181a20] rounded-2xl border border-white/10 divide-y divide-white/5">
              {visibleData.map((pair) => {
                const span = pair.high24h - pair.low24h;
                const posPct = span > 0 ? Math.min(100, Math.max(0, ((pair.price - pair.low24h) / span) * 100)) : 50;
                const isPos = pair.change24h >= 0;
                return (
                  <div
                    key={pair.symbol}
                    onClick={() => handleOpenPair(pair)}
                    className="p-3.5 hover:bg-white/[0.03] cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-white">{pair.symbol}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-zinc-400">{pair.category}</span>
                      </div>
                      <div className="flex items-center gap-3 text-xs tabular-nums">
                        <span className="text-zinc-400">
                          Vol <span className="text-white font-bold">${formatVol(pair.volume24h)}</span>
                        </span>
                        <span className={`font-bold ${isPos ? 'text-[#00c076]' : 'text-[#f6465d]'}`}>
                          {isPos ? '+' : ''}{pair.change24h.toFixed(2)}%
                        </span>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-[10px] text-zinc-400 tabular-nums">
                        <span>Low: ${pair.low24h.toFixed(pair.precision)}</span>
                        <span className="text-white font-semibold">Last: ${pair.price.toFixed(pair.precision)}</span>
                        <span>High: ${pair.high24h.toFixed(pair.precision)}</span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-zinc-800 relative">
                        <div
                          className={`h-full rounded-full ${isPos ? 'bg-[#00c076]' : 'bg-[#f6465d]'}`}
                          style={{ width: `${posPct}%` }}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {searchFilteredPairs.length > visibleData.length && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    setDisplayLimit((n) => n + PAGE_SIZE);
                  }}
                  className="px-4 py-1.5 rounded-xl bg-[#181a20] hover:bg-[#202630] border border-white/10 text-xs font-bold text-[#00c076] cursor-pointer"
                >
                  Load More ({searchFilteredPairs.length - visibleData.length} more)
                </button>
              </div>
            )}
          </div>
        )}

        {/* TOP TAB 4: BUBBLES */}
        {topTab === 'bubbles' && (
          <div className="p-3 sm:p-4 space-y-3">
            <div className="text-xs text-zinc-400 flex items-center justify-between px-1">
              <span>Top 60 Live Market Bubbles (Sized by 24h Volume)</span>
              <span>Click any bubble to trade</span>
            </div>
            <div className="bg-[#181a20] rounded-2xl border border-white/10 p-4 sm:p-6 flex flex-wrap items-center justify-center gap-4 min-h-[340px]">
              {bubblePairs.map((pair) => {
                const maxVol = Math.max(...bubblePairs.map((p) => p.volume24h || 1), 1);
                const weight = Math.sqrt((pair.volume24h || 1) / maxVol);
                const diameter = Math.round(76 + weight * 68);
                const isPos = pair.change24h >= 0;
                const intensity = Math.min(0.42, 0.14 + Math.abs(pair.change24h) * 0.03);

                return (
                  <button
                    key={pair.symbol}
                    type="button"
                    onClick={() => handleOpenPair(pair)}
                    style={{
                      width: `${diameter}px`,
                      height: `${diameter}px`,
                      backgroundColor: isPos
                        ? `rgba(0, 192, 118, ${intensity})`
                        : `rgba(246, 70, 93, ${intensity})`,
                    }}
                    className={`rounded-full flex flex-col items-center justify-center border transition-colors cursor-pointer p-2 text-center ${
                      isPos ? 'border-[#00c076]/60 text-white hover:border-[#00c076]' : 'border-[#f6465d]/60 text-white hover:border-[#f6465d]'
                    }`}
                  >
                    <span className="font-black text-xs sm:text-sm leading-tight">{pair.baseAsset}</span>
                    <span className={`font-extrabold text-[11px] tabular-nums ${isPos ? 'text-[#00c076]' : 'text-[#f6465d]'}`}>
                      {isPos ? '+' : ''}{pair.change24h.toFixed(2)}%
                    </span>
                    <span className="text-[9px] text-zinc-300 tabular-nums">${formatVol(pair.volume24h)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
