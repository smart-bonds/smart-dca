# CLAUDE.md

## Project: Smart DCA agent (ETHGlobal Agentic Markets hackathon)

Solo beginner project targeting Hedera's "Smartest DeFi Agent" prize. Built on Scaffold HBAR (Next.js), Hedera **testnet** only.

**Goal:** an agent that buys HBAR on a schedule (dollar-cost averaging) via SaucerSwap on Hedera testnet.

- Before each buy, an AI (Groq API) looks at HBAR price and volatility and picks a size: `skip`, `small`, `normal` or `large`.
- Hard limits in code (not the AI) keep it safe: max buy size, max spend per period, etc. The AI's choice is always clamped by these.
- Web page shows: current HBAR price, a "Run now" button, and a history of buys with the AI's reasoning and HashScan links (`https://hashscan.io/testnet/...`).

**How we work:** one small step at a time. The user is a beginner, so explain changes simply.

## Secrets

- Secrets live in `packages/nextjs/.env` (git-ignored): `HEDERA_ACCOUNT_ID`, `HEDERA_PRIVATE_KEY` (ECDSA), `GROQ_API_KEY`.
- **Never open, print, or log `.env` or its values.** Only read them via `process.env` in server code (API routes), never in `"use client"` files and never with a `NEXT_PUBLIC_` prefix.

## Where our code lives

- Hedera SDK package: `@hiero-ledger/sdk` (the new name of `@hashgraph/sdk`).
- Server logic (Hedera, Groq, SaucerSwap): `packages/nextjs/app/api/` routes.
- `app/api/balance/route.ts`: returns the agent account's testnet HBAR balance.
- `components/HbarBalance.tsx`: shows that balance on the home page (`app/page.tsx`).
- `utils/agent/market.ts`: real (mainnet) HBAR price from CoinGecko (free, no key, 60s cache) + 24h/7d change and daily volatility (stdev of hourly log returns × √24) with a low/medium/high label. The agent's AI step will reuse `getMarketSnapshot()`.
- `app/api/market/route.ts` + `components/MarketCard.tsx`: show that snapshot on the home page.
- `utils/agent/decide.ts`: sends the snapshot to Groq (`openai/gpt-oss-120b`, OpenAI-compatible chat completions, strict `json_schema` → `{ size, reason }`). Validates the answer; any failure (no key, error, timeout, bad shape) falls back to `skip`. Groq's docs site blocks automated fetches: verify API changes by calling the API itself.
- `components/DecisionCard.tsx`: "Preview (no buy)" and "Run now" (confirm dialog) buttons; shows AI size + reason, the rule checklist, and the swap result with HashScan link.
- `utils/agent/config.ts`: on-chain IDs. Pay token = SaucerSwap testnet USDC `0.0.5449` (6 dec). Identify tokens by ID only: testnet token names are free text and some are spam/misleading.
- `utils/agent/limits.ts`: `applyLimits(aiSize, { usdcBalance, hbarBalance, spentLast24hUsdc })`, a pure function. User-chosen: small/normal/large = 1/2/4 USDC, 10 USDC per rolling 24h, no cooldown. Also: max 4 USDC per buy, min buy 0.5 USDC, keep ≥5 HBAR for fees. Amounts floor to cents. Returns `checks`: one entry per rule in `RULES` order (pass / adjusted / fail / not_checked) so every run shows the full checklist. `RULES` + `LIMITS` are browser-safe; `components/RulesPanel.tsx` renders them straight from this file (transparency: page and code can't disagree).
- `utils/agent/wallet.ts`: agent HBAR (SDK mirror query) + USDC (mirror REST) balances; `/api/balance` uses it.
- `utils/agent/swap.ts`: SaucerSwap V2 USDC→HBAR. Free quote (QuoterV2 `quoteExactInput` via mirror node `/contracts/call`), approve exactly `amountIn` to the router (`AccountAllowanceApproveTransaction`), then one `ContractExecuteTransaction` multicall: `exactInput` (recipient = router) + `unwrapWHBAR(minOut, account EVM address)`. The unwrap recipient MUST be the account's own EVM address from the mirror node (`getAgentEvmAddress()`, e.g. 0xb321…); the long-zero form (0x000…b34b3d) reverts with empty data. `swapUsdcForHbar` simulates every swap free with mirror `POST /api/v1/contracts/call` (`from` = EVM address, `estimate: true`) after approving and before sending; a failed simulation cancels the swap with the reason (e.g. "Too little received"). 1% slippage guard via `amountOutMinimum`, 120s deadline, 1.2M gas (500k ran out: real swaps use ~0.9M; check other callers' successful router calls on the mirror node before changing it). After the receipt, the outcome (HBAR received from multicall `call_result`, fees from `charged_tx_fee`, HashScan timestamp) is read from the mirror node, not the SDK record (its `contractFunctionResult.bytes` came back empty). viem gotcha: `decodeFunctionResult` returns a single output directly, not in an array. Router selectors verified in on-chain bytecode. SDK uses `toEvmAddress()` (no `0x`); `toSolidityAddress` doesn't exist in @hiero-ledger/sdk 2.91. `checkOperatorKey()` compares the key's public key with the ledger for free before any swap.
- `utils/agent/wallet.ts` `getUsdcSpentLast24h()`: 24h limit from the ledger (all USDC outflows from the account in 24h via mirror `/transactions`), fails safe if too many pages.
- `utils/agent/run.ts` `runAgent({ execute })`: market → AI → limits → swap; in-process lock (one run at a time); waits for the swap to appear on the mirror node so the next run's 24h total includes it.
- `/api/decide` = Preview (never swaps). `/api/run` = real run (UI asks for confirmation).
- SaucerSwap testnet: public API `https://test-api.saucerswap.finance` (no key). V2 SwapRouter `0.0.1414040`, WHBAR `0.0.15058`, HBAR/USDC pool `0.0.9283328` (fee 3000). Testnet pool price is fake (~2.38 USDC per HBAR vs ~$0.05 real); AI uses real CoinGecko price.
- Agent logic goes in `utils/agent/` (server-only); API routes stay thin.
- `packages/hardhat` is the starter's Solidity package; we're not using it yet.

