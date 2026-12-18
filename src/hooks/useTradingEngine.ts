import {
  useState,
  useCallback,
  useRef,
  useEffect,
  type MutableRefObject,
  type Dispatch,
  type SetStateAction,
} from 'react';
import {
  TradingPair,
  Position,
  Order,
  Portfolio,
  TradingMode,
  OrderSide,
  OrderType,
  MarginMode,
  PriceAlert,
} from '../types';
import { calculateLiquidationPrice } from '../utils/calc';
import { soundFx } from '../utils/audio';
import { api, authStorage } from '../services/api';
import { formatDisplayTime } from './useNotificationsAndAlerts';

export const EMPTY_PORTFOLIO: Portfolio = {
  usdtBalance: 0,
  fundingUsdt: 0,
  copyUsdt: 0,
  earnUsdt: 0,
  spotBalances: {},
};

export interface PendingOrderData {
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

interface UseTradingEngineOptions {
  pairs: TradingPair[];
  activePair: TradingPair | null;
  pairsRef: MutableRefObject<TradingPair[]>;
  priceAlertsRef: MutableRefObject<PriceAlert[]>;
  setPriceAlerts: Dispatch<SetStateAction<PriceAlert[]>>;
  triggeredAlertIdsRef: MutableRefObject<Set<string>>;
  isAuthenticatedRef: MutableRefObject<boolean>;
  isTransferModalOpen: boolean;
  addNotification: (
    type: 'info' | 'success' | 'warning' | 'error',
    title: string,
    message: string,
    category?: 'trade' | 'order' | 'alert' | 'liquidation' | 'transfer' | 'system',
    link?: string,
    durationMs?: number
  ) => void;
  onSyncAccountData: () => Promise<void> | void;
  onOrderExecutedNavigate: (mode: TradingMode) => void;
  onCloseTradeModal: () => void;
}

export function useTradingEngine({
  pairs,
  activePair,
  pairsRef,
  priceAlertsRef,
  setPriceAlerts,
  triggeredAlertIdsRef,
  isAuthenticatedRef,
  isTransferModalOpen,
  addNotification,
  onSyncAccountData,
  onOrderExecutedNavigate,
  onCloseTradeModal,
}: UseTradingEngineOptions) {
  const [portfolio, setPortfolio] = useState<Portfolio>(EMPTY_PORTFOLIO);
  const [positions, setPositions] = useState<Position[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [orderHistory, setOrderHistory] = useState<Order[]>([]);
  const [pendingOrder, setPendingOrder] = useState<PendingOrderData | null>(null);
  const [insufficientFundsModal, setInsufficientFundsModal] = useState<{
    isOpen: boolean;
    requiredAmount: number;
    currentBalance: number;
    deficit: number;
    targetAccount: 'spot' | 'futures' | 'funding' | 'copy' | 'earn';
    symbol: string;
  }>({
    isOpen: false,
    requiredAmount: 0,
    currentBalance: 0,
    deficit: 0,
    targetAccount: 'futures',
    symbol: '',
  });

  const ordersRef = useRef<Order[]>(orders);
  const positionsRef = useRef<Position[]>(positions);
  const processingOrderIdsRef = useRef<Set<string>>(new Set());
  const processingPositionIdsRef = useRef<Set<string>>(new Set());
  const pendingPositionIdMapRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const pendingOrderIdMapRef = useRef<Map<string, Promise<string | null>>>(new Map());
  const positionAlertStateRef = useRef<
    Map<string, { firedProfit: Set<number>; firedDrawdown: Set<number>; liqLevel: 0 | 1 | 2 }>
  >(new Map());

  const onSyncAccountDataRef = useRef(onSyncAccountData);
  useEffect(() => {
    onSyncAccountDataRef.current = onSyncAccountData;
  }, [onSyncAccountData]);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    positionsRef.current = positions;
  }, [positions]);

  const hydrateTradingState = useCallback(
    (data: {
      portfolio?: Portfolio;
      positions?: Position[];
      orders?: Order[];
      orderHistory?: Order[];
    }) => {
      if (data.portfolio) {
        setPortfolio(data.portfolio);
      }

      const currentPairs = pairsRef.current;
      if (data.positions) {
        setPositions(
          data.positions.map((p) => {
            const livePrice =
              currentPairs.find((pr) => pr.symbol === p.symbol)?.price || p.entryPrice;
            const diff = livePrice - p.entryPrice;
            const rawPnl = p.side === 'long' ? diff * p.size : -diff * p.size;
            const pnl = Number(rawPnl.toFixed(2));
            const pnlPercentage = p.margin > 0 ? Number(((pnl / p.margin) * 100).toFixed(2)) : 0;
            return {
              ...p,
              markPrice: livePrice,
              pnl,
              pnlPercentage,
              createdAt: formatDisplayTime(p.createdAt),
            };
          })
        );
      }

      if (data.orders) {
        setOrders(
          data.orders.map((o) => ({
            ...o,
            filled: o.filled || 0,
            createdAt: formatDisplayTime(o.createdAt),
          }))
        );
      }

      if (data.orderHistory) {
        setOrderHistory(
          data.orderHistory.map((h) => ({
            ...h,
            filled: h.filled ?? h.amount,
            createdAt: formatDisplayTime(h.createdAt),
          }))
        );
      }
    },
    [pairsRef]
  );

  const resetTradingState = useCallback(() => {
    setPortfolio(EMPTY_PORTFOLIO);
    setPositions([]);
    setOrders([]);
    setOrderHistory([]);
    setPendingOrder(null);
    positionAlertStateRef.current.clear();
  }, []);

  const clearPositionAlertHistory = useCallback(() => {
    positionAlertStateRef.current.clear();
  }, []);

