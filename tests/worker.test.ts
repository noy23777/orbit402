import { describe, expect, it } from "vitest";
import { Keypair } from "@stellar/stellar-sdk";
import { decodePaymentRequiredHeader } from "@x402/core/http";
import { createOrbitApp } from "../src/index.js";
import {
  DEFAULT_XLM_SAC_TESTNET,
  STELLAR_TESTNET_CAIP2,
  type OrbitEnv,
} from "../src/types.js";
import { createOrbitMcpHandler } from "../packages/mcp-server/index.js";

function makeTestEnv(): OrbitEnv {
  const sponsor = Keypair.random();
  const channel = Keypair.random();
  const merchant = Keypair.random();
  return {
    FACILITATOR_SECRET: sponsor.secret(),
    FACILITATOR_PUBLIC_KEY: sponsor.publicKey(),
    CHANNEL_SECRET: channel.secret(),
    CHANNEL_PUBLIC_KEY: channel.publicKey(),
    MERCHANT_PUBLIC_KEY: merchant.publicKey(),
    STELLAR_NETWORK: STELLAR_TESTNET_CAIP2,
    STELLAR_RPC_URL: "https://soroban-testnet.stellar.org",
    STELLAR_HORIZON_URL: "https://horizon-testnet.stellar.org",
    STELLAR_XLM_SAC: DEFAULT_XLM_SAC_TESTNET,
  };
}

