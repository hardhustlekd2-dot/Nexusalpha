import { useState, useCallback, useRef, useEffect, type MutableRefObject } from 'react';
import { NotificationItem, PriceAlert } from '../types';
import { api, authStorage } from '../services/api';
import { logAppError } from '../utils/errorLogger';

export function formatDisplayTime(value: number | string | undefined | null): string {
  if (value === undefined || value === null || value === '') {
    return new Date().toLocaleTimeString();
  }
  if (typeof value === 'number') {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleTimeString();
  }
  if (/^\d+$/.test(value)) {
    const d = new Date(Number(value));
    return Number.isNaN(d.getTime()) ? value : d.toLocaleTimeString();
  }
  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleTimeString();
  }
  return value;
}

export function useNotificationsAndAlerts(isAuthenticatedRef: MutableRefObject<boolean>) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [toasts, setToasts] = useState<NotificationItem[]>([]);
  const [priceAlerts, setPriceAlerts] = useState<PriceAlert[]>([]);

  const priceAlertsRef = useRef<PriceAlert[]>(priceAlerts);
  const triggeredAlertIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    priceAlertsRef.current = priceAlerts;
  }, [priceAlerts]);

  const addNotification = useCallback(
    (
      type: 'info' | 'success' | 'warning' | 'error',
      title: string,
      message: string,
      category?: 'trade' | 'order' | 'alert' | 'liquidation' | 'transfer' | 'system',
      link?: string,
      durationMs?: number
    ) => {
      let notifCategory = category;
      if (!notifCategory) {
        const lowerTitle = title.toLowerCase();
        if (
          lowerTitle.includes('order') ||
          lowerTitle.includes('filled') ||
          lowerTitle.includes('bought') ||
          lowerTitle.includes('sold') ||
          lowerTitle.includes('position')
        ) {
          notifCategory = 'trade';
        } else if (lowerTitle.includes('alert')) {
          notifCategory = 'alert';
        } else if (
          lowerTitle.includes('liquidation') ||
          lowerTitle.includes('closed (liquidation)')
        ) {
          notifCategory = 'liquidation';
        } else if (lowerTitle.includes('transfer')) {
          notifCategory = 'transfer';
        } else {
          notifCategory = 'system';
        }
      }

      const tempId = `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
      const newNotif: NotificationItem = {
        id: tempId,
        type,
        category: notifCategory,
        title,
        message,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isRead: false,
        link,
        createdAt: Date.now(),
        durationMs,
      };

      setNotifications((prev) => [newNotif, ...prev]);
      setToasts((prev) => [newNotif, ...prev].slice(0, 4));

      if (type === 'error') {
        logAppError({
          level: 'error',
          source: 'app',
          title,
          message,
        });
      }

      if (isAuthenticatedRef.current || authStorage.getToken()) {
        api
          .createNotification({
            type: newNotif.type,
            category: newNotif.category,
            title: newNotif.title,
            message: newNotif.message,
            link: newNotif.link,
          })
          .then((res) => {
            const persistedId = res?.notification?.id;
            if (persistedId) {
              setNotifications((prev) =>
                prev.map((n) => (n.id === tempId ? { ...n, id: persistedId } : n))
              );
              setToasts((prev) =>
                prev.map((t) => (t.id === tempId ? { ...t, id: persistedId } : t))
              );
            }
          })
          .catch(() => {});
      }
    },
    [isAuthenticatedRef]
  );

  const handleDismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    if (!isAuthenticatedRef.current && !authStorage.getToken()) return;
    await api.markAllNotificationsRead().catch(() => {});
  }, [isAuthenticatedRef]);

  const handleMarkNotificationRead = useCallback(
    async (id: string) => {
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      if (!isAuthenticatedRef.current && !authStorage.getToken()) return;
      await api.markNotificationRead(id).catch(() => {});
    },
    [isAuthenticatedRef]
  );

  const handleClearNotifications = useCallback(async () => {
    setNotifications([]);
    if (!isAuthenticatedRef.current && !authStorage.getToken()) return;
    await api.clearNotifications().catch(() => {});
  }, [isAuthenticatedRef]);

  const handleDeleteNotification = useCallback(
    async (id: string) => {
      setNotifications((prev) => prev.filter((n) => n.id !== id));
      if (!isAuthenticatedRef.current && !authStorage.getToken()) return;
      await api.deleteNotification(id).catch(() => {});
    },
    [isAuthenticatedRef]
  );

  const handleAddPriceAlert = useCallback(
    async (symbol: string, targetPrice: number, condition: 'above' | 'below') => {
      const tempId = `alert-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`;
      const newAlert: PriceAlert = {
        id: tempId,
        symbol,
        targetPrice,
        condition,
        active: true,
        triggered: false,
        createdAt: new Date().toLocaleTimeString(),
      };
      setPriceAlerts((prev) => [newAlert, ...prev]);

      try {
        const res = await api.createPriceAlert({ symbol, targetPrice, condition });
        if (res?.alert) {
          setPriceAlerts((prev) =>
            prev.map((a) =>
              a.id === tempId
                ? { ...res.alert, createdAt: formatDisplayTime(res.alert.createdAt) }
                : a
            )
          );
        }
        addNotification(
          'success',
          'Price Alert Set',
          `Alert set for ${symbol} when price goes ${condition} $${targetPrice.toLocaleString()}`
        );
      } catch (err: any) {
        setPriceAlerts((prev) => prev.filter((a) => a.id !== tempId));
        addNotification(
          'error',
          'Alert Error',
          err?.message || 'Failed to save price alert to database.'
        );
      }
    },
    [addNotification]
  );

  const handleTogglePriceAlert = useCallback(
    async (id: string) => {
      const existing = priceAlertsRef.current.find((a) => a.id === id);
      if (!existing) return;
      const nextActive = !existing.active;
      setPriceAlerts((prev) => prev.map((a) => (a.id === id ? { ...a, active: nextActive } : a)));
      try {
        await api.updatePriceAlert(id, { active: nextActive });
      } catch (err: any) {
        setPriceAlerts((prev) =>
          prev.map((a) => (a.id === id ? { ...a, active: existing.active } : a))
        );
        addNotification('error', 'Alert Sync Error', err?.message || 'Failed to update price alert.');
      }
    },
    [addNotification]
  );

  const handleDeletePriceAlert = useCallback(
    async (id: string) => {
      const snapshot = priceAlertsRef.current;
      setPriceAlerts((prev) => prev.filter((a) => a.id !== id));
      try {
        await api.deletePriceAlert(id);
        addNotification('info', 'Alert Deleted', 'Price alert removed.');
      } catch (err: any) {
        setPriceAlerts(snapshot);
        addNotification(
          'error',
          'Alert Delete Error',
          err?.message || 'Failed to delete price alert.'
        );
      }
    },
    [addNotification]
  );

  const hydrateNotificationsAndAlerts = useCallback(
    (rawNotifications?: NotificationItem[], rawAlerts?: PriceAlert[]) => {
      if (rawNotifications) {
        setNotifications(
          rawNotifications.map((n) => ({
            ...n,
            time: n.time || formatDisplayTime(n.createdAt),
          }))
        );
      }
      if (rawAlerts) {
        triggeredAlertIdsRef.current.clear();
        setPriceAlerts(
          rawAlerts.map((a) => {
            if (a.triggered) triggeredAlertIdsRef.current.add(a.id);
            return {
              ...a,
              createdAt: formatDisplayTime(a.createdAt),
            };
          })
        );
      }
    },
    []
  );

  const clearNotificationQueue = useCallback(() => {
    setNotifications([]);
    setToasts([]);
  }, []);

  const resetNotificationsAndAlerts = useCallback(() => {
    setNotifications([]);
    setToasts([]);
    setPriceAlerts([]);
    triggeredAlertIdsRef.current.clear();
  }, []);

  return {
    notifications,
    toasts,
    priceAlerts,
    setPriceAlerts,
    priceAlertsRef,
    triggeredAlertIdsRef,
    addNotification,
    handleDismissToast,
    handleMarkAllNotificationsRead,
    handleMarkNotificationRead,
    handleClearNotifications,
    handleDeleteNotification,
    handleAddPriceAlert,
    handleTogglePriceAlert,
    handleDeletePriceAlert,
    hydrateNotificationsAndAlerts,
    clearNotificationQueue,
    resetNotificationsAndAlerts,
  };
}
