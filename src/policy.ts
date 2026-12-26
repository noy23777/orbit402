import {
  DEFAULT_XLM_SAC_TESTNET,
  STROOPS_PER_XLM,
  TESTNET_USDC_SAC,
} from "./types.js";

export type PolicyDenialCode =
  | "AGENT_REVOKED"
  | "POLICY_EXPIRED"
  | "ENDPOINT_NOT_ALLOWLISTED"
  | "ASSET_NOT_ALLOWLISTED"
  | "INVALID_AMOUNT"
  | "EXCEEDS_PER_REQUEST_CAP"
  | "EXCEEDS_SESSION_BUDGET";

export interface SpendPolicyConfig {
  agentAddress: string;
  maxPerRequestStroops: bigint;
  sessionBudgetStroops: bigint;
  spentStroops: bigint;
  allowedEndpoints?: string[];
  allowedAssets?: string[];
  revoked?: boolean;
  expiresAtMs?: number;
}

export interface SpendIntent {
  endpoint: string;
  method: string;
  amountStroops: bigint;
  asset: string;
  payTo: string;
  network: string;
  timestampMs?: number;
}

export interface PolicyDecision {
  verdict: "ALLOW" | "DENY";
  code: "APPROVED" | PolicyDenialCode;
  reason: string;
  agentAddress: string;
  endpoint: string;
  requestedStroops: string;
  requestedXlm: string;
  maxPerRequestStroops: string;
  maxPerRequestXlm: string;
  sessionBudgetStroops: string;
  sessionBudgetXlm: string;
  spentBeforeStroops: string;
  spentBeforeXlm: string;
  remainingAfterStroops: string;
  remainingAfterXlm: string;
  utilizationPct: number;
  evaluatedAt: string;
  traceHash: string;
}

/**
 * Exact decimal-to-stroops conversion (7 decimals) without IEEE-754 float drift.
 */
export function xlmToStroops(xlm: number | string): bigint {
  const raw = typeof xlm === "number" ? xlm.toFixed(7) : xlm.trim();
  if (!/^\d+(?:\.\d+)?$/.test(raw)) {
    throw new Error(`Invalid XLM amount: "${xlm}"`);
  }
  const [wholePart, fracPart = ""] = raw.split(".");
  if (fracPart.length > 7) {
    throw new Error(`XLM amount "${xlm}" exceeds Stellar 7-decimal precision`);
  }
  const paddedFrac = fracPart.padEnd(7, "0");
  return BigInt(wholePart) * STROOPS_PER_XLM + BigInt(paddedFrac);
}

/**
 * Exact stroops-to-XLM string conversion preserving up to 7 decimals.
 */
export function stroopsToXlm(stroops: bigint | string): string {
  const value = typeof stroops === "bigint" ? stroops : BigInt(stroops);
  const negative = value < 0n;
  const abs = negative ? -value : value;
  const whole = abs / STROOPS_PER_XLM;
  const frac = (abs % STROOPS_PER_XLM).toString().padStart(7, "0");
  const trimmedFrac = frac.replace(/0+$/, "");
  const formatted = trimmedFrac.length > 0 ? `${whole}.${trimmedFrac}` : `${whole}.00`;
  return negative ? `-${formatted}` : formatted;
}

function matchesAllowlist(endpoint: string, allowlist: string[]): boolean {
  const normalized = endpoint.split("?")[0];
  return allowlist.some((pattern) => {
    if (pattern === "*") return true;
    if (pattern.endsWith("/*")) {
      const prefix = pattern.slice(0, -1);
      return normalized.startsWith(prefix);
    }
    return normalized === pattern;
  });
}

