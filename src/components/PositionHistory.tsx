import React, { useMemo, useState } from 'react';
import { Position, Order } from '../types';
import { soundFx } from '../utils/audio';
import { PositionCard } from './PositionCard';
import { Layers, History, CheckCircle2, Clock, X } from 'lucide-react';

interface PositionHistoryProps {
  positions: Position[];
  orders: Order[];
  orderHistory: Order[];
  activeSymbol?: string;
  onClosePosition: (id: string) => void;
  onReversePosition?: (pos: Position) => void;
  onCancelOrder: (id: string) => void;
}

export const PositionHistory: React.FC<PositionHistoryProps> = ({
  positions,
  orders,
  orderHistory,
  activeSymbol,
  onClosePosition,
  onReversePosition,
  onCancelOrder,
}) => {
  const [activeTab, setActiveTab] = useState<'positions' | 'orders' | 'history'>('positions');
  const [currentPairOnly, setCurrentPairOnly] = useState(false);

  const futuresPositions = useMemo(
    () =>
      currentPairOnly && activeSymbol
        ? positions.filter((p) => p.symbol === activeSymbol)
        : positions,
    [positions, currentPairOnly, activeSymbol]
  );

  const futuresOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.mode !== 'spot' && (!currentPairOnly || !activeSymbol || o.symbol === activeSymbol)
      ),
    [orders, currentPairOnly, activeSymbol]
  );

  const futuresHistory = useMemo(
    () =>
      orderHistory.filter(
        (h) => h.mode !== 'spot' && (!currentPairOnly || !activeSymbol || h.symbol === activeSymbol)
      ),
    [orderHistory, currentPairOnly, activeSymbol]
  );

  const openOrdersCount = futuresOrders.filter((o) => o.status === 'open').length;

  return (
    <div className="w-full h-full bg-[#0d1117] flex flex-col text-xs font-sans select-none min-h-0">
      {/* Futures Workspace Tabs Bar */}
      <div className="h-9 px-3 bg-[#181a20] border-b border-white/10 flex items-center justify-between text-zinc-100 font-bold shrink-0 gap-2">
        <div className="flex items-center gap-1.5 font-medium text-[11px] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setActiveTab('positions');
            }}
            className={`py-1 px-3 rounded-lg cursor-pointer transition-all whitespace-nowrap ${
              activeTab === 'positions'
                ? 'bg-[#0d1117] text-white border border-white/10 font-bold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Positions ({futuresPositions.length})
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setActiveTab('orders');
            }}
            className={`py-1 px-3 rounded-lg cursor-pointer transition-all whitespace-nowrap ${
              activeTab === 'orders'
                ? 'bg-[#0d1117] text-white border border-white/10 font-bold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Open Orders ({openOrdersCount})
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setActiveTab('history');
            }}
            className={`py-1 px-3 rounded-lg cursor-pointer transition-all whitespace-nowrap ${
              activeTab === 'history'
                ? 'bg-[#0d1117] text-white border border-white/10 font-bold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Futures History ({futuresHistory.length})
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeSymbol && (
            <label className="hidden sm:flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={currentPairOnly}
                onChange={(e) => setCurrentPairOnly(e.target.checked)}
                className="w-3 h-3 accent-[#00c076] rounded cursor-pointer"
              />
              <span>{activeSymbol} only</span>
            </label>
          )}

          {activeTab === 'positions' && futuresPositions.length > 0 && (
            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                futuresPositions.forEach((p) => onClosePosition(p.id));
              }}
              className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-[#f6465d]/20 hover:text-[#f6465d] border border-white/10 text-[10px] font-semibold text-zinc-200 cursor-pointer transition-colors whitespace-nowrap"
            >
              Close All
            </button>
          )}
        </div>
      </div>

      {/* Tab Content List */}
      <div className="flex-1 overflow-y-auto p-3 min-h-0">
        {/* Perpetual Positions Tab */}
        {activeTab === 'positions' && (
          futuresPositions.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-zinc-500 gap-2 h-full">
              <Layers className="w-8 h-8 text-zinc-600 stroke-[1.5]" />
              <span className="text-xs font-semibold text-zinc-400">No open Futures positions</span>
              <span className="text-[10px] text-zinc-600">
                Open a Long or Short perpetual contract to track live PnL & liquidation distance
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
              {futuresPositions.map((pos, idx) => (
                <PositionCard
                  key={`${pos.id}-${idx}`}
                  pos={pos}
                  onClosePosition={onClosePosition}
                  onReversePosition={onReversePosition}
                />
              ))}
            </div>
          )
        )}

        {/* Open Futures Orders Tab */}
        {activeTab === 'orders' && (
          futuresOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-zinc-500 gap-2 h-full">
              <Clock className="w-8 h-8 text-zinc-600 stroke-[1.5]" />
              <span className="text-xs font-semibold text-zinc-400">No active Futures limit orders</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {futuresOrders.map((ord, idx) => {
                const isLong = ord.side === 'buy';
                const baseAsset = ord.symbol.split('/')[0].replace(/USDT$/i, '');
                const lev = ord.leverage || 10;
                const estMargin = (ord.price * ord.amount) / lev;
                return (
                  <div
                    key={`${ord.id}-${idx}`}
                    className="p-2.5 sm:p-3 rounded-lg bg-[#181a20] border border-white/10 space-y-2 transition-colors text-sans select-none hover:border-white/15 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase leading-none ${
                            isLong ? 'bg-[#00c076] text-black' : 'bg-[#f6465d] text-white'
                          }`}
                        >
                          {isLong ? 'LONG' : 'SHORT'}
                        </span>
                        <span className="font-bold text-white text-xs tracking-tight leading-none">
                          {ord.symbol}
                        </span>
                        <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none capitalize">
                          {ord.type.replace('_', ' ')}
                        </span>
                        <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-300 text-[9px] font-medium leading-none uppercase">
                          {ord.marginMode || 'cross'} {lev}X
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundFx.playClick();
                          onCancelOrder(ord.id);
                        }}
                        className="text-zinc-400 hover:text-[#f6465d] cursor-pointer p-1 rounded-md hover:bg-white/5 transition-all"
                        title="Cancel Futures Order"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Trigger Price</span>
                        <div className="text-xs font-bold text-white font-mono mt-0.5 tabular-nums">
                          ${ord.price.toFixed(2)}
                        </div>
                      </div>

                      <div>
                        <span className="text-[10px] text-zinc-400 block">Size</span>
                        <div className="text-xs font-bold text-zinc-200 font-mono mt-0.5 tabular-nums">
                          {ord.amount} {baseAsset}
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 block">Margin</span>
                        <div className="text-xs font-bold text-zinc-200 font-mono mt-0.5 tabular-nums">
                          ${estMargin.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    {(ord.takeProfit || ord.stopLoss) && (
                      <div className="flex items-center gap-3 text-[10px] font-mono text-zinc-400">
                        {ord.takeProfit && (
                          <span className="text-[#00c076]">TP ${ord.takeProfit.toFixed(2)}</span>
                        )}
                        {ord.stopLoss && (
                          <span className="text-[#f6465d]">SL ${ord.stopLoss.toFixed(2)}</span>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-0.5 border-t border-white/5">
                      <span>{ord.createdAt || 'Just now'}</span>
                      <span className="text-[#00c076] font-semibold uppercase">{ord.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {/* Futures History Tab */}
        {activeTab === 'history' && (
          futuresHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-zinc-500 gap-2 h-full">
              <History className="w-8 h-8 text-zinc-600 stroke-[1.5]" />
              <span className="text-xs font-semibold text-zinc-400">
                No Futures order or position history
              </span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {futuresHistory.map((item: any, idx: number) => {
                const isLong = item.positionSide === 'long' || item.side === 'buy';
                const hasPnl = typeof item.pnl === 'number' && (item.status === 'closed' || item.pnl !== 0);
                const isPnlPos = (item.pnl || 0) >= 0;
                const baseAsset = item.symbol ? item.symbol.split('/')[0].replace(/USDT$/i, '') : '';

                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className="p-2.5 sm:p-3 rounded-lg bg-[#181a20] border border-white/10 space-y-2 transition-colors text-sans select-none hover:border-white/15"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase leading-none ${
                            isLong ? 'bg-[#00c076] text-black' : 'bg-[#f6465d] text-white'
                          }`}
                        >
                          {isLong ? 'LONG' : 'SHORT'}
                        </span>
                        <span className="font-bold text-white text-xs tracking-tight leading-none">
                          {item.symbol}
                        </span>
                        {item.leverage && (
                          <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none">
                            {item.leverage}X
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 text-[9px] text-[#00c076] font-bold bg-[#00c076]/10 px-1.5 py-0.5 rounded border border-[#00c076]/20">
                        <CheckCircle2 className="w-3 h-3 text-[#00c076]" />
                        <span className="uppercase">{item.status || 'closed'}</span>
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2 pt-0.5">
                      <div className="flex flex-col">
                        <span className="text-[10px] text-zinc-400 font-normal">Contract Size</span>
                        <div className="text-xs font-bold text-white font-mono mt-0.5 leading-tight tabular-nums">
                          {item.amount} {baseAsset}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-mono mt-0.5 tabular-nums">
                          @ ${item.price ? item.price.toFixed(2) : '0.00'}
                        </div>
                      </div>

                      {hasPnl && (
                        <div className="flex flex-col items-end text-right">
                          <span className="text-[10px] text-zinc-400 font-normal">Realized PNL</span>
                          <div
                            className={`text-xs font-bold font-mono mt-0.5 leading-tight tabular-nums ${
                              isPnlPos ? 'text-[#00c076]' : 'text-[#f6465d]'
                            }`}
                          >
                            {item.pnl >= 0 ? '+' : ''}${item.pnl.toFixed(2)}
                          </div>
                          {typeof item.pnlPercentage === 'number' && (
                            <div
                              className={`text-[10px] font-semibold font-mono mt-0.5 tabular-nums ${
                                isPnlPos ? 'text-[#00c076]' : 'text-[#f6465d]'
                              }`}
                            >
                              {item.pnlPercentage >= 0 ? '+' : ''}
                              {item.pnlPercentage.toFixed(2)}%
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-0.5 border-t border-white/5">
                      <span>{item.createdAt || 'Recent'}</span>
                      <span className="text-zinc-400">Perpetual Futures</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </div>
    </div>
  );
};
