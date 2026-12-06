import { NextResponse } from "next/server";
import { getMarketSnapshot } from "~~/utils/agent/market";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getMarketSnapshot());
  } catch (e) {
    console.error("[api/market]", e);
    const message = e instanceof Error ? e.message : "Could not fetch market data";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
