import { build } from "esbuild";
import { readFileSync } from "node:fs";
import { builtinModules } from "node:module";

const NODE_BUILTINS = new Set(
  builtinModules.map((m) => (m.startsWith("node:") ? m.slice(5) : m)),
);

const cloudflareNodeCompatPlugin = {
  name: "cloudflare-node-compat",
  setup(b) {
    // Rewrite bare Node built-in specifiers (e.g. "url") to "node:url" and mark external
    // so Cloudflare Workers `nodejs_compat` resolves them natively with zero polyfill bloat.
    b.onResolve({ filter: /^[^./]/ }, (args) => {
      if (args.path.startsWith("node:")) {
        return { path: args.path, external: true };
      }
      const root = args.path.split("/")[0];
      if (NODE_BUILTINS.has(args.path) || NODE_BUILTINS.has(root)) {
        return { path: `node:${args.path}`, external: true };
      }
      return null;
    });
  },
};

async function main() {
  const result = await build({
    entryPoints: ["src/index.ts"],
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    conditions: ["workerd", "worker", "browser", "module", "import"],
    mainFields: ["browser", "module", "main"],
    outfile: "dist/worker.js",
    minify: true,
    sourcemap: true,
    metafile: true,
    plugins: [cloudflareNodeCompatPlugin],
    define: {
      "process.env.NODE_ENV": '"production"',
    },
    banner: {
      js: 'import { Buffer as __OrbitBuffer } from "node:buffer"; globalThis.Buffer ??= __OrbitBuffer;',
    },
  });

  const code = readFileSync("dist/worker.js", "utf8");
  const imports = [...code.matchAll(/from\s+["'](node:[^"']+)["']/g)].map((m) => m[1]);
  const uniqueImports = [...new Set(imports)].sort();
  const sizeKb = (Buffer.byteLength(code, "utf8") / 1024).toFixed(1);

  console.log(`[build-worker] Built dist/worker.js (${sizeKb} KB)`);
  console.log(`[build-worker] External node:* imports: ${uniqueImports.join(", ") || "(none)"}`);

  if (result.warnings.length > 0) {
    console.warn("[build-worker] Warnings:", result.warnings.length);
  }
}

main().catch((err) => {
  console.error("[build-worker] Build failed:", err);
  process.exit(1);
});
