export interface TechAuditResult {
  targetUrl: string;
  finalUrl: string;
  httpStatus: number;
  responseTimeMs: number;
  title: string | null;
  metaDescription: string | null;
  serverHeader: string | null;
  techStack: string[];
  adPixels: Array<{ name: string; ids: string[] }>;
  serverSideTrackingSignals: string[];
  securityHeaders: {
    score: number;
    present: Record<string, string>;
    missing: string[];
  };
  auditedAt: string;
}

export interface TableExtractResult {
  detectedFormat: "html" | "csv";
  tableName: string;
  columns: Array<{ name: string; inferredType: "integer" | "number" | "boolean" | "text" }>;
  rowCount: number;
  rows: Array<Record<string, string | number | boolean | null>>;
  markdown: string;
  sql: string;
}

const MAX_AUDIT_HTML_BYTES = 512 * 1024;
const AUDIT_TIMEOUT_MS = 8_000;

function isBlockedHostname(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }

  // Block RFC1918 / link-local / CGNAT IPv4 ranges
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }

  return false;
}

export function validateAuditUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("Invalid URL format. Provide a full public https:// URL.");
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    throw new Error("Only http:// and https:// URLs are supported.");
  }
  if (isBlockedHostname(parsed.hostname)) {
    throw new Error("Private, loopback, or link-local hosts are blocked for security.");
  }
  return parsed;
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    return "";
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      const remaining = maxBytes - total;
      if (value.byteLength > remaining) {
        chunks.push(value.subarray(0, remaining));
        total += remaining;
        break;
      }
      chunks.push(value);
      total += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => undefined);
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, num: string) => String.fromCharCode(Number(num)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
}

function uniqueMatches(html: string, regex: RegExp): string[] {
  const found = new Set<string>();
  for (const match of html.matchAll(regex)) {
    if (match[1]) found.add(match[1]);
  }
  return [...found];
}

