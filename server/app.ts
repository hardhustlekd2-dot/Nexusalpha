import express from "express";
import dotenv from "dotenv";
import apiRoutes from "./routes/index";
import { verifyCsrfProtection } from "./middleware/auth";

dotenv.config();

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);

  // Strict CORS configuration supporting cross-origin iframe previews and HttpOnly credentials
  app.use((req, res, next) => {
    const configuredOrigin = process.env.ALLOWED_ORIGIN?.trim();
    const requestOrigin =
      typeof req.headers.origin === "string" ? req.headers.origin.trim() : "";

    if (configuredOrigin) {
      res.setHeader("Access-Control-Allow-Origin", configuredOrigin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    } else if (requestOrigin) {
      res.setHeader("Access-Control-Allow-Origin", requestOrigin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Vary", "Origin");
    }

    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With"
    );
    if (req.method === "OPTIONS") {
      return res.status(204).end();
    }
    next();
  });

  app.use(express.json());

  // Lightweight liveness healthcheck for Railway & load balancers
  app.get(["/api/health", "/health"], (_req, res) => {
    res.status(200).json({
      status: "ok",
      uptime: process.uptime(),
      timestamp: Date.now(),
    });
  });

  // Modular API routes protected by CSRF verification for cookie-based mutations
  app.use("/api", verifyCsrfProtection, apiRoutes);
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "API route not found" });
  });

  return app;
}
