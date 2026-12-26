export const STELLAR_TESTNET_CAIP2 = "stellar:testnet" as const;
export const DEFAULT_STELLAR_RPC_URL = "https://soroban-testnet.stellar.org";
export const DEFAULT_STELLAR_HORIZON_URL = "https://horizon-testnet.stellar.org";
export const DEFAULT_STELLAR_FRIENDBOT_URL = "https://friendbot.stellar.org";
export const DEFAULT_XLM_SAC_TESTNET =
  "CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC";
export const TESTNET_USDC_SAC =
  "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
export const STELLAR_EXPERT_TESTNET_BASE = "https://stellar.expert/explorer/testnet";
export const STROOPS_PER_XLM = 10_000_000n;

export interface OrbitEnv {
  FACILITATOR_SECRET?: string;
  FACILITATOR_PUBLIC_KEY?: string;
  CHANNEL_SECRET?: string;
  CHANNEL_PUBLIC_KEY?: string;
  MERCHANT_PUBLIC_KEY?: string;
  STELLAR_NETWORK?: string;
  STELLAR_RPC_URL?: string;
  STELLAR_HORIZON_URL?: string;
  STELLAR_FRIENDBOT_URL?: string;
  STELLAR_XLM_SAC?: string;
  BUDGET_POLICY_CONTRACT_ID?: string;
  PUBLIC_BASE_URL?: string;
}

export interface ToolSpec {
  id: "tech-audit" | "extract-table" | "ledger-pulse";
  name: string;
  method: "GET" | "POST";
  path: string;
  priceXlm: string;
  priceStroops: string;
  description: string;
  inputSchema: Record<string, unknown>;
}

export const TOOL_CATALOG: readonly ToolSpec[] = [
  {
    id: "tech-audit",
    name: "Live Web Tech & Tracking Audit",
    method: "POST",
    path: "/api/tools/tech-audit",
    priceXlm: "0.05",
    priceStroops: "500000",
    description:
      "Fetches a live public HTTPS page and inspects web/storefront stack, ad pixels (Meta/TikTok/GA4/GTM), server-side tracking signals, and HTTP security headers.",
    inputSchema: {
      type: "object",
      required: ["url"],
      properties: {
        url: {
          type: "string",
          format: "uri",
          example: "https://stellar.org",
        },
      },
    },
  },
  {
    id: "extract-table",
    name: "Structured Table Extractor (JSON + Markdown + SQL)",
    method: "POST",
    path: "/api/tools/extract-table",
    priceXlm: "0.02",
    priceStroops: "200000",
    description:
      "Parses raw HTML <table> or RFC-4180 CSV into typed JSON rows, GFM Markdown table, and executable SQL DDL/INSERT statements.",
    inputSchema: {
      type: "object",
      required: ["input"],
      properties: {
        input: { type: "string" },
        format: { type: "string", enum: ["auto", "html", "csv"] },
        tableName: { type: "string", example: "extracted_data" },
      },
    },
  },
  {
    id: "ledger-pulse",
    name: "Stellar Protocol 30 (Bell) Ledger Pulse",
    method: "GET",
    path: "/api/tools/ledger-pulse",
    priceXlm: "0.01",
    priceStroops: "100000",
    description:
      "Queries live Stellar Testnet Protocol 30 Soroban RPC and Horizon for latest ledger sequence, CAP-0088 millisecond close cadence, and Soroban resource fee percentiles.",
    inputSchema: {
      type: "object",
      properties: {},
    },
  },
] as const;

export function getStellarRuntimeConfig(env: OrbitEnv) {
  return {
    network: STELLAR_TESTNET_CAIP2,
    rpcUrl: env.STELLAR_RPC_URL || DEFAULT_STELLAR_RPC_URL,
    horizonUrl: env.STELLAR_HORIZON_URL || DEFAULT_STELLAR_HORIZON_URL,
    friendbotUrl: env.STELLAR_FRIENDBOT_URL || DEFAULT_STELLAR_FRIENDBOT_URL,
    xlmSac: env.STELLAR_XLM_SAC || DEFAULT_XLM_SAC_TESTNET,
    usdcSac: TESTNET_USDC_SAC,
    budgetPolicyContractId: env.BUDGET_POLICY_CONTRACT_ID || null,
  };
}
