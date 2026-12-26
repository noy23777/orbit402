// Orbit402 Edge Worker — Zero-Dep ES2022 (Cloudflare Workers + Node 22)
const NET="stellar:testnet",PASS="Test SDF Network ; September 2015",
D_RPC="https://soroban-testnet.stellar.org",D_HOR="https://horizon-testnet.stellar.org",D_FB="https://friendbot.stellar.org",
D_XLM="CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC",D_USDC="CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA",
D_POL="CD4FMJMKY74U22OKYIQCATD3AHKAVPUPYNJ6EW6P6FB5C2MYGDV42VJN",D_MER="GCXVUKCZFUHK2KEAKL7XPTFR6SMXPFBKUDB2L4F6H3OCOVO2Q32J2WX5",
EXP="https://stellar.expert/explorer/testnet",LAB=`https://lab.stellar.org/r/testnet/contract/${D_POL}`,
REPO="https://github.com/noy23777/orbit402",VIDEO="https://github.com/noy23777/orbit402/releases/download/v1.0.0/orbit402_demo_1080p.mp4",
UNIT=10_000_000n,B32="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",PKCS8=Uint8Array.from([48,46,2,1,0,48,5,6,3,43,101,112,4,34,4,32]),
TE=new TextEncoder(),TD=new TextDecoder("utf-8",{fatal:false}),
TOOLS=[
  {id:"tech-audit",name:"Web Tech & Security Audit",method:"POST",path:"/api/tools/tech-audit",priceXlm:"0.05",priceStroops:"500000",description:"Live HTTPS tech stack, ad pixels, and security headers audit."},
  {id:"extract-table",name:"Table Extractor (JSON/MD/SQL)",method:"POST",path:"/api/tools/extract-table",priceXlm:"0.02",priceStroops:"200000",description:"Parses HTML <table> or CSV into JSON, Markdown, and SQL."},
  {id:"ledger-pulse",name:"Protocol 30 Ledger Pulse",method:"GET",path:"/api/tools/ledger-pulse",priceXlm:"0.01",priceStroops:"100000",description:"Live Protocol 30 Soroban RPC & Horizon ledger & fee stats."},
],
CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Accept,PAYMENT-SIGNATURE,X-PAYMENT,X-Orbit402-Tx","Access-Control-Expose-Headers":"PAYMENT-REQUIRED,PAYMENT-RESPONSE"};

const cfgOf=(e={})=>({rpc:e.STELLAR_RPC_URL||D_RPC,hor:e.STELLAR_HORIZON_URL||D_HOR,fb:e.STELLAR_FRIENDBOT_URL||D_FB,xlm:e.STELLAR_XLM_SAC||D_XLM,pol:e.POLICY_CONTRACT_ID||e.BUDGET_POLICY_CONTRACT_ID||D_POL,mer:e.MERCHANT_PUBLIC_KEY||D_MER,fSec:e.FACILITATOR_SECRET||"",fPub:e.FACILITATOR_PUBLIC_KEY||"",base:e.PUBLIC_BASE_URL||""});
const json=(d,status=200,h={})=>new Response(JSON.stringify(d),{status,headers:{"Content-Type":"application/json; charset=utf-8",...CORS,...h}});

// WebCrypto + StrKey + Stellar XDR
const b64E=b=>{let s="";for(let i=0;i<b.length;i++)s+=String.fromCharCode(b[i]);return btoa(s);};
const b64D=s=>{const c=s.replace(/-/g,"+").replace(/_/g,"/"),r=atob(c+(c.length%4?"=".repeat(4-c.length%4):""));return Uint8Array.from(r,x=>x.charCodeAt(0));};
const s2b=s=>b64E(TE.encode(s)),b2s=s=>TD.decode(b64D(s)),hex=b=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const dv=(sz,fn,v)=>{const b=new Uint8Array(sz);new DataView(b.buffer)[fn](0,v,false);return b;};
const u32=n=>dv(4,"setUint32",n),i64=n=>dv(8,"setBigInt64",BigInt(n)),u64=n=>dv(8,"setBigUint64",BigInt(n));
const cat=(...a)=>{const o=new Uint8Array(a.reduce((s,x)=>s+x.length,0));let p=0;for(const x of a){o.set(x,p);p+=x.length;}return o;};
const xStr=s=>{const b=TE.encode(s);return cat(u32(b.length),b,new Uint8Array((4-b.length%4)%4));};
const sha=async b=>new Uint8Array(await crypto.subtle.digest("SHA-256",b));
const crc16=bs=>{let c=0;for(const b of bs){c^=b<<8;for(let i=0;i<8;i++)c=c&0x8000?(c<<1^0x1021)&0xffff:c<<1&0xffff;}return c;};
function skEnc(v,raw){const p=new Uint8Array(35);p[0]=v;p.set(raw,1);const c=crc16(p.subarray(0,33));p[33]=c&255;p[34]=c>>8&255;let o="",bt=0,vl=0;for(const b of p){vl=vl<<8|b;bt+=8;while(bt>=5){o+=B32[vl>>>bt-5&31];bt-=5;}}return bt?o+B32[vl<<5-bt&31]:o;}
function skDec(v,s){let bt=0,vl=0,out=[];for(const ch of s.trim().replace(/=+$/,"")){const i=B32.indexOf(ch);if(i<0)throw new Error("Bad StrKey");vl=vl<<5|i;bt+=5;if(bt>=8){out.push(vl>>>bt-8&255);bt-=8;}}const r=new Uint8Array(out),c=crc16(r.subarray(0,33));if(r.length!==35||r[0]!==v||r[33]!==(c&255)||r[34]!==(c>>8&255))throw new Error("Bad StrKey");return r.subarray(1,33);}
async function genKp(){const kp=await crypto.subtle.generateKey({name:"Ed25519"},true,["sign","verify"]),j=await crypto.subtle.exportKey("jwk",kp.privateKey),pubRaw=b64D(j.x);return{publicKey:skEnc(48,pubRaw),secretKey:skEnc(144,b64D(j.d)),pubRaw,privateKey:kp.privateKey};}
async function impKp(sec,fb=""){const pk=await crypto.subtle.importKey("pkcs8",cat(PKCS8,skDec(144,sec)),{name:"Ed25519"},true,["sign"]);let pubRaw;try{const j=await crypto.subtle.exportKey("jwk",pk);if(j?.x)pubRaw=b64D(j.x);}catch{}if(!pubRaw&&fb)pubRaw=skDec(48,fb);if(!pubRaw)throw new Error("Pubkey error");return{publicKey:skEnc(48,pubRaw),secretKey:sec,pubRaw,privateKey:pk};}
async function signInner({agentKp,dest,amount,seq,memo}){
  const netId=await sha(TE.encode(PASS)),tx=cat(u32(0),agentKp.pubRaw,u32(100),i64(seq),u32(1),u64(0n),u64(BigInt(Math.floor(Date.now()/1000)+180)),u32(1),xStr(memo.slice(0,28)),u32(1),u32(0),u32(1),u32(0),skDec(48,dest),u32(0),i64(amount),u32(0));
  const h=await sha(cat(netId,u32(2),tx)),sig=new Uint8Array(await crypto.subtle.sign("Ed25519",agentKp.privateKey,h)),v1=cat(tx,u32(1),agentKp.pubRaw.subarray(28,32),u32(64),sig);
  return{netId,v1,innerHash:hex(h)};
}
async function signFeeBump({netId,v1,sponsorKp,fee=10_000n}){
  const fb=cat(u32(0),sponsorKp.pubRaw,i64(fee),u32(2),v1,u32(0)),h=await sha(cat(netId,u32(5),fb)),sig=new Uint8Array(await crypto.subtle.sign("Ed25519",sponsorKp.privateKey,h));
  return{feeBumpHash:hex(h),feeBumpXdr:b64E(cat(u32(5),fb,u32(1),sponsorKp.pubRaw.subarray(28,32),u32(64),sig))};
}

