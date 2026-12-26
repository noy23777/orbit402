import { Hono } from "hono";
import { cors } from "hono/cors";
import {
  paymentMiddleware,
  x402ResourceServer,
  type PaymentPayload,
  type PaymentRequirements,
} from "@x402/hono";
import type { RoutesConfig } from "@x402/core/server";
import { ExactStellarScheme as ServerExactStellarScheme } from "@x402/stellar/exact/server";
import {
  buildX402DiscoveryManifest,
  createEmbeddedFacilitator,
  getPublicFacilitatorMetadata,
} from "./facilitator.js";
import { xlmToStroops } from "./policy.js";
import {
  executeRealX402Settlement,
  fetchLedgerPulse,
  provisionTestnetAgent,
} from "./stellar.js";
import { runLiveTechAudit, runTableExtraction } from "./tools.js";
import {
  STELLAR_TESTNET_CAIP2,
  TOOL_CATALOG,
  getStellarRuntimeConfig,
  type OrbitEnv,
} from "./types.js";
import { renderSandboxHtml } from "./ui.js";

function resolvePublicOrigin(reqUrl: string, env: OrbitEnv): string {
  if (env.PUBLIC_BASE_URL) {
    return env.PUBLIC_BASE_URL.replace(/\/$/, "");
  }
  const url = new URL(reqUrl);
  return url.origin;
}

function buildToolRoutesConfig(env: OrbitEnv): RoutesConfig {
  const merchant = env.MERCHANT_PUBLIC_KEY;
  if (!merchant) {
    throw new Error("Missing MERCHANT_PUBLIC_KEY binding.");
  }
  const cfg = getStellarRuntimeConfig(env);
  const routes: RoutesConfig = {};

  for (const tool of TOOL_CATALOG) {
    routes[`${tool.method} ${tool.path}`] = {
      accepts: {
        scheme: "exact",
        network: STELLAR_TESTNET_CAIP2,
        payTo: merchant,
        price: {
          amount: tool.priceStroops,
          asset: cfg.xlmSac,
          extra: {
            symbol: "XLM",
            decimals: 7,
          },
        },
        maxTimeoutSeconds: 60,
      },
      description: tool.description,
      mimeType: "application/json",
    };
  }
  return routes;
}

