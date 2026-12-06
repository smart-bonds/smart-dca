import { NextResponse } from "next/server";
import { AccountId, Client, MirrorNodeAccountBalanceQuery } from "@hiero-ledger/sdk";

// Runs on the server only, so values from .env never reach the browser.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const accountIdRaw = process.env.HEDERA_ACCOUNT_ID?.trim();
  if (!accountIdRaw) {
    return NextResponse.json({ error: "HEDERA_ACCOUNT_ID is not set in packages/nextjs/.env" }, { status: 500 });
  }

  let accountId: AccountId;
  try {
    accountId = AccountId.fromString(accountIdRaw);
  } catch {
    return NextResponse.json(
      { error: "HEDERA_ACCOUNT_ID is not a valid account ID (expected 0.0.x)" },
      { status: 500 },
    );
  }

  // Reads from the free mirror node (the old AccountBalanceQuery is deprecated), so no private key is needed.
  const client = Client.forTestnet();
  try {
    const balance = await new MirrorNodeAccountBalanceQuery().setAccountId(accountId).execute(client);
    return NextResponse.json({
      accountId: accountId.toString(),
      hbar: balance.hbars.toBigNumber().toNumber(),
    });
  } catch (e) {
    console.error("[api/balance]", e);
    return NextResponse.json({ error: "Could not fetch balance from Hedera testnet" }, { status: 502 });
  } finally {
    client.close();
  }
}
