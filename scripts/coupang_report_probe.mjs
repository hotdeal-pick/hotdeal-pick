// 쿠팡 파트너스 실적 리포트 API가 이 키로 되는지만 확인하는 시험입니다.
// 저장소가 공개라 로그도 누구나 볼 수 있으므로, 숫자(클릭·주문·수익)와 상품 이름은 절대 출력하지 않습니다.
// 출력하는 것: 호출 상태, 결과 코드, 내용이 있는지 없는지, 필드 이름뿐 (줄 수도 주문 수를 드러내므로 안 씀).
import crypto from "node:crypto";

const ACCESS = process.env.COUPANG_ACCESS_KEY || "";
const SECRET = process.env.COUPANG_SECRET_KEY || "";
const HOST = "https://api-gateway.coupang.com";
const BASE = "/v2/providers/affiliate_open_api/apis/openapi";

function signedDate() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${String(d.getUTCFullYear()).slice(2)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}
function authHeader(method, path, query) {
  const dt = signedDate();
  const sig = crypto.createHmac("sha256", SECRET).update(dt + method + path + query).digest("hex");
  return `CEA algorithm=HmacSHA256, access-key=${ACCESS}, signed-date=${dt}, signature=${sig}`;
}
function kstYmd(daysAgo) {
  const d = new Date(Date.now() + 9 * 3600 * 1000 - daysAgo * 86400 * 1000);
  return d.toISOString().slice(0, 10).replace(/-/g, "");
}

async function main() {
  if (!ACCESS || !SECRET) { console.error("비밀값이 비어 있어요."); process.exit(1); }
  const params = { startDate: kstYmd(7), endDate: kstYmd(1) };
  const q = new URLSearchParams(params).toString();
  const lines = [`## 쿠팡 실적 리포트 API 시험 (${params.startDate}~${params.endDate}, 숫자는 출력 안 함)`, "", "| 리포트 | 상태 | rCode | 받은 내용 | 필드 이름 |", "|---|---|---|---|---|"];
  for (const name of ["clicks", "orders", "cancels", "commission"]) {
    let status = 0, body = null, used = "";
    for (const base of [BASE, BASE + "/v1"]) {
      const full = `${base}/reports/${name}`;
      used = full.replace(BASE, "");
      try {
        const res = await fetch(`${HOST}${full}?${q}`, { headers: { Authorization: authHeader("GET", full, q), "Content-Type": "application/json;charset=UTF-8" } });
        status = res.status;
        try { body = JSON.parse(await res.text()); } catch { body = null; }
      } catch { status = -1; }
      if (status !== 404) break;
    }
    const data = Array.isArray(body?.data) ? body.data : [];
    const keys = data[0] ? Object.keys(data[0]).join(", ") : "-";
    const msg = body?.rCode && body.rCode !== "0" ? ` (${String(body.rMessage || "").slice(0, 60)})` : "";
    lines.push(`| ${used} | ${status} | ${body?.rCode ?? "-"}${msg} | ${data.length ? "있음" : "없음"} | ${keys} |`);
  }
  console.log(lines.join("\n"));
}
main().catch((e) => { console.error("오류: " + e.message); process.exit(1); });
