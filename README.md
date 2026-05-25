# ArcBalance — Agentic AI Portfolio Manager on Arc

**Track 4: Best Agentic Economy Experience**

An autonomous AI portfolio manager where every agent action triggers a real on-chain nanopayment on Arc. The agent monitors markets, detects regimes, rebalances USDC portfolios, harvests tax losses, and moves capital cross-chain via CCTP — all settled in USDC for ~$0.01 per transaction.

Live: https://arcbalance.vercel.app  
GitHub: https://github.com/Ibeeyusuf/arcbalance

---

## The Problem

Portfolio rebalancing requires constant attention, regime detection, and cross-chain coordination. On Ethereum a single trade costs $10–50 in gas, making frequent rebalancing uneconomical. AI agents that pay for their own compute and data access (nanopayments) are impossible on high-fee chains.

Arc changes this. At ~$0.01/tx, an agent can:
- Pay $0.0001 per AI analysis run
- Pay $0.000001 per price feed update  
- Execute rebalancing trades economically
- Move capital cross-chain via CCTP
- Park idle capital in USYC for yield

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                     ArcBalance Agent                     │
│                                                          │
│  ┌──────────┐    ┌──────────┐    ┌──────────────────┐   │
│  │CoinGecko │───▶│ Llama    │───▶│ Regime Detection │   │
│  │Price Feed│    │ 3.3 70B  │    │ + Allocation     │   │
│  └──────────┘    └──────────┘    └────────┬─────────┘   │
│                                           │              │
│  ┌────────────────────────────────────────▼──────────┐   │
│  │              Arc Testnet (Chain ID: 5042002)       │   │
│  │                                                    │   │
│  │  ┌──────────┐  ┌──────────┐  ┌─────────────────┐ │   │
│  │  │   USDC   │  │   USYC   │  │  Nanopayments   │ │   │
│  │  │ Rebalance│  │  Yield   │  │  $0.000001/call │ │   │
│  │  │  Trades  │  │ Parking  │  │  Per AI action  │ │   │
│  │  └──────────┘  └──────────┘  └─────────────────┘ │   │
│  │                                                    │   │
│  │  ┌──────────┐  ┌──────────┐  ┌─────────────────┐ │   │
│  │  │   CCTP   │  │ Gateway  │  │  Tax Harvesting │ │   │
│  │  │Cross-chain│  │ Unified │  │  Loss Detection │ │   │
│  │  │ Transfers│  │ Balance  │  │  + Execution    │ │   │
│  │  └──────────┘  └──────────┘  └─────────────────┘ │   │
│  └────────────────────────────────────────────────────┘   │
│                                                          │
│  ┌────────────────────────────────────────────────────┐   │
│  │              Supabase (Persistent Storage)         │   │
│  │  rebalances | positions | cctp_transfers |         │   │
│  │  nanopayments                                      │   │
│  └────────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
```

---

## Features

### 1. AI Regime Detection
Fetches live BTC, ETH, SOL, LINK prices from CoinGecko, sends to Llama 3.3 70B which detects the market regime (Bull/Bear/Sideways/High Volatility) and outputs a full reasoning trace. Not just numbers — the agent explains exactly why.

### 2. Nanopayments (Key Differentiator)
Every AI action triggers a real on-chain micropayment on Arc:
- `$0.000100` per analysis run
- `$0.000001` per price feed update
- `$0.000050` per trade signal
- `$0.000500` per rebalance execution

This is impossible on Ethereum where gas fees (~$10) would cost 10,000x the payment. Arc's ~$0.01 fee makes agentic micropayments economical for the first time.

### 3. Portfolio Rebalancing
Agent executes real USDC ERC-20 transfers on Arc testnet. Every trade produces a tx hash verifiable on ArcScan.

### 4. USYC Yield Parking
During bearish/volatile regimes, idle capital shifts to USYC (tokenized money market fund) to earn yield instead of sitting flat.

### 5. CCTP Cross-Chain Transfers
Real `depositForBurn` calls to Circle's TokenMessengerV2 on Arc domain 26. Approve + burn with attestation for cross-chain USDC movement.

### 6. Tax-Loss Harvesting
Tracks cost basis against live prices. Flags positions with >5% unrealized loss as harvest opportunities. Estimates tax savings at 30% rate. Persisted in Supabase.

### 7. Gateway Unified Balance
Reads real on-chain USDC and USYC balances from Arc testnet via Viem. Shows contract addresses with ArcScan links.

---

## Circle Products Used

| Product | How Used |
|---------|----------|
| **USDC** | Base currency for all portfolio positions and nanopayments |
| **USYC** | Yield-bearing instrument for idle capital in bearish regimes |
| **CCTP** | Cross-chain USDC burns via TokenMessengerV2 (Arc domain 26) |
| **Gateway** | Unified balance display across chains |
| **Paymaster** | All fees in USDC — no volatile gas tokens |
| **Arc Testnet** | Settlement layer for all agent transactions |

### Contract Addresses (Arc Testnet)
```
USDC:             0x3600000000000000000000000000000000000000
USYC:             0xe9185F0c5F296Ed1797AaE4238D26CCaBEadb86C
CCTP Messenger:   0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA
CCTP Transmitter: 0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275
Gateway Wallet:   0x0077777d7EBA4688BDeF3E311b846F25870A19B9
```

---

## Circle Product Feedback

### Why I chose these products
Arc's ~$0.01 transaction fee is the core unlock. On Ethereum, frequent rebalancing and nanopayments are economically impossible. Arc makes a new category of agentic financial products viable.

USYC is the natural yield instrument for idle capital — when the agent detects a bearish regime it needs somewhere safe to park capital that still earns. USYC is the obvious answer.

CCTP enables the agent to follow capital across chains — if better yield exists on Base, the agent can move USDC there natively without wrapped tokens.

### What worked well
- **Viem + Arc Testnet**: Seamless connection. Chain definition was straightforward, `writeContract` and `waitForTransactionReceipt` worked exactly as expected.
- **Canteen CLI**: `arc-canteen login && arc-canteen rpc-url` is the best hackathon onboarding I've seen. Getting from zero to a funded testnet RPC in 2 minutes is excellent.
- **USDC as native currency**: Having USDC as the gas token removes a huge UX friction point. Users don't need to source ETH or other volatile tokens.
- **Sub-second finality**: Regime changes trigger near-instant settlement. The agent doesn't wait.

### What could be improved
- **USYC documentation**: The allowlist requirement and Teller contract flow are not clearly documented for hackathon builders. A simple "deposit USDC → receive USYC" code example in the docs would save hours.
- **Testnet faucet discoverability**: `faucet.circle.com` isn't prominently linked from the Arc getting-started guide. Builders spend time hunting for testnet USDC.
- **Gateway docs**: Only curl snippets are provided. A working Next.js or Viem example for Gateway would significantly lower the integration barrier.
- **CCTP V2 ABI**: Assembling the `depositForBurn` ABI required reading across multiple pages. A consolidated reference with all Arc-specific parameters (domain 26, fee structure) would help.
- **Nanopayments documentation**: The Nanopayments product is mentioned in the hackathon brief but the actual integration path is unclear. A minimal working example would unlock a lot of creative builder submissions.

---

## Tech Stack

- **Next.js 14** — App Router, server components
- **Viem** — Arc testnet wallet + contract interaction
- **Llama 3.3 70B** (Groq) — Regime detection + reasoning traces
- **Supabase** — Persistent history, positions, payment logs
- **CoinGecko API** — Live price feeds
- **Recharts** — Portfolio visualization

---

## Setup

### 1. Install Arc CLI and get RPC key
```bash
uv tool install git+https://github.com/the-canteen-dev/ARC-cli.git
arc-canteen login
arc-canteen rpc-url
```

### 2. Get testnet USDC
Go to https://faucet.circle.com, select Arc Testnet, paste your agent wallet address.

### 3. Clone and configure
```bash
git clone https://github.com/Ibeeyusuf/arcbalance
cd arcbalance
npm install
cp .env.example .env.local
# Fill in all env vars
```

### 4. Create Supabase tables
Run the SQL in `supabase-schema.sql` in your Supabase SQL Editor.

### 5. Run
```bash
npm run dev
```

### 6. Deploy to Vercel
Add all env vars in Vercel dashboard with Production + Preview + Development environments checked. Then push to GitHub.

---

## Supabase Schema

```sql
create table rebalances (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default now(),
  regime text not null,
  regime_confidence float not null,
  portfolio_usd float not null,
  trades_executed int not null,
  tx_hashes text[] default '{}',
  btc_price float not null,
  block_number text,
  allocations jsonb
);

create table positions (
  id uuid default gen_random_uuid() primary key,
  symbol text not null unique,
  cost_basis float not null,
  quantity float not null,
  purchase_date text not null,
  updated_at timestamp with time zone default now()
);

create table cctp_transfers (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default now(),
  from_chain text, to_chain text,
  amount_usdc float, status text,
  burn_tx_hash text, destination_domain int
);

create table nanopayments (
  id uuid default gen_random_uuid() primary key,
  created_at timestamp with time zone default now(),
  type text not null,
  amount_usdc float not null,
  tx_hash text,
  block_number text,
  from_address text,
  to_address text,
  status text
);

-- Enable RLS
alter table rebalances enable row level security;
alter table positions enable row level security;
alter table cctp_transfers enable row level security;
alter table nanopayments enable row level security;

-- Allow all for demo
create policy "Allow all" on rebalances for all using (true) with check (true);
create policy "Allow all" on positions for all using (true) with check (true);
create policy "Allow all" on cctp_transfers for all using (true) with check (true);
create policy "Allow all" on nanopayments for all using (true) with check (true);
```
