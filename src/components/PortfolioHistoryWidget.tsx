import React, { useEffect, useId, useMemo, useState } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { TrendingUp, TrendingDown, Calendar } from 'lucide-react';
import { api, authStorage } from '../services/api';
import { PortfolioHistoryPoint, PortfolioHistorySummary } from '../types';

interface PortfolioHistoryWidgetProps {
  totalEquity: number;
  hideBalance: boolean;
  portfolioSyncKey: string;
}

function formatCompactUsd(value: number): string {
  if (!Number.isFinite(value)) return '$0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `$${(value / 1_000).toFixed(1)}k`;
  if (abs >= 1_000) return `$${(value / 1_000).toFixed(2)}k`;
  if (abs >= 10) return `$${value.toFixed(0)}`;
  return `$${value.toFixed(2)}`;
}

export const PortfolioHistoryWidget: React.FC<PortfolioHistoryWidgetProps> = ({
  totalEquity,
  hideBalance,
  portfolioSyncKey,
}) => {
  const gradientId = useId().replace(/:/g, '');
  const [summary, setSummary] = useState<PortfolioHistorySummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const token = authStorage.getToken();
    if (!token) {
      setLoading(false);
      return;
    }

    setLoading((prev) => (summary ? prev : true));
    api
      .getPortfolioHistory(30)
      .then((res) => {
        if (!active) return;
        setSummary(res);
        setError(null);
      })
      .catch((err: any) => {
        if (!active) return;
        setError(err?.message || 'Unable to load 30-day portfolio history');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [portfolioSyncKey]);

  const { chartData, yDomain, changeUsd, changePercent, highBalance, lowBalance } = useMemo(() => {
    const basePoints: PortfolioHistoryPoint[] = Array.isArray(summary?.history) ? summary.history : [];
    const liveVal = Number.isFinite(totalEquity) ? Number(Math.max(0, totalEquity).toFixed(2)) : 0;

    const merged: PortfolioHistoryPoint[] =
      basePoints.length > 0
        ? basePoints.map((pt, idx) =>
            idx === basePoints.length - 1 ? { ...pt, balance: liveVal } : pt
          )
        : [];

    if (merged.length === 0) {
      return {
        chartData: [] as PortfolioHistoryPoint[],
        yDomain: [0, 100] as [number, number],
        changeUsd: 0,
        changePercent: 0,
        highBalance: liveVal,
        lowBalance: liveVal,
      };
    }

    const vals = merged.map((d) => d.balance);
    const minVal = Math.min(...vals);
    const maxVal = Math.max(...vals);
    const span = maxVal - minVal;
    const pad = span > 0 ? span * 0.12 : Math.max(1, maxVal * 0.15);
    const domainMin = Math.max(0, minVal - pad);
    const domainMax = maxVal + pad;

    const nonZeroPoints = merged.filter((p) => p.balance > 0);
    const firstActive = nonZeroPoints.length > 0 ? nonZeroPoints[0].balance : merged[0].balance;
    const latest = merged[merged.length - 1].balance;
    const diffUsd = Number((latest - firstActive).toFixed(2));
    const diffPct = firstActive > 0 ? Number(((diffUsd / firstActive) * 100).toFixed(2)) : 0;

    return {
      chartData: merged,
      yDomain: [domainMin, domainMax > domainMin ? domainMax : domainMin + 10] as [number, number],
      changeUsd: diffUsd,
      changePercent: diffPct,
      highBalance: maxVal,
      lowBalance: nonZeroPoints.length > 0 ? Math.min(...nonZeroPoints.map((p) => p.balance)) : minVal,
    };
  }, [summary, totalEquity]);

  const isPositive = changeUsd >= 0;
  const strokeColor = isPositive ? '#00c076' : '#f6465d';

  return (
    <div className="rounded-2xl bg-[#181a20] border border-white/10 p-3.5 sm:p-4 mb-3.5">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3 mb-3">
        <div>
          <div className="flex items-center gap-1.5 text-zinc-400 text-xs font-medium mb-1">
            <Calendar className="w-3.5 h-3.5 text-[#00c076]" />
            <span>30-Day Portfolio Balance</span>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`inline-flex items-center gap-1 text-xs font-bold tabular-nums ${
                isPositive ? 'text-[#00c076]' : 'text-[#f6465d]'
              }`}
            >
              {isPositive ? (
                <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 shrink-0" />
              )}
              {hideBalance
                ? '••••••'
                : `${isPositive ? '+' : '-'}$${Math.abs(changeUsd).toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
            </span>
            <span
              className={`text-[11px] font-bold px-1.5 py-0.5 rounded-md tabular-nums ${
                isPositive
                  ? 'bg-[#00c076]/15 text-[#00c076]'
                  : 'bg-[#f6465d]/15 text-[#f6465d]'
              }`}
            >
              {hideBalance ? '••••' : `${isPositive ? '+' : ''}${changePercent.toFixed(2)}%`}
            </span>
          </div>
        </div>

        {/* 30D High / Low Summary */}
        <div className="text-right text-[11px] text-zinc-300 space-y-0.5 bg-black/40 px-3 py-1.5 rounded-xl shrink-0">
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-400">30D High</span>
            <span className="font-bold text-white tabular-nums">
              {hideBalance
                ? '••••'
                : `$${highBalance.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
            </span>
          </div>
          <div className="flex items-center justify-between gap-3">
            <span className="text-zinc-400">30D Low</span>
            <span className="font-bold text-zinc-200 tabular-nums">
              {hideBalance
                ? '••••'
                : `$${lowBalance.toLocaleString('en-US', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}`}
            </span>
          </div>
        </div>
      </div>

      {/* Chart Area */}
      <div className="w-full h-44">
        {loading && chartData.length === 0 ? (
          <div className="w-full h-full rounded-xl bg-black/25 border border-white/5 flex items-center justify-center text-xs text-zinc-400">
            Loading 30-day balance history...
          </div>
        ) : error && chartData.length === 0 ? (
          <div className="w-full h-full rounded-xl bg-black/25 border border-white/5 flex items-center justify-center px-4 text-center text-xs text-zinc-400">
            {error}
          </div>
        ) : chartData.length === 0 ? (
          <div className="w-full h-full rounded-xl bg-black/25 border border-white/5 flex items-center justify-center text-xs text-zinc-400">
            No historical balance records available yet.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 6, right: 6, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={0.24} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                minTickGap={28}
                interval="preserveStartEnd"
                tick={{ fill: '#71717a', fontSize: 10 }}
              />
              <YAxis
                domain={yDomain}
                axisLine={false}
                tickLine={false}
                width={54}
                tick={{ fill: '#71717a', fontSize: 10 }}
                tickFormatter={(val: number) => (hideBalance ? '••••' : formatCompactUsd(val))}
              />
              <Tooltip
                cursor={{ stroke: 'rgba(255,255,255,0.18)', strokeWidth: 1, strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (!active || !payload || !payload.length) return null;
                  const pt = payload[0].payload as PortfolioHistoryPoint;
                  return (
                    <div className="px-3 py-2 rounded-xl bg-[#0d1117] border border-white/15 text-xs">
                      <div className="text-[11px] text-zinc-400 mb-0.5">{pt.date}</div>
                      <div className="font-bold text-white tabular-nums">
                        {hideBalance
                          ? '•••••• USD'
                          : `$${Number(pt.balance || 0).toLocaleString('en-US', {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })} USD`}
                      </div>
                    </div>
                  );
                }}
              />
              <Area
                type="monotone"
                dataKey="balance"
                stroke={strokeColor}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
                dot={false}
                activeDot={{ r: 4, fill: strokeColor, stroke: '#181a20', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
};
