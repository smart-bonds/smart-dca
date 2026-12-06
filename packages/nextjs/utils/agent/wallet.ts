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

// The account's own EVM address (for ECDSA accounts: derived from its key, e.g. 0xb321…), read from the ledger.
// SaucerSwap's unwrapWHBAR must send HBAR to this address: the "long-zero" form (0x000…<account number>) reverts.
export async function getAgentEvmAddress(): Promise<`0x${string}`> {
  const accountId = getAgentAccountId().toString();
  const res = await fetch(`${MIRROR_NODE_URL}/api/v1/accounts/${accountId}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Mirror node error ${res.status} reading account ${accountId}`);
  const { evm_address } = (await res.json()) as { evm_address?: string };
  if (!evm_address || !/^0x[0-9a-fA-F]{40}$/.test(evm_address)) {
    throw new Error(`Account ${accountId} has no EVM address on the ledger`);
  }
  return evm_address as `0x${string}`;
}

type MirrorTransactionsPage = {
  transactions?: { token_transfers?: { token_id: string; account: string; amount: number }[] }[];
  links?: { next?: string | null };
};

// Stop paging after this many pages (100 transactions each). If there's more, fail safe: error → no buy.
const MAX_HISTORY_PAGES = 20;

// Total USDC that left the agent account in the last 24 hours, read from the public ledger (mirror node).
// Counts every USDC outflow, not just agent swaps: if you move USDC out by hand, that counts too (the safe direction).
export async function getUsdcSpentLast24h(): Promise<number> {
  const accountId = getAgentAccountId().toString();
  const since = Math.floor(Date.now() / 1000) - 24 * 60 * 60;
  let path: string | null =
    `/api/v1/transactions?account.id=${accountId}&timestamp=gte:${since}&result=success&limit=100&order=desc`;
  let spentUnits = 0;

  for (let page = 0; path; page++) {
    if (page >= MAX_HISTORY_PAGES) throw new Error("Too much recent activity to check the 24-hour limit safely");
    const res = await fetch(`${MIRROR_NODE_URL}${path}`, { cache: "no-store" });
    if (!res.ok) throw new Error(`Mirror node error ${res.status} reading recent transactions`);
    const data = (await res.json()) as MirrorTransactionsPage;
    for (const tx of data.transactions ?? []) {
      for (const t of tx.token_transfers ?? []) {
        if (t.token_id === USDC_TOKEN_ID && t.account === accountId && t.amount < 0) spentUnits += -t.amount;
      }
    }
    path = data.links?.next ?? null;
  }

  return spentUnits / 10 ** USDC_DECIMALS;
}

export async function getAgentBalances(): Promise<AgentBalances> {
  const accountId = getAgentAccountId();
  const [hbar, usdcInfo] = await Promise.all([getHbarBalance(accountId), getUsdcBalance(accountId)]);
  return { accountId: accountId.toString(), hbar, ...usdcInfo };
}