export function analyzeHtmlSnapshot(params: {
  targetUrl: string;
  finalUrl: string;
  httpStatus: number;
  responseTimeMs: number;
  headers: Headers;
  html: string;
}): TechAuditResult {
  const { targetUrl, finalUrl, httpStatus, responseTimeMs, headers, html } = params;
  const lower = html.toLowerCase();

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch
    ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, " ").trim())
    : null;

  const descMatch =
    html.match(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
    ) ||
    html.match(
      /<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i,
    );
  const metaDescription = descMatch ? decodeHtmlEntities(descMatch[1].trim()) : null;

  const techStack = new Set<string>();
  const serverHeader = headers.get("server");
  const poweredBy = headers.get("x-powered-by") || "";

  if (headers.get("cf-ray") || (serverHeader && /cloudflare/i.test(serverHeader))) {
    techStack.add("Cloudflare Edge");
  }
  if (headers.get("x-vercel-id") || /vercel/i.test(serverHeader || "")) {
    techStack.add("Vercel");
  }
  if (headers.get("x-shopify-stage") || /cdn\.shopify\.com|shopify\.theme/i.test(html)) {
    techStack.add("Shopify");
  }
  if (/woocommerce|wc-blocks/i.test(html)) techStack.add("WooCommerce");
  if (/wp-content\/|wp-includes\//i.test(html)) techStack.add("WordPress");
  if (/__next_data__|_next\/static/i.test(html) || /next\.js/i.test(poweredBy)) {
    techStack.add("Next.js");
  }
  if (/__nuxt|_nuxt\//i.test(html)) techStack.add("Nuxt");
  if (/astro-island|generator["'][^>]*astro/i.test(html)) techStack.add("Astro");
  if (/webflow\.com|data-wf-site/i.test(html)) techStack.add("Webflow");
  if (/react-dom|data-reactroot|__react/i.test(lower)) techStack.add("React");
  if (/tailwindcss|--tw-ring/i.test(html)) techStack.add("Tailwind CSS");
  if (/js\.stripe\.com/i.test(html)) techStack.add("Stripe");
  if (/static\.klaviyo\.com/i.test(html)) techStack.add("Klaviyo");
  if (/widget\.intercom\.io/i.test(html)) techStack.add("Intercom");
  if (/js\.hs-scripts\.com|hubspot/i.test(html)) techStack.add("HubSpot");
  if (/stellar\.org|soroban|horizon/i.test(lower)) techStack.add("Stellar Ecosystem");

  const adPixels: Array<{ name: string; ids: string[] }> = [];
  const gtmIds = uniqueMatches(html, /\b(GTM-[A-Z0-9]{5,10})\b/g);
  if (gtmIds.length > 0 || /googletagmanager\.com\/gtm\.js/i.test(html)) {
    adPixels.push({ name: "Google Tag Manager", ids: gtmIds });
  }
  const ga4Ids = uniqueMatches(html, /\b(G-[A-Z0-9]{6,12})\b/g);
  if (ga4Ids.length > 0 || /googletagmanager\.com\/gtag\/js/i.test(html)) {
    adPixels.push({ name: "Google Analytics 4", ids: ga4Ids });
  }
  const gAdsIds = uniqueMatches(html, /\b(AW-\d{7,12})\b/g);
  if (gAdsIds.length > 0) {
    adPixels.push({ name: "Google Ads Conversion", ids: gAdsIds });
  }
  const metaIds = uniqueMatches(html, /fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/gi);
  if (metaIds.length > 0 || /connect\.facebook\.net\/[^"']*fbevents\.js/i.test(html)) {
    adPixels.push({ name: "Meta Pixel", ids: metaIds });
  }
  const tiktokIds = uniqueMatches(html, /ttq\.load\(\s*['"]([A-Z0-9]{10,24})['"]/gi);
  if (tiktokIds.length > 0 || /analytics\.tiktok\.com/i.test(html)) {
    adPixels.push({ name: "TikTok Pixel", ids: tiktokIds });
  }
  if (/snap\.licdn\.com\/li\.lms-analytics/i.test(html)) {
    adPixels.push({ name: "LinkedIn Insight Tag", ids: [] });
  }
  if (/cdn\.segment\.com\/analytics\.js/i.test(html)) {
    adPixels.push({ name: "Segment Analytics", ids: [] });
  }
  if (/posthog\.com|posthog\.init/i.test(html)) {
    adPixels.push({ name: "PostHog", ids: [] });
  }
  if (/plausible\.io\/js/i.test(html)) {
    adPixels.push({ name: "Plausible Analytics", ids: [] });
  }

  const serverSideTrackingSignals: string[] = [];
  if (/cdn-cgi\/zaraz/i.test(html)) {
    serverSideTrackingSignals.push("Cloudflare Zaraz Edge Tagging");
  }
  if (/transport_url|server_container_url|sgtm\./i.test(html)) {
    serverSideTrackingSignals.push("Server-Side GTM (sGTM) Transport");
  }
  if (/\/_vercel\/insights|\/_vercel\/speed-insights/i.test(html)) {
    serverSideTrackingSignals.push("Vercel First-Party Edge Analytics");
  }
  if (/stape\.io|elevar|conversions_api|capi/i.test(html)) {
    serverSideTrackingSignals.push("Conversions API / Server Relay");
  }

  const securityChecks: Array<{ header: string; weight: number }> = [
    { header: "strict-transport-security", weight: 25 },
    { header: "content-security-policy", weight: 25 },
    { header: "x-content-type-options", weight: 15 },
    { header: "x-frame-options", weight: 15 },
    { header: "referrer-policy", weight: 10 },
    { header: "permissions-policy", weight: 10 },
  ];

  const present: Record<string, string> = {};
  const missing: string[] = [];
  let score = 0;

  for (const check of securityChecks) {
    const val = headers.get(check.header);
    if (val) {
      present[check.header] = val.length > 180 ? `${val.slice(0, 177)}...` : val;
      score += check.weight;
    } else {
      missing.push(check.header);
    }
  }

  return {
    targetUrl,
    finalUrl,
    httpStatus,
    responseTimeMs,
    title,
    metaDescription,
    serverHeader,
    techStack: [...techStack],
    adPixels,
    serverSideTrackingSignals,
    securityHeaders: {
      score,
      present,
      missing,
    },
    auditedAt: new Date().toISOString(),
  };
}

/**
 * Paid Tool #1 (0.05 XLM): Live URL Tech Stack, Pixel & Security Header Audit.
 */
export async function runLiveTechAudit(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch,
): Promise<TechAuditResult> {
  const parsed = validateAuditUrl(rawUrl);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AUDIT_TIMEOUT_MS);
  const startedAt = Date.now();

  try {
    const response = await fetchImpl(parsed.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "User-Agent": "Orbit402-AuditAgent/1.0 (+https://stellar.org)",
        Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
      },
    });
    const html = await readBoundedText(response, MAX_AUDIT_HTML_BYTES);
    const responseTimeMs = Date.now() - startedAt;

    return analyzeHtmlSnapshot({
      targetUrl: parsed.toString(),
      finalUrl: response.url || parsed.toString(),
      httpStatus: response.status,
      responseTimeMs,
      headers: response.headers,
      html,
    });
  } finally {
    clearTimeout(timeout);
  }
}

function stripTags(htmlFragment: string): string {
  return decodeHtmlEntities(
    htmlFragment
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim(),
  );
}

function parseHtmlTable(input: string): string[][] {
  const tableMatch = input.match(/<table[\s\S]*?<\/table>/i);
  const tableHtml = tableMatch ? tableMatch[0] : input;
  const rows: string[][] = [];

  for (const rowMatch of tableHtml.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)) {
      cells.push(stripTags(cellMatch[1]));
    }
    if (cells.length > 0) {
      rows.push(cells);
    }
  }
  return rows;
}

function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  const text = input.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  const firstLine = text.split("\n")[0] || "";
  const delimiter =
    firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\n") {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell.length > 0)) {
    rows.push(row);
  }
  return rows;
}

