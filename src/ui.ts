import { TOOL_CATALOG } from "./types.js";

export function renderSandboxHtml(origin: string): string {
  const safeOrigin = origin.replace(/\/$/, "");
  const toolsJson = JSON.stringify(TOOL_CATALOG);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Orbit402 — Autonomous AI-Agent x402 Gateway on Stellar Protocol 30</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&family=Syne:wght@600;700;800&display=swap" rel="stylesheet" />
  <style>
    :root {
      --bg: #06090f;
      --surface: #0b111c;
      --surface-2: #101929;
      --border: #1d2a3d;
      --border-strong: #2b3f5c;
      --text: #e6edf7;
      --muted: #8b9bb4;
      --cyan: #38bdf8;
      --cyan-dim: rgba(56, 189, 248, 0.14);
      --emerald: #10b981;
      --emerald-dim: rgba(16, 185, 129, 0.14);
      --amber: #f59e0b;
      --amber-dim: rgba(245, 158, 11, 0.15);
      --rose: #f43f5e;
      --rose-dim: rgba(244, 63, 94, 0.15);
      --radius: 12px;
      --mono: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
      --sans: "Inter", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --display: "Syne", "Inter", sans-serif;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      background:
        radial-gradient(900px 500px at 15% -10%, rgba(56, 189, 248, 0.10), transparent 60%),
        radial-gradient(800px 450px at 90% 0%, rgba(16, 185, 129, 0.08), transparent 55%),
        var(--bg);
      color: var(--text);
      font-family: var(--sans);
      line-height: 1.5;
      min-height: 100vh;
    }
    a { color: var(--cyan); text-decoration: none; }
    a:hover { text-decoration: underline; }
    .container {
      max-width: 1260px;
      margin: 0 auto;
      padding: 20px 20px 64px;
    }
    .pulse-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 14px;
      background: rgba(11, 17, 28, 0.92);
      border: 1px solid var(--border);
      border-radius: 10px;
      font-family: var(--mono);
      font-size: 12px;
      margin-bottom: 22px;
    }
    .pulse-items {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 14px;
    }
    .dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--emerald);
      box-shadow: 0 0 10px var(--emerald);
      margin-right: 6px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 9px;
      border-radius: 999px;
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      border: 1px solid var(--border);
      background: var(--surface-2);
      color: var(--text);
    }
    .pill.cyan { border-color: rgba(56, 189, 248, 0.4); background: var(--cyan-dim); color: var(--cyan); }
    .pill.emerald { border-color: rgba(16, 185, 129, 0.4); background: var(--emerald-dim); color: var(--emerald); }
    .pill.amber { border-color: rgba(245, 158, 11, 0.4); background: var(--amber-dim); color: var(--amber); }
    .pill.rose { border-color: rgba(244, 63, 94, 0.4); background: var(--rose-dim); color: var(--rose); }

    header.hero {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      justify-content: space-between;
      gap: 18px;
      margin-bottom: 24px;
    }
    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 6px;
    }
    .logo {
      width: 38px;
      height: 38px;
      border-radius: 10px;
      background: linear-gradient(135deg, #38bdf8 0%, #10b981 100%);
      display: grid;
      place-items: center;
      color: #031018;
      font-family: var(--display);
      font-weight: 800;
      font-size: 18px;
      letter-spacing: -0.04em;
    }
    h1 {
      margin: 0;
      font-family: var(--display);
      font-size: 28px;
      font-weight: 800;
      letter-spacing: -0.03em;
    }
    .subtitle {
      margin: 4px 0 0;
      color: var(--muted);
      font-size: 14px;
      max-width: 720px;
    }
    .hero-links {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .link-chip {
      font-family: var(--mono);
      font-size: 12px;
      padding: 7px 11px;
      border-radius: 8px;
      border: 1px solid var(--border);
      background: var(--surface);
      color: var(--text);
    }
    .link-chip:hover {
      border-color: var(--cyan);
      text-decoration: none;
    }

    .grid {
      display: grid;
      grid-template-columns: minmax(340px, 460px) 1fr;
      gap: 18px;
      align-items: start;
    }
    @media (max-width: 960px) {
      .grid { grid-template-columns: 1fr; }
    }

    .card {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 18px;
    }
    .card + .card { margin-top: 16px; }
    .card-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }
    .step-badge {
      font-family: var(--mono);
      font-size: 11px;
      font-weight: 600;
      color: var(--cyan);
      background: var(--cyan-dim);
      border: 1px solid rgba(56, 189, 248, 0.35);
      padding: 2px 8px;
      border-radius: 6px;
    }
    h2 {
      margin: 0;
      font-family: var(--display);
      font-size: 16px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .muted { color: var(--muted); font-size: 13px; }
    .mono { font-family: var(--mono); }

    button {
      font-family: var(--sans);
      cursor: pointer;
      border-radius: 9px;
      border: 1px solid var(--border-strong);
      background: var(--surface-2);
      color: var(--text);
      padding: 10px 14px;
      font-size: 13px;
      font-weight: 600;
      transition: all 0.14s ease;
    }
    button:hover:not(:disabled) { border-color: var(--cyan); }
    button:disabled { opacity: 0.55; cursor: not-allowed; }
    button.primary {
      background: linear-gradient(135deg, #38bdf8, #0ea5e9);
      color: #03111c;
      border: none;
      width: 100%;
      padding: 12px 16px;
      font-size: 14px;
      font-weight: 700;
    }
    button.primary:hover:not(:disabled) { filter: brightness(1.08); }
    button.emerald {
      background: linear-gradient(135deg, #10b981, #059669);
      color: #03150e;
      border: none;
      width: 100%;
      padding: 12px 16px;
      font-size: 14px;
      font-weight: 700;
    }
    button.ghost-sm {
      padding: 5px 10px;
      font-size: 11.5px;
      font-family: var(--mono);
    }

    .wallet-box {
      margin-top: 12px;
      padding: 12px;
      background: var(--surface-2);
      border: 1px solid var(--border);
      border-radius: 9px;
      font-family: var(--mono);
      font-size: 12px;
    }
    .kv {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      margin: 4px 0;
      word-break: break-all;
    }
    .kv span:first-child { color: var(--muted); flex-shrink: 0; }

    .preset-row {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .input-row {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      margin-bottom: 12px;
    }
    label {
      display: block;
      font-size: 11.5px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 5px;
      font-family: var(--mono);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    input[type="text"], input[type="number"], textarea {
      width: 100%;
      background: #070c14;
      border: 1px solid var(--border);
      border-radius: 8px;
      color: var(--text);
      font-family: var(--mono);
      font-size: 12.5px;
      padding: 9px 11px;
      outline: none;
    }
    input:focus, textarea:focus { border-color: var(--cyan); }
    textarea { min-height: 86px; resize: vertical; }

    .meter-wrap {
      margin: 12px 0 14px;
      padding: 10px 12px;
      border-radius: 9px;
      background: #070c14;
      border: 1px solid var(--border);
    }
    .meter-top {
      display: flex;
      justify-content: space-between;
      font-family: var(--mono);
      font-size: 11.5px;
      margin-bottom: 7px;
    }
    .meter-bar {
      height: 7px;
      border-radius: 999px;
      background: #172235;
      overflow: hidden;
    }
    .meter-fill {
      height: 100%;
      width: 0%;
      background: linear-gradient(90deg, var(--cyan), var(--emerald));
      transition: width 0.3s ease;
    }

    .tool-list {
      display: grid;
      gap: 8px;
      margin-bottom: 14px;
    }
    .tool-item {
      text-align: left;
      padding: 11px 12px;
      border-radius: 9px;
      background: #070c14;
      border: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }
    .tool-item.active {
      border-color: var(--cyan);
      background: rgba(56, 189, 248, 0.08);
    }
    .tool-title { font-size: 13px; font-weight: 600; color: var(--text); }
    .tool-path { font-family: var(--mono); font-size: 11px; color: var(--muted); }
    .tool-price {
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      color: var(--emerald);
      white-space: nowrap;
    }

    .trace-list {
      display: grid;
      gap: 10px;
    }
    .trace-step {
      padding: 12px 14px;
      border-radius: 10px;
      background: #080d16;
      border: 1px solid var(--border);
      display: grid;
      grid-template-columns: 28px 1fr auto;
      gap: 12px;
      align-items: start;
    }
    .trace-step.ok { border-color: rgba(16, 185, 129, 0.4); }
    .trace-step.blocked { border-color: rgba(244, 63, 94, 0.55); background: rgba(244, 63, 94, 0.06); }
    .trace-step.error { border-color: rgba(245, 158, 11, 0.55); }
    .step-num {
      width: 26px;
      height: 26px;
      border-radius: 7px;
      display: grid;
      place-items: center;
      font-family: var(--mono);
      font-size: 12px;
      font-weight: 700;
      background: var(--surface-2);
      border: 1px solid var(--border);
    }
    .trace-step.ok .step-num { background: var(--emerald-dim); border-color: var(--emerald); color: var(--emerald); }
    .trace-step.blocked .step-num { background: var(--rose-dim); border-color: var(--rose); color: var(--rose); }

    .proof-banner {
      margin-bottom: 16px;
      padding: 14px 16px;
      border-radius: 10px;
      border: 1px solid rgba(16, 185, 129, 0.45);
      background: linear-gradient(135deg, rgba(16, 185, 129, 0.12), rgba(56, 189, 248, 0.08));
    }
    .proof-banner.blocked {
      border-color: rgba(244, 63, 94, 0.5);
      background: rgba(244, 63, 94, 0.10);
    }
    .proof-hash {
      font-family: var(--mono);
      font-size: 12px;
      word-break: break-all;
      margin-top: 6px;
      display: inline-block;
    }

    .tabs {
      display: flex;
      gap: 6px;
      border-bottom: 1px solid var(--border);
      margin: 16px 0 12px;
      padding-bottom: 8px;
      flex-wrap: wrap;
    }
    .tab-btn {
      padding: 6px 11px;
      font-size: 12px;
      font-family: var(--mono);
      background: transparent;
      border: 1px solid transparent;
      color: var(--muted);
    }
    .tab-btn.active {
      color: var(--cyan);
      background: var(--cyan-dim);
      border-color: rgba(56, 189, 248, 0.35);
    }
    pre.code-box {
      margin: 0;
      padding: 14px;
      border-radius: 9px;
      background: #04070c;
      border: 1px solid var(--border);
      font-family: var(--mono);
      font-size: 12px;
      color: #c8d6ea;
      overflow-x: auto;
      max-height: 360px;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .snippet-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
    }
    .ledger-table {
      width: 100%;
      border-collapse: collapse;
      font-family: var(--mono);
      font-size: 12px;
    }
    .ledger-table th, .ledger-table td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
    }
    .ledger-table th { color: var(--muted); font-weight: 600; }
    .hidden { display: none !important; }
  </style>
</head>
<body>
  <div class="container">
    <div class="pulse-bar" id="pulseBar">
      <div class="pulse-items">
        <span><span class="dot"></span><strong id="pulseProtocol">Stellar Testnet Protocol 30 "Bell"</strong></span>
        <span>Ledger <strong id="pulseLedger">loading...</strong></span>
        <span>Cadence <strong id="pulseCadence">--</strong></span>
        <span>Soroban Fee p50 <strong id="pulseFee">--</strong></span>
      </div>
      <div class="pulse-items">
        <span class="pill emerald">Fee-Bump Sponsored · 0 Agent Gas</span>
        <a id="sponsorLink" href="https://stellar.expert/explorer/testnet" target="_blank" rel="noreferrer">Sponsor: loading...</a>
      </div>
    </div>

    <header class="hero">
      <div>
        <div class="brand">
          <div class="logo">O4</div>
          <div>
            <h1>Orbit402</h1>
          </div>
          <span class="pill cyan">x402 v2 · stellar:testnet</span>
        </div>
        <p class="subtitle">
          Autonomous AI-Agent HTTP 402 Micropayment Gateway &amp; Spend-Cap Guardrail on Stellar Testnet.
          Every call settles a real Soroban Native XLM SAC transfer via Fee-Bump sponsorship — verifiable on Stellar Expert.
        </p>
      </div>
      <div class="hero-links">
        <a class="link-chip" href="/.well-known/x402" target="_blank">/.well-known/x402</a>
        <a class="link-chip" href="/facilitator/supported" target="_blank">/facilitator/supported</a>
        <a class="link-chip" href="/api/public/pulse" target="_blank">/api/public/pulse</a>
      </div>
    </header>

    <div class="grid">
      <div>
        <section class="card">
          <div class="card-head">
            <div>
              <span class="step-badge">STEP 1</span>
              <h2 style="margin-top:6px;">Provision Ephemeral Agent (Friendbot)</h2>
            </div>
          </div>
          <p class="muted" style="margin-top:0;">
            Creates a fresh Ed25519 Stellar Testnet keypair in this browser session and funds it with 10,000 real Testnet XLM via Friendbot.
          </p>
          <button id="provisionBtn" class="primary">Provision Ephemeral Agent (Friendbot)</button>
          <div id="walletBox" class="wallet-box hidden">
            <div class="kv"><span>Agent G-Addr</span><a id="agentAddrLink" href="#" target="_blank" rel="noreferrer"></a></div>
            <div class="kv"><span>Balance</span><strong id="agentBalance" style="color:var(--emerald);">10000.0000000 XLM</strong></div>
            <div class="kv"><span>Friendbot TX</span><a id="friendbotTxLink" href="#" target="_blank" rel="noreferrer"></a></div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <div>
              <span class="step-badge">STEP 2</span>
              <h2 style="margin-top:6px;">Spend-Cap Policy &amp; Paid Tool</h2>
            </div>
          </div>

          <div class="preset-row">
            <button type="button" class="ghost-sm" id="presetAllow">Preset: Allow (0.05 / 0.10 XLM)</button>
            <button type="button" class="ghost-sm" id="presetBlock" style="border-color:rgba(244,63,94,0.45);color:var(--rose);">Preset: Test Cap Block (0.01 XLM)</button>
          </div>

          <div class="input-row">
            <div>
              <label for="maxPerReqInput">Per-Request Cap (XLM)</label>
              <input id="maxPerReqInput" type="number" step="0.01" min="0.001" value="0.05" />
            </div>
            <div>
              <label for="sessionCapInput">Session Total Cap (XLM)</label>
              <input id="sessionCapInput" type="number" step="0.01" min="0.001" value="0.10" />
            </div>
          </div>

          <div class="meter-wrap">
            <div class="meter-top">
              <span>Session Spend Meter</span>
              <strong id="spendMeterText">0.00 / 0.10 XLM</strong>
            </div>
            <div class="meter-bar"><div class="meter-fill" id="spendMeterFill"></div></div>
          </div>

          <label>Select Paid x402 Tool</label>
          <div class="tool-list" id="toolList"></div>

          <div id="toolInputArea" style="margin-bottom:14px;"></div>

          <button id="runBtn" class="emerald" disabled>Run Live x402 Paid Tool Call</button>
        </section>
      </div>

      <div>
        <section class="card">
          <div class="card-head">
            <div>
              <span class="step-badge">STEP 3</span>
              <h2 style="margin-top:6px;">Live x402 Protocol Trace &amp; On-Chain Proof</h2>
            </div>
            <span id="runStatusPill" class="pill">Ready</span>
          </div>

          <div id="proofBanner" class="proof-banner hidden"></div>

          <div id="traceList" class="trace-list">
            <div class="trace-step">
              <div class="step-num">1</div>
              <div>
                <strong>HTTP 402 Payment Challenge</strong>
                <div class="muted">Server returns HTTP 402 + base64 <code>PAYMENT-REQUIRED</code> header for Native XLM SAC.</div>
              </div>
              <span class="pill">Idle</span>
            </div>
            <div class="trace-step">
              <div class="step-num">2</div>
              <div>
                <strong>Autonomous Spend-Cap Policy Guardrail</strong>
                <div class="muted">Pre-sign policy engine checks per-request cap, session budget, asset &amp; endpoint allowlist with SHA-256 audit trace.</div>
              </div>
              <span class="pill">Idle</span>
            </div>
            <div class="trace-step">
              <div class="step-num">3</div>
              <div>
                <strong>Soroban Auth Entry Sign (Native XLM SAC)</strong>
                <div class="muted">Agent signs only a scoped SEP-41 <code>transfer</code> auth entry — never pays gas.</div>
              </div>
              <span class="pill">Idle</span>
            </div>
            <div class="trace-step">
              <div class="step-num">4</div>
              <div>
                <strong>Fee-Bump Sponsored Settlement</strong>
                <div class="muted">Embedded Facilitator verifies simulation &amp; submits Fee-Bump TX to Stellar Testnet Protocol 30.</div>
              </div>
              <span class="pill">Idle</span>
            </div>
            <div class="trace-step">
              <div class="step-num">5</div>
              <div>
                <strong>HTTP 200 Tool Output &amp; Zero-Gas Verification</strong>
                <div class="muted">Live tool result delivered with clickable Stellar Expert TX hash and exact balance delta.</div>
              </div>
              <span class="pill">Idle</span>
            </div>
          </div>

          <div class="tabs" id="inspectorTabs">
            <button class="tab-btn active" data-tab="output">Tool Output</button>
            <button class="tab-btn" data-tab="xdr">Soroban Auth / XDR</button>
            <button class="tab-btn" data-tab="policy">Policy Audit Trace</button>
            <button class="tab-btn" data-tab="history">Session TX Ledger (<span id="txCountBadge">0</span>)</button>
          </div>

          <div id="panelOutput"><pre class="code-box" id="outputPre">// Provision an agent in Step 1 and run any paid tool to see live x402 output.</pre></div>
          <div id="panelXdr" class="hidden"><pre class="code-box" id="xdrPre">// Decoded Soroban InvokeHostFunction transfer() auth entry will appear here.</pre></div>
          <div id="panelPolicy" class="hidden"><pre class="code-box" id="policyPre">// Cryptographic SHA-256 Policy Decision Trace will appear here.</pre></div>
          <div id="panelHistory" class="hidden">
            <table class="ledger-table">
              <thead>
                <tr><th>Tool</th><th>Amount</th><th>Status</th><th>Stellar Expert TX</th></tr>
              </thead>
              <tbody id="historyBody">
                <tr><td colspan="4" class="muted">No settlements yet in this session.</td></tr>
              </tbody>
            </table>
          </div>
        </section>

        <section class="card">
          <div class="snippet-head">
            <div>
              <h2>Developer &amp; AI Agent Integration</h2>
              <div class="muted">Standard x402 v2 HTTP headers + native Model Context Protocol (MCP) server.</div>
            </div>
            <button type="button" class="ghost-sm" id="copySnippetBtn">Copy Snippet</button>
          </div>
          <div class="tabs" id="snippetTabs" style="margin-top:8px;">
            <button class="tab-btn active" data-snippet="curl">curl (HTTP 402)</button>
            <button class="tab-btn" data-snippet="ts">TypeScript (@x402/fetch)</button>
            <button class="tab-btn" data-snippet="mcp">MCP Agent Config</button>
          </div>
          <pre class="code-box" id="snippetPre"></pre>
        </section>
      </div>
    </div>
  </div>

  <script>
    const ORIGIN = window.location.origin || ${JSON.stringify(safeOrigin)};
    const TOOLS = ${toolsJson};
    const DEFAULT_TABLE_SAMPLE =
      "<table><thead><tr><th>Protocol</th><th>Network</th><th>Price_XLM</th><th>Zero_Gas</th></tr></thead>" +
      "<tbody><tr><td>Orbit402</td><td>stellar:testnet</td><td>0.05</td><td>true</td></tr>" +
      "<tr><td>Soroban SAC</td><td>stellar:testnet</td><td>0.02</td><td>true</td></tr></tbody></table>";

    const state = {
      agent: null,
      selectedToolId: "tech-audit",
      spentStroops: 0n,
      history: [],
      lastResult: null,
      activeSnippet: "curl"
    };

    function stroopsToXlmStr(stroops) {
      const whole = stroops / 10000000n;
      const frac = (stroops % 10000000n).toString().padStart(7, "0").replace(/0+$/, "");
      return frac ? whole + "." + frac : whole + ".00";
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
    }

    async function loadPulse() {
      try {
        const res = await fetch("/api/public/pulse");
        const data = await res.json();
        if (data.pulse) {
          document.getElementById("pulseProtocol").textContent = "Stellar Testnet " + data.pulse.protocolCodename;
          document.getElementById("pulseLedger").textContent = "#" + data.pulse.latestLedger;
          document.getElementById("pulseCadence").textContent =
            data.pulse.avgLedgerCloseMs ? data.pulse.avgLedgerCloseMs + " ms (CAP-0088)" : "~5000 ms";
          document.getElementById("pulseFee").textContent =
            data.pulse.sorobanResourceFeeStroops.p50 + " stroops";
        }
        if (data.facilitator && data.facilitator.sponsorPublicKey) {
          const el = document.getElementById("sponsorLink");
          el.textContent = "Sponsor: " + data.facilitator.sponsorPublicKey.slice(0, 6) + "..." + data.facilitator.sponsorPublicKey.slice(-6);
          el.href = data.facilitator.sponsorExplorerUrl;
        }
      } catch (e) {
        document.getElementById("pulseLedger").textContent = "offline";
      }
    }

    function renderToolList() {
      const wrap = document.getElementById("toolList");
      wrap.innerHTML = TOOLS.map((t) => {
        const active = t.id === state.selectedToolId ? "active" : "";
        return (
          '<button type="button" class="tool-item ' + active + '" data-tool-id="' + t.id + '">' +
            '<div><div class="tool-title">' + escapeHtml(t.name) + '</div>' +
            '<div class="tool-path">' + t.method + " " + t.path + "</div></div>" +
            '<div class="tool-price">' + t.priceXlm + " XLM</div>" +
          "</button>"
        );
      }).join("");

      wrap.querySelectorAll("[data-tool-id]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.selectedToolId = btn.getAttribute("data-tool-id");
          renderToolList();
          renderToolInput();
        });
      });
    }

    function renderToolInput() {
      const box = document.getElementById("toolInputArea");
      if (state.selectedToolId === "tech-audit") {
        box.innerHTML =
          '<label for="auditUrlInput">Target Public HTTPS URL</label>' +
          '<input id="auditUrlInput" type="text" value="https://stellar.org" placeholder="https://example.com" />';
      } else if (state.selectedToolId === "extract-table") {
        box.innerHTML =
          '<label for="tableInput">Raw HTML &lt;table&gt; or CSV Input</label>' +
          '<textarea id="tableInput">' + escapeHtml(DEFAULT_TABLE_SAMPLE) + "</textarea>";
      } else {
        box.innerHTML =
          '<div class="muted mono" style="font-size:12px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;background:#070c14;">' +
          'GET /api/tools/ledger-pulse requires no request body — fetches live Protocol 30 ("Bell") RPC &amp; Horizon state.' +
          "</div>";
      }
    }

    function updateSpendMeter() {
      const capXlm = Math.max(0.001, Number(document.getElementById("sessionCapInput").value || "0.10"));
      const capStroops = BigInt(Math.round(capXlm * 1e7));
      const pct = capStroops > 0n ? Math.min(100, Number((state.spentStroops * 10000n) / capStroops) / 100) : 0;
      document.getElementById("spendMeterText").textContent =
        stroopsToXlmStr(state.spentStroops) + " / " + capXlm.toFixed(2) + " XLM";
      document.getElementById("spendMeterFill").style.width = pct + "%";
    }

    function renderResult(res) {
      state.lastResult = res;
      const pill = document.getElementById("runStatusPill");
      const banner = document.getElementById("proofBanner");
      banner.classList.remove("hidden", "blocked");

      if (res.ok && res.settlement) {
        pill.className = "pill emerald";
        pill.textContent = "Settled On-Chain";
        banner.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<strong style="color:var(--emerald);">REAL STELLAR TESTNET SETTLEMENT VERIFIED</strong>' +
            '<span class="pill emerald">Agent Gas Paid: 0 stroops (Fee-Bump)</span>' +
          "</div>" +
          '<a class="proof-hash" href="' + escapeHtml(res.settlement.explorerTxUrl) + '" target="_blank" rel="noreferrer">' +
            "TX: " + escapeHtml(res.settlement.txHash) + " ↗" +
          "</a>" +
          (res.balanceVerification && res.balanceVerification.exactDebitXlm
            ? '<div class="muted mono" style="font-size:11.5px;margin-top:6px;">Exact Agent Debit: -' +
              escapeHtml(res.balanceVerification.exactDebitXlm) +
              " XLM (Before: " + escapeHtml(res.balanceVerification.beforeXlm) +
              " → After: " + escapeHtml(res.balanceVerification.afterXlm) + ")</div>"
            : "");
      } else if (res.blockedByPolicy && res.policyDecision) {
        pill.className = "pill rose";
        pill.textContent = "Blocked by Policy";
        banner.classList.add("blocked");
        banner.innerHTML =
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
            '<strong style="color:var(--rose);">POLICY GUARDRAIL BLOCKED PAYMENT (' + escapeHtml(res.policyDecision.code) + ")</strong>" +
            '<span class="pill rose">0 Signatures · 0 Stroops Spent</span>' +
          "</div>" +
          '<div style="font-size:13px;margin-top:6px;">' + escapeHtml(res.policyDecision.reason) + "</div>" +
          '<div class="muted mono" style="font-size:11px;margin-top:6px;">SHA-256 Audit Trace: ' + escapeHtml(res.policyDecision.traceHash) + "</div>";
      } else {
        pill.className = "pill amber";
        pill.textContent = "Error";
        banner.classList.add("blocked");
        banner.innerHTML = "<strong>Execution Error:</strong> " + escapeHtml(res.error || "Unknown error");
      }

      const traceHtml = (res.steps || []).map((s) => {
        const badgeClass = s.status === "ok" ? "emerald" : s.status === "blocked" ? "rose" : "amber";
        return (
          '<div class="trace-step ' + s.status + '">' +
            '<div class="step-num">' + s.step + "</div>" +
            '<div><strong>' + escapeHtml(s.name) + '</strong><div class="muted" style="font-size:12.5px;margin-top:2px;">' +
              escapeHtml(s.summary) + "</div></div>" +
            '<span class="pill ' + badgeClass + '">' + s.durationMs + " ms</span>" +
          "</div>"
        );
      }).join("");
      document.getElementById("traceList").innerHTML = traceHtml;

      document.getElementById("outputPre").textContent = JSON.stringify(
        res.toolOutput ?? { blockedByPolicy: res.blockedByPolicy, error: res.error },
        null,
        2
      );
      document.getElementById("xdrPre").textContent = JSON.stringify(
        {
          paymentRequirements: res.paymentRequirements,
          decodedSorobanAuth: res.xdrSummary,
          settlement: res.settlement
        },
        null,
        2
      );
      document.getElementById("policyPre").textContent = JSON.stringify(res.policyDecision, null, 2);

      if (res.ok && res.settlement && res.paymentRequirements) {
        state.spentStroops += BigInt(res.paymentRequirements.amount);
        updateSpendMeter();
        if (res.balanceVerification && res.balanceVerification.afterXlm) {
          document.getElementById("agentBalance").textContent = res.balanceVerification.afterXlm + " XLM";
        }
        state.history.unshift({
          tool: res.toolPath,
          amountXlm: stroopsToXlmStr(BigInt(res.paymentRequirements.amount)) + " XLM",
          status: "SETTLED",
          txHash: res.settlement.txHash,
          explorerTxUrl: res.settlement.explorerTxUrl
        });
      } else if (res.blockedByPolicy && res.policyDecision) {
        state.history.unshift({
          tool: res.toolPath,
          amountXlm: res.policyDecision.requestedXlm + " XLM",
          status: "DENIED (" + res.policyDecision.code + ")",
          txHash: null,
          explorerTxUrl: null
        });
      }
      renderHistory();
    }

    function renderHistory() {
      document.getElementById("txCountBadge").textContent = String(state.history.length);
      const tbody = document.getElementById("historyBody");
      if (state.history.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="muted">No settlements yet in this session.</td></tr>';
        return;
      }
      tbody.innerHTML = state.history.map((h) => (
        "<tr>" +
          "<td>" + escapeHtml(h.tool) + "</td>" +
          "<td>" + escapeHtml(h.amountXlm) + "</td>" +
          '<td><span class="pill ' + (h.txHash ? "emerald" : "rose") + '">' + escapeHtml(h.status) + "</span></td>" +
          "<td>" + (h.txHash
            ? '<a href="' + escapeHtml(h.explorerTxUrl) + '" target="_blank" rel="noreferrer">' + escapeHtml(h.txHash.slice(0, 14)) + "... ↗</a>"
            : '<span class="muted">Prevented pre-sign</span>') + "</td>" +
        "</tr>"
      )).join("");
    }

    function getSnippet(kind) {
      if (kind === "curl") {
        return [
          "# 1. Discover x402 endpoints & Native XLM SAC pricing",
          "curl -s " + ORIGIN + "/.well-known/x402 | jq .",
          "",
          "# 2. Trigger live HTTP 402 Payment Required challenge",
          "curl -i " + ORIGIN + "/api/tools/ledger-pulse",
          "",
          "# 3. Inspect embedded Fee-Bump Facilitator capabilities",
          "curl -s " + ORIGIN + "/facilitator/supported | jq ."
        ].join("\\n");
      }
      if (kind === "ts") {
        return [
          'import { wrapFetchWithPayment, x402Client } from "@x402/fetch";',
          'import { createEd25519Signer } from "@x402/stellar";',
          'import { ExactStellarScheme } from "@x402/stellar/exact/client";',
          "",
          'const signer = createEd25519Signer(process.env.AGENT_STELLAR_SECRET!, "stellar:testnet");',
          "const client = new x402Client().register(",
          '  "stellar:testnet",',
          "  new ExactStellarScheme(signer)",
          ");",
          "const fetchWithPay = wrapFetchWithPayment(fetch, client);",
          "",
          "// Automatically negotiates HTTP 402 -> signs Soroban XLM SAC auth -> 0 gas!",
          'const res = await fetchWithPay("' + ORIGIN + '/api/tools/tech-audit", {',
          '  method: "POST",',
          '  headers: { "Content-Type": "application/json" },',
          '  body: JSON.stringify({ url: "https://stellar.org" })',
          "});",
          "console.log(await res.json());"
        ].join("\\n");
      }
      return JSON.stringify({
        mcpServers: {
          orbit402: {
            command: "node",
            args: ["dist/mcp-server.mjs"],
            env: {
              ORBIT402_BASE_URL: ORIGIN,
              AGENT_STELLAR_SECRET: "S...EPHEMERAL_TESTNET_AGENT_SECRET",
              ORBIT402_MAX_PER_REQUEST_XLM: "0.05",
              ORBIT402_SESSION_BUDGET_XLM: "0.25"
            }
          }
        }
      }, null, 2);
    }

    function renderSnippet() {
      document.getElementById("snippetPre").textContent = getSnippet(state.activeSnippet);
    }

    document.getElementById("provisionBtn").addEventListener("click", async () => {
      const btn = document.getElementById("provisionBtn");
      btn.disabled = true;
      btn.textContent = "Funding Testnet Agent via Friendbot...";
      try {
        const res = await fetch("/api/sandbox/provision", { method: "POST" });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Provisioning failed");
        state.agent = data;
        state.spentStroops = 0n;
        updateSpendMeter();

        document.getElementById("walletBox").classList.remove("hidden");
        const addrEl = document.getElementById("agentAddrLink");
        addrEl.textContent = data.publicKey.slice(0, 10) + "..." + data.publicKey.slice(-10) + " ↗";
        addrEl.href = data.explorerAccountUrl;
        document.getElementById("agentBalance").textContent = data.initialBalanceXlm + " XLM";
        const txEl = document.getElementById("friendbotTxLink");
        txEl.textContent = data.friendbotTxHash.slice(0, 14) + "... ↗";
        txEl.href = data.explorerTxUrl;

        document.getElementById("runBtn").disabled = false;
        btn.textContent = "Re-Provision Fresh Agent";
      } catch (err) {
        alert("Friendbot provisioning failed: " + err.message);
        btn.textContent = "Provision Ephemeral Agent (Friendbot)";
      } finally {
        btn.disabled = false;
      }
    });

    document.getElementById("presetAllow").addEventListener("click", () => {
      document.getElementById("maxPerReqInput").value = "0.05";
      document.getElementById("sessionCapInput").value = "0.10";
      updateSpendMeter();
    });

    document.getElementById("presetBlock").addEventListener("click", () => {
      document.getElementById("maxPerReqInput").value = "0.01";
      document.getElementById("sessionCapInput").value = "0.01";
      state.selectedToolId = "tech-audit";
      renderToolList();
      renderToolInput();
      updateSpendMeter();
    });

    document.getElementById("sessionCapInput").addEventListener("input", updateSpendMeter);

    document.getElementById("runBtn").addEventListener("click", async () => {
      if (!state.agent) return;
      const btn = document.getElementById("runBtn");
      const pill = document.getElementById("runStatusPill");
      btn.disabled = true;
      btn.textContent = "Executing Live x402 Flow on Stellar Testnet...";
      pill.className = "pill amber";
      pill.textContent = "Settling...";

      try {
        const tool = TOOLS.find((t) => t.id === state.selectedToolId);
        let body = undefined;
        if (tool.id === "tech-audit") {
          body = { url: document.getElementById("auditUrlInput").value.trim() };
        } else if (tool.id === "extract-table") {
          body = { input: document.getElementById("tableInput").value, format: "auto", tableName: "stellar_x402" };
        }

        const res = await fetch("/api/sandbox/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            toolId: tool.id,
            body,
            agentSecret: state.agent.secret,
            maxPerRequestXlm: document.getElementById("maxPerReqInput").value,
            sessionBudgetXlm: document.getElementById("sessionCapInput").value,
            spentStroops: state.spentStroops.toString()
          })
        });
        const data = await res.json();
        renderResult(data);
      } catch (err) {
        renderResult({ ok: false, blockedByPolicy: false, steps: [], error: err.message });
      } finally {
        btn.disabled = false;
        btn.textContent = "Run Live x402 Paid Tool Call";
      }
    });

    document.querySelectorAll("#inspectorTabs .tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#inspectorTabs .tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const target = btn.getAttribute("data-tab");
        ["output", "xdr", "policy", "history"].forEach((id) => {
          document.getElementById("panel" + id.charAt(0).toUpperCase() + id.slice(1)).classList.toggle("hidden", id !== target);
        });
      });
    });

    document.querySelectorAll("#snippetTabs .tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#snippetTabs .tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.activeSnippet = btn.getAttribute("data-snippet");
        renderSnippet();
      });
    });

    document.getElementById("copySnippetBtn").addEventListener("click", async () => {
      await navigator.clipboard.writeText(getSnippet(state.activeSnippet));
      const btn = document.getElementById("copySnippetBtn");
      btn.textContent = "Copied!";
      setTimeout(() => { btn.textContent = "Copy Snippet"; }, 1400);
    });

    renderToolList();
    renderToolInput();
    updateSpendMeter();
    renderSnippet();
    loadPulse();
  </script>
</body>
</html>`;
}
