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
- `packages/hardhat` is the starter's Solidity package; we're not using it yet.

## Progress

- [x] Step 1: project setup, .env placeholders, testnet balance on the home page.

---

@AGENTS.md

The general Scaffold-HBAR briefing lives in `AGENTS.md` so Cursor, Codex, and Claude Code share one source of truth.
