"use client";

import { useEffect, useState } from "react";
import { AGENT_RUN_EVENT } from "~~/components/DecisionCard";
import type { AgentBalances } from "~~/utils/agent/wallet";

type BalanceResponse = AgentBalances | { error: string };

export const HbarBalance = () => {
  const [data, setData] = useState<BalanceResponse | null>(null);

  useEffect(() => {
    const load = () =>
      fetch("/api/balance")
        .then(res => res.json())
        .then(setData)
        .catch(() => setData({ error: "Could not reach /api/balance" }));
    load();
    // Refresh after a real agent run, so the new HBAR/USDC balances show up.
    window.addEventListener(AGENT_RUN_EVENT, load);
    return () => window.removeEventListener(AGENT_RUN_EVENT, load);
  }, []);

  return (
    <div className="flex flex-col items-center gap-2">
      <p className="font-semibold text-sm text-base-content/60 uppercase tracking-wider m-0">Agent wallet (testnet)</p>
      {data === null ? (
        <div className="h-8 w-48 rounded bg-base-200 animate-pulse" aria-hidden />
      ) : "error" in data ? (
        <p className="text-error text-sm m-0">{data.error}</p>
      ) : (
        <>
          <p className="text-3xl font-bold m-0">
            {data.hbar.toLocaleString(undefined, { maximumFractionDigits: 4 })} ℏ
          </p>
          <p className="text-lg font-semibold m-0">
            {data.usdc.toLocaleString(undefined, { maximumFractionDigits: 2 })} USDC
            {data.usdcAssociated ? null : (
              <span className="block text-xs font-normal text-base-content/60">
                USDC not enabled on this account yet (token association needed)
              </span>
            )}
          </p>
          <a
            href={`https://hashscan.io/testnet/account/${data.accountId}`}
            target="_blank"
            rel="noopener noreferrer"
            className="link text-sm"
          >
            {data.accountId}
          </a>
        </>
      )}
    </div>
  );
};
