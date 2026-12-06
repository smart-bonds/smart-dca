// Hard safety limits. The AI only suggests a size; these rules decide the real amount.
// Pure function, no network calls: easy to read, test and explain.
import type { BuySize } from "./decide";

export const LIMITS = {
  // USDC spent for each AI size.
  sizeUsdc: { skip: 0, small: 1, normal: 2, large: 4 } satisfies Record<BuySize, number>,
  // Absolute cap for one buy, even if the size table above is changed by mistake.
  maxPerBuyUsdc: 4,
  // Rolling 24-hour spending cap.
  maxPer24hUsdc: 10,
  // Never buy less than this (avoids pointless dust trades after other limits cut the amount).
  minBuyUsdc: 0.5,
  // Keep enough HBAR to pay Hedera transaction fees.
  minHbarForFees: 5,
};

export type LimitsContext = {
  usdcBalance: number;
  hbarBalance: number;
  // Total USDC spent by the agent in the last 24 hours.
  spentLast24hUsdc: number;
};

export type BuyPlan = {
  aiSize: BuySize;
  requestedUsdc: number;
  // Final amount to spend. 0 means no buy.
  amountUsdc: number;
  // Plain-English explanation of every rule that changed or blocked the buy.
  notes: string[];
};

// Round down to whole cents so limits can never be exceeded by rounding.
const floorCents = (n: number) => Math.floor(n * 100) / 100;

export function applyLimits(aiSize: BuySize, ctx: LimitsContext): BuyPlan {
  const requestedUsdc = LIMITS.sizeUsdc[aiSize];
  const notes: string[] = [];
  const block = (note: string): BuyPlan => ({ aiSize, requestedUsdc, amountUsdc: 0, notes: [...notes, note] });

  if (requestedUsdc <= 0) return block("AI chose to skip this run.");

  const values = [ctx.usdcBalance, ctx.hbarBalance, ctx.spentLast24hUsdc];
  if (values.some(v => !Number.isFinite(v) || v < 0)) return block("Blocked: wallet or history data looks invalid.");

  if (ctx.hbarBalance < LIMITS.minHbarForFees) {
    return block(`Blocked: only ${ctx.hbarBalance.toFixed(2)} HBAR left, need ${LIMITS.minHbarForFees} for fees.`);
  }

  let amount = requestedUsdc;

  if (amount > LIMITS.maxPerBuyUsdc) {
    amount = LIMITS.maxPerBuyUsdc;
    notes.push(`Cut to the per-buy maximum of ${LIMITS.maxPerBuyUsdc} USDC.`);
  }

  const leftToday = floorCents(LIMITS.maxPer24hUsdc - ctx.spentLast24hUsdc);
  if (leftToday <= 0) return block(`Blocked: already spent the ${LIMITS.maxPer24hUsdc} USDC 24-hour limit.`);
  if (amount > leftToday) {
    amount = leftToday;
    notes.push(`Cut to ${leftToday} USDC to stay under the ${LIMITS.maxPer24hUsdc} USDC 24-hour limit.`);
  }

  if (amount > ctx.usdcBalance) {
    const available = floorCents(ctx.usdcBalance);
    if (available < LIMITS.minBuyUsdc) {
      return block(`Blocked: not enough USDC in the wallet (${available} USDC, minimum buy is ${LIMITS.minBuyUsdc}).`);
    }
    amount = available;
    notes.push(`Cut to ${amount} USDC: that's all the USDC in the wallet.`);
  }

  if (amount < LIMITS.minBuyUsdc) {
    return block(`Blocked: ${amount} USDC is below the ${LIMITS.minBuyUsdc} USDC minimum buy.`);
  }

  return { aiSize, requestedUsdc, amountUsdc: amount, notes };
}
