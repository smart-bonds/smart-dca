// One full agent run: market → AI decision → safety limits → (optionally) the real swap.
// Used by "Preview" (execute: false, changes nothing) and "Run now" (execute: true), and later by the schedule.
import { type Decision, decideBuySize } from "./decide";
import { type BuyPlan, applyLimits } from "./limits";
import { type MarketSnapshot, getMarketSnapshot } from "./market";
import { type SwapResult, checkOperatorKey, swapUsdcForHbar } from "./swap";
import { type AgentBalances, getAgentBalances, getUsdcSpentLast24h } from "./wallet";

export type RunResult = {
  executed: boolean;
  market: MarketSnapshot;
  balances: AgentBalances;
  spentLast24hUsdc: number;
  decision: Decision;
  plan: BuyPlan;
  // null when the private key matches the account; otherwise why the agent can't sign swaps.
  keyProblem: string | null;
  // Present only when a real swap happened.
  swap?: SwapResult;
  startedAt: string;
};

// Only one run at a time in this server: blocks double-clicks and overlapping scheduled runs.
let isRunning = false;

export async function runAgent({ execute }: { execute: boolean }): Promise<RunResult> {
  if (isRunning) throw new Error("A run is already in progress. Wait for it to finish.");
  isRunning = true;
  const startedAt = new Date().toISOString();

  try {
    const [market, balances, spentLast24hUsdc, keyProblem] = await Promise.all([
      getMarketSnapshot(),
      getAgentBalances(),
      getUsdcSpentLast24h(),
      checkOperatorKey(),
    ]);
    const decision = await decideBuySize(market);
    const plan = applyLimits(decision.size, {
      usdcBalance: balances.usdc,
      hbarBalance: balances.hbar,
      spentLast24hUsdc,
    });

    const result: RunResult = {
      executed: false,
      market,
      balances,
      spentLast24hUsdc,
      decision,
      plan,
      keyProblem,
      startedAt,
    };
    if (!execute || plan.amountUsdc <= 0) return result;
    if (keyProblem) throw new Error(`Can't swap: ${keyProblem}`);

    // swapUsdcForHbar waits until the mirror node shows the swap, so the next run's 24-hour total includes it.
    const swap = await swapUsdcForHbar(plan.amountUsdc);
    return { ...result, executed: true, swap };
  } finally {
    isRunning = false;
  }
}
