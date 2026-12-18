import { Router } from "express";
import authRoutes from "./auth";
import portfolioRoutes from "./portfolio";
import tradingRoutes from "./trading";
import workspaceRoutes from "./workspace";
import marketRoutes from "./market";
import healthRoutes from "./health";
import aiRoutes from "./ai";

const router = Router();

router.use(healthRoutes);
router.use(authRoutes);
router.use(portfolioRoutes);
router.use(tradingRoutes);
router.use(workspaceRoutes);
router.use(marketRoutes);
router.use(aiRoutes);

export default router;
