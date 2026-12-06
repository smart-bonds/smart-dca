import { NextResponse } from "next/server";
import { decideBuySize } from "~~/utils/agent/decide";
import { applyLimits } from "~~/utils/agent/limits";
import { getMarketSnapshot } from "~~/utils/agent/market";
import { getAgentBalances } from "~~/utils/agent/wallet";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// POST (not GET): each call asks the AI, so browsers and caches must never run it on their own.
// Dry run: market → AI decision → hard limits. Nothing is bought yet.
export async function POST() {
  try {
    const [market, balances] = await Promise.all([getMarketSnapshot(), getAgentBalances()]);
    const decision = await decideBuySize(market);
    // TODO(step 6): replace 0 with the real total from the buy history.
    const spentLast24hUsdc = 0;
    const plan = applyLimits(decision.size, {
      usdcBalance: balances.usdc,
      hbarBalance: balances.hbar,
      spentLast24hUsdc,
    });
    return NextResponse.json({ market, decision, plan, balances, spentLast24hUsdc });
  } catch (e) {
    console.error("[api/decide]", e);
    const message = e instanceof Error ? e.message : "Could not get a decision";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
