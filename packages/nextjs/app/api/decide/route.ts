import { NextResponse } from "next/server";
import { decideBuySize } from "~~/utils/agent/decide";
import { getMarketSnapshot } from "~~/utils/agent/market";

export const dynamic = "force-dynamic";

// POST (not GET): each call asks the AI, so browsers and caches must never run it on their own.
export async function POST() {
  try {
    const market = await getMarketSnapshot();
    const decision = await decideBuySize(market);
    return NextResponse.json({ market, decision });
  } catch (e) {
    console.error("[api/decide]", e);
    const message = e instanceof Error ? e.message : "Could not get a decision";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