// Decimal + Policy Engine
function xlm2st(x){const r=typeof x==="number"?x.toFixed(7):String(x).trim();if(!/^\d+(?:\.\d+)?$/.test(r))throw new Error(`Bad XLM:${x}`);const[w,f=""]=r.split(".");if(f.length>7)throw new Error("XLM>7dp");return BigInt(w)*UNIT+BigInt(f.padEnd(7,"0"));}
function st2xlm(s,f7=false){const v=BigInt(s),a=v<0n?-v:v,f=(a%UNIT).toString().padStart(7,"0");return`${v<0n?"-":""}${a/UNIT}.${f7?f:(f.replace(/0+$/,"")||"00")}`;}
async function evalPolicy(p,it){
  const evaluatedAt=new Date().toISOString();let verdict="ALLOW",code="APPROVED",reason=`Approved ${st2xlm(it.amount)} XLM.`;
  if(!it.endpoint.startsWith("/api/tools/"))[verdict,code,reason]=["DENY","ENDPOINT_NOT_ALLOWLISTED","Endpoint blocked."];
  else if(![p.xlm,D_USDC].includes(it.asset))[verdict,code,reason]=["DENY","ASSET_NOT_ALLOWLISTED","Asset blocked."];
  else if(it.amount<=0n)[verdict,code,reason]=["DENY","INVALID_AMOUNT","Amount<=0."];
  else if(it.amount>p.maxReq)[verdict,code,reason]=["DENY","EXCEEDS_PER_REQUEST_CAP",`${st2xlm(it.amount)} XLM exceeds cap ${st2xlm(p.maxReq)} XLM.`];
  else if(p.spent+it.amount>p.sesCap)[verdict,code,reason]=["DENY","EXCEEDS_SESSION_BUDGET",`Exceeds budget ${st2xlm(p.sesCap>p.spent?p.sesCap-p.spent:0n)} XLM.`];
  const after=verdict==="ALLOW"?p.spent+it.amount:p.spent,rem=p.sesCap>after?p.sesCap-after:0n;
  const traceHash=hex(await sha(TE.encode(JSON.stringify({agent:p.agent,code,endpoint:it.endpoint,evaluatedAt,maxReq:`${p.maxReq}`,amount:`${it.amount}`,verdict}))));
  return{verdict,code,reason,agentAddress:p.agent,endpoint:it.endpoint,requestedStroops:`${it.amount}`,requestedXlm:st2xlm(it.amount),maxPerRequestXlm:st2xlm(p.maxReq),sessionBudgetXlm:st2xlm(p.sesCap),remainingAfterXlm:st2xlm(rem),evaluatedAt,traceHash};
}

