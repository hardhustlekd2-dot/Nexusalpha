import React from 'react';
import { Position } from '../types';
import { soundFx } from '../utils/audio';
import { Share2, AlertTriangle } from 'lucide-react';

interface PositionCardProps {
  pos: Position;
  onClosePosition: (id: string) => void;
  onReversePosition?: (pos: Position) => void;
  onShare?: (pos: Position) => void;
}

export const PositionCard: React.FC<PositionCardProps> = ({
  pos,
  onClosePosition,
  onReversePosition,
  onShare,
}) => {
  const isLong = pos.side === 'long';
  const isPnlPositive = pos.pnl >= 0;
  const baseAsset = pos.symbol.split('/')[0].replace(/USDT$/i, '');
  const livePrice = pos.markPrice || pos.entryPrice;
  const notionalValue = pos.size * livePrice;

  const hasLiqPrice = pos.liquidationPrice > 0 && livePrice > 0;
  const distToLiqPct = hasLiqPrice
    ? Math.max(
        0,
        isLong
          ? ((livePrice - pos.liquidationPrice) / livePrice) * 100
          : ((pos.liquidationPrice - livePrice) / livePrice) * 100
      )
    : null;

  const isCriticalRisk =
    pos.pnlPercentage <= -80 ||
    (pos.leverage <= 10 && distToLiqPct !== null && distToLiqPct <= 1.5);
  const isWarningRisk =
    !isCriticalRisk &&
    (pos.pnlPercentage <= -60 ||
      (pos.leverage <= 10 && distToLiqPct !== null && distToLiqPct <= 3.5));

  const handleShareClick = () => {
    soundFx.playClick();
    if (onShare) {
      onShare(pos);
    } else if (navigator.share) {
      navigator.share({
        title: `${pos.symbol} Position on Nexus`,
        text: `My ${pos.symbol} ${pos.side.toUpperCase()} position is at ${isPnlPositive ? '+' : ''}${pos.pnlPercentage.toFixed(2)}% ROI!`,
      }).catch(() => {});
    }
  };

  return (
    <div
      className={`p-2.5 sm:p-3 bg-[#181a20] rounded-lg border space-y-2 transition-colors text-sans select-none ${
        isCriticalRisk
          ? 'border-[#f6465d]/60'
          : isWarningRisk
          ? 'border-amber-500/60'
          : 'border-white/10 hover:border-white/15'
      }`}
    >
      {/* Inline Flat Liquidation Risk Banner */}
      {(isCriticalRisk || isWarningRisk) && (
        <div
          className={`px-2 py-1.5 rounded-md border flex items-center justify-between gap-2 text-[10px] font-bold ${
            isCriticalRisk
              ? 'bg-[#f6465d]/15 border-[#f6465d]/45 text-[#f6465d]'
              : 'bg-amber-500/15 border-amber-500/45 text-amber-400'
          }`}
        >
          <span className="flex items-center gap-1.5 min-w-0 truncate">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate uppercase tracking-wide">
              {isCriticalRisk ? 'Critical Liq Risk' : 'Liq Warning'}
            </span>
          </span>
          <span className="tabular-nums shrink-0 font-extrabold">
            {distToLiqPct !== null
              ? `${distToLiqPct.toFixed(2)}% to Liq`
              : `${pos.pnlPercentage.toFixed(1)}% ROI`}
          </span>
        </div>
      )}

      {/* 1. Header Row: Badge Icon + Symbol + Perp Tag + Leverage Tag + Share Icon */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1 flex-wrap">
          {/* Flat Green B / Red S Badge */}
          <div
            className={`w-3.5 h-3.5 rounded flex items-center justify-center font-extrabold text-[9px] shrink-0 ${
              isLong ? 'bg-[#00c076] text-black' : 'bg-[#f6465d] text-white'
            }`}
          >
            {isLong ? 'B' : 'S'}
          </div>

          {/* Pair Symbol Name */}
          <span className="font-bold text-white text-xs tracking-tight leading-none">
            {pos.symbol}
          </span>

          {/* Perp Tag */}
          <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none">
            Perp
          </span>

          {/* Cross Leverage Tag */}
          <span className="px-1 py-0.5 rounded bg-[#2b313a] text-zinc-400 text-[9px] font-medium leading-none">
            {pos.marginMode || 'Cross'} {pos.leverage}X
          </span>
        </div>

        {/* Share Icon */}
        <button
          onClick={handleShareClick}
          className="text-zinc-400 hover:text-white transition-colors cursor-pointer p-0.5"
          title="Share Position"
        >
          <Share2 className="w-3 h-3" />
        </button>
      </div>

      {/* 2. Top Metric Row: Size / Amount vs PNL / ROI% */}
      <div className="flex items-start justify-between gap-2 pt-0.5">
        {/* Left: Size / Amount */}
        <div className="flex flex-col">
          <span className="text-[10px] text-zinc-400 font-normal border-b border-dashed border-zinc-600/70 inline-block pb-0.5 self-start cursor-help">
            Size / Amount
          </span>
          <div className="text-xs font-bold text-white font-sans tabular-nums mt-0.5 leading-tight tracking-tight">
            {pos.size} {baseAsset}
          </div>
          <div className="text-[10px] text-zinc-400 font-sans tabular-nums mt-0.5">
            {notionalValue.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 2 })} USDT
          </div>
        </div>

        {/* Right: PNL / ROI% */}
        <div className="flex flex-col items-end text-right">
          <span className="text-[10px] text-zinc-400 font-normal border-b border-dashed border-zinc-600/70 inline-block pb-0.5 text-right cursor-help">
            PNL / ROI%
          </span>
          <div className={`text-xs font-bold font-sans tabular-nums mt-0.5 leading-tight tracking-tight ${isPnlPositive ? 'text-[#00c076]' : 'text-[#f6465d]'}`}>
            {pos.pnl >= 0 ? '+' : ''}{pos.pnl.toFixed(2)}
          </div>
          <div className={`text-[10px] font-semibold font-sans tabular-nums mt-0.5 ${isPnlPositive ? 'text-[#00c076]' : 'text-[#f6465d]'}`}>
            {pos.pnlPercentage >= 0 ? '+' : ''}{pos.pnlPercentage.toFixed(2)}%
          </div>
        </div>
      </div>

      {/* 3. Three Columns Metric Row: Entry Price, Last Price, Liq. Price */}
      <div className="grid grid-cols-3 gap-1 pt-0.5">
        <div>
          <div className="text-[10px] text-zinc-400 font-normal whitespace-nowrap">Entry Price (USDT)</div>
          <div className="text-[11px] font-semibold text-zinc-200 mt-0.5 font-sans tabular-nums">
            {pos.entryPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
          </div>
        </div>

        <div>
          <div className="text-[10px] text-zinc-400 font-normal whitespace-nowrap">Last Price (USDT)</div>
          <div className="text-[11px] font-semibold text-zinc-200 mt-0.5 font-sans tabular-nums">
            {pos.markPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
          </div>
        </div>

        <div className="text-right">
          <div
            className={`text-[10px] whitespace-nowrap ${
              isCriticalRisk
                ? 'text-[#f6465d] font-bold'
                : isWarningRisk
                ? 'text-amber-400 font-bold'
                : 'text-zinc-400 font-normal'
            }`}
          >
            Liq. Price (USDT)
          </div>
          <div
            className={`text-[11px] mt-0.5 font-sans tabular-nums ${
              isCriticalRisk
                ? 'text-[#f6465d] font-extrabold'
                : isWarningRisk
                ? 'text-amber-400 font-extrabold'
                : 'text-zinc-200 font-semibold'
            }`}
          >
            {pos.liquidationPrice > 0
              ? pos.liquidationPrice.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })
              : '--'}
          </div>
        </div>
      </div>

      {/* 4. Flat Action Buttons Row */}
      <div className="flex items-center gap-1.5 pt-0.5">
        <button
          onClick={() => {
            soundFx.playOrderFilled();
            onClosePosition(pos.id);
          }}
          className="flex-1 py-1.5 px-2 bg-[#2b313a] hover:bg-[#363d4a] text-zinc-200 hover:text-white text-[11px] font-medium rounded-md transition-colors cursor-pointer text-center"
        >
          Market Close
        </button>

        <button
          onClick={() => {
            soundFx.playClick();
            if (onReversePosition) {
              onReversePosition(pos);
            } else {
              onClosePosition(pos.id);
            }
          }}
          className="flex-1 py-1.5 px-2 bg-[#2b313a] hover:bg-[#363d4a] text-zinc-200 hover:text-white text-[11px] font-medium rounded-md transition-colors cursor-pointer text-center"
        >
          Switch
        </button>
      </div>
    </div>
  );
};
