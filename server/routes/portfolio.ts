import { Router, Request, Response } from "express";
import { ensureDatabaseConnected, runWithDbRetry } from "../db";
import { getAuthUserId } from "../middleware/auth";
import { getAll24hTickersRaw, getDailyCloseMap } from "../services/binance";
import { fetchCanonicalPortfolio } from "../services/portfolioService";
import {
  asCleanString,
  asAssetCode,
  extractBaseAsset,
  handleRouteError,
} from "../utils/http";

const router = Router();

router.get("/portfolio", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.get("/portfolio/history", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rawDays = Number(req.query.days ?? 30);
    const days = Number.isFinite(rawDays) ? Math.min(90, Math.max(7, Math.floor(rawDays))) : 30;

    const [userDoc, portfolio, openPositions, historyRows, existingSnapshots, rawTickers] =
      await Promise.all([
        runWithDbRetry((c) => c.users.findOne({ id: userId }, { projection: { createdAt: 1 } })),
        fetchCanonicalPortfolio(userId),
        runWithDbRetry((c) => c.positions.find({ userId }).toArray()),
        runWithDbRetry((c) =>
          c.orderHistory
            .find({ userId })
            .sort({ timestamp: 1 })
            .project({ timestamp: 1, realizedPnl: 1 })
            .toArray()
        ),
        runWithDbRetry((c) => c.portfolioSnapshots.find({ userId }).sort({ date: 1 }).toArray()),
        getAll24hTickersRaw().catch(() => []),
      ]);
    const cols = await ensureDatabaseConnected();

    const priceMap = new Map<string, number>();
    for (const t of rawTickers) {
      const sym = String(t?.symbol || "").toUpperCase();
      const px = parseFloat(t?.lastPrice);
      if (sym.endsWith("USDT") && Number.isFinite(px) && px > 0) {
        priceMap.set(sym.slice(0, -4), px);
      }
    }

    let spotValue = 0;
    const nonUsdtAssets: Array<{ asset: string; amount: number }> = [];
    for (const [asset, amtRaw] of Object.entries(portfolio.spotBalances || {})) {
      const amt = Math.max(0, Number(amtRaw) || 0);
      if (amt <= 0) continue;
      if (asset === "USDT") {
        spotValue += amt;
      } else {
        const px = priceMap.get(asset) || 0;
        spotValue += amt * px;
        nonUsdtAssets.push({ asset, amount: amt });
      }
    }

    let futuresPositionsValue = 0;
    for (const pos of openPositions) {
      const base = extractBaseAsset(pos.symbol);
      const livePx = priceMap.get(base) || Number(pos.entryPrice) || 0;
      const diff = livePx - Number(pos.entryPrice || 0);
      const unrealized =
        pos.side === "short" ? -diff * Number(pos.size || 0) : diff * Number(pos.size || 0);
      futuresPositionsValue += Number(pos.margin || 0) + unrealized;
    }

    const futuresValue = Math.max(0, (portfolio.usdtBalance || 0) + futuresPositionsValue);
    const fundingValue = Math.max(0, portfolio.fundingUsdt || 0);
    const copyValue = Math.max(0, portfolio.copyUsdt || 0);
    const earnValue = Math.max(0, portfolio.earnUsdt || 0);
    const currentBalance = Number(
      Math.max(0, spotValue + futuresValue + fundingValue + copyValue + earnValue).toFixed(2)
    );

    const nowMs = Date.now();
    const todayDate = new Date(nowMs).toISOString().slice(0, 10);

    await cols.portfolioSnapshots
      .updateOne(
        { userId, date: todayDate },
        {
          $set: {
            balance: currentBalance,
            spotValue: Number(spotValue.toFixed(2)),
            futuresValue: Number(futuresValue.toFixed(2)),
            earnValue: Number(earnValue.toFixed(2)),
            fundingValue: Number(fundingValue.toFixed(2)),
            updatedAt: nowMs,
          },
          $setOnInsert: {
            id: `snap_${userId}_${todayDate}`,
            userId,
            date: todayDate,
          },
        },
        { upsert: true }
      )
      .catch(() => {});

    const assetDailyMaps = new Map<string, Map<string, number>>();
    await Promise.all(
      nonUsdtAssets.slice(0, 8).map(async ({ asset }) => {
        const m = await getDailyCloseMap(asset, days);
        assetDailyMaps.set(asset, m);
      })
    );

    const snapshotByDate = new Map<string, (typeof existingSnapshots)[number]>();
    for (const s of existingSnapshots) {
      snapshotByDate.set(String(s.date), s);
    }

    const pnlByDate = new Map<string, number>();
    for (const h of historyRows) {
      const ts = Number(h.timestamp);
      const pnl = Number(h.realizedPnl || 0);
      if (Number.isFinite(ts) && Number.isFinite(pnl) && pnl !== 0) {
        const dStr = new Date(ts).toISOString().slice(0, 10);
        pnlByDate.set(dStr, (pnlByDate.get(dStr) || 0) + pnl);
      }
    }

    const accountCreatedMs = Number(userDoc?.createdAt || nowMs);
    const createdDateStr = new Date(accountCreatedMs).toISOString().slice(0, 10);

    const monthNames = [
      "Jan",
      "Feb",
      "Mar",
      "Apr",
      "May",
      "Jun",
      "Jul",
      "Aug",
      "Sep",
      "Oct",
      "Nov",
      "Dec",
    ];
    const dateList: string[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const dt = new Date(nowMs - i * 86_400_000);
      dateList.push(dt.toISOString().slice(0, 10));
    }

    const nonSpotAndUsdtCashToday =
      currentBalance -
      nonUsdtAssets.reduce((sum, a) => sum + a.amount * (priceMap.get(a.asset) || 0), 0);

    let cumulativePnlAfter = 0;
    const reconstructedByDate = new Map<string, number>();
    for (let i = dateList.length - 1; i >= 0; i--) {
      const dStr = dateList[i];
      if (dStr === todayDate) {
        reconstructedByDate.set(dStr, currentBalance);
      } else if (dStr < createdDateStr) {
        reconstructedByDate.set(dStr, 0);
      } else {
        let spotOnDay = 0;
        for (const { asset, amount } of nonUsdtAssets) {
          const dayPx = assetDailyMaps.get(asset)?.get(dStr) ?? priceMap.get(asset) ?? 0;
          spotOnDay += amount * dayPx;
        }
        const dayCash = nonSpotAndUsdtCashToday - cumulativePnlAfter;
        reconstructedByDate.set(dStr, Number(Math.max(0, dayCash + spotOnDay).toFixed(2)));
      }
      cumulativePnlAfter += pnlByDate.get(dStr) || 0;
    }

    const history = dateList.map((dStr) => {
      const [, mm, dd] = dStr.split("-");
      const label = `${monthNames[Math.max(0, Number(mm) - 1)]} ${Number(dd)}`;
      const snap = snapshotByDate.get(dStr);
      if (dStr === todayDate) {
        return {
          date: dStr,
          label,
          balance: currentBalance,
          spotValue: Number(spotValue.toFixed(2)),
          futuresValue: Number(futuresValue.toFixed(2)),
          earnValue: Number(earnValue.toFixed(2)),
          isSnapshot: true,
        };
      }
      if (snap) {
        return {
          date: dStr,
          label,
          balance: Number(Number(snap.balance || 0).toFixed(2)),
          spotValue: Number(Number(snap.spotValue || 0).toFixed(2)),
          futuresValue: Number(Number(snap.futuresValue || 0).toFixed(2)),
          earnValue: Number(Number(snap.earnValue || 0).toFixed(2)),
          isSnapshot: true,
        };
      }
      return {
        date: dStr,
        label,
        balance: reconstructedByDate.get(dStr) ?? 0,
        isSnapshot: false,
      };
    });

    const activePoints = history.filter((pt) => pt.date >= createdDateStr);
    const startBalance = activePoints.length > 0 ? activePoints[0].balance : 0;
    const changeUsd = Number((currentBalance - startBalance).toFixed(2));
    const changePercent =
      startBalance > 0 ? Number(((changeUsd / startBalance) * 100).toFixed(2)) : 0;
    const values = history.map((h) => h.balance);
    const highBalance = values.length > 0 ? Math.max(...values) : currentBalance;
    const lowBalance =
      activePoints.length > 0 ? Math.min(...activePoints.map((h) => h.balance)) : currentBalance;

    res.json({
      success: true,
      days,
      currentBalance,
      startBalance,
      changeUsd,
      changePercent,
      highBalance,
      lowBalance,
      history,
    });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/portfolio/faucet", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const amount = Number(req.body?.amount ?? 10000);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      return res.status(400).json({ error: "Invalid faucet amount" });
    }
    const rawAccount = asCleanString(req.body?.account) || "futures";
    const targetAccount = ["spot", "funding", "futures"].includes(rawAccount)
      ? rawAccount
      : "futures";
    const now = Date.now();
    const cols = await ensureDatabaseConnected();

    if (targetAccount === "spot") {
      await cols.spotBalances.updateOne(
        { userId, asset: "USDT" },
        {
          $inc: { amount },
          $set: { updatedAt: now },
          $setOnInsert: { id: `sb_USDT_${userId}`, userId, asset: "USDT" },
        },
        { upsert: true }
      );
    } else if (targetAccount === "funding") {
      await cols.portfolios.updateOne(
        { userId },
        {
          $inc: { fundingUsdt: amount },
          $set: { updatedAt: now },
          $setOnInsert: { userId, usdtBalance: 10.0, copyUsdt: 0.0, earnUsdt: 0.0 },
        },
        { upsert: true }
      );
    } else {
      await cols.portfolios.updateOne(
        { userId },
        {
          $inc: { usdtBalance: amount },
          $set: { updatedAt: now },
          $setOnInsert: { userId, fundingUsdt: 0.0, copyUsdt: 0.0, earnUsdt: 0.0 },
        },
        { upsert: true }
      );
    }

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({
      success: true,
      message: `Added ${amount} USDT to ${targetAccount} account`,
      portfolio,
    });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/portfolio/faucet-crypto", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const asset = asAssetCode(req.body?.asset);
    const amount = Number(req.body?.amount);
    if (!asset || !Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
      return res.status(400).json({ error: "Valid asset and positive amount required" });
    }
    const now = Date.now();
    const cols = await ensureDatabaseConnected();

    await cols.spotBalances.updateOne(
      { userId, asset },
      {
        $inc: { amount },
        $set: { updatedAt: now },
        $setOnInsert: { id: `sb_${asset}_${userId}`, userId, asset },
      },
      { upsert: true }
    );

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, message: `Claimed ${amount} ${asset}`, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/portfolio/reset", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const amount = Number(req.body?.amount ?? 10.0);
    if (!Number.isFinite(amount) || amount < 0 || amount > 10_000_000) {
      return res.status(400).json({ error: "Invalid reset amount" });
    }
    const now = Date.now();
    const cols = await ensureDatabaseConnected();

    await Promise.all([
      cols.positions.deleteMany({ userId }),
      cols.orders.deleteMany({ userId }),
      cols.portfolios.updateOne(
        { userId },
        {
          $set: {
            usdtBalance: 0,
            fundingUsdt: amount,
            copyUsdt: 0,
            earnUsdt: 0,
            updatedAt: now,
          },
        },
        { upsert: true }
      ),
      cols.spotBalances.updateMany({ userId }, { $set: { amount: 0, updatedAt: now } }),
    ]);

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, amount, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/portfolio/spot-trade", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const asset = asAssetCode(req.body?.asset);
    const side = asCleanString(req.body?.side).toLowerCase() === "sell" ? "sell" : "buy";
    const qty = Number(req.body?.amount);
    const execPrice = Number(req.body?.price);

    if (
      !asset ||
      asset === "USDT" ||
      !Number.isFinite(qty) ||
      qty <= 0 ||
      !Number.isFinite(execPrice) ||
      execPrice <= 0
    ) {
      return res.status(400).json({ error: "Valid asset, amount, and price required" });
    }

    const totalCost = qty * execPrice;
    const now = Date.now();
    const cols = await ensureDatabaseConnected();
    const histId = `hist_spot_${now}_${Math.random().toString(36).substring(2, 6)}`;

    if (side === "buy") {
      const deducted = await cols.spotBalances.findOneAndUpdate(
        { userId, asset: "USDT", amount: { $gte: totalCost - 1e-8 } },
        { $inc: { amount: -totalCost }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!deducted) {
        return res.status(400).json({ error: "Insufficient USDT balance in Spot wallet" });
      }
      if (deducted.amount < 0) {
        await cols.spotBalances.updateOne({ userId, asset: "USDT" }, { $set: { amount: 0 } });
      }

      try {
        await Promise.all([
          cols.spotBalances.updateOne(
            { userId, asset },
            {
              $inc: { amount: qty },
              $set: { updatedAt: now },
              $setOnInsert: { id: `sb_${asset}_${userId}`, userId, asset },
            },
            { upsert: true }
          ),
          cols.orderHistory.insertOne({
            id: histId,
            userId,
            symbol: `${asset}/USDT`,
            side,
            type: "market",
            mode: "spot",
            leverage: 1,
            price: execPrice,
            size: qty,
            realizedPnl: 0,
            status: "filled",
            timestamp: now,
          }),
        ]);
      } catch (innerErr) {
        await cols.spotBalances.updateOne(
          { userId, asset: "USDT" },
          { $inc: { amount: totalCost }, $set: { updatedAt: Date.now() } }
        );
        throw innerErr;
      }
    } else {
      const deducted = await cols.spotBalances.findOneAndUpdate(
        { userId, asset, amount: { $gte: qty - 1e-8 } },
        { $inc: { amount: -qty }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!deducted) {
        return res.status(400).json({ error: `Insufficient ${asset} balance to sell` });
      }
      if (deducted.amount < 0) {
        await cols.spotBalances.updateOne({ userId, asset }, { $set: { amount: 0 } });
      }

      try {
        await Promise.all([
          cols.spotBalances.updateOne(
            { userId, asset: "USDT" },
            {
              $inc: { amount: totalCost },
              $set: { updatedAt: now },
              $setOnInsert: { id: `sb_USDT_${userId}`, userId, asset: "USDT" },
            },
            { upsert: true }
          ),
          cols.orderHistory.insertOne({
            id: histId,
            userId,
            symbol: `${asset}/USDT`,
            side,
            type: "market",
            mode: "spot",
            leverage: 1,
            price: execPrice,
            size: qty,
            realizedPnl: 0,
            status: "filled",
            timestamp: now,
          }),
        ]);
      } catch (innerErr) {
        await cols.spotBalances.updateOne(
          { userId, asset },
          { $inc: { amount: qty }, $set: { updatedAt: Date.now() } }
        );
        throw innerErr;
      }
    }

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, historyId: histId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.get("/transfers", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const rows = await runWithDbRetry((cols) =>
      cols.transfers.find({ userId }).sort({ timestamp: -1 }).limit(50).toArray()
    );

    const transfers = rows.map((row) => ({
      id: String(row.id),
      asset: String(row.asset),
      amount: Number(row.amount),
      fromAccount: String(row.fromAccount),
      toAccount: String(row.toAccount),
      timestamp: Number(row.timestamp),
    }));

    res.json({ success: true, transfers });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

router.post("/transfers", async (req: Request, res: Response) => {
  try {
    const userId = await getAuthUserId(req);
    const asset = asCleanString(req.body?.asset) || "USDT";
    const fromAccount = asCleanString(req.body?.fromAccount);
    const toAccount = asCleanString(req.body?.toAccount);
    const transferAmount = Number(req.body?.amount);

    if (!Number.isFinite(transferAmount) || transferAmount <= 0) {
      return res.status(400).json({ error: "Transfer amount must be greater than zero" });
    }

    if (fromAccount === toAccount) {
      return res.status(400).json({ error: "Source and destination accounts must be different" });
    }

    if (asset.toUpperCase() !== "USDT") {
      return res.status(400).json({ error: "Only USDT transfers are supported between accounts" });
    }

    const validAccounts = ["spot", "futures", "funding", "copy", "earn"];
    if (!validAccounts.includes(fromAccount) || !validAccounts.includes(toAccount)) {
      return res.status(400).json({ error: "Invalid source or destination account" });
    }

    const cols = await ensureDatabaseConnected();
    const pf = await cols.portfolios.findOne({ userId });
    if (!pf) {
      return res.status(404).json({ error: "Portfolio not found" });
    }

    const fieldMap: Record<string, "usdtBalance" | "fundingUsdt" | "copyUsdt" | "earnUsdt"> = {
      futures: "usdtBalance",
      funding: "fundingUsdt",
      copy: "copyUsdt",
      earn: "earnUsdt",
    };

    const now = Date.now();
    const transferId = `trf_${now}_${Math.random().toString(36).substring(2, 6)}`;

    let rollbackSource: (() => Promise<void>) | null = null;

    if (fromAccount === "spot") {
      const deducted = await cols.spotBalances.findOneAndUpdate(
        { userId, asset: "USDT", amount: { $gte: transferAmount - 1e-8 } },
        { $inc: { amount: -transferAmount }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!deducted) {
        return res.status(400).json({ error: `Insufficient balance in ${fromAccount} account` });
      }
      if (deducted.amount < 0) {
        await cols.spotBalances.updateOne({ userId, asset: "USDT" }, { $set: { amount: 0 } });
      }
      rollbackSource = async () => {
        await cols.spotBalances.updateOne(
          { userId, asset: "USDT" },
          { $inc: { amount: transferAmount }, $set: { updatedAt: Date.now() } }
        );
      };
    } else {
      const fromField = fieldMap[fromAccount];
      const deducted = await cols.portfolios.findOneAndUpdate(
        { userId, [fromField]: { $gte: transferAmount - 1e-8 } },
        { $inc: { [fromField]: -transferAmount }, $set: { updatedAt: now } },
        { returnDocument: "after" }
      );
      if (!deducted) {
        return res.status(400).json({ error: `Insufficient balance in ${fromAccount} account` });
      }
      if (Number((deducted as any)[fromField]) < 0) {
        await cols.portfolios.updateOne({ userId }, { $set: { [fromField]: 0 } });
      }
      rollbackSource = async () => {
        await cols.portfolios.updateOne(
          { userId },
          { $inc: { [fromField]: transferAmount }, $set: { updatedAt: Date.now() } }
        );
      };
    }

    try {
      const destOp =
        toAccount === "spot"
          ? cols.spotBalances.updateOne(
              { userId, asset: "USDT" },
              {
                $inc: { amount: transferAmount },
                $set: { updatedAt: now },
                $setOnInsert: { id: `sb_USDT_${userId}`, userId, asset: "USDT" },
              },
              { upsert: true }
            )
          : cols.portfolios.updateOne(
              { userId },
              { $inc: { [fieldMap[toAccount]]: transferAmount }, $set: { updatedAt: now } }
            );

      await Promise.all([
        destOp,
        cols.transfers.insertOne({
          id: transferId,
          userId,
          asset: "USDT",
          amount: transferAmount,
          fromAccount,
          toAccount,
          timestamp: now,
        }),
      ]);
    } catch (innerErr) {
      if (rollbackSource) await rollbackSource();
      throw innerErr;
    }

    const portfolio = await fetchCanonicalPortfolio(userId);
    res.json({ success: true, transferId, portfolio });
  } catch (err: any) {
    handleRouteError(res, err);
  }
});

export default router;
