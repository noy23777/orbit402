import { Keypair } from "@stellar/stellar-sdk";
import { x402Facilitator } from "@x402/core/facilitator";
import type { FacilitatorClient } from "@x402/core/server";
import type {
  PaymentPayload,
  PaymentRequirements,
  SettleResponse,
  SupportedResponse,
  VerifyResponse,
} from "@x402/core/types";
import { createEd25519Signer } from "@x402/stellar";
import { ExactStellarScheme as FacilitatorExactStellarScheme } from "@x402/stellar/exact/facilitator";
import {
  STELLAR_EXPERT_TESTNET_BASE,
  STELLAR_TESTNET_CAIP2,
  TOOL_CATALOG,
  getStellarRuntimeConfig,
  type OrbitEnv,
} from "./types.js";

export interface EmbeddedFacilitatorBundle {
  facilitator: x402Facilitator;
  client: FacilitatorClient;
  sponsorPublicKey: string;
  channelPublicKey: string;
  feeBumpMode: "channel-plus-sponsor" | "single-sponsor";
}

/**
 * Creates a request-scoped embedded x402 Facilitator backed by @x402/stellar ExactStellarScheme
 * with real Fee-Bump sponsorship so autonomous AI agents pay 0 stroops gas.
 */
export function createEmbeddedFacilitator(env: OrbitEnv): EmbeddedFacilitatorBundle {
  const facilitatorSecret = env.FACILITATOR_SECRET;
  if (!facilitatorSecret) {
    throw new Error(
      "Missing FACILITATOR_SECRET binding. Run `npm run setup:testnet` locally or configure Worker secret.",
    );
  }

  const cfg = getStellarRuntimeConfig(env);
  const rpcConfig = {
    url: cfg.rpcUrl,
    horizonUrl: cfg.horizonUrl,
  };

  const sponsorSigner = createEd25519Signer(facilitatorSecret, STELLAR_TESTNET_CAIP2);
  const hasDistinctChannel =
    Boolean(env.CHANNEL_SECRET) && env.CHANNEL_SECRET !== facilitatorSecret;
  const channelSigner = hasDistinctChannel
    ? createEd25519Signer(env.CHANNEL_SECRET!, STELLAR_TESTNET_CAIP2)
    : sponsorSigner;

  const stellarFacilitatorScheme = new FacilitatorExactStellarScheme([channelSigner], {
    rpcConfig,
    areFeesSponsored: true,
    maxTransactionFeeStroops: 500_000,
    inclusionFeeStroops: 1_000,
    feeBumpSigner: sponsorSigner,
  });

  const facilitator = new x402Facilitator().register(
    STELLAR_TESTNET_CAIP2,
    stellarFacilitatorScheme,
  );

  const client: FacilitatorClient = {
    verify: (payload: PaymentPayload, requirements: PaymentRequirements): Promise<VerifyResponse> =>
      facilitator.verify(payload, requirements),
    settle: (payload: PaymentPayload, requirements: PaymentRequirements): Promise<SettleResponse> =>
      facilitator.settle(payload, requirements),
    getSupported: (): Promise<SupportedResponse> =>
      Promise.resolve(facilitator.getSupported() as SupportedResponse),
  };

  return {
    facilitator,
    client,
    sponsorPublicKey: sponsorSigner.address,
    channelPublicKey: channelSigner.address,
    feeBumpMode: hasDistinctChannel ? "channel-plus-sponsor" : "single-sponsor",
  };
}

export function getPublicFacilitatorMetadata(env: OrbitEnv) {
  let sponsorPublicKey = env.FACILITATOR_PUBLIC_KEY || null;
  if (!sponsorPublicKey && env.FACILITATOR_SECRET) {
    try {
      sponsorPublicKey = Keypair.fromSecret(env.FACILITATOR_SECRET).publicKey();
    } catch {
      sponsorPublicKey = null;
    }
  }

  let channelPublicKey = env.CHANNEL_PUBLIC_KEY || null;
  if (!channelPublicKey && env.CHANNEL_SECRET) {
    try {
      channelPublicKey = Keypair.fromSecret(env.CHANNEL_SECRET).publicKey();
    } catch {
      channelPublicKey = null;
    }
  }

  return {
    configured: Boolean(env.FACILITATOR_SECRET && env.MERCHANT_PUBLIC_KEY),
    sponsorPublicKey,
    sponsorExplorerUrl: sponsorPublicKey
      ? `${STELLAR_EXPERT_TESTNET_BASE}/account/${sponsorPublicKey}`
      : null,
    channelPublicKey: channelPublicKey || sponsorPublicKey,
    merchantPublicKey: env.MERCHANT_PUBLIC_KEY || null,
    merchantExplorerUrl: env.MERCHANT_PUBLIC_KEY
      ? `${STELLAR_EXPERT_TESTNET_BASE}/account/${env.MERCHANT_PUBLIC_KEY}`
      : null,
    feeBumpSponsored: true,
    agentGasStroops: "0",
  };
}

/**
 * Builds the standard /.well-known/x402 machine-readable discovery manifest.
 */
export function buildX402DiscoveryManifest(baseUrl: string, env: OrbitEnv) {
  const origin = baseUrl.replace(/\/$/, "");
  const cfg = getStellarRuntimeConfig(env);
  const meta = getPublicFacilitatorMetadata(env);

  return {
    x402Version: 2,
    service: {
      name: "Orbit402",
      tagline:
        "Autonomous AI-Agent x402 Micropayment Gateway & Spend-Cap Guardrail on Stellar Testnet (Protocol 30)",
      version: "1.0.0",
      homepage: origin,
    },
    network: {
      caip2: cfg.network,
      rpcUrl: cfg.rpcUrl,
      horizonUrl: cfg.horizonUrl,
      defaultAsset: {
        symbol: "XLM",
        decimals: 7,
        contractId: cfg.xlmSac,
        standard: "SEP-41 Stellar Asset Contract (Native XLM SAC)",
      },
      supportedAssets: [
        { symbol: "XLM", decimals: 7, contractId: cfg.xlmSac },
        { symbol: "USDC", decimals: 7, contractId: cfg.usdcSac },
      ],
    },
    facilitator: {
      embedded: true,
      areFeesSponsored: true,
      feeBumpSponsorship: true,
      agentGasStroops: "0",
      sponsorPublicKey: meta.sponsorPublicKey,
      channelPublicKey: meta.channelPublicKey,
      endpoints: {
        supported: `${origin}/facilitator/supported`,
        verify: `${origin}/facilitator/verify`,
        settle: `${origin}/facilitator/settle`,
      },
    },
    guardrails: {
      spendCapEngine: "deterministic-pre-sign-policy-v1",
      cryptographicAuditHash: "SHA-256",
      sorobanPolicyContractPath: "contracts/budget-policy",
      budgetPolicyContractId: cfg.budgetPolicyContractId,
    },
    resources: TOOL_CATALOG.map((tool) => ({
      id: tool.id,
      name: tool.name,
      method: tool.method,
      url: `${origin}${tool.path}`,
      path: tool.path,
      description: tool.description,
      payment: {
        scheme: "exact",
        network: cfg.network,
        asset: cfg.xlmSac,
        symbol: "XLM",
        amountStroops: tool.priceStroops,
        amountXlm: tool.priceXlm,
        payTo: env.MERCHANT_PUBLIC_KEY || null,
        areFeesSponsored: true,
      },
      inputSchema: tool.inputSchema,
    })),
  };
}
