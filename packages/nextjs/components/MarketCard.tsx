"use client";

import { useEffect, useState } from "react";
import type { MarketSnapshot, VolatilityLevel } from "~~/utils/agent/market";

type MarketResponse = MarketSnapshot | { error: string };

const REFRESH_MS = 60_000;

const VOLATILITY_BADGE: Record<VolatilityLevel, string> = {
  low: "badge-success",
  medium: "badge-warning",
  high: "badge-error",
};

const Change = ({ label, pct }: { label: string; pct: number }) => (
  <div className="flex flex-col items-center">
    <span className="text-xs text-base-content/60 uppercase tracking-wider">{label}</span>
    <span className={`font-semibold ${pct >= 0 ? "text-success" : "text-error"}`}>
      {pct >= 0 ? "+" : ""}
      {pct.toFixed(2)}%
    </span>
  </div>
);

export const MarketCard = () => {
  const [data, setData] = useState<MarketResponse | null>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/market")
        .then(res => res.json())
        .then(setData)
        .catch(() => setData({ error: "Could not reach /api/market" }));
    load();
    const interval = setInterval(load, REFRESH_MS);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col items-center gap-3">
      <p className="font-semibold text-sm text-base-content/60 uppercase tracking-wider m-0">HBAR price (mainnet)</p>
      {data === null ? (
        <div className="h-8 w-48 rounded bg-base-200 animate-pulse" aria-hidden />
      ) : "error" in data ? (
        <p className="text-error text-sm m-0">{data.error}</p>
      ) : (
        <>
          <p className="text-3xl font-bold m-0">${data.priceUsd.toFixed(5)}</p>
          <div className="flex gap-8">
            <Change label="24h" pct={data.change24hPct} />
            <Change label="7d" pct={data.change7dPct} />
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span>Volatility: typically ±{data.dailyVolatilityPct.toFixed(1)}% / day</span>
            <span className={`badge badge-sm ${VOLATILITY_BADGE[data.volatilityLevel]}`}>{data.volatilityLevel}</span>
          </div>
          <p className="text-xs text-base-content/50 m-0">
            {data.source} · updated {new Date(data.updatedAt).toLocaleTimeString()}
          </p>
        </>
      )}
    </div>
  );
};