function sanitizeIdentifier(raw: string, fallback: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "");
  if (!cleaned) return fallback;
  return /^\d/.test(cleaned) ? `col_${cleaned}` : cleaned;
}

function inferCellType(value: string): "integer" | "number" | "boolean" | "text" | "null" {
  if (value === "" || /^(null|na|n\/a|none)$/i.test(value)) return "null";
  if (/^(true|false)$/i.test(value)) return "boolean";
  if (/^-?\d+$/.test(value)) return "integer";
  if (/^-?\d+\.\d+$/.test(value)) return "number";
  return "text";
}

function coerceValue(
  value: string,
  colType: "integer" | "number" | "boolean" | "text",
): string | number | boolean | null {
  if (value === "" || /^(null|na|n\/a|none)$/i.test(value)) return null;
  if (colType === "boolean") return value.toLowerCase() === "true";
  if (colType === "integer") return Number.parseInt(value, 10);
  if (colType === "number") return Number.parseFloat(value);
  return value;
}

function sqlType(colType: "integer" | "number" | "boolean" | "text"): string {
  switch (colType) {
    case "integer":
      return "INTEGER";
    case "number":
      return "REAL";
    case "boolean":
      return "BOOLEAN";
    default:
      return "TEXT";
  }
}

function sqlLiteral(value: string | number | boolean | null): string {
  if (value === null) return "NULL";
  if (typeof value === "number") return String(value);
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  return `'${value.replace(/'/g, "''")}'`;
}

/**
 * Paid Tool #2 (0.02 XLM): Deterministic HTML Table & CSV Extractor -> JSON + Markdown + SQL.
 */
export function runTableExtraction(params: {
  input: string;
  format?: "auto" | "html" | "csv";
  tableName?: string;
}): TableExtractResult {
  const rawInput = (params.input || "").trim();
  if (!rawInput) {
    throw new Error("Input HTML table or CSV text is required.");
  }

  const detectedFormat: "html" | "csv" =
    params.format === "html" || params.format === "csv"
      ? params.format
      : /<(?:table|tr|td|th)\b/i.test(rawInput)
        ? "html"
        : "csv";

  const matrix =
    detectedFormat === "html" ? parseHtmlTable(rawInput) : parseCsvRows(rawInput);

  if (matrix.length < 2) {
    throw new Error(
      `Expected at least 1 header row and 1 data row in ${detectedFormat.toUpperCase()} input.`,
    );
  }

  const headerRow = matrix[0];
  const dataRows = matrix.slice(1);
  const usedNames = new Map<string, number>();

  const columnNames = headerRow.map((h, idx) => {
    const base = sanitizeIdentifier(h, `column_${idx + 1}`);
    const count = usedNames.get(base) ?? 0;
    usedNames.set(base, count + 1);
    return count === 0 ? base : `${base}_${count + 1}`;
  });

  const inferredColumns = columnNames.map((name, colIdx) => {
    const types = new Set<string>();
    for (const row of dataRows) {
      const t = inferCellType(row[colIdx] ?? "");
      if (t !== "null") types.add(t);
    }
    let inferredType: "integer" | "number" | "boolean" | "text" = "text";
    if (types.size === 1) {
      const only = [...types][0];
      if (only === "integer" || only === "number" || only === "boolean") {
        inferredType = only;
      }
    } else if (types.size === 2 && types.has("integer") && types.has("number")) {
      inferredType = "number";
    }
    return { name, inferredType };
  });

  const rows = dataRows.map((rawRow) => {
    const record: Record<string, string | number | boolean | null> = {};
    inferredColumns.forEach((col, idx) => {
      record[col.name] = coerceValue(rawRow[idx] ?? "", col.inferredType);
    });
    return record;
  });

  const tableName = sanitizeIdentifier(params.tableName || "extracted_data", "extracted_data");

  const escapeMd = (v: string) => v.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const mdHeader = `| ${inferredColumns.map((c) => escapeMd(c.name)).join(" | ")} |`;
  const mdSep = `| ${inferredColumns.map(() => "---").join(" | ")} |`;
  const mdRows = rows.map(
    (r) =>
      `| ${inferredColumns
        .map((c) => escapeMd(r[c.name] === null ? "" : String(r[c.name])))
        .join(" | ")} |`,
  );
  const markdown = [mdHeader, mdSep, ...mdRows].join("\n");

  const ddl = `CREATE TABLE ${tableName} (\n${inferredColumns
    .map((c) => `  ${c.name} ${sqlType(c.inferredType)}`)
    .join(",\n")}\n);`;
  const colList = inferredColumns.map((c) => c.name).join(", ");
  const inserts = rows.map(
    (r) =>
      `INSERT INTO ${tableName} (${colList}) VALUES (${inferredColumns
        .map((c) => sqlLiteral(r[c.name]))
        .join(", ")});`,
  );
  const sql = [ddl, ...inserts].join("\n");

  return {
    detectedFormat,
    tableName,
    columns: inferredColumns,
    rowCount: rows.length,
    rows,
    markdown,
    sql,
  };
}
