export type MarketCategory = 'All' | 'Layer 1' | 'Layer 2' | 'DeFi' | 'AI' | 'Meme' | 'Other';

export interface TradingPair {
  symbol: string;           // e.g. "BTC/USDT"
  baseAsset: string;        // e.g. "BTC"
  quoteAsset: string;       // e.g. "USDT"
  price: number;
  change24h: number;
  high24h: number;
  low24h: number;
  volume24h: number;        // in USDT
  precision: number;        // decimal places for price
  amountPrecision: number;  // decimal places for order size
  category: MarketCategory;
  sparkline: number[];
}

export interface Candle {
  time: number; // timestamp in ms
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface OrderBookEntry {
  price: number;
  amount: number;
  total: number;
}

export interface Trade {
  id: string;
  price: number;
  amount: number;
  time: string;
  type: 'buy' | 'sell';
}

export type OrderType = 'limit' | 'market' | 'stop_limit';
export type OrderSide = 'buy' | 'sell';
export type TradingMode = 'spot' | 'futures';
export type MarginMode = 'cross' | 'isolated';

export interface Order {
  id: string;
  symbol: string;
  type: OrderType;
  side: OrderSide;
  mode: TradingMode;
  marginMode?: MarginMode;
  price: number;
  amount: number;
  filled: number;
  status: 'open' | 'filled' | 'cancelled' | 'closed';
  createdAt: string;
  leverage?: number;
  triggerPrice?: number;
  takeProfit?: number;
  stopLoss?: number;
  positionSide?: 'long' | 'short';
  pnl?: number;
  pnlPercentage?: number;
}

export interface Position {
  id: string;
  symbol: string;
  side: 'long' | 'short';
  leverage: number;
  entryPrice: number;
  markPrice: number;
  size: number;          // Position size in base coin (e.g. BTC)
  margin: number;        // USDT margin locked
  marginMode: MarginMode;
  pnl: number;           // USDT profit/loss
  pnlPercentage: number; // ROI %
  liquidationPrice: number;
  takeProfit?: number;
  stopLoss?: number;
  createdAt: string;
}

export interface Portfolio {
  usdtBalance: number;                   // Futures USDT
  fundingUsdt?: number;                  // Funding USDT balance
  copyUsdt?: number;                     // Copy Trading USDT balance
  earnUsdt?: number;                     // Auto Earn USDT balance
  spotBalances: Record<string, number>;  // e.g. { USDT: 5000, BTC: 0.25, ETH: 2.5, SOL: 15.0 }
}

export type UserPortfolio = Portfolio;

export type ChartTimeframe = '1m' | '3m' | '5m' | '15m' | '30m' | '1h' | '2h' | '4h' | '1d' | '3d' | '1w' | '1M' | '1D';
export type ChartMode = 'candles' | 'line' | 'depth';
export type DrawingTool = 'none' | 'trendline' | 'horizontal' | 'fibonacci';

export interface DrawingItem {
  id: string;
  type: DrawingTool;
  startX?: number; // Candle index or price/time
  startY?: number; // Price
  endX?: number;
  endY?: number;
  price?: number;  // For horizontal line
  color?: string;
}

export type NotificationCategory = 'trade' | 'order' | 'liquidation' | 'alert' | 'transfer' | 'system';

export interface NotificationItem {
  id: string;
  type: 'info' | 'success' | 'warning' | 'error';
  category?: NotificationCategory;
  title: string;
  message: string;
  time: string;
  isRead?: boolean;
  link?: string;
  createdAt?: number | string;
  durationMs?: number;
}

export interface AiMarketAnalysis {
  symbol: string;
  bias: 'Bullish' | 'Bearish' | 'Neutral';
  confidenceScore: number;
  summary: string;
  supportLevels: string[];
  resistanceLevels: string[];
  technicalHighlights: string[];
  recommendedStrategy: {
    action: string;
    entryZone: string;
    targetPrice: string;
    stopLossPrice: string;
    riskRewardRatio: string;
  };
}

export interface PriceAlert {
  id: string;
  symbol: string;
  targetPrice: number;
  condition: 'above' | 'below';
  active: boolean;
  triggered?: boolean;
  createdAt: string;
}

export interface UserAccount {
  id: string;
  username: string;
  displayName: string;
  createdAt?: number;
}

export interface DbHealthDiagnostics {
  runtime: 'railway' | 'external';
  railwayService: string | null;
  railwayEnvironment: string | null;
  detectedKeys: Array<{
    key: string;
    state: 'uri' | 'host-only' | 'unexpanded-template' | 'empty' | 'other';
  }>;
}

export interface DbHealth {
  status: 'connected' | 'error' | 'connecting';
  mode: 'mongodb_railway' | 'mongodb';
  latencyMs: number;
  url: string;
  metrics?: {
    users: number;
    activePositions: number;
    activeOrders: number;
  };
  diagnostics?: DbHealthDiagnostics;
  error?: string;
}

export interface UserSession {
  id: string;
  userId: string;
  userAgent?: string;
  ipAddress?: string;
  createdAt: number;
  lastActiveAt: number;
  expiresAt: number;
  isCurrent: boolean;
  deviceType?: 'desktop' | 'mobile' | 'tablet';
  browser?: string;
  os?: string;
}

export interface UserPreferences {
  favorites: string[];
  theme: 'dark' | 'light';
  soundEnabled: boolean;
  chartTimeframe: string;
  activeSymbol: string;
  favTimeframes?: ChartTimeframe[];
  chartDrawings?: Record<string, any[]>;
}

export interface PortfolioHistoryPoint {
  date: string;
  label: string;
  balance: number;
  spotValue?: number;
  futuresValue?: number;
  earnValue?: number;
  isSnapshot?: boolean;
}

export interface PortfolioHistorySummary {
  success?: boolean;
  days: number;
  currentBalance: number;
  startBalance: number;
  changeUsd: number;
  changePercent: number;
  highBalance: number;
  lowBalance: number;
  history: PortfolioHistoryPoint[];
}