describe("Orbit402 Cloudflare Worker HTTP Routes & x402 Protocol", () => {
  const app = createOrbitApp();

  it("serves Judge Sandbox UI at GET / and health check at GET /health", async () => {
    const env = makeTestEnv();

    const uiRes = await app.fetch(new Request("https://orbit402.test/"), env);
    expect(uiRes.status).toBe(200);
    const html = await uiRes.text();
    expect(html).toContain("Orbit402");
    expect(html).toContain("Provision Ephemeral Agent (Friendbot)");

    const healthRes = await app.fetch(new Request("https://orbit402.test/health"), env);
    expect(healthRes.status).toBe(200);
    const health = (await healthRes.json()) as {
      ok: boolean;
      configured: boolean;
      sponsorPublicKey: string;
    };
    expect(health.ok).toBe(true);
    expect(health.configured).toBe(true);
    expect(health.sponsorPublicKey).toBe(env.FACILITATOR_PUBLIC_KEY);
    // Ensure secret is never leaked in health response
    expect(JSON.stringify(health)).not.toContain(env.FACILITATOR_SECRET!);
  });

  it("publishes standard /.well-known/x402 manifest and /facilitator/supported", async () => {
    const env = makeTestEnv();

    const discRes = await app.fetch(
      new Request("https://orbit402.test/.well-known/x402"),
      env,
    );
    expect(discRes.status).toBe(200);
    const manifest = (await discRes.json()) as {
      x402Version: number;
      network: { caip2: string; defaultAsset: { contractId: string } };
      facilitator: { areFeesSponsored: boolean; agentGasStroops: string };
      resources: Array<{ id: string; payment: { amountStroops: string } }>;
    };

    expect(manifest.x402Version).toBe(2);
    expect(manifest.network.caip2).toBe("stellar:testnet");
    expect(manifest.network.defaultAsset.contractId).toBe(DEFAULT_XLM_SAC_TESTNET);
    expect(manifest.facilitator.areFeesSponsored).toBe(true);
    expect(manifest.facilitator.agentGasStroops).toBe("0");
    expect(manifest.resources).toHaveLength(3);

    const supRes = await app.fetch(
      new Request("https://orbit402.test/facilitator/supported"),
      env,
    );
    expect(supRes.status).toBe(200);
    const supported = (await supRes.json()) as {
      kinds: Array<{ scheme: string; network: string; extra?: { areFeesSponsored?: boolean } }>;
      orbit402: { feeBumpMode: string };
    };
    expect(supported.kinds[0].scheme).toBe("exact");
    expect(supported.kinds[0].network).toBe("stellar:testnet");
    expect(supported.kinds[0].extra?.areFeesSponsored).toBe(true);
    expect(supported.orbit402.feeBumpMode).toBe("channel-plus-sponsor");
  });

  it("returns real HTTP 402 + base64 PAYMENT-REQUIRED header for unpaid tool calls", async () => {
    const env = makeTestEnv();

    const expectations: Array<{
      method: string;
      path: string;
      expectedAmount: string;
      body?: string;
    }> = [
      {
        method: "POST",
        path: "/api/tools/tech-audit",
        expectedAmount: "500000",
        body: JSON.stringify({ url: "https://stellar.org" }),
      },
      {
        method: "POST",
        path: "/api/tools/extract-table",
        expectedAmount: "200000",
        body: JSON.stringify({ input: "a,b\n1,2" }),
      },
      {
        method: "GET",
        path: "/api/tools/ledger-pulse",
        expectedAmount: "100000",
      },
    ];

    for (const item of expectations) {
      const res = await app.fetch(
        new Request(`https://orbit402.test${item.path}`, {
          method: item.method,
          headers: {
            Accept: "application/json",
            ...(item.body ? { "Content-Type": "application/json" } : {}),
          },
          ...(item.body ? { body: item.body } : {}),
        }),
        env,
      );

      expect(res.status).toBe(402);
      const header = res.headers.get("PAYMENT-REQUIRED");
      expect(header).toBeTruthy();

      const decoded = decodePaymentRequiredHeader(header!);
      expect(decoded.x402Version).toBe(2);
      expect(decoded.accepts[0].scheme).toBe("exact");
      expect(decoded.accepts[0].network).toBe("stellar:testnet");
      expect(decoded.accepts[0].asset).toBe(DEFAULT_XLM_SAC_TESTNET);
      expect(decoded.accepts[0].amount).toBe(item.expectedAmount);
      expect(decoded.accepts[0].payTo).toBe(env.MERCHANT_PUBLIC_KEY);
      expect(decoded.accepts[0].extra?.areFeesSponsored).toBe(true);
    }
  });

  it("returns HTTP 503 cleanly when Facilitator secrets are missing", async () => {
    const res = await app.fetch(
      new Request("https://orbit402.test/api/tools/ledger-pulse"),
      {},
    );
    expect(res.status).toBe(503);
  });

  it("enforces spend-cap guardrails in MCP server before signing any Soroban transaction", async () => {
    const env = makeTestEnv();
    const agent = Keypair.random();

    const mcp = createOrbitMcpHandler({
      baseUrl: "https://orbit402.test",
      agentSecret: agent.secret(),
      maxPerRequestXlm: "0.01", // Tight cap: blocks 0.05 XLM tech-audit!
      sessionBudgetXlm: "0.10",
      fetchImpl: (input, init) => {
        const req = input instanceof Request ? input : new Request(input, init);
        return Promise.resolve(app.fetch(req, env));
      },
    });

    const initRes = await mcp.handleRequest({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
    });
    expect(initRes?.result).toMatchObject({ serverInfo: { name: "orbit402-mcp" } });

    const listRes = await mcp.handleRequest({
      jsonrpc: "2.0",
      id: 2,
      method: "tools/list",
    });
    const tools = (listRes?.result as { tools: Array<{ name: string }> }).tools;
    expect(tools.map((t) => t.name)).toEqual([
      "orbit402_discover",
      "orbit402_check_budget",
      "orbit402_paid_tech_audit",
      "orbit402_paid_ledger_pulse",
    ]);

    const discCall = await mcp.handleRequest({
      jsonrpc: "2.0",
      id: 3,
      method: "tools/call",
      params: { name: "orbit402_discover", arguments: {} },
    });
    const discPayload = JSON.parse(
      (discCall?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    expect(discPayload.service.name).toBe("Orbit402");

    // Calling 0.05 XLM tech-audit under 0.01 XLM cap must be blocked pre-sign (no RPC call!)
    const blockedCall = await mcp.handleRequest({
      jsonrpc: "2.0",
      id: 4,
      method: "tools/call",
      params: {
        name: "orbit402_paid_tech_audit",
        arguments: { url: "https://stellar.org" },
      },
    });
    const blockedPayload = JSON.parse(
      (blockedCall?.result as { content: Array<{ text: string }> }).content[0].text,
    );
    expect(blockedPayload.paid).toBe(false);
    expect(blockedPayload.blockedByPolicy).toBe(true);
    expect(blockedPayload.policyDecision.code).toBe("EXCEEDS_PER_REQUEST_CAP");
    expect(blockedPayload.budget.spentStroops).toBe("0");
  });
});
