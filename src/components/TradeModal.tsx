import React from 'react';
import { X, Zap, Coins } from 'lucide-react';
import { TradingPair, Portfolio, TradingMode, OrderSide, OrderType, MarginMode } from '../types';
import { SpotOrderForm } from './SpotOrderForm';
import { FuturesOrderForm } from './FuturesOrderForm';
import { soundFx } from '../utils/audio';

interface TradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  activePair: TradingPair;
  portfolio: Portfolio;
  selectedPrice: number | null;
  defaultSide?: OrderSide;
  defaultMode?: TradingMode;
  onOpenTransfer?: () => void;
  onSubmitOrder: (order: {
    mode: TradingMode;
    side: OrderSide;
    type: OrderType;
    price: number;
    amount: number;
    leverage: number;
    marginMode: MarginMode;
    takeProfit?: number;
    stopLoss?: number;
  }) => void;
}

export const TradeModal: React.FC<TradeModalProps> = ({
  isOpen,
  onClose,
  activePair,
  portfolio,
  selectedPrice,
  defaultSide,
  defaultMode = 'futures',
  onOpenTransfer,
  onSubmitOrder,
}) => {
  if (!isOpen) return null;

  const isSpot = defaultMode === 'spot';

  return (
    <div
      className="fixed inset-0 z-[100000] bg-black/80 backdrop-blur-md flex items-center justify-center p-2 sm:p-4 overflow-hidden select-none font-sans animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-[#141822] border border-white/10 rounded-2xl p-3.5 sm:p-4 w-full max-w-md relative text-zinc-200 flex flex-col max-h-[92vh] overflow-hidden backdrop-blur-md"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mode-Specific Modal Header */}
        <div className="flex items-center justify-between pb-2 border-b border-white/10 shrink-0 mb-2">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <div className="w-5 h-5 rounded-md bg-[#00c076]/20 border border-[#00c076]/40 flex items-center justify-center">
              {isSpot ? (
                <Coins className="w-3 h-3 text-[#00c076]" />
              ) : (
                <Zap className="w-3 h-3 text-[#00c076]" />
              )}
            </div>
            <span className="font-extrabold text-sm tracking-tight">
              {isSpot ? 'Spot Order' : 'Futures Order'}
            </span>
            <span className="font-mono text-xs px-2 py-0.5 rounded bg-white/5 border border-white/10 text-zinc-300">
              {activePair.symbol}
            </span>
            <span
              className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase ${
                isSpot
                  ? 'bg-[#00c076]/15 text-[#00c076]'
                  : 'bg-zinc-800 border border-white/10 text-zinc-300'
              }`}
            >
              {isSpot ? 'SPOT' : 'PERP'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              onClose();
            }}
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Dedicated Mode-Specific Order Entry */}
        <div className="flex-1 overflow-y-auto min-h-0 no-scrollbar">
          {isSpot ? (
            <SpotOrderForm
              activePair={activePair}
              portfolio={portfolio}
              selectedPrice={selectedPrice}
              defaultSide={defaultSide}
              hideHeader={true}
              onOpenTransfer={onOpenTransfer}
              onSubmitOrder={(ord) => {
                onSubmitOrder(ord);
                onClose();
              }}
            />
          ) : (
            <FuturesOrderForm
              activePair={activePair}
              portfolio={portfolio}
              selectedPrice={selectedPrice}
              defaultSide={defaultSide}
              hideHeader={true}
              onOpenTransfer={onOpenTransfer}
              onSubmitOrder={(ord) => {
                onSubmitOrder(ord);
                onClose();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
};
