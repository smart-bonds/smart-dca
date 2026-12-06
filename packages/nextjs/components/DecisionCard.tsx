"use client";

import { useState } from "react";
import type { BuySize, Decision } from "~~/utils/agent/decide";
import type { BuyPlan, CheckStatus } from "~~/utils/agent/limits";
import type { MarketSnapshot } from "~~/utils/agent/market";

type DecideResponse = { market: MarketSnapshot; decision: Decision; plan: BuyPlan } | { error: string };

const SIZE_BADGE: Record<BuySize, string> = {
  skip: "badge-neutral",
  small: "badge-info",
  normal: "badge-primary",
  large: "badge-success",
};

const STATUS_STYLE: Record<CheckStatus, { icon: string; color: string }> = {
  pass: { icon: "✓", color: "text-success" },
  adjusted: { icon: "~", color: "text-warning" },
  fail: { icon: "✗", color: "text-error" },
  not_checked: { icon: "–", color: "text-base-content/50" },
};

export const DecisionCard = () => {
  const [result, setResult] = useState<DecideResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const askAi = async () => {
    setIsLoading(true);
    try {
      const res = await fetch("/api/decide", { method: "POST" });
      setResult(await res.json());
    } catch {
      setResult({ error: "Could not reach /api/decide" });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="font-semibold text-sm text-base-content/60 uppercase tracking-wider m-0">
        AI decision + safety limits (dry run, no buying yet)
      </p>
      <button className="btn btn-primary" onClick={askAi} disabled={isLoading}>
        {isLoading ? <span className="loading loading-spinner loading-sm" /> : null}
        {isLoading ? "Thinking…" : "Ask the AI"}
      </button>
      {result === null ? null : "error" in result ? (
        <p className="text-error text-sm m-0">{result.error}</p>
      ) : (
        <div className="flex flex-col items-center gap-3 max-w-xl text-center">
          <div className="flex items-center gap-2">
            <span className="text-sm text-base-content/60">AI says</span>
            <span className={`badge badge-lg uppercase ${SIZE_BADGE[result.decision.size]}`}>
              {result.decision.size}
            </span>
            <span className="text-sm text-base-content/60">({result.plan.requestedUsdc} USDC)</span>
          </div>
          <p className="m-0">{result.decision.reason}</p>

          <div className="divider my-0" />

          <p className="text-sm text-base-content/60 uppercase tracking-wider m-0">After safety limits</p>
          <p className={`text-2xl font-bold m-0 ${result.plan.amountUsdc > 0 ? "text-success" : ""}`}>
            {result.plan.amountUsdc > 0 ? `Would buy with ${result.plan.amountUsdc} USDC` : "No buy"}
          </p>
          <ul className="text-sm m-0 p-0 list-none text-left w-full max-w-md flex flex-col gap-1">
            {result.plan.checks.map(check => (
              <li key={check.id} className={`flex gap-2 ${check.status === "not_checked" ? "opacity-50" : ""}`}>
                <span className={`font-bold w-4 shrink-0 text-center ${STATUS_STYLE[check.status].color}`}>
                  {STATUS_STYLE[check.status].icon}
                </span>
                <span>
                  <span className="font-semibold">{check.name}:</span> {check.detail}
                </span>
              </li>
            ))}
          </ul>

          <p className="text-xs text-base-content/50 m-0">
            {result.decision.source === "ai" ? `Decided by ${result.decision.model}` : "Fallback: AI unavailable"} · at
            price ${result.market.priceUsd.toFixed(5)}
          </p>
        </div>
      )}
    </div>
  );
};
