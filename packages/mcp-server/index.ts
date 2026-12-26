#!/usr/bin/env node
import { createInterface } from "node:readline";
import { Keypair } from "@stellar/stellar-sdk";
import {
  decodePaymentRequiredHeader,
  decodePaymentResponseHeader,
  encodePaymentSignatureHeader,
} from "@x402/core/http";
import type { PaymentPayload } from "@x402/core/types";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme as ClientExactStellarScheme } from "@x402/stellar/exact/client";
import { AgentBudgetTracker, xlmToStroops } from "../../src/policy.js";
import {
  DEFAULT_STELLAR_HORIZON_URL,
  DEFAULT_STELLAR_RPC_URL,
  STELLAR_EXPERT_TESTNET_BASE,
  STELLAR_TESTNET_CAIP2,
} from "../../src/types.js";

export interface McpJsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface McpJsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

export interface OrbitMcpOptions {
  baseUrl: string;
  agentSecret?: string;
  maxPerRequestXlm?: string;
  sessionBudgetXlm?: string;
  rpcUrl?: string;
  horizonUrl?: string;
  fetchImpl?: typeof fetch;
}

export const MCP_TOOLS = [
  {
    name: "orbit402_discover",
    description:
      "Fetches the /.well-known/x402 discovery manifest from an Orbit402 Stellar gateway, listing paid tools, Native XLM SAC pricing, and Fee-Bump sponsorship status.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "orbit402_check_budget",
    description:
      "Inspects this autonomous AI agent's current spend-cap policy, spent XLM, remaining session budget, and settled Stellar Testnet transaction history.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
  {
    name: "orbit402_paid_tech_audit",
    description:
      "Calls POST /api/tools/tech-audit (0.05 XLM via x402 on Stellar Testnet) after passing strict pre-sign spend-cap guardrails. Returns live tech stack, ad pixel, and security header audit plus verified Stellar Expert TX link.",
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: {
          type: "string",
          description: "Public https:// URL to audit.",
        },
      },
    },
  },
  {
    name: "orbit402_paid_ledger_pulse",
    description:
      "Calls GET /api/tools/ledger-pulse (0.01 XLM via x402 on Stellar Testnet) after passing strict pre-sign spend-cap guardrails. Returns live Stellar Protocol 30 (Bell) ledger telemetry plus verified Stellar Expert TX link.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
] as const;

