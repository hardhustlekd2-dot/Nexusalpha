import { Router, Request, Response } from "express";
import { GoogleGenAI, Type } from "@google/genai";
import { getAuthUserId } from "../middleware/auth";
import { handleRouteError } from "../utils/http";

const router = Router();

router.post("/ai-analysis", async (req: Request, res: Response) => {
  try {
    await getAuthUserId(req);

    const {
      symbol,
      price,
      change24h,
      high24h,
      low24h,
      volume24h,
      recentCandles,
      rsi,
      ma20,
      ma50,
    } = req.body || {};

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "GEMINI_API_KEY environment variable is missing" });
    }

    const numPrice = Number(price);
    const numChange = Number(change24h);
    const numHigh = Number(high24h);
    const numLow = Number(low24h);
    const numVol = Number(volume24h);
    const numRsi = Number(rsi);
    const numMa20 = Number(ma20);
    const numMa50 = Number(ma50);

    const safeRsi = Number.isFinite(numRsi) ? numRsi.toFixed(1) : "N/A";
    const safeMa20 = Number.isFinite(numMa20) ? `$${numMa20.toFixed(4)}` : "N/A";
    const safeMa50 = Number.isFinite(numMa50) ? `$${numMa50.toFixed(4)}` : "N/A";
    const closes = Array.isArray(recentCandles)
      ? recentCandles.map((c: any) => Number(c?.close)).filter((n: number) => Number.isFinite(n))
      : [];

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const prompt = `
You are Nexus AI, a senior quantitative trader and technical analyst at Nexus Trading Exchange.
Analyze the following live crypto market data for ${String(symbol || "BTC/USDT")}:

- Current Price: $${Number.isFinite(numPrice) ? numPrice : "N/A"}
- 24h Change: ${Number.isFinite(numChange) ? numChange.toFixed(2) : "0.00"}%
- 24h High: $${Number.isFinite(numHigh) ? numHigh : "N/A"} | 24h Low: $${Number.isFinite(numLow) ? numLow : "N/A"}
- 24h Volume: $${Number.isFinite(numVol) ? numVol.toLocaleString("en-US") : "N/A"}
- Relative Strength Index (RSI 14): ${safeRsi}
- MA20: ${safeMa20} | MA50: ${safeMa50}
- Recent Candles Close Prices: ${closes.length > 0 ? JSON.stringify(closes) : "N/A"}

Provide a concise, quantitative technical market analysis with realistic support/resistance levels grounded in the provided price and range.
`;

    const response = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            symbol: { type: Type.STRING },
            bias: { type: Type.STRING, enum: ["Bullish", "Bearish", "Neutral"] },
            confidenceScore: { type: Type.NUMBER },
            summary: { type: Type.STRING },
            supportLevels: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            resistanceLevels: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            technicalHighlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            recommendedStrategy: {
              type: Type.OBJECT,
              properties: {
                action: { type: Type.STRING },
                entryZone: { type: Type.STRING },
                targetPrice: { type: Type.STRING },
                stopLossPrice: { type: Type.STRING },
                riskRewardRatio: { type: Type.STRING },
              },
            },
          },
        },
      },
    });

    const responseText = (response.text || "{}").trim();
    const cleaned = responseText.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
    const data = JSON.parse(cleaned);
    res.json({ success: true, analysis: data });
  } catch (error: any) {
    if (error?.status === 401) {
      return handleRouteError(res, error);
    }
    console.error("Error generating AI analysis:", error);
    res.status(500).json({
      success: false,
      error: error.message || "Failed to generate market analysis",
    });
  }
});

export default router;
