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
- Agent logic goes in `utils/agent/` (server-only); API routes stay thin.
- `packages/hardhat` is the starter's Solidity package; we're not using it yet.

## Progress

- [x] Step 1: project setup, .env placeholders, testnet balance on the home page.
- [x] Step 2: HBAR price, 24h/7d change, volatility on the home page.
- [x] Step 3: AI decision via Groq (no buying).
- [ ] Step 4: hard limits. Then 5 SaucerSwap swap, 6 history, 7 schedule, 8 polish/demo.

Git: Claude commits after each step the user has checked; the user pushes via VS Code Source Control.

---

@AGENTS.md

The general Scaffold-HBAR briefing lives in `AGENTS.md` so Cursor, Codex, and Claude Code share one source of truth.