export function createOrbitMcpHandler(options: OrbitMcpOptions) {
  const baseUrl = options.baseUrl.replace(/\/$/, "");
  const fetchImpl = options.fetchImpl ?? fetch;
  const rpcConfig = {
    url: options.rpcUrl || DEFAULT_STELLAR_RPC_URL,
    horizonUrl: options.horizonUrl || DEFAULT_STELLAR_HORIZON_URL,
  };

  const agentPublicKey = options.agentSecret
    ? Keypair.fromSecret(options.agentSecret).publicKey()
    : "UNCONFIGURED_AGENT";

  const tracker = new AgentBudgetTracker({
    agentAddress: agentPublicKey,
    maxPerRequestStroops: xlmToStroops(options.maxPerRequestXlm || "0.05"),
    sessionBudgetStroops: xlmToStroops(options.sessionBudgetXlm || "0.25"),
    allowedEndpoints: ["/api/tools/*"],
  });

  async function callPaidEndpoint(
    path: string,
    method: "GET" | "POST",
    body?: unknown,
  ) {
    if (!options.agentSecret) {
      throw new Error(
        "AGENT_STELLAR_SECRET is not set. Provide a funded Stellar Testnet secret key in MCP server env.",
      );
    }

    const url = `${baseUrl}${path}`;
    const serialized = method === "POST" ? JSON.stringify(body ?? {}) : undefined;

    // 1. Trigger HTTP 402 discovery
    const firstRes = await fetchImpl(url, {
      method,
      headers: {
        Accept: "application/json",
        ...(serialized ? { "Content-Type": "application/json" } : {}),
      },
      ...(serialized ? { body: serialized } : {}),
    });

    if (firstRes.status !== 402) {
      const text = await firstRes.text();
      throw new Error(`Expected HTTP 402 from ${path}, got HTTP ${firstRes.status}: ${text}`);
    }

    const paymentRequiredHeader = firstRes.headers.get("PAYMENT-REQUIRED");
    if (!paymentRequiredHeader) {
      throw new Error("Server returned HTTP 402 without PAYMENT-REQUIRED header.");
    }

    const paymentRequired = decodePaymentRequiredHeader(paymentRequiredHeader);
    const reqOption = paymentRequired.accepts.find(
      (opt) => opt.network === STELLAR_TESTNET_CAIP2 && opt.scheme === "exact",
    );
    if (!reqOption) {
      throw new Error("Server did not offer stellar:testnet exact scheme.");
    }

    // 2. Enforce autonomous spend-cap policy BEFORE signing
    const decision = await tracker.check({
      endpoint: path,
      method,
      amountStroops: BigInt(reqOption.amount),
      asset: reqOption.asset,
      payTo: reqOption.payTo,
      network: reqOption.network,
    });

    if (decision.verdict === "DENY") {
      return {
        paid: false,
        blockedByPolicy: true,
        policyDecision: decision,
        budget: tracker.getSnapshot(),
      };
    }

    // 3. Sign Soroban transfer auth entry (0 gas paid by agent)
    const signer = createEd25519Signer(options.agentSecret, STELLAR_TESTNET_CAIP2);
    const clientScheme = new ClientExactStellarScheme(signer, rpcConfig);
    const partial = await clientScheme.createPaymentPayload(
      paymentRequired.x402Version,
      reqOption,
    );
    const paymentPayload: PaymentPayload = {
      x402Version: partial.x402Version,
      resource: paymentRequired.resource,
      accepted: reqOption,
      payload: partial.payload,
    };

    // 4. Retry request with PAYMENT-SIGNATURE header
    const paidRes = await fetchImpl(url, {
      method,
      headers: {
        Accept: "application/json",
        "PAYMENT-SIGNATURE": encodePaymentSignatureHeader(paymentPayload),
        ...(serialized ? { "Content-Type": "application/json" } : {}),
      },
      ...(serialized ? { body: serialized } : {}),
    });

    const paymentResponseHeader = paidRes.headers.get("PAYMENT-RESPONSE");
    if (!paidRes.ok || !paymentResponseHeader) {
      const errText = await paidRes.text();
      throw new Error(`Paid tool call failed (HTTP ${paidRes.status}): ${errText}`);
    }

    const receipt = decodePaymentResponseHeader(paymentResponseHeader);
    const data = await paidRes.json();
    const explorerTxUrl = `${STELLAR_EXPERT_TESTNET_BASE}/tx/${receipt.transaction}`;

    tracker.recordSettlement({
      endpoint: path,
      amountStroops: reqOption.amount,
      amountXlm: decision.requestedXlm,
      txHash: receipt.transaction,
      explorerTxUrl,
    });

    return {
      paid: true,
      blockedByPolicy: false,
      policyDecision: decision,
      settlement: {
        txHash: receipt.transaction,
        network: receipt.network,
        payer: receipt.payer,
        explorerTxUrl,
        agentGasPaidStroops: "0",
      },
      budget: tracker.getSnapshot(),
      result: data,
    };
  }

  async function handleRequest(
    req: McpJsonRpcRequest,
  ): Promise<McpJsonRpcResponse | null> {
    if (req.method === "notifications/initialized") {
      return null;
    }

    const id = req.id ?? null;

    if (req.method === "initialize") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2024-11-05",
          capabilities: {
            tools: {},
          },
          serverInfo: {
            name: "orbit402-mcp",
            version: "1.0.0",
          },
        },
      };
    }

    if (req.method === "ping") {
      return { jsonrpc: "2.0", id, result: {} };
    }

    if (req.method === "tools/list") {
      return {
        jsonrpc: "2.0",
        id,
        result: {
          tools: MCP_TOOLS,
        },
      };
    }

    if (req.method === "tools/call") {
      const name = String(req.params?.name || "");
      const args = (req.params?.arguments ?? {}) as Record<string, unknown>;

      try {
        let output: unknown;
        if (name === "orbit402_discover") {
          const res = await fetchImpl(`${baseUrl}/.well-known/x402`, {
            headers: { Accept: "application/json" },
          });
          if (!res.ok) {
            throw new Error(`Discovery failed: HTTP ${res.status}`);
          }
          output = await res.json();
        } else if (name === "orbit402_check_budget") {
          output = tracker.getSnapshot();
        } else if (name === "orbit402_paid_tech_audit") {
          const url = String(args.url || "");
          if (!url) throw new Error("Missing required argument: url");
          output = await callPaidEndpoint("/api/tools/tech-audit", "POST", { url });
        } else if (name === "orbit402_paid_ledger_pulse") {
          output = await callPaidEndpoint("/api/tools/ledger-pulse", "GET");
        } else {
          return {
            jsonrpc: "2.0",
            id,
            error: { code: -32601, message: `Unknown MCP tool: ${name}` },
          };
        }

        return {
          jsonrpc: "2.0",
          id,
          result: {
            content: [
              {
                type: "text",
                text: JSON.stringify(output, null, 2),
              },
            ],
          },
        };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id,
          result: {
            isError: true,
            content: [
              {
                type: "text",
                text: err instanceof Error ? err.message : String(err),
              },
            ],
          },
        };
      }
    }

    return {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Method not found: ${req.method}` },
    };
  }

  return { handleRequest, tracker };
}

function startStdioServer() {
  const handler = createOrbitMcpHandler({
    baseUrl: process.env.ORBIT402_BASE_URL || "http://127.0.0.1:8787",
    agentSecret: process.env.AGENT_STELLAR_SECRET,
    maxPerRequestXlm: process.env.ORBIT402_MAX_PER_REQUEST_XLM || "0.05",
    sessionBudgetXlm: process.env.ORBIT402_SESSION_BUDGET_XLM || "0.25",
    rpcUrl: process.env.STELLAR_RPC_URL,
    horizonUrl: process.env.STELLAR_HORIZON_URL,
  });

  const rl = createInterface({
    input: process.stdin,
    crlfDelay: Infinity,
  });

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const req = JSON.parse(trimmed) as McpJsonRpcRequest;
      const res = await handler.handleRequest(req);
      if (res) {
        process.stdout.write(`${JSON.stringify(res)}\n`);
      }
    } catch (err) {
      const errorRes: McpJsonRpcResponse = {
        jsonrpc: "2.0",
        id: null,
        error: {
          code: -32700,
          message: err instanceof Error ? err.message : "Parse error",
        },
      };
      process.stdout.write(`${JSON.stringify(errorRes)}\n`);
    }
  });
}

// Start stdio transport only when invoked directly as CLI entrypoint
const isMainModule =
  typeof process !== "undefined" &&
  process.argv[1] &&
  (process.argv[1].endsWith("mcp-server.mjs") ||
    process.argv[1].endsWith("packages\\mcp-server\\index.ts") ||
    process.argv[1].endsWith("packages/mcp-server/index.ts"));

if (isMainModule) {
  startStdioServer();
}
