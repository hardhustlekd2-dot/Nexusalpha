import React, { useState, useEffect, useRef } from 'react';
import {
  TradingPair,
  Portfolio,
  OrderSide,
  OrderType,
  MarginMode,
  TradingMode,
} from '../types';
import { soundFx } from '../utils/audio';
import { ChevronDown, Plus, Minus, ArrowRightLeft, Coins } from 'lucide-react';

interface SpotOrderFormProps {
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
  }) => void;
}

export const SpotOrderForm: React.FC<SpotOrderFormProps> = ({
  activePair,
  portfolio,
  selectedPrice,
  defaultSide,
  hideHeader = false,
  onOpenTransfer,
  onSubmitOrder,
}) => {
  const [side, setSide] = useState<'buy' | 'sell'>(defaultSide === 'sell' ? 'sell' : 'buy');
  const [orderType, setOrderType] = useState<OrderType>('limit');
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const [priceInput, setPriceInput] = useState<string>(
    activePair.price.toFixed(activePair.precision)
  );
  const [totalInput, setTotalInput] = useState<string>('');
  const [amountInput, setAmountInput] = useState<string>('');
  const [sliderPct, setSliderPct] = useState<number>(0);

  const prevSymbolRef = useRef<string>(activePair.symbol);
  const prevSelectedPriceRef = useRef<number | null>(selectedPrice);

  useEffect(() => {
    if (defaultSide === 'buy' || defaultSide === 'sell') {
      setSide(defaultSide);
    }
  }, [defaultSide]);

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

  const availableSpotUSDT = Math.max(0, portfolio.spotBalances?.USDT || 0);
  const availableSpotCoin = Math.max(0, portfolio.spotBalances?.[activePair.baseAsset] || 0);
  const effectivePrice =
    orderType === 'market'
      ? activePair.price
      : parseFloat(priceInput) || activePair.price;

  const totalNum = parseFloat(totalInput) || 0;
  const amountNum = parseFloat(amountInput) || 0;

  const handleSlider = (pct: number) => {
    setSliderPct(pct);
    soundFx.playClick();

    if (side === 'buy') {
      if (availableSpotUSDT <= 0 || effectivePrice <= 0) {
        setTotalInput('');
        setAmountInput('');
        return;
      }
      const totalUSDT = (availableSpotUSDT * pct) / 100;
      const coinAmt = totalUSDT / effectivePrice;
      setTotalInput(totalUSDT > 0 ? totalUSDT.toFixed(2) : '');
      setAmountInput(coinAmt > 0 ? coinAmt.toFixed(amountPrecision) : '');
    } else {
      if (availableSpotCoin <= 0 || effectivePrice <= 0) {
        setTotalInput('');
        setAmountInput('');
        return;
      }
      const coinAmt = (availableSpotCoin * pct) / 100;
      const totalUSDT = coinAmt * effectivePrice;
      setAmountInput(coinAmt > 0 ? coinAmt.toFixed(amountPrecision) : '');
      setTotalInput(totalUSDT > 0 ? totalUSDT.toFixed(2) : '');
    }
  };

  const handleTotalChange = (valStr: string) => {
    setTotalInput(valStr);
    const val = parseFloat(valStr) || 0;
    if (val <= 0 || effectivePrice <= 0) {
      setAmountInput('');
      setSliderPct(0);
      return;
    }

    const coinAmt = val / effectivePrice;
    setAmountInput(coinAmt.toFixed(amountPrecision));

    if (side === 'buy') {
      setSliderPct(
        availableSpotUSDT > 0
          ? Math.min(100, Math.max(0, Math.round((val / availableSpotUSDT) * 100)))
          : 0
      );
    } else {
      setSliderPct(
        availableSpotCoin > 0
          ? Math.min(100, Math.max(0, Math.round((coinAmt / availableSpotCoin) * 100)))
          : 0
      );
    }
  };

  const handleAmountChange = (amtStr: string) => {
    setAmountInput(amtStr);
    const amt = parseFloat(amtStr) || 0;
    if (amt <= 0 || effectivePrice <= 0) {
      setTotalInput('');
      setSliderPct(0);
      return;
    }

    const totalVal = amt * effectivePrice;
    setTotalInput(totalVal.toFixed(2));

    if (side === 'buy') {
      setSliderPct(
        availableSpotUSDT > 0
          ? Math.min(100, Math.max(0, Math.round((totalVal / availableSpotUSDT) * 100)))
          : 0
      );
    } else {
      setSliderPct(
        availableSpotCoin > 0
          ? Math.min(100, Math.max(0, Math.round((amt / availableSpotCoin) * 100)))
          : 0
      );
    }
  };

  const handleSubmit = () => {
    if (amountNum <= 0) return;

    soundFx.playOrderPlaced();

    onSubmitOrder({
      mode: 'spot',
      side,
      type: orderType,
      price: orderType === 'market' ? activePair.price : effectivePrice,
      amount: amountNum,
      leverage: 1,
      marginMode: 'cross',
    });

    setTotalInput('');
    setAmountInput('');
    setSliderPct(0);
  };

  const isInsufficient =
    side === 'buy'
      ? totalNum > availableSpotUSDT && totalNum > 0
      : amountNum > availableSpotCoin && amountNum > 0;

  return (
    <div
      className={`w-full ${
        hideHeader
          ? 'bg-transparent border-0'
          : 'lg:w-72 xl:w-80 bg-[#0d1117] border-t lg:border-t-0 lg:border-l border-white/10'
      } flex flex-col shrink-0 text-xs font-sans select-none overflow-y-auto h-full min-h-0`}
    >
      {/* Spot Terminal Header */}
      {!hideHeader && (
        <div className="h-9 px-3 bg-[#181a20] border-b border-white/10 flex items-center justify-between text-zinc-100 font-bold shrink-0 text-[11px]">
          <div className="flex items-center gap-1.5">
            <Coins className="w-3.5 h-3.5 text-[#00c076]" />
            <span>Spot Trade</span>
            <span className="px-1.5 py-0.5 rounded bg-[#00c076]/15 text-[#00c076] text-[9px] font-bold uppercase tracking-wide">
              1:1 Asset
            </span>
          </div>
          <span className="text-[10px] text-zinc-400 font-mono font-bold">
            {activePair.symbol}
          </span>
        </div>
      )}

      <div className="flex-1 flex flex-col p-2.5 gap-2.5 overflow-y-auto">
        {/* Buy / Sell Spot Action Toggle */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#181a20] border border-white/10 rounded-xl">
          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setSide('buy');
              setSliderPct(0);
              setTotalInput('');
              setAmountInput('');
            }}
            className={`py-2 rounded-lg font-black text-xs transition-colors duration-150 cursor-pointer ${
              side === 'buy'
                ? 'bg-[#00c076] text-black font-black'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            Buy {activePair.baseAsset}
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.playClick();
              setSide('sell');
              setSliderPct(0);
              setTotalInput('');
              setAmountInput('');
            }}
            className={`py-2 rounded-lg font-black text-xs transition-colors duration-150 cursor-pointer ${
              side === 'sell'
                ? 'bg-[#f6465d] text-white font-black'
                : 'text-zinc-400 hover:text-white hover:bg-white/5'
            }`}
          >
            Sell {activePair.baseAsset}
          </button>
        </div>

        {/* Spot Wallet Balances */}
        <div className="bg-[#12161f] border border-white/10 rounded-xl p-2.5 space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400 font-medium">Spot Wallet</span>
            {onOpenTransfer && (
              <button
                type="button"
                onClick={() => {
                  soundFx.playClick();
                  onOpenTransfer();
                }}
                className="flex items-center gap-1 text-[10px] font-bold text-[#00c076] hover:text-[#00d684] cursor-pointer transition-colors"
              >
                <ArrowRightLeft className="w-3 h-3" />
                <span>Transfer</span>
              </button>
            )}
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Available USDT</span>
            <span className="font-mono font-bold text-white tabular-nums">
              ${availableSpotUSDT.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </span>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-zinc-400">Available {activePair.baseAsset}</span>
            <span className="font-mono font-bold text-zinc-200 tabular-nums">
              {availableSpotCoin.toFixed(amountPrecision)}{' '}
              <span className="text-[10px] text-zinc-400 font-normal">
                (≈ ${(availableSpotCoin * effectivePrice).toFixed(2)})
              </span>
            </span>
          </div>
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
                {(['limit', 'market'] as OrderType[]).map((type) => (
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
                    {type}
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
                  const next = Math.max(0, effectivePrice - priceTick);
                  setPriceInput(next.toFixed(activePair.precision));
                }}
                className="w-6 h-6 rounded-lg bg-[#0d1117] hover:bg-white/10 border border-white/10 flex items-center justify-center text-zinc-400 hover:text-white cursor-pointer shrink-0 transition-colors"
              >
                <Minus className="w-3 h-3" />
              </button>
              <div className="flex-1 text-center min-w-0">
                <div className="text-[8px] text-zinc-400 font-mono leading-none">
                  Price (USDT)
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
                  const next = effectivePrice + priceTick;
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

        {/* Amount Input */}
        <div className="bg-[#181a20] border border-white/10 rounded-xl p-2 flex items-center justify-between gap-2">
          <span className="text-[11px] text-zinc-400 font-medium">Amount</span>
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

        {/* Total USDT Value & Spot Percentage Slider */}
        <div className="bg-[#12161f] border border-white/10 rounded-xl p-2.5 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-zinc-400 font-medium">
              {side === 'buy' ? 'Total Order (USDT)' : 'Receive (USDT)'}
            </span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                step="any"
                placeholder="0.00"
                value={totalInput}
                onChange={(e) => handleTotalChange(e.target.value)}
                className="w-24 bg-[#181a20] border border-white/10 focus:border-[#00c076] rounded px-1.5 py-0.5 text-right text-white font-mono font-bold text-xs focus:outline-none"
              />
              <span className="text-zinc-400 font-mono text-[10px]">USDT</span>
            </div>
          </div>

          <div className="space-y-1 pt-1">
            <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono">
              <span>{side === 'buy' ? '% of Spot USDT' : `% of ${activePair.baseAsset}`}</span>
              <span
                className={
                  side === 'buy' ? 'text-[#00c076] font-bold' : 'text-[#f6465d] font-bold'
                }
              >
                {sliderPct}%
              </span>
            </div>
            <input
              type="range"
              min="0"
              max="100"
              value={sliderPct}
              onChange={(e) => handleSlider(Number(e.target.value))}
              className={`w-full cursor-pointer h-1.5 bg-[#181a20] rounded ${
                side === 'buy' ? 'accent-[#00c076]' : 'accent-[#f6465d]'
              }`}
            />
            <div className="grid grid-cols-4 gap-1 pt-0.5">
              {[25, 50, 75, 100].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => handleSlider(pct)}
                  className={`py-0.5 rounded text-[10px] font-mono font-bold transition-all cursor-pointer border ${
                    sliderPct === pct
                      ? side === 'buy'
                        ? 'bg-[#00c076] text-black border-[#00c076] font-black'
                        : 'bg-[#f6465d] text-white border-[#f6465d] font-black'
                      : 'bg-[#181a20] text-zinc-400 hover:text-white border-white/10'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          {/* Spot Execution Summary */}
          <div className="pt-2 border-t border-white/5 space-y-1 text-[10px] font-mono">
            <div className="flex items-center justify-between text-zinc-400">
              <span>Settlement</span>
              <span className="text-zinc-200 font-semibold">
                {orderType === 'market' ? 'Instant Spot Wallet' : 'Limit Book Lock'}
              </span>
            </div>
            <div className="flex items-center justify-between text-zinc-400">
              <span>Est. Order Value</span>
              <span className={`font-bold ${isInsufficient ? 'text-[#f6465d]' : 'text-white'}`}>
                ${totalNum.toFixed(2)} USDT
              </span>
            </div>
          </div>
        </div>

        {/* Submit Spot Trade Button */}
        <div className="mt-auto pt-2">
          {side === 'buy' ? (
            <button
              type="button"
              disabled={amountNum <= 0}
              onClick={handleSubmit}
              className="w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-colors duration-150 cursor-pointer bg-[#00c076] hover:bg-[#00d684] text-black disabled:bg-zinc-800 disabled:text-zinc-600 disabled:cursor-not-allowed flex flex-col items-center justify-center leading-tight"
            >
              <span>Buy {activePair.baseAsset}</span>
              {totalNum > 0 && (
                <span className="text-[9px] font-mono opacity-80 font-bold">
                  Spend: ${totalNum.toFixed(2)} USDT
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled={amountNum <= 0 || (amountNum > availableSpotCoin && availableSpotCoin > 0)}
              onClick={handleSubmit}
              className="w-full py-3 rounded-xl font-black text-xs uppercase tracking-wider transition-colors duration-150 cursor-pointer bg-[#f6465d] hover:bg-[#ff5b73] text-white disabled:bg-zinc-800 disabled:text-zinc-600 disabled:cursor-not-allowed flex flex-col items-center justify-center leading-tight"
            >
              <span>Sell {activePair.baseAsset}</span>
              {totalNum > 0 && (
                <span className="text-[9px] font-mono opacity-80 font-bold">
                  Receive: ≈ ${totalNum.toFixed(2)} USDT
                </span>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
