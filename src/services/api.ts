import {
  Portfolio,
  Position,
  Order,
  UserAccount,
  DbHealth,
  UserSession,
  PriceAlert,
  UserPreferences,
  NotificationItem,
  PortfolioHistorySummary,
  AiMarketAnalysis,
} from '../types';

import { logAppError } from '../utils/errorLogger';

let inMemoryToken: string | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export const authStorage = {
  getToken(): string | null {
    if (!inMemoryToken || inMemoryToken === 'undefined' || inMemoryToken === 'null') {
      return null;
    }
    return inMemoryToken;
  },
  setToken(token: string) {
    if (!token || typeof token !== 'string' || token === 'undefined' || token === 'null') {
      return;
    }
    inMemoryToken = token;
  },
  removeToken() {
    inMemoryToken = null;
  },
};

export function resolveApiUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return normalized;
}

interface ApiFetchOptions extends RequestInit {
  suppressErrorLog?: boolean;
  skipUnauthorizedRedirect?: boolean;
}

async function apiFetch<T>(endpoint: string, options: ApiFetchOptions = {}): Promise<T> {
  const { suppressErrorLog, skipUnauthorizedRedirect, ...fetchOptions } = options;
  const token = authStorage.getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    ...((fetchOptions.headers as Record<string, string>) || {}),
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const method = String(fetchOptions.method || 'GET').toUpperCase();
  const url = resolveApiUrl(`/api${endpoint}`);

  let res: Response;
  try {
    res = await fetch(url, {
      ...fetchOptions,
      headers,
      credentials: 'include',
    });
  } catch (networkErr: any) {
    const msg = networkErr?.message || 'Network request failed';
    if (!suppressErrorLog) {
      logAppError({
        level: 'error',
        source: 'api',
        title: `API Network Error (${method} ${url})`,
        message: msg,
        details: networkErr?.stack,
      });
    }
    throw networkErr instanceof Error ? networkErr : new Error(msg);
  }

  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text();
  let data: any = null;

  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      const parseMsg = !res.ok
        ? `API request failed with status ${res.status}`
        : contentType.includes('text/html')
        ? 'Received HTML instead of JSON from the API server. Please ensure the backend server is running.'
        : 'Invalid JSON response received from API server.';
      if (!suppressErrorLog) {
        logAppError({
          level: 'error',
          source: 'api',
          title: `API Parse Error (${method} ${url} -> ${res.status})`,
          message: parseMsg,
          details: rawText.slice(0, 500),
        });
      }
      throw new Error(parseMsg);
    }
  }

  if (!res.ok) {
    const errMsg = data?.error || `API request failed with status ${res.status}`;
    if (!suppressErrorLog) {
      logAppError({
        level: 'error',
        source: 'api',
        title: `API ${method} ${url} (${res.status})`,
        message: errMsg,
        details: data ? JSON.stringify(data, null, 2) : undefined,
      });
    }
    if (res.status === 401 && !skipUnauthorizedRedirect) {
      authStorage.removeToken();
      unauthorizedHandler?.();
    }
    throw new Error(errMsg);
  }

  if (data === null || typeof data !== 'object') {
    const emptyMsg = 'Unexpected empty response from API server.';
    if (!suppressErrorLog) {
      logAppError({
        level: 'error',
        source: 'api',
        title: `API Empty Response (${method} ${url})`,
        message: emptyMsg,
      });
    }
    throw new Error(emptyMsg);
  }

  return data as T;
}

function assertValidUserPayload(user: any): UserAccount {
  if (!user || typeof user !== 'object' || typeof user.username !== 'string' || !user.username.trim()) {
    throw new Error('Authentication response did not include a valid user account.');
  }
  return {
    id: String(user.id || ''),
    username: String(user.username),
    displayName: String(user.displayName || user.username),
    createdAt: typeof user.createdAt === 'number' ? user.createdAt : undefined,
  };
}

