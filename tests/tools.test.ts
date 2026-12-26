import { describe, expect, it } from "vitest";
import {
  analyzeHtmlSnapshot,
  runTableExtraction,
  validateAuditUrl,
} from "../src/tools.js";

describe("Orbit402 Paid Tool #1: Tech & Pixel Audit", () => {
  it("blocks private, loopback, and non-HTTP URLs (SSRF protection)", () => {
    expect(() => validateAuditUrl("http://127.0.0.1:8787")).toThrow();
    expect(() => validateAuditUrl("http://localhost/admin")).toThrow();
    expect(() => validateAuditUrl("http://169.254.169.254/latest/meta-data")).toThrow();
    expect(() => validateAuditUrl("http://10.0.0.1/internal")).toThrow();
    expect(() => validateAuditUrl("file:///etc/passwd")).toThrow();
    expect(validateAuditUrl("https://stellar.org").hostname).toBe("stellar.org");
  });

  it("extracts storefront stack, ad pixels, server-side signals, and security header score", () => {
    const headers = new Headers({
      server: "cloudflare",
      "cf-ray": "9123456789abc-SJC",
      "strict-transport-security": "max-age=31536000; includeSubDomains",
      "content-security-policy": "default-src 'self'",
      "x-content-type-options": "nosniff",
    });

    const html = `
      <html>
        <head>
          <title>Stellar Store &amp; Telemetry</title>
          <meta name="description" content="Demo storefront" />
          <script src="https://cdn.shopify.com/s/files/1/app.js"></script>
          <script>
            fbq('init', '123456789012345');
            ttq.load('CABCDEF1234567890');
            gtag('config', 'G-STELLAR99');
            // GTM-ABCD123 and transport_url: "https://sgtm.example.com"
          </script>
        </head>
        <body><script src="/cdn-cgi/zaraz/i.js"></script></body>
      </html>
    `;

    const result = analyzeHtmlSnapshot({
      targetUrl: "https://example.com",
      finalUrl: "https://example.com/",
      httpStatus: 200,
      responseTimeMs: 42,
      headers,
      html,
    });

    expect(result.title).toBe("Stellar Store & Telemetry");
    expect(result.techStack).toContain("Cloudflare Edge");
    expect(result.techStack).toContain("Shopify");
    expect(result.adPixels.map((p) => p.name)).toEqual(
      expect.arrayContaining([
        "Google Tag Manager",
        "Google Analytics 4",
        "Meta Pixel",
        "TikTok Pixel",
      ]),
    );
    expect(result.serverSideTrackingSignals).toEqual(
      expect.arrayContaining([
        "Cloudflare Zaraz Edge Tagging",
        "Server-Side GTM (sGTM) Transport",
      ]),
    );
    expect(result.securityHeaders.score).toBe(65);
    expect(result.securityHeaders.missing).toContain("x-frame-options");
  });
});

describe("Orbit402 Paid Tool #2: HTML & CSV Table Extractor", () => {
  it("parses HTML tables into typed JSON, GFM Markdown, and escaped SQL", () => {
    const html = `
      <table>
        <thead><tr><th>Tool Name</th><th>Price XLM</th><th>Sponsored</th></tr></thead>
        <tbody>
          <tr><td>Tech's Audit</td><td>0.05</td><td>true</td></tr>
          <tr><td>Ledger Pulse</td><td>0.01</td><td>true</td></tr>
        </tbody>
      </table>
    `;

    const res = runTableExtraction({ input: html, tableName: "x402_tools" });
    expect(res.detectedFormat).toBe("html");
    expect(res.rowCount).toBe(2);
    expect(res.columns).toEqual([
      { name: "tool_name", inferredType: "text" },
      { name: "price_xlm", inferredType: "number" },
      { name: "sponsored", inferredType: "boolean" },
    ]);
    expect(res.rows[0]).toEqual({
      tool_name: "Tech's Audit",
      price_xlm: 0.05,
      sponsored: true,
    });
    expect(res.markdown).toContain("| tool_name | price_xlm | sponsored |");
    expect(res.sql).toContain("CREATE TABLE x402_tools");
    expect(res.sql).toContain("'Tech''s Audit'");
  });

  it("parses RFC-4180 CSV with quoted commas and integer/null coercion", () => {
    const csv = `Agent,Tx Count,Note\n"Orbit, Alpha",3,active\n"Orbit Beta",0,null`;
    const res = runTableExtraction({ input: csv, format: "csv", tableName: "agents" });

    expect(res.detectedFormat).toBe("csv");
    expect(res.rowCount).toBe(2);
    expect(res.columns[1]).toEqual({ name: "tx_count", inferredType: "integer" });
    expect(res.rows[0].agent).toBe("Orbit, Alpha");
    expect(res.rows[1].note).toBeNull();
    expect(res.sql).toContain("NULL");
  });
});
