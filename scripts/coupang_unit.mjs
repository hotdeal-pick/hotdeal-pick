// 시험용: 쿠팡 검색 API로 생필품을 찾아 상품명에서 용량·수량을 읽고 단가를 계산합니다.
// 사이트(index.html)는 건드리지 않고 결과만 출력합니다. 키는 출력하지 않습니다.
import crypto from "node:crypto";
import fs from "node:fs";

const ACCESS = process.env.COUPANG_ACCESS_KEY || "";
const SECRET = process.env.COUPANG_SECRET_KEY || "";
const HOST = "https://api-gateway.coupang.com";
const PATH = "/v2/providers/affiliate_open_api/apis/openapi/products/search";

// 품목: 검색어, 단가 기준(m·매·ml·g)과 묶음 크기
const KINDS = [
  { kind: "화장지", base: "m", per: 10 },
  { kind: "물티슈", base: "매", per: 100 },
  { kind: "세탁세제", base: "ml", per: 100 },
  { kind: "섬유유연제", base: "ml", per: 100 },
  { kind: "주방세제", base: "ml", per: 100 },
  { kind: "샴푸", base: "ml", per: 100 },
  { kind: "치약", base: "g", per: 100 },
  { kind: "키친타올", base: "매", per: 100 },
  { kind: "바디워시", base: "ml", per: 100 },
  { kind: "핸드워시", base: "ml", per: 100 },
];

function signedDate() {
  const d = new Date(), p = (n) => String(n).padStart(2, "0");
  return `${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}
async function search(keyword) {
  const q = new URLSearchParams({ keyword, limit: "10" }).toString();
  const dt = signedDate();
  const sig = crypto.createHmac("sha256", SECRET).update(dt + "GET" + PATH + q).digest("hex");
  const res = await fetch(`${HOST}${PATH}?${q}`, {
    headers: { Authorization: `CEA algorithm=HmacSHA256, access-key=${ACCESS}, signed-date=${dt}, signature=${sig}` },
  });
  const text = await res.text();
  let body = null; try { body = JSON.parse(text); } catch {}
  return { status: res.status, rCode: body?.rCode, rMessage: body?.rMessage, list: body?.data?.productData || (Array.isArray(body?.data) ? body.data : []) };
}

// 상품명에서 양 읽기: 한 개의 양(ml·g·m·매) × 묶음 수(롤·개·입·팩·병·매입 등)
function parse(name, base) {
  const t = name.replace(/,/g, " ").replace(/\s+/g, " ");
  const num = (s) => parseFloat(s);
  let amount = null;
  if (base === "ml") {
    const m = t.match(/(\d+(?:\.\d+)?)\s*(ml|mL|ML|L|l|리터)(?![a-z])/);
    if (m) amount = /ml/i.test(m[2]) ? num(m[1]) : num(m[1]) * 1000;
    else { const g = t.match(/(\d+(?:\.\d+)?)\s*(kg|g)(?![a-z])/); if (g) amount = g[2] === "kg" ? num(g[1]) * 1000 : num(g[1]); }
  } else if (base === "g") {
    const m = t.match(/(\d+(?:\.\d+)?)\s*(kg|g)(?![a-z])/);
    if (m) amount = m[2] === "kg" ? num(m[1]) * 1000 : num(m[1]);
  } else if (base === "m") {
    const m = t.match(/(\d+(?:\.\d+)?)\s*m(?![a-zl])/);
    if (m) amount = num(m[1]);
  } else if (base === "매") {
    const m = t.match(/(\d+)\s*매(?:입)?/);
    if (m) amount = num(m[1]);
  }
  if (!amount) return null;
  // 묶음 수: 롤·개·입·팩·병·박스·세트 숫자 모두 곱함 (매는 위에서 썼으니 제외)
  let mult = 1;
  const re = /(\d+)\s*(롤|개입|개|입|팩|병|박스|세트|통|봉)(?![가-힣])/g;
  let m; const seen = [];
  while ((m = re.exec(t))) { const n = num(m[1]); if (n > 0 && n < 1000) { mult *= n; seen.push(m[0]); } }
  return { amount, mult, total: amount * mult, seen };
}

const fmt = (n) => Math.round(n).toLocaleString("ko-KR");

async function main() {
  if (!ACCESS || !SECRET) { console.error("키 비밀값이 비어 있어요."); process.exit(1); }
  const out = ["## 쿠팡 단가 계산 시험", ""];
  let total = 0, ok = 0;
  const best = [];
  for (const k of KINDS) {
    const r = await search(k.kind);
    out.push(`### ${k.kind} (상태 ${r.status}, rCode ${r.rCode}, ${r.list.length}개)`);
    if (r.rCode !== "0") out.push(`- 메시지: ${String(r.rMessage || "").slice(0, 120)}`);
    const rows = [];
    for (const p of r.list) {
      total++;
      const price = Number(p.productPrice) || 0;
      const q = parse(String(p.productName || ""), k.base);
      if (!q || !price) { out.push(`- 계산 못 함: ${String(p.productName).slice(0, 60)} / ${fmt(price)}원`); continue; }
      ok++;
      const unit = (price / q.total) * k.per;
      rows.push({ name: p.productName, price, unit, q });
    }
    rows.sort((a, b) => a.unit - b.unit);
    for (const x of rows) out.push(`- ${x.name.slice(0, 60)} / ${fmt(x.price)}원 / 총 ${fmt(x.q.total)}${k.base} (${x.q.amount}${k.base}×${x.q.mult}) → **${k.per}${k.base}당 ${fmt(x.unit)}원**`);
    if (rows[0]) best.push(`${k.kind}: ${rows[0].name.slice(0, 40)} ${k.per}${k.base}당 ${fmt(rows[0].unit)}원`);
    out.push("");
    await new Promise((s) => setTimeout(s, 1500));
  }
  out.push(`## 합계: ${total}개 중 ${ok}개 계산됨`, "", ...best.map((b) => "- " + b));
  const text = out.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + "\n");
}
main().catch((e) => { console.error(e.message); process.exit(1); });