export const api = {
  // Auth & Profile
  async getMe(opts?: { suppressErrorLog?: boolean }): Promise<{ user: UserAccount }> {
    const data = await apiFetch<{ user?: UserAccount }>('/auth/me', {
      suppressErrorLog: opts?.suppressErrorLog,
      skipUnauthorizedRedirect: true,
    });
    return { user: assertValidUserPayload(data?.user) };
  },

  async login(
    username: string,
    password: string,
    opts?: { rememberMe?: boolean }
  ): Promise<{ user: UserAccount; token: string }> {
    const data = await apiFetch<{ user?: UserAccount; token?: string }>('/auth/login', {
      method: 'POST',
      skipUnauthorizedRedirect: true,
      body: JSON.stringify({
        username,
        password,
        rememberMe: opts?.rememberMe,
      }),
    });
    const user = assertValidUserPayload(data?.user);
    if (!data?.token || typeof data.token !== 'string') {
      throw new Error('Login response did not include a session token.');
    }
    authStorage.setToken(data.token);
    return { user, token: data.token };
  },

  async register(
    username: string,
    password: string,
    displayName?: string,
    opts?: {
      referralCode?: string;
      rememberMe?: boolean;
      inputMethod?: 'email' | 'phone';
    }
  ): Promise<{ user: UserAccount; token: string }> {
    const data = await apiFetch<{ user?: UserAccount; token?: string }>('/auth/register', {
      method: 'POST',
      skipUnauthorizedRedirect: true,
      body: JSON.stringify({
        username,
        password,
        displayName,
        referralCode: opts?.referralCode,
        rememberMe: opts?.rememberMe,
        inputMethod: opts?.inputMethod,
      }),
    });
    const user = assertValidUserPayload(data?.user);
    if (!data?.token || typeof data.token !== 'string') {
      throw new Error('Registration response did not include a session token.');
    }
    authStorage.setToken(data.token);
    return { user, token: data.token };
  },

  // Active Session Management
  async getSessions(): Promise<{ sessions: UserSession[] }> {
    return apiFetch('/auth/sessions');
  },

  async revokeSession(sessionId: string): Promise<{ success: boolean }> {
    return apiFetch(`/auth/sessions/${sessionId}`, {
      method: 'DELETE',
    });
  },

  async revokeOtherSessions(): Promise<{ success: boolean }> {
    return apiFetch('/auth/sessions', {
      method: 'DELETE',
    });
  },

  async logout(): Promise<void> {
    const token = authStorage.getToken();
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
    authStorage.removeToken();
    try {
      await fetch(resolveApiUrl('/api/auth/logout'), {
        method: 'POST',
        headers,
        credentials: 'include',
      });
    } catch {
      // Ignore network errors during logout cleanup
    }
  },

  // Portfolio
  async getPortfolio(): Promise<{ portfolio: Portfolio }> {
    return apiFetch('/portfolio');
  },

  async getPortfolioHistory(days: number = 30): Promise<PortfolioHistorySummary> {
    return apiFetch(`/portfolio/history?days=${encodeURIComponent(String(days))}`);
  },

  async refillFaucet(
    account: 'spot' | 'futures' | 'funding',
    amount: number = 10
  ): Promise<{ success: boolean; message: string; portfolio: Portfolio }> {
    return apiFetch('/portfolio/faucet', {
      method: 'POST',
      body: JSON.stringify({ account, amount }),
    });
  },

  async claimCrypto(
    asset: string,
    amount: number
  ): Promise<{ success: boolean; message: string; portfolio: Portfolio }> {
    return apiFetch('/portfolio/faucet-crypto', {
      method: 'POST',
      body: JSON.stringify({ asset, amount }),
    });
  },

  async resetPortfolio(
    amount: number = 10
  ): Promise<{ success: boolean; amount: number; portfolio: Portfolio }> {
    return apiFetch('/portfolio/reset', {
      method: 'POST',
      body: JSON.stringify({ amount }),
    });
  },

  async spotTrade(
    asset: string,
    side: 'buy' | 'sell',
    amount: number,
    price: number
  ): Promise<{ success: boolean; historyId?: string; portfolio: Portfolio }> {
    return apiFetch('/portfolio/spot-trade', {
      method: 'POST',
      body: JSON.stringify({ asset, side, amount, price }),
    });
  },

  // Positions
  async getPositions(): Promise<{ positions: Position[] }> {
    return apiFetch('/positions');
  },

  async openPosition(pos: {
    symbol: string;
    side: 'long' | 'short';
    entryPrice: number;
    size: number;
    leverage: number;
    margin: number;
    marginType?: 'cross' | 'isolated';
    marginMode?: 'cross' | 'isolated';
    orderType?: 'market' | 'limit' | 'stop_limit';
    stopLoss?: number;
    takeProfit?: number;
    liquidationPrice: number;
  }): Promise<{ success: boolean; positionId: string; historyId?: string; portfolio: Portfolio }> {
    return apiFetch('/positions', {
      method: 'POST',
      body: JSON.stringify(pos),
    });
  },

  async closePosition(
    positionId: string,
    closePrice: number,
    realizedPnl: number,
    reason?: 'manual' | 'tp' | 'sl' | 'liquidation'
  ): Promise<{ success: boolean; returnFunds: number; historyId?: string; portfolio: Portfolio }> {
    return apiFetch('/positions/close', {
      method: 'POST',
      body: JSON.stringify({ positionId, closePrice, realizedPnl, reason }),
    });
  },

  async updatePosition(
    positionId: string,
    updates: { stopLoss?: number; takeProfit?: number }
  ): Promise<{ success: boolean }> {
    return apiFetch(`/positions/${positionId}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  // Orders
  async getOrders(): Promise<{ orders: Order[] }> {
    return apiFetch('/orders');
  },

  async createOrder(order: {
    symbol: string;
    side: 'buy' | 'sell' | 'long' | 'short';
    type: 'market' | 'limit' | 'stop_limit' | 'stop';
    mode: 'spot' | 'futures';
    marginMode?: 'cross' | 'isolated';
    leverage?: number;
    price: number;
    amount: number;
    takeProfit?: number;
    stopLoss?: number;
  }): Promise<{ success: boolean; orderId: string; portfolio: Portfolio }> {
    return apiFetch('/orders', {
      method: 'POST',
      body: JSON.stringify(order),
    });
  },

  async fillOrder(
    orderId: string,
    execPrice?: number
  ): Promise<{ success: boolean; positionId?: string; historyId?: string; portfolio: Portfolio }> {
    return apiFetch(`/orders/${orderId}/fill`, {
      method: 'POST',
      body: JSON.stringify({ execPrice }),
    });
  },

  async cancelOrder(
    orderId: string
  ): Promise<{ success: boolean; historyId?: string; portfolio: Portfolio }> {
    return apiFetch(`/orders/${orderId}`, {
      method: 'DELETE',
    });
  },

  async getOrderHistory(): Promise<{ history: Order[] }> {
    return apiFetch('/history');
  },

  // Transfers
  async getTransfers(): Promise<{
    transfers: Array<{
      id: string;
      asset: string;
      amount: number;
      fromAccount: string;
      toAccount: string;
      timestamp: number;
    }>;
  }> {
    return apiFetch('/transfers');
  },

  async transfer(data: {
    asset: string;
    amount: number;
    fromAccount: string;
    toAccount: string;
  }): Promise<{ success: boolean; transferId: string; portfolio: Portfolio }> {
    return apiFetch('/transfers', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Notifications Persistence
  async getNotifications(): Promise<{ notifications: NotificationItem[] }> {
    return apiFetch('/notifications');
  },

  async createNotification(notif: {
    type?: 'info' | 'success' | 'warning' | 'error';
    category?: 'trade' | 'order' | 'liquidation' | 'alert' | 'transfer' | 'system';
    title: string;
    message: string;
    link?: string;
  }): Promise<{ success: boolean; notification: NotificationItem }> {
    return apiFetch('/notifications', {
      method: 'POST',
      body: JSON.stringify(notif),
    });
  },

  async markAllNotificationsRead(): Promise<{ success: boolean }> {
    return apiFetch('/notifications/read-all', {
      method: 'PATCH',
    });
  },

  async markNotificationRead(id: string): Promise<{ success: boolean }> {
    return apiFetch(`/notifications/${id}/read`, {
      method: 'PATCH',
    });
  },

  async clearNotifications(): Promise<{ success: boolean }> {
    return apiFetch('/notifications', {
      method: 'DELETE',
    });
  },

  async deleteNotification(id: string): Promise<{ success: boolean }> {
    return apiFetch(`/notifications/${id}`, {
      method: 'DELETE',
    });
  },

  // Price Alerts Persistence
  async getPriceAlerts(): Promise<{ alerts: PriceAlert[] }> {
    return apiFetch('/alerts');
  },

  async createPriceAlert(data: {
    symbol: string;
    targetPrice: number;
    condition: 'above' | 'below';
  }): Promise<{ success: boolean; alert: PriceAlert }> {
    return apiFetch('/alerts', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async updatePriceAlert(
    id: string,
    updates: { active?: boolean; triggered?: boolean }
  ): Promise<{ success: boolean }> {
    return apiFetch(`/alerts/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    });
  },

  async deletePriceAlert(id: string): Promise<{ success: boolean }> {
    return apiFetch(`/alerts/${id}`, {
      method: 'DELETE',
    });
  },

  // User Preferences Persistence
  async getPreferences(): Promise<{ preferences: UserPreferences }> {
    return apiFetch('/preferences');
  },

  async updatePreferences(prefs: Partial<UserPreferences>): Promise<{ success: boolean }> {
    return apiFetch('/preferences', {
      method: 'PUT',
      body: JSON.stringify(prefs),
    });
  },

  // MongoDB Diagnostics
  async getDbHealth(): Promise<DbHealth> {
    return apiFetch('/health/db');
  },

  // AI Technical Market Analysis
  async generateAiAnalysis(payload: {
    symbol: string;
    price: number;
    change24h: number;
    high24h: number;
    low24h: number;
    volume24h: number;
    recentCandles: Array<{ close: number }>;
    rsi?: number;
    ma20?: number;
    ma50?: number;
  }): Promise<{ success: boolean; analysis: AiMarketAnalysis; error?: string }> {
    return apiFetch('/ai-analysis', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