async function sha256Hex(payload: string): Promise<string> {
  const bytes = new TextEncoder().encode(payload);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Evaluates an autonomous AI agent's x402 payment intent against deterministic
 * spend-cap & allowlist guardrails BEFORE any Soroban auth entry is signed.
 */
export async function evaluateSpendPolicy(
  policy: SpendPolicyConfig,
  intent: SpendIntent,
): Promise<PolicyDecision> {
  const nowMs = intent.timestampMs ?? Date.now();
  const evaluatedAt = new Date(nowMs).toISOString();
  const allowedEndpoints = policy.allowedEndpoints ?? ["/api/tools/*"];
  const allowedAssets = policy.allowedAssets ?? [
    DEFAULT_XLM_SAC_TESTNET,
    TESTNET_USDC_SAC,
  ];

  let verdict: "ALLOW" | "DENY" = "ALLOW";
  let code: "APPROVED" | PolicyDenialCode = "APPROVED";
  let reason = `Approved ${stroopsToXlm(intent.amountStroops)} XLM payment for ${intent.endpoint} within policy caps.`;

  if (policy.revoked) {
    verdict = "DENY";
    code = "AGENT_REVOKED";
    reason = `Agent ${policy.agentAddress} has been revoked by policy owner.`;
  } else if (policy.expiresAtMs !== undefined && nowMs > policy.expiresAtMs) {
    verdict = "DENY";
    code = "POLICY_EXPIRED";
    reason = `Agent spend policy expired at ${new Date(policy.expiresAtMs).toISOString()}.`;
  } else if (!matchesAllowlist(intent.endpoint, allowedEndpoints)) {
    verdict = "DENY";
    code = "ENDPOINT_NOT_ALLOWLISTED";
    reason = `Endpoint ${intent.endpoint} is outside allowed list [${allowedEndpoints.join(", ")}].`;
  } else if (!allowedAssets.includes(intent.asset)) {
    verdict = "DENY";
    code = "ASSET_NOT_ALLOWLISTED";
    reason = `Asset contract ${intent.asset} is not in allowed asset contracts.`;
  } else if (intent.amountStroops <= 0n) {
    verdict = "DENY";
    code = "INVALID_AMOUNT";
    reason = `Payment amount must be a positive stroop integer (got ${intent.amountStroops.toString()}).`;
  } else if (intent.amountStroops > policy.maxPerRequestStroops) {
    verdict = "DENY";
    code = "EXCEEDS_PER_REQUEST_CAP";
    reason = `Requested ${stroopsToXlm(intent.amountStroops)} XLM exceeds per-request cap of ${stroopsToXlm(policy.maxPerRequestStroops)} XLM.`;
  } else if (policy.spentStroops + intent.amountStroops > policy.sessionBudgetStroops) {
    const remaining = policy.sessionBudgetStroops - policy.spentStroops;
    verdict = "DENY";
    code = "EXCEEDS_SESSION_BUDGET";
    reason = `Requested ${stroopsToXlm(intent.amountStroops)} XLM exceeds remaining session budget of ${stroopsToXlm(remaining > 0n ? remaining : 0n)} XLM (total cap ${stroopsToXlm(policy.sessionBudgetStroops)} XLM).`;
  }

  const spentAfter =
    verdict === "ALLOW"
      ? policy.spentStroops + intent.amountStroops
      : policy.spentStroops;
  const remainingAfter =
    policy.sessionBudgetStroops > spentAfter
      ? policy.sessionBudgetStroops - spentAfter
      : 0n;
  const utilizationPct =
    policy.sessionBudgetStroops > 0n
      ? Number(((spentAfter * 10_000n) / policy.sessionBudgetStroops)) / 100
      : 100;

  const canonicalTrace = JSON.stringify({
    agentAddress: policy.agentAddress,
    asset: intent.asset,
    code,
    endpoint: intent.endpoint,
    evaluatedAt,
    maxPerRequestStroops: policy.maxPerRequestStroops.toString(),
    method: intent.method,
    network: intent.network,
    payTo: intent.payTo,
    requestedStroops: intent.amountStroops.toString(),
    sessionBudgetStroops: policy.sessionBudgetStroops.toString(),
    spentBeforeStroops: policy.spentStroops.toString(),
    verdict,
  });

  const traceHash = await sha256Hex(canonicalTrace);

  return {
    verdict,
    code,
    reason,
    agentAddress: policy.agentAddress,
    endpoint: intent.endpoint,
    requestedStroops: intent.amountStroops.toString(),
    requestedXlm: stroopsToXlm(intent.amountStroops),
    maxPerRequestStroops: policy.maxPerRequestStroops.toString(),
    maxPerRequestXlm: stroopsToXlm(policy.maxPerRequestStroops),
    sessionBudgetStroops: policy.sessionBudgetStroops.toString(),
    sessionBudgetXlm: stroopsToXlm(policy.sessionBudgetStroops),
    spentBeforeStroops: policy.spentStroops.toString(),
    spentBeforeXlm: stroopsToXlm(policy.spentStroops),
    remainingAfterStroops: remainingAfter.toString(),
    remainingAfterXlm: stroopsToXlm(remainingAfter),
    utilizationPct,
    evaluatedAt,
    traceHash,
  };
}

export interface SettlementRecord {
  endpoint: string;
  amountStroops: string;
  amountXlm: string;
  txHash: string;
  explorerTxUrl: string;
  settledAt: string;
}

/**
 * Stateful per-agent budget tracker used by the MCP server and autonomous CLI agents.
 */
export class AgentBudgetTracker {
  private spentStroops = 0n;
  private revoked = false;
  private readonly history: SettlementRecord[] = [];

  constructor(
    private readonly config: {
      agentAddress: string;
      maxPerRequestStroops: bigint;
      sessionBudgetStroops: bigint;
      allowedEndpoints?: string[];
      allowedAssets?: string[];
      expiresAtMs?: number;
    },
  ) {}

  async check(intent: SpendIntent): Promise<PolicyDecision> {
    return evaluateSpendPolicy(
      {
        ...this.config,
        spentStroops: this.spentStroops,
        revoked: this.revoked,
      },
      intent,
    );
  }

  recordSettlement(record: Omit<SettlementRecord, "settledAt">): void {
    this.spentStroops += BigInt(record.amountStroops);
    this.history.push({
      ...record,
      settledAt: new Date().toISOString(),
    });
  }

  revoke(): void {
    this.revoked = true;
  }

  getSnapshot() {
    const remaining =
      this.config.sessionBudgetStroops > this.spentStroops
        ? this.config.sessionBudgetStroops - this.spentStroops
        : 0n;
    return {
      agentAddress: this.config.agentAddress,
      revoked: this.revoked,
      maxPerRequestStroops: this.config.maxPerRequestStroops.toString(),
      maxPerRequestXlm: stroopsToXlm(this.config.maxPerRequestStroops),
      sessionBudgetStroops: this.config.sessionBudgetStroops.toString(),
      sessionBudgetXlm: stroopsToXlm(this.config.sessionBudgetStroops),
      spentStroops: this.spentStroops.toString(),
      spentXlm: stroopsToXlm(this.spentStroops),
      remainingStroops: remaining.toString(),
      remainingXlm: stroopsToXlm(remaining),
      txCount: this.history.length,
      history: [...this.history],
    };
  }
}
