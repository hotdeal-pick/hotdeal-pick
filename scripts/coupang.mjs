// 쿠팡 파트너스 Open API로 골드박스·카테고리 베스트를 불러와 미니앱 쿠팡 칸을 채웁니다.
// 키는 환경변수(COUPANG_ACCESS_KEY, COUPANG_SECRET_KEY)로만 받고, 절대 출력하지 않습니다.
// 기본은 미리보기(preview/ 폴더에만 씀). --apply 를 붙이면 index.html 을 바꿉니다.
// 토스 상품과 '쿠팡 단가최저'(unit) 칸은 건드리지 않습니다.
import crypto from "node:crypto";
import fs from "node:fs";

const ACCESS = process.env.COUPANG_ACCESS_KEY || "";
const SECRET = process.env.COUPANG_SECRET_KEY || "";
const SUB_ID = process.env.COUPANG_SUB_ID || "";
const APPLY = process.argv.includes("--apply");
const HOST = "https://api-gateway.coupang.com";
const BASE = "/v2/providers/affiliate_open_api/apis/openapi";

// 미니앱 분류 ← API 출처
const SOURCES = [
  { cat: "goldbox", prefix: "gb", platform: "쿠팡 골드박스", label: "골드박스", path: "/products/goldbox", limit: 0 },
  { cat: "appliance", prefix: "ap", platform: "쿠팡 가전·디지털", label: "가전디지털 베스트", path: "/products/bestcategories/1016", limit: 50 },
  { cat: "food", prefix: "fd", platform: "쿠팡 식품", label: "식품 베스트", path: "/products/bestcategories/1012", limit: 100 },
  { cat: "beauty", prefix: "bt", platform: "쿠팡 뷰티·건강", label: "뷰티 베스트", path: "/products/bestcategories/1010", limit: 50 },
  { cat: "home", prefix: "hm", platform: "쿠팡 생활·주방", label: "생활용품 베스트", path: "/products/bestcategories/1014", limit: 30 },
  { cat: "home", prefix: "hm", platform: "쿠팡 생활·주방", label: "주방용품 베스트", path: "/products/bestcategories/1013", limit: 30 },
  { cat: "fashion", prefix: "fs", platform: "쿠팡 패션", label: "여성패션 베스트", path: "/products/bestcategories/1001", limit: 30 },
  { cat: "fashion", prefix: "fs", platform: "쿠팡 패션", label: "남성패션 베스트", path: "/products/bestcategories/1002", limit: 30 },
  { cat: "kids", prefix: "kd", platform: "쿠팡 유아·키즈", label: "출산·유아동 베스트", path: "/products/bestcategories/1011", limit: 30 },
  { cat: "kids", prefix: "kd", platform: "쿠팡 유아·키즈", label: "유아동패션 베스트", path: "/products/bestcategories/1030", limit: 30 },
  { cat: "sports", prefix: "sp", platform: "쿠팡 스포츠·레저", label: "스포츠·레저 베스트", path: "/products/bestcategories/1017", limit: 30 },
  { cat: "pet", prefix: "pt", platform: "쿠팡 반려동물", label: "반려동물 베스트", path: "/products/bestcategories/1029", limit: 30 },
];
// 미니앱 분류 순서 (unit 단가최저는 사이트에서 숨겼지만 데이터는 남겨 둠)
const ORDER = ["goldbox", "unit", "appliance", "food", "fresh", "beauty", "home", "fashion", "kids", "sports", "pet", "toss"];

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

const log = [];
async function call(path, params) {
  const q = new URLSearchParams(params).toString();
  // 공식 예제마다 /v1 이 붙기도 해서, 404면 /v1 경로로 한 번 더 시도
  for (const base of [BASE, BASE + "/v1"]) {
    const full = base + path;
    const t0 = Date.now();
    let status = 0, text = "";
    try {
      const res = await fetch(HOST + full + (q ? "?" + q : ""), {
        headers: { Authorization: authHeader("GET", full, q), "Content-Type": "application/json;charset=UTF-8" },
      });
      status = res.status;
      text = await res.text();
    } catch (e) {
      text = "네트워크 오류: " + e.message;
    }
    let body = null;
    try { body = JSON.parse(text); } catch {}
    log.push({ path: full, status, ms: Date.now() - t0, rCode: body?.rCode, rMessage: body?.rMessage, sample: body ? undefined : text.slice(0, 200) });
    if (status === 404) continue;
    return { status, body };
  }
  return { status: 404, body: null };
}

