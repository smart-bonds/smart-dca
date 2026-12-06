import { NextResponse } from "next/server";
import { runAgent } from "~~/utils/agent/run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Preview: market → AI decision → safety limits. Never swaps.
// POST (not GET): each call asks the AI, so browsers and caches must never run it on their own.
export async function POST() {
  try {
    return NextResponse.json(await runAgent({ execute: false }));
  } catch (e) {
    console.error("[api/decide]", e);
    const message = e instanceof Error ? e.message : "Could not get a decision";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
