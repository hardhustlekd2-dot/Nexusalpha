import { useState, useEffect, useCallback, useRef, type MutableRefObject } from 'react';
import {
  UserAccount,
  DbHealth,
  ChartTimeframe,
  Portfolio,
  Position,
  Order,
  NotificationItem,
  PriceAlert,
} from '../types';
import { soundFx } from '../utils/audio';
import { api, authStorage, setUnauthorizedHandler } from '../services/api';

interface UseAuthSessionOptions {
  isAuthenticatedRef: MutableRefObject<boolean>;
  preferredSymbolRef: MutableRefObject<string>;
  onMatchActivePairSymbol: (symbol: string) => void;
  onChangeTimeframe: (tf: ChartTimeframe) => void;
  onHydrateTradingState: (data: {
    portfolio?: Portfolio;
    positions?: Position[];
    orders?: Order[];
    orderHistory?: Order[];
  }) => void;
  onHydrateNotificationsAndAlerts: (
    notifications?: NotificationItem[],
    alerts?: PriceAlert[]
  ) => void;
  onResetTradingState: () => void;
  onClearPositionAlertHistory: () => void;
  onClearNotificationQueue: () => void;
  onResetNotificationsAndAlerts: () => void;
}

export function useAuthSession({
  isAuthenticatedRef,
  preferredSymbolRef,
  onMatchActivePairSymbol,
  onChangeTimeframe,
  onHydrateTradingState,
  onHydrateNotificationsAndAlerts,
  onResetTradingState,
  onClearPositionAlertHistory,
  onClearNotificationQueue,
  onResetNotificationsAndAlerts,
}: UseAuthSessionOptions) {
  const [user, setUser] = useState<{ email: string; name: string } | null>(null);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [dbHealth, setDbHealth] = useState<DbHealth | null>(null);

  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favTimeframes, setFavTimeframes] = useState<ChartTimeframe[]>(['15m', '1h', '4h', '1d']);
  const [chartDrawings, setChartDrawings] = useState<Record<string, any[]>>({});
  const drawingsSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Sync callbacks via refs to avoid effect re-trigger loops
  const onMatchPairRef = useRef(onMatchActivePairSymbol);
  const onChangeTfRef = useRef(onChangeTimeframe);
  const onHydrateTradeRef = useRef(onHydrateTradingState);
  const onHydrateNotifRef = useRef(onHydrateNotificationsAndAlerts);

  useEffect(() => {
    onMatchPairRef.current = onMatchActivePairSymbol;
    onChangeTfRef.current = onChangeTimeframe;
    onHydrateTradeRef.current = onHydrateTradingState;
    onHydrateNotifRef.current = onHydrateNotificationsAndAlerts;
  });

  // Apply theme class to document DOM
  useEffect(() => {
    if (theme === 'light') {
      document.documentElement.classList.add('light');
      document.body.classList.add('light-theme');
    } else {
      document.documentElement.classList.remove('light');
      document.body.classList.remove('light-theme');
    }
  }, [theme]);

  const refreshDbHealth = useCallback(async () => {
    try {
      const health = await api.getDbHealth();
      setDbHealth(health);
    } catch (err: any) {
      setDbHealth({
        status: 'error',
        mode: 'mongodb_railway',
        latencyMs: 0,
        url: 'MongoDB Unavailable',
        error: err?.message || 'Unable to reach /api/health/db',
      });
    }
  }, []);

  const resetLocalSessionState = useCallback(() => {
    isAuthenticatedRef.current = false;
    setUser(null);
    setCurrentUser(null);
    onResetTradingState();
    setFavorites([]);
    setFavTimeframes(['15m', '1h', '4h', '1d']);
    setChartDrawings({});
    onResetNotificationsAndAlerts();
  }, [isAuthenticatedRef, onResetTradingState, onResetNotificationsAndAlerts]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      resetLocalSessionState();
    });
    return () => setUnauthorizedHandler(null);
  }, [resetLocalSessionState]);

  const loadAccountData = useCallback(
    async (customUser?: UserAccount) => {
      if (!isAuthenticatedRef.current && !authStorage.getToken()) return;
      try {
        const activeUser = customUser || (await api.getMe({ suppressErrorLog: true })).user;
        if (activeUser && activeUser.username) {
          isAuthenticatedRef.current = true;
          setCurrentUser(activeUser);
          setUser(
            (prev) =>
              prev || {
                email: `${activeUser.username}@nexus.io`,
                name: activeUser.displayName || activeUser.username,
              }
          );
        }

        const [pfRes, posRes, ordRes, histRes, notifRes, alertsRes, prefRes] = await Promise.all([
          api.getPortfolio(),
          api.getPositions(),
          api.getOrders(),
          api.getOrderHistory(),
          api.getNotifications(),
          api.getPriceAlerts().catch(() => ({ alerts: [] as PriceAlert[] })),
          api.getPreferences().catch(() => ({ preferences: null })),
        ]);

        onHydrateTradeRef.current({
          portfolio: pfRes?.portfolio,
          positions: posRes?.positions,
          orders: ordRes?.orders,
          orderHistory: histRes?.history,
        });

        onHydrateNotifRef.current(notifRes?.notifications, alertsRes?.alerts);

        if (prefRes?.preferences) {
          const prefs = prefRes.preferences;
          setFavorites(Array.isArray(prefs.favorites) ? prefs.favorites : []);
          if (prefs.theme === 'light' || prefs.theme === 'dark') {
            setTheme(prefs.theme);
          }
          if (typeof prefs.soundEnabled === 'boolean') {
            setSoundEnabled(prefs.soundEnabled);
            soundFx.enabled = prefs.soundEnabled;
          }
          if (prefs.chartTimeframe) {
            onChangeTfRef.current(prefs.chartTimeframe as ChartTimeframe);
          }
          if (prefs.activeSymbol) {
            preferredSymbolRef.current = prefs.activeSymbol;
            onMatchPairRef.current(prefs.activeSymbol);
          }
          if (Array.isArray(prefs.favTimeframes) && prefs.favTimeframes.length > 0) {
            setFavTimeframes(prefs.favTimeframes as ChartTimeframe[]);
          }
          if (prefs.chartDrawings && typeof prefs.chartDrawings === 'object') {
            setChartDrawings(prefs.chartDrawings);
          }
        }

        refreshDbHealth();
      } catch {
        refreshDbHealth();
      }
    },
    [isAuthenticatedRef, preferredSymbolRef, refreshDbHealth]
  );

  // Initial session restoration via HttpOnly backend session cookie (no localStorage)
  useEffect(() => {
    async function initSession() {
      try {
        const meRes = await api.getMe({ suppressErrorLog: true });
        if (meRes?.user?.username) {
          isAuthenticatedRef.current = true;
          setCurrentUser(meRes.user);
          setUser({
            email: `${meRes.user.username}@nexus.io`,
            name: meRes.user.displayName || meRes.user.username,
          });
          await loadAccountData(meRes.user);
          return;
        }
      } catch {
        authStorage.removeToken();
        isAuthenticatedRef.current = false;
      }
      refreshDbHealth();
    }

    initSession();
    const interval = setInterval(refreshDbHealth, 25000);
    return () => clearInterval(interval);
  }, [isAuthenticatedRef, loadAccountData, refreshDbHealth]);

  const handleLogin = useCallback(
    (userInfo: { email: string; name: string; account?: UserAccount }) => {
      isAuthenticatedRef.current = true;
      setUser({ email: userInfo.email, name: userInfo.name });
      if (userInfo.account) {
        setCurrentUser(userInfo.account);
      }
      onClearNotificationQueue();
      onClearPositionAlertHistory();
      loadAccountData(userInfo.account);
    },
    [isAuthenticatedRef, loadAccountData, onClearNotificationQueue, onClearPositionAlertHistory]
  );

  const handleLogout = useCallback(async () => {
    isAuthenticatedRef.current = false;
    await api.logout();
    resetLocalSessionState();
  }, [isAuthenticatedRef, resetLocalSessionState]);

  const handleUserChanged = useCallback(
    (newAcc: UserAccount) => {
      if (!newAcc?.username) return;
      isAuthenticatedRef.current = true;
      setCurrentUser(newAcc);
      setUser({
        email: `${newAcc.username}@nexus.io`,
        name: newAcc.displayName || newAcc.username,
      });
      onClearPositionAlertHistory();
      loadAccountData(newAcc);
    },
    [isAuthenticatedRef, loadAccountData, onClearPositionAlertHistory]
  );

  const persistPreferences = useCallback(
    (partial: Record<string, unknown>) => {
      if (!isAuthenticatedRef.current && !authStorage.getToken()) return;
      api.updatePreferences(partial).catch(() => {});
    },
    [isAuthenticatedRef]
  );

  const handleChangeFavTimeframes = useCallback(
    (nextTfs: ChartTimeframe[]) => {
      setFavTimeframes(nextTfs);
      persistPreferences({ favTimeframes: nextTfs });
    },
    [persistPreferences]
  );

  const handleChangeChartDrawings = useCallback(
    (sym: string, nextDrawings: any[]) => {
      setChartDrawings((prev) => {
        const updated = { ...prev, [sym]: nextDrawings };
        if (drawingsSaveTimerRef.current) {
          clearTimeout(drawingsSaveTimerRef.current);
        }
        drawingsSaveTimerRef.current = setTimeout(() => {
          persistPreferences({ chartDrawings: updated });
        }, 350);
        return updated;
      });
    },
    [persistPreferences]
  );

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next = prev === 'dark' ? 'light' : 'dark';
      persistPreferences({ theme: next });
      return next;
    });
  }, [persistPreferences]);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      soundFx.enabled = next;
      persistPreferences({ soundEnabled: next });
      return next;
    });
  }, [persistPreferences]);

  const handleToggleFavorite = useCallback(
    (symbol: string) => {
      setFavorites((prev) => {
        const next = prev.includes(symbol) ? prev.filter((s) => s !== symbol) : [...prev, symbol];
        persistPreferences({ favorites: next });
        return next;
      });
    },
    [persistPreferences]
  );

  return {
    user,
    currentUser,
    dbHealth,
    theme,
    soundEnabled,
    favorites,
    favTimeframes,
    chartDrawings,
    refreshDbHealth,
    loadAccountData,
    handleLogin,
    handleLogout,
    handleUserChanged,
    persistPreferences,
    handleChangeFavTimeframes,
    handleChangeChartDrawings,
    handleToggleTheme,
    handleToggleSound,
    handleToggleFavorite,
  };
}