function asList(body) {
  const d = body?.data;
  if (Array.isArray(d)) return d;
  if (Array.isArray(d?.productData)) return d.productData;
  return [];
}

function kstDateLabel() {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
}

const fmt = (n) => Number(n).toLocaleString("ko-KR");

function toItem(src, p, i, today) {
  const price = Number(p.productPrice) || 0;
  const orig = Number(p.originalPrice ?? p.basePrice ?? 0) || 0;
  let disc = Number(p.discountRate ?? 0) || 0;
  if (!disc && orig > price && price > 0) disc = Math.round((1 - price / orig) * 100);
  const tags = [];
  if (src.cat === "goldbox") tags.push("오늘의 특가");
  else if (p.rank) tags.push(`${src.label} ${p.rank}위`);
  if (p.isRocket) tags.push("로켓배송");
  if (disc > 0 && src.cat !== "goldbox") tags.push(`정가 대비 ${disc}%↓`);
  const reason = orig > price && disc > 0
    ? `${today} 기준 ${fmt(price)}원(정가 ${fmt(orig)}원, ${disc}% 할인)입니다.`
    : `${today} 기준 ${fmt(price)}원입니다.`;
  return {
    id: `${src.prefix}_${i + 1}`,
    img: p.productImage || "",
    cat: src.cat,
    platform: src.platform,
    kind: p.categoryName || src.label,
    icon: "bag",
    title: String(p.productName || "").trim(),
    desc: tags.join(" · ") || src.label,
    price,
    orig: orig > price ? orig : 0,
    disc: orig > price ? disc : 0,
    unit: "",
    reason,
    checks: [
      "가격과 재고는 실시간으로 바뀔 수 있으니 주문 전 확인하세요.",
      "옵션과 구성 수량이 맞는지 확인하세요.",
    ],
    url: p.productUrl || "",
  };
}

