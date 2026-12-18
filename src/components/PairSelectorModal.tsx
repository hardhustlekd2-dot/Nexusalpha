import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { AreaChart, Area, YAxis, Tooltip } from 'recharts';
import { TradingPair, MarketCategory } from '../types';
import { formatCurrency, formatCompactNumber } from '../utils/calc';
import { soundFx } from '../utils/audio';
import { Search, X } from 'lucide-react';

interface PairSparklineProps {
  data: number[];
  isPositive: boolean;
  precision: number;
}

const PairSparkline: React.FC<PairSparklineProps> = React.memo(({ data, isPositive, precision }) => {
  const { validPoints, chartData, domain } = useMemo(() => {
    const valid = Array.isArray(data) ? data.filter((v) => Number.isFinite(v) && v > 0) : [];
    if (valid.length < 2) {
      return {
        validPoints: false,
        chartData: [] as Array<{ idx: number; price: number }>,
        domain: [0, 1] as [number, number],
      };
    }

    let min = valid[0];
    let max = valid[0];
    for (let i = 1; i < valid.length; i++) {
      if (valid[i] < min) min = valid[i];
      if (valid[i] > max) max = valid[i];
    }
    const span = max - min;
    const pad = span > 0 ? span * 0.1 : Math.abs(min) * 0.001 || 1;

    return {
      validPoints: true,
      chartData: valid.map((price, idx) => ({ idx, price })),
      domain: [min - pad, max + pad] as [number, number],
    };
  }, [data]);

  const strokeColor = isPositive ? '#00c076' : '#f6465d';

  if (!validPoints) {
    return (
      <div className="w-[72px] sm:w-[92px] h-7 mx-auto flex items-center justify-center">
        <div className="w-12 h-0.5 rounded-full bg-zinc-700/60" />
      </div>
    );
  }

  return (
    <div className="w-[72px] sm:w-[92px] h-7 mx-auto flex items-center justify-center">
      <AreaChart
        width={84}
        height={28}
        data={chartData}
        margin={{ top: 2, right: 2, left: 2, bottom: 2 }}
      >
        <YAxis domain={domain} hide />
        <Tooltip
          cursor={{ stroke: 'rgba(148, 163, 184, 0.35)', strokeWidth: 1 }}
          allowEscapeViewBox={{ x: true, y: true }}
          wrapperStyle={{ pointerEvents: 'none', zIndex: 50 }}
          content={({ active, payload }) => {
            if (!active || !payload || !payload.length) return null;
            const val = Number(payload[0].value);
            if (!Number.isFinite(val)) return null;
            return (
              <div className="px-1.5 py-0.5 rounded bg-[#0d1117] border border-white/15 text-[10px] font-bold text-white tabular-nums whitespace-nowrap">
                {formatCurrency(val, precision)}
              </div>
            );
          }}
        />
        <Area
          type="monotone"
          dataKey="price"
          stroke={strokeColor}
          strokeWidth={1.75}
          fill={strokeColor}
          fillOpacity={0.14}
          isAnimationActive={false}
          dot={false}
          activeDot={{ r: 2.5, fill: strokeColor, strokeWidth: 0 }}
        />
      </AreaChart>
    </div>
  );
});

interface PairSelectorModalProps {
  isOpen: boolean;
  onClose: () => void;
  pairs: TradingPair[];
  activeSymbol: string;
  onSelectPair: (pair: TradingPair) => void;
  onRequestSparklines?: (symbols: string[]) => void;
}

const PAGE_SIZE = 50;

