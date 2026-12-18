import React, { useState, useEffect } from 'react';
import { X, AlertTriangle, Zap, Wallet, ArrowRight } from 'lucide-react';
import { Portfolio, TradingMode, OrderSide, OrderType, MarginMode } from '../types';
import { soundFx } from '../utils/audio';
import { formatCurrency } from '../utils/calc';

type AccountType = 'spot' | 'futures' | 'funding' | 'copy' | 'earn';

interface PendingOrderInfo {
  mode: TradingMode;
  side: OrderSide;
  type: OrderType;
  price: number;
  amount: number;
  leverage: number;
  marginMode: MarginMode;
  takeProfit?: number;
  stopLoss?: number;
  symbol?: string;
}

interface InsufficientFundsModalProps {
  isOpen: boolean;
  onClose: () => void;
  portfolio: Portfolio;
  pendingOrder: PendingOrderInfo | null;
  requiredAmount: number;
  currentBalance: number;
  deficit: number;
  targetAccount: AccountType;
  symbol: string;
  onTransferAndExecute: (
    fromAcc: AccountType,
    toAcc: AccountType,
    asset: string,
    amount: number
  ) => void;
  onFaucetRefillAndExecute?: (amount: number) => void;
}

export const InsufficientFundsModal: React.FC<InsufficientFundsModalProps> = ({
  isOpen,
  onClose,
  portfolio,
  pendingOrder,
  requiredAmount,
  currentBalance,
  deficit,
  targetAccount = 'futures',
  symbol,
  onTransferAndExecute,
  onFaucetRefillAndExecute,
}) => {
  const otherAccounts: { type: AccountType; name: string; balance: number }[] = [
    { type: 'funding' as AccountType, name: 'Funding Account', balance: portfolio.fundingUsdt || 0 },
    { type: 'spot' as AccountType, name: 'Spot Wallet', balance: portfolio.spotBalances?.USDT || 0 },
    { type: 'futures' as AccountType, name: 'Futures Account', balance: portfolio.usdtBalance || 0 },
    { type: 'copy' as AccountType, name: 'Copy Trading', balance: portfolio.copyUsdt || 0 },
    { type: 'earn' as AccountType, name: 'Earn / Staking', balance: portfolio.earnUsdt || 0 },
  ].filter((acc) => acc.type !== targetAccount);

  const bestFromAccount = [...otherAccounts].sort((a, b) => b.balance - a.balance)[0]?.type || 'funding';

  const [transferFrom, setTransferFrom] = useState<AccountType>(bestFromAccount);

  useEffect(() => {
    if (isOpen) {
      const best = [...otherAccounts].sort((a, b) => b.balance - a.balance)[0]?.type || 'funding';
      setTransferFrom(best);
    }
  }, [isOpen, targetAccount, portfolio]);

  if (!isOpen || !pendingOrder) return null;

  const getSourceAvailable = (acc: AccountType): number => {
    if (acc === 'futures') return portfolio.usdtBalance || 0;
    if (acc === 'spot') return portfolio.spotBalances?.USDT || 0;
    if (acc === 'funding') return portfolio.fundingUsdt || 0;
    if (acc === 'copy') return portfolio.copyUsdt || 0;
    if (acc === 'earn') return portfolio.earnUsdt || 0;
    return 0;
  };

  const availableInSource = getSourceAvailable(transferFrom);
  const isSourceSufficient = availableInSource >= deficit;

  const handleTransfer = () => {
    soundFx.playClick();
    onTransferAndExecute(transferFrom, targetAccount, 'USDT', deficit);
    onClose();
  };

  const handleFaucet = () => {
    soundFx.playClick();
    if (onFaucetRefillAndExecute) {
      onFaucetRefillAndExecute(Math.max(1000, Math.ceil(deficit * 2)));
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100000] bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 overflow-hidden select-none font-sans animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="bg-[#141822] border border-amber-500/30 rounded-2xl w-full max-w-md max-h-[90vh] flex flex-col relative text-zinc-100 overflow-hidden animate-in fade-in duration-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between p-5 pb-3 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-400">
              <AlertTriangle className="w-5 h-5 text-amber-400" />
            </div>
            <div>
              <h3 className="font-extrabold text-base text-white tracking-wide">
                Insufficient Funds
              </h3>
              <p className="text-[11px] text-zinc-400">
                Transfer required to execute {symbol} {pendingOrder.side.toUpperCase()}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              soundFx.playClick();
              onClose();
            }}
            className="p-1 rounded-lg hover:bg-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 flex-1 overflow-y-auto min-h-0">
          {/* Minimal Financial Summary */}
          <div className="grid grid-cols-3 gap-2 bg-[#161b22] p-3 rounded-xl border border-white/5 text-center">
            <div>
              <div className="text-[10px] text-zinc-400 font-medium">Required</div>
              <div className="text-xs font-extrabold text-white mt-0.5">
                {formatCurrency(requiredAmount)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-zinc-400 font-medium">Available</div>
              <div className="text-xs font-bold text-[#f6465d] mt-0.5">
                {formatCurrency(currentBalance)}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-amber-300 font-medium">Deficit</div>
              <div className="text-xs font-black text-amber-400 mt-0.5">
                {formatCurrency(deficit)}
              </div>
            </div>
          </div>

          {isSourceSufficient ? (
            <div className="space-y-3 pt-1">
              <div>
                <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1">
                  Transfer From Source
                </label>
                <select
                  value={transferFrom}
                  onChange={(e) => setTransferFrom(e.target.value as AccountType)}
                  className="w-full h-11 px-3 bg-[#161b22] border border-white/10 rounded-xl text-xs font-bold text-white focus:outline-none focus:border-[#00c076] cursor-pointer"
                >
                  {otherAccounts.map((acc) => (
                    <option key={acc.type} value={acc.type}>
                      {acc.name} (${acc.balance.toFixed(2)} USDT)
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleTransfer}
                className="w-full h-12 rounded-xl bg-[#00c076] hover:bg-[#00d080] text-white font-extrabold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Zap className="w-4 h-4 fill-current" />
                <span>Transfer & Execute Trade</span>
                <ArrowRight className="w-4 h-4 ml-1" />
              </button>
            </div>
          ) : (
            <div className="space-y-3 pt-1 text-center">
              <div className="p-3 bg-[#f6465d]/10 border border-[#f6465d]/25 rounded-xl text-xs text-[#f6465d] font-medium">
                All accounts have insufficient funds. Use testnet faucet to deposit USDT instantly.
              </div>

              <button
                type="button"
                onClick={handleFaucet}
                className="w-full h-12 rounded-xl bg-[#00c076] hover:bg-[#00d080] text-white font-extrabold text-xs uppercase tracking-wider transition-colors cursor-pointer flex items-center justify-center gap-2"
              >
                <Wallet className="w-4 h-4" />
                <span>Deposit Testnet USDT & Execute Trade</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