async function main() {
  if (!ACCESS || !SECRET) {
    console.error("COUPANG_ACCESS_KEY / COUPANG_SECRET_KEY 비밀값이 비어 있어요.");
    process.exit(1);
  }
  const today = kstDateLabel();
  const fetched = {};
  const rawKeys = {};
  for (const src of SOURCES) {
    const params = {};
    if (src.limit) params.limit = String(src.limit);
    if (SUB_ID) params.subId = SUB_ID;
    params.imageSize = "512x512";
    const { status, body } = await call(src.path, params);
    const list = status === 200 && body?.rCode === "0" ? asList(body) : [];
    if (list[0]) rawKeys[src.cat] = Object.keys(list[0]);
    // 같은 분류에 여러 출처(생활+주방)를 합칠 때는 이어 붙이고, 같은 상품은 한 번만
    const prev = fetched[src.cat] || [];
    const seen = new Set(prev.map((it) => it.pid || it.title));
    const add = list
      .map((p, i) => ({ ...toItem(src, p, i, today), pid: String(p.productId ?? "") }))
      .filter((it) => it.title && it.url && it.price > 0 && !seen.has(it.pid || it.title));
    fetched[src.cat] = [...prev, ...add].map((it, i) => ({ ...it, id: `${src.prefix}_${i + 1}` }));
  }

  // 식품 베스트 중 쿠팡이 '로켓프레시'로 분류한 상품은 프레시 칸으로 옮기고, 식품 칸엔 나머지만 (라오님 결정 2026-12-18)
  if (fetched.food?.length) {
    const isFresh = (it) => it.kind === "로켓프레시";
    fetched.fresh = fetched.food.filter(isFresh).map((it, i) => ({ ...it, cat: "fresh", platform: "쿠팡 프레시", id: `fr_${i + 1}` }));
    fetched.food = fetched.food.filter((it) => !isFresh(it)).map((it, i) => ({ ...it, id: `fd_${i + 1}` }));
  }
  const CATS = [...new Set([...SOURCES.map((s) => s.cat), "fresh"])].filter((c) => fetched[c]);
  const NAME = { fresh: "쿠팡 프레시" };
  for (const s of SOURCES) NAME[s.cat] = s.platform;

  fs.mkdirSync("preview", { recursive: true });
  fs.writeFileSync("preview/coupang_preview.json", JSON.stringify({ calls: log, rawKeys, items: fetched }, null, 2));

  const lines = ["## 쿠팡 API 시험 결과", "", "| 호출 | 상태 | rCode | 메시지 | 걸린 시간 |", "|---|---|---|---|---|"];
  for (const l of log) lines.push(`| ${l.path} | ${l.status} | ${l.rCode ?? ""} | ${(l.rMessage ?? l.sample ?? "").toString().replace(/\|/g, "/").slice(0, 80)} | ${l.ms}ms |`);
  lines.push("", "| 분류 | 받은 상품 수 | 첫 상품 |", "|---|---|---|");
  for (const cat of CATS) {
    const a = fetched[cat];
    lines.push(`| ${NAME[cat]} | ${a.length} | ${a[0] ? `${a[0].title.slice(0, 40)} / ${fmt(a[0].price)}원` : "-"} |`);
  }
  lines.push("", "응답 필드: " + JSON.stringify(rawKeys));
  for (const cat of CATS) {
    const a = fetched[cat].slice(0, 5);
    if (!a.length) continue;
    lines.push("", `### ${NAME[cat]} 앞 5개`);
    for (const it of a) {
      const host = (u) => { try { return new URL(u).host; } catch { return "-"; } };
      lines.push(`- ${it.title.slice(0, 50)} / ${fmt(it.price)}원 / ${it.desc} / 링크 ${host(it.url)}${new URL(it.url).pathname.slice(0, 12)} / 사진 ${host(it.img)}`);
    }
  }
  const summary = lines.join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + "\n");

  // index.html 갱신본 만들기 (받은 분류만 교체, 못 받은 분류는 기존 그대로)
  const html = fs.readFileSync("index.html", "utf8");
  const re = /const ITEMS = (\[[\s\S]*?\]);\n\nconst SVGS/;
  const m = html.match(re);
  if (!m) throw new Error("index.html 에서 ITEMS 를 못 찾았어요.");
  const items = eval(m[1]);
  for (const c in fetched) fetched[c] = fetched[c].map(({ pid, ...rest }) => rest);
  const replaced = CATS.filter((c) => fetched[c].length > 0);
  const next = [];
  for (const cat of ORDER) {
    if (replaced.includes(cat)) next.push(...fetched[cat]);
    else next.push(...items.filter((it) => it.cat === cat));
  }
  for (const it of items) if (!next.includes(it) && !replaced.includes(it.cat) && !ORDER.includes(it.cat)) next.push(it);
  const body = JSON.stringify(next, null, 2).replace(/^(\s*)"([A-Za-z_]\w*)": /gm, "$1$2: ");
  const k = new Date(Date.now() + 9 * 3600 * 1000);
  const ymd = k.toISOString().slice(0, 10);
  const longDate = `${k.getUTCFullYear()}년 ${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일`;
  const out = html
    .replace(re, () => `const ITEMS = ${body};\n\nconst SVGS`)
    .replace(/(<div class="controls-head">[\s\S]*?<span>)\d{4}-\d{2}-\d{2} 기준/, `$1${ymd} 기준`)
    .replace(/(<p class="hero-sub">)\d{4}년 \d{1,2}월 \d{1,2}일 기준/, `$1${longDate} 기준`);
  fs.writeFileSync("preview/index.preview.html", out);
  if (APPLY) {
    if (!replaced.length) { console.error("받은 상품이 없어 index.html 은 그대로 둡니다."); process.exit(1); }
    fs.writeFileSync("index.html", out);
    console.log(`index.html 갱신: ${replaced.join(", ")}`);
  }
  if (!replaced.length) process.exit(2);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
