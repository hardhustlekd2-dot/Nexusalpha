import { Router, Request, Response } from "express";
import {
  runWithDbRetry,
  getDb,
  getSanitizedMongoTarget,
  getMongoEnvDiagnostics,
  isMongoRailway,
  MONGO_COLLECTION_SCHEMAS,
} from "../db";

const router = Router();

router.get("/health/db", async (_req: Request, res: Response) => {
  const start = Date.now();
  const mode = isMongoRailway() ? "mongodb_railway" : "mongodb";
  const diagnostics = getMongoEnvDiagnostics();
  try {
    const { dbName, users, activePositions, activeOrders } = await runWithDbRetry(async (cols) => {
      const db = getDb();
      await db.command({ ping: 1 });
      const [u, p, o] = await Promise.all([
        cols.users.countDocuments(),
        cols.positions.countDocuments(),
        cols.orders.countDocuments(),
      ]);
      return {
        dbName: db.databaseName,
        users: u,
        activePositions: p,
        activeOrders: o,
      };
    });
    const latency = Date.now() - start;

    res.json({
      success: true,
      status: "connected",
      database: dbName,
      mode,
      latencyMs: latency,
      url: getSanitizedMongoTarget(),
      collections: Object.keys(MONGO_COLLECTION_SCHEMAS),
      metrics: {
        users,
        activePositions,
        activeOrders,
      },
      diagnostics,
    });
  } catch (err: any) {
    res.status(200).json({
      success: false,
      status: "error",
      mode,
      url: getSanitizedMongoTarget(),
      error: err.message,
      diagnostics,
      latencyMs: Date.now() - start,
    });
  }
});

export default router;
