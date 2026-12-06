// Reads the agent wallet's balances on Hedera testnet. Server-side only (uses HEDERA_ACCOUNT_ID).
import { MIRROR_NODE_URL, USDC_DECIMALS, USDC_TOKEN_ID } from "./config";
import { AccountId, Client, MirrorNodeAccountBalanceQuery } from "@hiero-ledger/sdk";

export type AgentBalances = {
  accountId: string;
  hbar: number;
  usdc: number;
  // False until the account has "associated" (opted in to) the USDC token, which Hedera requires before holding it.
  usdcAssociated: boolean;
};

export function getAgentAccountId(): AccountId {
  const raw = process.env.HEDERA_ACCOUNT_ID?.trim();
  if (!raw) throw new Error("HEDERA_ACCOUNT_ID is not set in packages/nextjs/.env");
  try {
    return AccountId.fromString(raw);
  } catch {
    throw new Error("HEDERA_ACCOUNT_ID is not a valid account ID (expected 0.0.x)");
  }
}

async function getHbarBalance(accountId: AccountId): Promise<number> {
  // Mirror node query: free, no private key needed (the old AccountBalanceQuery is deprecated).
  const client = Client.forTestnet();
  try {
    const balance = await new MirrorNodeAccountBalanceQuery().setAccountId(accountId).execute(client);
    return balance.hbars.toBigNumber().toNumber();
  } finally {
    client.close();
  }
}

async function getUsdcBalance(accountId: AccountId): Promise<{ usdc: number; usdcAssociated: boolean }> {
  const url = `${MIRROR_NODE_URL}/api/v1/accounts/${accountId}/tokens?token.id=${USDC_TOKEN_ID}`;
  const res = await fetch(url, { cache: "no-store" });
  if (!res.ok) throw new Error(`Mirror node error ${res.status} reading USDC balance`);
  const data = (await res.json()) as { tokens?: { token_id: string; balance: number }[] };
  const entry = data.tokens?.find(t => t.token_id === USDC_TOKEN_ID);
  if (!entry) return { usdc: 0, usdcAssociated: false };
  return { usdc: entry.balance / 10 ** USDC_DECIMALS, usdcAssociated: true };
}

export async function getAgentBalances(): Promise<AgentBalances> {
  const accountId = getAgentAccountId();
  const [hbar, usdcInfo] = await Promise.all([getHbarBalance(accountId), getUsdcBalance(accountId)]);
  return { accountId: accountId.toString(), hbar, ...usdcInfo };
}
