import React, { useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { TradingPair, ChartTimeframe, TradingMode } from './types';
import { soundFx } from './utils/audio';
import { useErrorLogs } from './utils/errorLogger';

import { useNotificationsAndAlerts } from './hooks/useNotificationsAndAlerts';
import { useMarketFeed } from './hooks/useMarketFeed';
import { useTradingEngine } from './hooks/useTradingEngine';
import { useAuthSession } from './hooks/useAuthSession';

import { Header } from './components/Header';
import { TradingChart } from './components/TradingChart';
import { OrderBook } from './components/OrderBook';
import { PositionHistory } from './components/PositionHistory';
import { SpotWorkspacePanel } from './components/SpotWorkspacePanel';
import { SpotOrderForm } from './components/SpotOrderForm';
import { FuturesOrderForm } from './components/FuturesOrderForm';
import { BottomPanels } from './components/BottomPanels';
import { HomePage } from './components/HomePage';
import { MarketsPage } from './components/MarketsPage';
import { AssetsPage } from './components/AssetsPage';
import { PairSelectorModal } from './components/PairSelectorModal';
import { FaucetModal } from './components/FaucetModal';
import { TransferModal } from './components/TransferModal';
import { InsufficientFundsModal } from './components/InsufficientFundsModal';
import { TradeModal } from './components/TradeModal';
import { AiAnalystDrawer } from './components/AiAnalystDrawer';
import { PriceAlertsModal } from './components/PriceAlertsModal';
import { NotificationToast } from './components/NotificationToast';
import { LoginPage } from './components/LoginPage';
import { UserAuthModal } from './components/UserAuthModal';
import { NotificationDrawer } from './components/NotificationDrawer';
import { LogConsoleModal } from './components/LogConsoleModal';

export default function App() {
  const isAuthenticatedRef = useRef<boolean>(false);
  const evaluateTriggersBridgeRef = useRef<(priceMap: Record<string, number>) => void>(() => {});
  const loadAccountBridgeRef = useRef<() => Promise<void> | void>(() => {});

  const [timeframe, setTimeframe] = useState<ChartTimeframe>('1h');

  // UI Navigation & Modal State
  const [selectedBookPrice, setSelectedBookPrice] = useState<number | null>(null);
  const [activeDockTab, setActiveDockTab] = useState<'home' | 'markets' | 'futures' | 'trade' | 'assets'>('home');
  const [mobileTab, setMobileTab] = useState<'chart' | 'orderbook' | 'trades' | 'order'>('chart');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isPairModalOpen, setIsPairModalOpen] = useState(false);
  const [isTradeModalOpen, setIsTradeModalOpen] = useState(false);
  const [tradeModalDefaultMode, setTradeModalDefaultMode] = useState<TradingMode>('futures');
  const [isFaucetModalOpen, setIsFaucetModalOpen] = useState(false);
  const [isAiAnalystOpen, setIsAiAnalystOpen] = useState(false);
  const [isPriceAlertsModalOpen, setIsPriceAlertsModalOpen] = useState(false);
  const [isNotificationDrawerOpen, setIsNotificationDrawerOpen] = useState(false);
  const [isLogConsoleOpen, setIsLogConsoleOpen] = useState(false);

  const [transferModal, setTransferModal] = useState<{
    isOpen: boolean;
    initialFrom?: 'spot' | 'futures' | 'funding' | 'copy' | 'earn';
    initialTo?: 'spot' | 'futures' | 'funding' | 'copy' | 'earn';
    initialAsset?: string;
    initialAmount?: string;
  }>({
    isOpen: false,
    initialFrom: 'funding',
    initialTo: 'futures',
    initialAsset: 'USDT',
    initialAmount: '',
  });

  const errorLogs = useErrorLogs();
  const errorLogCount = errorLogs.filter((l) => l.level === 'error').length;

  useEffect(() => {
    if (mobileTab === 'order') {
      setMobileTab('chart');
    }
  }, [mobileTab]);

  // 1. Notifications & Price Alerts Hook
  const notifs = useNotificationsAndAlerts(isAuthenticatedRef);

  // 2. Live Binance Market Feed Hook
  const handleEvaluateMarketTriggersBridge = useCallback((priceMap: Record<string, number>) => {
    evaluateTriggersBridgeRef.current(priceMap);
  }, []);

  const handleMarketDataError = useCallback(
    (message: string) => {
      notifs.addNotification('error', 'Market Data Error', message);
    },
    [notifs.addNotification]
  );

  const market = useMarketFeed({
    timeframe,
    onEvaluateTriggers: handleEvaluateMarketTriggersBridge,
    onMarketDataError: handleMarketDataError,
  });

  // 3. Trading Engine Hook
  const handleSyncAccountBridge = useCallback(() => {
    return loadAccountBridgeRef.current();
  }, []);

  const handleOrderExecutedNavigate = useCallback((_mode: TradingMode) => {
    setMobileTab('trades');
    setTimeout(() => {
      const posElement = document.getElementById('positions-section');
      if (posElement) {
        posElement.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }, 100);
  }, []);

  const handleCloseTradeModal = useCallback(() => {
    setIsTradeModalOpen(false);
  }, []);

  const trading = useTradingEngine({
    pairs: market.pairs,
    activePair: market.activePair,
    pairsRef: market.pairsRef,
    priceAlertsRef: notifs.priceAlertsRef,
    setPriceAlerts: notifs.setPriceAlerts,
    triggeredAlertIdsRef: notifs.triggeredAlertIdsRef,
    isAuthenticatedRef,
    isTransferModalOpen: transferModal.isOpen,
    addNotification: notifs.addNotification,
    onSyncAccountData: handleSyncAccountBridge,
    onOrderExecutedNavigate: handleOrderExecutedNavigate,
    onCloseTradeModal: handleCloseTradeModal,
  });

  evaluateTriggersBridgeRef.current = trading.evaluateMarketTriggers;

  // 4. Auth Session & Preferences Hook
  const handleMatchActivePairSymbol = useCallback(
    (symbol: string) => {
      const matched = market.pairsRef.current.find((p) => p.symbol === symbol);
      if (matched) {
        market.setActivePair(matched);
      }
    },
    [market.pairsRef, market.setActivePair]
  );

  const auth = useAuthSession({
    isAuthenticatedRef,
    preferredSymbolRef: market.preferredSymbolRef,
    onMatchActivePairSymbol: handleMatchActivePairSymbol,
    onChangeTimeframe: setTimeframe,
    onHydrateTradingState: trading.hydrateTradingState,
    onHydrateNotificationsAndAlerts: notifs.hydrateNotificationsAndAlerts,
    onResetTradingState: trading.resetTradingState,
    onClearPositionAlertHistory: trading.clearPositionAlertHistory,
    onClearNotificationQueue: notifs.clearNotificationQueue,
    onResetNotificationsAndAlerts: notifs.resetNotificationsAndAlerts,
  });

  loadAccountBridgeRef.current = auth.loadAccountData;

  const handleSelectPair = useCallback(
    (pair: TradingPair) => {
      if (pair.symbol !== market.activePair?.symbol) {
        market.setIsChartLoading(true);
        market.setCandles([]);
        market.setActivePair(pair);
      }
      market.preferredSymbolRef.current = pair.symbol;
      setSelectedBookPrice(null);
      auth.persistPreferences({ activeSymbol: pair.symbol });
    },
    [market, auth.persistPreferences]
  );

  const handleChangeTimeframe = useCallback(
    (tf: ChartTimeframe) => {
      if (tf === timeframe) return;
      market.setIsChartLoading(true);
      setTimeframe(tf);
      auth.persistPreferences({ chartTimeframe: tf });
    },
    [timeframe, market.setIsChartLoading, auth.persistPreferences]
  );

  const handleInsufficientTransferAndExecute = useCallback(
    (fromAcc: string, toAcc: string, asset: string, amount: number) => {
      const pendingMode = trading.pendingOrder?.mode;
      trading.handleInsufficientTransferAndExecute(fromAcc, toAcc, asset, amount);
      if (pendingMode) {
        setTimeout(() => {
          setActiveDockTab(pendingMode === 'spot' ? 'trade' : 'futures');
        }, 120);
      }
    },
    [trading]
  );

  const handleInsufficientFaucetAndExecute = useCallback(
    (refillAmount: number) => {
      const pendingMode = trading.pendingOrder?.mode;
      trading.handleInsufficientFaucetAndExecute(refillAmount);
      if (pendingMode) {
        setTimeout(() => {
          setActiveDockTab(pendingMode === 'spot' ? 'trade' : 'futures');
        }, 120);
      }
    },
    [trading]
  );

  if (!auth.user) {
    return (
      <div className={auth.theme === 'light' ? 'light-theme' : ''}>
        <LoginPage
          onLogin={auth.handleLogin}
          onOpenLogConsole={() => setIsLogConsoleOpen(true)}
          errorLogCount={errorLogCount}
          dbHealth={auth.dbHealth}
          onRefreshHealth={auth.refreshDbHealth}
        />
        <NotificationToast notifications={notifs.toasts} onDismiss={notifs.handleDismissToast} />
        <LogConsoleModal
          isOpen={isLogConsoleOpen}
          onClose={() => setIsLogConsoleOpen(false)}
        />
      </div>
    );
  }

  return (
    <div
      className={`h-screen w-full max-w-full bg-[#0b0e11] flex flex-col overflow-x-hidden overflow-y-hidden font-sans text-zinc-100 select-none ${
        auth.theme === 'light' ? 'light-theme' : ''
      }`}
    >
      <Header
        activePair={market.activePair}
        portfolio={trading.portfolio}
        activeDockTab={activeDockTab}
        user={auth.user}
        onLogout={auth.handleLogout}
        theme={auth.theme}
        onToggleTheme={auth.handleToggleTheme}
        onOpenPairModal={() => setIsPairModalOpen(true)}
        onOpenFaucetModal={() => setIsFaucetModalOpen(true)}
        onToggleAiAnalyst={() => setIsAiAnalystOpen((prev) => !prev)}
        soundEnabled={auth.soundEnabled}
        onToggleSound={auth.handleToggleSound}
        onGoHome={() => setActiveDockTab('home')}
        pairs={market.pairs}
        onSelectPair={handleSelectPair}
        onOpenPriceAlerts={() => setIsPriceAlertsModalOpen(true)}
        activeAlertsCount={notifs.priceAlerts.filter((a) => a.active && !a.triggered).length}
        dbHealth={auth.dbHealth}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        onOpenNotificationDrawer={() => setIsNotificationDrawerOpen(true)}
        unreadNotificationCount={notifs.notifications.filter((n) => !n.isRead).length}
        onRequestSparklines={market.requestSparklines}
        onOpenLogConsole={() => setIsLogConsoleOpen(true)}
        errorLogCount={errorLogCount}
      />

      {market.marketsError && market.pairs.length === 0 && (
        <div className="mx-3 mt-2 p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center justify-between gap-3 shrink-0">
          <span>{market.marketsError}</span>
          <button
            type="button"
            onClick={() => market.loadLivePairs(true)}
            className="px-3 py-1 rounded-lg bg-rose-500 text-white font-bold cursor-pointer shrink-0"
          >
            Retry Feed
          </button>
        </div>
      )}

      {/* Main Workspace Body Layout */}
      <div className="flex-1 flex flex-col min-h-0 relative w-full max-w-full overflow-x-hidden overflow-y-auto lg:overflow-hidden pb-14">
        <AnimatePresence mode="popLayout">
          {activeDockTab === 'home' && (
            <motion.div
              key="home"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex-1 flex flex-col min-h-0 w-full"
            >
              <HomePage
                pairs={market.pairs}
                portfolio={trading.portfolio}
                positions={trading.positions}
                onSelectPair={handleSelectPair}
                onNavigateToFutures={() => setActiveDockTab('futures')}
                onNavigateToSpot={() => setActiveDockTab('trade')}
                onOpenDeposit={() => setIsFaucetModalOpen(true)}
                onOpenTransfer={() =>
                  setTransferModal({
                    isOpen: true,
                    initialFrom: 'spot',
                    initialTo: 'futures',
                    initialAsset: 'USDT',
                    initialAmount: '',
                  })
                }
                favorites={auth.favorites}
                onToggleFavorite={auth.handleToggleFavorite}
                onRequestSparklines={market.requestSparklines}
              />
            </motion.div>
          )}

          {activeDockTab === 'markets' && (
            <motion.div
              key="markets"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex-1 flex flex-col min-h-0 w-full"
            >
              <MarketsPage
                pairs={market.pairs}
                onSelectPair={handleSelectPair}
                onNavigateToFutures={() => setActiveDockTab('futures')}
                onNavigateToSpot={() => setActiveDockTab('trade')}
                favorites={auth.favorites}
                onToggleFavorite={auth.handleToggleFavorite}
              />
            </motion.div>
          )}

          {activeDockTab === 'assets' && (
            <motion.div
              key="assets"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex-1 flex flex-col min-h-0 w-full"
            >
              <AssetsPage
                portfolio={trading.portfolio}
                positions={trading.positions}
                pairs={market.pairs}
                onOpenDeposit={() => setIsFaucetModalOpen(true)}
                onResetBalance={trading.handleResetBalance}
                onOpenFaucet={() => setIsFaucetModalOpen(true)}
                onTransferAsset={trading.handleTransferAsset}
              />
            </motion.div>
          )}

          {/* DEDICATED SPOT TRADING TERMINAL */}
          {activeDockTab === 'trade' && (
            <motion.div
              key="spot-trading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex-1 flex flex-col min-h-0 w-full"
            >
              {!market.activePair ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="text-sm font-bold text-white">
                    {market.isMarketsLoading
                      ? 'Connecting to live Spot markets...'
                      : 'Market feed unavailable'}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {market.marketsError || 'Fetching live USDT spot trading pairs'}
                  </p>
                  <button
                    type="button"
                    onClick={() => market.loadLivePairs(true)}
                    className="px-4 py-2 rounded-xl bg-[#00c076] text-black font-bold text-xs cursor-pointer"
                  >
                    Reload Markets
                  </button>
                </div>
              ) : (
                <>
                  {/* Spot Desktop Layout (lg:flex) */}
                  <div className="hidden lg:flex flex-1 min-h-0 h-full overflow-hidden bg-[#0b0e11]">
                    <div className="flex-1 flex flex-col min-w-0 min-h-0 border-r border-white/10 h-full overflow-hidden">
                      <div className="flex-1 min-h-[340px] flex flex-col relative overflow-hidden">
                        <TradingChart
                          candles={market.candles}
                          symbol={market.activePair.symbol}
                          precision={market.activePair.precision}
                          timeframe={timeframe}
                          onChangeTimeframe={handleChangeTimeframe}
                          currentPrice={market.activePair.price}
                          mode="spot"
                          isLoading={market.isChartLoading}
                          onOpenPairModal={() => setIsPairModalOpen(true)}
                          onOpenAiAnalyst={() => setIsAiAnalystOpen(true)}
                          savedDrawings={auth.chartDrawings[market.activePair.symbol]}
                          onChangeDrawings={auth.handleChangeChartDrawings}
                          initialFavTimeframes={auth.favTimeframes}
                          onChangeFavTimeframes={auth.handleChangeFavTimeframes}
                        />
                      </div>

                      <div id="positions-section" className="h-64 xl:h-72 border-t border-white/10 shrink-0">
                        <SpotWorkspacePanel
                          portfolio={trading.portfolio}
                          pairs={market.pairs}
                          activePair={market.activePair}
                          orders={trading.orders}
                          orderHistory={trading.orderHistory}
                          onCancelOrder={trading.handleCancelOrder}
                          onSelectPair={handleSelectPair}
                          onOpenTransfer={() =>
                            setTransferModal({
                              isOpen: true,
                              initialFrom: 'futures',
                              initialTo: 'spot',
                              initialAsset: 'USDT',
                              initialAmount: '',
                            })
                          }
                        />
                      </div>
                    </div>

                    <OrderBook
                      asks={market.orderBook.asks}
                      bids={market.orderBook.bids}
                      currentPrice={market.activePair.price}
                      precision={market.activePair.precision}
                      onSelectPrice={(price) => {
                        setSelectedBookPrice(price);
                      }}
                    />

                    <SpotOrderForm
                      activePair={market.activePair}
                      portfolio={trading.portfolio}
                      selectedPrice={selectedBookPrice}
                      onOpenTransfer={() =>
                        setTransferModal({
                          isOpen: true,
                          initialFrom: 'futures',
                          initialTo: 'spot',
                          initialAsset: 'USDT',
                          initialAmount: '',
                        })
                      }
                      onSubmitOrder={trading.handleSubmitOrder}
                    />
                  </div>

                  {/* Spot Mobile Layout (< lg) */}
                  <div className="flex lg:hidden flex-col bg-[#0b0e11] w-full relative">
                    <div className="flex bg-[#0d1117] border-b border-white/10 text-[11px] font-bold shrink-0 sticky top-0 z-20 px-3 py-1.5 gap-2 overflow-x-auto no-scrollbar justify-between items-center w-full">
                      <button
                        onClick={() => setMobileTab('chart')}
                        className={`flex-1 py-1.5 text-center transition-all cursor-pointer whitespace-nowrap ${
                          mobileTab === 'chart' ? 'app-tab-active' : 'app-tab-inactive'
                        }`}
                      >
                        Chart
                      </button>
                      <button
                        onClick={() => setMobileTab('orderbook')}
                        className={`flex-1 py-1.5 text-center transition-all cursor-pointer whitespace-nowrap ${
                          mobileTab === 'orderbook' ? 'app-tab-active' : 'app-tab-inactive'
                        }`}
                      >
                        Order Book
                      </button>
                      <button
                        onClick={() => setMobileTab('trades')}
                        className={`flex-1 py-1.5 text-center transition-all cursor-pointer whitespace-nowrap ${
                          mobileTab === 'trades' ? 'app-tab-active' : 'app-tab-inactive'
                        }`}
                      >
                        Assets & Orders
                      </button>
                      <button
                        onClick={() => {
                          soundFx.playClick();
                          setTradeModalDefaultMode('spot');
                          setIsTradeModalOpen(true);
                        }}
                        className="flex-1 py-1 px-3 text-center bg-[#00c076]/15 hover:bg-[#00c076]/25 text-[#00c076] border border-[#00c076]/30 transition-colors font-extrabold rounded-lg cursor-pointer whitespace-nowrap h-7 text-xs"
                      >
                        Buy / Sell
                      </button>
                    </div>

                    <div className="w-full pb-16">
                      <AnimatePresence mode="wait">
                        {mobileTab === 'chart' && (
                          <motion.div
                            key="spot-mobile-chart"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.12 }}
                            className="w-full h-[450px]"
                          >
                            <TradingChart
                              candles={market.candles}
                              symbol={market.activePair.symbol}
                              precision={market.activePair.precision}
                              timeframe={timeframe}
                              onChangeTimeframe={handleChangeTimeframe}
                              currentPrice={market.activePair.price}
                              mode="spot"
                              isLoading={market.isChartLoading}
                              onOpenPairModal={() => setIsPairModalOpen(true)}
                              onOpenAiAnalyst={() => setIsAiAnalystOpen(true)}
                              savedDrawings={auth.chartDrawings[market.activePair.symbol]}
                              onChangeDrawings={auth.handleChangeChartDrawings}
                              initialFavTimeframes={auth.favTimeframes}
                              onChangeFavTimeframes={auth.handleChangeFavTimeframes}
                            />
                          </motion.div>
                        )}

                        {mobileTab === 'orderbook' && (
                          <motion.div
                            key="spot-mobile-orderbook"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.12 }}
                            className="p-1"
                          >
                            <OrderBook
                              asks={market.orderBook.asks}
                              bids={market.orderBook.bids}
                              currentPrice={market.activePair.price}
                              precision={market.activePair.precision}
                              onSelectPrice={(price) => {
                                setSelectedBookPrice(price);
                                setTradeModalDefaultMode('spot');
                                setIsTradeModalOpen(true);
                              }}
                            />
                          </motion.div>
                        )}

                        {mobileTab === 'trades' && (
                          <motion.div
                            key="spot-mobile-trades"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.12 }}
                            className="p-1"
                          >
                            <SpotWorkspacePanel
                              portfolio={trading.portfolio}
                              pairs={market.pairs}
                              activePair={market.activePair}
                              orders={trading.orders}
                              orderHistory={trading.orderHistory}
                              onCancelOrder={trading.handleCancelOrder}
                              onSelectPair={handleSelectPair}
                              onOpenTransfer={() =>
                                setTransferModal({
                                  isOpen: true,
                                  initialFrom: 'futures',
                                  initialTo: 'spot',
                                  initialAsset: 'USDT',
                                  initialAmount: '',
                                })
                              }
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          )}

          {/* DEDICATED FUTURES PERPETUAL TERMINAL */}
          {activeDockTab === 'futures' && (
            <motion.div
              key="futures-trading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.1, ease: 'easeOut' }}
              className="flex-1 flex flex-col min-h-0 w-full"
            >
              {!market.activePair ? (
                <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-3">
                  <div className="text-sm font-bold text-white">
                    {market.isMarketsLoading
                      ? 'Connecting to live Futures contracts...'
                      : 'Market feed unavailable'}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {market.marketsError || 'Fetching live USDT perpetual futures markets'}
                  </p>
                  <button
                    type="button"
                    onClick={() => market.loadLivePairs(true)}
                    className="px-4 py-2 rounded-xl bg-[#00c076] text-black font-bold text-xs cursor-pointer"
                  >
                    Reload Markets
                  </button>
                </div>
              ) : (
                <>
                  {/* Futures Desktop Layout (lg:flex) */}
                  <div className="hidden lg:flex flex-1 min-h-0 h-full overflow-hidden bg-[#0b0e11]">
                    <div className="flex-1 flex flex-col min-w-0 min-h-0 border-r border-white/10 h-full overflow-hidden">
                      <div className="flex-1 min-h-[340px] flex flex-col relative overflow-hidden">
                        <TradingChart
                          candles={market.candles}
                          symbol={market.activePair.symbol}
                          precision={market.activePair.precision}
                          timeframe={timeframe}
                          onChangeTimeframe={handleChangeTimeframe}
                          currentPrice={market.activePair.price}
                          mode="futures"
                          positions={trading.positions}
                          isLoading={market.isChartLoading}
                          onOpenPairModal={() => setIsPairModalOpen(true)}
                          onOpenAiAnalyst={() => setIsAiAnalystOpen(true)}
                          savedDrawings={auth.chartDrawings[market.activePair.symbol]}
                          onChangeDrawings={auth.handleChangeChartDrawings}
                          initialFavTimeframes={auth.favTimeframes}
                          onChangeFavTimeframes={auth.handleChangeFavTimeframes}
                        />
                      </div>

                      <div id="positions-section" className="h-64 xl:h-72 border-t border-white/10 shrink-0">
                        <PositionHistory
                          positions={trading.positions}
                          orders={trading.orders}
                          orderHistory={trading.orderHistory}
                          activeSymbol={market.activePair.symbol}
                          onClosePosition={trading.handleClosePosition}
                          onReversePosition={trading.handleReversePosition}
                          onCancelOrder={trading.handleCancelOrder}
                        />
                      </div>
                    </div>

                    <OrderBook
                      asks={market.orderBook.asks}
                      bids={market.orderBook.bids}
                      currentPrice={market.activePair.price}
                      precision={market.activePair.precision}
                      onSelectPrice={(price) => {
                        setSelectedBookPrice(price);
                      }}
                    />

                    <FuturesOrderForm
                      activePair={market.activePair}
                      portfolio={trading.portfolio}
                      selectedPrice={selectedBookPrice}
                      onOpenTransfer={() =>
                        setTransferModal({
                          isOpen: true,
                          initialFrom: 'spot',
                          initialTo: 'futures',
                          initialAsset: 'USDT',
                          initialAmount: '',
                        })
                      }
                      onSubmitOrder={trading.handleSubmitOrder}
                    />
                  </div>

                  {/* Futures Mobile Layout (< lg) */}
                  <div className="flex lg:hidden flex-col bg-[#0b0e11] w-full relative">
                    <div className="flex bg-[#0d1117] border-b border-white/10 text-[11px] font-bold shrink-0 sticky top-0 z-20 px-3 py-1.5 gap-2 overflow-x-auto no-scrollbar justify-between items-center w-full">
                      <button
                        onClick={() => setMobileTab('chart')}
                        className={`flex-1 py-1.5 text-center transition-all cursor-pointer whitespace-nowrap ${
                          mobileTab === 'chart' ? 'app-tab-active' : 'app-tab-inactive'
                        }`}
                      >
                        Chart
                      </button>
                      <button
                        onClick={() => setMobileTab('orderbook')}
                        className={`flex-1 py-1.5 text-center transition-all cursor-pointer whitespace-nowrap ${
                          mobileTab === 'orderbook' ? 'app-tab-active' : 'app-tab-inactive'
                        }`}
                      >
                        Order Book
                      </button>
                      <button
                        onClick={() => setMobileTab('trades')}
                        className={`flex-1 py-1.5 text-center transition-all cursor-pointer whitespace-nowrap ${
                          mobileTab === 'trades' ? 'app-tab-active' : 'app-tab-inactive'
                        }`}
                      >
                        Positions ({trading.positions.length})
                      </button>
                      <button
                        onClick={() => {
                          soundFx.playClick();
                          setTradeModalDefaultMode('futures');
                          setIsTradeModalOpen(true);
                        }}
                        className="flex-1 py-1 px-3 text-center bg-[#00c076]/15 hover:bg-[#00c076]/25 text-[#00c076] border border-[#00c076]/30 transition-colors font-extrabold rounded-lg cursor-pointer whitespace-nowrap h-7 text-xs"
                      >
                        Long / Short
                      </button>
                    </div>

                    <div className="w-full pb-16">
                      <AnimatePresence mode="wait">
                        {mobileTab === 'chart' && (
                          <motion.div
                            key="futures-mobile-chart"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.12 }}
                            className="w-full h-[450px]"
                          >
                            <TradingChart
                              candles={market.candles}
                              symbol={market.activePair.symbol}
                              precision={market.activePair.precision}
                              timeframe={timeframe}
                              onChangeTimeframe={handleChangeTimeframe}
                              currentPrice={market.activePair.price}
                              mode="futures"
                              positions={trading.positions}
                              isLoading={market.isChartLoading}
                              onOpenPairModal={() => setIsPairModalOpen(true)}
                              onOpenAiAnalyst={() => setIsAiAnalystOpen(true)}
                              savedDrawings={auth.chartDrawings[market.activePair.symbol]}
                              onChangeDrawings={auth.handleChangeChartDrawings}
                              initialFavTimeframes={auth.favTimeframes}
                              onChangeFavTimeframes={auth.handleChangeFavTimeframes}
                            />
                          </motion.div>
                        )}

                        {mobileTab === 'orderbook' && (
                          <motion.div
                            key="futures-mobile-orderbook"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.12 }}
                            className="p-1"
                          >
                            <OrderBook
                              asks={market.orderBook.asks}
                              bids={market.orderBook.bids}
                              currentPrice={market.activePair.price}
                              precision={market.activePair.precision}
                              onSelectPrice={(price) => {
                                setSelectedBookPrice(price);
                                setTradeModalDefaultMode('futures');
                                setIsTradeModalOpen(true);
                              }}
                            />
                          </motion.div>
                        )}

                        {mobileTab === 'trades' && (
                          <motion.div
                            key="futures-mobile-trades"
                            initial={{ opacity: 0, y: 5 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -5 }}
                            transition={{ duration: 0.12 }}
                            className="p-1"
                          >
                            <PositionHistory
                              positions={trading.positions}
                              orders={trading.orders}
                              orderHistory={trading.orderHistory}
                              activeSymbol={market.activePair.symbol}
                              onClosePosition={trading.handleClosePosition}
                              onReversePosition={trading.handleReversePosition}
                              onCancelOrder={trading.handleCancelOrder}
                            />
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  </div>
                </>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <BottomPanels
        positions={trading.positions}
        orders={trading.orders}
        orderHistory={trading.orderHistory}
        portfolio={trading.portfolio}
        pairs={market.pairs}
        onClosePosition={trading.handleClosePosition}
        onCancelOrder={trading.handleCancelOrder}
        activeNavDock={activeDockTab}
        onSelectNavDock={(tab) => {
          setActiveDockTab(tab);
          if (tab === 'trade') {
            setTradeModalDefaultMode('spot');
          } else if (tab === 'futures') {
            setTradeModalDefaultMode('futures');
          }
        }}
      />

      <PairSelectorModal
        isOpen={isPairModalOpen}
        onClose={() => setIsPairModalOpen(false)}
        pairs={market.pairs}
        activeSymbol={market.activePair?.symbol || ''}
        onSelectPair={handleSelectPair}
        onRequestSparklines={market.requestSparklines}
      />

      <FaucetModal
        isOpen={isFaucetModalOpen}
        onClose={() => setIsFaucetModalOpen(false)}
        portfolio={trading.portfolio}
        onResetBalance={trading.handleResetBalance}
        onDepositUsdt={trading.handleDepositUsdt}
        onClaimCrypto={trading.handleClaimCrypto}
      />

      <TransferModal
        isOpen={transferModal.isOpen}
        onClose={() => setTransferModal((prev) => ({ ...prev, isOpen: false }))}
        portfolio={trading.portfolio}
        initialFrom={transferModal.initialFrom}
        initialTo={transferModal.initialTo}
        initialAsset={transferModal.initialAsset}
        initialAmount={transferModal.initialAmount}
        onTransferAsset={trading.handleTransferAsset}
      />

      <InsufficientFundsModal
        isOpen={trading.insufficientFundsModal.isOpen}
        onClose={() =>
          trading.setInsufficientFundsModal((prev) => ({ ...prev, isOpen: false }))
        }
        portfolio={trading.portfolio}
        pendingOrder={trading.pendingOrder}
        requiredAmount={trading.insufficientFundsModal.requiredAmount}
        currentBalance={trading.insufficientFundsModal.currentBalance}
        deficit={trading.insufficientFundsModal.deficit}
        targetAccount={trading.insufficientFundsModal.targetAccount}
        symbol={trading.insufficientFundsModal.symbol}
        onTransferAndExecute={handleInsufficientTransferAndExecute}
        onFaucetRefillAndExecute={handleInsufficientFaucetAndExecute}
      />

      {market.activePair && (
        <>
          <TradeModal
            isOpen={isTradeModalOpen}
            onClose={() => setIsTradeModalOpen(false)}
            activePair={market.activePair}
            portfolio={trading.portfolio}
            selectedPrice={selectedBookPrice}
            defaultMode={tradeModalDefaultMode}
            onOpenTransfer={() => {
              setIsTradeModalOpen(false);
              setTransferModal({
                isOpen: true,
                initialFrom: tradeModalDefaultMode === 'spot' ? 'futures' : 'spot',
                initialTo: tradeModalDefaultMode === 'spot' ? 'spot' : 'futures',
                initialAsset: 'USDT',
                initialAmount: '',
              });
            }}
            onSubmitOrder={trading.handleSubmitOrder}
          />

          <AiAnalystDrawer
            isOpen={isAiAnalystOpen}
            onClose={() => setIsAiAnalystOpen(false)}
            activePair={market.activePair}
            candles={market.candles}
          />

          <PriceAlertsModal
            isOpen={isPriceAlertsModalOpen}
            onClose={() => setIsPriceAlertsModalOpen(false)}
            activePair={market.activePair}
            priceAlerts={notifs.priceAlerts}
            onAddAlert={notifs.handleAddPriceAlert}
            onToggleAlert={notifs.handleTogglePriceAlert}
            onDeleteAlert={notifs.handleDeletePriceAlert}
          />
        </>
      )}

      <UserAuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentUser={auth.currentUser}
        onUserChanged={auth.handleUserChanged}
        dbHealth={auth.dbHealth}
        onRefreshHealth={auth.refreshDbHealth}
        onLogout={auth.handleLogout}
      />

      <NotificationDrawer
        isOpen={isNotificationDrawerOpen}
        onClose={() => setIsNotificationDrawerOpen(false)}
        notifications={notifs.notifications}
        onMarkAllRead={notifs.handleMarkAllNotificationsRead}
        onMarkRead={notifs.handleMarkNotificationRead}
        onClearAll={notifs.handleClearNotifications}
        onDeleteNotification={notifs.handleDeleteNotification}
        onSelectPairLink={(sym) => {
          const found = market.pairs.find((p) => p.symbol === sym);
          if (found) {
            handleSelectPair(found);
            setActiveDockTab('futures');
          }
        }}
      />

      <NotificationToast
        notifications={notifs.toasts}
        onDismiss={notifs.handleDismissToast}
        onSelectNotification={(notif) => {
          if (!notif.link) return;
          const found = market.pairs.find((p) => p.symbol === notif.link);
          if (found) {
            soundFx.playClick();
            handleSelectPair(found);
            setActiveDockTab('futures');
            setMobileTab('trades');
          }
        }}
      />

      <LogConsoleModal
        isOpen={isLogConsoleOpen}
        onClose={() => setIsLogConsoleOpen(false)}
      />
    </div>
  );
}
