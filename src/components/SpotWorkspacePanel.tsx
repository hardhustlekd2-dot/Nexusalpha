import React, { useMemo, useState } from 'react';
import { Order, Portfolio, TradingPair } from '../types';
import { soundFx } from '../utils/audio';
import { CoinIcon } from './CoinIcon';
import { Coins, Clock, History, X, CheckCircle2, ArrowRightLeft } from 'lucide-react';

interface SpotWorkspacePanelProps {
  portfolio: Portfolio;
  pairs: TradingPair[];
  activePair: TradingPair;
  orders: Order[];
  orderHistory: Order[];
  onCancelOrder: (id: string) => void;
  onSelectPair?: (pair: TradingPair) => void;
  onOpenTransfer?: () => void;
}

export const SpotWorkspacePanel: React.FC<SpotWorkspacePanelProps> = ({
  portfolio,
  pairs,
  activePair,
  orders,
  orderHistory,
  onCancelOrder,
  onSelectPair,
  onOpenTransfer,
}) => {
  const [activeTab, setActiveTab] = useState<'assets' | 'orders' | 'history'>('assets');
  const [currentPairOnly, setCurrentPairOnly] = useState(false);

  const spotOrders = useMemo(
    () =>
      orders.filter(
        (o) => o.mode === 'spot' && (!currentPairOnly || o.symbol === activePair.symbol)
      ),
    [orders, currentPairOnly, activePair.symbol]
  );

  const spotHistory = useMemo(
    () =>
      orderHistory.filter(
        (h) => h.mode === 'spot' && (!currentPairOnly || h.symbol === activePair.symbol)
      ),
    [orderHistory, currentPairOnly, activePair.symbol]
  );

  const openSpotOrdersCount = spotOrders.filter((o) => o.status === 'open').length;

  const spotHoldings = useMemo(() => {
    const rawEntries = Object.entries(portfolio.spotBalances || {});
    const enriched = rawEntries
      .map(([asset, rawAmt]) => {
        const amount = Number(rawAmt) || 0;
        const matchedPair =
          asset === 'USDT'
            ? null
            : pairs.find((p) => p.baseAsset === asset && p.quoteAsset === 'USDT') || null;
        const unitPrice = asset === 'USDT' ? 1 : matchedPair?.price || 0;
        const usdValue = amount * unitPrice;
        const change24h = asset === 'USDT' ? 0 : matchedPair?.change24h || 0;
        const isCurrentAsset = asset === activePair.baseAsset || asset === 'USDT';
        return {
          asset,
          amount,
          unitPrice,
          usdValue,
          change24h,
          matchedPair,
          isCurrentAsset,
        };
      })
      .filter((item) => item.amount > 0.0000001 || item.isCurrentAsset)
      .sort((a, b) => {
        if (a.isCurrentAsset && !b.isCurrentAsset) return -1;
        if (!a.isCurrentAsset && b.isCurrentAsset) return 1;
        return b.usdValue - a.usdValue;
      });

    return enriched;
  }, [portfolio.spotBalances, pairs, activePair.baseAsset]);

  const totalSpotUsd = useMemo(
    () => spotHoldings.reduce((sum, h) => sum + h.usdValue, 0),
    [spotHoldings]
  );

  return (
    <div className="w-full h-full bg-[#0d1117] flex flex-col text-xs font-sans select-none min-h-0">
      {/* Header Tabs Bar */}
      <div className="h-9 px-3 bg-[#181a20] border-b border-white/10 flex items-center justify-between text-zinc-100 font-bold shrink-0 gap-2">
        <div className="flex items-center gap-1.5 font-medium text-[11px] overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setActiveTab('assets');
            }}
            className={`py-1 px-3 rounded-lg cursor-pointer transition-all whitespace-nowrap ${
              activeTab === 'assets'
                ? 'bg-[#0d1117] text-white border border-white/10 font-bold'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            Spot Assets ({spotHoldings.filter((h) => h.amount > 0).length})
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
            Open Orders ({openSpotOrdersCount})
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
            Trade History ({spotHistory.length})
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeTab !== 'assets' && (
            <label className="hidden sm:flex items-center gap-1.5 text-[10px] text-zinc-400 cursor-pointer font-medium">
              <input
                type="checkbox"
                checked={currentPairOnly}
                onChange={(e) => setCurrentPairOnly(e.target.checked)}
                className="w-3 h-3 accent-[#00c076] rounded cursor-pointer"
              />
              <span>{activePair.symbol} only</span>
            </label>
          )}
          {onOpenTransfer && (
            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                onOpenTransfer();
              }}
              className="flex items-center gap-1 px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-semibold text-zinc-200 cursor-pointer transition-colors"
            >
              <ArrowRightLeft className="w-3 h-3 text-[#00c076]" />
              <span className="hidden sm:inline">Transfer</span>
            </button>
          )}
        </div>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3 min-h-0">
        {activeTab === 'assets' && (
          spotHoldings.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-zinc-500 gap-2 h-full">
              <Coins className="w-8 h-8 text-zinc-600 stroke-[1.5]" />
              <span className="text-xs font-semibold text-zinc-400">No Spot balances yet</span>
              <span className="text-[10px] text-zinc-600">
                Transfer USDT or deposit funds to start buying spot assets
              </span>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] text-zinc-400 px-1">
                <span>Spot Wallet Equity</span>
                <span className="font-mono font-bold text-white tabular-nums">
                  ${totalSpotUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USDT
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {spotHoldings.map((item) => {
                  const sharePct = totalSpotUsd > 0 ? (item.usdValue / totalSpotUsd) * 100 : 0;
                  const isPosChg = item.change24h >= 0;
                  return (
                    <div
                      key={item.asset}
                      onClick={() => {
                        if (item.matchedPair && onSelectPair) {
                          soundFx.playClick();
                          onSelectPair(item.matchedPair);
                        }
                      }}
                      className={`p-2.5 sm:p-3 rounded-lg bg-[#181a20] border space-y-2 transition-colors select-none ${
                        item.isCurrentAsset
                          ? 'border-[#00c076]/35'
                          : 'border-white/10 hover:border-white/20'
                      } ${item.matchedPair && onSelectPair ? 'cursor-pointer' : ''}`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 min-w-0">
                          <CoinIcon symbol={item.asset} size={22} />
                          <div className="min-w-0">
                            <div className="font-bold text-white text-xs leading-none">
                              {item.asset}
                            </div>
                            <div className="text-[10px] text-zinc-400 mt-0.5 tabular-nums">
                              {sharePct.toFixed(1)}% of Spot
                            </div>
                          </div>
                        </div>

                        {item.asset !== 'USDT' && (
                          <span
                            className={`text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded ${
                              isPosChg
                                ? 'bg-[#00c076]/15 text-[#00c076]'
                                : 'bg-[#f6465d]/15 text-[#f6465d]'
                            }`}
                          >
                            {isPosChg ? '+' : ''}
                            {item.change24h.toFixed(2)}%
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-0.5 border-t border-white/5">
                        <div>
                          <div className="text-[10px] text-zinc-400">Available</div>
                          <div className="text-xs font-bold text-white font-mono tabular-nums mt-0.5">
                            {item.asset === 'USDT'
                              ? item.amount.toFixed(2)
                              : item.amount.toFixed(4)}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[10px] text-zinc-400">Est. Value</div>
                          <div className="text-xs font-bold text-zinc-200 font-mono tabular-nums mt-0.5">
                            ${item.usdValue.toFixed(2)}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )
        )}

        {activeTab === 'orders' && (
          spotOrders.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-zinc-500 gap-2 h-full">
              <Clock className="w-8 h-8 text-zinc-600 stroke-[1.5]" />
              <span className="text-xs font-semibold text-zinc-400">No open Spot limit orders</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {spotOrders.map((ord, idx) => {
                const isBuy = ord.side === 'buy';
                const baseAsset = ord.symbol.split('/')[0].replace(/USDT$/i, '');
                const orderNotional = ord.price * ord.amount;
                return (
                  <div
                    key={`${ord.id}-${idx}`}
                    className="p-2.5 sm:p-3 rounded-lg bg-[#181a20] border border-white/10 space-y-2 transition-colors select-none hover:border-white/15 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase leading-none ${
                            isBuy ? 'bg-[#00c076] text-black' : 'bg-[#f6465d] text-white'
                          }`}
                        >
                          {isBuy ? 'BUY' : 'SELL'}
                        </span>
                        <span className="font-bold text-white text-xs tracking-tight leading-none">
                          {ord.symbol}
                        </span>
                        <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none capitalize">
                          {ord.type.replace('_', ' ')}
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          soundFx.playClick();
                          onCancelOrder(ord.id);
                        }}
                        className="text-zinc-400 hover:text-[#f6465d] cursor-pointer p-1 rounded-md hover:bg-white/5 transition-all"
                        title="Cancel Spot Order"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Limit Price</span>
                        <div className="text-xs font-bold text-white font-mono mt-0.5 tabular-nums">
                          ${ord.price.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Amount</span>
                        <div className="text-xs font-bold text-zinc-200 font-mono mt-0.5 tabular-nums">
                          {ord.amount} {baseAsset}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 block">Total</span>
                        <div className="text-xs font-bold text-zinc-200 font-mono mt-0.5 tabular-nums">
                          ${orderNotional.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1 border-t border-white/5">
                      <span>{ord.createdAt || 'Just now'}</span>
                      <span className="text-[#00c076] font-semibold uppercase">{ord.status}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}

        {activeTab === 'history' && (
          spotHistory.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center text-zinc-500 gap-2 h-full">
              <History className="w-8 h-8 text-zinc-600 stroke-[1.5]" />
              <span className="text-xs font-semibold text-zinc-400">No Spot trade history yet</span>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5">
              {spotHistory.map((item, idx) => {
                const isBuy = item.side === 'buy';
                const baseAsset = item.symbol ? item.symbol.split('/')[0].replace(/USDT$/i, '') : '';
                const totalUsd = (item.price || 0) * (item.amount || 0);
                const isCancelled = item.status === 'cancelled';

                return (
                  <div
                    key={`${item.id}-${idx}`}
                    className="p-2.5 sm:p-3 rounded-lg bg-[#181a20] border border-white/10 space-y-2 transition-colors select-none hover:border-white/15"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase leading-none ${
                            isBuy ? 'bg-[#00c076] text-black' : 'bg-[#f6465d] text-white'
                          }`}
                        >
                          {isBuy ? 'BOUGHT' : 'SOLD'}
                        </span>
                        <span className="font-bold text-white text-xs tracking-tight leading-none">
                          {item.symbol}
                        </span>
                        <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none capitalize">
                          {item.type.replace('_', ' ')}
                        </span>
                      </div>

                      <div
                        className={`flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.5 rounded border ${
                          isCancelled
                            ? 'text-zinc-400 bg-white/5 border-white/10'
                            : 'text-[#00c076] bg-[#00c076]/10 border-[#00c076]/20'
                        }`}
                      >
                        {!isCancelled && <CheckCircle2 className="w-3 h-3 text-[#00c076]" />}
                        <span className="uppercase">{item.status || 'filled'}</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 pt-0.5">
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Exec Price</span>
                        <div className="text-xs font-bold text-white font-mono mt-0.5 tabular-nums">
                          ${item.price ? item.price.toFixed(2) : '0.00'}
                        </div>
                      </div>
                      <div>
                        <span className="text-[10px] text-zinc-400 block">Quantity</span>
                        <div className="text-xs font-bold text-zinc-200 font-mono mt-0.5 tabular-nums">
                          {item.amount} {baseAsset}
                        </div>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] text-zinc-400 block">Total USDT</span>
                        <div className="text-xs font-bold text-white font-mono mt-0.5 tabular-nums">
                          ${totalUsd.toFixed(2)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[10px] text-zinc-400 pt-1 border-t border-white/5">
                      <span>{item.createdAt || 'Recent'}</span>
                      <span className="text-zinc-400">Spot Settlement</span>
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
