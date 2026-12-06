// The AI step: given market data, Groq picks a buy size and explains why.
// Server-side only (uses GROQ_API_KEY). The size is a suggestion: hard limits in code (step 4) decide the amount.
import type { MarketSnapshot } from "./market";

const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = "openai/gpt-oss-120b";
const TIMEOUT_MS = 20_000;
const MAX_REASON_LENGTH = 300;

export const BUY_SIZES = ["skip", "small", "normal", "large"] as const;
export type BuySize = (typeof BUY_SIZES)[number];

export type Decision = {
  size: BuySize;
  reason: string;
  // "ai" when Groq answered properly, "fallback" when we had to skip because it didn't.
  source: "ai" | "fallback";
  model: string;
};

const SYSTEM_PROMPT = `You are the decision module of a dollar-cost averaging (DCA) agent that buys HBAR on a fixed schedule.
Each run you choose how much to buy this time: "skip", "small", "normal" or "large".

Guidelines:
- "normal" is the default: steady buying is the point of DCA.
- Favour "large" when the price has dipped (negative 24h and/or 7d change) and volatility is not extreme: buying dips lowers the average cost.
- Favour "small" after a sharp pump (e.g. 24h change above +10%), to avoid chasing the price.
- Favour "small" or "skip" when volatility is extreme (typical daily move above ~10%) or signals conflict sharply.
- Use "skip" sparingly, only when buying now is clearly unwise.

Reply with a size and a short reason (1-2 plain-English sentences) that cites the numbers you used.`;

const RESPONSE_SCHEMA = {
  type: "object",
  properties: {
    size: { type: "string", enum: BUY_SIZES },
    reason: { type: "string" },
  },
  required: ["size", "reason"],
  additionalProperties: false,
};

function describeMarket(m: MarketSnapshot): string {
  return [
    `HBAR price: $${m.priceUsd.toFixed(5)}`,
    `24h change: ${m.change24hPct.toFixed(2)}%`,
    `7d change: ${m.change7dPct.toFixed(2)}%`,
    `Typical daily move (volatility): ±${m.dailyVolatilityPct.toFixed(1)}% (${m.volatilityLevel})`,
  ].join("\n");
}

function fallback(reason: string): Decision {
  return { size: "skip", reason, source: "fallback", model: GROQ_MODEL };
}

export async function decideBuySize(market: MarketSnapshot): Promise<Decision> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return fallback("Skipped: GROQ_API_KEY is not set in packages/nextjs/.env.");

  let content: unknown;
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: GROQ_MODEL,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: describeMarket(market) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { name: "buy_decision", strict: true, schema: RESPONSE_SCHEMA },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) {
      console.error("[decide] Groq error", res.status, await res.text());
      return fallback(`Skipped: the AI service returned an error (${res.status}).`);
    }
    const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    content = JSON.parse(data.choices?.[0]?.message?.content ?? "");
  } catch (e) {
    console.error("[decide] Groq request failed", e);
    return fallback("Skipped: could not get an answer from the AI.");
  }

  // Never trust the AI's output blindly: check it has exactly the shape we expect.
  const { size, reason } = (content ?? {}) as { size?: unknown; reason?: unknown };
  if (!BUY_SIZES.includes(size as BuySize) || typeof reason !== "string" || !reason.trim()) {
    console.error("[decide] Unexpected AI answer", content);
    return fallback("Skipped: the AI gave an answer in an unexpected format.");
  }

  return { size: size as BuySize, reason: reason.trim().slice(0, MAX_REASON_LENGTH), source: "ai", model: GROQ_MODEL };
}
