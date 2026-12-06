// Market data for the agent: real (mainnet) HBAR price from CoinGecko, plus simple stats.
// Server-side only: called from API routes, and later by the agent before each buy.

const COINGECKO_URL = "https://api.coingecko.com/api/v3/coins/hedera-hashgraph/market_chart?vs_currency=usd&days=7";

const HOUR_MS = 60 * 60 * 1000;

// "Typical daily move" thresholds for the volatility label. HBAR usually sits around 3–6%.
const LOW_VOLATILITY_MAX_PCT = 3;
const HIGH_VOLATILITY_MIN_PCT = 6;

export type VolatilityLevel = "low" | "medium" | "high";

export type MarketSnapshot = {
  priceUsd: number;
  change24hPct: number;
  change7dPct: number;
  // Typical size of one day's price move, in percent (standard deviation of daily returns).
  dailyVolatilityPct: number;
  volatilityLevel: VolatilityLevel;
  updatedAt: string;
  source: "CoinGecko";
};

type PricePoint = [timestampMs: number, priceUsd: number];

// Price at the last point at or before `timestampMs` (CoinGecko points are roughly hourly).
function priceAt(points: PricePoint[], timestampMs: number): number {
  let result = points[0][1];
  for (const [t, p] of points) {
    if (t > timestampMs) break;
    result = p;
  }
  return result;
}

function percentChange(from: number, to: number): number {
  return ((to - from) / from) * 100;
}

export function computeSnapshot(points: PricePoint[]): MarketSnapshot {
  if (points.length < 25) throw new Error("Not enough price history to compute stats");

  const [lastTime, lastPrice] = points[points.length - 1];

  // Volatility: how much the price moves hour to hour, scaled up to a typical daily move.
  const hourlyReturns = points.slice(1).map(([, p], i) => Math.log(p / points[i][1]));
  const mean = hourlyReturns.reduce((sum, r) => sum + r, 0) / hourlyReturns.length;
  const variance = hourlyReturns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / (hourlyReturns.length - 1);
  const dailyVolatilityPct = Math.sqrt(variance) * Math.sqrt(24) * 100;

  const volatilityLevel: VolatilityLevel =
    dailyVolatilityPct < LOW_VOLATILITY_MAX_PCT
      ? "low"
      : dailyVolatilityPct >= HIGH_VOLATILITY_MIN_PCT
        ? "high"
        : "medium";

  return {
    priceUsd: lastPrice,
    change24hPct: percentChange(priceAt(points, lastTime - 24 * HOUR_MS), lastPrice),
    change7dPct: percentChange(points[0][1], lastPrice),
    dailyVolatilityPct,
    volatilityLevel,
    updatedAt: new Date(lastTime).toISOString(),
    source: "CoinGecko",
  };
}

export async function getMarketSnapshot(): Promise<MarketSnapshot> {
  // Cache for 60s: CoinGecko's free API allows only a few requests per minute.
  const res = await fetch(COINGECKO_URL, { next: { revalidate: 60 } });
  if (!res.ok) {
    throw new Error(
      res.status === 429 ? "CoinGecko rate limit hit, try again in a minute" : `CoinGecko error ${res.status}`,
    );
  }
  const data = (await res.json()) as { prices?: PricePoint[] };
  if (!Array.isArray(data.prices)) throw new Error("Unexpected response from CoinGecko");
  return computeSnapshot(data.prices);
}