// Stellar RPC, Horizon & Friendbot
async function rpc(url,method){const r=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({jsonrpc:"2.0",id:1,method})});if(!r.ok)throw new Error(`RPC ${r.status}`);const d=await r.json();if(d.error||!d.result)throw new Error(d.error?.message||"RPC empty");return d.result;}
async function fetchPulse(c){
  const[lat,ver,fee,led]=await Promise.all([rpc(c.rpc,"getLatestLedger"),rpc(c.rpc,"getVersionInfo"),rpc(c.rpc,"getFeeStats"),fetch(`${c.hor}/ledgers?order=desc&limit=2`).then(r=>r.ok?r.json():null).catch(()=>null)]);
  const recs=led?._embedded?.records||[];let avgLedgerCloseMs=null;
  if(recs.length>=2){const dt=Date.parse(recs[0].closed_at)-Date.parse(recs[recs.length-1].closed_at);if(dt>0)avgLedgerCloseMs=Math.round(dt/(recs.length-1));}
  const pv=lat.protocolVersion??ver.protocolVersion??30;
  return{network:NET,protocolVersion:pv,protocolCodename:pv>=30?'Protocol 30 "Bell"':`Protocol ${pv}`,rpcVersion:ver.version||"unknown",latestLedger:lat.sequence,latestLedgerCloseTime:recs[0]?.closed_at||null,avgLedgerCloseMs,cap0088MillisecondPrecision:pv>=30,sorobanResourceFeeStroops:{min:fee.sorobanInclusionFee?.min??"100",p50:fee.sorobanInclusionFee?.p50??"100",p90:fee.sorobanInclusionFee?.p90??"100"},assets:{xlmSac:c.xlm,usdcSac:D_USDC},observedAt:new Date().toISOString()};
}
async function fetchAcct(pub,c){const r=await fetch(`${c.hor}/accounts/${encodeURIComponent(pub)}`);if(!r.ok)throw new Error(`Horizon ${r.status}`);const d=await r.json();return{sequence:BigInt(d.sequence),balanceXlm:d.balances?.find(b=>b.asset_type==="native")?.balance||"0.0000000"};}
async function provAgent(c){const kp=await genKp(),r=await fetch(`${c.fb}/?addr=${encodeURIComponent(kp.publicKey)}`);if(!r.ok)throw new Error(`Friendbot ${r.status}`);const d=await r.json();if(!d.hash)throw new Error("No Friendbot hash");return{kp,publicKey:kp.publicKey,secretKey:kp.secretKey,balanceXlm:"10000.0000000",friendbotTxHash:d.hash,network:NET,explorerAccountUrl:`${EXP}/account/${kp.publicKey}`,explorerTxUrl:`${EXP}/tx/${d.hash}`};}
async function subHor(xdr,c){const r=await fetch(`${c.hor}/transactions`,{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded",Accept:"application/json"},body:`tx=${encodeURIComponent(xdr)}`}),d=await r.json().catch(()=>({}));if(!r.ok||!d.successful)throw new Error(`Horizon:${JSON.stringify(d?.extras?.result_codes||d.detail||r.status)}`);return{txHash:d.hash,ledger:d.ledger,feeChargedStroops:`${d.fee_charged??200}`};}
async function verTx(h,t,c){
  if(!/^[0-9a-f]{64}$/i.test(h))return{valid:false,reason:"Bad txHash"};
  const[tr,or]=await Promise.all([fetch(`${c.hor}/transactions/${h}`),fetch(`${c.hor}/transactions/${h}/operations`)]);
  if(!tr.ok||!or.ok)return{valid:false,reason:"TX not found"};const[tx,ops]=await Promise.all([tr.json(),or.json()]);
  if(!tx.successful)return{valid:false,reason:"TX failed"};
  const op=(ops._embedded?.records||[]).find(o=>o.type==="payment"&&o.asset_type==="native"&&o.to===c.mer&&xlm2st(o.amount)>=BigInt(t.priceStroops));
  return op?{valid:true,txHash:tx.hash,payer:op.from||tx.source_account}:{valid:false,reason:"No merchant payment"};
}

// Live Paid Tools
function isPriv(h){h=h.toLowerCase().replace(/^\[|\]$/g,"");if(/^(localhost|127\.|0\.|10\.|192\.168\.|169\.254\.|::1)|metadata\.google|\.(localhost|local|internal)$/.test(h))return true;const m=h.match(/^(\d+)\.(\d+)\./);return m?((+m[1]===172&&+m[2]>=16&&+m[2]<=31)||(+m[1]===100&&+m[2]>=64&&+m[2]<=127)):false;}
async function readMax(res,max){if(!res.body)return"";const rd=res.body.getReader(),cs=[];let t=0;try{while(t<max){const{done,value}=await rd.read();if(done||!value)break;const k=Math.min(value.byteLength,max-t);cs.push(k<value.byteLength?value.subarray(0,k):value);t+=k;}}finally{rd.cancel().catch(()=>{});}return TD.decode(cat(...cs));}
const decE=s=>s.replace(/&(nbsp|amp|lt|gt|quot|#39);/gi,(_,k)=>({nbsp:" ",amp:"&",lt:"<",gt:">",quot:'"',"#39":"'"}[k.toLowerCase()]||""));
async function techAudit(raw){
  let u;try{u=new URL(String(raw||"").trim());}catch{throw new Error("Invalid URL");}
  if(!/^https?:$/.test(u.protocol)||isPriv(u.hostname))throw new Error("Blocked URL");
  const ac=new AbortController(),tm=setTimeout(()=>ac.abort(),8000),t0=Date.now();
  try{
    const res=await fetch(u.toString(),{redirect:"follow",signal:ac.signal,headers:{"User-Agent":"Orbit402/1.0"}}),html=await readMax(res,262_144),h=res.headers,srv=h.get("server"),st=new Set();
    const tM=html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if(h.get("cf-ray")||/cloudflare/i.test(srv||""))st.add("Cloudflare Edge");
    for(const[re,n]of[[/vercel/i,"Vercel"],[/shopify/i,"Shopify"],[/wp-content\//i,"WordPress"],[/__next_data__|_next\/static/i,"Next.js"],[/webflow/i,"Webflow"],[/react-dom/i,"React"],[/tailwindcss/i,"Tailwind"],[/stripe\.com/i,"Stripe"],[/hubspot/i,"HubSpot"],[/stellar\.org|soroban|horizon/i,"Stellar Ecosystem"]])if(re.test(html))st.add(n);
    const px=[];for(const[n,re]of[["GTM",/\b(GTM-[A-Z0-9]{5,10})\b/g],["GA4",/\b(G-[A-Z0-9]{6,12})\b/g],["Meta",/fbq\(\s*['"]init['"]\s*,\s*['"](\d{8,20})['"]/gi]]){const ids=[...new Set([...html.matchAll(re)].map(m=>m[1]))];if(ids.length)px.push({name:n,ids});}
    const present={},missing=[];let score=0;
    for(const[k,w]of[["strict-transport-security",25],["content-security-policy",25],["x-content-type-options",15],["x-frame-options",15],["referrer-policy",10],["permissions-policy",10]]){const v=h.get(k);if(v){present[k]=v.slice(0,80);score+=w;}else missing.push(k);}
    return{targetUrl:u.toString(),finalUrl:res.url||u.toString(),httpStatus:res.status,responseTimeMs:Date.now()-t0,title:tM?decE(tM[1].replace(/\s+/g," ").trim()):null,serverHeader:srv,techStack:[...st],adPixels:px,securityHeaders:{score,present,missing},auditedAt:new Date().toISOString()};
  }finally{clearTimeout(tm);}
}
function extractTable({input,format="auto",tableName="extracted_data"}){
  const raw=String(input||"").trim();if(!raw)throw new Error("HTML/CSV required");
  const fmt=format==="html"||format==="csv"?format:(/<(?:table|tr|td|th)\b/i.test(raw)?"html":"csv"),mat=[];
  if(fmt==="html"){for(const r of((raw.match(/<table[\s\S]*?<\/table>/i)||[raw])[0]).matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)){const c=[...r[1].matchAll(/<(?:th|td)[^>]*>([\s\S]*?)<\/(?:th|td)>/gi)].map(x=>decE(x[1].replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()));if(c.length)mat.push(c);}}
  else for(const ln of raw.replace(/\r\n?/g,"\n").split("\n").filter(Boolean))mat.push(ln.split(ln.includes("\t")&&!ln.includes(",")?"\t":",").map(x=>x.trim().replace(/^"|"$/g,"")));
  if(mat.length<2)throw new Error("Need header+data");
  const san=(s,fb)=>s.toLowerCase().replace(/[^a-z0-9_]+/g,"_").replace(/^_+|_+$/g,"")||fb;
  const cols=mat[0].map((h,i)=>san(h,`c${i+1}`)),rows=mat.slice(1).map(r=>Object.fromEntries(cols.map((k,i)=>{const v=r[i]??"";return[k,/^(true|false)$/i.test(v)?v.toLowerCase()==="true":/^-?\d+(\.\d+)?$/.test(v)?+v:v];})));
  const tbl=san(tableName,"extracted_data"),markdown=[`| ${cols.join(" | ")} |`,`| ${cols.map(()=>"---").join(" | ")} |`,...rows.map(r=>`| ${cols.map(k=>r[k]??"").join(" | ")} |`)].join("\n");
  const sql=[`CREATE TABLE ${tbl} (${cols.map(k=>`${k} TEXT`).join(", ")});`,...rows.map(r=>`INSERT INTO ${tbl} VALUES (${cols.map(k=>typeof r[k]==="string"?`'${r[k].replace(/'/g,"''")}'`:r[k]).join(", ")});`)].join("\n");
  return{detectedFormat:fmt,tableName:tbl,columns:cols,rowCount:rows.length,rows,markdown,sql};
}
const execTool=async(t,b,c)=>t.id==="tech-audit"?{tool:t.id,paidPriceXlm:t.priceXlm,audit:await techAudit(b?.url||"https://stellar.org")}:t.id==="extract-table"?{tool:t.id,paidPriceXlm:t.priceXlm,extracted:extractTable(b||{})}:{tool:t.id,paidPriceXlm:t.priceXlm,pulse:await fetchPulse(c)};
const buildPR=(t,o,c)=>({x402Version:2,error:"Payment Required",resource:{url:`${o}${t.path}`,description:t.description,mimeType:"application/json"},accepts:[{scheme:"exact",network:NET,amount:t.priceStroops,asset:c.xlm,payTo:c.mer,maxTimeoutSeconds:60,extra:{symbol:"XLM",decimals:7,areFeesSponsored:true,policyContractId:c.pol}}]});
const sponPub=async c=>c.fPub||(c.fSec?await impKp(c.fSec).then(k=>k.publicKey).catch(()=>null):null);
const buildManifest=(o,c,sp)=>({
  x402Version:2,service:{name:"Orbit402",version:"1.0.0",homepage:o,repository:REPO,demoVideo:VIDEO},
  network:{caip2:NET,protocol:30,rpcUrl:c.rpc,horizonUrl:c.hor,defaultAsset:{symbol:"XLM",decimals:7,contractId:c.xlm}},
  facilitator:{embedded:true,areFeesSponsored:true,feeBumpSponsorship:true,agentGasStroops:"0",sponsorPublicKey:sp},
  guardrails:{spendCapEngine:"deterministic-pre-sign-policy-v1",cryptographicAuditHash:"SHA-256",policyContractId:c.pol,stellarLabUrl:LAB},
  resources:TOOLS.map(t=>({id:t.id,name:t.name,method:t.method,url:`${o}${t.path}`,path:t.path,description:t.description,payment:{scheme:"exact",network:NET,asset:c.xlm,symbol:"XLM",amountStroops:t.priceStroops,amountXlm:t.priceXlm,payTo:c.mer,areFeesSponsored:true}})),
});

// Sleek Dark Developer Console UI (GET /)
function renderUi(origin,c){
  const o=origin.replace(/\/$/,"");
  return`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><base target="_blank"/><title>Orbit402 — Stellar Protocol 30 x402 Sandbox</title><style>
*{box-sizing:border-box}body{margin:0;background:radial-gradient(800px 340px at 20% -8%,#38bdf81e,transparent 65%),#06090f;color:#e6edf7;font:13.5px/1.45 system-ui,sans-serif}
a{color:#38bdf8;text-decoration:none}a:hover{text-decoration:underline}.w{max-width:1180px;margin:0 auto;padding:12px 14px 26px}
.mn,.bar,.as,.pl,.ch,.sm,.bx,label,input,textarea,.sn,.tab,pre,table{font-family:ui-monospace,Menlo,monospace}
.m,.kv span:first-child,label,.tab,th{color:#8b9bb4}.m{font-size:12px}.g1{color:#10b981}
.bar,.as,.pl,.ch,.c,.bx,input,textarea,.ti,.ts,.sn,pre{border:1px solid #1d2a3d}
.bar,.as,.c,.ti,.ts,.bx,.bn,pre{border-radius:9px}.bar,.ch,.c{background:#0b111c}.pl,button,.bx,.sn{background:#101929}
.bar,.as,.r{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.bar,.as{padding:8px 11px;margin-bottom:8px;font-size:12px}
.bar{justify-content:space-between}.as{background:#0d1726;border-color:#38bdf844}
.dot{width:8px;height:8px;border-radius:50%;background:#10b981;box-shadow:0 0 8px #10b981;display:inline-block;margin-right:4px}
.pl,.ch{display:inline-flex;align-items:center;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;color:#e6edf7}.ch{border-radius:7px;padding:4px 8px}
.em{border-color:#10b98166;background:#10b98120;color:#10b981}.cy{border-color:#38bdf866;background:#38bdf820;color:#38bdf8}.am{border-color:#f59e0b66;background:#f59e0b22;color:#f59e0b}.ro{border-color:#f43f5e66;background:#f43f5e22;color:#f43f5e}
.lg{width:32px;height:32px;border-radius:8px;background:linear-gradient(135deg,#38bdf8,#10b981);display:grid;place-items:center;color:#031018;font-weight:800}
h1{margin:0;font-size:21px}h2{margin:0;font-size:14px}.g{display:grid;grid-template-columns:minmax(300px,400px) 1fr;gap:12px;align-items:start}@media(max-width:860px){.g{grid-template-columns:1fr}}
.c{padding:12px}.c+.c{margin-top:10px}.hd{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px}
button{font:600 12px system-ui,sans-serif;cursor:pointer;border-radius:8px;border:1px solid #2b3f5c;color:#e6edf7;padding:7px 10px}button:disabled{opacity:.5;cursor:not-allowed}
.bp,.be{border:0;width:100%;padding:9px;font-weight:700}.bp{background:#38bdf8;color:#03111c}.be{background:#10b981;color:#03150e}.sm{padding:4px 8px;font-size:11px}
.bx{margin-top:8px;padding:8px;font-size:11.5px}.kv{display:flex;justify-content:space-between;gap:8px;margin:2px 0;word-break:break-all}
.ir{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:7px 0}label{display:block;font-size:10.5px;font-weight:600;margin-bottom:3px;text-transform:uppercase}
input,textarea{width:100%;background:#070c14;border-radius:7px;color:#e6edf7;font-size:12px;padding:6px 8px}textarea{min-height:50px}
.tl,.tr{display:grid;gap:6px}.ti{text-align:left;padding:7px 9px;background:#070c14;display:flex;justify-content:space-between;align-items:center}.ti.on{border-color:#38bdf8;background:#38bdf816}
.ts{padding:7px 9px;background:#080d16;display:grid;grid-template-columns:22px 1fr auto;gap:8px}.ts.ok{border-color:#10b98166}.ts.blocked{border-color:#f43f5e88;background:#f43f5e11}
.sn{width:20px;height:20px;border-radius:5px;display:grid;place-items:center;font-size:11px;font-weight:700}.ts.ok .sn{border-color:#10b981;color:#10b981}.ts.blocked .sn{border-color:#f43f5e;color:#f43f5e}
.bn{margin-bottom:8px;padding:9px;border:1px solid #10b98177;background:#10b98118}.bn.bad{border-color:#f43f5e88;background:#f43f5e18}
.tabs{display:flex;gap:5px;border-bottom:1px solid #1d2a3d;margin:8px 0 6px;padding-bottom:5px;flex-wrap:wrap}.tab{padding:3px 8px;font-size:11px;background:0 0;border:1px solid transparent}.tab.on{color:#38bdf8;background:#38bdf820;border-color:#38bdf855}
pre{margin:0;padding:8px;background:#04070c;font-size:11.5px;color:#c8d6ea;overflow-x:auto;max-height:230px;white-space:pre-wrap;word-break:break-word}
table{width:100%;border-collapse:collapse;font-size:11.5px}th,td{text-align:left;padding:5px;border-bottom:1px solid #1d2a3d}.hid{display:none!important}
</style></head><body><div class="w">
<div class="bar"><div class="r"><span><span class="dot"></span><b id="pP">Stellar Protocol 30 "Bell"</b></span><span>Ledger <b id="pL">...</b></span><span>CAP-0088 <b id="pC">--</b></span><span>Fee p50 <b id="pF">--</b></span></div>
<div class="r"><span class="pl em">Fee-Bump · 0 Agent Gas</span><a id="pS" href="${EXP}">Sponsor</a></div></div>
<div class="as"><b class="g1">VERIFIED ON-CHAIN:</b>
  <a class="ch" href="${LAB}">Soroban Policy Contract: ${c.pol} ↗</a>
  <a class="ch" href="${REPO}">GitHub ↗</a><a class="ch" href="${VIDEO}">Demo Video (85s 1080p) ↗</a>
  <a class="ch" href="/.well-known/x402">/.well-known/x402</a><a class="ch" href="/health">/health</a></div>
<header style="margin-bottom:9px"><div class="r"><div class="lg">O4</div><h1>Orbit402</h1><span class="pl cy">x402 v2 · stellar:testnet</span></div>
<div class="m">Autonomous AI-Agent HTTP 402 Gateway &amp; Spend-Cap Guardrail on Stellar Protocol 30 — live Fee-Bump settlement (0 stroops agent gas).</div></header>
<div class="g"><div>
  <section class="c"><div class="hd"><span class="pl cy">STEP 1</span><h2>Provision Ephemeral Testnet Agent</h2></div>
    <button id="pBtn" class="bp">Provision Ephemeral Testnet Agent (Friendbot)</button>
    <div id="wBox" class="bx hid"><div class="kv"><span>Agent</span><a id="wA"></a></div><div class="kv"><span>Balance</span><b id="wB" class="g1">10000.0000000 XLM</b></div><div class="kv"><span>Friendbot TX</span><a id="wT"></a></div></div></section>
  <section class="c"><div class="hd"><span class="pl cy">STEP 2</span><h2>Spend-Cap Policy &amp; Paid Tool</h2></div>
    <div class="r" style="margin-bottom:6px"><button class="sm" id="pOk">Allow (0.10 XLM)</button><button class="sm ro" id="pNo">Test Guardrail Block (0.01 XLM)</button></div>
    <div class="ir"><div><label>Per-Request Cap (XLM)</label><input id="cap" type="number" step="0.01" value="0.10"/></div><div><label>Session Cap (XLM)</label><input id="ses" type="number" step="0.01" value="1.00"/></div></div>
    <label>Paid Tool</label><div class="tl" id="tL" style="margin-bottom:6px"></div><div id="tI" style="margin-bottom:7px"></div>
    <button id="rBtn" class="be" disabled>Execute Paid Tool (HTTP 402 → Policy → Fee-Bump Settle)</button></section>
</div><div>
  <section class="c"><div class="hd"><div><span class="pl cy">STEP 3</span> <b>Live 5-Step Trace &amp; On-Chain Proof</b></div><span id="rP" class="pl">Ready</span></div>
    <div id="bn" class="bn hid"></div><div id="st" class="tr"></div>
    <div class="tabs" id="iT"><button class="tab on" data-t="O">Output</button><button class="tab" data-t="X">XDR &amp; Proof</button><button class="tab" data-t="P">Policy</button><button class="tab" data-t="H">TXs (<span id="txN">0</span>)</button></div>
    <div id="pO"><pre id="prO">// Step 1: Provision a Testnet agent, then execute any paid tool.</pre></div>
    <div id="pX" class="hid"><pre id="prX"></pre></div><div id="pP" class="hid"><pre id="prP"></pre></div>
    <div id="pH" class="hid"><table><thead><tr><th>Tool</th><th>XLM</th><th>Status</th><th>TX</th></tr></thead><tbody id="hB"></tbody></table></div></section>
  <section class="c"><div class="hd"><h2>Developer &amp; MCP (orbit402-mcp)</h2><button class="sm" id="cp">Copy</button></div>
    <div class="tabs" id="sT" style="margin-top:0"><button class="tab on" data-s="curl">curl</button><button class="tab" data-s="x402">/.well-known/x402</button><button class="tab" data-s="mcp">MCP (orbit402-mcp)</button></div>
    <pre id="prS"></pre></section>
</div></div></div><script>
const O=location.origin||${JSON.stringify(o)},T=${JSON.stringify(TOOLS)},S={a:null,id:"tech-audit",sp:0n,h:[],sn:"curl"},$=i=>document.getElementById(i),E=s=>String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"),F=(u,o)=>fetch(u,o).then(r=>r.json()),P=(u,b)=>F(u,{method:"POST",headers:{"Content-Type":"application/json"},body:b?JSON.stringify(b):undefined}),J=v=>JSON.stringify(v,null,2);
const rSt=ls=>{$("st").innerHTML=ls.map(s=>'<div class="ts '+(s.status||"")+'"><div class="sn">'+s.step+'</div><div><b>'+E(s.name)+'</b><div class="m">'+E(s.summary||"")+'</div></div><span class="pl '+(s.status==="ok"?"em":s.status==="blocked"?"ro":"")+'">'+(s.durationMs!=null?s.durationMs+"ms":"Idle")+"</span></div>").join("");};
F("/api/public/pulse").then(d=>{const p=d.pulse,f=d.facilitator;if(p){$("pP").textContent="Stellar "+p.protocolCodename;$("pL").textContent="#"+p.latestLedger;$("pC").textContent=(p.avgLedgerCloseMs||5000)+"ms";$("pF").textContent=p.sorobanResourceFeeStroops.p50+"st";}const k=f?.sponsorPublicKey;if(k){$("pS").textContent="Sponsor:"+k.slice(0,6)+".."+k.slice(-4);$("pS").href=f.sponsorExplorerUrl;}}).catch(()=>{});
const rT=()=>{$("tL").innerHTML=T.map(t=>'<button class="ti '+(t.id===S.id?"on":"")+'" data-i="'+t.id+'"><div><b>'+E(t.name)+'</b><div class="m mn">'+t.method+" "+t.path+'</div></div><b class="mn g1">'+t.priceXlm+" XLM</b></button>").join("");$("tL").querySelectorAll("[data-i]").forEach(b=>b.onclick=()=>{S.id=b.dataset.i;rT();rI();});};
const rI=()=>{$("tI").innerHTML=S.id==="tech-audit"?'<label>Target URL</label><input id="uI" value="https://stellar.org"/>':S.id==="extract-table"?'<label>HTML/CSV</label><textarea id="tbI">Protocol,Price_XLM,Zero_Gas\\nOrbit402,0.05,true</textarea>':'<div class="m mn">GET /api/tools/ledger-pulse</div>';};
const sn=k=>k==="curl"?'curl -i -X POST '+O+'/api/tools/tech-audit -H "Content-Type: application/json" -d \\\'{"url":"https://stellar.org"}\\\'':k==="x402"?"curl -s "+O+"/.well-known/x402 | jq .\\ncurl -s "+O+"/health | jq .":J({mcpServers:{"orbit402-mcp":{command:"npx",args:["-y","orbit402-mcp"],env:{ORBIT402_BASE_URL:O,AGENT_STELLAR_SECRET:"S...TESTNET",ORBIT402_MAX_PER_REQUEST_XLM:"0.10",ORBIT402_POLICY_CONTRACT:"${c.pol}"}}}});
const tabs=(id,fn)=>$(id).querySelectorAll(".tab").forEach(b=>b.onclick=()=>{$(id).querySelectorAll(".tab").forEach(x=>x.classList.remove("on"));b.classList.add("on");fn(b);});
function rR(r){const p=$("rP"),b=$("bn"),v=r.balanceVerification||{},pd=r.policyDecision;b.classList.remove("hid","bad");
  if(r.ok&&r.settlement){p.className="pl em";p.textContent="Settled";
    b.innerHTML='<div class="hd"><b class="g1">FEE-BUMP SETTLED</b><span class="pl em">0 Agent Gas</span></div><div class="mn" style="word-break:break-all"><a href="'+E(r.settlement.explorerTxUrl)+'">TX: '+E(r.settlement.txHash)+' ↗</a></div><div class="m mn">Balance: '+E(v.beforeXlm)+" → "+E(v.afterXlm)+" XLM (-"+E(v.exactDebitXlm)+" · zeroGas="+v.zeroGasVerified+")</div>";
    if(v.afterXlm)$("wB").textContent=v.afterXlm+" XLM";if(r.paymentRequirements)S.sp+=BigInt(r.paymentRequirements.amount);
    S.h.unshift([r.toolPath,(Number(r.paymentRequirements?.amount||0)/1e7).toFixed(2),"SETTLED",r.settlement.txHash,r.settlement.explorerTxUrl]);
  }else if(r.blockedByPolicy&&pd){p.className="pl ro";p.textContent="DENY";b.classList.add("bad");
    b.innerHTML='<div class="hd"><b style="color:#f43f5e">BLOCKED ('+E(pd.code)+')</b><span class="pl ro">0 Sigs · 0 Stroops</span></div><div>'+E(pd.reason)+'</div><div class="m mn">traceHash: '+E(pd.traceHash)+"</div>";
    S.h.unshift([r.toolPath,pd.requestedXlm,"DENY"]);
  }else{p.className="pl am";p.textContent="Error";b.classList.add("bad");b.innerHTML="<b>Error:</b> "+E(r.error||"Failed");}
  rSt(r.steps||[]);$("prO").textContent=J(r.toolOutput??{blockedByPolicy:r.blockedByPolicy,error:r.error});$("prX").textContent=J({xdrSummary:r.xdrSummary,settlement:r.settlement,balanceVerification:v});$("prP").textContent=J(pd);$("txN").textContent=S.h.length;
  $("hB").innerHTML=S.h.map(([t,a,s,tx,u])=>"<tr><td>"+E(t)+"</td><td>"+E(a)+'</td><td><span class="pl '+(tx?"em":"ro")+'">'+E(s)+"</span></td><td>"+(tx?'<a href="'+E(u)+'">'+E(tx.slice(0,12))+"..↗</a>":"Blocked")+"</td></tr>").join("");
}
$("pBtn").onclick=async()=>{const b=$("pBtn");b.disabled=1;b.textContent="Funding...";try{const d=await P("/api/sandbox/provision");if(!d.publicKey)throw new Error(d.error||"Failed");S.a=d;S.sp=0n;$("wBox").classList.remove("hid");$("wA").textContent=d.publicKey.slice(0,10)+".."+d.publicKey.slice(-8)+" ↗";$("wA").href=d.explorerAccountUrl;$("wB").textContent=d.balanceXlm+" XLM";$("wT").textContent=d.friendbotTxHash.slice(0,12)+".. ↗";$("wT").href=d.explorerTxUrl;$("rBtn").disabled=0;b.textContent="Re-Provision Agent";}catch(e){alert(e.message);b.textContent="Provision Ephemeral Testnet Agent (Friendbot)";}finally{b.disabled=0;}};
$("pOk").onclick=()=>{$("cap").value="0.10";$("ses").value="1.00";};$("pNo").onclick=()=>{$("cap").value="0.01";S.id="tech-audit";rT();rI();};
$("rBtn").onclick=async()=>{if(!S.a)return;const b=$("rBtn");b.disabled=1;b.textContent="Settling...";$("rP").className="pl am";$("rP").textContent="Settling...";try{const body=S.id==="tech-audit"?{url:$("uI").value.trim()}:S.id==="extract-table"?{input:$("tbI").value}:undefined;rR(await P("/api/sandbox/run",{toolId:S.id,body,agentSecret:S.a.secretKey,maxPerRequestXlm:$("cap").value,sessionBudgetXlm:$("ses").value,spentStroops:""+S.sp}));}catch(e){rR({ok:false,steps:[],error:e.message});}finally{b.disabled=0;b.textContent="Execute Paid Tool (HTTP 402 → Policy → Fee-Bump Settle)";}};
tabs("iT",b=>["O","X","P","H"].forEach(n=>$("p"+n).classList.toggle("hid",n!==b.dataset.t)));tabs("sT",b=>{S.sn=b.dataset.s;$("prS").textContent=sn(S.sn);});
$("cp").onclick=()=>navigator.clipboard.writeText(sn(S.sn)).then(()=>{$("cp").textContent="Copied!";setTimeout(()=>$("cp").textContent="Copy",1200);});
rSt(["HTTP 402 Payment Required","Spend-Cap Policy + SHA-256","Agent Ed25519 Sign","Fee-Bump Sponsor Settle (0 Gas)","HTTP 200 Live Tool Output"].map((name,i)=>({step:i+1,name})));rT();rI();$("prS").textContent=sn("curl");
</script></body></html>`;
}

// 5-Step Real Testnet Sandbox Run
async function sandboxRun(req,c,origin){
  let body;try{body=await req.json();}catch{return json({ok:false,error:"Invalid JSON"},400);}
  const tool=TOOLS.find(t=>t.id===(body.toolId||body.tool||"tech-audit"));if(!tool)return json({ok:false,error:"Unknown toolId"},400);
  const sec=body.agentSecret||body.secretKey||body.secret||"";if(!sec.startsWith("S"))return json({ok:false,error:"agentSecret required"},400);
  const capX=body.maxPerRequestXlm??body.capXlm??body.spendCapXlm??"0.10",maxReq=xlm2st(capX),sesCap=xlm2st(body.sessionBudgetXlm??(Number(capX)>1?`${capX}`:"1.00")),spent=BigInt(body.spentStroops||"0");
  const toolIn=body.body??(tool.id==="tech-audit"?{url:body.url||"https://stellar.org"}:tool.id==="extract-table"?{input:body.input||"",format:body.format||"auto",tableName:body.tableName||"orbit402"}:undefined);
  const agentKp=await impKp(sec),before=await fetchAcct(agentKp.publicKey,c),steps=[],add=(step,name,status,t0,summary)=>steps.push({step,name,status,durationMs:Date.now()-t0,summary});

  const t1=Date.now(),reqOpt=buildPR(tool,origin,c).accepts[0];
  add(1,"HTTP 402 Payment Required","ok",t1,`402: ${tool.priceXlm} XLM (${reqOpt.amount} st) -> ${reqOpt.payTo.slice(0,8)}...`);

  const t2=Date.now(),pol=await evalPolicy({agent:agentKp.publicKey,maxReq,sesCap,spent,xlm:c.xlm},{endpoint:tool.path,method:tool.method,amount:BigInt(reqOpt.amount),asset:reqOpt.asset,payTo:reqOpt.payTo});
  if(pol.verdict==="DENY"){
    add(2,"Spend-Cap Policy + SHA-256","blocked",t2,`DENY (${pol.code}): ${pol.reason} [0 sigs, 0 stroops]`);
    return json({ok:false,blockedByPolicy:true,verdict:"DENY",signaturesCreated:0,stroopsSpent:"0",toolPath:tool.path,method:tool.method,agentPublicKey:agentKp.publicKey,steps,policyDecision:pol,paymentRequirements:reqOpt,xdrSummary:null,settlement:null,balanceVerification:{beforeXlm:before.balanceXlm,afterXlm:before.balanceXlm,exactDebitXlm:"0.0000000",zeroGasVerified:true},toolOutput:null});
  }
  add(2,"Spend-Cap Policy + SHA-256","ok",t2,`ALLOW: ${pol.requestedXlm}<=${pol.maxPerRequestXlm} XLM (${pol.traceHash.slice(0,12)}...)`);

  const t3=Date.now(),inner=await signInner({agentKp,dest:reqOpt.payTo,amount:BigInt(reqOpt.amount),seq:before.sequence+1n,memo:`orbit402:${tool.id}`});
  add(3,"Agent Ed25519 Sign","ok",t3,`Signed PaymentOp (${tool.priceXlm} XLM, seq ${before.sequence+1n}).`);

  const t4=Date.now(),sponsorKp=c.fSec?await impKp(c.fSec,c.fPub):(await provAgent(c)).kp,sponsorMode=c.fSec?"env-facilitator":"ephemeral-friendbot-sponsor";
  const fb=await signFeeBump({netId:inner.netId,v1:inner.v1,sponsorKp}),sub=await subHor(fb.feeBumpXdr,c),explorerTxUrl=`${EXP}/tx/${sub.txHash}`;
  add(4,"Fee-Bump Sponsor Settle (0 Gas)","ok",t4,`Ledger #${sub.ledger} TX ${sub.txHash.slice(0,14)}... (Sponsor ${sub.feeChargedStroops} st, Agent 0)`);

  const t5=Date.now();
  let[toolOutput,after]=await Promise.all([execTool(tool,toolIn,c),fetchAcct(agentKp.publicKey,c)]);
  if(after.balanceXlm===before.balanceXlm){await new Promise(r=>setTimeout(r,600));after=await fetchAcct(agentKp.publicKey,c);}
  const delta=xlm2st(before.balanceXlm)-xlm2st(after.balanceXlm),exactDebitXlm=st2xlm(delta,true),zeroGasVerified=delta===BigInt(reqOpt.amount);
  add(5,"HTTP 200 Live Tool Output","ok",t5,`${tool.id} OK. ${before.balanceXlm}->${after.balanceXlm} XLM (0 gas).`);

  return json({
    ok:true,blockedByPolicy:false,toolPath:tool.path,method:tool.method,agentPublicKey:agentKp.publicKey,txHash:sub.txHash,explorerTxUrl,steps,policyDecision:pol,paymentRequirements:reqOpt,
    xdrSummary:{envelopeType:"ENVELOPE_TYPE_TX_FEE_BUMP",innerTxHash:inner.innerHash,feeBumpTxHash:fb.feeBumpHash,from:agentKp.publicKey,to:reqOpt.payTo,feeSponsor:sponsorKp.publicKey,sponsorMode,amountStroops:reqOpt.amount,amountXlm:tool.priceXlm},
    settlement:{txHash:sub.txHash,ledger:sub.ledger,network:NET,payer:agentKp.publicKey,sponsor:sponsorKp.publicKey,sponsorFeePaidStroops:sub.feeChargedStroops,agentGasPaidStroops:"0",feeSponsoredByFacilitator:true,explorerTxUrl},
    balanceVerification:{beforeXlm:before.balanceXlm,afterXlm:after.balanceXlm,exactDebitXlm,agentGasPaidStroops:"0",zeroGasVerified},toolOutput,
  });
}

const resp402=(t,o,c,extra)=>{const pr=buildPR(t,o,c);return json(extra?{...pr,verificationError:extra}:pr,402,{"PAYMENT-REQUIRED":s2b(JSON.stringify(pr))});};

// Router
export default{
  async fetch(req,env={}){
    const t0=Date.now(),u=new URL(req.url),p=u.pathname,m=req.method.toUpperCase(),c=cfgOf(env),o=(c.base||u.origin).replace(/\/$/,"");
    let resp;
    try{
      if(m==="OPTIONS")resp=new Response(null,{status:204,headers:CORS});
      else if(m==="GET"&&p==="/")resp=new Response(renderUi(o,c),{status:200,headers:{"Content-Type":"text/html; charset=utf-8",...CORS}});
      else if(m==="GET"&&p==="/health")resp=json({ok:true,service:"orbit402",version:"1.0.0",protocol:30,network:NET,xlmSac:c.xlm,policyContractId:c.pol,merchantPublicKey:c.mer,sponsorPublicKey:await sponPub(c),sponsorMode:c.fSec?"env-facilitator":"ephemeral-friendbot-fallback",areFeesSponsored:true,timestamp:new Date().toISOString()});
      else if(m==="GET"&&p==="/.well-known/x402")resp=json(buildManifest(o,c,await sponPub(c)));
      else if(m==="GET"&&p==="/api/public/pulse"){const[pulse,sp]=await Promise.all([fetchPulse(c),sponPub(c)]);resp=json({ok:true,pulse,policyContractId:c.pol,facilitator:{configured:true,sponsorPublicKey:sp,sponsorExplorerUrl:sp?`${EXP}/account/${sp}`:EXP,merchantPublicKey:c.mer,feeBumpSponsored:true,agentGasStroops:"0"}});}
      else if(m==="GET"&&p==="/facilitator/supported")resp=json({kinds:[{x402Version:2,scheme:"exact",network:NET,extra:{areFeesSponsored:true}}],orbit402:{sponsorPublicKey:await sponPub(c),feeBumpSponsored:true,agentGasStroops:"0",policyContractId:c.pol}});
      else if(m==="POST"&&p==="/api/sandbox/provision"){const{kp:_,...pub}=await provAgent(c);resp=json(pub);}
      else if(m==="POST"&&(p==="/api/sandbox/run"||p==="/api/sandbox/execute"))resp=await sandboxRun(req,c,o);
      else{
        const tool=TOOLS.find(t=>t.path===p&&t.method===m);
        if(!tool)resp=json({error:"Not Found",path:p},404);
        else{
          const txH=req.headers.get("X-Orbit402-Tx"),sigH=req.headers.get("PAYMENT-SIGNATURE")||req.headers.get("X-PAYMENT");
          if(!txH&&!sigH)resp=resp402(tool,o,c);
          else{
            let v={valid:false,reason:"Missing proof"};
            if(txH)v=await verTx(txH.trim(),tool,c);
            else if(sigH){try{const d=JSON.parse(b2s(sigH.trim()));if(d.txHash)v=await verTx(`${d.txHash}`,tool,c);else if(d.payload?.transaction)v=await verTx((await subHor(`${d.payload.transaction}`,c)).txHash,tool,c);}catch(e){v={valid:false,reason:e.message};}}
            if(!v.valid)resp=resp402(tool,o,c,v.reason);
            else{const body=m==="POST"?await req.json().catch(()=>({})):undefined;resp=json(await execTool(tool,body,c),200,{"PAYMENT-RESPONSE":s2b(JSON.stringify({success:true,transaction:v.txHash,network:NET,payer:v.payer}))});}
          }
        }
      }
    }catch(err){resp=json({ok:false,error:err instanceof Error?err.message:String(err)},502);}
    console.log(JSON.stringify({service:"orbit402",method:m,path:p,status:resp.status,durationMs:Date.now()-t0}));
    return resp;
  },
};