export const PairSelectorModal: React.FC<PairSelectorModalProps> = ({
  isOpen,
  onClose,
  pairs,
  activeSymbol,
  onSelectPair,
  onRequestSparklines,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<MarketCategory>('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [searchTerm, selectedCategory, isOpen]);

  // Auto-focus search input & handle Escape key press
  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onClose();
        }
      };

      window.addEventListener('keydown', handleKeyDown);
      return () => {
        clearTimeout(timer);
        window.removeEventListener('keydown', handleKeyDown);
      };
    }
  }, [isOpen, onClose]);

  const categories: MarketCategory[] = ['All', 'Layer 1', 'Layer 2', 'DeFi', 'AI', 'Meme', 'Other'];

  const filteredPairs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return pairs.filter((p) => {
      const matchesSearch =
        !q ||
        p.symbol.toLowerCase().includes(q) ||
        p.baseAsset.toLowerCase().includes(q);
      const matchesCategory = selectedCategory === 'All' || p.category === selectedCategory;
      return matchesSearch && matchesCategory;
    });
  }, [pairs, searchTerm, selectedCategory]);

  const visiblePairs = useMemo(
    () => filteredPairs.slice(0, visibleCount),
    [filteredPairs, visibleCount]
  );

  // Lazy-fetch real 24h sparklines for currently visible pairs missing sparkline data
  useEffect(() => {
    if (!isOpen || !onRequestSparklines || visiblePairs.length === 0) return;
    const missing = visiblePairs
      .filter((p) => !p.sparkline || p.sparkline.length < 2)
      .slice(0, 30)
      .map((p) => p.symbol);
    if (missing.length > 0) {
      onRequestSparklines(missing);
    }
  }, [isOpen, visiblePairs, onRequestSparklines]);

  if (!isOpen) return null;

  const remainingCount = Math.max(0, filteredPairs.length - visiblePairs.length);

  const modalContent = (
    <div
      className="fixed inset-0 z-[99999] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 my-auto overflow-y-auto pointer-events-auto select-none font-sans"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="market-selector-title"
    >
      <div
        className="w-full max-w-2xl bg-[#12161f] border border-white/15 rounded-2xl flex flex-col max-h-[calc(100dvh-2rem)] sm:max-h-[calc(100dvh-3.5rem)] overflow-hidden text-zinc-100 relative my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-3 sm:p-4 border-b border-white/10 flex items-center justify-between bg-[#181d28] shrink-0">
          <h2 id="market-selector-title" className="text-sm sm:text-base font-extrabold flex items-center gap-2">
            <span className="text-[#00c076] tracking-tight">Select Trading Market</span>
            <span className="text-xs font-medium text-zinc-400">({filteredPairs.length} Live Pairs)</span>
          </h2>
          <button
            onClick={() => {
              soundFx.playClick();
              onClose();
            }}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#00c076]"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Search & Categories */}
        <div className="p-3 sm:p-4 border-b border-white/10 space-y-2.5 bg-[#0d1117]/95 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-[#00c076]" />
            <input
              ref={inputRef}
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search coin name or symbol across all live pairs..."
              className="w-full pl-9 pr-9 py-2 bg-[#161b22] border border-white/15 focus:border-[#00c076] focus:ring-2 focus:ring-[#00c076]/30 rounded-xl text-xs font-sans text-zinc-100 placeholder-zinc-500 focus:outline-none transition-all"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                className="absolute right-3 top-2 p-0.5 text-zinc-400 hover:text-white rounded-md transition-colors"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
            {categories.map((cat) => (
              <button
                key={cat}
                onClick={() => {
                  soundFx.playClick();
                  setSelectedCategory(cat);
                }}
                className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-[#00c076] text-black font-extrabold'
                    : 'bg-[#161b22] text-zinc-400 hover:text-white border border-white/10'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Pairs Table Container */}
        <div className="flex-1 overflow-y-auto min-h-0 p-1 sm:p-2 scrollbar-thin">
          {filteredPairs.length === 0 ? (
            <div className="p-8 text-center text-zinc-400 text-xs font-sans">
              {pairs.length === 0
                ? 'Loading live pairs from exchange feed...'
                : `No trading pairs match "${searchTerm}"`}
            </div>
          ) : (
            <>
              <table className="w-full text-left border-collapse text-xs font-sans">
                <thead>
                  <tr className="border-b border-white/10 text-[10px] text-zinc-400 uppercase tracking-wider font-semibold sticky top-0 z-10">
                    <th className="p-2 sm:p-2.5 bg-[#12161f]">Pair</th>
                    <th className="p-2 sm:p-2.5 text-right bg-[#12161f]">Last Price</th>
                    <th className="p-2 sm:p-2.5 text-right bg-[#12161f]">24h Change</th>
                    <th className="p-2 sm:p-2.5 text-right bg-[#12161f] hidden sm:table-cell">24h Volume</th>
                    <th className="p-2 sm:p-2.5 text-center bg-[#12161f]">24h Trend</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {visiblePairs.map((pair) => {
                    const isActive = pair.symbol === activeSymbol;
                    const isPositive = pair.change24h >= 0;

                    return (
                      <tr
                        key={pair.symbol}
                        onClick={() => {
                          soundFx.playClick();
                          onSelectPair(pair);
                          onClose();
                        }}
                        className={`hover:bg-white/10 cursor-pointer transition-colors ${
                          isActive ? 'bg-white/10 font-bold border-l-2 border-[#00c076] text-white' : ''
                        }`}
                      >
                        <td className="p-2 sm:p-2.5">
                          <div className="flex items-center gap-1.5 sm:gap-2">
                            <span className="font-extrabold text-zinc-100">{pair.symbol}</span>
                            <span className="hidden sm:inline-block text-[10px] px-1.5 py-0.2 rounded bg-white/5 text-zinc-400 border border-white/10 font-sans">
                              {pair.category}
                            </span>
                          </div>
                        </td>

                        <td className="p-2 sm:p-2.5 text-right font-sans text-zinc-200 tabular-nums font-semibold">
                          {formatCurrency(pair.price, pair.precision)}
                        </td>

                        <td className="p-2 sm:p-2.5 text-right font-sans font-black tabular-nums">
                          <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold text-white ${isPositive ? 'bg-[#00c076]' : 'bg-[#f6465d]'}`}>
                            {isPositive ? '+' : ''}{pair.change24h.toFixed(2)}%
                          </span>
                        </td>

                        <td className="p-2 sm:p-2.5 text-right font-sans text-zinc-400 tabular-nums hidden sm:table-cell">
                          ${formatCompactNumber(pair.volume24h)}
                        </td>

                        <td className="p-1.5 sm:p-2 text-center">
                          <PairSparkline
                            data={pair.sparkline}
                            isPositive={isPositive}
                            precision={pair.precision}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {remainingCount > 0 && (
                <div className="p-3 flex items-center justify-center gap-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setVisibleCount((c) => c + PAGE_SIZE);
                    }}
                    className="px-4 py-1.5 rounded-xl bg-[#181d28] hover:bg-[#202736] border border-white/10 text-xs font-bold text-[#00c076] cursor-pointer transition-colors"
                  >
                    Load More ({Math.min(PAGE_SIZE, remainingCount)} of {remainingCount} remaining)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setVisibleCount(filteredPairs.length);
                    }}
                    className="px-3 py-1.5 rounded-xl bg-[#161b22] hover:bg-white/10 border border-white/10 text-xs font-semibold text-zinc-300 cursor-pointer transition-colors"
                  >
                    Show All
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalContent, document.body);
};
