import { NextResponse } from "next/server";
import { runAgent } from "~~/utils/agent/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A swap waits for consensus and the mirror node: allow up to a minute.
export const maxDuration = 60;

// Real run: market → AI decision → safety limits → swap on SaucerSwap testnet if the limits allow a buy.
// TODO(before deploying publicly): protect this route with a secret; today anyone who can open the page can trigger it.
export async function POST() {
  try {
    return NextResponse.json(await runAgent({ execute: true }));
  } catch (e) {
    console.error("[api/run]", e);
    const message = e instanceof Error ? e.message : "Run failed";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
