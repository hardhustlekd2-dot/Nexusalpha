import React, { useState } from 'react';
import { Portfolio } from '../types';
import { formatCurrency } from '../utils/calc';
import { soundFx } from '../utils/audio';
import { X, Wallet, RefreshCw, Coins, PlusCircle, CheckCircle } from 'lucide-react';

interface FaucetModalProps {
  isOpen: boolean;
  onClose: () => void;
  portfolio: Portfolio;
  onResetBalance: (amount: number) => void;
  onDepositUsdt?: (account: 'futures' | 'spot' | 'funding', amount: number) => void;
  onClaimCrypto: (asset: string, amount: number) => void;
}

export const FaucetModal: React.FC<FaucetModalProps> = ({
  isOpen,
  onClose,
  portfolio,
  onResetBalance,
  onDepositUsdt,
  onClaimCrypto,
}) => {
  const [customUsdt, setCustomUsdt] = useState<string>('1000');
  const [targetAccount, setTargetAccount] = useState<'futures' | 'spot' | 'funding'>('futures');
  const [claimedAsset, setClaimedAsset] = useState<string | null>(null);

  if (!isOpen) return null;

  const showToastBanner = (msg: string) => {
    setClaimedAsset(msg);
    setTimeout(() => setClaimedAsset(null), 2500);
  };

  const handleDeposit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const amount = Number(customUsdt);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return;

    soundFx.playOrderFilled();
    if (onDepositUsdt) {
      onDepositUsdt(targetAccount, amount);
      showToastBanner(`Added +${formatCurrency(amount)} USDT to ${targetAccount.toUpperCase()}`);
    } else {
      onResetBalance(amount);
      showToastBanner(`Funding Reset to ${formatCurrency(amount)}`);
    }
  };

  const handleReset = (amount: number) => {
    soundFx.playOrderFilled();
    onResetBalance(amount);
    showToastBanner(`Account Reset to ${formatCurrency(amount)} Funding USDT`);
  };

  const handleClaim = (asset: string, amount: number) => {
    soundFx.playOrderFilled();
    onClaimCrypto(asset, amount);
    showToastBanner(`Claimed +${amount} ${asset}`);
  };

  return (
    <div
      className="fixed inset-0 z-[100000] bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 overflow-hidden select-none font-sans"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] flex flex-col liquid-card rounded-2xl overflow-hidden text-zinc-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="p-4 border-b border-white/10 flex items-center justify-between bg-[#181a20] shrink-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#00c076]/20 text-[#00c076] border border-[#00c076]/40">
              <Wallet className="w-4 h-4 text-[#00c076]" />
            </div>
            <h2 className="text-sm font-bold text-white">Demo Balance Faucet</h2>
          </div>
          <button
            onClick={() => {
              soundFx.playClick();
              onClose();
            }}
            className="p-1 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-white/5 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Claimed Toast Banner */}
        {claimedAsset && (
          <div className="bg-[#00c076]/15 border-b border-[#00c076]/40 px-4 py-2 text-[#00c076] text-xs font-semibold flex items-center gap-2 shrink-0">
            <CheckCircle className="w-4 h-4 text-[#00c076] shrink-0" />
            <span>{claimedAsset}</span>
          </div>
        )}

        <div className="p-5 space-y-5 flex-1 overflow-y-auto min-h-0">
          {/* Non-Destructive Instant USDT Deposit */}
          <form onSubmit={handleDeposit} className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <PlusCircle className="w-3.5 h-3.5 text-[#00c076]" />
                <span>Deposit Testnet USDT</span>
              </label>
              <span className="text-[10px] text-zinc-400">Keeps open positions</span>
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-[#181a20] p-1 rounded-xl border border-white/10">
              {(['futures', 'spot', 'funding'] as const).map((acc) => (
                <button
                  key={acc}
                  type="button"
                  onClick={() => {
                    soundFx.playClick();
                    setTargetAccount(acc);
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-bold capitalize cursor-pointer transition-colors ${
                    targetAccount === acc
                      ? 'bg-[#00c076] text-black'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {acc}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="number"
                min="1"
                max="10000000"
                step="any"
                value={customUsdt}
                onChange={(e) => setCustomUsdt(e.target.value)}
                placeholder="USDT Amount"
                className="flex-1 h-9 px-3 rounded-lg bg-[#181a20] border border-white/10 focus:border-[#00c076] text-xs font-mono font-bold text-white focus:outline-none"
              />
              <button
                type="submit"
                className="px-4 h-9 rounded-lg liquid-btn-green font-bold text-xs cursor-pointer transition-colors shrink-0"
              >
                Add USDT
              </button>
            </div>
          </form>

          {/* Claim Demo Spot Crypto Assets */}
          <div className="space-y-2 pt-3 border-t border-white/10">
            <label className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Coins className="w-4 h-4 text-[#00c076]" />
              <span>Claim Testnet Spot Coins</span>
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleClaim('BTC', 1.0)}
                className="py-2 px-3 rounded-lg bg-[#00c076]/10 hover:bg-[#00c076]/20 text-[#00c076] border border-[#00c076]/30 text-xs font-semibold cursor-pointer transition-colors flex flex-col items-center"
              >
                <span className="tabular-nums">+1.0 BTC</span>
                <span className="text-[9px] text-[#00c076]/80">Bitcoin</span>
              </button>

              <button
                type="button"
                onClick={() => handleClaim('ETH', 10.0)}
                className="py-2 px-3 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 border border-amber-500/30 text-xs font-semibold cursor-pointer transition-colors flex flex-col items-center"
              >
                <span className="tabular-nums">+10.0 ETH</span>
                <span className="text-[9px] text-amber-400/80">Ethereum</span>
              </button>

              <button
                type="button"
                onClick={() => handleClaim('SOL', 100.0)}
                className="py-2 px-3 rounded-lg bg-white/5 hover:bg-white/10 text-zinc-200 border border-white/15 text-xs font-semibold cursor-pointer transition-colors flex flex-col items-center"
              >
                <span className="tabular-nums">+100 SOL</span>
                <span className="text-[9px] text-zinc-400">Solana</span>
              </button>
            </div>
          </div>

          {/* Account Reset Card */}
          <div className="pt-3 border-t border-white/10 space-y-2">
            <div className="p-3 rounded-xl bg-[#181a20] border border-white/10 flex items-center justify-between">
              <div>
                <span className="text-[10px] text-zinc-400 block font-medium">
                  Funding Account Cash (Resets all positions)
                </span>
                <span className="text-base font-extrabold text-[#00c076] tabular-nums">
                  {formatCurrency(portfolio.fundingUsdt || 0)}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleReset(10)}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 border border-white/10 hover:border-rose-500/40 text-zinc-200 hover:text-rose-300 font-bold text-xs cursor-pointer transition-colors flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reset $10</span>
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {[10000, 50000, 100000].map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => handleReset(amt)}
                  className="py-2 rounded-lg bg-[#181a20] border border-white/10 hover:bg-white/5 hover:border-[#00c076]/40 text-xs font-semibold text-zinc-200 cursor-pointer transition-colors font-sans tabular-nums"
                >
                  Reset ${(amt / 1000).toFixed(0)}K
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="p-3 bg-[#0d1117] border-t border-white/10 text-center text-[10px] text-zinc-400 shrink-0">
          This is a zero-risk simulated demo exchange.
        </div>
      </div>
    </div>
  );
};
