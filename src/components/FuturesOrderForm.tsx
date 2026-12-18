import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  TradingPair,
  Portfolio,
  OrderSide,
  OrderType,
  MarginMode,
  TradingMode,
} from '../types';
import { soundFx } from '../utils/audio';
import { ChevronDown, Plus, Minus, Zap, Shield, ArrowRightLeft } from 'lucide-react';

interface FuturesOrderFormProps {
  activePair: TradingPair;
  portfolio: Portfolio;
  selectedPrice: number | null;
  defaultSide?: OrderSide;
  hideHeader?: boolean;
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

export const FuturesOrderForm: React.FC<FuturesOrderFormProps> = ({
  activePair,
  portfolio,
  selectedPrice,
  defaultSide,
  hideHeader = false,
  onOpenTransfer,
  onSubmitOrder,
}) => {
  const [marginMode, setMarginMode] = useState<MarginMode>('cross');
  const [leverage, setLeverage] = useState<number>(10);
  const [orderType, setOrderType] = useState<OrderType>('limit');
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const [priceInput, setPriceInput] = useState<string>(
    activePair.price.toFixed(activePair.precision)
  );
  const [totalUSDTInput, setTotalUSDTInput] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [sliderPct, setSliderPct] = useState<number>(0);
  const [takeProfit, setTakeProfit] = useState<string>('');
  const [stopLoss, setStopLoss] = useState<string>('');
  const [showTPSL, setShowTPSL] = useState<boolean>(false);

  const prevSymbolRef = useRef<string>(activePair.symbol);
  const prevSelectedPriceRef = useRef<number | null>(selectedPrice);

  useEffect(() => {
    const symbolChanged = prevSymbolRef.current !== activePair.symbol;
    const selectedChanged =
      selectedPrice !== null && selectedPrice !== prevSelectedPriceRef.current;

    if (symbolChanged) {
      prevSymbolRef.current = activePair.symbol;
      const targetPrice = selectedPrice !== null ? selectedPrice : activePair.price;
      setPriceInput(targetPrice.toFixed(activePair.precision));
    } else if (selectedChanged) {
      setPriceInput(selectedPrice.toFixed(activePair.precision));
    }

    prevSelectedPriceRef.current = selectedPrice;
  }, [selectedPrice, activePair.symbol, activePair.price, activePair.precision]);

  const priceTick = Math.pow(10, -(activePair.precision || 2));
  const amountPrecision = activePair.amountPrecision || 4;

  const availableFuturesUSDT = Math.max(0, portfolio.usdtBalance || 0);
  const priceNum =
    orderType === 'market'
      ? activePair.price
      : parseFloat(priceInput) || activePair.price;

  const maxFuturesTotalUSDT = useMemo(() => {
    return availableFuturesUSDT * leverage;
  }, [availableFuturesUSDT, leverage]);

  const totalUSDTNum = parseFloat(totalUSDTInput) || 0;
  const amountNum = parseFloat(amountInput) || 0;
  const marginCost = leverage > 0 ? totalUSDTNum / leverage : 0;
  const isInsufficient = marginCost > availableFuturesUSDT && availableFuturesUSDT > 0;

  const handleSlider = (pct: number) => {
    setSliderPct(pct);
    soundFx.playClick();
    if (maxFuturesTotalUSDT <= 0 || priceNum <= 0) {
      setTotalUSDTInput('');
      setAmountInput('');
      return;
    }

    const calculatedTotalUSDT = (maxFuturesTotalUSDT * pct) / 100;
    const calculatedAmount = calculatedTotalUSDT / priceNum;

    setTotalUSDTInput(calculatedTotalUSDT > 0 ? calculatedTotalUSDT.toFixed(2) : '');
    setAmountInput(calculatedAmount > 0 ? calculatedAmount.toFixed(amountPrecision) : '');
  };

  const handleTotalChange = (valStr: string) => {
    setTotalUSDTInput(valStr);
    const val = parseFloat(valStr) || 0;
    if (val <= 0 || priceNum <= 0) {
      setAmountInput('');
      setSliderPct(0);
      return;
    }

    const calculatedAmount = val / priceNum;
    setAmountInput(calculatedAmount.toFixed(amountPrecision));
    if (maxFuturesTotalUSDT > 0) {
      setSliderPct(Math.min(100, Math.max(0, Math.round((val / maxFuturesTotalUSDT) * 100))));
    }
  };

  const handleAmountChange = (amtStr: string) => {
    setAmountInput(amtStr);
    const amt = parseFloat(amtStr) || 0;
    if (amt <= 0 || priceNum <= 0) {
      setTotalUSDTInput('');
      setSliderPct(0);
      return;
    }

    const calculatedTotal = amt * priceNum;
    setTotalUSDTInput(calculatedTotal.toFixed(2));
    if (maxFuturesTotalUSDT > 0) {
      setSliderPct(
        Math.min(100, Math.max(0, Math.round((calculatedTotal / maxFuturesTotalUSDT) * 100)))
      );
    }
  };

  const handleLeverageChange = (newLev: number) => {
    const clampedLev = Math.max(1, Math.min(200, newLev));
    setLeverage(clampedLev);
    soundFx.playClick();
    if (sliderPct > 0 && availableFuturesUSDT > 0) {
      const calculatedMargin = (availableFuturesUSDT * sliderPct) / 100;
      const calculatedTotalUSDT = calculatedMargin * clampedLev;
      const calculatedAmount = priceNum > 0 ? calculatedTotalUSDT / priceNum : 0;
      setTotalUSDTInput(calculatedTotalUSDT > 0 ? calculatedTotalUSDT.toFixed(2) : '');
      setAmountInput(calculatedAmount > 0 ? calculatedAmount.toFixed(amountPrecision) : '');
    } else if (totalUSDTNum > 0) {
      const newMax = availableFuturesUSDT * clampedLev;
      setSliderPct(newMax > 0 ? Math.min(100, Math.round((totalUSDTNum / newMax) * 100)) : 0);
    }
  };

  const estLongLiq =
    priceNum > 0 && leverage > 1
      ? priceNum * (1 - 1 / leverage + 0.005)
      : 0;
  const estShortLiq =
    priceNum > 0 && leverage > 1
      ? priceNum * (1 + 1 / leverage - 0.005)
      : 0;

  const handleOrderSubmit = (side: OrderSide) => {
    if (amountNum <= 0) return;

    soundFx.playOrderPlaced();

    const tpVal = parseFloat(takeProfit);
    const slVal = parseFloat(stopLoss);

    onSubmitOrder({
      mode: 'futures',
      side,
      type: orderType,
      price: orderType === 'market' ? activePair.price : priceNum,
      amount: amountNum,
      leverage,
      marginMode,
      takeProfit: !isNaN(tpVal) && tpVal > 0 ? tpVal : undefined,
      stopLoss: !isNaN(slVal) && slVal > 0 ? slVal : undefined,
    });

    setTotalUSDTInput('');
    setAmountInput('');
    setSliderPct(0);
  };

  return (
    <div
      className={`w-full ${
        hideHeader
          ? 'bg-transparent border-0'
          : 'lg:w-72 xl:w-80 bg-[#0d1117] border-t lg:border-t-0 lg:border-l border-white/10'
      } flex flex-col shrink-0 text-xs font-sans select-none overflow-y-auto h-full min-h-0`}
    >
      {/* Perpetual Futures Header */}
      {!hideHeader && (
        <div className="h-9 px-3 bg-[#181a20] border-b border-white/10 flex items-center justify-between text-zinc-100 font-bold shrink-0 text-[11px]">
          <div className="flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-[#00c076]" />
            <span>Futures Order</span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-white/10 text-zinc-300 text-[9px] font-bold uppercase">
              PERP
            </span>
          </div>
          <span className="text-[10px] text-zinc-400 font-mono font-bold">
            {activePair.symbol}
          </span>
        </div>
      )}

      <div className="flex-1 flex flex-col p-2.5 gap-2.5 overflow-y-auto">
        {/* Margin Mode & Leverage Controls */}
        <div className="bg-[#12161f] border border-white/10 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-1 bg-[#181a20] p-0.5 rounded-lg border border-white/10">
              {(['cross', 'isolated'] as MarginMode[]).map((modeOption) => (
                <button
                  key={modeOption}
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    setMarginMode(modeOption);
                  }}
                  className={`px-2 py-0.5 rounded-md font-bold uppercase text-[10px] cursor-pointer transition-colors ${
                    marginMode === modeOption
                      ? 'bg-zinc-700 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {modeOption}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 bg-[#00c076]/15 border border-[#00c076]/30 px-2 py-0.5 rounded-md">
              <span className="text-[#00c076] font-mono font-black text-xs">{leverage}x</span>
              <span className="text-[9px] text-[#00c076]/80 font-bold uppercase">Lev</span>
            </div>
          </div>

          {/* Quick Leverage Buttons */}
          <div className="grid grid-cols-5 gap-1">
            {[10, 25, 50, 100, 200].map((lev) => (
              <button
                key={lev}
                type="button"
                onClick={() => handleLeverageChange(lev)}
                className={`py-1 rounded text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                  leverage === lev
                    ? 'bg-[#00c076] text-black border-[#00c076] font-black'
                    : 'bg-[#181a20] text-zinc-400 hover:text-white border-white/10'
                }`}
              >
                {lev}x
              </button>
            ))}
          </div>

          {/* Continuous Leverage Slider */}
          <input
            type="range"
            min="1"
            max="200"
            value={leverage}
            onChange={(e) => handleLeverageChange(Number(e.target.value))}
            className="w-full accent-[#00c076] cursor-pointer h-1.5 bg-[#181a20] rounded"
          />
        </div>

        {/* Order Type & Price Inputs */}
        <div className="grid grid-cols-2 gap-2 items-center">
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                soundFx.playClick();
                setIsTypeDropdownOpen((v) => !v);
              }}
              className="w-full bg-[#181a20] border border-white/10 hover:border-white/20 rounded-xl py-2 px-2.5 flex items-center justify-between text-zinc-100 font-bold text-xs transition-all cursor-pointer h-10"
            >
              <span className="capitalize truncate">{orderType.replace('_', ' ')}</span>
              <ChevronDown
                className={`w-3.5 h-3.5 text-zinc-400 shrink-0 transition-transform ${
                  isTypeDropdownOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {isTypeDropdownOpen && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-[#181a20] border border-white/15 rounded-xl p-1 z-50 flex flex-col gap-0.5">
                {(['limit', 'market', 'stop_limit'] as OrderType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      setOrderType(type);
                      setIsTypeDropdownOpen(false);
                    }}
                    className={`w-full text-left px-2 py-1.5 rounded-lg text-[11px] font-bold capitalize transition-colors cursor-pointer ${
                      orderType === type
                        ? 'bg-[#00c076]/20 text-[#00c076]'
                        : 'text-zinc-300 hover:bg-white/5'
                    }`}
                  >
                    {type.replace('_', ' ')}
                  </button>
                ))}
              </div>
            )}
          </div>

          {orderType !== 'market' ? (
            <div className="bg-[#181a20] border border-white/10 rounded-xl p-1 flex items-center justify-between gap-1 h-10">
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  const next = Math.max(0, priceNum - priceTick);
                  setPriceInput(next.toFixed(activePair.precision));
                }}
                className="w-6 h-6 rounded-lg bg-[#0d1117] hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
              <div className="flex-1 text-center min-w-0">
                <div className="text-[8px] text-zinc-400 font-mono leading-none">
                  Entry Price (USDT)
                </div>
                <input
                  type="number"
                  step={priceTick}
                  value={priceInput}
                  onChange={(e) => setPriceInput(e.target.value)}
                  className="w-full bg-transparent text-center text-white font-mono font-bold text-xs focus:outline-none leading-tight"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  const next = priceNum + priceTick;
                  setPriceInput(next.toFixed(activePair.precision));
                }}
                className="w-6 h-6 rounded-lg bg-[#0d1117] hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="bg-[#181a20] border border-white/10 rounded-xl px-2 flex flex-col justify-center text-center h-10">
              <div className="text-[8px] text-zinc-400 font-mono">Execution Price</div>
              <div className="text-xs font-bold text-zinc-300 font-mono truncate">
                Market (~${activePair.price.toFixed(activePair.precision)})
              </div>
            </div>
          )}
        </div>

        {/* Contract Amount Input */}
        <div className="bg-[#181a20] border border-white/10 rounded-xl p-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400 font-medium">Size</span>
          <div className="flex items-center gap-1.5 flex-1 justify-end">
            <input
              type="number"
              step="any"
              placeholder="0.00"
              value={amountInput}
              onChange={(e) => handleAmountChange(e.target.value)}
              className="w-32 bg-transparent text-right text-white font-mono font-bold text-xs focus:outline-none"
            />
            <span className="text-zinc-400 font-mono text-[11px] font-bold shrink-0">
              {activePair.baseAsset}
            </span>
          </div>
        </div>

        {/* Leveraged Position Notional & Margin Cost */}
        <div className="bg-[#12161f] border border-white/10 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400 font-medium flex items-center gap-1">
              <span>Notional</span>
              <span className="text-[9px] text-[#00c076] font-mono bg-[#00c076]/10 px-1 rounded">
                {leverage}x
              </span>
            </span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="any"
                placeholder="0.00"
                value={totalUSDTInput}
                onChange={(e) => handleTotalChange(e.target.value)}
                className="w-24 bg-[#181a20] border border-white/10 focus:border-[#00c076] rounded px-1.5 py-0.5 text-right text-white font-mono font-bold text-xs focus:outline-none"
              />
              <span className="text-zinc-400 font-mono text-[10px]">USDT</span>
            </div>
          </div>

          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
              <span>Margin Allocation</span>
              <span className="text-[#00c076] font-bold">{sliderPct}%</span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={sliderPct}
              onChange={(e) => handleSlider(Number(e.target.value))}
              className="w-full accent-[#00c076] cursor-pointer h-1.5 bg-[#181a20] rounded"
            />
            <div className="grid grid-cols-4 gap-1 pt-0.5">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleSlider(pct)}
                  className={`py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                    sliderPct === pct
                      ? 'bg-[#00c076] text-black border-[#00c076] font-black'
                      : 'bg-[#181a20] text-zinc-400 hover:text-white border-white/10'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="pt-2 border-t border-white/5 space-y-1 text-[11px] font-mono">
            <div className="flex items-center justify-between">
              <span className="text-zinc-400">Margin Cost:</span>
              <span className={`font-bold ${isInsufficient ? 'text-[#f6465d]' : 'text-zinc-200'}`}>
                ${marginCost.toFixed(2)} USDT
              </span>
            </div>
            <div className="flex items-center justify-between text-zinc-400">
              <div className="flex items-center gap-1.5">
                <span>Avail Margin:</span>
                {onOpenTransfer && (
                  <button
                    type="button"
                    onClick={() => {
                      soundFx.playClick();
                      onOpenTransfer();
                    }}
                    className="text-[#00c076] hover:text-[#00d684] cursor-pointer"
                    title="Transfer Margin"
                  >
                    <ArrowRightLeft className="w-3 h-3" />
                  </button>
                )}
              </div>
              <span className="text-white font-bold">${availableFuturesUSDT.toFixed(2)} USDT</span>
            </div>
            {maxFuturesTotalUSDT > 0 && (
              <div className="flex items-center justify-between text-[10px] text-zinc-500">
                <span>Max Position:</span>
                <span>${maxFuturesTotalUSDT.toFixed(2)} USDT</span>
              </div>
            )}
          </div>
        </div>

        {/* Take Profit / Stop Loss */}
        <div className="border border-white/10 rounded-xl p-2 bg-[#181a20]">
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setShowTPSL((v) => !v);
            }}
            className="w-full flex items-center justify-between text-[11px] font-bold text-zinc-300 hover:text-white cursor-pointer"
          >
            <span className="flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-amber-400" />
              <span>Take Profit / Stop Loss</span>
            </span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showTPSL ? 'rotate-180' : ''}`}
            />
          </button>

          {showTPSL && (
            <div className="grid grid-cols-2 gap-2 pt-2 mt-2 border-t border-white/5">
              <div>
                <span className="text-[9px] text-[#00c076] font-bold block mb-1">TP Price</span>
                <input
                  type="number"
                  step={priceTick}
                  placeholder="Optional TP"
                  value={takeProfit}
                  onChange={(e) => setTakeProfit(e.target.value)}
                  className="w-full bg-[#0d1117] border border-white/10 focus:border-[#00c076] rounded px-2 py-1 text-white font-mono text-xs focus:outline-none"
                />
              </div>
              <div>
                <span className="text-[9px] text-[#f6465d] font-bold block mb-1">SL Price</span>
                <input
                  type="number"
                  step={priceTick}
                  placeholder="Optional SL"
                  value={stopLoss}
                  onChange={(e) => setStopLoss(e.target.value)}
                  className="w-full bg-[#0d1117] border border-white/10 focus:border-[#f6465d] rounded px-2 py-1 text-white font-mono text-xs focus:outline-none"
                />
              </div>
            </div>
          )}
        </div>

        {/* Estimated Liquidation Reference */}
        {leverage > 1 && priceNum > 0 && (
          <div className="flex items-center justify-between px-1 text-[10px] font-mono text-zinc-500">
            <span>Est. Liq Long: ${estLongLiq.toFixed(activePair.precision)}</span>
            <span>Short: ${estShortLiq.toFixed(activePair.precision)}</span>
          </div>
        )}

        {/* Dual Perpetual Execution Buttons */}
        <div className="grid grid-cols-2 gap-2 mt-auto pt-1">
          <button
            type="button"
            disabled={amountNum <= 0}
            onClick={() => handleOrderSubmit('buy')}
            className={`py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-colors duration-150 cursor-pointer bg-[#00c076] hover:bg-[#00d684] text-black disabled:bg-zinc-800 disabled:text-zinc-600 disabled:cursor-not-allowed flex flex-col items-center justify-center leading-tight ${
              defaultSide === 'buy' ? 'ring-2 ring-[#00c076]' : ''
            }`}
          >
            <span>Open Long</span>
            {marginCost > 0 && (
              <span className="text-[9px] font-mono opacity-80 font-bold">
                Cost: ${marginCost.toFixed(2)}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={amountNum <= 0}
            onClick={() => handleOrderSubmit('sell')}
            className={`py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-colors duration-150 cursor-pointer bg-[#f6465d] hover:bg-[#ff5b73] text-white disabled:bg-zinc-800 disabled:text-zinc-600 disabled:cursor-not-allowed flex flex-col items-center justify-center leading-tight ${
              defaultSide === 'sell' ? 'ring-2 ring-[#f6465d]' : ''
            }`}
          >
            <span>Open Short</span>
            {marginCost > 0 && (
              <span className="text-[9px] font-mono opacity-80 font-bold">
                Cost: ${marginCost.toFixed(2)}
              </span>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
