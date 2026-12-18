import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Position, Order, Portfolio, TradingPair } from '../types';
import { formatCurrency, formatNumber } from '../utils/calc';
import { soundFx } from '../utils/audio';
import { PositionCard } from './PositionCard';
import { 
  ChevronRight, 
  Pencil, 
  Share2, 
  ArrowUpDown, 
  Home, 
  BarChart2, 
  ArrowLeftRight, 
  Wallet,
  Layers,
  LayoutGrid,
  X,
  Clock
} from 'lucide-react';

export interface PositionsPanelProps {
  positions: Position[];
  orders: Order[];
  orderHistory: Order[];
  portfolio: Portfolio;
  pairs: TradingPair[];
  activeSymbol?: string;
  onClosePosition: (positionId: string) => void;
  onReversePosition?: (pos: Position) => void;
  onCancelOrder: (orderId: string) => void;
}

export const PositionsPanel: React.FC<PositionsPanelProps> = ({
  positions,
  orders,
  orderHistory,
  portfolio,
  pairs,
  activeSymbol,
  onClosePosition,
  onReversePosition,
  onCancelOrder,
}) => {
  const [activeTab, setActiveTab] = useState<'positions' | 'orders' | 'copy'>('positions');
  const [showCurrentOnly, setShowCurrentOnly] = useState(false);

  const displayPositions = showCurrentOnly && activeSymbol
    ? positions.filter((p) => p.symbol === activeSymbol)
    : positions;
  const displayOrders = showCurrentOnly && activeSymbol
    ? orders.filter((o) => o.symbol === activeSymbol)
    : orders;
  const openOrdersCount = displayOrders.filter((o) => o.status === 'open').length;

  return (
    <div id="positions-section" className="w-full bg-[#0d1117] border-t border-white/5 flex flex-col shrink-0 text-xs font-sans select-none overflow-hidden pb-12">
      {/* Scroll Section Header Banner */}
      <div className="px-4 py-2 bg-[#181a20] border-b border-white/5 flex items-center justify-between text-zinc-400 text-[11px]">
        <div className="flex items-center gap-2">
          <Layers className="w-3.5 h-3.5 text-amber-400" />
          <span className="font-bold text-zinc-200">Terminal Positions & Open Orders</span>
        </div>
        <span className="text-[10px] text-amber-400/90 font-mono font-semibold bg-amber-400/10 px-2 py-0.5 rounded border border-amber-400/15">
          Scroll Overview
        </span>
      </div>

      {/* 1. Header Row Tabs: Positions (1) | Orders (0) | Copy trades */}
      <div className="py-1 px-3 bg-[#0b0e11] border-b border-white/10 flex items-center justify-between text-zinc-400 shrink-0">
        <div className="flex items-center gap-2 font-medium text-xs">
          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTab('positions');
            }}
            className={`py-1.5 px-3 transition-all cursor-pointer ${
              activeTab === 'positions' ? 'app-tab-active' : 'app-tab-inactive'
            }`}
          >
            <span>Positions ({displayPositions.length})</span>
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTab('orders');
            }}
            className={`py-1.5 px-3 transition-all cursor-pointer ${
              activeTab === 'orders' ? 'app-tab-active' : 'app-tab-inactive'
            }`}
          >
            <span>Orders ({openOrdersCount})</span>
          </button>

          <button
            onClick={() => {
              soundFx.playClick();
              setActiveTab('copy');
            }}
            className={`py-1.5 px-3 transition-all cursor-pointer ${
              activeTab === 'copy' ? 'app-tab-active' : 'app-tab-inactive'
            }`}
          >
            <span>Copy trades</span>
          </button>
        </div>

        {/* Right Layout Toggle Icon */}
        <button className="text-zinc-300 hover:text-white cursor-pointer p-0.5">
          <LayoutGrid className="w-3.5 h-3.5 text-zinc-300" />
        </button>
      </div>

      {/* 2. Controls Row: [ ] Show current  |  Close all button */}
      <div className="px-4 py-2 flex items-center justify-between bg-[#141822] shrink-0 text-xs text-zinc-300 border-b border-white/5">
        <label className="flex items-center gap-1.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={showCurrentOnly}
            onChange={(e) => setShowCurrentOnly(e.target.checked)}
            className="w-3.5 h-3.5 rounded bg-[#181a20] border-white/20 text-[#00c076] focus:ring-0 cursor-pointer accent-[#00c076]"
          />
          <span className="text-zinc-300 font-medium text-[11px]">Show current pair only</span>
        </label>

        <button
          onClick={() => {
            soundFx.playClick();
            displayPositions.forEach((p) => onClosePosition(p.id));
          }}
          className="px-3 py-1 rounded-full bg-[#181a20] hover:bg-[#2b313a] text-white font-semibold text-[11px] transition-colors cursor-pointer border border-white/10"
        >
          Close all
        </button>
      </div>

      {/* 3. Position Items Content */}
      <div className="px-4 py-3 space-y-4">
        {activeTab === 'positions' && (
          <>
            {displayPositions.length === 0 ? (
              <div className="py-8 text-center text-zinc-500 font-sans space-y-1">
                <Layers className="w-7 h-7 mx-auto text-zinc-600 stroke-[1.5]" />
                <p className="text-xs font-semibold text-zinc-400">No open positions</p>
                <p className="text-[10px] text-zinc-600">Open a Long or Short trade to see real-time positions here</p>
              </div>
            ) : (
              displayPositions.map((pos, idx) => (
                <PositionCard
                  key={`${pos.id}-${idx}`}
                  pos={pos}
                  onClosePosition={onClosePosition}
                  onReversePosition={onReversePosition}
                />
              ))
            )}
        </>
      )}

        {activeTab === 'orders' && (
          displayOrders.length === 0 ? (
            <div className="py-8 text-center text-zinc-500 font-sans space-y-1">
              <Clock className="w-7 h-7 mx-auto text-zinc-600 stroke-[1.5]" />
              <p className="text-xs font-semibold text-zinc-400">No active limit orders</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {displayOrders.map((ord, idx) => {
                const isBuy = ord.side === 'buy';
                const baseAsset = ord.symbol.split('/')[0].replace(/USDT$/i, '');
                return (
                  <div
                    key={`${ord.id}-${idx}`}
                    className="p-2.5 rounded-lg bg-[#181a20] border border-white/10 space-y-2 text-sans select-none hover:border-white/15 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 flex-wrap">
                        <div className={`w-3.5 h-3.5 rounded flex items-center justify-center font-extrabold text-[9px] shrink-0 ${
                          isBuy ? 'bg-[#00c076] text-black' : 'bg-[#f6465d] text-white'
                        }`}>
                          {isBuy ? 'B' : 'S'}
                        </div>
                        <span className="font-bold text-white text-xs tracking-tight leading-none">{ord.symbol}</span>
                        <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none capitalize">
                          {ord.type.replace('_', ' ')}
                        </span>
                        {ord.leverage && (
                          <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none">
                            {ord.leverage}X
                          </span>
                        )}
                      </div>

                      <button
                        onClick={() => {
                          soundFx.playClick();
                          onCancelOrder(ord.id);
                        }}
                        className="text-zinc-400 hover:text-rose-400 cursor-pointer p-1 rounded-md hover:bg-white/5 transition-all text-[10px] font-bold flex items-center gap-0.5"
                        title="Cancel Order"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-0.5">
                      <div>
                        <span className="text-[10px] text-zinc-400 font-normal border-b border-dashed border-zinc-600/70 inline-block pb-0.5 self-start">
                          Order Price
                        </span>
                        <div className="text-xs font-bold text-white font-sans mt-0.5 leading-tight">
                          ${ord.price.toFixed(2)}
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 font-normal border-b border-dashed border-zinc-600/70 inline-block pb-0.5 text-right">
                          Amount ({baseAsset})
                        </span>
                        <div className="text-xs font-bold text-zinc-200 font-sans mt-0.5 leading-tight">
                          {ord.amount}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'copy' && (
          <div className="py-8 text-center text-zinc-400 text-xs">
            No active copy trading positions
          </div>
        )}
      </div>
    </div>
  );
};

interface BottomPanelsProps {
  positions: Position[];
  orders: Order[];
  orderHistory: Order[];
  portfolio: Portfolio;
  pairs: TradingPair[];
  onClosePosition: (positionId: string) => void;
  onCancelOrder: (orderId: string) => void;
  activeNavDock?: 'home' | 'markets' | 'futures' | 'trade' | 'assets';
  onSelectNavDock?: (dock: 'home' | 'markets' | 'futures' | 'trade' | 'assets') => void;
}

export const BottomPanels: React.FC<BottomPanelsProps> = ({
  activeNavDock = 'futures',
  onSelectNavDock,
}) => {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-50 w-full bg-[#181a20] border-t border-[#2b313a]/80 select-none">
      <div className="max-w-md mx-auto h-14 px-1 flex items-center justify-around text-[10px] font-sans">
        {/* 1. Home */}
        <button
          onClick={() => {
            soundFx.playClick();
            if (onSelectNavDock) onSelectNavDock('home');
          }}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors relative ${
            activeNavDock === 'home'
              ? 'text-[#00c076] font-bold'
              : 'text-[#848e9c] hover:text-white font-medium'
          }`}
        >
          {activeNavDock === 'home' && (
            <motion.span
              layoutId="activeDockIndicator"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] bg-[#00c076] rounded-b-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <Home className="w-5 h-5 text-current stroke-[1.8]" />
          <span className="text-[10px] tracking-tight leading-none">Home</span>
        </button>

        {/* 2. Markets */}
        <button
          onClick={() => {
            soundFx.playClick();
            if (onSelectNavDock) onSelectNavDock('markets');
          }}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors relative ${
            activeNavDock === 'markets'
              ? 'text-[#00c076] font-bold'
              : 'text-[#848e9c] hover:text-white font-medium'
          }`}
        >
          {activeNavDock === 'markets' && (
            <motion.span
              layoutId="activeDockIndicator"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] bg-[#00c076] rounded-b-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <BarChart2 className="w-5 h-5 text-current stroke-[1.8]" />
          <span className="text-[10px] tracking-tight leading-none">Markets</span>
        </button>

        {/* 3. Trade (Center Button matching Binance mobile dock) */}
        <button
          onClick={() => {
            soundFx.playClick();
            if (onSelectNavDock) onSelectNavDock('trade');
          }}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors relative ${
            activeNavDock === 'trade'
              ? 'text-[#00c076] font-bold'
              : 'text-[#848e9c] hover:text-white font-medium'
          }`}
        >
          {activeNavDock === 'trade' && (
            <motion.span
              layoutId="activeDockIndicator"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] bg-[#00c076] rounded-b-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <div className={`w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
            activeNavDock === 'trade'
              ? 'bg-[#00c076] text-white'
              : 'bg-[#2b313a]/80 text-[#848e9c] hover:bg-[#363d4a] hover:text-white'
          }`}>
            <ArrowLeftRight className="w-4 h-4 font-bold stroke-[2.2]" />
          </div>
          <span className="text-[10px] tracking-tight leading-none">Spot</span>
        </button>

        {/* 4. Futures */}
        <button
          onClick={() => {
            soundFx.playClick();
            if (onSelectNavDock) onSelectNavDock('futures');
          }}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors relative ${
            activeNavDock === 'futures'
              ? 'text-[#00c076] font-bold'
              : 'text-[#848e9c] hover:text-white font-medium'
          }`}
        >
          {activeNavDock === 'futures' && (
            <motion.span
              layoutId="activeDockIndicator"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] bg-[#00c076] rounded-b-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <Layers className="w-5 h-5 text-current stroke-[1.8]" />
          <span className="text-[10px] tracking-tight leading-none">Futures</span>
        </button>

        {/* 5. Wallets / Assets */}
        <button
          onClick={() => {
            soundFx.playClick();
            if (onSelectNavDock) onSelectNavDock('assets');
          }}
          className={`flex-1 h-full flex flex-col items-center justify-center gap-1 cursor-pointer transition-colors relative ${
            activeNavDock === 'assets'
              ? 'text-[#00c076] font-bold'
              : 'text-[#848e9c] hover:text-white font-medium'
          }`}
        >
          {activeNavDock === 'assets' && (
            <motion.span
              layoutId="activeDockIndicator"
              className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2.5px] bg-[#00c076] rounded-b-full"
              transition={{ type: 'spring', stiffness: 400, damping: 30 }}
            />
          )}
          <Wallet className="w-5 h-5 text-current stroke-[1.8]" />
          <span className="text-[10px] tracking-tight leading-none">Wallets</span>
        </button>
      </div>
    </div>
  );
};
