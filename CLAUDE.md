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
- `app/api/decide/route.ts` (POST) + `components/DecisionCard.tsx`: "Ask the AI" button showing size + reason.
- `utils/agent/config.ts`: on-chain IDs. Pay token = SaucerSwap testnet USDC `0.0.5449` (6 dec). Identify tokens by ID only: testnet token names are free text and some are spam/misleading.
- `utils/agent/limits.ts`: `applyLimits(aiSize, { usdcBalance, hbarBalance, spentLast24hUsdc })`, a pure function. User-chosen: small/normal/large = 1/2/4 USDC, 10 USDC per rolling 24h, no cooldown. Also: max 4 USDC per buy, min buy 0.5 USDC, keep ≥5 HBAR for fees. Amounts floor to cents. Returns `checks`: one entry per rule in `RULES` order (pass / adjusted / fail / not_checked) so every run shows the full checklist. `RULES` + `LIMITS` are browser-safe; `components/RulesPanel.tsx` renders them straight from this file (transparency: page and code can't disagree).
- `utils/agent/wallet.ts`: agent HBAR (SDK mirror query) + USDC (mirror REST) balances; `/api/balance` uses it.
- `/api/decide` = dry run: market → AI → limits. `spentLast24hUsdc` is hard-coded 0 until history exists (step 6 TODO).
- SaucerSwap testnet: public API `https://test-api.saucerswap.finance` (no key). V2 SwapRouter `0.0.1414040`, WHBAR `0.0.15058`, HBAR/USDC pool `0.0.9283328` (fee 3000). Testnet pool price is fake (~2.38 USDC per HBAR vs ~$0.05 real); AI uses real CoinGecko price.
- Agent logic goes in `utils/agent/` (server-only); API routes stay thin.
- `packages/hardhat` is the starter's Solidity package; we're not using it yet.

## Dev server

The user runs their own `npm run next:dev` (often on port 3001). Don't start a second one: two servers share `.next` and corrupt it (MODULE_NOT_FOUND errors). Test against the user's server; find its port with `Get-NetTCPConnection -State Listen`.

## Progress

- [x] Step 1: project setup, .env placeholders, testnet balance on the home page.
- [x] Step 2: HBAR price, 24h/7d change, volatility on the home page.
- [x] Step 3: AI decision via Groq (no buying).
- [x] Step 4: hard limits (dry run shows AI size → capped USDC amount).
- [ ] Step 5: SaucerSwap swap (USDC → HBAR). Needs: USDC association + some USDC on the agent account. Then 6 history, 7 schedule, 8 polish/demo.

Git: Claude commits after each step the user has checked; the user pushes via VS Code Source Control.

## Polish backlog (step 8)

- **AI ignores our volatility label.** On 2026-12-06 the AI called ±7.3% daily volatility "moderate" while `market.ts` labels anything ≥6% "high"; the decision was still sensible. Fix in `decide.ts`: spell out the low/medium/high thresholds in the system prompt and tell the AI to use our label as given.

---

@AGENTS.md

The general Scaffold-HBAR briefing lives in `AGENTS.md` so Cursor, Codex, and Claude Code share one source of truth.
