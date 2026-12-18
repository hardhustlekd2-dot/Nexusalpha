import { Response } from "express";
import { DbUnavailableError } from "../db";

export class AuthError extends Error {
  status = 401;
  constructor(message: string) {
    super(message);
    this.name = "AuthError";
  }
}

export function asCleanString(val: unknown): string {
  return typeof val === "string" ? val.trim() : "";
}

export function asAssetCode(val: unknown): string {
  const s = asCleanString(val).toUpperCase();
  return /^[A-Z0-9]{1,20}$/.test(s) ? s : "";
}

/**
 * Canonical account identifier normalization shared with the frontend LoginPage & UserAuthModal.
 * Preserves compatibility with accounts created via email, phone, or username.
 */
export function normalizeAccountIdentifier(
  rawInput: string,
  method?: "email" | "phone" | "username"
): string {
  const trimmed = asCleanString(rawInput);
  if (!trimmed) return "";

  if (method === "phone") {
    const digits = trimmed.replace(/\D/g, "");
    return digits ? `trader_${digits}` : "";
  }

  if (method === "email" || trimmed.includes("@")) {
    const localPart = trimmed.split("@")[0] || "";
    return localPart.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
  }

  return trimmed.replace(/[^a-zA-Z0-9_]/g, "_").toLowerCase();
}

/**
 * Returns deduplicated candidate usernames for login lookup so both canonically normalized
 * identifiers and legacy raw-lowercase usernames (if any exist) match seamlessly.
 */
export function buildLoginUsernameCandidates(rawInput: string): string[] {
  const rawLower = asCleanString(rawInput).toLowerCase();
  if (!rawLower) return [];

  const canonical = normalizeAccountIdentifier(rawInput);
  const candidates = new Set<string>();
  if (canonical) candidates.add(canonical);
  candidates.add(rawLower);
  return Array.from(candidates);
}

export function normalizePairSymbol(raw: unknown): string {
  const s = typeof raw === "string" && raw.trim() ? raw.trim().toUpperCase() : "BTC/USDT";
  if (s.includes("/")) return s;
  if (s.endsWith("USDT") && s.length > 4) {
    return `${s.slice(0, -4)}/USDT`;
  }
  return s;
}

export function extractBaseAsset(symbol: string): string {
  const norm = normalizePairSymbol(symbol);
  return norm.split("/")[0].replace(/USDT$/i, "").trim().toUpperCase();
}

export function calcServerLiquidationPrice(
  entryPrice: number,
  side: "long" | "short",
  leverage: number
): number {
  const lev = Math.max(1, Math.min(200, Number(leverage) || 10));
  const mm = 0.005;
  if (side === "long") {
    return Math.max(0, entryPrice * (1 - 1 / lev + mm));
  }
  return entryPrice * (1 + 1 / lev - mm);
}

export function calcServerFuturesPnl(
  entryPrice: number,
  closePrice: number,
  size: number,
  side: "long" | "short"
): number {
  const diff = closePrice - entryPrice;
  const raw = side === "long" ? diff * size : -diff * size;
  return Number(raw.toFixed(2));
}

export function isTransientMongoNetworkError(err: any): boolean {
  if (!err) return false;
  const name = String(err.name || "");
  const code = String(err.code || "").toUpperCase();
  const msg = String(err.message || "").toLowerCase();
  return (
    name.includes("MongoNetworkError") ||
    name.includes("MongoNetworkTimeoutError") ||
    name.includes("MongoServerSelectionError") ||
    name.includes("MongoTimeoutError") ||
    name.includes("MongoNotConnectedError") ||
    name.includes("MongoTopologyClosedError") ||
    name.includes("MongoPoolClearedError") ||
    name.includes("MongoPoolClosedError") ||
    code === "ECONNRESET" ||
    code === "ECONNREFUSED" ||
    code === "EPIPE" ||
    code === "ETIMEDOUT" ||
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "EHOSTUNREACH" ||
    code === "ENETUNREACH" ||
    msg.includes("econnreset") ||
    msg.includes("econnrefused") ||
    msg.includes("epipe") ||
    msg.includes("etimedout") ||
    msg.includes("enotfound") ||
    msg.includes("eai_again") ||
    msg.includes("socket hang up") ||
    msg.includes("connection closed") ||
    msg.includes("pool closed") ||
    msg.includes("pool was cleared") ||
    msg.includes("topology was destroyed") ||
    msg.includes("topology is closed") ||
    msg.includes("client must be connected") ||
    msg.includes("timed out")
  );
}

export function isDbConnectionError(err: any): boolean {
  if (!err) return false;
  if (err instanceof DbUnavailableError || err?.status === 503) return true;
  if (isTransientMongoNetworkError(err)) return true;
  const name = String(err.name || "");
  const msg = String(err.message || "").toLowerCase();
  return (
    name.includes("MongoServerError") ||
    name.includes("MongoParseError") ||
    msg.includes("serverselection") ||
    msg.includes("authentication failed") ||
    msg.includes("db_private_url") ||
    msg.includes("mongo_public_url")
  );
}

export function handleRouteError(res: Response, err: any, fallbackStatus: number = 500) {
  if (err instanceof AuthError || err?.status === 401) {
    return res.status(401).json({ error: err.message || "Authentication required" });
  }
  if (isDbConnectionError(err)) {
    const rawMsg = String(err?.message || "Cannot connect to MongoDB server").replace(/\.+$/, "");
    return res.status(503).json({
      error: `Database unavailable: ${rawMsg}.`,
    });
  }
  return res.status(fallbackStatus).json({ error: err?.message || "Internal server error" });
}
