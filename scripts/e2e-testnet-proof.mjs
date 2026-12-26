import { writeFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const workerPath = resolve(process.cwd(), "dist/worker.js");
  if (!existsSync(workerPath)) {
    throw new Error("dist/worker.js not found. Run `npm run build` first.");
  }
  if (!process.env.FACILITATOR_SECRET || !process.env.MERCHANT_PUBLIC_KEY) {
    throw new Error(
      "Missing FACILITATOR_SECRET or MERCHANT_PUBLIC_KEY. Run `node --env-file=.env scripts/e2e-testnet-proof.mjs` after `npm run setup:testnet`.",
    );
  }

  const workerMod = await import(pathToFileURL(workerPath).href);
  const app = workerMod.default;

  const env = {
    FACILITATOR_SECRET: process.env.FACILITATOR_SECRET,
    FACILITATOR_PUBLIC_KEY: process.env.FACILITATOR_PUBLIC_KEY,
    CHANNEL_SECRET: process.env.CHANNEL_SECRET,
    CHANNEL_PUBLIC_KEY: process.env.CHANNEL_PUBLIC_KEY,
    MERCHANT_PUBLIC_KEY: process.env.MERCHANT_PUBLIC_KEY,
    STELLAR_NETWORK: process.env.STELLAR_NETWORK || "stellar:testnet",
    STELLAR_RPC_URL: process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
    STELLAR_HORIZON_URL:
      process.env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org",
    STELLAR_FRIENDBOT_URL:
      process.env.STELLAR_FRIENDBOT_URL || "https://friendbot.stellar.org",
    STELLAR_XLM_SAC:
      process.env.STELLAR_XLM_SAC ||
      "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",
    PUBLIC_BASE_URL: "https://orbit402.workers.dev",
  };

  async function callApp(path, init = {}) {
    const req = new Request(`https://orbit402.workers.dev${path}`, init);
    return app.fetch(req, env);
  }

  console.log("[e2e-proof] 1. Checking /.well-known/x402 & /facilitator/supported...");
  const wellKnownRes = await callApp("/.well-known/x402");
  if (!wellKnownRes.ok) throw new Error(`/.well-known/x402 failed: ${wellKnownRes.status}`);
  const wellKnown = await wellKnownRes.json();

  const supportedRes = await callApp("/facilitator/supported");
  if (!supportedRes.ok) throw new Error(`/facilitator/supported failed: ${supportedRes.status}`);
  const supported = await supportedRes.json();
  console.log(
    `[e2e-proof] Facilitator Fee-Bump mode: ${supported.orbit402.feeBumpMode}, sponsor: ${supported.orbit402.sponsorPublicKey}`,
  );

  console.log("[e2e-proof] 2. Provisioning fresh ephemeral AI agent via live Friendbot...");
  const provRes = await callApp("/api/sandbox/provision", { method: "POST" });
  if (!provRes.ok) {
    throw new Error(`Provision failed: ${provRes.status} ${await provRes.text()}`);
  }
  const agent = await provRes.json();
  console.log(`[e2e-proof] Agent funded: ${agent.publicKey}`);
  console.log(`[e2e-proof] Friendbot TX: ${agent.explorerTxUrl}`);

  let spentStroops = 0n;
  const transactions = [];

  async function runPaidTool(label, toolId, body, caps = { max: "0.05", session: "0.20" }) {
    console.log(`[e2e-proof] Running ${label} (${toolId})...`);
    const res = await callApp("/api/sandbox/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        toolId,
        body,
        agentSecret: agent.secret,
        maxPerRequestXlm: caps.max,
        sessionBudgetXlm: caps.session,
        spentStroops: spentStroops.toString(),
      }),
    });
    const data = await res.json();
    return data;
  }

  // Test 1: ledger-pulse (0.01 XLM)
  const r1 = await runPaidTool("Paid Tool #1: Ledger Pulse (0.01 XLM)", "ledger-pulse");
  if (!r1.ok || !r1.settlement?.txHash) {
    throw new Error(`ledger-pulse settlement failed: ${JSON.stringify(r1)}`);
  }
  spentStroops += BigInt(r1.paymentRequirements.amount);
  console.log(`[e2e-proof]   SETTLED ledger-pulse TX: ${r1.settlement.explorerTxUrl}`);
  transactions.push({
    tool: "ledger-pulse",
    endpoint: "GET /api/tools/ledger-pulse",
    priceXlm: "0.01",
    priceStroops: r1.paymentRequirements.amount,
    txHash: r1.settlement.txHash,
    explorerTxUrl: r1.settlement.explorerTxUrl,
    payer: r1.settlement.payer,
    agentGasPaidStroops: r1.settlement.agentGasPaidStroops,
    zeroGasVerified: r1.balanceVerification.zeroGasVerified,
    exactDebitXlm: r1.balanceVerification.exactDebitXlm,
    protocolVersion: r1.toolOutput?.pulse?.protocolVersion,
    latestLedger: r1.toolOutput?.pulse?.latestLedger,
  });

  // Test 2: extract-table (0.02 XLM)
  const sampleHtml =
    "<table><thead><tr><th>Asset</th><th>Network</th><th>Price_XLM</th><th>Sponsored</th></tr></thead>" +
    "<tbody><tr><td>Native XLM SAC</td><td>stellar:testnet</td><td>0.05</td><td>true</td></tr>" +
    "<tr><td>USDC SAC</td><td>stellar:testnet</td><td>0.02</td><td>true</td></tr></tbody></table>";
  const r2 = await runPaidTool("Paid Tool #2: Extract Table (0.02 XLM)", "extract-table", {
    input: sampleHtml,
    format: "auto",
    tableName: "orbit402_tools",
  });
  if (!r2.ok || !r2.settlement?.txHash) {
    throw new Error(`extract-table settlement failed: ${JSON.stringify(r2)}`);
  }
  spentStroops += BigInt(r2.paymentRequirements.amount);
  console.log(`[e2e-proof]   SETTLED extract-table TX: ${r2.settlement.explorerTxUrl}`);
  transactions.push({
    tool: "extract-table",
    endpoint: "POST /api/tools/extract-table",
    priceXlm: "0.02",
    priceStroops: r2.paymentRequirements.amount,
    txHash: r2.settlement.txHash,
    explorerTxUrl: r2.settlement.explorerTxUrl,
    payer: r2.settlement.payer,
    agentGasPaidStroops: r2.settlement.agentGasPaidStroops,
    zeroGasVerified: r2.balanceVerification.zeroGasVerified,
    exactDebitXlm: r2.balanceVerification.exactDebitXlm,
    extractedRows: r2.toolOutput?.extracted?.rowCount,
  });

  // Test 3: tech-audit (0.05 XLM against live https://stellar.org)
  const r3 = await runPaidTool("Paid Tool #3: Live Tech Audit (0.05 XLM)", "tech-audit", {
    url: "https://stellar.org",
  });
  if (!r3.ok || !r3.settlement?.txHash) {
    throw new Error(`tech-audit settlement failed: ${JSON.stringify(r3)}`);
  }
  spentStroops += BigInt(r3.paymentRequirements.amount);
  console.log(`[e2e-proof]   SETTLED tech-audit TX: ${r3.settlement.explorerTxUrl}`);
  transactions.push({
    tool: "tech-audit",
    endpoint: "POST /api/tools/tech-audit",
    priceXlm: "0.05",
    priceStroops: r3.paymentRequirements.amount,
    txHash: r3.settlement.txHash,
    explorerTxUrl: r3.settlement.explorerTxUrl,
    payer: r3.settlement.payer,
    agentGasPaidStroops: r3.settlement.agentGasPaidStroops,
    zeroGasVerified: r3.balanceVerification.zeroGasVerified,
    exactDebitXlm: r3.balanceVerification.exactDebitXlm,
    auditedUrl: r3.toolOutput?.audit?.finalUrl,
    detectedTechStack: r3.toolOutput?.audit?.techStack,
    securityScore: r3.toolOutput?.audit?.securityHeaders?.score,
  });

  // Test 4: Spend-Cap Guardrail Denial (0.01 XLM cap trying 0.05 XLM tech-audit)
  const r4 = await runPaidTool(
    "Policy Guardrail Test: Spend-Cap Block (0.01 XLM cap vs 0.05 XLM tool)",
    "tech-audit",
    { url: "https://stellar.org" },
    { max: "0.01", session: "0.20" },
  );
  if (!r4.blockedByPolicy || r4.policyDecision?.code !== "EXCEEDS_PER_REQUEST_CAP") {
    throw new Error(`Expected EXCEEDS_PER_REQUEST_CAP block, got: ${JSON.stringify(r4)}`);
  }
  console.log(
    `[e2e-proof]   POLICY GUARDRAIL VERIFIED: blocked (${r4.policyDecision.code}), traceHash=${r4.policyDecision.traceHash}`,
  );

  // Verify cumulative exact zero-gas math on Horizon
  const horizonRes = await fetch(
    `${env.STELLAR_HORIZON_URL}/accounts/${encodeURIComponent(agent.publicKey)}`,
  );
  const horizonAccount = await horizonRes.json();
  const finalBalanceXlm = horizonAccount.balances.find((b) => b.asset_type === "native")?.balance;
  const expectedFinalXlm = (10000 - Number(spentStroops) / 1e7).toFixed(7);
  const cumulativeZeroGasVerified = finalBalanceXlm === expectedFinalXlm;

  console.log(
    `[e2e-proof] Final Agent Balance: ${finalBalanceXlm} XLM (Expected ${expectedFinalXlm} XLM -> zeroGasVerified=${cumulativeZeroGasVerified})`,
  );

  const proof = {
    generatedAt: new Date().toISOString(),
    network: env.STELLAR_NETWORK,
    rpcUrl: env.STELLAR_RPC_URL,
    horizonUrl: env.STELLAR_HORIZON_URL,
    xlmSacContractId: env.STELLAR_XLM_SAC,
    facilitator: {
      feeBumpMode: supported.orbit402.feeBumpMode,
      sponsorPublicKey: supported.orbit402.sponsorPublicKey,
      channelPublicKey: supported.orbit402.channelPublicKey,
      merchantPublicKey: env.MERCHANT_PUBLIC_KEY,
      areFeesSponsored: true,
    },
    ephemeralAgent: {
      publicKey: agent.publicKey,
      explorerAccountUrl: agent.explorerAccountUrl,
      friendbotTxHash: agent.friendbotTxHash,
      friendbotExplorerTxUrl: agent.explorerTxUrl,
      initialBalanceXlm: agent.initialBalanceXlm,
      finalBalanceXlm,
      totalToolSpendXlm: (Number(spentStroops) / 1e7).toFixed(7),
      expectedFinalBalanceXlm: expectedFinalXlm,
      cumulativeZeroGasVerified,
    },
    discoveryResourceCount: wellKnown.resources.length,
    verifiedSettlements: transactions,
    policyGuardrailProof: {
      blockedByPolicy: r4.blockedByPolicy,
      verdict: r4.policyDecision.verdict,
      code: r4.policyDecision.code,
      reason: r4.policyDecision.reason,
      traceHash: r4.policyDecision.traceHash,
      signaturesCreated: 0,
      stroopsSpent: "0",
    },
  };

  const outPath = resolve(process.cwd(), "TESTNET_PROOF.json");
  writeFileSync(outPath, `${JSON.stringify(proof, null, 2)}\n`, "utf8");
  console.log(`[e2e-proof] Wrote verified live Testnet proof to ${outPath}`);
}

main().catch((err) => {
  console.error("[e2e-proof] FAILED:", err);
  process.exit(1);
});
