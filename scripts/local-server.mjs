import { createServer } from "node:http";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

async function main() {
  const workerPath = resolve(process.cwd(), "dist/worker.js");
  if (!existsSync(workerPath)) {
    console.error("[local-server] dist/worker.js not found. Run `npm run build` first.");
    process.exit(1);
  }

  const workerMod = await import(pathToFileURL(workerPath).href);
  const app = workerMod.default;
  const port = Number(process.env.PORT || 8787);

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
    BUDGET_POLICY_CONTRACT_ID: process.env.BUDGET_POLICY_CONTRACT_ID || "",
    PUBLIC_BASE_URL: process.env.PUBLIC_BASE_URL || `http://127.0.0.1:${port}`,
  };

  const server = createServer(async (req, res) => {
    try {
      const origin = `http://127.0.0.1:${port}`;
      const url = new URL(req.url || "/", origin);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const body =
        req.method && !["GET", "HEAD"].includes(req.method) && chunks.length > 0
          ? Buffer.concat(chunks)
          : undefined;

      const headers = new Headers();
      for (const [key, val] of Object.entries(req.headers)) {
        if (Array.isArray(val)) headers.set(key, val.join(", "));
        else if (val !== undefined) headers.set(key, val);
      }

      const webReq = new Request(url.toString(), {
        method: req.method,
        headers,
        body,
      });

      const webRes = await app.fetch(webReq, env);
      res.statusCode = webRes.status;
      webRes.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
    } catch (err) {
      res.statusCode = 500;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }));
    }
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`[orbit402] Local Worker running at http://127.0.0.1:${port}`);
    console.log(`[orbit402] Discovery manifest: http://127.0.0.1:${port}/.well-known/x402`);
  });
}

main();
