import { Router, Request, Response } from "express";
import bcrypt from "bcryptjs";
import { runWithDbRetry } from "../db";
import {
  createInternalSession,
  extractSessionToken,
  setSessionCookie,
  clearSessionCookie,
  getAuthUserId,
  hashSessionToken,
} from "../middleware/auth";
import {
  asCleanString,
  normalizeAccountIdentifier,
  buildLoginUsernameCandidates,
  isDbConnectionError,
  handleRouteError,
} from "../utils/http";

const router = Router();

router.post("/auth/register", async (req: Request, res: Response) => {
  try {
    const rawUsername = asCleanString(req.body?.username);
    const inputMethod =
      req.body?.inputMethod === "email" || req.body?.inputMethod === "phone"
        ? req.body.inputMethod
        : undefined;
    const cleanUsername = normalizeAccountIdentifier(rawUsername, inputMethod);
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";
    const rawDisplayName = asCleanString(req.body?.displayName);
    const rawReferralCode = asCleanString(req.body?.referralCode).toUpperCase().slice(0, 32);
    const rememberMe = req.body?.rememberMe !== false;

    if (!cleanUsername || !rawPassword) {
      return res.status(400).json({ error: "Username and password required" });
    }
    if (rawPassword.length < 4) {
      return res.status(400).json({ error: "Password must be at least 4 characters" });
    }

    const userId = `usr_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
    const passwordHash = await bcrypt.hash(rawPassword, 10);
    const now = Date.now();
    const finalDisplayName = rawDisplayName || cleanUsername;

    const result = await runWithDbRetry(async (cols) => {
      const existing = await cols.users.findOne(
        { username: cleanUsername },
        { projection: { id: 1 } }
      );

      if (existing && existing.id !== userId) {
        return { conflict: true as const };
      }

      if (!existing) {
        try {
          await cols.users.insertOne({
            id: userId,
            username: cleanUsername,
            passwordHash,
            displayName: finalDisplayName,
            referralCode: rawReferralCode || null,
            createdAt: now,
          });
        } catch (insertErr: any) {
          if (insertErr?.code === 11000) {
            const verifyOwn = await cols.users.findOne(
              { id: userId },
              { projection: { id: 1 } }
            );
            if (!verifyOwn) {
              return { conflict: true as const };
            }
          } else {
            throw insertErr;
          }
        }
      }

      await Promise.all([
        cols.portfolios.updateOne(
          { userId },
          {
            $setOnInsert: {
              userId,
              usdtBalance: 10.0,
              fundingUsdt: 0.0,
              copyUsdt: 0.0,
              earnUsdt: 0.0,
              updatedAt: now,
            },
          },
          { upsert: true }
        ),
        ...[
          { id: `sb_usdt_${userId}`, asset: "USDT", amount: 10.0 },
          { id: `sb_btc_${userId}`, asset: "BTC", amount: 0.001 },
          { id: `sb_eth_${userId}`, asset: "ETH", amount: 0.01 },
          { id: `sb_sol_${userId}`, asset: "SOL", amount: 0.1 },
        ].map((sb) =>
          cols.spotBalances.updateOne(
            { userId, asset: sb.asset },
            {
              $setOnInsert: {
                id: sb.id,
                userId,
                asset: sb.asset,
                amount: sb.amount,
                updatedAt: now,
              },
            },
            { upsert: true }
          )
        ),
        cols.userPreferences.updateOne(
          { userId },
          {
            $setOnInsert: {
              userId,
              favorites: ["BTC/USDT", "ETH/USDT", "SOL/USDT"],
              theme: "dark",
              soundEnabled: true,
              chartTimeframe: "1h",
              activeSymbol: "BTC/USDT",
              updatedAt: now,
            },
          },
          { upsert: true }
        ),
      ]);

      return { conflict: false as const };
    });

    if (result.conflict) {
      return res.status(400).json({ error: "Account with this identifier already exists" });
    }

    const { token } = await createInternalSession(userId, req, rememberMe);
    setSessionCookie(req, res, token, rememberMe);

    res.json({
      success: true,
      user: {
        id: userId,
        username: cleanUsername,
        displayName: finalDisplayName,
      },
      token,
    });
  } catch (err: any) {
    if (!isDbConnectionError(err)) {
      console.error("Register error:", err);
    }
    handleRouteError(res, err);
  }
});

router.post("/auth/login", async (req: Request, res: Response) => {
  try {
    const rawUsername = asCleanString(req.body?.username);
    const rawPassword = typeof req.body?.password === "string" ? req.body.password : "";
    const rememberMe = req.body?.rememberMe !== false;
    const candidates = buildLoginUsernameCandidates(rawUsername);

    if (candidates.length === 0 || !rawPassword) {
      return res.status(400).json({ error: "Username and password required" });
    }

    const matchedUsers = await runWithDbRetry((cols) =>
      cols.users.find({ username: { $in: candidates } }).toArray()
    );

    // Prefer exact normalized candidate match first
    const user =
      candidates
        .map((cand) => matchedUsers.find((u) => u.username === cand))
        .find(Boolean) || null;

    if (!user) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    const passwordMatch = await bcrypt.compare(rawPassword, String(user.passwordHash));
    if (!passwordMatch) {
      return res.status(401).json({ error: "Invalid username or password" });
    }

    const { token } = await createInternalSession(String(user.id), req, rememberMe);
    setSessionCookie(req, res, token, rememberMe);

    res.json({
      success: true,
      user: {
        id: String(user.id),
        username: String(user.username || candidates[0]),
        displayName: String(user.displayName || user.username || candidates[0]),
      },
      token,
    });
  } catch (err: any) {
    if (!isDbConnectionError(err)) {
      console.error("Login error:", err);
    }
    handleRouteError(res, err);
  }
});

router.post("/auth/logout", async (req: Request, res: Response) => {
  try {
    const token = extractSessionToken(req);
    if (token) {
      await runWithDbRetry((cols) =>
        cols.userSessions.deleteOne({ token: hashSessionToken(token) })
      );
    }
  } catch {
    // Still clear cookie even if session cleanup fails
  }
  clearSessionCookie(req, res);
  res.json({ success: true });
});

router.get("/auth/me", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const u = await runWithDbRetry((cols) => cols.users.findOne({ id: userId }));

    if (!u) {
      return res.status(404).json({ error: "User not found" });
    }

    const safeUsername = String(u.username || u.id || "trader");
    res.json({
      success: true,
      user: {
        id: String(u.id),
        username: safeUsername,
        displayName: String(u.displayName || safeUsername),
        createdAt: Number(u.createdAt),
      },
    });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.get("/auth/sessions", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const currentToken = extractSessionToken(req);
    const currentTokenHash = currentToken ? hashSessionToken(currentToken) : null;

    const rows = await runWithDbRetry((cols) =>
      cols.userSessions
        .find({ userId, expiresAt: { $gt: Date.now() } })
        .sort({ lastActiveAt: -1 })
        .toArray()
    );

    const sessions = rows.map((row) => {
      const storedTokenHash = String(row.token);
      const isCurrent = currentTokenHash ? storedTokenHash === currentTokenHash : false;
      const ua = String(row.userAgent || "");

      let deviceType: "desktop" | "mobile" | "tablet" = "desktop";
      if (/mobile|android|iphone/i.test(ua)) deviceType = "mobile";
      else if (/ipad|tablet/i.test(ua)) deviceType = "tablet";

      let browser = "Browser";
      if (/chrome/i.test(ua) && !/edg/i.test(ua)) browser = "Chrome";
      else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = "Safari";
      else if (/firefox/i.test(ua)) browser = "Firefox";
      else if (/edg/i.test(ua)) browser = "Edge";

      let os = "OS";
      if (/macintosh|mac os x/i.test(ua)) os = "macOS";
      else if (/windows/i.test(ua)) os = "Windows";
      else if (/linux/i.test(ua)) os = "Linux";
      else if (/iphone|ipad|ipod/i.test(ua)) os = "iOS";
      else if (/android/i.test(ua)) os = "Android";

      return {
        id: String(row.id),
        userId: String(row.userId),
        userAgent: ua,
        ipAddress: String(row.ipAddress || "127.0.0.1"),
        createdAt: Number(row.createdAt),
        lastActiveAt: Number(row.lastActiveAt),
        expiresAt: Number(row.expiresAt),
        isCurrent,
        deviceType,
        browser,
        os,
      };
    });

    res.json({ success: true, sessions });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.delete("/auth/sessions/:sessionId", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const sessionId = asCleanString(req.params.sessionId);
    if (!sessionId) {
      return res.status(400).json({ error: "Invalid session ID" });
    }
    await runWithDbRetry((cols) => cols.userSessions.deleteOne({ id: sessionId, userId }));
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.delete("/auth/sessions", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const currentToken = extractSessionToken(req);

    await runWithDbRetry((cols) =>
      currentToken
        ? cols.userSessions.deleteMany({
            userId,
            token: { $ne: hashSessionToken(currentToken) },
          })
        : cols.userSessions.deleteMany({ userId })
    );
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

export default router;
