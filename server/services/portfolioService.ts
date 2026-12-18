import { runWithDbRetry } from "../db";

export async function fetchCanonicalPortfolio(userId: string) {
  return runWithDbRetry(async (cols) => {
    const pf = await cols.portfolios.findOne({ userId });

    const portfolio = {
      usdtBalance: 10.0,
      fundingUsdt: 0.0,
      copyUsdt: 0.0,
      earnUsdt: 0.0,
      spotBalances: {} as Record<string, number>,
    };

    if (pf) {
      portfolio.usdtBalance = Math.max(0, Number(pf.usdtBalance || 0));
      portfolio.fundingUsdt = Math.max(0, Number(pf.fundingUsdt || 0));
      portfolio.copyUsdt = Math.max(0, Number(pf.copyUsdt || 0));
      portfolio.earnUsdt = Math.max(0, Number(pf.earnUsdt || 0));
    } else {
      await cols.portfolios.updateOne(
        { userId },
        {
          $setOnInsert: {
            userId,
            usdtBalance: 10.0,
            fundingUsdt: 0.0,
            copyUsdt: 0.0,
            earnUsdt: 0.0,
            updatedAt: Date.now(),
          },
        },
        { upsert: true }
      );
    }

    const spotDocs = await cols.spotBalances.find({ userId }).toArray();
    const spotBalances: Record<string, number> = {};
    for (const doc of spotDocs) {
      spotBalances[String(doc.asset)] = Math.max(0, Number(doc.amount || 0));
    }
    portfolio.spotBalances = spotBalances;

    return portfolio;
  });
}
