// Fixed on-chain IDs and swap settings the agent uses on Hedera testnet.

// SaucerSwap's testnet USDC (created Feb 2024 alongside SaucerSwap's testnet router). 6 decimals.
// Token names on testnet are chosen freely by their creators: always identify tokens by ID, never by name.
export const USDC_TOKEN_ID = "0.0.5449";
export const USDC_DECIMALS = 6;

export const MIRROR_NODE_URL = "https://testnet.mirrornode.hedera.com";
export const HASHSCAN_URL = "https://hashscan.io/testnet";

// SaucerSwap V2 on testnet. Router and quoter checked on the mirror node (in use, not deleted).
export const SWAP_ROUTER_ID = "0.0.1414040";
export const QUOTER_ID = "0.0.1390002";
// Wrapped HBAR: SaucerSwap pools hold WHBAR; the router unwraps it to real HBAR for us.
export const WHBAR_TOKEN_ID = "0.0.15058";
// USDC/WHBAR pool 0.0.9283328 uses the 0.30% fee tier.
export const POOL_FEE = 3000;
// HBAR (8 decimals: 1 HBAR = 100,000,000 tinybars).
export const HBAR_DECIMALS = 8;

// Cancel the swap if we'd receive more than this % less HBAR than quoted.
export const MAX_SLIPPAGE_PCT = 1;
// Swap must land within this many seconds, or the router rejects it.
export const SWAP_DEADLINE_SECONDS = 120;
// Gas limit for the swap + unwrap transaction. Measured on 2026-12-06: 38 successful USDC→HBAR swaps through this
// router used 898k–945k gas (others set ~1.2M); our first try with 500k ran out of gas and reverted.
// Hedera charges for at least 80% of the limit, so don't set it much higher than needed.
export const SWAP_GAS = 1_200_000;
