# Orbit402

**Autonomous AI-Agent HTTP 402 Micropayment Gateway & Spend-Cap Guardrail on Stellar Testnet (Protocol 30 "Bell")**

Built for **DoraHacks — Stellar Hacks: Full Orbit**.

- **Live Judge Sandbox (Cloudflare Workers Edge)**: https://orbit402.usesitemirror.com/
- **85s 1080p Live Demo Video (GitHub Release v1.0.0)**: https://github.com/noy23777/orbit402/releases/download/v1.0.0/orbit402_demo_1080p.mp4
- **Deployed Soroban Budget Policy Smart Contract (`soroban-sdk 30.1.0`)**: [`CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN`](https://lab.stellar.org/r/testnet/contract/CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN)
- **Live Edge Zero-Gas Settlement TX Proof (`10000.00 -> 9999.95 XLM`, `0 stroops` agent gas)**: [`9a17a02e73ea...269b6372`](https://stellar.expert/explorer/testnet/tx/9a17a02e73eae1d866ab8b7fef803d9026c1d411bc5967b7717340d2269b6372)
- **x402 v2 Discovery Manifest**: https://orbit402.usesitemirror.com/.well-known/x402

Orbit402 enables autonomous AI agents and MCP clients to discover, policy-check, and pay for live HTTP APIs per call using the official **x402 v2 protocol** (`@x402/core`, `@x402/hono`, `@x402/stellar`, `@x402/fetch`) and a zero-dependency WebCrypto Cloudflare Edge Worker (`edge-worker/worker.mjs`) on **Stellar Testnet Protocol 30 ("Bell")** — with **Fee-Bump sponsored transactions (0 stroops gas paid by the agent)** and **pre-sign cryptographic + on-chain Soroban spend-cap guardrails**.

---

## Why Orbit402?

Autonomous AI agents calling paid APIs face three unsolved production problems:
1. **Runaway spend risk**: Handing an agent an unrestricted hot wallet risks draining funds on loops or spoofed 402 prices.
2. **Gas friction**: Agents should not manage Stellar sequence numbers or Soroban resource-fee bidding just to pay `0.01 XLM` for a tool call.
3. **Opaque payment flows**: Operators and judges need verifiable, machine-readable discovery (`/.well-known/x402`) and auditable on-chain proofs.

Orbit402 solves all three on **Stellar Protocol 30 ("Bell")** + **Cloudflare Workers**:
- **Zero-Gas Fee-Bump Sponsored Facilitator**: Embedded Channel Account + Fee-Bump Sponsor wraps every Soroban `transfer` auth entry so the agent pays **exact tool price and 0 stroops gas** (mathematically verified on Horizon below).
- **Pre-Sign Autonomous Policy Engine (`src/policy.ts`) + On-Chain Soroban Budget Policy Contract (`contracts/budget-policy/`)**: Evaluates per-request cap, cumulative session budget, endpoint allowlist, asset contract allowlist, expiry, and revocation *before* creating a Soroban auth signature, producing a deterministic SHA-256 audit trace hash.
- **3 Live, Real Paid AI-Agent Tools (`src/tools.ts`)**: Zero mock responses — real web tech/pixel/security auditing, deterministic HTML/CSV → JSON/Markdown/SQL extraction, and live Stellar Protocol 30 telemetry.
- **Native Stdio MCP Server (`packages/mcp-server/index.ts`)**: Drop-in `orbit402-mcp` server so Claude Desktop, Cursor, or any MCP agent can natively discover and pay for x402 tools under strict local spend caps.

---

## Architecture

```mermaid
sequenceDiagram
    participant Agent as "AI Agent / Judge Sandbox / MCP"
    participant Policy as "Spend-Cap Policy Engine (SHA-256 Trace)"
    participant Worker as "Orbit402 Worker (Hono + @x402/hono)"
    participant Fac as "Embedded Fee-Bump Facilitator"
    participant Stellar as "Stellar Testnet Protocol 30 (XLM SAC)"

    Agent->>Worker: "1. Request Paid Tool (e.g. POST /api/tools/tech-audit)"
    Worker-->>Agent: "HTTP 402 + PAYMENT-REQUIRED (0.05 XLM SAC, areFeesSponsored: true)"
    Agent->>Policy: "2. Evaluate per-request cap, session cap & allowlists"
    alt "Exceeds Spend Cap"
        Policy-->>Agent: "DENY (0 signatures created, 0 stroops spent)"
    else "Within Policy"
        Policy-->>Agent: "ALLOW + SHA-256 traceHash"
        Agent->>Stellar: "3. Simulate & Sign SEP-41 transfer() Auth Entry"
        Agent->>Worker: "4. Retry with PAYMENT-SIGNATURE header"
        Worker->>Fac: "Verify simulation, events & auth entries"
        Worker->>Worker: "Execute live tool handler"
        Worker->>Fac: "Settle via Channel Account + Fee-Bump Sponsor (0 Agent Gas)"
        Fac->>Stellar: "Submit Fee-Bump TX & await ledger confirmation"
        Stellar-->>Fac: "Confirmed TX Hash (Protocol 30)"
        Worker-->>Agent: "5. HTTP 200 Tool Output + PAYMENT-RESPONSE Receipt"
    end
```

---

## Verified Live Stellar Testnet Proofs (Zero Mocks)

All proofs below were generated live against **Stellar Testnet Protocol 30 ("Bell")** by `npm run proof:testnet` and recorded verbatim in [TESTNET_PROOF.json](./TESTNET_PROOF.json).

- **Network**: `stellar:testnet` (Protocol `30`, Native XLM SAC `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC`)
- **Live Soroban Budget Policy Smart Contract (`soroban-sdk 30.1.0`, `6,661 bytes` WASM)**:
  - **Contract ID**: [`CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN`](https://lab.stellar.org/r/testnet/contract/CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN) ([Stellar Expert](https://stellar.expert/explorer/testnet/contract/CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN))
  - **WASM Upload TX**: [`a430fc2321e4...c3739b2f3`](https://stellar.expert/explorer/testnet/tx/a430fc2321e4772f7173db725ebdec4e30c336de247958a66b07f72c3739b2f3)
  - **Contract Deploy TX**: [`d3e350c9e86d...2dc7a1a2`](https://stellar.expert/explorer/testnet/tx/d3e350c9e86d1ad9a5abf8cc54674654e94676cd6fa56452278e62aa2dc7a1a2)
  - **On-Chain `init_policy` TX** (`max_per_request: 0.05 XLM`, `total_budget: 0.20 XLM`, emitted `policy_init` event): [`b4457316e58e...96dd4802`](https://stellar.expert/explorer/testnet/tx/b4457316e58e49d240de5464a42bb32427b8fbe95f7cc857afac1f7696dd4802)
  - **On-Chain `authorize_spend` TX** (`0.05 XLM` for `tech_audit`, remaining `0.15 XLM`, emitted `spend_auth` event): [`dfd33bdf8718...9191d1980`](https://stellar.expert/explorer/testnet/tx/dfd33bdf8718b8729048efdf900e304b16fe5334df710066a6d9b069191d1980)
  - Full deployment receipt: [SOROBAN_DEPLOYMENT.json](./SOROBAN_DEPLOYMENT.json)
- **Facilitator Fee-Bump Sponsor**: [`GDYWCSINTFROBRAROQSWEGDYQYS2UD467WMXFL5NBFJ6YJNNWRJDLPZD`](https://stellar.expert/explorer/testnet/account/GDYWCSINTFROBRAROQSWEGDYQYS2UD467WMXFL5NBFJ6YJNNWRJDLPZD)
- **Facilitator Channel Account**: [`GDREZQKB67F3AK6YDTYKHH2YAP66IRSWHN7MYBM6OY7ZFUGJXTDWZZKK`](https://stellar.expert/explorer/testnet/account/GDREZQKB67F3AK6YDTYKHH2YAP66IRSWHN7MYBM6OY7ZFUGJXTDWZZKK)
- **Merchant Receiver**: [`GCXVUKCZFUHK2KEAKL7XPTFR6SMXPFBKUDB2L4F6H3OCOVO2Q32J2WX5`](https://stellar.expert/explorer/testnet/account/GCXVUKCZFUHK2KEAKL7XPTFR6SMXPFBKUDB2L4F6H3OCOVO2Q32J2WX5)
- **Ephemeral Test Agent**: [`GCN3ZJL2WOPN6WM3MDQJASUVTNPU2EH3HPDBHJM2VH6BNXJNM5UOCQMJ`](https://stellar.expert/explorer/testnet/account/GCN3ZJL2WOPN6WM3MDQJASUVTNPU2EH3HPDBHJM2VH6BNXJNM5UOCQMJ)
  - Friendbot Funding TX (`+10000.0000000 XLM`): [`1f428f8edd3f...5baf828`](https://stellar.expert/explorer/testnet/tx/1f428f8edd3fdedcf77af62202fb45939bf84ad3873ec81af8c4445dc5baf828)

| Paid Endpoint | Price | Exact Agent Debit | Agent Gas Paid | Verified Stellar Expert Testnet TX |
| --- | --- | --- | --- | --- |
| `GET /api/tools/ledger-pulse` | `0.01 XLM` | `-0.0100000 XLM` | `0 stroops` | [`7fc36d3803c5...174e1eee`](https://stellar.expert/explorer/testnet/tx/7fc36d3803c59d528aa400e65e8d4df577f11023980af28e5e875aa8174e1eee) |
| `POST /api/tools/extract-table` | `0.02 XLM` | `-0.0200000 XLM` | `0 stroops` | [`86fcba22adb9...4b66cbf`](https://stellar.expert/explorer/testnet/tx/86fcba22adb92a0ae373892825fe0b3370a8ba2aa9f491ef315e90a1d4b66cbf) |
| `POST /api/tools/tech-audit` (`https://stellar.org`) | `0.05 XLM` | `-0.0500000 XLM` | `0 stroops` | [`212d0b2fe4fa...939385bb`](https://stellar.expert/explorer/testnet/tx/212d0b2fe4fad66dabd2d1d16bc2ec79a217f4ecaac0f644bf6d6d81939385bb) |
| Policy Guardrail Check (`0.01 XLM` cap vs `0.05 XLM`) | `0.05 XLM` | `0.0000000 XLM` | `0 stroops` | Blocked pre-sign (`EXCEEDS_PER_REQUEST_CAP`), trace `3be23448a52b...` |

**Cumulative Zero-Gas Proof on Horizon**: `10000.0000000 XLM` initial − `0.0800000 XLM` across 3 paid Soroban calls = **`9999.9200000 XLM`** final balance (`cumulativeZeroGasVerified: true`).

---

## Quick Start (1-Command Local Setup)

Requires Node.js `>= 22.12.0`.

```bash
npm install
npm run setup:testnet   # Creates & Friendbot-funds Sponsor, Channel & Merchant into local .env (gitignored)
npm test                # Runs Vitest unit & route tests (15/15 passing)
npm run build           # Builds dist/worker.js (Cloudflare Worker) & dist/mcp-server.mjs
npm run proof:testnet   # Runs live end-to-end Stellar Testnet proof & updates TESTNET_PROOF.json
npm run dev:local       # Serves Judge Sandbox UI + live x402 API at http://127.0.0.1:8787
```

---

## Endpoints

| Method & Path | Access | Description |
| --- | --- | --- |
| `GET /` | Public | Interactive Judge Sandbox UI (3-step Friendbot provision, policy caps, live x402 trace, XDR inspector) |
| `GET /.well-known/x402` | Public | Machine-readable x402 v2 discovery manifest (tools, pricing, Native XLM SAC, facilitator URLs) |
| `GET /health` | Public | Service health & public sponsor/merchant addresses (never exposes secrets) |
| `GET /api/public/pulse` | Public | Live Stellar Protocol 30 ("Bell") Soroban RPC + Horizon status strip |
| `GET /facilitator/supported` | Public | Embedded Fee-Bump Facilitator supported kinds & signers |
| `POST /facilitator/verify` | Public | x402 v2 payment verification via Soroban simulation & auth inspection |
| `POST /facilitator/settle` | Public | x402 v2 Fee-Bump sponsored on-chain settlement |
| `POST /api/tools/tech-audit` | **0.05 XLM (x402)** | Live URL tech stack, ad pixel, server-side tracking & security header audit |
| `POST /api/tools/extract-table` | **0.02 XLM (x402)** | HTML `<table>` / CSV parser outputting typed JSON + GFM Markdown + SQL DDL/INSERT |
| `GET /api/tools/ledger-pulse` | **0.01 XLM (x402)** | Live Stellar Protocol 30 RPC version, CAP-0088 ms ledger cadence & Soroban fee percentiles |

---

## MCP Agent Server (`orbit402-mcp`)

Add Orbit402 directly to any MCP-compatible AI agent (Claude Desktop, Cursor, custom runtimes):

```json
{
  "mcpServers": {
    "orbit402": {
      "command": "node",
      "args": ["dist/mcp-server.mjs"],
      "env": {
        "ORBIT402_BASE_URL": "http://127.0.0.1:8787",
        "AGENT_STELLAR_SECRET": "S...YOUR_FUNDED_TESTNET_AGENT_SECRET",
        "ORBIT402_MAX_PER_REQUEST_XLM": "0.05",
        "ORBIT402_SESSION_BUDGET_XLM": "0.25"
      }
    }
  }
}
```

Exposed MCP tools:
- `orbit402_discover` — reads `/.well-known/x402`
- `orbit402_check_budget` — inspects spend-cap policy, remaining XLM & settlement ledger
- `orbit402_paid_tech_audit` — policy-gated `0.05 XLM` paid web audit with Stellar Expert TX receipt
- `orbit402_paid_ledger_pulse` — policy-gated `0.01 XLM` paid Protocol 30 pulse with Stellar Expert TX receipt

---

## Cloudflare Workers Deployment

`dist/worker.js` is bundled as a standalone ESM Worker compatible with `nodejs_compat` (`wrangler.jsonc` included with observability logs & traces enabled).

Configure these bindings/secrets in Cloudflare Workers (never commit `.env`):

| Variable / Secret | Type | Purpose |
| --- | --- | --- |
| `FACILITATOR_SECRET` | **Secret** | Stellar Testnet Fee-Bump Sponsor keypair (pays network & Soroban resource fees) |
| `CHANNEL_SECRET` | **Secret** (optional) | Dedicated Channel Account secret for concurrent sequence-number management |
| `MERCHANT_PUBLIC_KEY` | **Var / Secret** | Stellar `G...` recipient address for settled XLM SAC payments |
| `STELLAR_RPC_URL` | **Var** | `https://soroban-testnet.stellar.org` |
| `STELLAR_HORIZON_URL` | **Var** | `https://horizon-testnet.stellar.org` |

---

## Soroban On-Chain Budget Policy Contract

`contracts/budget-policy/` contains a minimal `soroban-sdk` Rust smart contract (`init_policy`, `authorize_spend`, `get_policy`, `get_remaining_budget`, `revoke_agent`) with unit tests and a GitHub Actions workflow (`.github/workflows/build-soroban.yml`) compiling the optimized `wasm32v1-none` WASM artifact for Testnet deployment.

---

## License

MIT
