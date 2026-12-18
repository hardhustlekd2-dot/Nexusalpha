import { Router, Request, Response } from "express";
import { ensureDatabaseConnected, runWithDbRetry } from "../db";
import { getAuthUserId } from "../middleware/auth";
import { fetchCanonicalPortfolio } from "../services/portfolioService";
import {
  asCleanString,
  normalizePairSymbol,
  extractBaseAsset,
  calcServerLiquidationPrice,
  calcServerFuturesPnl,
  handleRouteError,
} from "../utils/http";

const router = Router();

// ==========================================
// POSITIONS (LEVERAGED FUTURES)
// ==========================================

router.get("/positions", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rows = await runWithDbRetry((cols) =>
      cols.positions.find({ userId }).sort({ createdAt: -1 }).toArray()
    );

    const positions = rows.map((row) => ({
      id: String(row.id),
      symbol: normalizePairSymbol(row.symbol),
      side: row.side === "short" ? ("short" as const) : ("long" as const),
      entryPrice: Number(row.entryPrice),
      markPrice: Number(row.entryPrice),
      size: Number(row.size),
      leverage: Number(row.leverage),
      margin: Number(row.margin),
      marginMode: (row.marginType === "isolated" ? "isolated" : "cross") as "cross" | "isolated",
      marginType: (row.marginType === "isolated" ? "isolated" : "cross") as "cross" | "isolated",
      stopLoss: row.stopLoss ? Number(row.stopLoss) : undefined,
      takeProfit: row.takeProfit ? Number(row.takeProfit) : undefined,
      liquidationPrice: Number(row.liquidationPrice),
      createdAt: Number(row.createdAt),
      pnl: 0,
      pnlPercentage: 0,
    }));

    res.json({ success: true, positions });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/positions", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const {
      symbol,
      side,
      entryPrice,
      size,
      leverage,
      marginType,
      marginMode,
      orderType = "market",
      stopLoss,
      takeProfit,
    } = req.body || {};

    const normSymbol = normalizePairSymbol(symbol);
    const resolvedSide = asCleanString(side).toLowerCase() === "short" ? "short" : "long";
    const rawMarginMode = asCleanString(marginMode) || asCleanString(marginType) || "cross";
    const resolvedMarginType = rawMarginMode === "isolated" ? "isolated" : "cross";
    const numEntry = Number(entryPrice);
    const numSize = Number(size);
    const numLeverage = Math.max(1, Math.min(200, Math.round(Number(leverage) || 10)));

    if (
      !Number.isFinite(numEntry) ||
      numEntry <= 0 ||
      !Number.isFinite(numSize) ||
      numSize <= 0
    ) {
      return res.status(400).json({ error: "Invalid position parameters" });
    }

    // Compute canonical margin and liquidation server-side from entryPrice, size & leverage
    const canonicalMargin = (numEntry * numSize) / numLeverage;
    if (!Number.isFinite(canonicalMargin) || canonicalMargin <= 0) {
      return res.status(400).json({ error: "Invalid position margin" });
    }

    const now = Date.now();
    const cols = await ensureDatabaseConnected();

    const deducted = await cols.portfolios.findOneAndUpdate(
      { userId, usdtBalance: { $gte: canonicalMargin - 1e-8 } },
      { $inc: { usdtBalance: -canonicalMargin }, $set: { updatedAt: now } },
      { returnDocument: "after" }
    );

    if (!deducted) {
      return res.status(400).json({ error: "Insufficient available USDT margin" });
    }
    if (deducted.usdtBalance < 0) {
      await cols.portfolios.updateOne({ userId }, { $set: { usdtBalance: 0 } });
    }

    const posId = `pos_${now}_${Math.random().toString(36).substring(2, 6)}`;
    const histId = `hist_open_${now}_${Math.random().toString(36).substring(2, 6)}`;
    const resolvedLiq = calcServerLiquidationPrice(numEntry, resolvedSide, numLeverage);

    const safeOrderTypeStr = asCleanString(orderType);
    const safeOrderType = ["market", "limit", "stop_limit"].includes(safeOrderTypeStr)
      ? safeOrderTypeStr
      : "market";

    const parsedSl = Number(stopLoss);
    const parsedTp = Number(takeProfit);

    try {
      await Promise.all([
        cols.positions.insertOne({
          id: posId,
          userId,
          symbol: normSymbol,
          side: resolvedSide,
          entryPrice: numEntry,
          size: numSize,
          leverage: numLeverage,
          margin: canonicalMargin,
          marginType: resolvedMarginType,
          stopLoss: Number.isFinite(parsedSl) && parsedSl > 0 ? parsedSl : null,
          takeProfit: Number.isFinite(parsedTp) && parsedTp > 0 ? parsedTp : null,
          liquidationPrice: resolvedLiq,
          createdAt: now,
        }),
        cols.orderHistory.insertOne({
          id: histId,
          userId,
          symbol: normSymbol,
          side: resolvedSide,
          type: safeOrderType,
          mode: "futures",
          leverage: numLeverage,
          price: numEntry,
          size: numSize,
          realizedPnl: 0,
          status: "filled",
          timestamp: now,
        }),
      ]);
    } catch (innerErr) {
      await cols.portfolios.updateOne(
        { userId },
        { $inc: { usdtBalance: canonicalMargin }, $set: { updatedAt: Date.now() } }
      );
      throw innerErr;
    }

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, positionId: posId, historyId: histId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/positions/close", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const positionId = asCleanString(req.body?.positionId);
    const rawClosePrice = Number(req.body?.closePrice);
    const reason = asCleanString(req.body?.reason);

    if (!positionId) {
      return res.status(400).json({ error: "Valid positionId required" });
    }

    const cols = await ensureDatabaseConnected();
    const pos = await cols.positions.findOneAndDelete({ id: positionId, userId });

    if (!pos) {
      return res.status(404).json({ error: "Position not found" });
    }

    const margin = Number(pos.margin);
    const entryPrice = Number(pos.entryPrice);
    const size = Number(pos.size);
    const side = pos.side === "short" ? "short" : "long";
    const resolvedClosePrice =
      Number.isFinite(rawClosePrice) && rawClosePrice > 0 ? rawClosePrice : entryPrice;

    // Server computes canonical realized PnL directly from stored position parameters
    const pnl = calcServerFuturesPnl(entryPrice, resolvedClosePrice, size, side);
    const returnFunds = reason === "liquidation" ? 0 : Math.max(0, margin + pnl);
    const now = Date.now();
    const histId = `hist_close_${now}_${Math.random().toString(36).substring(2, 6)}`;

    const ops: Promise<any>[] = [
      cols.orderHistory.insertOne({
        id: histId,
        userId,
        symbol: normalizePairSymbol(pos.symbol),
        side: String(pos.side),
        type: "market",
        mode: "futures",
        leverage: Number(pos.leverage || 10),
        price: resolvedClosePrice,
        size,
        realizedPnl: reason === "liquidation" ? -margin : pnl,
        status: "closed",
        timestamp: now,
      }),
    ];

    if (returnFunds > 0) {
      ops.push(
        cols.portfolios.updateOne(
          { userId },
          { $inc: { usdtBalance: returnFunds }, $set: { updatedAt: now } }
        )
      );
    }

    await Promise.all(ops);
    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, returnFunds, realizedPnl: pnl, historyId: histId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.patch("/positions/:id", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const posId = asCleanString(req.params.id);
    if (!posId) {
      return res.status(400).json({ error: "Invalid position ID" });
    }

    const parsedSl = Number(req.body?.stopLoss);
    const parsedTp = Number(req.body?.takeProfit);
    const stopLoss = Number.isFinite(parsedSl) && parsedSl > 0 ? parsedSl : null;
    const takeProfit = Number.isFinite(parsedTp) && parsedTp > 0 ? parsedTp : null;

    await runWithDbRetry((cols) =>
      cols.positions.updateOne({ id: posId, userId }, { $set: { stopLoss, takeProfit } })
    );

    res.json({ success: true });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

// ==========================================
// ORDERS & ORDER HISTORY
// ==========================================

router.get("/orders", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rows = await runWithDbRetry((cols) =>
      cols.orders.find({ userId }).sort({ createdAt: -1 }).toArray()
    );

    const orders = rows.map((row) => ({
      id: String(row.id),
      symbol: normalizePairSymbol(row.symbol),
      side: String(row.side) as "buy" | "sell",
      type: String(row.type) as "market" | "limit" | "stop_limit",
      mode: (row.mode === "spot" ? "spot" : "futures") as "spot" | "futures",
      marginMode: (row.marginType === "isolated" ? "isolated" : "cross") as "cross" | "isolated",
      leverage: Number(row.leverage || 10),
      price: Number(row.price),
      amount: Number(row.size),
      filled: Number(row.filled || 0),
      takeProfit: row.takeProfit ? Number(row.takeProfit) : undefined,
      stopLoss: row.stopLoss ? Number(row.stopLoss) : undefined,
      status: String(row.status) as "open" | "filled" | "cancelled",
      createdAt: Number(row.createdAt),
    }));

    res.json({ success: true, orders });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/orders", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const {
      symbol,
      side,
      type = "limit",
      mode = "futures",
      marginMode = "cross",
      marginType,
      leverage = 10,
      price,
      amount,
      size,
      takeProfit,
      stopLoss,
    } = req.body || {};

    const normSymbol = normalizePairSymbol(symbol);
    const orderSize = Number(amount ?? size);
    const orderPrice = Number(price);
    const lev = Math.max(1, Math.min(200, Math.round(Number(leverage) || 10)));
    const resolvedMode = asCleanString(mode) === "spot" ? "spot" : "futures";
    const resolvedMarginMode =
      (asCleanString(marginMode) || asCleanString(marginType)) === "isolated"
        ? "isolated"
        : "cross";
    const rawSide = asCleanString(side).toLowerCase();
    const resolvedSide = rawSide === "sell" || rawSide === "short" ? "sell" : "buy";
    const resolvedType = ["market", "limit", "stop_limit"].includes(asCleanString(type))
      ? asCleanString(type)
      : "limit";

    if (
      !Number.isFinite(orderSize) ||
      orderSize <= 0 ||
      !Number.isFinite(orderPrice) ||
      orderPrice <= 0
    ) {
      return res.status(400).json({ error: "Valid order price and amount required" });
    }

    const notional = orderPrice * orderSize;
    const now = Date.now();
    const orderId = `ord_${now}_${Math.random().toString(36).substring(2, 6)}`;
    const cols = await ensureDatabaseConnected();

    let rollback: (() => Promise<void>) | null = null;

    if (resolvedMode === "spot") {
      if (resolvedSide === "buy") {
        const deducted = await cols.spotBalances.findOneAndUpdate(
          { userId, asset: "USDT", amount: { $gte: notional - 1e-8 } },
          { $inc: { amount: -notional }, $set: { updatedAt: now } },
          { returnDocument: "after" }
        );
        if (!deducted) {
          return res.status(400).json({ error: "Insufficient Spot USDT balance" });
        }
        if (deducted.amount < 0) {
          await cols.spotBalances.updateOne({ userId, asset: "USDT" }, { $set: { amount: 0 } });
        }
        rollback = async () => {
          await cols.spotBalances.updateOne(
            { userId, asset: "USDT" },
            { $inc: { amount: notional }, $set: { updatedAt: Date.now() } }
          );
        };
      } else {
        const baseAsset = extractBaseAsset(normSymbol);
        const deducted = await cols.spotBalances.findOneAndUpdate(
          { userId, asset: baseAsset, amount: { $gte: orderSize - 1e-8 } },
          { $inc: { amount: -orderSize }, $set: { updatedAt: now } },
          { returnDocument: "after" }
        );
        if (!deducted) {
          return res.status(400).json({ error: `Insufficient ${baseAsset} balance` });
        }
        if (deducted.amount < 0) {
          await cols.spotBalances.updateOne({ userId, asset: baseAsset }, { $set: { amount: 0 } });
        }
        rollback = async () => {
          await cols.spotBalances.updateOne(
            { userId, asset: baseAsset },
            { $inc: { amount: orderSize }, $set: { updatedAt: Date.now() } }
          );
        };
      }
    } else {
      const requiredMargin = notional / lev;
      const deducted = await cols.portfolios.findOneAndUpdate(
        { userId, usdtBalance: { $gte: requiredMargin - 1e-8 } },
        { $inc: { usdtBalance: -requiredMargin }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!deducted) {
        return res.status(400).json({ error: "Insufficient Futures USDT margin" });
      }
      if (deducted.usdtBalance < 0) {
        await cols.portfolios.updateOne({ userId }, { $set: { usdtBalance: 0 } });
      }
      rollback = async () => {
        await cols.portfolios.updateOne(
          { userId },
          { $inc: { usdtBalance: requiredMargin }, $set: { updatedAt: Date.now() } }
        );
      };
    }

    const parsedTp = Number(takeProfit);
    const parsedSl = Number(stopLoss);

    try {
      await cols.orders.insertOne({
        id: orderId,
        userId,
        symbol: normSymbol,
        side: resolvedSide,
        type: resolvedType,
        mode: resolvedMode,
        marginType: resolvedMarginMode,
        leverage: resolvedMode === "spot" ? 1 : lev,
        price: orderPrice,
        size: orderSize,
        filled: 0,
        takeProfit: Number.isFinite(parsedTp) && parsedTp > 0 ? parsedTp : null,
        stopLoss: Number.isFinite(parsedSl) && parsedSl > 0 ? parsedSl : null,
        status: "open",
        createdAt: now,
      });
    } catch (innerErr) {
      if (rollback) await rollback();
      throw innerErr;
    }

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, orderId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/orders/:id/fill", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const orderId = asCleanString(req.params.id);
    if (!orderId) {
      return res.status(400).json({ error: "Invalid order ID" });
    }

    const cols = await ensureDatabaseConnected();
    const ord = await cols.orders.findOneAndDelete({ id: orderId, userId, status: "open" });

    if (!ord) {
      const existing = await cols.orders.findOne({ id: orderId, userId });
      if (existing) {
        return res.status(400).json({ error: "Order is not open" });
      }
      return res.status(404).json({ error: "Open order not found" });
    }

    const normSymbol = normalizePairSymbol(ord.symbol);
    const side = String(ord.side).toLowerCase();
    const mode = ord.mode === "spot" ? "spot" : "futures";
    const lev = Math.max(1, Math.min(200, Number(ord.leverage || 10)));
    const marginType = ord.marginType === "isolated" ? "isolated" : "cross";
    const orderPrice = Number(ord.price);
    const parsedExec = Number(req.body?.execPrice);
    const fillPrice = Number.isFinite(parsedExec) && parsedExec > 0 ? parsedExec : orderPrice;
    const orderSize = Number(ord.size);
    const now = Date.now();
    const histId = `hist_fill_${now}_${Math.random().toString(36).substring(2, 6)}`;

    let createdPositionId: string | undefined;
    const ops: Promise<any>[] = [];

    if (mode === "spot") {
      const baseAsset = extractBaseAsset(normSymbol);
      if (side === "buy" || side === "long") {
        ops.push(
          cols.spotBalances.updateOne(
            { userId, asset: baseAsset },
            {
              $inc: { amount: orderSize },
              $set: { updatedAt: now },
              $setOnInsert: { id: `sb_${baseAsset}_${userId}`, userId, asset: baseAsset },
            },
            { upsert: true }
          )
        );
        // Refund positive price-improvement delta if limit filled below limit price
        const refundUsdt = Math.max(0, (orderPrice - fillPrice) * orderSize);
        if (refundUsdt > 1e-8) {
          ops.push(
            cols.spotBalances.updateOne(
              { userId, asset: "USDT" },
              { $inc: { amount: refundUsdt }, $set: { updatedAt: now } }
            )
          );
        }
      } else {
        const proceeds = orderSize * Math.max(orderPrice, fillPrice);
        ops.push(
          cols.spotBalances.updateOne(
            { userId, asset: "USDT" },
            {
              $inc: { amount: proceeds },
              $set: { updatedAt: now },
              $setOnInsert: { id: `sb_USDT_${userId}`, userId, asset: "USDT" },
            },
            { upsert: true }
          )
        );
      }
    } else {
      const posSide = side === "buy" || side === "long" ? "long" : "short";
      const execEntry = orderPrice;
      const margin = (orderSize * execEntry) / lev;
      const liqPrice = calcServerLiquidationPrice(execEntry, posSide, lev);
      createdPositionId = `pos_${now}_${Math.random().toString(36).substring(2, 6)}`;

      ops.push(
        cols.positions.insertOne({
          id: createdPositionId,
          userId,
          symbol: normSymbol,
          side: posSide,
          entryPrice: execEntry,
          size: orderSize,
          leverage: lev,
          margin,
          marginType,
          stopLoss: ord.stopLoss ? Number(ord.stopLoss) : null,
          takeProfit: ord.takeProfit ? Number(ord.takeProfit) : null,
          liquidationPrice: liqPrice,
          createdAt: now,
        })
      );
    }

    ops.push(
      cols.orderHistory.insertOne({
        id: histId,
        userId,
        symbol: normSymbol,
        side,
        type: String(ord.type),
        mode,
        leverage: mode === "spot" ? 1 : lev,
        price: fillPrice,
        size: orderSize,
        realizedPnl: 0,
        status: "filled",
        timestamp: now,
      })
    );

    await Promise.all(ops);
    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, positionId: createdPositionId, historyId: histId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.delete("/orders/:id", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const orderId = asCleanString(req.params.id);
    if (!orderId) {
      return res.status(400).json({ error: "Invalid order ID" });
    }

    const cols = await ensureDatabaseConnected();
    const ord = await cols.orders.findOneAndDelete({ id: orderId, userId });

    let histId: string | undefined;

    if (ord) {
      const now = Date.now();
      const normSymbol = normalizePairSymbol(ord.symbol);
      const side = String(ord.side).toLowerCase();
      const mode = ord.mode === "spot" ? "spot" : "futures";
      const lev = Math.max(1, Math.min(200, Number(ord.leverage || 10)));
      const orderPrice = Number(ord.price);
      const orderSize = Number(ord.size);
      const notional = orderPrice * orderSize;
      histId = `hist_cancel_${now}_${Math.random().toString(36).substring(2, 6)}`;

      const ops: Promise<any>[] = [];

      if (String(ord.status) === "open") {
        if (mode === "spot") {
          if (side === "buy" || side === "long") {
            ops.push(
              cols.spotBalances.updateOne(
                { userId, asset: "USDT" },
                {
                  $inc: { amount: notional },
                  $set: { updatedAt: now },
                  $setOnInsert: { id: `sb_USDT_${userId}`, userId, asset: "USDT" },
                },
                { upsert: true }
              )
            );
          } else {
            const baseAsset = extractBaseAsset(normSymbol);
            ops.push(
              cols.spotBalances.updateOne(
                { userId, asset: baseAsset },
                {
                  $inc: { amount: orderSize },
                  $set: { updatedAt: now },
                  $setOnInsert: { id: `sb_${baseAsset}_${userId}`, userId, asset: baseAsset },
                },
                { upsert: true }
              )
            );
          }
        } else {
          const margin = notional / lev;
          ops.push(
            cols.portfolios.updateOne(
              { userId },
              { $inc: { usdtBalance: margin }, $set: { updatedAt: now } }
            )
          );
        }
      }

      ops.push(
        cols.orderHistory.insertOne({
          id: histId,
          userId,
          symbol: normSymbol,
          side,
          type: String(ord.type),
          mode,
          leverage: mode === "spot" ? 1 : lev,
          price: orderPrice,
          size: orderSize,
          realizedPnl: 0,
          status: "cancelled",
          timestamp: now,
        })
      );

      await Promise.all(ops);
    }

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, historyId: histId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.get("/history", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rows = await runWithDbRetry((cols) =>
      cols.orderHistory.find({ userId }).sort({ timestamp: -1 }).limit(150).toArray()
    );

    const history = rows.map((row) => {
      const sideStr = String(row.side).toLowerCase();
      return {
        id: String(row.id),
        symbol: normalizePairSymbol(row.symbol),
        side: sideStr === "short" ? "sell" : sideStr === "long" ? "buy" : (sideStr as "buy" | "sell"),
        positionSide:
          sideStr === "long" || sideStr === "short" ? (sideStr as "long" | "short") : undefined,
        type: String(row.type) as "market" | "limit" | "stop_limit",
        mode: (row.mode === "spot" ? "spot" : "futures") as "spot" | "futures",
        leverage: Number(row.leverage || 10),
        price: Number(row.price),
        amount: Number(row.size),
        filled: Number(row.size),
        pnl: Number(row.realizedPnl || 0),
        status: String(row.status) as "filled" | "cancelled" | "closed",
        createdAt: Number(row.timestamp),
      };
    });

    res.json({ success: true, history });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

export default router;