## Dev server

The user runs their own `npm run next:dev` (often on port 3001). Don't start a second one: two servers share `.next` and corrupt it (MODULE_NOT_FOUND errors). Test against the user's server; find its port with `Get-NetTCPConnection -State Listen`. If Claude ever does start one in the background, stopping the task only kills the npm wrapper: also stop the child `next ... start-server.js` process, or it keeps holding the port.

## Progress

- [x] Step 1: project setup, .env placeholders, testnet balance on the home page.
- [x] Step 2: HBAR price, 24h/7d change, volatility on the home page.
- [x] Step 3: AI decision via Groq (no buying).
- [x] Step 4: hard limits (dry run shows AI size → capped USDC amount).
- [x] Step 5: real SaucerSwap swap (USDC → HBAR) with key check, slippage guard, free simulation, ledger-based 24h limit.
- [ ] Step 6: history (runs + AI reasoning + HashScan links). Then 7 schedule, 8 polish/demo.

Git: Claude commits after each step the user has checked; the user pushes via VS Code Source Control.

## Polish backlog (step 8)

- **AI ignores our volatility label.** On 2026-12-06 the AI called ±7.3% daily volatility "moderate" while `market.ts` labels anything ≥6% "high"; the decision was still sensible. Fix in `decide.ts`: spell out the low/medium/high thresholds in the system prompt and tell the AI to use our label as given.
- **Protect `/api/run` before deploying publicly.** Today anyone who can open the page can trigger a real run (the daily cap still bounds the damage). Add a secret (e.g. `AGENT_RUN_SECRET`) checked by the route and the scheduler.
- **Gas cost vs buy size.** A USDC→HBAR swap uses ~0.9M gas (≈1.5–2 HBAR in fees on testnet; first failed try at 500k gas still cost 0.85 HBAR). For small DCA buys that's a large % of the trade. Ideas: show the fee per run, count fees in the history, and let the agent prefer fewer, larger buys (a genuinely "smart" DeFi point for judges).
- **Approval costs ~1 HBAR every run.** First real swap (1 USDC → 0.7188 HBAR) paid 2.62 HBAR in fees: approve 1.03 + swap 1.59. Option: approve a bounded allowance once (e.g. the 10 USDC daily cap) and only re-approve when it runs low. Saves ~1 HBAR per run; the trade-off is a standing allowance (explain it on the page if we do this).
- **Approval left over if a swap fails.** If the swap reverts after the approve succeeded, the router keeps a small USDC allowance (≤ 4 USDC). Harmless (the router only pulls from whoever calls it), but could reset it to 0 on failure.

---

@AGENTS.md

The general Scaffold-HBAR briefing lives in `AGENTS.md` so Cursor, Codex, and Claude Code share one source of truth.
