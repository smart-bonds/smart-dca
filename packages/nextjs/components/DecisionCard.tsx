"use client";

import { useState } from "react";
import type { BuySize } from "~~/utils/agent/decide";
import type { CheckStatus } from "~~/utils/agent/limits";
import type { RunResult } from "~~/utils/agent/run";

type RunResponse = RunResult | { error: string };

// Other cards (e.g. the wallet balance) listen for this to refresh after a real swap.
export const AGENT_RUN_EVENT = "agent-run-finished";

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
  const [result, setResult] = useState<RunResponse | null>(null);
  const [busy, setBusy] = useState<"preview" | "run" | null>(null);

  const call = async (mode: "preview" | "run") => {
    if (
      mode === "run" &&
      !window.confirm(
        "Run the agent for real?\n\nIf the AI and the safety rules allow a buy, it will swap up to 4 USDC for HBAR on SaucerSwap (testnet).",
      )
    ) {
      return;
    }
    setBusy(mode);
    try {
      const res = await fetch(mode === "run" ? "/api/run" : "/api/decide", { method: "POST" });
      setResult(await res.json());
    } catch {
      setResult({ error: "Could not reach the server" });
    } finally {
      setBusy(null);
      if (mode === "run") window.dispatchEvent(new Event(AGENT_RUN_EVENT));
    }
  };

  return (
    <div className="flex flex-col items-center gap-4">
      <p className="font-semibold text-sm text-base-content/60 uppercase tracking-wider m-0">Agent</p>
      <div className="flex gap-3">
        <button className="btn btn-outline" onClick={() => call("preview")} disabled={busy !== null}>
          {busy === "preview" ? <span className="loading loading-spinner loading-sm" /> : null}
          Preview (no buy)
        </button>
        <button className="btn btn-primary" onClick={() => call("run")} disabled={busy !== null}>
          {busy === "run" ? <span className="loading loading-spinner loading-sm" /> : null}
          {busy === "run" ? "Running…" : "Run now"}
        </button>
      </div>
      {result === null ? null : "error" in result ? (
        <p className="text-error text-sm m-0">{result.error}</p>
      ) : (
        <div className="flex flex-col items-center gap-3 max-w-xl text-center">
          {result.keyProblem ? (
            <div role="alert" className="alert alert-warning text-sm">
              Swaps disabled: {result.keyProblem}
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <span className="text-sm text-base-content/60">AI says</span>
            <span className={`badge badge-lg uppercase ${SIZE_BADGE[result.decision.size]}`}>
              {result.decision.size}
            </span>
            <span className="text-sm text-base-content/60">({result.plan.requestedUsdc} USDC)</span>
          </div>
          <p className="m-0">{result.decision.reason}</p>

          <div className="divider my-0" />

          <p className="text-sm text-base-content/60 uppercase tracking-wider m-0">Safety checks</p>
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

          <div className="divider my-0" />

          {result.swap ? (
            <div className="flex flex-col items-center gap-1">
              <p className="text-2xl font-bold text-success m-0">
                {result.swap.receivedHbar !== null
                  ? `Bought ${result.swap.receivedHbar.toFixed(4)} HBAR for ${result.swap.amountUsdc} USDC`
                  : `Swapped ${result.swap.amountUsdc} USDC for HBAR (amount on HashScan)`}
              </p>
              <p className="text-xs text-base-content/60 m-0">
                Quoted {result.swap.quotedHbar.toFixed(4)} HBAR · would have cancelled below{" "}
                {result.swap.minHbar.toFixed(4)} HBAR (1% slippage guard)
                {result.swap.feesHbar !== null ? ` · Hedera fees: ${result.swap.feesHbar.toFixed(4)} HBAR` : ""}
              </p>
              <a href={result.swap.hashscanUrl} target="_blank" rel="noopener noreferrer" className="link text-sm">
                View transaction on HashScan ↗
              </a>
            </div>
          ) : (
            <p className="text-2xl font-bold m-0">
              {result.plan.amountUsdc > 0 ? `Preview: would buy with ${result.plan.amountUsdc} USDC` : "No buy"}
            </p>
          )}

          <p className="text-xs text-base-content/50 m-0">
            {result.decision.source === "ai" ? `Decided by ${result.decision.model}` : "Fallback: AI unavailable"} ·
            price ${result.market.priceUsd.toFixed(5)} · spent in last 24h: {result.spentLast24hUsdc} USDC
          </p>
        </div>
      )}
    </div>
  );
};
