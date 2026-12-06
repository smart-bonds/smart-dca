// The real trade: swap USDC for HBAR on SaucerSwap V2 (testnet). Server-side only (uses HEDERA_PRIVATE_KEY).
//
// Flow, following SaucerSwap's "swap tokens for HBAR" guide:
//   1. Quote (free, read-only): how much HBAR would this USDC buy right now?
//   2. Approve the router to spend exactly this amount of USDC, no more.
//   3. One transaction (multicall): exactInput swaps USDC → WHBAR into the router,
//      then unwrapWHBAR turns it into real HBAR and sends it to our account.
//      amountOutMinimum (quote minus MAX_SLIPPAGE_PCT) makes the whole thing revert if the price moved against us.
import {
  HASHSCAN_URL,
  HBAR_DECIMALS,
  MAX_SLIPPAGE_PCT,
  MIRROR_NODE_URL,
  POOL_FEE,
  QUOTER_ID,
  SWAP_DEADLINE_SECONDS,
  SWAP_GAS,
  SWAP_ROUTER_ID,
  USDC_DECIMALS,
  USDC_TOKEN_ID,
  WHBAR_TOKEN_ID,
} from "./config";
import { getAgentAccountId, getAgentEvmAddress } from "./wallet";
import {
  AccountAllowanceApproveTransaction,
  AccountId,
  Client,
  ContractExecuteTransaction,
  ContractId,
  PrivateKey,
  TokenId,
} from "@hiero-ledger/sdk";
import { type Hex, concatHex, decodeFunctionResult, encodeFunctionData, hexToBytes, toHex } from "viem";

