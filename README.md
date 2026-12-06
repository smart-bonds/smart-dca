# Smart DCA Agent

**AI-guided dollar-cost averaging into HBAR on SaucerSwap, Hedera testnet.**

Each run, the agent reads the real HBAR market, asks an AI how much to buy (`skip`, `small`, `normal` or `large`), checks that choice against hard safety rules written in code, and then swaps USDC for HBAR on SaucerSwap V2. Every check and every trade is shown on the page, with a HashScan link to the on-chain transaction.

Built for the ETHGlobal Agentic Markets hackathon (Hedera "Smartest DeFi Agent" track).

**Example swap on testnet:** [1 USDC → 0.7188 HBAR](https://hashscan.io/testnet/transaction/1796540435.383013104)

---

## How one run works

```text
 CoinGecko ──► market snapshot ──► Groq AI ──► size: skip / small / normal / large
 (real HBAR      price, 24h/7d        + reason      │
  price)         change, volatility                 ▼
                                         Safety rules (plain code, not AI)
 Hedera mirror node ──► balances, ──────►  7 checks, each shown as ✓ / ~ / ✗
                        USDC spent           │
                        in last 24h          ▼ amount in USDC (or no buy)
                                         SaucerSwap V2 (testnet)
                                           quote → approve exact amount →
                                           free simulation → swap + unwrap
                                             │
                                             ▼
                                   HBAR in the agent wallet + HashScan link
```

The page has two buttons:

- **Preview (no buy):** runs everything except the swap. Nothing changes on-chain.
- **Run now:** the real thing, after a confirmation prompt.

## What makes it smart, and safe

**The AI suggests; code decides.** The AI ([Groq](https://groq.com), `openai/gpt-oss-120b`) only picks one of four words, with a short reason that cites the numbers it used. It has to answer in a fixed JSON format, and the code checks that answer. If anything goes wrong (no key, error, timeout, odd answer), the agent skips.

**Safety rules, enforced in code and shown on the page:**

| # | Rule | Setting |
| --- | --- | --- |
| 1 | AI size → amount | skip = 0, small = 1, normal = 2, large = 4 USDC |
| 2 | Valid data | wallet and history numbers must make sense, or no buy |
| 3 | HBAR for fees | keep at least 5 HBAR |
| 4 | Per-buy maximum | 4 USDC |
| 5 | 24-hour limit | 10 USDC in any rolling 24 hours |
| 6 | USDC in wallet | can't spend more than the wallet holds |
| 7 | Minimum buy | 0.5 USDC |

Every run shows all 7 checks: passed (✓), amount cut to fit (~), blocked (✗), or not checked because an earlier rule already blocked the buy (–). The "Safety rules" panel reads these numbers straight from the code that enforces them, so the page and the code can't disagree.

**Trade protections:**

- **24-hour limit read from the ledger:** the agent sums every USDC outflow from its account in the last 24 hours using the Hedera mirror node. Restarting the app doesn't reset it.
- **Key check:** before any swap, the agent compares its private key's public key with the account's key on the ledger. This is free.
- **Exact approval:** the SaucerSwap router may spend exactly the buy amount, no more.
- **Free simulation:** every swap is dry-run on the mirror node before it's sent. If it would fail, it's cancelled before any gas is spent, and the reason is shown.
- **Slippage guard:** the swap reverts if it would return more than 1% less HBAR than quoted.
- **One run at a time:** an in-process lock blocks double clicks and overlapping runs.

## Hedera features used

- **Hiero/Hedera JavaScript SDK** (`@hiero-ledger/sdk`): `AccountAllowanceApproveTransaction` (token allowance), `ContractExecuteTransaction` (SaucerSwap router), `MirrorNodeAccountBalanceQuery`.
- **Hedera Token Service:** USDC is an HTS token. It needs token association and an allowance to the router.
- **Hedera mirror node REST API:** balances, 24-hour spending history, contract results and fees, plus `contracts/call` for the free quote and swap simulation.
- **SaucerSwap V2** (Hedera's main DEX): QuoterV2 and SwapRouter (`exactInput` + `unwrapWHBAR` in one `multicall`).
- **HashScan:** a link for every trade.

## Run it locally

**You need:**

- Node.js 22 (see `.nvmrc`) and npm.
- A Hedera **testnet** account with an **ECDSA** key, from [portal.hedera.com](https://portal.hedera.com). The faucet gives you testnet HBAR.
- A free [Groq API key](https://console.groq.com).
- Some testnet **USDC (`0.0.5449`)** on that account (see below).

**Steps:**

```bash
npm install
cp packages/nextjs/.env.example packages/nextjs/.env   # then fill in the three agent values
npm run next:dev                                       # http://localhost:3000
```

**Getting testnet USDC:** import the account into a wallet such as [HashPack](https://www.hashpack.app) (switch it to testnet). Then, on [testnet.saucerswap.finance](https://testnet.saucerswap.finance/swap), swap some HBAR for the token with ID **`0.0.5449`**. Pick it by ID: anyone can create a testnet token named "USDC". Approve the token association if asked.

Then open the page and click **Preview** first. It shows the AI's choice and all safety checks without trading.

## Configuration

| What | Where | Value |
| --- | --- | --- |
| Safety rules | `packages/nextjs/utils/agent/limits.ts` | see table above |
| Pay token (USDC) | `utils/agent/config.ts` | `0.0.5449` (6 decimals) |
| SaucerSwap V2 SwapRouter / QuoterV2 | `utils/agent/config.ts` | `0.0.1414040` / `0.0.1390002` |
| WHBAR / USDC–HBAR pool | `utils/agent/config.ts` | `0.0.15058` / `0.0.9283328` (0.30% fee) |
| Slippage, deadline, gas | `utils/agent/config.ts` | 1%, 120 s, 1.2M gas |
| AI model and prompt | `utils/agent/decide.ts` | `openai/gpt-oss-120b` |

## Code map

All agent logic is server-side, in `packages/nextjs/utils/agent/`:

| File | Job |
| --- | --- |
| `market.ts` | HBAR price history from CoinGecko → price, 24h/7d change, daily volatility (low/medium/high) |
| `decide.ts` | Groq call with strict JSON output; validates the answer, falls back to `skip` |
| `limits.ts` | The safety rules: a pure function that returns the amount plus a 7-item checklist |
| `wallet.ts` | Balances, the account's EVM address, USDC spent in the last 24h (mirror node) |
| `swap.ts` | Key check, quote, approval, simulation, swap, and reading the result |
| `run.ts` | One full run: market → AI → rules → swap, with a lock |

The API routes (`app/api/…`) are thin wrappers: `balance`, `market`, `decide` (Preview), `run` (real run).

## Testnet notes

- **Testnet prices are made up.** The AI decides from the real HBAR price (CoinGecko), but the swap happens at the testnet pool's price, which is set by whoever added liquidity. On testnet, 1 USDC buys about 0.7 HBAR, compared with about 20 at real prices.
- **Fees are large next to small test buys.** One run costs about 2.6 HBAR in Hedera fees: about 1 HBAR for the approval and about 1.6 for the swap, which uses about 0.9M gas.

## Not built yet (honest list)

- **A schedule.** Runs are triggered with "Run now". A timer or cron job calling the same `runAgent()` is the next step.
- **Run history on the page.** Past trades are on HashScan and are counted by the 24-hour limit, but the page shows only the latest run.
- **Fee-aware sizing.** Let the agent account for fees, for example by preferring fewer, larger buys.
- **Public audit log.** Post each decision (market data, AI reason, rule checks, transaction) to the Hedera Consensus Service.

## Deploying publicly: read first

This app is meant to run on your own machine. Before putting it on a public URL:

- **Protect `/api/run`.** Today, anyone who can open the page can trigger a real run. The 24-hour limit caps the damage, but add a secret check before deploying.
- Store `HEDERA_PRIVATE_KEY` and `GROQ_API_KEY` in the host's secret settings, never in the repository.
- Use a dedicated testnet account holding only what the agent may spend.

## Credits

Built on [Scaffold-HBAR](https://github.com/hedera-dev/scaffold-hbar) (MIT, see `LICENCE`). Market data from [CoinGecko](https://www.coingecko.com), AI by [Groq](https://groq.com), swaps on [SaucerSwap](https://www.saucerswap.finance) testnet.
