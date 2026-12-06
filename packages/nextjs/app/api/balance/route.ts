import { NextResponse } from "next/server";
import { getAgentBalances } from "~~/utils/agent/wallet";

// Runs on the server only, so values from .env never reach the browser.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json(await getAgentBalances());
  } catch (e) {
    console.error("[api/balance]", e);
    const message = e instanceof Error ? e.message : "Could not fetch balances from Hedera testnet";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
