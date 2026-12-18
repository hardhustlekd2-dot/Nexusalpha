import express from "express";
import path from "path";
import dotenv from "dotenv";
import { createApp } from "./server/app";
import {
  initDatabase,
  closeDatabase,
  DbUnavailableError,
  isInsideRailwayRuntime,
} from "./server/db";

dotenv.config();

const app = createApp();
const PORT = Number(process.env.PORT) || 3000;
const isProd =
  process.env.NODE_ENV === "production" ||
  isInsideRailwayRuntime() ||
  (typeof __filename === "string" && __filename.endsWith(".cjs"));

async function startServer() {
  // Vite middleware for development vs static bundle in production
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), "dist");
    app.use((req, res, next) => {
      if (/^\/server\.cjs(\.map)?$/i.test(req.path)) {
        return res.status(404).end();
      }
      next();
    });
    app.use(express.static(distPath, { maxAge: "1d", index: false }));
    app.get("*", (req, res) => {
      if (req.path.startsWith("/api/")) {
        return res.status(404).json({ error: "API route not found" });
      }
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Nexus Exchange Server (${isProd ? "production" : "development"}) running on http://0.0.0.0:${PORT}`);
  });

  // Initialize MongoDB asynchronously so healthcheck port binds immediately
  const attemptInitialDbBoot = async (retryCount: number = 0): Promise<void> => {
    try {
      await initDatabase();
    } catch (dbErr: any) {
      const msg = dbErr?.message || String(dbErr);
      if (dbErr instanceof DbUnavailableError || dbErr?.status === 503) {
        console.log("[MongoDB] Background initialization deferred: endpoint unreachable at startup; will connect on demand.");
      } else {
        console.warn(`[MongoDB] Background initialization notice (will retry on demand): ${msg}`);
      }

      if (isInsideRailwayRuntime() && retryCount < 5) {
        const delayMs = Math.min(15000, 3000 * (retryCount + 1));
        setTimeout(() => {
          attemptInitialDbBoot(retryCount + 1).catch(() => {});
        }, delayMs).unref();
      }
    }
  };
  attemptInitialDbBoot();

  const shutdown = (signal: string) => {
    console.log(`[Server] Received ${signal}, shutting down gracefully...`);
    server.close(async () => {
      await closeDatabase();
      process.exit(0);
    });
    setTimeout(async () => {
      await closeDatabase();
      process.exit(0);
    }, 10000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

startServer();