export function createOrbitApp() {
  const app = new Hono<{ Bindings: OrbitEnv }>();

  app.use(
    "*",
    cors({
      origin: "*",
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: [
        "Content-Type",
        "Accept",
        "PAYMENT-SIGNATURE",
        "X-PAYMENT",
      ],
      exposeHeaders: ["PAYMENT-REQUIRED", "PAYMENT-RESPONSE"],
    }),
  );

  // Structured observability logging (Workers Logs best practice)
  app.use("*", async (c, next) => {
    const startedAt = Date.now();
    await next();
    console.log(
      JSON.stringify({
        service: "orbit402",
        method: c.req.method,
        path: c.req.path,
        status: c.res.status,
        durationMs: Date.now() - startedAt,
      }),
    );
  });

  // 1. Judge Interactive Sandbox UI
  app.get("/", (c) => {
    const origin = resolvePublicOrigin(c.req.url, c.env);
    return c.html(renderSandboxHtml(origin));
  });

  // 2. Health check (never leaks secrets)
  app.get("/health", (c) => {
    const cfg = getStellarRuntimeConfig(c.env);
    const meta = getPublicFacilitatorMetadata(c.env);
    return c.json({
      ok: true,
      service: "orbit402",
      version: "1.0.0",
      network: cfg.network,
      xlmSac: cfg.xlmSac,
      configured: meta.configured,
      sponsorPublicKey: meta.sponsorPublicKey,
      merchantPublicKey: meta.merchantPublicKey,
      timestamp: new Date().toISOString(),
    });
  });

  // 3. Standard x402 Discovery Manifest
  app.get("/.well-known/x402", (c) => {
    const origin = resolvePublicOrigin(c.req.url, c.env);
    return c.json(buildX402DiscoveryManifest(origin, c.env));
  });

  // 4. Public Protocol 30 Status Strip Endpoint (for UI header)
  app.get("/api/public/pulse", async (c) => {
    try {
      const pulse = await fetchLedgerPulse(c.env);
      const facilitator = getPublicFacilitatorMetadata(c.env);
      return c.json({ ok: true, pulse, facilitator });
    } catch (err) {
      return c.json(
        {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
          facilitator: getPublicFacilitatorMetadata(c.env),
        },
        502,
      );
    }
  });

  // 5. Embedded Fee-Bump Facilitator HTTP API
  app.get("/facilitator/supported", (c) => {
    try {
      const { facilitator, feeBumpMode, sponsorPublicKey, channelPublicKey } =
        createEmbeddedFacilitator(c.env);
      return c.json({
        ...facilitator.getSupported(),
        orbit402: {
          feeBumpMode,
          sponsorPublicKey,
          channelPublicKey,
          agentGasStroops: "0",
        },
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : String(err) },
        503,
      );
    }
  });

  app.post("/facilitator/verify", async (c) => {
    try {
      const body = (await c.req.json()) as {
        paymentPayload?: PaymentPayload;
        paymentRequirements?: PaymentRequirements;
      };
      if (!body.paymentPayload || !body.paymentRequirements) {
        return c.json(
          {
            isValid: false,
            invalidReason: "missing_payload_or_requirements",
          },
          400,
        );
      }
      const { facilitator } = createEmbeddedFacilitator(c.env);
      const result = await facilitator.verify(
        body.paymentPayload,
        body.paymentRequirements,
      );
      return c.json(result);
    } catch (err) {
      return c.json(
        {
          isValid: false,
          invalidReason: "facilitator_verify_error",
          invalidMessage: err instanceof Error ? err.message : String(err),
        },
        500,
      );
    }
  });

  app.post("/facilitator/settle", async (c) => {
    try {
      const body = (await c.req.json()) as {
        paymentPayload?: PaymentPayload;
        paymentRequirements?: PaymentRequirements;
      };
      if (!body.paymentPayload || !body.paymentRequirements) {
        return c.json(
          {
            success: false,
            transaction: "",
            network: STELLAR_TESTNET_CAIP2,
            errorReason: "missing_payload_or_requirements",
          },
          400,
        );
      }
      const { facilitator } = createEmbeddedFacilitator(c.env);
      const result = await facilitator.settle(
        body.paymentPayload,
        body.paymentRequirements,
      );
      return c.json(result);
    } catch (err) {
      return c.json(
        {
          success: false,
          transaction: "",
          network: STELLAR_TESTNET_CAIP2,
          errorReason: "facilitator_settle_error",
          errorMessage: err instanceof Error ? err.message : String(err),
        },
        500,
      );
    }
  });

  // 6. Sandbox Orchestration Endpoints (real Testnet Friendbot + real x402 flow)
  app.post("/api/sandbox/provision", async (c) => {
    try {
      const provisioned = await provisionTestnetAgent(c.env);
      return c.json(provisioned);
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : String(err) },
        502,
      );
    }
  });

  app.post("/api/sandbox/execute", async (c) => {
    try {
      const payload = (await c.req.json()) as {
        toolId?: string;
        body?: unknown;
        agentSecret?: string;
        maxPerRequestXlm?: string | number;
        sessionBudgetXlm?: string | number;
        spentStroops?: string;
        allowedEndpoints?: string[];
      };

      const tool = TOOL_CATALOG.find((t) => t.id === payload.toolId);
      if (!tool) {
        return c.json({ ok: false, error: `Unknown toolId "${payload.toolId}"` }, 400);
      }
      if (!payload.agentSecret || !payload.agentSecret.startsWith("S")) {
        return c.json(
          { ok: false, error: "Valid ephemeral Testnet agentSecret (S...) is required." },
          400,
        );
      }

      const maxPerRequestStroops = xlmToStroops(payload.maxPerRequestXlm ?? "0.05");
      const sessionBudgetStroops = xlmToStroops(payload.sessionBudgetXlm ?? "0.10");
      const spentStroops = BigInt(payload.spentStroops || "0");
      const origin = new URL(c.req.url).origin;

      // Dispatch directly into this Worker's Hono router (avoids Workers self-fetch loopback)
      const result = await executeRealX402Settlement({
        dispatch: (req) => Promise.resolve(app.fetch(req, c.env)),
        baseUrl: origin,
        toolPath: tool.path,
        method: tool.method,
        body: payload.body,
        agentSecret: payload.agentSecret,
        policy: {
          maxPerRequestStroops,
          sessionBudgetStroops,
          spentStroops,
          allowedEndpoints: payload.allowedEndpoints ?? ["/api/tools/*"],
        },
        env: c.env,
      });

      return c.json(result, result.ok || result.blockedByPolicy ? 200 : 502);
    } catch (err) {
      return c.json(
        {
          ok: false,
          blockedByPolicy: false,
          steps: [],
          error: err instanceof Error ? err.message : String(err),
        },
        400,
      );
    }
  });

  // 7. x402 Payment Guardrail Middleware on all /api/tools/* routes
  app.use("/api/tools/*", async (c, next) => {
    if (!c.env.FACILITATOR_SECRET || !c.env.MERCHANT_PUBLIC_KEY) {
      return c.json(
        {
          error:
            "Orbit402 x402 gateway is not configured (missing FACILITATOR_SECRET or MERCHANT_PUBLIC_KEY).",
        },
        503,
      );
    }

    const { client: facilitatorClient } = createEmbeddedFacilitator(c.env);
    const routes = buildToolRoutesConfig(c.env);
    const resourceServer = new x402ResourceServer(facilitatorClient).register(
      STELLAR_TESTNET_CAIP2,
      new ServerExactStellarScheme(),
    );

    const mw = paymentMiddleware(routes, resourceServer);
    return mw(c, next);
  });

  // 8. Paid Tool #1 (0.05 XLM): Live URL Tech Stack, Pixels & Security Headers Audit
  app.post("/api/tools/tech-audit", async (c) => {
    try {
      const body = (await c.req.json()) as { url?: string };
      if (!body.url || typeof body.url !== "string") {
        return c.json({ error: "Missing required JSON field: url" }, 400);
      }
      const audit = await runLiveTechAudit(body.url);
      return c.json({
        tool: "tech-audit",
        paidPriceXlm: "0.05",
        audit,
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : String(err) },
        400,
      );
    }
  });

  // 9. Paid Tool #2 (0.02 XLM): Structured HTML Table / CSV Extractor
  app.post("/api/tools/extract-table", async (c) => {
    try {
      const body = (await c.req.json()) as {
        input?: string;
        format?: "auto" | "html" | "csv";
        tableName?: string;
      };
      if (!body.input || typeof body.input !== "string") {
        return c.json({ error: "Missing required JSON field: input" }, 400);
      }
      const extracted = runTableExtraction({
        input: body.input,
        format: body.format,
        tableName: body.tableName,
      });
      return c.json({
        tool: "extract-table",
        paidPriceXlm: "0.02",
        extracted,
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : String(err) },
        400,
      );
    }
  });

  // 10. Paid Tool #3 (0.01 XLM): Live Stellar Protocol 30 ("Bell") Ledger Pulse
  app.get("/api/tools/ledger-pulse", async (c) => {
    const pulse = await fetchLedgerPulse(c.env);
    return c.json({
      tool: "ledger-pulse",
      paidPriceXlm: "0.01",
      pulse,
    });
  });

  return app;
}

export const app = createOrbitApp();
export default app;
