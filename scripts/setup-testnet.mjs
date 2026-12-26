import { writeFileSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Keypair } from "@stellar/stellar-sdk";

const FRIENDBOT_URL = process.env.STELLAR_FRIENDBOT_URL || "https://friendbot.stellar.org";
const RPC_URL = process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
const HORIZON_URL = process.env.STELLAR_HORIZON_URL || "https://horizon-testnet.stellar.org";
const XLM_SAC =
  process.env.STELLAR_XLM_SAC || "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";

async function fundAccount(label) {
  const kp = Keypair.random();
  const pub = kp.publicKey();
  const res = await fetch(`${FRIENDBOT_URL}/?addr=${encodeURIComponent(pub)}`);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Friendbot failed for ${label} (${pub}): HTTP ${res.status} ${text}`);
  }
  const data = await res.json();
  console.log(`[setup-testnet] Funded ${label}: ${pub}`);
  console.log(`  Friendbot TX: https://stellar.expert/explorer/testnet/tx/${data.hash}`);
  return {
    publicKey: pub,
    secret: kp.secret(),
    friendbotHash: data.hash,
  };
}

async function main() {
  const envPath = resolve(process.cwd(), ".env");
  const force = process.argv.includes("--force");

  if (existsSync(envPath) && !force) {
    const existing = readFileSync(envPath, "utf8");
    if (existing.includes("FACILITATOR_SECRET=S") && existing.includes("MERCHANT_PUBLIC_KEY=G")) {
      console.log("[setup-testnet] .env already contains funded Testnet accounts. Pass --force to regenerate.");
      return;
    }
  }

  console.log("[setup-testnet] Provisioning Stellar Testnet accounts via Friendbot...");
  const facilitator = await fundAccount("Facilitator Fee-Bump Sponsor");
  const channel = await fundAccount("Facilitator Channel Account");
  const merchant = await fundAccount("Merchant Receiver");

  const envContent = [
    "# Orbit402 Local Stellar Testnet Configuration (AUTO-GENERATED, GITIGNORED)",
    `FACILITATOR_SECRET=${facilitator.secret}`,
    `FACILITATOR_PUBLIC_KEY=${facilitator.publicKey}`,
    `CHANNEL_SECRET=${channel.secret}`,
    `CHANNEL_PUBLIC_KEY=${channel.publicKey}`,
    `MERCHANT_PUBLIC_KEY=${merchant.publicKey}`,
    "STELLAR_NETWORK=stellar:testnet",
    `STELLAR_RPC_URL=${RPC_URL}`,
    `STELLAR_HORIZON_URL=${HORIZON_URL}`,
    `STELLAR_FRIENDBOT_URL=${FRIENDBOT_URL}`,
    `STELLAR_XLM_SAC=${XLM_SAC}`,
    "BUDGET_POLICY_CONTRACT_ID=",
    "PUBLIC_BASE_URL=http://127.0.0.1:8787",
    "",
  ].join("\n");

  writeFileSync(envPath, envContent, { encoding: "utf8", mode: 0o600 });
  console.log(`[setup-testnet] Wrote ${envPath} (gitignored).`);
}

main().catch((err) => {
  console.error("[setup-testnet] ERROR:", err);
  process.exit(1);
});
