import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { runWithDbRetry } from "../db";
import { AuthError } from "../utils/http";

export const SESSION_COOKIE_NAME = "nexus_auth_token";
const REMEMBER_ME_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const EPHEMERAL_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export function hashSessionToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

function isSecureRequest(req: Request): boolean {
  return Boolean(
    req.secure ||
      String(req.headers["x-forwarded-proto"] || "")
        .toLowerCase()
        .includes("https")
  );
}

export async function createInternalSession(
  userId: string,
  req: Request,
  rememberMe: boolean = true
): Promise<{ token: string; expiresAt: number }> {
  const rawToken = crypto.randomBytes(36).toString("base64url");
  const tokenHash = hashSessionToken(rawToken);
  const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
  const userAgent = (req.headers["user-agent"] as string) || "Unknown Browser / Client";
  const rawIp =
    (req.headers["x-forwarded-for"] as string) || req.socket.remoteAddress || "127.0.0.1";
  const ipAddress = rawIp.split(",")[0].trim();
  const now = Date.now();
  const ttlMs = rememberMe ? REMEMBER_ME_TTL_MS : EPHEMERAL_SESSION_TTL_MS;
  const expiresAt = now + ttlMs;

  await runWithDbRetry((cols) =>
    cols.userSessions.updateOne(
      { id: sessionId },
      {
        $setOnInsert: {
          id: sessionId,
          userId,
          token: tokenHash,
          userAgent,
          ipAddress,
          createdAt: now,
          lastActiveAt: now,
          expiresAt,
        },
      },
      { upsert: true }
    )
  );

  return { token: rawToken, expiresAt };
}

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function extractSessionToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const bearer = authHeader.substring(7).trim();
    if (bearer && bearer !== "undefined" && bearer !== "null") {
      return bearer;
    }
  }
  const cookies = parseCookieHeader(req.headers.cookie);
  const cookieToken = cookies[SESSION_COOKIE_NAME]?.trim();
  if (cookieToken && cookieToken !== "undefined" && cookieToken !== "null") {
    return cookieToken;
  }
  return null;
}

export function setSessionCookie(
  req: Request,
  res: Response,
  rawToken: string,
  rememberMe: boolean = true
) {
  const isHttps = isSecureRequest(req);
  const maxAgeSec = Math.floor(REMEMBER_ME_TTL_MS / 1000);
  const attrs = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    "Path=/",
    ...(rememberMe ? [`Max-Age=${maxAgeSec}`] : []),
    "HttpOnly",
    isHttps ? "SameSite=None" : "SameSite=Lax",
    ...(isHttps ? ["Secure", "Partitioned"] : []),
  ];
  res.setHeader("Set-Cookie", attrs.join("; "));
}

export function clearSessionCookie(req: Request, res: Response) {
  const isHttps = isSecureRequest(req);
  const attrs = [
    `${SESSION_COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    isHttps ? "SameSite=None" : "SameSite=Lax",
    ...(isHttps ? ["Secure", "Partitioned"] : []),
  ];
  res.setHeader("Set-Cookie", attrs.join("; "));
}

function getExpectedRequestHost(req: Request): string {
  const forwarded = String(req.headers["x-forwarded-host"] || "").split(",")[0].trim();
  const host = forwarded || String(req.headers.host || "").trim();
  return host.toLowerCase();
}

function extractOriginHost(rawUrl: string | undefined): string {
  if (!rawUrl) return "";
  try {
    return new URL(rawUrl).host.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Protects cookie-authenticated state-changing requests against cross-site request forgery
 * while keeping Bearer token API clients and iframe preview environments working seamlessly.
 */
export function verifyCsrfProtection(req: Request, res: Response, next: NextFunction) {
  const method = req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }

  // Requests using an explicit Authorization: Bearer token are immune to CSRF cookie replay
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    return next();
  }

  const cookies = parseCookieHeader(req.headers.cookie);
  const hasSessionCookie = Boolean(cookies[SESSION_COOKIE_NAME]);
  if (!hasSessionCookie) {
    return next();
  }

  // Custom header set by the SPA fetch wrapper cannot be sent by plain cross-site HTML forms
  const requestedWith = String(req.headers["x-requested-with"] || "").trim();
  if (requestedWith === "XMLHttpRequest") {
    return next();
  }

  const expectedHost = getExpectedRequestHost(req);
  const configuredOrigin = process.env.ALLOWED_ORIGIN?.trim();
  const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const refererHeader = typeof req.headers.referer === "string" ? req.headers.referer : "";

  if (configuredOrigin && originHeader === configuredOrigin) {
    return next();
  }

  const originHost = extractOriginHost(originHeader) || extractOriginHost(refererHeader);
  if (expectedHost && originHost && originHost === expectedHost) {
    return next();
  }

  return res.status(403).json({ error: "Cross-site request blocked: missing request verification header or origin match." });
}

export async function getAuthUserId(req: Request): Promise<string> {
  const token = extractSessionToken(req);
  if (!token) {
    throw new AuthError("Authentication required. No authorization token provided.");
  }
  const tokenHash = hashSessionToken(token);
  const { cols, session } = await runWithDbRetry(async (c) => {
    const found = await c.userSessions.findOne({
      token: tokenHash,
      expiresAt: { $gt: Date.now() },
    });
    return { cols: c, session: found };
  });

  if (!session || typeof session.userId !== "string" || !session.userId) {
    throw new AuthError("Session expired or invalid token. Please log in again.");
  }

  cols.userSessions
    .updateOne({ id: session.id }, { $set: { lastActiveAt: Date.now() } })
    .catch(() => {});

  return session.userId;
}
