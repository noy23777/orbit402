import { describe, expect, it } from "vitest";
import {
  AgentBudgetTracker,
  evaluateSpendPolicy,
  stroopsToXlm,
  xlmToStroops,
} from "../src/policy.js";
import { DEFAULT_XLM_SAC_TESTNET, STELLAR_TESTNET_CAIP2 } from "../src/types.js";

const SAMPLE_AGENT = "GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF";
const SAMPLE_MERCHANT = "GBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBQX5";

describe("Orbit402 Autonomous Spend-Cap Policy Engine", () => {
  it("converts XLM <-> stroops with exact integer precision", () => {
    expect(xlmToStroops("0.05")).toBe(500_000n);
    expect(xlmToStroops("0.01")).toBe(100_000n);
    expect(xlmToStroops("1.2345678")).toBe(12_345_678n);
    expect(stroopsToXlm(500_000n)).toBe("0.05");
    expect(stroopsToXlm(10_000_000n)).toBe("1.00");
    expect(() => xlmToStroops("-1")).toThrow();
    expect(() => xlmToStroops("0.00000001")).toThrow();
  });

  it("approves compliant spend intent and produces deterministic SHA-256 trace hash", async () => {
    const decision = await evaluateSpendPolicy(
      {
        agentAddress: SAMPLE_AGENT,
        maxPerRequestStroops: 500_000n,
        sessionBudgetStroops: 1_000_000n,
        spentStroops: 200_000n,
      },
      {
        endpoint: "/api/tools/tech-audit",
        method: "POST",
        amountStroops: 500_000n,
        asset: DEFAULT_XLM_SAC_TESTNET,
        payTo: SAMPLE_MERCHANT,
        network: STELLAR_TESTNET_CAIP2,
        timestampMs: 1_798_000_000_000,
      },
    );

    expect(decision.verdict).toBe("ALLOW");
    expect(decision.code).toBe("APPROVED");
    expect(decision.remainingAfterStroops).toBe("300000");
    expect(decision.utilizationPct).toBe(70);
    expect(decision.traceHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("denies payments exceeding per-request cap BEFORE signing", async () => {
    const decision = await evaluateSpendPolicy(
      {
        agentAddress: SAMPLE_AGENT,
        maxPerRequestStroops: 100_000n,
        sessionBudgetStroops: 1_000_000n,
        spentStroops: 0n,
      },
      {
        endpoint: "/api/tools/tech-audit",
        method: "POST",
        amountStroops: 500_000n,
        asset: DEFAULT_XLM_SAC_TESTNET,
        payTo: SAMPLE_MERCHANT,
        network: STELLAR_TESTNET_CAIP2,
      },
    );

    expect(decision.verdict).toBe("DENY");
    expect(decision.code).toBe("EXCEEDS_PER_REQUEST_CAP");
    expect(decision.remainingAfterStroops).toBe("1000000");
  });

  it("denies payments exceeding cumulative session budget", async () => {
    const decision = await evaluateSpendPolicy(
      {
        agentAddress: SAMPLE_AGENT,
        maxPerRequestStroops: 500_000n,
        sessionBudgetStroops: 600_000n,
        spentStroops: 400_000n,
      },
      {
        endpoint: "/api/tools/tech-audit",
        method: "POST",
        amountStroops: 500_000n,
        asset: DEFAULT_XLM_SAC_TESTNET,
        payTo: SAMPLE_MERCHANT,
        network: STELLAR_TESTNET_CAIP2,
      },
    );

    expect(decision.verdict).toBe("DENY");
    expect(decision.code).toBe("EXCEEDS_SESSION_BUDGET");
  });

  it("enforces endpoint allowlist, asset allowlist, expiry, and revocation", async () => {
    const basePolicy = {
      agentAddress: SAMPLE_AGENT,
      maxPerRequestStroops: 500_000n,
      sessionBudgetStroops: 1_000_000n,
      spentStroops: 0n,
    };
    const baseIntent = {
      endpoint: "/api/tools/ledger-pulse",
      method: "GET",
      amountStroops: 100_000n,
      asset: DEFAULT_XLM_SAC_TESTNET,
      payTo: SAMPLE_MERCHANT,
      network: STELLAR_TESTNET_CAIP2,
      timestampMs: 1_798_000_000_000,
    };

    const badEndpoint = await evaluateSpendPolicy(
      { ...basePolicy, allowedEndpoints: ["/api/tools/extract-table"] },
      baseIntent,
    );
    expect(badEndpoint.code).toBe("ENDPOINT_NOT_ALLOWLISTED");

    const badAsset = await evaluateSpendPolicy(basePolicy, {
      ...baseIntent,
      asset: "CUNKNOWNASSETCONTRACTADDRESS0000000000000000000000000000",
    });
    expect(badAsset.code).toBe("ASSET_NOT_ALLOWLISTED");

    const expired = await evaluateSpendPolicy(
      { ...basePolicy, expiresAtMs: 1_797_000_000_000 },
      baseIntent,
    );
    expect(expired.code).toBe("POLICY_EXPIRED");

    const revoked = await evaluateSpendPolicy(
      { ...basePolicy, revoked: true },
      baseIntent,
    );
    expect(revoked.code).toBe("AGENT_REVOKED");
  });

  it("tracks stateful cumulative budget and blocks after revocation in AgentBudgetTracker", async () => {
    const tracker = new AgentBudgetTracker({
      agentAddress: SAMPLE_AGENT,
      maxPerRequestStroops: 500_000n,
      sessionBudgetStroops: 700_000n,
    });

    const first = await tracker.check({
      endpoint: "/api/tools/tech-audit",
      method: "POST",
      amountStroops: 500_000n,
      asset: DEFAULT_XLM_SAC_TESTNET,
      payTo: SAMPLE_MERCHANT,
      network: STELLAR_TESTNET_CAIP2,
    });
    expect(first.verdict).toBe("ALLOW");

    tracker.recordSettlement({
      endpoint: "/api/tools/tech-audit",
      amountStroops: "500000",
      amountXlm: "0.05",
      txHash: "abc123",
      explorerTxUrl: "https://stellar.expert/explorer/testnet/tx/abc123",
    });

    const second = await tracker.check({
      endpoint: "/api/tools/tech-audit",
      method: "POST",
      amountStroops: 500_000n,
      asset: DEFAULT_XLM_SAC_TESTNET,
      payTo: SAMPLE_MERCHANT,
      network: STELLAR_TESTNET_CAIP2,
    });
    expect(second.verdict).toBe("DENY");
    expect(second.code).toBe("EXCEEDS_SESSION_BUDGET");

    tracker.revoke();
    const afterRevoke = await tracker.check({
      endpoint: "/api/tools/ledger-pulse",
      method: "GET",
      amountStroops: 100_000n,
      asset: DEFAULT_XLM_SAC_TESTNET,
      payTo: SAMPLE_MERCHANT,
      network: STELLAR_TESTNET_CAIP2,
    });
    expect(afterRevoke.code).toBe("AGENT_REVOKED");
    expect(tracker.getSnapshot().txCount).toBe(1);
  });
});
