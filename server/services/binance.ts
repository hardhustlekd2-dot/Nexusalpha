const BINANCE_BASES = [
  "https://data-api.binance.vision/api/v3",
  "https://api.binance.com/api/v3",
];

export async function fetchBinanceJson(pathAndQuery: string, timeoutMs: number = 9000): Promise<any> {
  let lastError: any = null;
  for (const base of BINANCE_BASES) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(`${base}${pathAndQuery}`, { signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) {
        return await res.json();
      }
      lastError = new Error(`Binance status ${res.status}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("Unable to reach Binance market feed");
}

function countStepDecimals(stepStr: string | undefined, fallback: number): number {
  if (!stepStr) return fallback;
  const trimmed = stepStr.replace(/0+$/, "");
  const dot = trimmed.indexOf(".");
  if (dot === -1) return 0;
  return Math.max(0, trimmed.length - dot - 1);
}

const LAYER1_ASSETS = new Set([
  "BTC", "ETH", "SOL", "BNB", "XRP", "ADA", "AVAX", "DOT", "TON", "SUI", "SEI",
  "NEAR", "ATOM", "TIA", "APT", "TRX", "LTC", "BCH", "ETC", "ALGO", "ICP", "HBAR",
  "FIL", "XLM", "VET", "FTM", "S", "KAS", "INJ", "MOVE", "BERA", "EGLD", "XTZ",
  "EOS", "NEO", "KAVA", "IOTA", "ROSE", "ONE", "MINA", "ASTR", "CSPR", "ZEC",
  "DASH", "XMR", "QTUM", "WAVES", "CELO", "GLMR", "FLOW", "KSM", "ZIL", "ICX",
  "ONT", "THETA", "CFX", "RUNE", "CORE", "OM", "TAO",
]);

const LAYER2_ASSETS = new Set([
  "ARB", "OP", "MATIC", "POL", "STRK", "ZK", "METIS", "MANTA", "IMX", "LINEA",
  "SCROLL", "BLAST", "LRC", "CTSI", "CELR", "ALT", "MERL", "MODE", "STX", "CKB",
  "MNT", "ZETA", "CYBER", "SCR",
]);

const DEFI_ASSETS = new Set([
  "UNI", "AAVE", "LINK", "MKR", "CRV", "LDO", "SNX", "COMP", "SUSHI", "DYDX",
  "GMX", "JUP", "ENA", "PENDLE", "ONDO", "1INCH", "CAKE", "RAY", "AERO", "YFI",
  "BAL", "KNC", "FXS", "CVX", "RPL", "ETHFI", "EIGEN", "KMNO", "MORPHO", "LQTY",
  "SPELL", "UMA", "BNT", "NMR", "ZRX", "BAND", "TRB", "PYTH", "API3", "JOE",
  "RDNT", "GNS", "PERP", "SYN", "STG", "MAV", "OSMO", "ALPACA", "BAKE",
  "XVS", "LISTA", "COW", "USUAL", "SKY", "RSR", "AMP",
]);

const AI_ASSETS = new Set([
  "TAO", "FET", "RNDR", "RENDER", "WLD", "ARKM", "AGIX", "OCEAN", "AKT", "AR",
  "GRT", "VIRTUAL", "AI16Z", "AIXBT", "IO", "AI", "NFP", "PHB", "CTXC", "RLC",
  "GLM", "NKN", "THETA", "JASMY", "LPT", "CGPT", "COOKIE", "KAITO", "SHELL", "SAHARA",
]);

const MEME_ASSETS = new Set([
  "DOGE", "SHIB", "PEPE", "WIF", "BONK", "FLOKI", "BOME", "MEME", "PEOPLE", "NEIRO",
  "PNUT", "TURBO", "MOG", "POPCAT", "PENGU", "TRUMP", "FARTCOIN", "1000SATS", "ORDI",
  "DOGS", "HMSTR", "CATI", "NOT", "ACT", "TST", "BABYDOGE", "MEW", "SPX", "ANIME",
]);

export function classifyAssetCategory(
  baseAsset: string
): "Layer 1" | "Layer 2" | "DeFi" | "AI" | "Meme" | "Other" {
  const asset = baseAsset.toUpperCase();
  if (AI_ASSETS.has(asset)) return "AI";
  if (MEME_ASSETS.has(asset)) return "Meme";
  if (LAYER2_ASSETS.has(asset)) return "Layer 2";
  if (DEFI_ASSETS.has(asset)) return "DeFi";
  if (LAYER1_ASSETS.has(asset)) return "Layer 1";
  return "Other";
}

export interface ExchangePairMeta {
  binanceSymbol: string;
  symbol: string;
  baseAsset: string;
  quoteAsset: string;
  precision: number;
  amountPrecision: number;
  category: "Layer 1" | "Layer 2" | "DeFi" | "AI" | "Meme" | "Other";
}

let exchangeInfoCache: { pairs: ExchangePairMeta[]; fetchedAt: number } | null = null;
let allTickers24hCache: { list: any[]; fetchedAt: number } | null = null;
const sparklineCache = new Map<string, { data: number[]; fetchedAt: number }>();
const dailyKlineCache = new Map<string, { ts: number; byDate: Map<string, number> }>();

export async function getExchangeUsdtPairs(): Promise<ExchangePairMeta[]> {
  if (exchangeInfoCache && Date.now() - exchangeInfoCache.fetchedAt < 30 * 60_000) {
    return exchangeInfoCache.pairs;
  }
  const info = await fetchBinanceJson("/exchangeInfo", 12000);
  if (!info || !Array.isArray(info.symbols)) {
    throw new Error("Invalid exchangeInfo response from Binance");
  }

  const pairs: ExchangePairMeta[] = [];
  const leveragedSuffix = /(UP|DOWN|BULL|BEAR)$/;

  for (const s of info.symbols) {
    if (s.status !== "TRADING" || s.quoteAsset !== "USDT") continue;
    if (s.isSpotTradingAllowed === false) continue;
    const base = String(s.baseAsset || "").toUpperCase();
    if (!base || leveragedSuffix.test(base)) continue;

    const priceFilter = Array.isArray(s.filters)
      ? s.filters.find((f: any) => f.filterType === "PRICE_FILTER")
      : null;
    const lotFilter = Array.isArray(s.filters)
      ? s.filters.find((f: any) => f.filterType === "LOT_SIZE")
      : null;

    const precision = Math.min(8, Math.max(1, countStepDecimals(priceFilter?.tickSize, 2)));
    const amountPrecision = Math.min(6, Math.max(0, countStepDecimals(lotFilter?.stepSize, 4)));

    pairs.push({
      binanceSymbol: String(s.symbol).toUpperCase(),
      symbol: `${base}/USDT`,
      baseAsset: base,
      quoteAsset: "USDT",
      precision,
      amountPrecision,
      category: classifyAssetCategory(base),
    });
  }

  exchangeInfoCache = { pairs, fetchedAt: Date.now() };
  return pairs;
}

export async function getAll24hTickersRaw(): Promise<any[]> {
  if (allTickers24hCache && Date.now() - allTickers24hCache.fetchedAt < 8_000) {
    return allTickers24hCache.list;
  }
  const raw = await fetchBinanceJson("/ticker/24hr", 12000);
  if (!Array.isArray(raw)) {
    throw new Error("Invalid 24hr ticker feed from Binance");
  }
  allTickers24hCache = { list: raw, fetchedAt: Date.now() };
  return raw;
}

export function getCachedSparkline(binSym: string): number[] {
  return sparklineCache.get(binSym)?.data || [];
}

export async function getSparklineForSymbol(binSym: string): Promise<number[]> {
  const cached = sparklineCache.get(binSym);
  if (cached && Date.now() - cached.fetchedAt < 180_000) {
    return cached.data;
  }
  try {
    const raw = await fetchBinanceJson(
      `/klines?symbol=${encodeURIComponent(binSym)}&interval=1h&limit=24`,
      7000
    );
    if (Array.isArray(raw)) {
      const closes = raw.map((k: any) => parseFloat(k[4])).filter((n: number) => Number.isFinite(n));
      sparklineCache.set(binSym, { data: closes, fetchedAt: Date.now() });
      return closes;
    }
  } catch {
    // Return cached if previously fetched
  }
  return cached?.data || [];
}

export async function getDailyCloseMap(asset: string, days: number): Promise<Map<string, number>> {
  const clean = asset.trim().toUpperCase();
  if (!clean || clean === "USDT") return new Map();
  const key = `${clean}USDT_${days}`;
  const cached = dailyKlineCache.get(key);
  if (cached && Date.now() - cached.ts < 5 * 60_000) {
    return cached.byDate;
  }
  const byDate = new Map<string, number>();
  try {
    const raw = await fetchBinanceJson(
      `/klines?symbol=${encodeURIComponent(`${clean}USDT`)}&interval=1d&limit=${Math.min(95, days + 2)}`,
      6000
    );
    if (Array.isArray(raw)) {
      for (const k of raw) {
        if (Array.isArray(k) && k.length >= 5) {
          const openTs = Number(k[0]);
          const closePrice = Number(k[4]);
          if (Number.isFinite(openTs) && Number.isFinite(closePrice) && closePrice > 0) {
            const dateStr = new Date(openTs).toISOString().slice(0, 10);
            byDate.set(dateStr, closePrice);
          }
        }
      }
    }
    dailyKlineCache.set(key, { ts: Date.now(), byDate });
  } catch {
    // Non-fatal: falls back to current ticker price
  }
  return byDate;
}
