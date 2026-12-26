import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const root = path.resolve(import.meta.dirname, "..");
const workerPath = path.join(import.meta.dirname, "worker.mjs");
const envPath = path.join(root, ".env");

function loadDotEnv(filePath) {
  const out = {};
  if (!fs.existsSync(filePath)) return out;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
  return out;
}

const fullEnv = loadDotEnv(envPath);
// Pass FACILITATOR_SECRET WITHOUT FACILITATOR_PUBLIC_KEY to prove WebCrypto Ed25519 public-key derivation!
const env = {
  FACILITATOR_SECRET: fullEnv.FACILITATOR_SECRET,
  MERCHANT_PUBLIC_KEY: fullEnv.MERCHANT_PUBLIC_KEY || "GCXVUKCZFUHK2KEAKL7XPTFR6SMXPFBKUDB2L4F6H3OCOVO2Q32J2WX5",
  POLICY_CONTRACT_ID: "CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN",
  PUBLIC_BASE_URL: "https://orbit402.usesitemirror.com",
};

const BASE = "https://orbit402.usesitemirror.com";
const req = (p, init = {}) => worker.fetch(new Request(`${BASE}${p}`, init), env);

async function main() {
  // 1. Size & Zero-Import Check
  const src = fs.readFileSync(workerPath, "utf8");
  const byteSize = fs.statSync(workerPath).size;
  console.log(`[1] worker.mjs size: ${byteSize} bytes (limit: < 38000)`);
  assert.ok(byteSize < 38000, `worker.mjs too large: ${byteSize} bytes`);
  assert.ok(!/^\s*import\s+/m.test(src), "worker.mjs must have 0 external imports");
  assert.ok(!/\bBuffer\b/.test(src), "worker.mjs must not rely on Node Buffer");

  // 2a. GET /
  const rHome = await req("/");
  assert.equal(rHome.status, 200);
  const html = await rHome.text();
  assert.ok(html.includes("CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN"));
  assert.ok(html.includes("https://github.com/noy23777/orbit402"));
  assert.ok(html.includes("orbit402_demo_1080p.mp4"));
  assert.ok(html.includes("orbit402-mcp"));
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Missing inline <script> in GET /");
  new Function(scriptMatch[1]);
  console.log(`[2a] GET / -> HTTP 200 (${html.length} chars HTML, browser JS parsed cleanly, verified assets & 3-step sandbox present)`);

  // 2b. GET /health
  const rHealth = await req("/health");
  assert.equal(rHealth.status, 200);
  const health = await rHealth.json();
  assert.equal(health.ok, true);
  assert.equal(health.protocol, 30);
  assert.equal(health.network, "stellar:testnet");
  assert.equal(health.policyContractId, "CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN");
  assert.equal(health.sponsorPublicKey, "GDYWCSINTFROBRAROQSWEGDYQYS2UD467WMXFL5NBFJ6YJNNWRJDLPZD");
  assert.ok(!JSON.stringify(health).includes(env.FACILITATOR_SECRET), "Health leaked secret!");
  console.log(`[2b] GET /health -> HTTP 200, protocol=${health.protocol}, derived sponsor=${health.sponsorPublicKey}`);

  // 2c. GET /.well-known/x402
  const rX402 = await req("/.well-known/x402");
  assert.equal(rX402.status, 200);
  const manifest = await rX402.json();
  assert.equal(manifest.x402Version, 2);
  assert.equal(manifest.resources.length, 3);
  assert.equal(manifest.facilitator.areFeesSponsored, true);
  assert.equal(manifest.guardrails.policyContractId, "CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN");
  console.log(`[2c] GET /.well-known/x402 -> HTTP 200, ${manifest.resources.length} paid tools, XLM SAC=${manifest.network.defaultAsset.contractId}`);

  // 2d. GET /api/public/pulse
  const rPulse = await req("/api/public/pulse");
  assert.equal(rPulse.status, 200);
  const pulseData = await rPulse.json();
  assert.equal(pulseData.ok, true);
  assert.ok(pulseData.pulse.protocolVersion >= 30);
  assert.ok(pulseData.pulse.latestLedger > 0);
  console.log(`[2d] GET /api/public/pulse -> HTTP 200, ${pulseData.pulse.protocolCodename}, ledger #${pulseData.pulse.latestLedger}, close=${pulseData.pulse.avgLedgerCloseMs}ms, p50=${pulseData.pulse.sorobanResourceFeeStroops.p50}`);

  // 2e. Unpaid POST /api/tools/tech-audit -> HTTP 402 + PAYMENT-REQUIRED
  const r402 = await req("/api/tools/tech-audit", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url: "https://stellar.org" }),
  });
  assert.equal(r402.status, 402);
  const prHdr = r402.headers.get("PAYMENT-REQUIRED");
  assert.ok(prHdr, "Missing PAYMENT-REQUIRED header");
  const pr = JSON.parse(Buffer.from(prHdr, "base64").toString("utf8"));
  assert.equal(pr.x402Version, 2);
  assert.equal(pr.accepts[0].amount, "500000");
  assert.equal(pr.accepts[0].extra.areFeesSponsored, true);
  console.log(`[2e] Unpaid POST /api/tools/tech-audit -> HTTP 402, valid PAYMENT-REQUIRED (${pr.accepts[0].amount} stroops)`);

  // 3. POST /api/sandbox/provision -> Real Friendbot Account
  const rProv = await req("/api/sandbox/provision", { method: "POST" });
  assert.equal(rProv.status, 200);
  const agent = await rProv.json();
  assert.ok(agent.publicKey.startsWith("G") && agent.publicKey.length === 56);
  assert.ok(agent.secretKey.startsWith("S") && agent.secretKey.length === 56);
  assert.equal(agent.balanceXlm, "10000.0000000");
  assert.ok(/^[0-9a-f]{64}$/i.test(agent.friendbotTxHash));
  console.log(`[3] POST /api/sandbox/provision -> Funded ${agent.publicKey} (Friendbot TX ${agent.friendbotTxHash})`);

  // 4. Policy Guardrail Block (cap 0.01 XLM on 0.05 XLM tool -> DENY, 0 stroops)
  const rDeny = await req("/api/sandbox/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      toolId: "tech-audit",
      agentSecret: agent.secretKey,
      maxPerRequestXlm: "0.01",
      body: { url: "https://stellar.org" },
    }),
  });
  assert.equal(rDeny.status, 200);
  const deny = await rDeny.json();
  assert.equal(deny.ok, false);
  assert.equal(deny.blockedByPolicy, true);
  assert.equal(deny.policyDecision.verdict, "DENY");
  assert.equal(deny.policyDecision.code, "EXCEEDS_PER_REQUEST_CAP");
  assert.equal(deny.signaturesCreated, 0);
  assert.equal(deny.stroopsSpent, "0");
  assert.ok(/^[0-9a-f]{64}$/.test(deny.policyDecision.traceHash));
  console.log(`[4] Guardrail DENY verified: ${deny.policyDecision.code}, 0 signatures, 0 stroops, traceHash=${deny.policyDecision.traceHash}`);

  // 5. LIVE Real Fee-Bump Settlement on Stellar Testnet Horizon (cap 0.10 XLM, tech-audit 0.05 XLM)
  const rRun = await req("/api/sandbox/run", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      toolId: "tech-audit",
      agentSecret: agent.secretKey,
      maxPerRequestXlm: "0.10",
      body: { url: "https://stellar.org" },
    }),
  });
  assert.equal(rRun.status, 200);
  const run = await rRun.json();
  if (!run.ok) throw new Error(`Sandbox run failed: ${JSON.stringify(run, null, 2)}`);
  assert.equal(run.ok, true);
  assert.equal(run.blockedByPolicy, false);
  assert.equal(run.steps.length, 5);
  assert.ok(/^[0-9a-f]{64}$/i.test(run.txHash), "Invalid txHash");
  assert.equal(run.balanceVerification.beforeXlm, "10000.0000000");
  assert.equal(run.balanceVerification.afterXlm, "9999.9500000");
  assert.equal(run.balanceVerification.exactDebitXlm, "0.0500000");
  assert.equal(run.balanceVerification.zeroGasVerified, true);
  assert.equal(run.settlement.agentGasPaidStroops, "0");
  assert.ok(run.toolOutput?.audit?.httpStatus === 200);
  console.log(`[5] LIVE FEE-BUMP SETTLED ON STELLAR TESTNET!`);
  console.log(`    TX Hash:       ${run.txHash}`);
  console.log(`    Ledger:        #${run.settlement.ledger}`);
  console.log(`    Explorer URL:  ${run.explorerTxUrl}`);
  console.log(`    Balance Proof: ${run.balanceVerification.beforeXlm} -> ${run.balanceVerification.afterXlm} XLM (zeroGasVerified=${run.balanceVerification.zeroGasVerified})`);
  console.log(`    Audit Result:  ${run.toolOutput.audit.finalUrl} | stack=[${run.toolOutput.audit.techStack.join(", ")}] | securityScore=${run.toolOutput.audit.securityHeaders.score}`);

  // 6. Verify direct paid tool call with X-Orbit402-Tx header against live Horizon
  const rDirect = await req("/api/tools/tech-audit", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Orbit402-Tx": run.txHash },
    body: JSON.stringify({ url: "https://stellar.org" }),
  });
  assert.equal(rDirect.status, 200);
  const directReceipt = rDirect.headers.get("PAYMENT-RESPONSE");
  assert.ok(directReceipt, "Missing PAYMENT-RESPONSE header");
  console.log(`[6] Direct POST /api/tools/tech-audit with X-Orbit402-Tx -> HTTP 200 + PAYMENT-RESPONSE verified!`);

  console.log("\nALL LIVE VERIFICATION CHECKS PASSED!");
}

main().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
