// Hard safety limits. The AI only suggests a size; these rules decide the real amount.
// Pure function, no network calls: easy to read, test and explain.
// Safe to import in the browser too: the "Safety rules" panel reads LIMITS from here, so page and code never disagree.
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

// The rules in the order they are checked, with a plain-English description for the page.
export const RULES = [
  {
    id: "aiSize",
    name: "AI size → amount",
    text: `skip = 0, small = ${LIMITS.sizeUsdc.small}, normal = ${LIMITS.sizeUsdc.normal}, large = ${LIMITS.sizeUsdc.large} USDC`,
  },
  { id: "validData", name: "Valid data", text: "Wallet and history numbers must make sense, or no buy" },
  {
    id: "hbarForFees",
    name: "HBAR for fees",
    text: `Keep at least ${LIMITS.minHbarForFees} HBAR to pay transaction fees`,
  },
  { id: "perBuyMax", name: "Per-buy maximum", text: `Never more than ${LIMITS.maxPerBuyUsdc} USDC in one buy` },
  { id: "dailyLimit", name: "24-hour limit", text: `Never more than ${LIMITS.maxPer24hUsdc} USDC in any 24 hours` },
  { id: "usdcBalance", name: "USDC in wallet", text: "Can't spend more USDC than the wallet holds" },
  { id: "minBuy", name: "Minimum buy", text: `Never buy less than ${LIMITS.minBuyUsdc} USDC` },
] as const;

export type RuleId = (typeof RULES)[number]["id"];

export type CheckStatus =
  // Rule satisfied, amount unchanged.
  | "pass"
  // Rule satisfied by cutting the amount.
  | "adjusted"
  // Rule failed: no buy.
  | "fail"
  // An earlier rule already blocked the buy.
  | "not_checked";

export type RuleCheck = { id: RuleId; name: string; status: CheckStatus; detail: string };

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
  // One entry per rule in RULES, in order: what each rule did on this run.
  checks: RuleCheck[];
};

// Round down to whole cents so limits can never be exceeded by rounding.
const floorCents = (n: number) => Math.floor(n * 100) / 100;

export function applyLimits(aiSize: BuySize, ctx: LimitsContext): BuyPlan {
  const requestedUsdc = LIMITS.sizeUsdc[aiSize];
  const checks: RuleCheck[] = [];
  const record = (id: RuleId, status: CheckStatus, detail: string) => {
    const rule = RULES.find(r => r.id === id)!;
    checks.push({ id, name: rule.name, status, detail });
  };
  // Stop here: mark this rule failed and every later rule "not checked".
  const block = (id: RuleId, detail: string): BuyPlan => {
    record(id, "fail", detail);
    for (const rule of RULES.slice(checks.length)) {
      checks.push({ id: rule.id, name: rule.name, status: "not_checked", detail: "Not checked: buy already blocked" });
    }
    return { aiSize, requestedUsdc, amountUsdc: 0, checks };
  };

  if (requestedUsdc <= 0) return block("aiSize", "AI chose to skip this run");
  record("aiSize", "pass", `AI chose ${aiSize} → ${requestedUsdc} USDC`);

  const values = [ctx.usdcBalance, ctx.hbarBalance, ctx.spentLast24hUsdc];
  if (values.some(v => !Number.isFinite(v) || v < 0)) return block("validData", "Wallet or history data looks invalid");
  record("validData", "pass", "Wallet and history data look fine");

  if (ctx.hbarBalance < LIMITS.minHbarForFees) {
    return block("hbarForFees", `Only ${ctx.hbarBalance.toFixed(2)} HBAR left, need ${LIMITS.minHbarForFees}`);
  }
  record("hbarForFees", "pass", `${ctx.hbarBalance.toFixed(2)} HBAR ≥ ${LIMITS.minHbarForFees}`);

  let amount = requestedUsdc;

  if (amount > LIMITS.maxPerBuyUsdc) {
    record("perBuyMax", "adjusted", `Cut from ${amount} to ${LIMITS.maxPerBuyUsdc} USDC`);
    amount = LIMITS.maxPerBuyUsdc;
  } else {
    record("perBuyMax", "pass", `${amount} ≤ ${LIMITS.maxPerBuyUsdc} USDC`);
  }

  const spent = floorCents(ctx.spentLast24hUsdc);
  const leftToday = floorCents(LIMITS.maxPer24hUsdc - ctx.spentLast24hUsdc);
  if (leftToday <= 0) {
    return block("dailyLimit", `Already spent ${spent} of ${LIMITS.maxPer24hUsdc} USDC in the last 24h`);
  }
  if (amount > leftToday) {
    record(
      "dailyLimit",
      "adjusted",
      `Cut from ${amount} to ${leftToday} USDC (${spent} of ${LIMITS.maxPer24hUsdc} already spent in 24h)`,
    );
    amount = leftToday;
  } else {
    record("dailyLimit", "pass", `${spent} spent + ${amount} ≤ ${LIMITS.maxPer24hUsdc} USDC in 24h`);
  }

  const available = floorCents(ctx.usdcBalance);
  if (amount > ctx.usdcBalance) {
    if (available < LIMITS.minBuyUsdc) {
      return block("usdcBalance", `Only ${available} USDC in the wallet (minimum buy is ${LIMITS.minBuyUsdc})`);
    }
    record("usdcBalance", "adjusted", `Cut from ${amount} to ${available} USDC: all the USDC in the wallet`);
    amount = available;
  } else {
    record("usdcBalance", "pass", `${available} USDC in wallet ≥ ${amount}`);
  }

  if (amount < LIMITS.minBuyUsdc) {
    return block("minBuy", `${amount} USDC is below the ${LIMITS.minBuyUsdc} USDC minimum`);
  }
  record("minBuy", "pass", `${amount} ≥ ${LIMITS.minBuyUsdc} USDC`);

  return { aiSize, requestedUsdc, amountUsdc: amount, checks };
}