const ROUTER_ABI = [
  {
    type: "function",
    name: "exactInput",
    stateMutability: "payable",
    inputs: [
      {
        name: "params",
        type: "tuple",
        components: [
          { name: "path", type: "bytes" },
          { name: "recipient", type: "address" },
          { name: "deadline", type: "uint256" },
          { name: "amountIn", type: "uint256" },
          { name: "amountOutMinimum", type: "uint256" },
        ],
      },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
  {
    type: "function",
    name: "unwrapWHBAR",
    stateMutability: "payable",
    inputs: [
      { name: "amountMinimum", type: "uint256" },
      { name: "recipient", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "multicall",
    stateMutability: "payable",
    inputs: [{ name: "data", type: "bytes[]" }],
    outputs: [{ name: "results", type: "bytes[]" }],
  },
] as const;

const QUOTER_ABI = [
  {
    type: "function",
    name: "quoteExactInput",
    stateMutability: "nonpayable",
    inputs: [
      { name: "path", type: "bytes" },
      { name: "amountIn", type: "uint256" },
    ],
    outputs: [
      { name: "amountOut", type: "uint256" },
      { name: "sqrtPriceX96AfterList", type: "uint160[]" },
      { name: "initializedTicksCrossedList", type: "uint32[]" },
      { name: "gasEstimate", type: "uint256" },
    ],
  },
] as const;

export type SwapResult = {
  amountUsdc: number;
  quotedHbar: number;
  // Least HBAR we accepted: below this the swap would have reverted.
  minHbar: number;
  // null only if the mirror node hadn't caught up in time; the swap itself still succeeded.
  receivedHbar: number | null;
  // Hedera fees paid for the approval + swap transactions (null if not readable yet).
  feesHbar: number | null;
  transactionId: string;
  hashscanUrl: string;
};

// "0.0.123@1700000000.123456789" → "0.0.123-1700000000-123456789" (the mirror node's transaction ID format).
export const toMirrorTxId = (transactionId: string) => {
  const [account, time] = transactionId.split("@");
  return `${account}-${time.replace(".", "-")}`;
};

// The mirror node trails the network by a few seconds: poll until the record appears (or give up → null).
async function waitForMirror<T>(path: string, timeoutMs = 20_000): Promise<T | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await fetch(`${MIRROR_NODE_URL}${path}`, { cache: "no-store" });
    if (res.ok) return (await res.json()) as T;
    await new Promise(resolve => setTimeout(resolve, 2_000));
  }
  console.warn("[swap] Not visible on the mirror node yet:", path);
  return null;
}

// Sum of the fees charged for these transactions, from the mirror node.
async function getFeesHbar(transactionIds: string[]): Promise<number | null> {
  let tinybars = 0;
  for (const id of transactionIds) {
    const data = await waitForMirror<{ transactions?: { nonce: number; charged_tx_fee: number }[] }>(
      `/api/v1/transactions/${toMirrorTxId(id)}`,
    );
    const tx = data?.transactions?.find(t => t.nonce === 0);
    if (!tx) return null;
    tinybars += tx.charged_tx_fee;
  }
  return tinybars / 10 ** HBAR_DECIMALS;
}

// Hedera IDs (0.0.N) as 20-byte EVM addresses, the form SaucerSwap's contracts expect.
const evmAddress = (id: string) => `0x${ContractId.fromString(id).toEvmAddress()}` as Hex;

// Pool path: tokenIn (20 bytes) + fee (3 bytes) + tokenOut (20 bytes).
const SWAP_PATH = concatHex([evmAddress(USDC_TOKEN_ID), toHex(POOL_FEE, { size: 3 }), evmAddress(WHBAR_TOKEN_ID)]);

const toUsdcUnits = (usdc: number) => BigInt(Math.round(usdc * 10 ** USDC_DECIMALS));
const fromTinybars = (tinybars: bigint) => Number(tinybars) / 10 ** HBAR_DECIMALS;

function getOperatorKey(): PrivateKey {
  const raw = process.env.HEDERA_PRIVATE_KEY?.trim();
  if (!raw) throw new Error("HEDERA_PRIVATE_KEY is not set in packages/nextjs/.env");
  // Accept raw hex (with or without 0x) or DER-encoded keys. Never include the key in error messages.
  const hex = raw.replace(/^0x/i, "");
  try {
    return /^[0-9a-f]{64}$/i.test(hex) ? PrivateKey.fromStringECDSA(hex) : PrivateKey.fromStringDer(hex);
  } catch {
    throw new Error("HEDERA_PRIVATE_KEY is not a valid ECDSA private key (expected 64 hex characters)");
  }
}

// Free check that HEDERA_PRIVATE_KEY really belongs to HEDERA_ACCOUNT_ID: compare its public key with the one
// on the ledger. Returns a problem description, or null when the key matches.
export async function checkOperatorKey(): Promise<string | null> {
  try {
    const accountId = getAgentAccountId();
    const publicKey = getOperatorKey().publicKey.toStringRaw().toLowerCase();
    const res = await fetch(`${MIRROR_NODE_URL}/api/v1/accounts/${accountId}`, { cache: "no-store" });
    if (!res.ok) return `Could not read account ${accountId} from the mirror node (${res.status})`;
    const { key } = (await res.json()) as { key?: { _type?: string; key?: string } };
    if (key?._type !== "ECDSA_SECP256K1") return `Account ${accountId} doesn't use an ECDSA key`;
    if (key.key?.toLowerCase() !== publicKey) return `HEDERA_PRIVATE_KEY doesn't belong to account ${accountId}`;
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "Could not check HEDERA_PRIVATE_KEY";
  }
}

// Free, read-only price check through the mirror node: no transaction, no fee.
export async function quoteUsdcToHbar(amountUsdc: number): Promise<bigint> {
  const data = encodeFunctionData({
    abi: QUOTER_ABI,
    functionName: "quoteExactInput",
    args: [SWAP_PATH, toUsdcUnits(amountUsdc)],
  });
  const res = await fetch(`${MIRROR_NODE_URL}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ block: "latest", data, to: evmAddress(QUOTER_ID) }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`SaucerSwap quote failed (mirror node ${res.status})`);
  const { result } = (await res.json()) as { result: Hex };
  const [amountOut] = decodeFunctionResult({ abi: QUOTER_ABI, functionName: "quoteExactInput", data: result });
  return amountOut;
}

// The router call: exactInput (USDC → WHBAR, kept by the router) then unwrapWHBAR (WHBAR → HBAR to `recipient`).
// `recipient` must be the account's own EVM address (see getAgentEvmAddress), not the long-zero form.
export function buildSwapCalldata(amountIn: bigint, minOut: bigint, recipient: Hex): Hex {
  const deadline = BigInt(Math.floor(Date.now() / 1000) + SWAP_DEADLINE_SECONDS);
  const swapCall = encodeFunctionData({
    abi: ROUTER_ABI,
    functionName: "exactInput",
    args: [{ path: SWAP_PATH, recipient: evmAddress(SWAP_ROUTER_ID), deadline, amountIn, amountOutMinimum: minOut }],
  });
  const unwrapCall = encodeFunctionData({ abi: ROUTER_ABI, functionName: "unwrapWHBAR", args: [minOut, recipient] });
  return encodeFunctionData({ abi: ROUTER_ABI, functionName: "multicall", args: [[swapCall, unwrapCall]] });
}

// Simulate the router call against current ledger state (free, nothing is sent). Returns why it would fail, or null.
async function simulateSwap(calldata: Hex, from: Hex): Promise<string | null> {
  const res = await fetch(`${MIRROR_NODE_URL}/api/v1/contracts/call`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      block: "latest",
      from,
      to: evmAddress(SWAP_ROUTER_ID),
      data: calldata,
      gas: SWAP_GAS,
      estimate: true,
    }),
    cache: "no-store",
  });
  if (res.ok) return null;
  const body = (await res.json().catch(() => ({}))) as {
    _status?: { messages?: { message?: string; detail?: string }[] };
  };
  const msg = body._status?.messages?.[0];
  return [msg?.message, msg?.detail].filter(Boolean).join(": ") || `mirror node HTTP ${res.status}`;
}

export async function swapUsdcForHbar(amountUsdc: number): Promise<SwapResult> {
  const accountId = getAgentAccountId();
  const client = Client.forTestnet().setOperator(accountId, getOperatorKey());

  try {
    const amountIn = toUsdcUnits(amountUsdc);
    const quoted = await quoteUsdcToHbar(amountUsdc);
    if (quoted <= 0n) throw new Error("SaucerSwap quote returned 0 HBAR: pool may be empty");
    const minOut = (quoted * BigInt(100 * (100 - MAX_SLIPPAGE_PCT))) / 10_000n;
    // Look this up before approving anything, so a missing address can't leave an approval behind.
    const recipient = await getAgentEvmAddress();

    // 2. Allow the router to pull exactly amountIn USDC from our account.
    const approval = await new AccountAllowanceApproveTransaction()
      .approveTokenAllowance(
        TokenId.fromString(USDC_TOKEN_ID),
        accountId,
        AccountId.fromString(SWAP_ROUTER_ID),
        Number(amountIn),
      )
      .execute(client);
    await approval.getReceipt(client);

    // 3. Swap + unwrap in one transaction.
    const multicall = buildSwapCalldata(amountIn, minOut, recipient);

    // Free dry run on the mirror node first: if it would revert, stop here instead of paying ~1–2 HBAR in gas.
    const simulationProblem = await simulateSwap(multicall, recipient);
    if (simulationProblem) throw new Error(`Swap cancelled before sending: simulation failed (${simulationProblem})`);

    const response = await new ContractExecuteTransaction()
      .setContractId(ContractId.fromString(SWAP_ROUTER_ID))
      .setGas(SWAP_GAS)
      .setFunctionParameters(hexToBytes(multicall))
      .execute(client);
    // getReceipt waits for consensus and throws if the transaction failed (e.g. slippage revert).
    await response.getReceipt(client);

    // From here on the swap has happened. Read its outcome from the mirror node (the public ledger record).
    const swapTxId = response.transactionId.toString();
    const result = await waitForMirror<{ call_result: Hex; timestamp: string }>(
      `/api/v1/contracts/results/${toMirrorTxId(swapTxId)}`,
    );
    const hashscanUrl = `${HASHSCAN_URL}/transaction/${result?.timestamp ?? toMirrorTxId(swapTxId)}`;

    // multicall returns bytes[]: [exactInput's amountOut, unwrapWHBAR's (empty) result].
    // Note: viem returns a single output directly, not wrapped in an array.
    let receivedHbar: number | null = null;
    if (result?.call_result) {
      const results = decodeFunctionResult({ abi: ROUTER_ABI, functionName: "multicall", data: result.call_result });
      receivedHbar = fromTinybars(
        decodeFunctionResult({ abi: ROUTER_ABI, functionName: "exactInput", data: results[0] }),
      );
    }

    const feesHbar = await getFeesHbar([approval.transactionId.toString(), swapTxId]);

    return {
      amountUsdc,
      quotedHbar: fromTinybars(quoted),
      minHbar: fromTinybars(minOut),
      receivedHbar,
      feesHbar,
      transactionId: swapTxId,
      hashscanUrl,
    };
  } finally {
    client.close();
  }
}
