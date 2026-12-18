import { Router, Request, Response } from "express";
import { runWithDbRetry } from "../db";
import { getAuthUserId } from "../middleware/auth";
import { asCleanString, normalizePairSymbol, handleRouteError } from "../utils/http";

const router = Router();

// ==========================================
// NOTIFICATIONS
// ==========================================

router.get("/notifications", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rows = await runWithDbRetry((cols) =>
      cols.notifications.find({ userId }).sort({ createdAt: -1 }).limit(100).toArray()
    );

    const notifications = rows.map((row) => ({
      id: String(row.id),
      type: String(row.type) as "info" | "success" | "warning" | "error",
      category: String(row.category || "system") as
        | "trade"
        | "order"
        | "liquidation"
        | "alert"
        | "transfer"
        | "system",
      title: String(row.title),
      message: String(row.message),
      isRead: Boolean(row.isRead),
      link: row.link ? String(row.link) : undefined,
      createdAt: Number(row.createdAt),
      time: new Date(Number(row.createdAt)).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      }),
    }));

    res.json({ success: true, notifications });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/notifications", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rawType = asCleanString(req.body?.type) || "info";
    const type = (["info", "success", "warning", "error"].includes(rawType)
      ? rawType
      : "info") as "info" | "success" | "warning" | "error";
    const category = asCleanString(req.body?.category) || "system";
    const title = asCleanString(req.body?.title);
    const message = asCleanString(req.body?.message);
    const link = asCleanString(req.body?.link) || null;

    if (!title || !message) {
      return res.status(400).json({ error: "Title and message are required" });
    }

    const notifId = `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();
    await runWithDbRetry((cols) =>
      cols.notifications.updateOne(
        { id: notifId },
        {
          $setOnInsert: {
            id: notifId,
            userId,
            type,
            category,
            title,
            message,
            isRead: false,
            link,
            createdAt: now,
          },
        },
        { upsert: true }
      )
    );

    res.json({
      success: true,
      notification: {
        id: notifId,
        type,
        category,
        title,
        message,
        isRead: false,
        link: link || undefined,
        createdAt: now,
        time: new Date(now).toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
      },
    });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.patch("/notifications/read-all", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    await runWithDbRetry((cols) => cols.notifications.updateMany({ userId }, { $set: { isRead: true } }));
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.patch("/notifications/:id/read", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const notifId = asCleanString(req.params.id);
    if (!notifId) {
      return res.status(400).json({ error: "Invalid notification ID" });
    }
    await runWithDbRetry((cols) =>
      cols.notifications.updateOne({ id: notifId, userId }, { $set: { isRead: true } })
    );
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.delete("/notifications", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    await runWithDbRetry((cols) => cols.notifications.deleteMany({ userId }));
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.delete("/notifications/:id", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const notifId = asCleanString(req.params.id);
    if (!notifId) {
      return res.status(400).json({ error: "Invalid notification ID" });
    }
    await runWithDbRetry((cols) => cols.notifications.deleteOne({ id: notifId, userId }));
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

// ==========================================
// PRICE ALERTS
// ==========================================

router.get("/alerts", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rows = await runWithDbRetry((cols) =>
      cols.priceAlerts.find({ userId }).sort({ createdAt: -1 }).limit(100).toArray()
    );

    const alerts = rows.map((row) => ({
      id: String(row.id),
      symbol: normalizePairSymbol(row.symbol),
      targetPrice: Number(row.targetPrice),
      condition: (row.condition === "below" ? "below" : "above") as "above" | "below",
      active: Boolean(row.active),
      triggered: Boolean(row.triggered),
      createdAt: Number(row.createdAt),
    }));

    res.json({ success: true, alerts });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/alerts", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const symbol = asCleanString(req.body?.symbol);
    const condition = asCleanString(req.body?.condition);
    const priceNum = Number(req.body?.targetPrice);
    if (!symbol || !Number.isFinite(priceNum) || priceNum <= 0) {
      return res.status(400).json({ error: "Valid symbol and positive target price required" });
    }
    const normSymbol = normalizePairSymbol(symbol);
    const cond = condition === "below" ? "below" : "above";
    const id = `alert_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const now = Date.now();

    await runWithDbRetry((cols) =>
      cols.priceAlerts.updateOne(
        { id },
        {
          $setOnInsert: {
            id,
            userId,
            symbol: normSymbol,
            targetPrice: priceNum,
            condition: cond,
            active: true,
            triggered: false,
            createdAt: now,
          },
        },
        { upsert: true }
      )
    );

    res.json({
      success: true,
      alert: {
        id,
        symbol: normSymbol,
        targetPrice: priceNum,
        condition: cond,
        active: true,
        triggered: false,
        createdAt: now,
      },
    });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.patch("/alerts/:id", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const alertId = asCleanString(req.params.id);
    if (!alertId) {
      return res.status(400).json({ error: "Invalid alert ID" });
    }

    const found = await runWithDbRetry(async (cols) => {
      const existing = await cols.priceAlerts.findOne({ id: alertId, userId });
      if (!existing) return false;
      const { active, triggered } = req.body || {};
      const nextActive = typeof active === "boolean" ? active : Boolean(existing.active);
      const nextTriggered =
        typeof triggered === "boolean" ? triggered : Boolean(existing.triggered);

      await cols.priceAlerts.updateOne(
        { id: alertId, userId },
        { $set: { active: nextActive, triggered: nextTriggered } }
      );
      return true;
    });

    if (!found) {
      return res.status(404).json({ error: "Price alert not found" });
    }
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.delete("/alerts/:id", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const alertId = asCleanString(req.params.id);
    if (!alertId) {
      return res.status(400).json({ error: "Invalid alert ID" });
    }
    await runWithDbRetry((cols) => cols.priceAlerts.deleteOne({ id: alertId, userId }));
    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

// ==========================================
// USER PREFERENCES
// ==========================================

const DEFAULT_FAVORITES = ["BTC/USDT", "ETH/USDT", "SOL/USDT"];
const DEFAULT_FAV_TIMEFRAMES = ["15m", "1h", "4h", "1d"];

function sanitizeChartDrawings(raw: unknown): Record<string, any[]> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned: Record<string, any[]> = {};
  for (const [sym, items] of Object.entries(raw as Record<string, unknown>)) {
    const cleanSym = normalizePairSymbol(sym);
    if (Array.isArray(items)) {
      cleaned[cleanSym] = items.slice(0, 200);
    }
  }
  return cleaned;
}

router.get("/preferences", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const existing = await runWithDbRetry(async (cols) => {
      const found = await cols.userPreferences.findOne({ userId });
      if (!found) {
        const now = Date.now();
        await cols.userPreferences.updateOne(
          { userId },
          {
            $setOnInsert: {
              userId,
              favorites: DEFAULT_FAVORITES,
              theme: "dark",
              soundEnabled: true,
              chartTimeframe: "1h",
              activeSymbol: "BTC/USDT",
              favTimeframes: DEFAULT_FAV_TIMEFRAMES,
              chartDrawings: {},
              updatedAt: now,
            },
          },
          { upsert: true }
        );
      }
      return found;
    });

    if (!existing) {
      return res.json({
        success: true,
        preferences: {
          favorites: DEFAULT_FAVORITES,
          theme: "dark" as const,
          soundEnabled: true,
          chartTimeframe: "1h",
          activeSymbol: "BTC/USDT",
          favTimeframes: DEFAULT_FAV_TIMEFRAMES,
          chartDrawings: {},
        },
      });
    }

    const favorites = Array.isArray(existing.favorites)
      ? existing.favorites.map((s) => normalizePairSymbol(s))
      : DEFAULT_FAVORITES;

    const favTimeframes =
      Array.isArray(existing.favTimeframes) && existing.favTimeframes.length > 0
        ? existing.favTimeframes.filter((t): t is string => typeof t === "string" && t.trim().length > 0)
        : DEFAULT_FAV_TIMEFRAMES;

    res.json({
      success: true,
      preferences: {
        favorites,
        theme: existing.theme === "light" ? ("light" as const) : ("dark" as const),
        soundEnabled: Boolean(existing.soundEnabled),
        chartTimeframe: String(existing.chartTimeframe || "1h"),
        activeSymbol: normalizePairSymbol(existing.activeSymbol || "BTC/USDT"),
        favTimeframes,
        chartDrawings: sanitizeChartDrawings(existing.chartDrawings),
      },
    });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.put("/preferences", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const {
      favorites,
      theme,
      soundEnabled,
      chartTimeframe,
      activeSymbol,
      favTimeframes,
      chartDrawings,
    } = req.body || {};

    await runWithDbRetry(async (cols) => {
      const cur = await cols.userPreferences.findOne({ userId });

      const nextFavorites = Array.isArray(favorites)
        ? favorites
            .filter((s: unknown): s is string => typeof s === "string" && s.trim().length > 0)
            .map((s: string) => normalizePairSymbol(s))
        : cur && Array.isArray(cur.favorites)
        ? cur.favorites
        : DEFAULT_FAVORITES;

      const nextTheme: "dark" | "light" =
        theme === "light" || theme === "dark"
          ? theme
          : cur?.theme === "light"
          ? "light"
          : "dark";

      const nextSound =
        typeof soundEnabled === "boolean"
          ? soundEnabled
          : cur
          ? Boolean(cur.soundEnabled)
          : true;

      const nextTf =
        typeof chartTimeframe === "string" && chartTimeframe.trim()
          ? chartTimeframe.trim()
          : cur?.chartTimeframe || "1h";

      const nextActiveSymbol =
        typeof activeSymbol === "string" && activeSymbol.trim()
          ? normalizePairSymbol(activeSymbol)
          : cur?.activeSymbol || "BTC/USDT";

      const nextFavTimeframes = Array.isArray(favTimeframes)
        ? favTimeframes.filter((t: unknown): t is string => typeof t === "string" && t.trim().length > 0)
        : cur && Array.isArray(cur.favTimeframes) && cur.favTimeframes.length > 0
        ? cur.favTimeframes
        : DEFAULT_FAV_TIMEFRAMES;

      const nextChartDrawings =
        chartDrawings && typeof chartDrawings === "object" && !Array.isArray(chartDrawings)
          ? sanitizeChartDrawings(chartDrawings)
          : sanitizeChartDrawings(cur?.chartDrawings);

      const now = Date.now();
      await cols.userPreferences.updateOne(
        { userId },
        {
          $set: {
            favorites: nextFavorites,
            theme: nextTheme,
            soundEnabled: nextSound,
            chartTimeframe: nextTf,
            activeSymbol: nextActiveSymbol,
            favTimeframes: nextFavTimeframes,
            chartDrawings: nextChartDrawings,
            updatedAt: now,
          },
          $setOnInsert: { userId },
        },
        { upsert: true }
      );
    });

    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

export default router;