  const evaluateMarketTriggers = useCallback(
    (priceMap: Record<string, number>) => {
      if (!priceMap || Object.keys(priceMap).length === 0) return;

      // 1. Evaluate Open Limit Orders
      const currentOrders = ordersRef.current;
      if (currentOrders.length > 0) {
        const filledIds = new Set<string>();
        for (const ord of currentOrders) {
          if (ord.status !== 'open') continue;
          if (processingOrderIdsRef.current.has(ord.id)) continue;
          const livePrice = priceMap[ord.symbol];
          if (!livePrice || livePrice <= 0) continue;

          const filledBuy = ord.side === 'buy' && livePrice <= ord.price;
          const filledSell = ord.side === 'sell' && livePrice >= ord.price;
          if (!filledBuy && !filledSell) continue;

          filledIds.add(ord.id);
          processingOrderIdsRef.current.add(ord.id);

          const baseAsset = ord.symbol.split('/')[0].replace(/USDT$/i, '');
          const pairPrecision =
            pairsRef.current.find((p) => p.symbol === ord.symbol)?.precision ?? 2;
          const execPrice = ord.price;

          soundFx.playOrderFilled();
          addNotification(
            'success',
            'Order Filled!',
            `Limit ${ord.side.toUpperCase()} ${ord.amount} ${baseAsset} filled at $${execPrice.toFixed(pairPrecision)}`,
            'trade',
            ord.symbol
          );

          if (ord.mode === 'futures') {
            const lev = ord.leverage || 10;
            const margin = (ord.amount * execPrice) / lev;
            const posSide = ord.side === 'buy' ? 'long' : 'short';
            const liqPrice = calculateLiquidationPrice(execPrice, posSide, lev);
            const diff = livePrice - execPrice;
            const pnl = Number(
              (posSide === 'long' ? diff * ord.amount : -diff * ord.amount).toFixed(2)
            );
            const pnlPercentage = margin > 0 ? Number(((pnl / margin) * 100).toFixed(2)) : 0;

            const tempPosId = `pos-fill-${ord.id}`;
            const newPos: Position = {
              id: tempPosId,
              symbol: ord.symbol,
              side: posSide,
              leverage: lev,
              entryPrice: execPrice,
              markPrice: livePrice,
              size: ord.amount,
              margin,
              marginMode: ord.marginMode || 'cross',
              pnl,
              pnlPercentage,
              liquidationPrice: liqPrice,
              takeProfit: ord.takeProfit,
              stopLoss: ord.stopLoss,
              createdAt: new Date().toLocaleTimeString(),
            };
            setPositions((posList) => [newPos, ...posList]);

            const resolveOrderAndFill = async () => {
              const pendingOrdPromise = pendingOrderIdMapRef.current.get(ord.id);
              const targetOrderId = pendingOrdPromise ? (await pendingOrdPromise) || ord.id : ord.id;
              const res = await api.fillOrder(targetOrderId, execPrice);
              if (res?.positionId) {
                setPositions((prev) =>
                  prev.map((p) => (p.id === tempPosId ? { ...p, id: res.positionId! } : p))
                );
              }
              if (res?.portfolio) setPortfolio(res.portfolio);
            };

            resolveOrderAndFill()
              .catch(() => {
                onSyncAccountDataRef.current();
              })
              .finally(() => processingOrderIdsRef.current.delete(ord.id));
          } else {
            if (ord.side === 'buy') {
              setPortfolio((p) => ({
                ...p,
                spotBalances: {
                  ...p.spotBalances,
                  [baseAsset]: (p.spotBalances?.[baseAsset] || 0) + ord.amount,
                },
              }));
            } else {
              setPortfolio((p) => ({
                ...p,
                spotBalances: {
                  ...p.spotBalances,
                  USDT: (p.spotBalances?.USDT || 0) + ord.amount * execPrice,
                },
              }));
            }

            const resolveSpotFill = async () => {
              const pendingOrdPromise = pendingOrderIdMapRef.current.get(ord.id);
              const targetOrderId = pendingOrdPromise ? (await pendingOrdPromise) || ord.id : ord.id;
              const res = await api.fillOrder(targetOrderId, execPrice);
              if (res?.portfolio) setPortfolio(res.portfolio);
            };

            resolveSpotFill()
              .catch(() => {
                onSyncAccountDataRef.current();
              })
              .finally(() => processingOrderIdsRef.current.delete(ord.id));
          }

          setOrderHistory((hist) => [
            {
              ...ord,
              id: `hist-fill-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
              filled: ord.amount,
              status: 'filled',
              createdAt: new Date().toLocaleTimeString(),
            },
            ...hist,
          ]);
        }

        if (filledIds.size > 0) {
          setOrders((prev) => prev.filter((o) => !filledIds.has(o.id)));
        }
      }

      // 2. Evaluate Futures Positions Mark Price, PnL, Milestones, Warnings & Auto-Close
      const currentPositions = positionsRef.current;
      if (currentPositions.length > 0) {
        const closedIds = new Set<string>();
        const updatedMap = new Map<string, Position>();

        for (const pos of currentPositions) {
          const livePrice = priceMap[pos.symbol];
          if (!livePrice || livePrice <= 0) continue;

          const priceDiff = livePrice - pos.entryPrice;
          const rawPnl = pos.side === 'long' ? priceDiff * pos.size : -priceDiff * pos.size;
          const pnl = Number(rawPnl.toFixed(2));
          const pnlPercentage = pos.margin > 0 ? Number(((pnl / pos.margin) * 100).toFixed(2)) : 0;

          const isLiquidated =
            (pos.side === 'long' && livePrice <= pos.liquidationPrice) ||
            (pos.side === 'short' && livePrice >= pos.liquidationPrice);

          const isTakeProfit = pos.takeProfit
            ? (pos.side === 'long' && livePrice >= pos.takeProfit) ||
              (pos.side === 'short' && livePrice <= pos.takeProfit)
            : false;

          const isStopLoss = pos.stopLoss
            ? (pos.side === 'long' && livePrice <= pos.stopLoss) ||
              (pos.side === 'short' && livePrice >= pos.stopLoss)
            : false;

          if (
            (isLiquidated || isTakeProfit || isStopLoss) &&
            !processingPositionIdsRef.current.has(pos.id)
          ) {
            closedIds.add(pos.id);
            positionAlertStateRef.current.delete(pos.id);
            processingPositionIdsRef.current.add(pos.id);

            const closeReason = isLiquidated
              ? 'LIQUIDATION'
              : isTakeProfit
              ? 'TAKE PROFIT'
              : 'STOP LOSS';
            const apiReason: 'liquidation' | 'tp' | 'sl' = isLiquidated
              ? 'liquidation'
              : isTakeProfit
              ? 'tp'
              : 'sl';
            const returnFunds = isLiquidated ? 0 : Math.max(0, pos.margin + pnl);

            if (isLiquidated) {
              soundFx.playCriticalLiquidation();
            } else {
              soundFx.playOrderFilled();
            }

            setPortfolio((p) => ({ ...p, usdtBalance: (p.usdtBalance || 0) + returnFunds }));
            setOrderHistory((hist) => [
              {
                id: `hist-auto-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
                symbol: pos.symbol,
                type: 'market',
                side: pos.side === 'long' ? 'buy' : 'sell',
                mode: 'futures',
                positionSide: pos.side,
                leverage: pos.leverage,
                price: livePrice,
                amount: pos.size,
                filled: pos.size,
                pnl,
                pnlPercentage,
                status: 'closed',
                createdAt: new Date().toLocaleTimeString(),
              },
              ...hist,
            ]);

            addNotification(
              isLiquidated ? 'error' : isTakeProfit ? 'success' : 'warning',
              `Position Closed (${closeReason})`,
              `${pos.symbol} ${pos.side.toUpperCase()} closed at $${livePrice.toFixed(2)} | PnL: ${pnl >= 0 ? '+' : ''}$${pnl.toFixed(2)}`,
              isLiquidated ? 'liquidation' : 'trade',
              pos.symbol,
              isLiquidated ? 10000 : undefined
            );

            const resolveAndClose = async () => {
              const pendingPosPromise = pendingPositionIdMapRef.current.get(pos.id);
              const targetPosId = pendingPosPromise ? (await pendingPosPromise) || pos.id : pos.id;
              const res = await api.closePosition(targetPosId, livePrice, pnl, apiReason);
              if (res?.portfolio) setPortfolio(res.portfolio);
            };

            resolveAndClose()
              .catch(() => {
                onSyncAccountDataRef.current();
              })
              .finally(() => processingPositionIdsRef.current.delete(pos.id));
          } else if (!closedIds.has(pos.id)) {
            updatedMap.set(pos.id, {
              ...pos,
              markPrice: livePrice,
              pnl,
              pnlPercentage,
            });

            let alertState = positionAlertStateRef.current.get(pos.id);
            if (!alertState) {
              alertState = {
                firedProfit: new Set<number>(),
                firedDrawdown: new Set<number>(),
                liqLevel: 0,
              };
              positionAlertStateRef.current.set(pos.id, alertState);
            }

            const pairPrecision =
              pairsRef.current.find((p) => p.symbol === pos.symbol)?.precision ?? 2;

            const profitMilestones = [25, 50, 100, 200, 500];
            for (const milestone of profitMilestones) {
              if (pnlPercentage < milestone - 10) {
                alertState.firedProfit.delete(milestone);
              }
            }
            let highestNewProfit: number | null = null;
            for (const milestone of profitMilestones) {
              if (pnlPercentage >= milestone && !alertState.firedProfit.has(milestone)) {
                alertState.firedProfit.add(milestone);
                highestNewProfit = milestone;
              }
            }
            if (highestNewProfit !== null) {
              soundFx.playProfitMilestone();
              addNotification(
                'success',
                `Profit Milestone (+${highestNewProfit}% ROI)`,
                `${pos.symbol} ${pos.side.toUpperCase()} (${pos.leverage}x) reached +${pnlPercentage.toFixed(2)}% ROI (+$${pnl.toFixed(2)}) @ $${livePrice.toFixed(pairPrecision)}`,
                'trade',
                pos.symbol
              );
            }

            const distToLiqPct =
              pos.liquidationPrice > 0 && livePrice > 0
                ? Math.max(
                    0,
                    pos.side === 'long'
                      ? ((livePrice - pos.liquidationPrice) / livePrice) * 100
                      : ((pos.liquidationPrice - livePrice) / livePrice) * 100
                  )
                : null;

            const isCriticalLiq =
              pnlPercentage <= -80 ||
              (pos.leverage <= 10 && distToLiqPct !== null && distToLiqPct <= 1.5);
            const isWarningLiq =
              !isCriticalLiq &&
              (pnlPercentage <= -60 ||
                (pos.leverage <= 10 && distToLiqPct !== null && distToLiqPct <= 3.5));

            if (
              alertState.liqLevel === 2 &&
              pnlPercentage > -70 &&
              (pos.leverage > 10 || distToLiqPct === null || distToLiqPct > 2.2)
            ) {
              alertState.liqLevel = isWarningLiq ? 1 : 0;
            }
            if (
              alertState.liqLevel === 1 &&
              pnlPercentage > -50 &&
              (pos.leverage > 10 || distToLiqPct === null || distToLiqPct > 4.5)
            ) {
              alertState.liqLevel = 0;
            }

            if (isCriticalLiq && alertState.liqLevel < 2) {
              alertState.liqLevel = 2;
              alertState.firedDrawdown.add(-25);
              alertState.firedDrawdown.add(-45);
              soundFx.playCriticalLiquidation();
              const distText =
                distToLiqPct !== null
                  ? `${distToLiqPct.toFixed(2)}% from Liq ($${pos.liquidationPrice.toFixed(pairPrecision)})`
                  : `Liq: $${pos.liquidationPrice.toFixed(pairPrecision)}`;
              addNotification(
                'error',
                'Critical Liquidation Alert',
                `${pos.symbol} ${pos.side.toUpperCase()} (${pos.leverage}x) at ${pnlPercentage.toFixed(2)}% ROI — ${distText}`,
                'liquidation',
                pos.symbol,
                10000
              );
            } else if (isWarningLiq && alertState.liqLevel === 0) {
              alertState.liqLevel = 1;
              alertState.firedDrawdown.add(-25);
              alertState.firedDrawdown.add(-45);
              soundFx.playWarningAlert();
              const distText =
                distToLiqPct !== null
                  ? `${distToLiqPct.toFixed(2)}% from Liq ($${pos.liquidationPrice.toFixed(pairPrecision)})`
                  : `Liq: $${pos.liquidationPrice.toFixed(pairPrecision)}`;
              addNotification(
                'warning',
                'Liquidation Warning',
                `${pos.symbol} ${pos.side.toUpperCase()} (${pos.leverage}x) at ${pnlPercentage.toFixed(2)}% ROI — ${distText}`,
                'liquidation',
                pos.symbol,
                8000
              );
            } else {
              if (pnlPercentage > -15) alertState.firedDrawdown.delete(-25);
              if (pnlPercentage > -35) alertState.firedDrawdown.delete(-45);

              if (!isCriticalLiq && !isWarningLiq) {
                let newlyCrossedDd: number | null = null;
                if (pnlPercentage <= -45 && !alertState.firedDrawdown.has(-45)) {
                  alertState.firedDrawdown.add(-25);
                  alertState.firedDrawdown.add(-45);
                  newlyCrossedDd = -45;
                } else if (pnlPercentage <= -25 && !alertState.firedDrawdown.has(-25)) {
                  alertState.firedDrawdown.add(-25);
                  newlyCrossedDd = -25;
                }
                if (newlyCrossedDd !== null) {
                  soundFx.playWarningAlert();
                  addNotification(
                    'warning',
                    `Drawdown Warning (${newlyCrossedDd}% ROI)`,
                    `${pos.symbol} ${pos.side.toUpperCase()} (${pos.leverage}x) reached ${pnlPercentage.toFixed(2)}% ROI (-$${Math.abs(pnl).toFixed(2)}). Manage margin risk.`,
                    'trade',
                    pos.symbol,
                    6000
                  );
                }
              }
            }
          }
        }

        const activeIds = new Set(currentPositions.map((p) => p.id));
        for (const trackedId of positionAlertStateRef.current.keys()) {
          if (!activeIds.has(trackedId) || closedIds.has(trackedId)) {
            positionAlertStateRef.current.delete(trackedId);
          }
        }

        if (closedIds.size > 0 || updatedMap.size > 0) {
          setPositions((prev) =>
            prev
              .filter((pos) => !closedIds.has(pos.id))
              .map((pos) => updatedMap.get(pos.id) || pos)
          );
        }
      }

      // 3. Evaluate Active Price Alerts across ALL live pairs
      const currentAlerts = priceAlertsRef.current;
      if (currentAlerts.length > 0) {
        const newlyTriggered: string[] = [];
        for (const alert of currentAlerts) {
          if (!alert.active || alert.triggered || triggeredAlertIdsRef.current.has(alert.id))
            continue;
          const livePrice = priceMap[alert.symbol];
          if (!livePrice || livePrice <= 0) continue;

          const isMet =
            (alert.condition === 'above' && livePrice >= alert.targetPrice) ||
            (alert.condition === 'below' && livePrice <= alert.targetPrice);

          if (isMet) {
            newlyTriggered.push(alert.id);
            triggeredAlertIdsRef.current.add(alert.id);
            soundFx.playOrderFilled();
            addNotification(
              'success',
              `Price Alert Triggered! (${alert.symbol})`,
              `${alert.symbol} reached $${livePrice.toLocaleString(undefined, { maximumFractionDigits: 4 })} (Target: ${alert.condition} $${alert.targetPrice.toLocaleString(undefined, { maximumFractionDigits: 4 })})`,
              'alert',
              alert.symbol
            );
            if (isAuthenticatedRef.current || authStorage.getToken()) {
              api.updatePriceAlert(alert.id, { active: false, triggered: true }).catch(() => {});
            }
          }
        }

        if (newlyTriggered.length > 0) {
          setPriceAlerts((prev) =>
            prev.map((a) =>
              newlyTriggered.includes(a.id) ? { ...a, triggered: true, active: false } : a
            )
          );
        }
      }
    },
    [addNotification, pairsRef, priceAlertsRef, setPriceAlerts, triggeredAlertIdsRef, isAuthenticatedRef]
  );

  const handleSubmitOrder = useCallback(
    (orderData: PendingOrderData, skipBalanceCheck: boolean = false) => {
      if (!skipBalanceCheck && (isTransferModalOpen || insufficientFundsModal.isOpen)) return;
      const orderSymbol = orderData.symbol || activePair?.symbol;
      const targetPair = pairs.find((p) => p.symbol === orderSymbol) || activePair;
      if (!targetPair) {
        addNotification('error', 'Market Not Ready', 'Live market prices are still loading.');
        return;
      }

      const targetBase = targetPair.baseAsset;
      const targetLivePrice = targetPair.price;
      const targetPrecision = targetPair.precision;

      const effectiveOrderPrice = orderData.type === 'market' ? targetLivePrice : orderData.price;
      const notional = effectiveOrderPrice * orderData.amount;
      const requiredMargin =
        orderData.mode === 'spot' ? notional : notional / (orderData.leverage || 10);

      if (!skipBalanceCheck) {
        if (orderData.mode === 'spot') {
          if (orderData.side === 'buy') {
            const availableSpotUSDT = portfolio.spotBalances?.USDT || 0;
            if (availableSpotUSDT < notional) {
              const deficit = notional - availableSpotUSDT;
              addNotification(
                'warning',
                'Insufficient Spot Balance',
                `Required: $${notional.toFixed(2)} USDT. Available: $${availableSpotUSDT.toFixed(2)} USDT. Please transfer funds.`
              );
              setPendingOrder({ ...orderData, symbol: targetPair.symbol });
              setInsufficientFundsModal({
                isOpen: true,
                requiredAmount: notional,
                currentBalance: availableSpotUSDT,
                deficit,
                targetAccount: 'spot',
                symbol: targetPair.symbol,
              });
              return;
            }
          } else {
            const availableBaseAsset = portfolio.spotBalances?.[targetBase] || 0;
            if (availableBaseAsset < orderData.amount) {
              addNotification(
                'error',
                'Insufficient Base Asset',
                `You do not have enough ${targetBase} to sell. Available: ${availableBaseAsset.toFixed(4)}, Required: ${orderData.amount.toFixed(4)}.`
              );
              return;
            }
          }
        } else if (orderData.mode === 'futures') {
          const availableFuturesUSDT = portfolio.usdtBalance || 0;
          if (availableFuturesUSDT < requiredMargin) {
            const deficit = requiredMargin - availableFuturesUSDT;
            addNotification(
              'warning',
              'Insufficient Margin Balance',
              `Required Margin: $${requiredMargin.toFixed(2)} USDT. Available: $${availableFuturesUSDT.toFixed(2)} USDT. Please transfer funds.`
            );
            setPendingOrder({ ...orderData, symbol: targetPair.symbol });
            setInsufficientFundsModal({
              isOpen: true,
              requiredAmount: requiredMargin,
              currentBalance: availableFuturesUSDT,
              deficit,
              targetAccount: 'futures',
              symbol: targetPair.symbol,
            });
            return;
          }
        }
      }

      const persistFuturesPosition = (
        tempPosId: string,
        tempHistId: string,
        execPrice: number,
        marginVal: number,
        posSide: 'long' | 'short',
        liqPrice: number
      ) => {
        const promise = api
          .openPosition({
            symbol: targetPair.symbol,
            side: posSide,
            entryPrice: execPrice,
            size: orderData.amount,
            leverage: orderData.leverage,
            margin: marginVal,
            marginType: orderData.marginMode,
            orderType: orderData.type,
            stopLoss: orderData.stopLoss,
            takeProfit: orderData.takeProfit,
            liquidationPrice: liqPrice,
          })
          .then((res) => {
            if (res?.portfolio) setPortfolio(res.portfolio);
            if (res?.positionId) {
              setPositions((prev) =>
                prev.map((p) => (p.id === tempPosId ? { ...p, id: res.positionId } : p))
              );
            }
            if (res?.historyId) {
              setOrderHistory((prev) =>
                prev.map((h) => (h.id === tempHistId ? { ...h, id: res.historyId! } : h))
              );
            }
            pendingPositionIdMapRef.current.delete(tempPosId);
            return res?.positionId || null;
          })
          .catch((e) => {
            pendingPositionIdMapRef.current.delete(tempPosId);
            addNotification(
              'error',
              'Order Sync Failed',
              e?.message || 'Failed to persist position to database.'
            );
            onSyncAccountDataRef.current();
            return null;
          });

        pendingPositionIdMapRef.current.set(tempPosId, promise);
      };

      if (orderData.type === 'market') {
        if (orderData.mode === 'spot') {
          const tempHistId = `hist-spot-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          if (orderData.side === 'buy') {
            setPortfolio((p) => ({
              ...p,
              spotBalances: {
                ...p.spotBalances,
                USDT: Math.max(0, (p.spotBalances?.USDT || 0) - notional),
                [targetBase]: (p.spotBalances?.[targetBase] || 0) + orderData.amount,
              },
            }));
            addNotification(
              'success',
              'Spot Bought',
              `Bought ${orderData.amount} ${targetBase} for ${notional.toFixed(2)} USDT`,
              'trade',
              targetPair.symbol
            );
          } else {
            setPortfolio((p) => ({
              ...p,
              spotBalances: {
                ...p.spotBalances,
                USDT: (p.spotBalances?.USDT || 0) + notional,
                [targetBase]: Math.max(0, (p.spotBalances?.[targetBase] || 0) - orderData.amount),
              },
            }));
            addNotification(
              'success',
              'Spot Sold',
              `Sold ${orderData.amount} ${targetBase} for ${notional.toFixed(2)} USDT`,
              'trade',
              targetPair.symbol
            );
          }

          setOrderHistory((prev) => [
            {
              id: tempHistId,
              symbol: targetPair.symbol,
              type: 'market',
              side: orderData.side,
              mode: 'spot',
              price: targetLivePrice,
              amount: orderData.amount,
              filled: orderData.amount,
              status: 'filled',
              createdAt: new Date().toLocaleTimeString(),
              leverage: 1,
              marginMode: 'cross',
            },
            ...prev,
          ]);

          api
            .spotTrade(targetBase, orderData.side, orderData.amount, targetLivePrice)
            .then((res) => {
              if (res?.portfolio) setPortfolio(res.portfolio);
              if (res?.historyId) {
                setOrderHistory((prev) =>
                  prev.map((h) => (h.id === tempHistId ? { ...h, id: res.historyId! } : h))
                );
              }
            })
            .catch((e) => {
              addNotification(
                'error',
                'Spot Trade Failed',
                e?.message || 'Failed to save spot trade to database.'
              );
              onSyncAccountDataRef.current();
            });
        } else if (orderData.mode === 'futures') {
          const posSide = orderData.side === 'buy' ? 'long' : 'short';
          const liqPrice = calculateLiquidationPrice(targetLivePrice, posSide, orderData.leverage);
          const tempPosId = `pos-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          const tempHistId = `hist-open-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

          const newPos: Position = {
            id: tempPosId,
            symbol: targetPair.symbol,
            side: posSide,
            leverage: orderData.leverage,
            entryPrice: targetLivePrice,
            markPrice: targetLivePrice,
            size: orderData.amount,
            margin: requiredMargin,
            marginMode: orderData.marginMode,
            pnl: 0,
            pnlPercentage: 0,
            liquidationPrice: liqPrice,
            takeProfit: orderData.takeProfit,
            stopLoss: orderData.stopLoss,
            createdAt: new Date().toLocaleTimeString(),
          };

          setPortfolio((p) => ({
            ...p,
            usdtBalance: Math.max(0, (p.usdtBalance || 0) - requiredMargin),
          }));
          setPositions((prev) => [newPos, ...prev]);
          setOrderHistory((prev) => [
            {
              id: tempHistId,
              symbol: targetPair.symbol,
              type: 'market',
              side: orderData.side,
              positionSide: posSide,
              mode: 'futures',
              price: targetLivePrice,
              amount: orderData.amount,
              filled: orderData.amount,
              status: 'filled',
              createdAt: new Date().toLocaleTimeString(),
              leverage: orderData.leverage,
              marginMode: orderData.marginMode,
            },
            ...prev,
          ]);

          persistFuturesPosition(
            tempPosId,
            tempHistId,
            targetLivePrice,
            requiredMargin,
            posSide,
            liqPrice
          );

          addNotification(
            'success',
            `Futures ${orderData.side === 'buy' ? 'LONG' : 'SHORT'} Opened`,
            `${orderData.leverage}x ${targetPair.symbol} position size ${orderData.amount} @ $${targetLivePrice.toFixed(targetPrecision)}`,
            'trade',
            targetPair.symbol
          );
        }
      } else {
        const triggersImmediately =
          (orderData.side === 'buy' && orderData.price >= targetLivePrice) ||
          (orderData.side === 'sell' && orderData.price <= targetLivePrice);

        if (triggersImmediately) {
          soundFx.playOrderFilled();
          const execPrice = targetLivePrice;
          const execNotional = execPrice * orderData.amount;
          const execMargin =
            orderData.mode === 'spot' ? execNotional : execNotional / (orderData.leverage || 10);

          if (orderData.mode === 'spot') {
            const tempHistId = `hist-limit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            if (orderData.side === 'buy') {
              setPortfolio((p) => ({
                ...p,
                spotBalances: {
                  ...p.spotBalances,
                  USDT: Math.max(0, (p.spotBalances?.USDT || 0) - execNotional),
                  [targetBase]: (p.spotBalances?.[targetBase] || 0) + orderData.amount,
                },
              }));
              addNotification(
                'success',
                'Limit Order Executed',
                `Limit Buy ${orderData.amount} ${targetBase} filled immediately @ $${execPrice.toFixed(targetPrecision)}`,
                'trade',
                targetPair.symbol
              );
            } else {
              setPortfolio((p) => ({
                ...p,
                spotBalances: {
                  ...p.spotBalances,
                  USDT: (p.spotBalances?.USDT || 0) + execNotional,
                  [targetBase]: Math.max(0, (p.spotBalances?.[targetBase] || 0) - orderData.amount),
                },
              }));
              addNotification(
                'success',
                'Limit Order Executed',
                `Limit Sell ${orderData.amount} ${targetBase} filled immediately @ $${execPrice.toFixed(targetPrecision)}`,
                'trade',
                targetPair.symbol
              );
            }

            setOrderHistory((prev) => [
              {
                id: tempHistId,
                symbol: targetPair.symbol,
                type: orderData.type,
                side: orderData.side,
                mode: 'spot',
                price: execPrice,
                amount: orderData.amount,
                filled: orderData.amount,
                status: 'filled',
                createdAt: new Date().toLocaleTimeString(),
                leverage: 1,
                marginMode: 'cross',
              },
              ...prev,
            ]);

            api
              .spotTrade(targetBase, orderData.side, orderData.amount, execPrice)
              .then((res) => {
                if (res?.portfolio) setPortfolio(res.portfolio);
                if (res?.historyId) {
                  setOrderHistory((prev) =>
                    prev.map((h) => (h.id === tempHistId ? { ...h, id: res.historyId! } : h))
                  );
                }
              })
              .catch((e) => {
                addNotification(
                  'error',
                  'Spot Limit Sync Failed',
                  e?.message || 'Failed to save trade to database.'
                );
                onSyncAccountDataRef.current();
              });
          } else if (orderData.mode === 'futures') {
            const posSide = orderData.side === 'buy' ? 'long' : 'short';
            const liqPrice = calculateLiquidationPrice(execPrice, posSide, orderData.leverage);
            const tempPosId = `pos-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
            const tempHistId = `hist-limit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

            const newPos: Position = {
              id: tempPosId,
              symbol: targetPair.symbol,
              side: posSide,
              leverage: orderData.leverage,
              entryPrice: execPrice,
              markPrice: execPrice,
              size: orderData.amount,
              margin: execMargin,
              marginMode: orderData.marginMode,
              pnl: 0,
              pnlPercentage: 0,
              liquidationPrice: liqPrice,
              takeProfit: orderData.takeProfit,
              stopLoss: orderData.stopLoss,
              createdAt: new Date().toLocaleTimeString(),
            };

            setPortfolio((p) => ({
              ...p,
              usdtBalance: Math.max(0, (p.usdtBalance || 0) - execMargin),
            }));
            setPositions((prev) => [newPos, ...prev]);
            setOrderHistory((prev) => [
              {
                id: tempHistId,
                symbol: targetPair.symbol,
                type: orderData.type,
                side: orderData.side,
                positionSide: posSide,
                mode: 'futures',
                price: execPrice,
                amount: orderData.amount,
                filled: orderData.amount,
                status: 'filled',
                createdAt: new Date().toLocaleTimeString(),
                leverage: orderData.leverage,
                marginMode: orderData.marginMode,
              },
              ...prev,
            ]);

            persistFuturesPosition(tempPosId, tempHistId, execPrice, execMargin, posSide, liqPrice);

            addNotification(
              'success',
              `Futures Limit ${orderData.side === 'buy' ? 'LONG' : 'SHORT'} Filled`,
              `${orderData.leverage}x ${targetPair.symbol} position size ${orderData.amount} @ $${execPrice.toFixed(targetPrecision)}`,
              'trade',
              targetPair.symbol
            );
          }
        } else {
          if (orderData.mode === 'spot') {
            if (orderData.side === 'buy') {
              setPortfolio((p) => ({
                ...p,
                spotBalances: {
                  ...p.spotBalances,
                  USDT: Math.max(0, (p.spotBalances?.USDT || 0) - notional),
                },
              }));
            } else {
              setPortfolio((p) => ({
                ...p,
                spotBalances: {
                  ...p.spotBalances,
                  [targetBase]: Math.max(0, (p.spotBalances?.[targetBase] || 0) - orderData.amount),
                },
              }));
            }
          } else if (orderData.mode === 'futures') {
            setPortfolio((p) => ({
              ...p,
              usdtBalance: Math.max(0, (p.usdtBalance || 0) - requiredMargin),
            }));
          }

          const tempOrderId = `ord-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
          const newOrder: Order = {
            id: tempOrderId,
            symbol: targetPair.symbol,
            type: orderData.type,
            side: orderData.side,
            mode: orderData.mode,
            price: orderData.price,
            amount: orderData.amount,
            filled: 0,
            status: 'open',
            createdAt: new Date().toLocaleTimeString(),
            leverage: orderData.leverage,
            marginMode: orderData.marginMode,
            takeProfit: orderData.takeProfit,
            stopLoss: orderData.stopLoss,
          };

          setOrders((prev) => [newOrder, ...prev]);

          const orderPromise = api
            .createOrder({
              symbol: targetPair.symbol,
              side: orderData.side,
              type: orderData.type,
              mode: orderData.mode,
              marginMode: orderData.marginMode,
              leverage: orderData.leverage,
              price: orderData.price,
              amount: orderData.amount,
              takeProfit: orderData.takeProfit,
              stopLoss: orderData.stopLoss,
            })
            .then((res) => {
              if (res?.portfolio) setPortfolio(res.portfolio);
              if (res?.orderId) {
                setOrders((prev) =>
                  prev.map((o) => (o.id === tempOrderId ? { ...o, id: res.orderId } : o))
                );
              }
              pendingOrderIdMapRef.current.delete(tempOrderId);
              return res?.orderId || null;
            })
            .catch((e) => {
              pendingOrderIdMapRef.current.delete(tempOrderId);
              addNotification(
                'error',
                'Limit Order Failed',
                e?.message || 'Failed to create order in database.'
              );
              onSyncAccountDataRef.current();
              return null;
            });

          pendingOrderIdMapRef.current.set(tempOrderId, orderPromise);

          addNotification(
            'info',
            'Limit Order Placed',
            `${orderData.side.toUpperCase()} ${orderData.amount} ${targetBase} at $${orderData.price.toFixed(targetPrecision)} (Funds locked)`,
            'trade',
            targetPair.symbol
          );
        }
      }

      onOrderExecutedNavigate(orderData.mode);
    },
    [
      activePair,
      pairs,
      portfolio,
      isTransferModalOpen,
      insufficientFundsModal.isOpen,
      addNotification,
      onOrderExecutedNavigate,
    ]
  );

  const handleClosePosition = useCallback(
    async (positionId: string) => {
      const pos = positionsRef.current.find((p) => p.id === positionId);
      if (!pos) return;

      const liveMarkPrice =
        pairsRef.current.find((p) => p.symbol === pos.symbol)?.price ||
        pos.markPrice ||
        pos.entryPrice;
      const priceDiff = liveMarkPrice - pos.entryPrice;
      const rawPnl = pos.side === 'long' ? priceDiff * pos.size : -priceDiff * pos.size;
      const finalPnl = Number(rawPnl.toFixed(2));
      const finalPnlPct = pos.margin > 0 ? Number(((finalPnl / pos.margin) * 100).toFixed(2)) : 0;

      const returnFunds = Math.max(0, pos.margin + finalPnl);
      positionAlertStateRef.current.delete(positionId);
      setPortfolio((p) => ({ ...p, usdtBalance: (p.usdtBalance || 0) + returnFunds }));
      setPositions((prev) => prev.filter((p) => p.id !== positionId));

      const tempHistId = `hist-close-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      setOrderHistory((hist) => [
        {
          id: tempHistId,
          symbol: pos.symbol,
          type: 'market',
          side: pos.side === 'long' ? 'buy' : 'sell',
          mode: 'futures',
          positionSide: pos.side,
          leverage: pos.leverage,
          price: liveMarkPrice,
          amount: pos.size,
          filled: pos.size,
          pnl: finalPnl,
          pnlPercentage: finalPnlPct,
          status: 'closed',
          createdAt: new Date().toLocaleTimeString(),
        },
        ...hist,
      ]);

      addNotification(
        finalPnl >= 0 ? 'success' : 'warning',
        'Position Closed',
        `Closed ${pos.side.toUpperCase()} ${pos.symbol} with PnL: ${finalPnl >= 0 ? '+' : ''}$${finalPnl.toFixed(2)} (${finalPnlPct.toFixed(2)}%)`,
        'trade',
        pos.symbol
      );

      try {
        const pendingPromise = pendingPositionIdMapRef.current.get(positionId);
        const targetPosId = pendingPromise ? (await pendingPromise) || positionId : positionId;
        const res = await api.closePosition(targetPosId, liveMarkPrice, finalPnl, 'manual');
        if (res?.portfolio) setPortfolio(res.portfolio);
        if (res?.historyId) {
          setOrderHistory((prev) =>
            prev.map((h) => (h.id === tempHistId ? { ...h, id: res.historyId! } : h))
          );
        }
      } catch (e: any) {
        addNotification(
          'error',
          'Close Sync Error',
          e?.message || 'Failed to sync position close with database.'
        );
        onSyncAccountDataRef.current();
      }
    },
    [addNotification, pairsRef]
  );

  const handleReversePosition = useCallback(
    async (pos: Position) => {
      const targetPair = pairsRef.current.find((p) => p.symbol === pos.symbol);
      const livePrice = targetPair?.price || pos.markPrice || pos.entryPrice;
      const priceDiff = livePrice - pos.entryPrice;
      const rawPnl = pos.side === 'long' ? priceDiff * pos.size : -priceDiff * pos.size;
      const finalPnl = Number(rawPnl.toFixed(2));
      const returnFunds = Math.max(0, pos.margin + finalPnl);

      const nextSide: OrderSide = pos.side === 'long' ? 'sell' : 'buy';
      const nextPosSide = nextSide === 'buy' ? 'long' : 'short';
      const nextRequiredMargin = (livePrice * pos.size) / (pos.leverage || 10);
      const availableAfterClose = (portfolio.usdtBalance || 0) + returnFunds;

      await handleClosePosition(pos.id);

      if (availableAfterClose < nextRequiredMargin) {
        addNotification(
          'warning',
          'Switch Reached Margin Limit',
          `Closed ${pos.symbol}, but insufficient USDT margin ($${availableAfterClose.toFixed(2)}) to open reverse ${nextPosSide.toUpperCase()}.`,
          'trade',
          pos.symbol
        );
        return;
      }

      const liqPrice = calculateLiquidationPrice(livePrice, nextPosSide, pos.leverage);
      const tempPosId = `pos-rev-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const tempHistId = `hist-rev-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;

      const reversedPos: Position = {
        id: tempPosId,
        symbol: pos.symbol,
        side: nextPosSide,
        leverage: pos.leverage,
        entryPrice: livePrice,
        markPrice: livePrice,
        size: pos.size,
        margin: nextRequiredMargin,
        marginMode: pos.marginMode,
        pnl: 0,
        pnlPercentage: 0,
        liquidationPrice: liqPrice,
        createdAt: new Date().toLocaleTimeString(),
      };

      setPortfolio((p) => ({
        ...p,
        usdtBalance: Math.max(0, (p.usdtBalance || 0) - nextRequiredMargin),
      }));
      setPositions((prev) => [reversedPos, ...prev]);
      setOrderHistory((prev) => [
        {
          id: tempHistId,
          symbol: pos.symbol,
          type: 'market',
          side: nextSide,
          positionSide: nextPosSide,
          mode: 'futures',
          price: livePrice,
          amount: pos.size,
          filled: pos.size,
          status: 'filled',
          createdAt: new Date().toLocaleTimeString(),
          leverage: pos.leverage,
          marginMode: pos.marginMode,
        },
        ...prev,
      ]);

      const revPromise = api
        .openPosition({
          symbol: pos.symbol,
          side: nextPosSide,
          entryPrice: livePrice,
          size: pos.size,
          leverage: pos.leverage,
          margin: nextRequiredMargin,
          marginType: pos.marginMode,
          orderType: 'market',
          liquidationPrice: liqPrice,
        })
        .then((res) => {
          if (res?.portfolio) setPortfolio(res.portfolio);
          if (res?.positionId) {
            setPositions((prev) =>
              prev.map((p) => (p.id === tempPosId ? { ...p, id: res.positionId } : p))
            );
          }
          if (res?.historyId) {
            setOrderHistory((prev) =>
              prev.map((h) => (h.id === tempHistId ? { ...h, id: res.historyId! } : h))
            );
          }
          pendingPositionIdMapRef.current.delete(tempPosId);
          return res?.positionId || null;
        })
        .catch((e) => {
          pendingPositionIdMapRef.current.delete(tempPosId);
          addNotification(
            'error',
            'Reverse Position Failed',
            e?.message || 'Failed to open reverse position.'
          );
          onSyncAccountDataRef.current();
          return null;
        });

      pendingPositionIdMapRef.current.set(tempPosId, revPromise);

      soundFx.playOrderFilled();
      addNotification(
        'success',
        `Switched to ${nextPosSide.toUpperCase()}`,
        `Reversed ${pos.symbol} into ${pos.leverage}x ${nextPosSide.toUpperCase()} (${pos.size}) @ $${livePrice.toFixed(2)}`,
        'trade',
        pos.symbol
      );
    },
    [portfolio.usdtBalance, handleClosePosition, addNotification, pairsRef]
  );

  const handleCancelOrder = useCallback(
    async (orderId: string) => {
      const ord = ordersRef.current.find((o) => o.id === orderId);
      if (!ord) return;

      const notional = ord.price * ord.amount;
      if (ord.mode === 'spot') {
        if (ord.side === 'buy') {
          setPortfolio((p) => ({
            ...p,
            spotBalances: {
              ...p.spotBalances,
              USDT: (p.spotBalances?.USDT || 0) + notional,
            },
          }));
        } else {
          const baseAsset = ord.symbol.split('/')[0].replace(/USDT$/i, '');
          setPortfolio((p) => ({
            ...p,
            spotBalances: {
              ...p.spotBalances,
              [baseAsset]: (p.spotBalances?.[baseAsset] || 0) + ord.amount,
            },
          }));
        }
      } else if (ord.mode === 'futures') {
        const margin = notional / (ord.leverage || 10);
        setPortfolio((p) => ({
          ...p,
          usdtBalance: (p.usdtBalance || 0) + margin,
        }));
      }

      const tempHistId = `hist-cancel-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      setOrders((prev) => prev.filter((o) => o.id !== orderId));
      setOrderHistory((prev) => [
        { ...ord, id: tempHistId, status: 'cancelled', createdAt: new Date().toLocaleTimeString() },
        ...prev,
      ]);

      addNotification(
        'info',
        'Order Cancelled',
        `Cancelled ${ord.side.toUpperCase()} order for ${ord.symbol}. Funds unlocked.`,
        'trade',
        ord.symbol
      );

      try {
        const pendingPromise = pendingOrderIdMapRef.current.get(orderId);
        const targetOrderId = pendingPromise ? (await pendingPromise) || orderId : orderId;
        const res = await api.cancelOrder(targetOrderId);
        if (res?.portfolio) setPortfolio(res.portfolio);
        if (res?.historyId) {
          setOrderHistory((prev) =>
            prev.map((h) => (h.id === tempHistId ? { ...h, id: res.historyId! } : h))
          );
        }
      } catch (e: any) {
        addNotification(
          'error',
          'Cancel Sync Error',
          e?.message || 'Failed to sync order cancellation.'
        );
        onSyncAccountDataRef.current();
      }
    },
    [addNotification]
  );

  const handleResetBalance = useCallback(
    (amount: number = 10) => {
      positionAlertStateRef.current.clear();
      setPositions([]);
      setOrders([]);
      setPortfolio({
        usdtBalance: 0,
        fundingUsdt: amount,
        copyUsdt: 0,
        earnUsdt: 0,
        spotBalances: { USDT: 0, BTC: 0, ETH: 0, SOL: 0 },
      });

      api
        .resetPortfolio(amount)
        .then((res) => {
          if (res?.portfolio) setPortfolio(res.portfolio);
        })
        .catch((e) => {
          addNotification(
            'error',
            'Reset Failed',
            e?.message || 'Failed to reset portfolio in database.'
          );
          onSyncAccountDataRef.current();
        });

      addNotification(
        'success',
        'Faucet Reset',
        `All opened positions closed. All accounts and spot crypto reset to 0, and Funding Account refilled to $${amount.toLocaleString()} USDT.`
      );
    },
    [addNotification]
  );

  const handleDepositUsdt = useCallback(
    (account: 'futures' | 'spot' | 'funding', amount: number) => {
      if (!Number.isFinite(amount) || amount <= 0) return;

      setPortfolio((prev) => {
        const next = { ...prev, spotBalances: { ...(prev.spotBalances || {}) } };
        if (account === 'futures') {
          next.usdtBalance = (next.usdtBalance || 0) + amount;
        } else if (account === 'spot') {
          next.spotBalances.USDT = (next.spotBalances.USDT || 0) + amount;
        } else {
          next.fundingUsdt = (next.fundingUsdt || 0) + amount;
        }
        return next;
      });

      api
        .refillFaucet(account, amount)
        .then((res) => {
          if (res?.portfolio) setPortfolio(res.portfolio);
        })
        .catch((e) => {
          addNotification(
            'error',
            'Deposit Failed',
            e?.message || 'Failed to deposit testnet USDT.'
          );
          onSyncAccountDataRef.current();
        });

      addNotification(
        'success',
        'Testnet Deposit Added',
        `Added +$${amount.toLocaleString()} USDT to ${account.toUpperCase()} account`
      );
    },
    [addNotification]
  );

  const handleClaimCrypto = useCallback(
    (asset: string, amount: number) => {
      setPortfolio((p) => ({
        ...p,
        spotBalances: {
          ...p.spotBalances,
          [asset]: (p.spotBalances?.[asset] || 0) + amount,
        },
      }));

      api
        .claimCrypto(asset, amount)
        .then((res) => {
          if (res?.portfolio) setPortfolio(res.portfolio);
        })
        .catch((e) => {
          addNotification(
            'error',
            'Faucet Failed',
            e?.message || 'Failed to claim asset in database.'
          );
          onSyncAccountDataRef.current();
        });

      addNotification('success', 'Testnet Coin Claimed', `Claimed +${amount} ${asset} to Spot wallet`);
    },
    [addNotification]
  );

  const handleTransferAsset = useCallback(
    (fromAcc: string, toAcc: string, asset: string, amount: number) => {
      if (fromAcc === toAcc || amount <= 0) return;

      setPortfolio((prev) => {
        const next = {
          ...prev,
          spotBalances: { ...(prev.spotBalances || {}) },
          fundingUsdt: prev.fundingUsdt ?? 0,
          copyUsdt: prev.copyUsdt ?? 0,
          earnUsdt: prev.earnUsdt ?? 0,
        };

        if (asset === 'USDT') {
          if (fromAcc === 'futures') next.usdtBalance = Math.max(0, next.usdtBalance - amount);
          else if (fromAcc === 'spot')
            next.spotBalances.USDT = Math.max(0, (next.spotBalances.USDT || 0) - amount);
          else if (fromAcc === 'funding') next.fundingUsdt = Math.max(0, next.fundingUsdt - amount);
          else if (fromAcc === 'copy') next.copyUsdt = Math.max(0, next.copyUsdt - amount);
          else if (fromAcc === 'earn') next.earnUsdt = Math.max(0, next.earnUsdt - amount);

          if (toAcc === 'futures') next.usdtBalance += amount;
          else if (toAcc === 'spot')
            next.spotBalances.USDT = (next.spotBalances.USDT || 0) + amount;
          else if (toAcc === 'funding') next.fundingUsdt += amount;
          else if (toAcc === 'copy') next.copyUsdt += amount;
          else if (toAcc === 'earn') next.earnUsdt += amount;
        }

        return next;
      });

      api
        .transfer({ asset, amount, fromAccount: fromAcc, toAccount: toAcc })
        .then((res) => {
          if (res?.portfolio) setPortfolio(res.portfolio);
        })
        .catch((e) => {
          addNotification(
            'error',
            'Transfer Failed',
            e?.message || 'Failed to record transfer in database.'
          );
          onSyncAccountDataRef.current();
        });

      soundFx.playOrderFilled();
      addNotification(
        'success',
        'Transfer Completed',
        `Transferred ${amount} ${asset} from ${fromAcc.toUpperCase()} to ${toAcc.toUpperCase()}`
      );
    },
    [addNotification]
  );

  const handleInsufficientTransferAndExecute = useCallback(
    (fromAcc: string, toAcc: string, asset: string, amount: number) => {
      handleTransferAsset(fromAcc, toAcc, asset, amount);

      if (pendingOrder) {
        const targetOrder = { ...pendingOrder };
        setPendingOrder(null);
        setInsufficientFundsModal((prev) => ({ ...prev, isOpen: false }));
        onCloseTradeModal();

        setTimeout(() => {
          handleSubmitOrder(targetOrder, true);
        }, 120);
      }
    },
    [handleTransferAsset, pendingOrder, handleSubmitOrder, onCloseTradeModal]
  );

  const handleInsufficientFaucetAndExecute = useCallback(
    (refillAmount: number) => {
      const targetAcc = insufficientFundsModal.targetAccount;
      if (targetAcc === 'futures' || targetAcc === 'spot' || targetAcc === 'funding') {
        handleDepositUsdt(targetAcc, refillAmount);
      }

      if (pendingOrder) {
        const targetOrder = { ...pendingOrder };
        setPendingOrder(null);
        setInsufficientFundsModal((prev) => ({ ...prev, isOpen: false }));
        onCloseTradeModal();

        setTimeout(() => {
          handleSubmitOrder(targetOrder, true);
        }, 120);
      }
    },
    [
      insufficientFundsModal.targetAccount,
      handleDepositUsdt,
      pendingOrder,
      handleSubmitOrder,
      onCloseTradeModal,
    ]
  );

  return {
    portfolio,
    positions,
    orders,
    orderHistory,
    pendingOrder,
    insufficientFundsModal,
    setInsufficientFundsModal,
    hydrateTradingState,
    resetTradingState,
    clearPositionAlertHistory,
    evaluateMarketTriggers,
    handleSubmitOrder,
    handleClosePosition,
    handleReversePosition,
    handleCancelOrder,
    handleResetBalance,
    handleDepositUsdt,
    handleClaimCrypto,
    handleTransferAsset,
    handleInsufficientTransferAndExecute,
    handleInsufficientFaucetAndExecute,
  };
}
