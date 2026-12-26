// 그림 파일 만들기: 벡터 원화(SVG)를 브라우저로 구워 web/art/*.webp 로 저장한다.
//   node tools/build-art.mjs              전부 굽기
//   node tools/build-art.mjs block coin   고른 것만 굽기
// 게임은 이 파일들을 그대로 불러 쓴다 (web/art.ts). 원화를 고치면 다시 돌리고 npm run build:web.
// 같은 이름의 webp를 다른 그림(직접 그린 그림, 외주 그림)으로 바꿔 넣어도 된다: 크기 비율만 맞추면 된다.
import { toWebp } from "./webp.mjs";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)("playwright");
const INK = "#170f3a";

/* ───────────── 그리기 도우미 ───────────── */

/** 씨앗 고정 난수 (그림이 돌릴 때마다 같게) */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const n1 = (v) => Number(v.toFixed(1));
/** 중심에서 각도(도)와 거리로 찍은 점 */
const polar = (cx, cy, r, deg) => [cx + Math.cos((deg * Math.PI) / 180) * r, cy + Math.sin((deg * Math.PI) / 180) * r];
const pts = (p) => p.map(([x, y]) => `${n1(x)},${n1(y)}`).join(" ");
const poly = (p) => `M${p.map(([x, y]) => `${n1(x)} ${n1(y)}`).join("L")}Z`;
/** 모서리를 둥글린 다각형 */
function roundPoly(p, r) {
  let d = "";
  p.forEach((b, i) => {
    const a = p[(i + p.length - 1) % p.length];
    const c = p[(i + 1) % p.length];
    const to = (q) => {
      const l = Math.hypot(q[0] - b[0], q[1] - b[1]);
      const k = Math.min(r, l / 2) / l;
      return `${n1(b[0] + (q[0] - b[0]) * k)} ${n1(b[1] + (q[1] - b[1]) * k)}`;
    };
    d += `${i ? "L" : "M"}${to(a)}Q${n1(b[0])} ${n1(b[1])} ${to(c)}`;
  });
  return d + "Z";
}
/** 호: 각도 a0에서 a1까지 (도, 시계 방향) */
const arc = (cx, cy, r, a0, a1) => {
  const [x0, y0] = polar(cx, cy, r, a0);
  const [x1, y1] = polar(cx, cy, r, a1);
  return `M${n1(x0)} ${n1(y0)}A${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${n1(x1)} ${n1(y1)}`;
};
const starPts = (cx, cy, r, inner = 0.5, n = 5) => Array.from({ length: n * 2 }, (_, k) => polar(cx, cy, k % 2 ? r * inner : r, (k * 180) / n - 90));
/** 네 갈래 반짝이 (안으로 휜 곡선) */
const spark = (cx, cy, r) => `M${n1(cx)} ${n1(cy - r)}Q${n1(cx)} ${n1(cy)} ${n1(cx + r)} ${n1(cy)}Q${n1(cx)} ${n1(cy)} ${n1(cx)} ${n1(cy + r)}Q${n1(cx)} ${n1(cy)} ${n1(cx - r)} ${n1(cy)}Q${n1(cx)} ${n1(cy)} ${n1(cx)} ${n1(cy - r)}Z`;
/** 색 섞기 (t=0이면 a, 1이면 b) */
const mix = (a, b, t) => {
  const v = (h, i) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(v(a, i) + (v(b, i) - v(a, i)) * t).toString(16).padStart(2, "0")).join("");
};
/** 그라데이션: 색 목록은 [위치, 색, 불투명도] */
const stops = (list) => list.map(([o, c, a = 1]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`).join("");
const lin = (id, list, x1 = 0, y1 = 0, x2 = 0, y2 = 1) => `<linearGradient id="${id}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${stops(list)}</linearGradient>`;
const rad = (id, list, cx = 0.5, cy = 0.5, r = 0.5) => `<radialGradient id="${id}" cx="${cx}" cy="${cy}" r="${r}">${stops(list)}</radialGradient>`;
const blur = (id, s) => `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="${s}"/></filter>`;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
/** 고운 결 (넓은 그라데이션에 띠가 지지 않게) */
const GRAIN = (op) => `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 ${op} 0"/></filter>`;

/* ───────────── 경기장 바닥 (1920×1080, 스테이지 묶음마다 한 장) ─────────────
 * 위에 밝은 방울이 올라가므로 아주 어둡고 대비가 낮아야 한다.
 * 게임에서는 타일 한 칸이 화면에서 130~170px로 크게 보인다. 볼록한 명암이나 둥근 원판을 넣으면
 * 쿠션·구멍·장애물로 읽히므로, 평평한 바닥에 얇은 무늬만 둔다.
 * 묶음마다 타일 모양과 가운데 문양이 다르다: 1 사탕 퀼트(팔각+마름모), 2 벌집, 3 비스듬한 마름모 젤리, 4 별과 십자(끝없는 밤). */
const FLOORS = [
  { seed: 101, kind: "quilt", tiles: ["#171c56", "#161a51", "#191f5a", "#15194e"], gem: ["#1d2262", "#20205f"], grout: "#10143f", glow: "#7ee8ff", glow2: "#ff8fcf", line: "#9fd8ff" },
  { seed: 202, kind: "hex", tiles: ["#241757", "#221652", "#27195b", "#21144e"], gem: ["#2e1a5b", "#2b1a5b"], grout: "#170e3d", glow: "#ff8fcf", glow2: "#b78bff", line: "#ffb8e2" },
  { seed: 303, kind: "diamond", tiles: ["#0d2445", "#0c2242", "#0e2748", "#0c203e"], gem: ["#0f2c49", "#0f2a48"], grout: "#0b1e3a", glow: "#79ec9f", glow2: "#7ee8ff", line: "#a8f5d0" },
  // 끝없는 밤(16스테이지부터): 거의 검은 깊은 밤. 여덟 갈래 별과 십자가 맞물린 타일에 금빛 선
  { seed: 404, kind: "star", tiles: ["#0f0f2c", "#0d0d28", "#111130", "#0c0c25"], gem: ["#2a1f3a", "#261c37"], grout: "#07071a", glow: "#ffd98a", glow2: "#ff8a5a", line: "#ffe6a0" },
];

/** 소용돌이 사탕 무늬: 가운데서 휘어 나가는 부채꼴 n장 */
function swirl(cx, cy, r, n, twist, attrs) {
  let d = "";
  const edge = (a, k) => polar(cx, cy, r * k, a + twist * k);
  for (let i = 0; i < n; i++) {
    const a0 = (i * 360) / n;
    const a1 = a0 + 180 / n;
    const p = [];
    for (let k = 0; k <= 10; k++) p.push(edge(a0, k / 10));
    for (let k = 1; k < 4; k++) p.push(polar(cx, cy, r, a0 + twist + ((a1 - a0) * k) / 4));
    for (let k = 10; k > 0; k--) p.push(edge(a1, k / 10));
    d += poly(p);
  }
  return `<path d="${d}" ${attrs}/>`;
}

function floorTiles(t, r) {
  const W = 1920;
  const H = 1080;
  const cx = W / 2;
  const cy = H / 2;
  let defs = t.tiles.map((c, i) => lin(`t${i}`, [[0, mix(c, "#ffffff", 0.025)], [1, mix(c, t.grout, 0.14)]], 0.15, 0, 0.8, 1)).join("");
  defs += t.gem.map((c, i) => lin(`g${i}`, [[0, mix(c, "#ffffff", 0.03)], [1, mix(c, t.grout, 0.14)]], 0.2, 0, 0.8, 1)).join("");
  // 타일 가장자리: 왼쪽 위는 빛, 오른쪽 아래는 그늘
  defs += lin("edge", [[0, "#ffffff", 0.055], [0.45, "#ffffff", 0.015], [0.7, "#000000", 0.02], [1, "#000000", 0.09]], 0.1, 0, 0.9, 1);
  let out = "";
  const pick = (n) => Math.floor(r() * n);
  if (t.kind === "quilt") {
    const o = (h, k) => [[-h + k, -h], [h - k, -h], [h, -h + k], [h, h - k], [h - k, h], [-h + k, h], [-h, h - k], [-h, -h + k]];
    const dm = (h) => [[0, -h], [h, 0], [0, h], [-h, 0]];
    defs += `<path id="big" d="${roundPoly(o(57.5, 25), 13)}"/><path id="bigE" d="${roundPoly(o(53.5, 23), 12)}"/><path id="dia" d="${roundPoly(dm(25), 8)}"/><path id="diaE" d="${roundPoly(dm(20.5), 7)}"/>`;
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 16; i++) {
        const c = (i + j) % 2 ? pick(2) : 2 + pick(2);
        out += `<g transform="translate(${i * 120 + 60} ${j * 120 + 60})"><use href="#big" fill="url(#t${c})"/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/></g>`;
      }
    for (let j = 0; j <= 9; j++)
      for (let i = 0; i <= 16; i++)
        out += `<g transform="translate(${i * 120} ${j * 120})"><use href="#dia" fill="url(#g${(i + j) % 2})"/><use href="#diaE" fill="none" stroke="url(#edge)" stroke-width="3"/></g>`;
  } else if (t.kind === "hex") {
    const R = 120 / Math.sqrt(3);
    const hex = (q) => Array.from({ length: 6 }, (_, k) => polar(0, 0, q, k * 60 - 90));
    defs += `<path id="big" d="${roundPoly(hex(R - 2.5), 15)}"/><path id="bigE" d="${roundPoly(hex(R - 7), 13)}"/><path id="in" d="${roundPoly(hex(R * 0.5), 9)}"/>`;
    for (let j = -6; j <= 6; j++)
      for (let i = -9; i <= 9; i++) {
        const x = cx + i * 120 + (j % 2 ? 60 : 0);
        const y = cy + j * R * 1.5;
        const flower = (i - (j - (j & 1)) / 2 + j * 2 + 300) % 3 === 0;
        out += `<g transform="translate(${n1(x)} ${n1(y)})"><use href="#big" fill="url(#${flower ? "g" + pick(2) : "t" + pick(4)})"${flower ? ` fill-opacity="0.72"` : ""}/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/>${flower ? `<use href="#in" fill="none" stroke="${t.line}" stroke-opacity="0.06" stroke-width="2.5"/>` : ""}</g>`;
      }
  } else if (t.kind === "star") {
    // 여덟 갈래 별: 네 꼭짓점이 옆 별과 맞닿고 그 사이가 십자가 된다
    const star = (q) => Array.from({ length: 16 }, (_, k) => polar(0, 0, k % 2 ? q * 0.765 : q, k * 22.5));
    defs += `<path id="big" d="${roundPoly(star(59), 5)}"/><path id="bigE" d="${roundPoly(star(54), 5)}"/><path id="in" d="${roundPoly(star(26), 3)}"/><path id="crs" d="${roundPoly([[-13, -52], [13, -52], [13, -13], [52, -13], [52, 13], [13, 13], [13, 52], [-13, 52], [-13, 13], [-52, 13], [-52, -13], [-13, -13]], 9)}"/>`;
    for (let j = 0; j <= 9; j++)
      for (let i = 0; i <= 16; i++)
        out += `<g transform="translate(${i * 120} ${j * 120})"><path d="M-60 -60H60V60H-60Z" fill="url(#g${(i + j) % 2})"/><use href="#crs" fill="none" stroke="url(#edge)" stroke-width="3" transform="rotate(45) scale(0.62)"/></g>`;
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 16; i++)
        out += `<g transform="translate(${i * 120 + 60} ${j * 120 + 60})"><use href="#big" fill="url(#t${pick(4)})" stroke="${t.grout}" stroke-width="5"/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/>${(i + j * 2) % 3 === 0 ? `<use href="#in" fill="none" stroke="${t.line}" stroke-opacity="0.075" stroke-width="2.5"/>` : ""}</g>`;
    // 별자리: 가는 금선으로 이은 별
    for (const list of [[[210, 250], [330, 190], [450, 250], [520, 380], [400, 420]], [[1430, 210], [1560, 270], [1650, 200], [1740, 330]], [[250, 800], [370, 720], [470, 830], [610, 790]], [[1330, 830], [1450, 760], [1570, 850], [1700, 780], [1650, 650]]]) {
      out += `<path d="M${list.map((q) => q.join(" ")).join("L")}" fill="none" stroke="${t.line}" stroke-opacity="0.12" stroke-width="2.5" stroke-dasharray="1 9" stroke-linecap="round"/>`;
      for (const [x, y] of list) out += `<path d="${spark(x, y, 13)}" fill="${t.line}" fill-opacity="0.36"/>`;
    }
  } else {
    // 비스듬히 깔린 둥근 마름모 (방울과 헷갈리지 않게 둥근 타일은 쓰지 않는다). 한 줄 걸러 안쪽에 물방울 무늬
    const dm = (h) => [[0, -h], [h, 0], [0, h], [-h, 0]];
    defs += `<path id="big" d="${roundPoly(dm(78), 15)}"/><path id="bigE" d="${roundPoly(dm(72.5), 13)}"/>`;
    const drop = "M0 -25C5 -13 17 -4 17 8A17 17 0 0 1 -17 8C-17 -4 -5 -13 0 -25Z";
    for (let j = -7; j <= 7; j++)
      for (let i = -7; i <= 7; i++) {
        const x = cx + i * 160 + (j % 2 ? 80 : 0);
        const y = cy + j * 80;
        const wet = j % 2 !== 0 && (i + (j - 1) / 2) % 2 === 0 && Math.hypot(x - cx, y - cy) > EMBLEM_R + 30;
        out += `<g transform="translate(${x} ${y})"><use href="#big" fill="url(#${wet ? "g" + pick(2) : "t" + pick(4)})"/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/>${wet ? `<path d="${drop}" fill="none" stroke="${t.line}" stroke-opacity="0.075" stroke-width="2.5"/>` : ""}</g>`;
      }
  }
  return { defs, out };
}

/** 가운데 문양의 반지름 */
const EMBLEM_R = 150;
/** 가운데 문양: 바닥에 얇은 선으로만 새긴 별과 고리 (면을 채우거나 그늘을 넣으면 단상처럼 솟아 보인다) */
function floorEmblem(t, cx, cy) {
  const line = (d, op, w = 3) => `<path d="${d}" fill="none" stroke="${t.line}" stroke-opacity="${op}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"/>`;
  const ring = (q, op, w = 3, dash = "") => `<circle cx="${cx}" cy="${cy}" r="${q}" fill="none" stroke="${t.line}" stroke-opacity="${op}" stroke-width="${w}" stroke-linecap="round"${dash && ` stroke-dasharray="${dash}"`}/>`;
  let o = ring(EMBLEM_R, 0.13, 3.5) + line(roundPoly(starPts(cx, cy + 4, 74, 0.52), 11), 0.14, 3.5);
  if (t.kind === "quilt") {
    // 별빛 살 다섯 갈래와 점선 고리
    o += ring(EMBLEM_R - 16, 0.09, 3, "1 14.2");
    for (let k = 0; k < 5; k++) o += line(`M${polar(cx, cy, 66, k * 72 - 54).map(n1)}L${polar(cx, cy, 116, k * 72 - 54).map(n1)}`, 0.09);
  } else if (t.kind === "hex") {
    // 꽃잎 다섯 장
    for (let k = 0; k < 5; k++) o += `<g transform="rotate(${k * 72 + 36} ${cx} ${cy})">${line(`M${cx} ${cy - 58}C${cx - 40} ${cy - 82} ${cx - 30} ${cy - 126} ${cx} ${cy - 130}C${cx + 30} ${cy - 126} ${cx + 40} ${cy - 82} ${cx} ${cy - 58}Z`, 0.08)}</g>`;
  } else if (t.kind === "star") {
    // 별 대신 초승달, 둘레에 차고 기우는 달
    const q = EMBLEM_R;
    o = ring(q, 0.15, 3.5) + ring(q - 38, 0.1, 3, "1 13") + line(`M${cx + 26} ${cy - 66}A72 72 0 1 0 ${cx + 62} ${cy + 38}A58 58 0 1 1 ${cx + 26} ${cy - 66}Z`, 0.17, 3.5) + line(roundPoly(starPts(cx + 34, cy - 10, 21, 0.5), 3), 0.15);
    for (let k = 0; k < 8; k++) {
      const [x, y] = polar(cx, cy, q - 19, k * 45);
      o += `<circle cx="${n1(x)}" cy="${n1(y)}" r="9" fill="${t.line}" fill-opacity="${[0.02, 0.05, 0.09, 0.13, 0.17, 0.13, 0.09, 0.05][k]}" stroke="${t.line}" stroke-opacity="0.13" stroke-width="2"/>`;
    }
  } else {
    // 물결 고리
    o += line(poly(Array.from({ length: 180 }, (_, k) => polar(cx, cy, EMBLEM_R - 27 + Math.sin((k / 180) * Math.PI * 2 * 15) * 6, k * 2))), 0.085);
  }
  return o;
}

function floorSvg(t) {
  const W = 1920;
  const H = 1080;
  const cx = W / 2;
  const cy = H / 2;
  const r = rng(t.seed);
  const { defs, out } = floorTiles(t, r);
  // 반짝이와 설탕 가루
  let deco = "";
  for (let i = 0; i < 70; i++) deco += `<circle cx="${n1(r() * W)}" cy="${n1(r() * H)}" r="${n1(1.2 + r() * 1.4)}" fill="${r() < 0.5 ? t.glow : t.glow2}" fill-opacity="${(0.08 + r() * 0.08).toFixed(2)}"/>`;
  for (let i = 0; i < 22; i++) deco += `<path d="${spark(r() * W, r() * H, 5 + r() * 6)}" fill="#fff" fill-opacity="${(0.08 + r() * 0.08).toFixed(2)}"/>`;
  // 경기장 선: 겹테, 가운데 줄, 모서리 호
  const court = (sw) => `<rect x="54" y="54" width="${W - 108}" height="${H - 108}" rx="54"${sw}/><path d="M54 244A190 190 0 0 0 244 54M${W - 244} 54A190 190 0 0 0 ${W - 54} 244M${W - 54} ${H - 244}A190 190 0 0 0 ${W - 244} ${H - 54}M244 ${H - 54}A190 190 0 0 0 54 ${H - 244}"${sw}/><path d="M${cx} 54V${cy - EMBLEM_R}M${cx} ${cy + EMBLEM_R}V${H - 54}"${sw}/>`;
  return svg(
    W,
    H,
    `<defs>${defs}
      ${rad("lamp", [[0, t.glow, 0.075], [0.45, t.glow, 0.03], [0.75, "#03041a", 0.08], [1, "#03041a", 0.5]], 0.5, 0.5, 0.68)}
      ${blur("soft", 80)}<filter id="glow" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feGaussianBlur stdDeviation="8"/></filter>
      ${GRAIN(0.022)}
    </defs>
    <rect width="${W}" height="${H}" fill="${t.grout}"/>
    ${out}
    <g filter="url(#soft)">
      <ellipse cx="380" cy="240" rx="330" ry="190" fill="${t.glow2}" fill-opacity="0.075"/>
      <ellipse cx="1540" cy="850" rx="340" ry="200" fill="${t.glow2}" fill-opacity="0.065"/>
      <ellipse cx="1500" cy="220" rx="260" ry="160" fill="${t.glow}" fill-opacity="0.05"/>
      <ellipse cx="420" cy="860" rx="260" ry="160" fill="${t.glow}" fill-opacity="0.05"/>
    </g>
    <g fill="none" stroke="${t.glow}" stroke-opacity="0.07" stroke-width="14" filter="url(#glow)">${court("")}</g>
    <g fill="none" stroke="${t.line}" stroke-opacity="0.13" stroke-width="4" stroke-linecap="round">${court("")}</g>
    <rect x="68" y="68" width="${W - 136}" height="${H - 136}" rx="42" fill="none" stroke="${t.line}" stroke-opacity="0.11" stroke-width="3" stroke-dasharray="1 15" stroke-linecap="round"/>
    ${floorEmblem(t, cx, cy)}
    ${deco}
    <rect width="${W}" height="${H}" fill="url(#lamp)"/>
    <rect width="${W}" height="${H}" filter="url(#grain)"/>`,
  );
}

/** 밤 풍경 부품: 비눗방울·사탕 언덕·막대사탕·성 탑·구름 (메뉴 배경과 대표 그림이 같이 쓴다). 그림을 다 그린 뒤 defs()를 부른다 */
function sceneKit(r, W, H) {
  let defs = "";
  let uid = 0;
  // 떠다니는 비눗방울: 테두리가 짙고 속이 비치는 유리알
  const bub = (x, y, q, c, op, f) => {
    const id = `bb${uid++}`;
    defs += rad(id, [[0, c, 0.1], [0.62, c, 0.2], [0.9, c, 0.55], [1, mix(c, "#ffffff", 0.45), 0.8]], 0.5, 0.5, 0.5);
    return `<g opacity="${op}"${f ? ` filter="url(#${f})"` : ""}><circle cx="${x}" cy="${y}" r="${q}" fill="url(#${id})"/><path d="${arc(x, y, q * 0.74, 200, 250)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="${n1(q * 0.13)}" stroke-linecap="round"/><circle cx="${n1(x - q * 0.3)}" cy="${n1(y + q * 0.62)}" r="${n1(q * 0.05)}" fill="#fff" fill-opacity="0.5"/><path d="${arc(x, y, q * 0.8, 25, 70)}" fill="none" stroke="#fff" stroke-opacity="0.4" stroke-width="${n1(q * 0.07)}" stroke-linecap="round"/></g>`;
  };
  // 사탕 언덕: 둥근 젤리 봉우리. 달이 있는 오른쪽 위에서 빛이 온다
  const dome = (x, base, w, h, c, deco) => {
    const id = `d${uid++}`;
    const d = `M${x - w} ${H + 20}V${base}C${x - w} ${n1(base - h * 0.78)} ${n1(x - w * 0.56)} ${base - h} ${x} ${base - h}S${x + w} ${n1(base - h * 0.78)} ${x + w} ${base}V${H + 20}Z`;
    defs += lin(id, [[0, mix(c, "#ffffff", 0.16)], [0.3, c], [1, mix(c, "#0b0830", 0.72)]], 0.68, 0, 0.42, 0.9) + `<clipPath id="${id}c"><path d="${d}"/></clipPath>`;
    let s = "";
    const top = base - h;
    // 오른쪽 능선(베지에)을 따라가며 조금 안쪽으로 들인 점들: 달빛이 맺히는 자리
    const shine = (t0, t1) =>
      Array.from({ length: 9 }, (_, i) => {
        const t = t0 + ((t1 - t0) * i) / 8;
        const u = 1 - t;
        const bx = 3 * u * u * t * w * 0.56 + 3 * u * t * t * w + t * t * t * w;
        const by = (u * u * u + 3 * u * u * t) * h + 3 * u * t * t * h * 0.78;
        return [x + bx - w * 0.07, base - by + h * 0.13];
      });
    if (deco === "stripe") {
      // 꼭대기에서 흘러내리는 줄무늬
      for (let k = -3; k <= 3; k++) s += `<path d="M${x} ${top - 6}Q${n1(x + k * w * 0.3)} ${n1(top + h * 0.12)} ${n1(x + k * w * 0.36)} ${H}L${n1(x + (k + 0.5) * w * 0.36)} ${H}Q${n1(x + (k + 0.5) * w * 0.3)} ${n1(top + h * 0.12)} ${x} ${top - 6}Z" fill="#fff" fill-opacity="0.055"/>`;
    } else if (deco === "sprinkle") {
      for (let k = 0; k < 26; k++) {
        const px = x + (r() * 2 - 1) * w * 0.86;
        const py = top + 24 + r() * h * 1.2;
        s += `<path d="M-7 0H7" transform="translate(${n1(px)} ${n1(py)}) rotate(${Math.floor(r() * 180)})" stroke="${["#ff8fcf", "#7ee8ff", "#ffd43b", "#8ff5b5"][k % 4]}" stroke-opacity="0.34" stroke-width="5" stroke-linecap="round"/>`;
      }
    } else if (deco === "dot") {
      for (let k = 0; k < 5; k++) for (let i = -4; i <= 4; i++) s += `<ellipse cx="${n1(x + (i + (k % 2) / 2) * w * 0.26)}" cy="${n1(top + 34 + k * 46 + i * i * 2.4)}" rx="10" ry="8" fill="#fff" fill-opacity="0.06"/>`;
    } else if (deco === "cream") {
      // 위에 흘러내린 크림
      let e = `M${x - w - 10} ${top - 20}V${n1(top + h * 0.6)}`;
      const rim = (px) => top + h * (0.26 + 0.42 * ((px - x) / w) ** 2);
      for (let k = 0; k < 9; k++) {
        const g = (w * 2) / 9;
        const x0 = x - w + k * g;
        const y0 = rim(x0);
        const y1 = rim(x0 + g);
        const drop = Math.max(y0, y1) + h * [0.16, 0.34, 0.2, 0.42, 0.24][k % 5];
        e += `L${n1(x0 + g * 0.12)} ${n1(y0)}V${n1(drop - g * 0.3)}A${n1(g * 0.33)} ${n1(g * 0.33)} 0 0 0 ${n1(x0 + g * 0.78)} ${n1(drop - g * 0.3)}V${n1(y1 + 8)}Q${n1(x0 + g * 0.95)} ${n1(y1 - 6)} ${n1(x0 + g * 1.12)} ${n1(y1 + 8)}`;
      }
      s += `<path d="${e}V${top - 20}Z" fill="#ffc4e6" fill-opacity="0.24"/>`;
    }
    return `<path d="${d}" fill="url(#${id})"/><g clip-path="url(#${id}c)">${s}
      <path d="${d}" fill="none" stroke="#cdbcff" stroke-opacity="0.34" stroke-width="7"/>
    </g><path d="M${pts(shine(0.3, 0.52)).replaceAll(" ", "L")}M${pts(shine(0.57, 0.585)).replaceAll(" ", "L")}" fill="none" stroke="#e6f6ff" stroke-opacity="0.34" stroke-width="${n1(Math.min(13, h * 0.085))}" stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  // 막대사탕 나무
  const lolly = (x, y, q, c, lean, op = 1) => {
    const id = `l${uid++}`;
    defs += rad(id, [[0, mix(c, "#ffffff", 0.3)], [0.6, mix(c, "#1a1050", 0.2)], [1, mix(c, "#1a1050", 0.55)]], 0.65, 0.3, 0.8);
    return `<g transform="rotate(${lean} ${x} ${y + q * 4})" opacity="${op}"><path d="M${x} ${y + q}V${y + q * 5}" stroke="#a99be8" stroke-width="${n1(q * 0.2)}" stroke-linecap="round"/><path d="M${n1(x + q * 0.05)} ${y + q}V${y + q * 5}" stroke="#e6dcff" stroke-opacity="0.5" stroke-width="${n1(q * 0.06)}"/><circle cx="${x}" cy="${y}" r="${q}" fill="url(#${id})"/>${swirl(x, y, q, 5, 130, `fill="#fff" fill-opacity="0.32"`)}<circle cx="${x}" cy="${y}" r="${n1(q * 0.95)}" fill="none" stroke="#fff" stroke-opacity="0.28" stroke-width="${n1(q * 0.08)}"/><path d="${arc(x, y, q * 0.72, 285, 335)}" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="${n1(q * 0.13)}" stroke-linecap="round"/></g>`;
  };
  // 멀리 보이는 방울 성: 둥근 지붕 탑 다섯과 불 켜진 창
  const tower = (x, base, w, h, roof) => {
    const top = base - h;
    let s = `<rect x="${x - w}" y="${top}" width="${w * 2}" height="${h + 60}" rx="5" fill="url(#wall)"/><path d="M${x - w * 1.25} ${top + 5}C${x - w * 1.45} ${n1(top - w * 1.2)} ${n1(x - w * 0.5)} ${n1(top - w * 1.5)} ${x} ${n1(top - w * 2.3)}C${n1(x + w * 0.5)} ${n1(top - w * 1.5)} ${x + w * 1.45} ${n1(top - w * 1.2)} ${x + w * 1.25} ${top + 5}Q${x} ${top + 13} ${x - w * 1.25} ${top + 5}Z" fill="${roof}"/><path d="M${n1(x + w * 0.45)} ${n1(top - w * 1.05)}Q${n1(x + w * 0.95)} ${n1(top - w * 0.7)} ${n1(x + w * 0.95)} ${n1(top - w * 0.2)}" fill="none" stroke="#fff" stroke-opacity="0.4" stroke-width="3.5" stroke-linecap="round"/><circle cx="${x}" cy="${n1(top - w * 2.4)}" r="4.5" fill="#ffe58a"/>`;
    for (let k = 0; k < Math.floor(h / 58); k++) s += `<path d="M${x - 5} ${top + 40 + k * 54}v-9a5 5 0 0 1 10 0v9Z" fill="#ffe08a" fill-opacity="0.9"/>`;
    return s;
  };
  // 솜사탕 구름: 바닥이 평평한 뭉게구름
  const cloud = (x, y, k, c, op) => `<g transform="translate(${x} ${y}) scale(${k})" opacity="${op}"><path d="M-150 30C-190 30 -190 -14 -148 -14C-146 -52 -92 -66 -70 -38C-52 -86 24 -88 40 -40C66 -62 112 -46 110 -12C160 -20 172 30 130 30Z" fill="url(#${c})"/><path d="M40 -40C66 -62 112 -46 110 -12C130 -16 144 -8 148 4M-56 -54C-34 -82 22 -80 38 -46" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="5" stroke-linecap="round"/></g>`;

  return { bub, dome, lolly, tower, cloud, defs: () => defs };
}
const moonDefs = (mx, my, mr) => `${rad("moonB", [[0, "#dff7ff", 0.5], [0.5, "#8fd6ff", 0.32], [0.82, "#7fb4ff", 0.42], [1, "#e6fbff", 0.85]], 0.44, 0.42, 0.6)}
      ${lin("irP", [[0, "#ff8fcf", 0], [0.6, "#ff8fcf", 0.75], [1, "#ffd9a0", 0.7]], 0, 0, 1, 1)}
      ${lin("irC", [[0, "#9ffcff", 0.85], [0.6, "#a18bff", 0.35], [1, "#a18bff", 0]], 0, 0, 1, 1)}
      <clipPath id="mc"><circle cx="${mx}" cy="${my}" r="${mr}"/></clipPath>`;
/** 비눗방울 달 (blur b8, b14, b46과 moonDefs가 있어야 한다). 자잘한 치수는 반지름 156 기준이라 다른 크기는 scale로 키운다 */
const moonArt = (mx, my, mr) => `<circle cx="${mx}" cy="${my}" r="215" fill="#8fdcff" fill-opacity="0.42" filter="url(#b46)"/>
    <circle cx="${mx}" cy="${my}" r="228" fill="none" stroke="#bfeaff" stroke-opacity="0.13" stroke-width="3"/>
    <circle cx="${mx}" cy="${my}" r="${mr}" fill="#25408f"/><circle cx="${mx}" cy="${my}" r="${mr}" fill="url(#moonB)"/>
    <g clip-path="url(#mc)">
      <g filter="url(#b14)" stroke-linecap="round">
        <path d="${arc(mx, my, mr - 13, -25, 130)}" fill="none" stroke="url(#irP)" stroke-width="30"/>
        <path d="${arc(mx, my, mr - 11, 150, 300)}" fill="none" stroke="url(#irC)" stroke-width="28"/>
        <path d="M${mx - 130} ${my + 40}Q${mx - 40} ${my - 30} ${mx + 40} ${my + 26}T${mx + 150} ${my - 20}" fill="none" stroke="#ffc4e6" stroke-opacity="0.34" stroke-width="30"/>
        <path d="M${mx - 120} ${my + 86}Q${mx - 20} ${my + 30} ${mx + 60} ${my + 80}T${mx + 160} ${my + 40}" fill="none" stroke="#a8fff0" stroke-opacity="0.24" stroke-width="20"/>
      </g>
      <g fill="#fff" fill-opacity="0.1" stroke="#fff" stroke-opacity="0.26" stroke-width="2.5"><circle cx="${mx + 48}" cy="${my - 34}" r="25"/><circle cx="${mx + 82}" cy="${my + 22}" r="13"/><circle cx="${mx - 34}" cy="${my + 56}" r="19"/><circle cx="${mx + 26}" cy="${my + 72}" r="9"/></g>
    </g>
    <circle cx="${mx}" cy="${my}" r="${mr - 2}" fill="none" stroke="#f0fcff" stroke-opacity="0.85" stroke-width="4"/>
    <path d="${arc(mx, my, mr - 30, 196, 244)}" fill="none" stroke="#fff" stroke-opacity="0.95" stroke-width="17" stroke-linecap="round"/>
    <path d="${arc(mx, my, mr - 30, 256, 262)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="15" stroke-linecap="round"/>
    <path d="${arc(mx, my, mr - 24, 28, 62)}" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="8" stroke-linecap="round"/>`;

/* ───────────── 메뉴 배경 (1920×1080): 방울 나라의 밤 ─────────────
 * 가운데(가로 480~1440)는 메뉴 패널 자리라 조용하게, 볼거리는 양옆에 둔다. */
function menuSvg() {
  const W = 1920;
  const H = 1080;
  const r = rng(11);
  const kit = sceneKit(r, W, H);
  const { bub, dome, lolly, tower, cloud } = kit;

  // 별: 왼쪽 아래에서 오른쪽 위로 흐르는 은하수 둘레에 더 많이
  let stars = "";
  for (let i = 0; i < 520; i++) {
    const x = r() * W;
    const band = 560 - x * 0.26;
    const y = i < 260 ? band + (r() + r() + r() - 1.5) * 240 : r() * 820;
    if (y < 0 || y > 830) continue;
    const s = 0.6 + r() * r() * 2;
    stars += `<circle cx="${n1(x)}" cy="${n1(y)}" r="${n1(s)}" fill="${["#ffffff", "#ffffff", "#ffd9ef", "#bdefff", "#fff0b8"][Math.floor(r() * 5)]}" fill-opacity="${(0.25 + r() * 0.65).toFixed(2)}"/>`;
  }
  for (const [x, y, s] of [[150, 120, 17], [330, 250, 10], [90, 400, 9], [470, 90, 12], [700, 60, 8], [980, 46, 11], [1230, 110, 9], [1340, 300, 12], [1800, 460, 14], [1845, 90, 10], [1480, 520, 9], [260, 520, 11]])
    stars += `<circle cx="${x}" cy="${y}" r="${s * 0.8}" fill="#cfe9ff" fill-opacity="0.35" filter="url(#b8)"/><path d="${spark(x, y, s)}" fill="#fff" fill-opacity="0.9"/>`;
  // 별똥별
  stars += `<path d="M640 240L402 330L640 246Z" fill="url(#tail)"/><path d="${spark(640, 243, 11)}" fill="#fff"/>`;

  const bubbles =
    [[250, 410, 74, "#ff6fb5", 0.5, "b3"], [410, 640, 40, "#42a5ff", 0.55, "b3"], [110, 640, 52, "#ffd43b", 0.38, "b5"], [1700, 610, 62, "#ff6fb5", 0.5, "b3"], [1510, 690, 34, "#3ddc84", 0.5, "b3"], [1850, 330, 38, "#ffd43b", 0.42, "b3"], [60, 230, 34, "#3ddc84", 0.42, "b5"]].map((b) => bub(...b)).join("") +
    [[640, 480, 46, "#7ee8ff", 0.16, "b8"], [860, 620, 60, "#ff8fcf", 0.14, "b8"], [1180, 560, 50, "#b78bff", 0.18, "b8"], [1330, 430, 30, "#ff5470", 0.2, "b8"], [1000, 330, 36, "#42a5ff", 0.14, "b8"]].map((b) => bub(...b)).join("");

  const castle = `<g opacity="0.8">${tower(214, 850, 20, 130, "#a24f9e")}${tower(394, 850, 20, 118, "#5a5cc4")}${tower(256, 850, 25, 186, "#5a5cc4")}${tower(352, 850, 24, 170, "#a24f9e")}${tower(304, 850, 33, 232, "#b85aa6")}<ellipse cx="304" cy="850" rx="190" ry="60" fill="#8c6be0" fill-opacity="0.5" filter="url(#b20)"/></g>`;

  // 정의(defs)가 다 모인 뒤에 그림을 묶어야 하므로 막대사탕도 미리 그려 둔다
  const far = `${lolly(1460, 790, 34, "#ff6fb5", -5)}${lolly(1722, 748, 44, "#42a5ff", 5)}${lolly(1790, 812, 28, "#ffd43b", 9)}${lolly(150, 826, 30, "#42a5ff", -6)}${lolly(452, 842, 30, "#3ddc84", 6)}`;
  const near = `${lolly(196, 880, 46, "#ff6fb5", 7)}${lolly(1690, 880, 42, "#ff6fb5", -7)}`;
  const mx = 1600;
  const my = 236;
  const mr = 156;
  const back = [[60, 900, 210, 120, "#5a3fa8", ""], [560, 905, 250, 96, "#50389f", ""], [960, 910, 280, 82, "#4a3598", ""], [1350, 905, 240, 104, "#53399f", ""], [1800, 900, 230, 150, "#6342ae", ""]].map((a) => dome(...a)).join("");
  const mid = [[300, 985, 230, 150, "#3f2f96", "dot"], [1590, 985, 235, 172, "#4a3196", "stripe"], [720, 990, 270, 92, "#35298a", ""], [1160, 992, 280, 100, "#372a8c", "dot"]].map((a) => dome(...a)).join("");
  const front = [[70, 1050, 230, 168, "#5b2f8c", "cream"], [1870, 1050, 240, 190, "#5a2d8a", "cream"], [470, 1070, 230, 104, "#2b2378", "sprinkle"], [1450, 1072, 240, 112, "#2c2279", "sprinkle"], [950, 1085, 330, 78, "#241d6b", ""]].map((a) => dome(...a)).join("");
  return svg(
    W,
    H,
    `<defs>
      ${lin("sky", [[0, "#070820"], [0.32, "#10123f"], [0.6, "#241a63"], [0.8, "#4a2680"], [1, "#7a3a92"]])}
      ${lin("tail", [[0, "#ffffff", 0], [1, "#d6f4ff", 0.85]], 0, 0, 1, 0)}
      ${lin("wall", [[0, "#48379a"], [0.55, "#6450b8"], [1, "#8a74da"]], 0, 0, 1, 0)}
      ${lin("cl1", [[0, "#c78ae0"], [1, "#6a45b0", 0.25]])}${lin("cl2", [[0, "#8a8cf0"], [1, "#4a3fa8", 0.2]])}
      ${blur("b3", 1.6)}${blur("b5", 3)}${blur("b8", 7)}${blur("b14", 13)}${blur("b20", 20)}${blur("b46", 46)}${blur("neb", 90)}
      <filter id="mist" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.0022 0.0042" numOctaves="4" seed="23"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.6 0 0 0 -1.05"/></filter>
      <mask id="mw"><g filter="url(#neb)"><path d="M-100 700L2020 160" stroke="#fff" stroke-width="250"/></g></mask>
      ${moonDefs(mx, my, mr)}
      ${kit.defs()}
      ${GRAIN(0.03)}
    </defs>
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <g filter="url(#neb)">
      <ellipse cx="260" cy="420" rx="380" ry="200" fill="#ff6fb5" fill-opacity="0.24"/>
      <ellipse cx="520" cy="180" rx="380" ry="150" fill="#5b6cff" fill-opacity="0.22"/>
      <ellipse cx="1500" cy="560" rx="460" ry="170" fill="#ff6fb5" fill-opacity="0.24"/>
      <ellipse cx="1650" cy="220" rx="400" ry="260" fill="#42a5ff" fill-opacity="0.26"/>
      <ellipse cx="960" cy="860" rx="900" ry="130" fill="#ff8fcf" fill-opacity="0.24"/>
    </g>
    <g mask="url(#mw)"><rect width="${W}" height="${H}" filter="url(#mist)" fill="#fff" opacity="0.17"/></g>
    ${stars}
    <!-- 비눗방울 달: 번진 빛, 옅은 달무리, 무지갯빛 막, 비친 창문 -->
    ${moonArt(mx, my, mr)}
    ${cloud(1770, 392, 0.95, "cl2", 0.62)}${cloud(1420, 398, 0.55, "cl1", 0.42)}${cloud(110, 730, 0.9, "cl1", 0.45)}${cloud(1720, 742, 1.05, "cl1", 0.5)}${cloud(500, 770, 0.6, "cl2", 0.4)}
    ${bubbles}
    ${castle}
    ${back}
    <ellipse cx="960" cy="930" rx="1100" ry="50" fill="#c06ad0" fill-opacity="0.24" filter="url(#b20)"/>
    ${far}
    ${mid}
    <ellipse cx="960" cy="1020" rx="1100" ry="40" fill="#7a4fd0" fill-opacity="0.24" filter="url(#b20)"/>
    ${near}
    ${front}
    <rect width="${W}" height="${H}" filter="url(#grain)"/>`,
  );
}

/* ───────────── 무대 물건 (투명 배경) ─────────────
 * 외곽(먹선 바깥)의 크기와 위치는 게임 쪽 숫자(render.ts)와 맞물려 있다. 속만 고칠 것. */

/** 물건 위에 얹는 흰 반짝이 */
const glint = (x, y, r, op = 0.95) => `<path d="${spark(x, y, r)}" fill="#fff" fill-opacity="${op}"/>`;

function blockSvg() {
  // 팔각 보석: 옆벽(바깥 테) → 비스듬한 면 → 평평한 윗면. 높이가 있어 위로 갈수록 그림 위쪽으로 올라간다
  const c = 150;
  const oct = (cy, r) => Array.from({ length: 8 }, (_, k) => polar(c, cy, r, 22.5 + k * 45));
  const base = oct(c + 8, 126);
  const rim = oct(c - 9, 109);
  const table = oct(c - 18, 68);
  // 면이 향한 쪽(도)에 따라 밝기: 왼쪽 위가 가장 밝고 오른쪽 아래가 가장 어둡다
  const lit = (deg) => 0.5 + 0.5 * Math.cos(((deg - 235) * Math.PI) / 180);
  const ramp = (t) => (t < 0.5 ? mix("#4334ae", "#8175ec", t * 2) : mix("#8175ec", "#e4e0ff", t * 2 - 1));
  let wall = "";
  let crown = "";
  let lines = "";
  for (let k = 0; k < 8; k++) {
    const j = (k + 1) % 8;
    const a = 45 + k * 45;
    wall += `<path d="${poly([base[k], base[j], rim[j], rim[k]])}" fill="${mix("#2a2478", "#6f68d8", lit(a) * 0.9)}"/>`;
    // 비스듬한 면은 가운데 능선에서 둘로 갈라 깎은 느낌을 낸다
    const m = polar(c, c - 13, 84, a);
    const l = lit(a);
    crown += `<path d="${poly([rim[k], rim[j], table[j], table[k]])}" fill="${ramp(l)}"/>`;
    crown += `<path d="${poly([rim[k], rim[j], m])}" fill="${ramp(Math.max(0, l - 0.13))}"/>`;
    crown += `<path d="${poly([table[j], rim[j], m])}" fill="${ramp(Math.min(1, l * 0.9 + (l > 0.5 ? 0.02 : 0.16)))}"/>`;
    lines += `M${pts([rim[k]])}L${pts([table[k]])}`;
  }
  return svg(
    300,
    300,
    `<defs>
      ${lin("tb", [[0, "#c6c0ff"], [0.5, "#9b90f6"], [1, "#7a6ae6"]], 0.1, 0, 0.85, 1)}
      ${lin("jelly", [[0, "#7ee8ff", 0], [0.55, "#7ee8ff", 0], [1, "#7ee8ff", 0.34]], 0.25, 0, 0.75, 1)}
      ${rad("core", [[0, "#ff9fe0", 0.45], [1, "#ff9fe0", 0]])}
      ${blur("b", 5)}
      <clipPath id="tc"><path d="${poly(table)}"/></clipPath><clipPath id="bc"><path d="${roundPoly(base, 9)}"/></clipPath>
    </defs>
    <path d="${roundPoly(base, 9)}" fill="#2a2478" stroke="${INK}" stroke-width="11" stroke-linejoin="round"/>
    <g clip-path="url(#bc)">${wall}
      <path d="M${pts([base[3]])}L${pts([base[2]])}L${pts([base[1]])}L${pts([base[0]])}" fill="none" stroke="#7ee8ff" stroke-opacity="0.35" stroke-width="16" filter="url(#b)"/>
      <path d="M${base[2][0] + 8} ${base[2][1] - 10}L${base[1][0] - 8} ${base[1][1] - 10}" stroke="#b9c8ff" stroke-opacity="0.6" stroke-width="4" stroke-linecap="round"/>
    </g>
    <path d="${poly(rim)}" fill="#8a80ee" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/>
    ${crown}
    <path d="${poly(rim)}" fill="url(#jelly)"/>
    <path d="${lines}" fill="none" stroke="#fff" stroke-opacity="0.5" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="${poly(table)}" fill="url(#tb)"/>
    <g clip-path="url(#tc)">
      <ellipse cx="${c + 20}" cy="${c + 18}" rx="56" ry="40" fill="url(#core)"/>
      <path d="M70 170L170 40H202L92 190Z" fill="#fff" fill-opacity="0.26"/><path d="M112 196L220 60H230L122 206Z" fill="#fff" fill-opacity="0.16"/>
      <circle cx="${c + 26}" cy="${c + 12}" r="5" fill="#fff" fill-opacity="0.3"/><circle cx="${c + 12}" cy="${c + 24}" r="3" fill="#fff" fill-opacity="0.3"/>
    </g>
    <path d="${poly(table)}" fill="none" stroke="#fff" stroke-opacity="0.62" stroke-width="3" stroke-linejoin="round"/>
    <path d="M${pts([rim[3]])}L${pts([rim[4]])}L${pts([rim[5]])}L${pts([rim[6]])}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="4" stroke-linecap="round" stroke-linejoin="round" transform="translate(${c} ${c - 9}) scale(0.955) translate(${-c} ${9 - c})"/>
    ${glint(203, 92, 22)}${glint(222, 122, 9, 0.85)}${glint(94, 184, 9, 0.6)}`,
  );
}

function bumperSvg() {
  // 게임에서 빙글빙글 돌므로 빛도 여섯 방향 완전 대칭으로 넣는다 (한쪽만 밝으면 도는 게 어색하다)
  const c = 150;
  const six = (f) => Array.from({ length: 6 }, (_, k) => `<g transform="rotate(${k * 60} ${c} ${c})">${f}</g>`).join("");
  const X = (d) => c + d;
  // 오른쪽을 향한 꽃잎 한 장: 통통하고 끝이 살짝 팬 하트꼴
  const petal = `M${X(30)} ${c}C${X(36)} ${c - 24} ${X(58)} ${c - 50} ${X(88)} ${c - 50}C${X(114)} ${c - 50} ${X(127)} ${c - 30} ${X(127)} ${c - 13}Q${X(127)} ${c - 4} ${X(122)} ${c}Q${X(127)} ${c + 4} ${X(127)} ${c + 13}C${X(127)} ${c + 30} ${X(114)} ${c + 50} ${X(88)} ${c + 50}C${X(58)} ${c + 50} ${X(36)} ${c + 24} ${X(30)} ${c}Z`;
  return svg(
    300,
    300,
    `<defs>
      <radialGradient id="pt" gradientUnits="userSpaceOnUse" cx="${X(84)}" cy="${c}" r="60"><stop offset="0" stop-color="#ffc0e4"/><stop offset="0.5" stop-color="#ff92cf"/><stop offset="0.85" stop-color="#f968b4"/><stop offset="1" stop-color="#e24a9e"/></radialGradient>
      <radialGradient id="deep" gradientUnits="userSpaceOnUse" cx="${c}" cy="${c}" r="92"><stop offset="0.5" stop-color="#b8267c" stop-opacity="0.85"/><stop offset="1" stop-color="#d63a92" stop-opacity="0"/></radialGradient>
      ${rad("ct", [[0, "#fffbd0"], [0.35, "#ffe96b"], [0.72, "#ffcf2e"], [1, "#ef9512"]])}
      ${blur("b", 3)}
      <clipPath id="pc"><path d="${petal}"/></clipPath>
      <clipPath id="wedge"><path d="${poly([[c, c], polar(c, c, 170, -30), polar(c, c, 170, 30)])}"/></clipPath>
    </defs>
    ${six(`<path d="${petal}" fill="${INK}" stroke="${INK}" stroke-width="12" stroke-linejoin="round"/>`)}
    ${six(`<g clip-path="url(#wedge)"><path d="${petal}" fill="url(#pt)"/>
      <g clip-path="url(#pc)">
        <circle cx="${c}" cy="${c}" r="92" fill="url(#deep)"/>
        <path d="${petal}" fill="none" stroke="#ffd9f0" stroke-opacity="0.75" stroke-width="7" filter="url(#b)"/>
        <path d="M${X(56)} ${c}H${X(90)}M${X(58)} ${c - 9}Q${X(72)} ${c - 13} ${X(80)} ${c - 21}M${X(58)} ${c + 9}Q${X(72)} ${c + 13} ${X(80)} ${c + 21}" fill="none" stroke="#c9308a" stroke-opacity="0.5" stroke-width="3.5" stroke-linecap="round"/>
      </g>
      <path d="M${X(97)} ${c - 36}Q${X(113)} ${c - 32} ${X(115)} ${c - 16}M${X(97)} ${c + 36}Q${X(113)} ${c + 32} ${X(115)} ${c + 16}" fill="none" stroke="#fff" stroke-opacity="0.92" stroke-width="6.5" stroke-linecap="round"/></g>`)}
    ${six(`<path d="M${polar(c, c, 50, 30).map(n1)}L${polar(c, c, 101, 30).map(n1)}" stroke="#a3206f" stroke-width="4.5" stroke-linecap="round"/>`)}
    <!-- 가운데 돔: 금색 받침, 볼록한 노란 사탕, 여섯 갈래 별빛 -->
    <circle cx="${c}" cy="${c}" r="54" fill="${INK}"/>
    <circle cx="${c}" cy="${c}" r="47" fill="#e88a10"/>
    ${six(`<circle cx="${X(43.5)}" cy="${c}" r="3" fill="#fff3a0"/>`)}
    <circle cx="${c}" cy="${c}" r="41" fill="#b8640a"/>
    <circle cx="${c}" cy="${c}" r="39" fill="url(#ct)"/>
    ${six(`<path d="${arc(c, c, 31, 16, 44)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="5" stroke-linecap="round"/>`)}
    <path d="${roundPoly(starPts(c, c, 20, 0.5, 6), 3)}" fill="#fff" fill-opacity="0.85"/>`,
  );
}

function cherrySvg() {
  // 가운데 (100,110), 게임 단위 1 = 6.25px
  const fruit = (x, y, id) => {
    // 꼭지 쪽이 옴폭 팬 통통한 알
    const d = `M${x} ${y - 29}C${x + 14} ${y - 39} ${x + 35} ${y - 30} ${x + 35} ${y - 2}C${x + 35} ${y + 20} ${x + 18} ${y + 35} ${x} ${y + 35}C${x - 18} ${y + 35} ${x - 35} ${y + 20} ${x - 35} ${y - 2}C${x - 35} ${y - 30} ${x - 14} ${y - 39} ${x} ${y - 29}Z`;
    return `<clipPath id="${id}"><path d="${d}"/></clipPath><path d="${d}" fill="url(#ch)" stroke="${INK}" stroke-width="10" stroke-linejoin="round" paint-order="stroke"/>
      <g clip-path="url(#${id})">
        <path d="M${x - 40} ${y + 8}Q${x - 4} ${y + 38} ${x + 34} ${y - 18}V${y + 44}H${x - 40}Z" fill="#9c0f3c" fill-opacity="0.42" filter="url(#b)"/>
        <path d="${arc(x, y, 29, 25, 105)}" fill="none" stroke="#ff9f8a" stroke-opacity="0.85" stroke-width="5" stroke-linecap="round" filter="url(#b1)"/>
        <ellipse cx="${x}" cy="${y - 28}" rx="15" ry="7" fill="#8f0d38" fill-opacity="0.65"/>
      </g>
      <path d="M${x - 25} ${y - 1}C${x - 27} ${y - 17} ${x - 18} ${y - 25} ${x - 11} ${y - 24}C${x - 6} ${y - 23} ${x - 9} ${y - 18} ${x - 13} ${y - 14}C${x - 17} ${y - 10} ${x - 17} ${y - 2} ${x - 20} ${y + 1}Q${x - 24} ${y + 3} ${x - 25} ${y - 1}Z" fill="#fff" fill-opacity="0.95"/><circle cx="${x - 19}" cy="${y + 10}" r="3.4" fill="#fff" fill-opacity="0.85"/>`;
  };
  const stem = "M69 112Q80 60 119 36M137 119Q142 70 119 36";
  const leaf = "M122 38C124 19 152 11 180 23C177 45 150 60 122 38Z";
  return svg(
    200,
    200,
    `<defs>
      ${rad("ch", [[0, "#ff8a9c"], [0.35, "#ff4a68"], [0.75, "#e52450"], [1, "#b3123f"]], 0.36, 0.3, 0.8)}
      ${lin("lf", [[0, "#a4f7b8"], [1, "#3ddc84"]], 0, 0, 1, 1)}${lin("sm", [[0, "#8a6a2a"], [0.25, "#58c46a"], [1, "#2fa35e"]])}
      ${blur("b", 4)}${blur("b1", 1.2)}<clipPath id="lc"><path d="${leaf}"/></clipPath>
    </defs>
    <path d="${stem}" fill="none" stroke="${INK}" stroke-width="19" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${leaf}" fill="url(#lf)" stroke="${INK}" stroke-width="15" stroke-linejoin="round" paint-order="stroke"/>
    ${fruit(68, 138, "f1")}${fruit(138, 146, "f2")}
    <path d="${stem}" fill="none" stroke="url(#sm)" stroke-width="8.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M74 98Q86 62 114 43M134 74Q131 58 124 48" fill="none" stroke="#c8ffd2" stroke-opacity="0.75" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M110 35Q118 27 127 34Q130 42 121 44Q111 44 110 35Z" fill="#9a7432"/>
    <g clip-path="url(#lc)"><path d="M122 38Q153 38 180 23V66H122Z" fill="#149a55" fill-opacity="0.62"/><path d="M122 38Q153 38 180 23M138 38L147 26M152 35L161 23M142 38L154 47M157 33L167 38" fill="none" stroke="#0f7d45" stroke-opacity="0.75" stroke-width="2.8" stroke-linecap="round"/></g>
    <path d="M132 28Q142 20 156 19" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="4.5" stroke-linecap="round"/>`,
  );
}

function coinSvg() {
  const c = 100;
  const y = 97;
  const S = starPts(c, y + 3, 42, 0.5);
  let facet = "";
  S.forEach((p, i) => {
    const q = S[(i + 1) % 10];
    const a = Math.atan2((p[1] + q[1]) / 2 - y, (p[0] + q[0]) / 2 - c);
    const l = 0.5 + 0.5 * Math.cos(a + (Math.PI * 3) / 4) + (i % 2 ? 0.14 : -0.14);
    facet += `<path d="${poly([[c, y + 3], p, q])}" fill="${mix("#e08a0c", "#fff6a8", Math.max(0, Math.min(1, l)))}"/>`;
  });
  // 옆면 톱니
  let teeth = "";
  for (let k = 0; k < 13; k++) {
    const [tx, ty] = polar(c, y, 78, 24 + k * 11);
    teeth += `M${n1(tx)} ${n1(ty)}v10`;
  }
  const body = `M22 ${y}A78 78 0 0 1 178 ${y}V${y + 15}A78 78 0 0 1 22 ${y + 15}Z`;
  return svg(
    200,
    200,
    `<defs>
      ${lin("sd", [[0, "#b8640a"], [0.3, "#f2a81e"], [0.5, "#ffd85a"], [0.72, "#d98510"], [1, "#94500a"]], 0, 0, 1, 0)}
      ${lin("rim", [[0, "#fffbd0"], [0.45, "#ffd43b"], [1, "#e8960f"]], 0.15, 0, 0.85, 1)}
      ${lin("dish", [[0, "#e8990f"], [0.5, "#ffc52b"], [1, "#ffe88a"]], 0.15, 0, 0.85, 1)}
      <clipPath id="fc"><circle cx="${c}" cy="${y}" r="59"/></clipPath><clipPath id="bc"><path d="${body}"/></clipPath>
    </defs>
    <path d="${body}" fill="url(#sd)" stroke="${INK}" stroke-width="12"/>
    <g clip-path="url(#bc)"><path d="${teeth}" stroke="#8a4a06" stroke-opacity="0.55" stroke-width="3.5"/></g>
    <path d="${body}" fill="none" stroke="${INK}" stroke-width="12"/>
    <circle cx="${c}" cy="${y}" r="78" fill="url(#rim)"/>
    <path d="${arc(c, y, 77, 8, 172)}" fill="none" stroke="#a85c08" stroke-width="3"/>
    <circle cx="${c}" cy="${y}" r="61" fill="url(#dish)" stroke="#c8780a" stroke-width="4"/>
    <g clip-path="url(#fc)"><path d="M30 128L118 20H146L52 146Z" fill="#fff" fill-opacity="0.34"/><path d="M74 158L166 46H176L86 164Z" fill="#fff" fill-opacity="0.24"/></g>
    <path d="${roundPoly(starPts(c, y + 6, 49, 0.54), 6)}" fill="#a85c08"/>
    <path d="${roundPoly(starPts(c, y + 3, 47, 0.54), 6)}" fill="#ffe27a"/>
    ${facet}
    <path d="${arc(c, y, 69.5, 190, 258)}" fill="none" stroke="#fff" stroke-opacity="0.95" stroke-width="8" stroke-linecap="round"/>
    <path d="${arc(c, y, 69.5, 267, 270)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="7" stroke-linecap="round"/>
    <path d="${arc(c, y, 69.5, 20, 58)}" fill="none" stroke="#fff3b0" stroke-opacity="0.7" stroke-width="5" stroke-linecap="round"/>
    ${glint(148, 52, 20)}`,
  );
}

function bombSvg() {
  // 가운데 (100,112), 몸통 반지름 70 (게임 12). 색 띠(반지름 44, 두께 20)와 심지 끝 불꽃(182,24)은 게임이 덧그린다
  const fuse = "M136 50C142 22 160 34 168 24S178 20 182 24";
  return svg(
    200,
    200,
    `<defs>
      ${rad("bb", [[0, "#7d7da8"], [0.28, "#50506f"], [0.62, "#2f2f48"], [1, "#18182c"]], 0.34, 0.28, 0.82)}
      ${lin("cap", [[0, "#8f8fb8"], [0.35, "#d6d6f2"], [0.55, "#77779c"], [1, "#3c3c58"]], 0, 0, 1, 0)}
      ${blur("b", 4)}<clipPath id="c"><circle cx="100" cy="112" r="69"/></clipPath>
    </defs>
    <path d="${fuse}" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>
    <path d="${fuse}" fill="none" stroke="#d9a86a" stroke-width="8.5" stroke-linecap="round"/>
    <path d="${fuse}" fill="none" stroke="#fff3d6" stroke-width="8.5" stroke-dasharray="5 5"/>
    <circle cx="100" cy="112" r="70" fill="url(#bb)" stroke="${INK}" stroke-width="12"/>
    <g clip-path="url(#c)">
      <path d="${arc(100, 112, 63, 5, 120)}" fill="none" stroke="#8f86ff" stroke-opacity="0.75" stroke-width="9" stroke-linecap="round" filter="url(#b)"/>
      <path d="${arc(100, 112, 62, 28, 78)}" fill="none" stroke="#b9b4ff" stroke-opacity="0.55" stroke-width="4" stroke-linecap="round"/>
      <ellipse cx="132" cy="60" rx="34" ry="15" transform="rotate(32 132 60)" fill="#0d0d1c" fill-opacity="0.5"/>
    </g>
    <g transform="rotate(32 132 49)">
      <path d="M110 40Q110 33 117 33H147Q154 33 154 40V60Q132 70 110 60Z" fill="url(#cap)" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>
      <path d="M113 53Q132 61 151 53" fill="none" stroke="${INK}" stroke-opacity="0.45" stroke-width="3.5"/><ellipse cx="132" cy="37.5" rx="9" ry="3" fill="${INK}" fill-opacity="0.7"/>
    </g>
    <path d="M42 104C40 82 56 62 76 57C84 56 84 63 77 67C62 75 54 86 51 104C49 111 43 111 42 104Z" fill="#fff" fill-opacity="0.92"/>
    <circle cx="48" cy="123" r="5" fill="#fff" fill-opacity="0.75"/>`,
  );
}

function chestSvg(boss) {
  // 가운데 (130,110). 반너비 s = 90px
  const B = boss ? ["#ff86c6", "#f0579f", "#b32a78"] : ["#8a68ff", "#6a45ea", "#4224a8"];
  const L = boss ? ["#ffd0ea", "#ff8fcf", "#e0489c"] : ["#cbbcff", "#9a7cff", "#6540e0"];
  const line = boss ? "#8c1a5c" : "#2f1787";
  const lid = "M32 104V80C32 48 52 28 84 28H176C208 28 228 48 228 80V104Z";
  const box = "M38 100H222V168Q222 182 208 182H52Q38 182 38 168Z";
  // 금 띠: 뚜껑에서는 볼록하게, 몸통에서는 곧게. 못 네 개
  const band = (x, m) => {
    const p = `M${x} 30H${x + 25}V181H${x}Z`;
    return `<path d="${p}" fill="url(#gd)" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/><path d="M${x + 6} 36V98M${x + 6} 114V174" stroke="#fffbd0" stroke-opacity="0.85" stroke-width="3.5" stroke-linecap="round"/><path d="M${x + 20} 34V178" stroke="#b8640a" stroke-opacity="0.55" stroke-width="4"/>${[50, 84, 128, 162].map((y) => `<circle cx="${x + 13}" cy="${y + 1.5}" r="4.6" fill="#a85c08"/><circle cx="${x + 13}" cy="${y}" r="4.4" fill="#ffe88a"/><circle cx="${x + 12}" cy="${y - 1.5}" r="1.6" fill="#fff"/>`).join("")}`;
  };
  // 모서리 쇠: 몸통 아래 두 귀퉁이
  const corner = (s) => `<path d="M38 150Q58 152 60 182H52Q38 182 38 168Z" fill="url(#gd)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"${s < 0 ? ` transform="translate(260 0) scale(-1 1)"` : ""}/>`;
  return svg(
    260,
    210,
    `<defs>
      ${lin("bd", [[0, B[2]], [0.16, B[1]], [0.55, B[0]], [1, B[2]]])}
      ${lin("ld", [[0, L[0]], [0.3, L[1]], [0.75, L[2]], [1, B[2]]])}
      ${lin("gd", [[0, "#fff3a0"], [0.4, "#ffd43b"], [0.75, "#f2a81e"], [1, "#c8780a"]], 0.1, 0, 0.9, 1)}
      ${lin("gh", [[0, "#fff6b8"], [0.5, "#ffd43b"], [1, "#d98a10"]])}
      ${lin("side", [[0, "#150a40", 0.42], [0.14, "#150a40", 0], [0.86, "#150a40", 0], [1, "#150a40", 0.5]], 0, 0, 1, 0)}
      ${blur("b", 4)}<clipPath id="lc"><path d="${lid}"/></clipPath><clipPath id="bc"><path d="${box}"/></clipPath>
    </defs>
    <path d="${box}" fill="url(#bd)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    <g clip-path="url(#bc)">
      <path d="M38 133H222M38 158H222" stroke="${line}" stroke-opacity="0.65" stroke-width="3.5"/><path d="M38 136.5H222M38 161.5H222" stroke="#fff" stroke-opacity="0.24" stroke-width="2.5"/>
      <rect x="38" y="98" width="184" height="84" fill="url(#side)"/>
      <rect x="38" y="100" width="184" height="20" fill="${INK}" fill-opacity="0.4" filter="url(#b)"/>
      <path d="M44 177H216" stroke="${boss ? "#ffd43b" : "#7ee8ff"}" stroke-opacity="0.4" stroke-width="6" filter="url(#b)"/>
    </g>
    <path d="${box}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    ${corner(1)}${corner(-1)}
    <path d="${lid}" fill="url(#ld)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    <g clip-path="url(#lc)">
      <path d="M32 70Q130 62 228 70" fill="none" stroke="${line}" stroke-opacity="0.5" stroke-width="3.5"/><path d="M32 73.5Q130 65.5 228 73.5" fill="none" stroke="#fff" stroke-opacity="0.28" stroke-width="2.5"/>
      <rect x="32" y="26" width="196" height="80" fill="url(#side)"/>
      <path d="M92 41H168" stroke="#fff" stroke-opacity="0.85" stroke-width="8" stroke-linecap="round"/><path d="M42 74Q43 54 52 46" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="6" stroke-linecap="round"/>
    </g>
    <path d="${lid}" fill="none" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    ${band(58)}${band(177)}
    <!-- 뚜껑 아랫단 금테 -->
    <rect x="30" y="93" width="200" height="16" rx="5" fill="url(#gh)" stroke="${INK}" stroke-width="6"/>
    <path d="M37 98H223" stroke="#fffde0" stroke-opacity="0.9" stroke-width="3" stroke-linecap="round"/>
    <!-- 자물쇠 -->
    <path d="M104 92Q104 84 112 84H148Q156 84 156 92V116Q156 134 130 142Q104 134 104 116Z" fill="url(#gd)" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
    <path d="M111 95Q111 91 115 91H144" fill="none" stroke="#fffde0" stroke-width="4" stroke-linecap="round"/><path d="M149 98V115Q148 127 131 134" fill="none" stroke="#b8640a" stroke-opacity="0.6" stroke-width="4" stroke-linecap="round"/>
    <path d="M130 98a8.5 8.5 0 0 1 4.8 15.500L137 125H123L125.200 113.500A8.500 8.500 0 0 1 130 98Z" fill="${INK}"/>
    ${
      boss
        ? `<path d="${roundPoly(starPts(130, 55, 29, 0.55), 5)}" fill="url(#gd)" stroke="${INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/>${starPts(130, 55, 23, 0.52)
            .map((p, i, a) => `<path d="${poly([[130, 55], p, a[(i + 1) % 10]])}" fill="${["#fffbd0", "#ffc52b", "#e8990f", "#ffd43b", "#d98510", "#ffd43b", "#e8990f", "#ffe27a", "#ffc52b", "#fffbd0"][i]}"/>`)
            .join("")}`
        : `<path d="${roundPoly([[130, 46], [142, 58], [130, 70], [118, 58]], 4)}" fill="#7ee8ff" stroke="${INK}" stroke-width="6" stroke-linejoin="round" paint-order="stroke"/><path d="M130 48L140 58H130Z" fill="#fff" fill-opacity="0.75"/><path d="M130 68L120 58H130Z" fill="#2f9fd8" fill-opacity="0.7"/>`
    }
    ${glint(214, 38, 17)}`,
  );
}

function postSvg() {
  const c = 100;
  return svg(
    200,
    200,
    `<defs>
      ${rad("pb", [[0, "#fff6a8"], [0.5, "#ffdb4a"], [1, "#ffc21f"]], 0.4, 0.35, 0.75)}
      ${rad("sh", [[0, "#ffffff", 0.35], [0.4, "#ffffff", 0], [0.68, "#a8380a", 0.06], [1, "#a02a3a", 0.62]], 0.36, 0.3, 0.8)}
      ${blur("b", 3)}<clipPath id="pc"><circle cx="${c}" cy="${c}" r="77"/></clipPath>
    </defs>
    <circle cx="${c}" cy="${c}" r="78" fill="url(#pb)" stroke="${INK}" stroke-width="14" paint-order="stroke"/>
    <g clip-path="url(#pc)">
      ${swirl(c, c, 80, 6, 95, `fill="#ff6fb5"`)}
      ${swirl(c, c, 80, 6, 95, `fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="3" stroke-linejoin="round"`)}
      <circle cx="${c}" cy="${c}" r="80" fill="url(#sh)"/>
      <path d="${arc(c, c, 69, 15, 100)}" fill="none" stroke="#fff0b0" stroke-opacity="0.9" stroke-width="7" stroke-linecap="round" filter="url(#b)"/>
    </g>
    <path d="M42 92C42 66 60 46 84 41C94 40 94 49 86 53C70 60 60 70 55 92C52 101 43 101 42 92Z" fill="#fff" fill-opacity="0.95"/>
    <circle cx="50" cy="112" r="5.5" fill="#fff" fill-opacity="0.85"/>`,
  );
}

/** 폭죽 통 (펑펑의 전용 무기). 통 가운데 (100, 112). 심지 끝 불꽃은 게임이 덧그린다 */
function kegSvg() {
  return svg(
    200,
    200,
    `<defs>${lin("kr", [[0, "#ff9a8c"], [0.4, "#ff5a5a"], [1, "#b81c40"]], 0, 0, 1, 0.2)}${lin("ky", [[0, "#fff0a0"], [0.45, "#ffd43b"], [1, "#e0880e"]], 0, 0, 1, 0.2)}</defs>
    <path d="M100 50Q100 30 116 24" fill="none" stroke="${INK}" stroke-width="22" stroke-linecap="round"/><path d="M100 50Q100 30 116 24" fill="none" stroke="#fff3d6" stroke-width="9" stroke-linecap="round"/>
    <path d="M46 62Q100 40 154 62Q176 112 154 170Q100 194 46 170Q24 112 46 62Z" fill="url(#kr)" stroke="${INK}" stroke-width="13" stroke-linejoin="round"/>
    <path d="M33 92Q100 72 167 92L168 136Q100 158 32 136Z" fill="url(#ky)" stroke="${INK}" stroke-width="7"/><ellipse cx="100" cy="60" rx="44" ry="11" fill="#7a1238"/>
    <path d="${roundPoly(starPts(100, 116, 26, 0.52), 3)}" fill="#fff" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>
    <path d="M56 78Q42 112 56 154" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="11" stroke-linecap="round"/>`,
  );
}

/** 언 방울 위에 얹는 얼음 껍질 (가운데 (100, 100), 방울 반지름 60). 가운데는 거의 투명해 방울 색과 표식이 보인다 */
function iceSvg() {
  const hex = [[100, 14], [158, 38], [186, 98], [164, 158], [104, 186], [42, 164], [14, 104], [38, 44]];
  const inn = hex.map(([x, y]) => [100 + (x - 100) * 0.74, 100 + (y - 100) * 0.74]);
  const face = hex.map((p, i) => `<path d="${poly([p, hex[(i + 1) % 8], inn[(i + 1) % 8], inn[i]])}" fill="${["#ffffff", "#d8fbff", "#8fd8f0", "#6cc0e4", "#7ccbe8", "#a8e4f6", "#dffcff", "#ffffff"][i]}" fill-opacity="0.62"/>`).join("");
  return svg(
    200,
    200,
    `<path d="${roundPoly(hex, 6)}" fill="#c9f6ff" fill-opacity="0.04" stroke="${INK}" stroke-width="13" stroke-linejoin="round"/>${face}<path d="${roundPoly(hex, 6)}" fill="none" stroke="#f2feff" stroke-width="6" stroke-linejoin="round"/><path d="${poly(inn)}" fill="none" stroke="#ffffff" stroke-opacity="0.75" stroke-width="3.500"/>
    <path d="M56 74L84 48M64 90L74 80" stroke="#fff" stroke-width="9" stroke-linecap="round"/><path d="${spark(150, 54, 21)}${spark(52, 146, 14)}" fill="#fff"/>`,
  );
}

function shadowSvg() {
  return svg(
    200,
    100,
    `<defs><radialGradient id="s"><stop offset="0" stop-color="#03041a" stop-opacity="0.6"/><stop offset="0.6" stop-color="#03041a" stop-opacity="0.35"/><stop offset="1" stop-color="#03041a" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="100" cy="50" rx="100" ry="50" fill="url(#s)"/>`,
  );
}

/* ───────────── 주인공 16명 ─────────────
 * 몸 반지름을 100으로 놓고 (0, 0) 둘레에 그린다. 판 안 그림·초상·대표 그림이 같은 원화를 쓴다.
 * 적 방울과 다른 점: 크림색 몸, 색 모자, 까만 콩 눈(적은 흰자 있는 눈), 발과 손, 소품. */
const HEROES = {
  shepherd: { tint: "#7ee8ff", deep: "#2f8fd8", bg: ["#2b4fa8", "#1a2568"] },
  cue: { tint: "#4fe396", deep: "#159a63", bg: ["#1f6f78", "#152f5c"] },
  olly: { tint: "#ffb347", deep: "#e07820", bg: ["#8a4a86", "#3a2470"] },
  pale: { tint: "#ff86c8", deep: "#d23d94", bg: ["#7a3aa0", "#2c2070"] },
  frost: { tint: "#9af5e6", deep: "#1fa3ab", bg: ["#3f8fae", "#1c2f6e"] },
  boomer: { tint: "#ff6656", deep: "#bf1f3a", bg: ["#a8324a", "#3a1550"] },
  breeze: { tint: "#d2f060", deep: "#86b522", bg: ["#6a7a3a", "#2c2a68"] },
  spark: { tint: "#ffe14d", deep: "#e09a0c", bg: ["#5a3cb0", "#1e1650"] },
  sprout: { tint: "#8be05a", deep: "#3f9a3a", bg: ["#2f7a5a", "#17304a"] },
  yoyo: { tint: "#ff8a3c", deep: "#d4480f", bg: ["#12808c", "#22205e"] },
  twinkle: { tint: "#7088f0", deep: "#2c2f96", bg: ["#3a4a9c", "#0d1038"] },
  prank: { tint: "#b87aff", deep: "#5c22b4", bg: ["#b86a2a", "#3a1a4c"] },
  gulp: { tint: "#d99058", deep: "#7a3c1e", bg: ["#a85a6a", "#3a1640"] },
  echo: { tint: "#c9d3f2", deep: "#6574ae", bg: ["#5a86b8", "#1c2358"] },
  stack: { tint: "#ff8683", deep: "#c8405a", bg: ["#2a8a86", "#20245e"] },
  thump: { tint: "#f2427e", deep: "#9a164e", bg: ["#4a78c8", "#2a1a66"] },
};
/** 표정: 눈·입·볼. mood = calm(둥근 눈 웃음) | brave(눈썹) | wink | joy(입 벌림) | blow(호 부는 입) | grin(이 보이는 웃음) | serene(눈 감은 웃음)
 * | zap(송곳니 웃음) | bloom(속눈썹) | tongue(윙크하며 메롱)
 * | sleepy(반쯤 감긴 눈) | smirk(한쪽 눈썹을 올린 능청)
 * | guts(굳센 눈썹에 활짝 웃음)
 * | gleam(눈에 금빛 별이 반짝, 흐뭇한 웃음)
 * | munch(볼 가득 오물오물) | shout(눈을 꼭 감고 크게 외침) */
function heroFace(mood, w) {
  const eye = (x) => `<ellipse cx="${x}" cy="4" rx="15.500" ry="22" fill="${INK}"/><ellipse cx="${x + 1}" cy="14" rx="9.500" ry="9" fill="#6a4fd0" fill-opacity="0.75"/><ellipse cx="${x - 4.5}" cy="-5" rx="6" ry="7.500" fill="#fff"/><circle cx="${x + 5}" cy="12" r="3" fill="#fff" fill-opacity="0.9"/>`;
  const l = (d, sw = w) => `<path d="${d}" fill="none" stroke="${INK}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  let s = `<ellipse cx="-62" cy="30" rx="16" ry="10" fill="#ff7a9e" fill-opacity="0.55"/><ellipse cx="62" cy="30" rx="16" ry="10" fill="#ff7a9e" fill-opacity="0.55"/>`;
  if (mood === "shout") s += l("M-52 10L-34 -4L-18 8M18 8L34 -4L52 10", w * 1.2);
  else if (mood === "serene") s += l("M-50 8Q-34 -10 -18 8M18 8Q34 -10 50 8", w * 1.15);
  else s += eye(-34) + (mood === "wink" || mood === "tongue" ? l("M20 8Q34 -8 50 6", w * 1.1) : eye(34));
  // 반쯤 감긴 눈꺼풀 (몸과 같은 크림색)
  const lid = (x, y0, y1) => `<path d="M${x - 19} ${y0}V-22Q${x} -30 ${x + 19} -22V${y1}Q${x} ${(y0 + y1) / 2 + 3} ${x - 19} ${y0}Z" fill="#fff0d8"/>` + l(`M${x - 18} ${y0}Q${x} ${(y0 + y1) / 2 + 3} ${x + 18} ${y1}`, w * 1.05);
  if (mood === "munch") s += l("M-15 27Q-8 39 0 29Q8 39 15 27") + l("M-7 44Q0 48 7 44", w * 0.7) + `<g fill="#e8a860" stroke="${INK}" stroke-width="${w * 0.45}"><circle cx="24" cy="46" r="5"/><circle cx="-25" cy="42" r="4"/></g>`;
  else if (mood === "shout") s += `<path d="M-25 24Q0 16 25 24Q30 60 0 62Q-30 60 -25 24Z" fill="#8c1c48" stroke="${INK}" stroke-width="${w * 0.85}" stroke-linejoin="round"/><path d="M-19 25Q0 20 19 25L17 32Q0 28 -17 32Z" fill="#fff"/><path d="M-15 54Q0 40 15 54Q0 62 -15 54Z" fill="#ff8fa8"/>`;
  else if (mood === "guts") s += l("M-54 -30L-22 -20M54 -30L22 -20", w * 1.25) + `<path d="M-22 25Q0 32 22 25Q20 52 0 52Q-20 52 -22 25Z" fill="#a8285a" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linejoin="round"/><path d="M-17 27Q0 32 17 27L16 33Q0 37 -16 33Z" fill="#fff"/><path d="M-10 47Q0 38 10 47Q0 53 -10 47Z" fill="#ff8fa8"/>`;
  else if (mood === "gleam") s += [-34, 34].map((x) => `<path d="${spark(x - 1, 2, 14)}" fill="#ffe14d"/>`).join("") + `<path d="M-19 25Q0 34 19 25Q17 47 0 47Q-17 47 -19 25Z" fill="#a8285a" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linejoin="round"/><path d="M-9 42Q0 34 9 42Q0 48 -9 42Z" fill="#ff8fa8"/>`;
  else if (mood === "sleepy") s += lid(-34, 5, -6) + lid(34, -6, 5) + l("M-11 29Q0 39 11 29");
  else if (mood === "smirk") s += lid(-34, -9, -2) + l("M18 -32Q34 -42 50 -30") + `<path d="M-14 28Q8 38 30 20Q30 42 10 46Q-8 46 -14 28Z" fill="#fff" stroke="${INK}" stroke-width="${w * 0.85}" stroke-linejoin="round"/>` + l("M1 33L2 45M16 30L18 43", w * 0.45);
  else if (mood === "brave") s += l("M-52 -28L-24 -21M52 -28L24 -21") + l("M-13 30Q0 42 13 30");
  else if (mood === "wink") s += l("M-12 30Q6 44 20 26");
  else if (mood === "joy") s += `<path d="M-17 27Q0 32 17 27Q17 53 0 53Q-17 53 -17 27Z" fill="#a8285a" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linejoin="round"/><path d="M-9 47Q0 38 9 47Q0 54 -9 47Z" fill="#ff8fa8"/>`;
  else if (mood === "blow") s += `<ellipse cx="4" cy="36" rx="8" ry="9" fill="#a8285a" stroke="${INK}" stroke-width="${w * 0.8}"/>`;
  else if (mood === "grin") s += `<path d="M-22 26Q0 34 22 26Q20 50 0 50Q-20 50 -22 26Z" fill="#fff" stroke="${INK}" stroke-width="${w * 0.85}" stroke-linejoin="round"/><path d="M-20 38Q0 44 20 38M0 31V49" fill="none" stroke="${INK}" stroke-width="${w * 0.45}"/>` + l("M-50 -26L-26 -22M50 -26L26 -22");
  else if (mood === "serene") s += l("M-11 28Q0 40 11 28");
  else if (mood === "zap") s += `<path d="M-20 25Q4 34 24 22Q22 50 2 51Q-16 50 -20 25Z" fill="#a8285a" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linejoin="round"/><path d="M8 29L20 25L15 39Z" fill="#fff"/><path d="M-9 46Q2 38 13 46Q2 53 -9 46Z" fill="#ff8fa8"/>` + l("M-52 -20L-26 -27M52 -28L24 -21");
  else if (mood === "bloom") s += l("M-49 -9L-59 -15M-51 1L-62 -1M49 -9L59 -15M51 1L62 -1", w * 0.8) + l("M-12 29Q0 42 12 29");
  else if (mood === "tongue") s += `<path d="M2 34Q2 52 12 52Q22 50 19 30Z" fill="#ff7a9a" stroke="${INK}" stroke-width="${w * 0.75}" stroke-linejoin="round"/>` + l("M-14 29Q4 42 24 26");
  else s += l("M-12 29Q-6 37 0 30Q6 37 12 29");
  return s;
}
/**
 * 주인공 한 명. o.w 외곽선 두께, o.face 표정(없으면 얼굴을 비운다: 판 안에서는 게임이 바라보는 쪽으로 그린다), o.fine 작은 장식까지 그릴지
 */
function hero(id, o) {
  const { tint, deep } = HEROES[id];
  const w = o.w;
  const u = `${id}${o.key ?? ""}`;
  const light = mix(tint, "#ffffff", id === "stack" ? 0.4 : 0.6);
  const ink = `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const defs = `<defs>
    ${rad(`${u}b`, [[0, "#ffffff"], [0.45, "#fff6e0"], [0.8, "#ffe6bd"], [1, "#eebf90"]], 0.38, 0.32, 0.75)}
    ${lin(`${u}h`, [[0, light], [0.45, tint], [1, deep]], 0.25, 0, 0.7, 1)}
    ${lin(`${u}d`, [[0, tint], [1, mix(deep, INK, 0.25)]], 0.3, 0, 0.7, 1)}
    ${lin(`${u}g`, [[0, "#fff6b0"], [0.5, "#ffd43b"], [1, "#e8940f"]], 0.2, 0, 0.8, 1)}
    ${lin(`${u}w`, [[0, "#ffe2b0"], [0.45, "#e8a860"], [1, "#a8602c"]], 0, 0, 1, 0.3)}
    ${rad(`${u}p`, [[0, "#ffffff"], [0.6, "#f3f0ff"], [1, "#b8aee8"]], 0.36, 0.32, 0.78)}
    ${id === "prank" ? lin(`${u}y`, [[0, "#ffffff"], [0.55, "#fff0dc"], [1, "#e2b4c8"]], 0.25, 0, 0.7, 1) : ""}${id === "sprout" ? lin(`${u}y`, [[0, "#fff4c0"], [0.5, "#ffd98a"], [1, "#d99a3c"]], 0.25, 0, 0.7, 1) + lin(`${u}t`, [[0, "#ffab6a"], [1, "#c8501e"]]) : ""}${blur(`${u}s`, 7)}
    <clipPath id="${u}c"><path d="M0 -99C58 -99 100 -56 100 2C100 60 62 99 0 99C-62 99 -100 60 -100 2C-100 -56 -58 -99 0 -99Z"/></clipPath>
  </defs>`;
  const hand = (x, y) => `<circle cx="${x}" cy="${y}" r="21" fill="url(#${u}b)" ${ink}/>`;
  const shine = (d, sw, op = 0.92) => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round"/>`;
  let back = "";
  let hat = "";
  let front = "";
  let mark = "";
  let shade = "M-104 -14Q0 -46 104 -14V-2Q0 -33 -104 -2Z";
  if (id === "shepherd") {
    // 방패지기: 투구 모자에 금 테, 꼭대기 방울, 별 방패
    hat = `<circle cx="0" cy="-124" r="25" fill="url(#${u}g)" ${ink}/>${shine("M-10 -128Q-8 -138 2 -139", 6)}
      <path d="M-103 -14C-106 -82 -62 -116 0 -116C62 -116 106 -82 103 -14Q54 -38 0 -38Q-54 -38 -103 -14Z" fill="url(#${u}h)" ${ink}/>
      <path d="M0 -112V-46" stroke="${deep}" stroke-opacity="0.55" stroke-width="8"/>${o.fine ? `<path d="M-50 -104Q-62 -76 -60 -42M50 -104Q62 -76 60 -42" fill="none" stroke="${deep}" stroke-opacity="0.35" stroke-width="5"/>` : ""}
      <path d="M-104 -12Q0 -52 104 -12L100 -32Q0 -70 -100 -32Z" fill="url(#${u}g)" ${ink}/>
      ${shine("M-78 -62Q-66 -90 -38 -100", 11)}`;
    const sx = 99;
    const sy = 58;
    front = `${hand(-86, 54)}<circle cx="${sx}" cy="${sy}" r="53" fill="url(#${u}g)" ${ink}/><circle cx="${sx}" cy="${sy}" r="39" fill="url(#${u}d)" stroke="${INK}" stroke-width="${w * 0.6}"/>
      <path d="${roundPoly(starPts(sx, sy + 2, 29, 0.52), 5)}" fill="#fff" ${o.fine ? `stroke="${mix(deep, INK, 0.4)}" stroke-width="4"` : ""}/>${shine(arc(sx, sy, 46, 195, 245), 7)}`;
    if (o.fine) for (let k = 0; k < 8; k++) front += `<circle cx="${n1(polar(sx, sy, 46.2, k * 45 + 22)[0])}" cy="${n1(polar(sx, sy, 46.2, k * 45 + 22)[1])}" r="3.4" fill="#a85c08"/>`;
  } else if (id === "cue") {
    // 당구 고수: 초록 헌팅캡, 뒤로 멘 큐대, 흰 공
    const q = (a, b, sw, c) => `<path d="M${a}L${b}" stroke="${c}" stroke-width="${sw}" stroke-linecap="butt"/>`;
    back = `<path d="M-116 104L128 -140" stroke="${INK}" stroke-width="${19 + w * 2}" stroke-linecap="round"/>${q("-116 104", "128 -140", 20, `#d98a45`)}${q("-119 98", "121 -142", 6, "#ffe0ae")}${q("-116 104", "-66 54", 21, "#7a3a8c")}${q("112 -124", "123 -135", 20, "#fff6e0")}${q("122 -134", "133 -145", 19, "#4aa8ff")}`;
    hat = `<path d="M-101 -24C-116 -84 -64 -124 4 -122C70 -120 112 -78 100 -26Q50 -50 0 -50Q-50 -48 -101 -24Z" fill="url(#${u}h)" ${ink}/>
      <path d="M2 -120Q-40 -92 -46 -46M2 -120Q44 -92 48 -47" fill="none" stroke="${deep}" stroke-opacity="0.6" stroke-width="6"/>
      <ellipse cx="2" cy="-121" rx="15" ry="9" fill="${deep}" ${ink}/>
      <path d="M-34 -46Q30 -62 92 -34Q122 -20 116 -4Q66 -30 -30 -24Q-44 -34 -34 -46Z" fill="url(#${u}d)" ${ink}/>${shine("M6 -44Q52 -46 88 -26", 6, 0.55)}
      ${shine("M-78 -62Q-68 -90 -40 -102", 11)}`;
    shade = "M-104 -14Q0 -44 110 -4V6Q0 -30 -104 -2Z";
    front = `${hand(-90, 58)}<circle cx="97" cy="56" r="37" fill="url(#${u}p)" ${ink}/><circle cx="107" cy="61" r="11" fill="#ff5470"/>${shine(arc(97, 56, 24, 195, 250), 7)}`;
    if (o.fine) mark = `<path d="M0 78L-27 64Q-32 78 -27 92ZM0 78L27 64Q32 78 27 92Z" fill="#ff6fb5" ${ink}/><circle cx="0" cy="78" r="8" fill="#ff9fd0" stroke="${INK}" stroke-width="${w * 0.8}"/>`;
  } else if (id === "olly") {
    // 모으기 달인: 뭉게뭉게 솜 모자, 머리 위에 올라탄 짝꿍 방울
    const puffs = [[-94, -22, 25], [-86, -62, 32], [-46, -90, 34], [4, -100, 36], [56, -86, 34], [90, -56, 31], [96, -18, 24]];
    const puff = puffs.map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join("");
    const inner = "M-98 -14C-92 -76 -50 -100 0 -100S92 -76 98 -14Q50 -46 0 -46T-98 -14Z";
    hat = `<g fill="${INK}" stroke="${INK}" stroke-width="${w * 2}" stroke-linejoin="round">${puff}<path d="${inner}"/></g><g fill="${tint}">${puff}<path d="${inner}"/></g>
      <g fill="${deep}" fill-opacity="0.55">${puffs.map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join("")}</g>
      <g fill="url(#${u}h)">${puffs.map(([x, y, q]) => `<circle cx="${n1(x - q * 0.09)}" cy="${n1(y - q * 0.12)}" r="${n1(q * 0.87)}"/>`).join("")}<ellipse cx="0" cy="-66" rx="62" ry="24"/></g>
      <g>${puffs.slice(1, 6).map(([x, y, q]) => shine(arc(x, y, q * 0.62, 195, 265), 8, 0.75)).join("")}</g>
      <path d="M-92 -20Q-50 -50 0 -50T92 -20" fill="none" stroke="#fff0d0" stroke-width="13" stroke-linecap="round"/>`;
    const by = -127;
    hat += `<g transform="translate(26 ${by})"><circle r="37" fill="url(#${u}p)" ${ink}/><circle cx="-11" cy="4" r="5.500" fill="${INK}"/><circle cx="13" cy="4" r="5.500" fill="${INK}"/>${o.fine ? `<path d="M-4 14Q1 19 6 14" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/><ellipse cx="-20" cy="13" rx="6" ry="4" fill="#ff9ab8"/><ellipse cx="22" cy="13" rx="6" ry="4" fill="#ff9ab8"/>` : ""}<path d="M8 -32L-18 -48Q-24 -32 -16 -20ZM8 -32L34 -48Q40 -30 32 -18Z" fill="#ff5f94" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linejoin="round"/><circle cx="8" cy="-32" r="8" fill="#ffa0c0" stroke="${INK}" stroke-width="${w * 0.7}"/></g>`;
    front = hand(-88, 50) + hand(88, 50);
    if (o.fine) mark = `<path d="M-70 76Q0 106 70 76" fill="none" stroke="${deep}" stroke-opacity="0.35" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 15"/>`;
  } else if (id === "frost") {
    // 얼음 술사: 흰 털모자 위로 솟은 얼음 결정 셋, 털 귀덮개, 손에 눈꽃 구슬
    const spike = (x, h, q, rot) => `<g transform="translate(${x} -98) rotate(${rot})"><path d="M${-q} 0L${-q * 0.86} ${-h * 0.66}L0 ${-h}L${q * 0.86} ${-h * 0.66}L${q} 0Z" fill="url(#${u}h)" ${ink}/><path d="M${-q * 0.86} ${-h * 0.66}L0 ${-h}V0H${-q}Z" fill="#fff" fill-opacity="0.45"/><path d="M0 ${-h}L${q * 0.86} ${-h * 0.66}L${q} 0H${q * 0.4}Z" fill="${deep}" fill-opacity="0.35"/></g>`;
    hat = `${spike(-28, 62, 20, -26)}${spike(32, 54, 18, 28)}${spike(2, 76, 25, 2)}
      <path d="M-103 -18C-112 -74 -78 -112 -46 -112Q-28 -126 0 -120Q28 -126 46 -112C78 -112 112 -74 103 -18Q54 -46 0 -46Q-54 -46 -103 -18Z" fill="url(#${u}p)" ${ink}/>
      <path d="M-66 -84Q-58 -72 -64 -60M-30 -98Q-22 -86 -28 -74M10 -102Q18 -90 12 -78M48 -94Q56 -82 50 -70" fill="none" stroke="#a9bbe4" stroke-width="7" stroke-linecap="round"/>
      <path d="M-106 -10C-108 -30 -96 -44 -78 -50Q0 -80 78 -50C96 -44 108 -30 106 -10Q54 -46 0 -46Q-54 -46 -106 -10Z" fill="url(#${u}h)" ${ink}/>${shine("M-84 -32Q-60 -46 -34 -52", 7, 0.85)}
      <path d="M-116 -14Q-98 -28 -80 -14L-82 28Q-98 44 -114 28ZM116 -14Q98 -28 80 -14L82 28Q98 44 114 28Z" fill="url(#${u}p)" ${ink}/><path d="M-98 -4V20M98 -4V20" stroke="${tint}" stroke-width="13" stroke-linecap="round"/>`;
    const fx = 98;
    const fy = 64;
    front = `${hand(-86, 60)}<circle cx="${fx}" cy="${fy}" r="38" fill="url(#${u}h)" ${ink}/><g stroke="#fff" stroke-width="7" stroke-linecap="round">${[0, 60, 120].map((a) => `<path d="M-23 0H23M-15 -8L-10 0L-15 8M15 -8L10 0L15 8" fill="none" transform="translate(${fx} ${fy}) rotate(${a + 30})"/>`).join("")}</g>${shine(arc(fx, fy, 29, 200, 240), 5)}`;
    if (o.fine) mark = `<path d="M-110 64Q0 104 110 64V88Q0 124 -110 88Z" fill="${tint}" stroke="${INK}" stroke-width="${w * 0.8}"/><path d="M-60 80V102M-22 88V110M22 88V110M60 80V102" stroke="${deep}" stroke-width="7" stroke-opacity="0.6"/>`;
  } else if (id === "boomer") {
    // 폭죽쟁이: 폭죽 통 모양 모자와 타는 심지, 등에 멘 로켓, 손에 든 폭죽 통
    back = `<path d="M-60 104L-108 -34" stroke="${INK}" stroke-width="${11 + w * 2}" stroke-linecap="round"/><path d="M-60 104L-108 -34" stroke="#e8a860" stroke-width="12" stroke-linecap="round"/>
      <g transform="translate(-121 -72) rotate(-19)"><path d="M-21 -24H21V38H-21Z" fill="#5a78f0" ${ink}/><path d="M-27 -22L0 -62L27 -22Z" fill="url(#${u}g)" ${ink}/><path d="M-21 2H21V16H-21Z" fill="#fff3d6"/><path d="M-11 -14V30" stroke="#fff" stroke-opacity="0.7" stroke-width="6" stroke-linecap="round"/></g>`;
    hat = `<path d="M16 -122C16 -140 30 -140 40 -146" fill="none" stroke="${INK}" stroke-width="${9 + w * 1.7}" stroke-linecap="round"/><path d="M16 -122C16 -140 30 -140 40 -146" fill="none" stroke="#fff3d6" stroke-width="9" stroke-linecap="round"/>
      <g transform="rotate(5 0 -60)"><path d="M-62 -46V-114Q0 -134 62 -114V-46Q0 -66 -62 -46Z" fill="url(#${u}h)" ${ink}/><path d="M-62 -98Q0 -118 62 -98V-75Q0 -95 -62 -75Z" fill="url(#${u}g)" stroke="${INK}" stroke-width="${w * 0.5}"/><ellipse cx="0" cy="-116" rx="58" ry="12" fill="${mix(deep, INK, 0.3)}" ${ink}/>${shine("M-45 -104V-66", 10, 0.8)}</g>
      <path d="M-108 -12C-108 -40 -84 -54 -58 -60Q0 -78 58 -60C84 -54 108 -40 108 -12Q54 -44 0 -44Q-54 -44 -108 -12Z" fill="url(#${u}d)" ${ink}/>${shine("M-84 -38Q-70 -47 -52 -51", 8, 0.75)}
      <path d="${roundPoly(starPts(48, -146, 24, 0.55, 6), 3)}" fill="#ffe14d" ${ink} paint-order="stroke"/><circle cx="48" cy="-146" r="6.500" fill="#fff"/>`;
    front = `${hand(-88, 56)}<path d="M104 24Q108 10 120 12" fill="none" stroke="${INK}" stroke-width="${7 + w * 1.5}" stroke-linecap="round"/><path d="M104 24Q108 10 120 12" fill="none" stroke="#fff3d6" stroke-width="7" stroke-linecap="round"/>
      <path d="M74 32Q98 22 124 32Q134 62 124 94Q98 104 74 94Q64 62 74 32Z" fill="url(#${u}h)" ${ink}/><path d="M69 52Q98 44 129 52V73Q98 82 69 73Z" fill="url(#${u}g)"/>${shine("M82 40Q77 62 82 84", 7, 0.8)}`;
    if (o.fine) mark = `<path d="M-52 66H52V120H-52Z" fill="${mix(deep, INK, 0.15)}" stroke="${INK}" stroke-width="${w * 0.8}"/><path d="M-26 78H26V96H-26Z" fill="url(#${u}g)" stroke="${INK}" stroke-width="${w * 0.6}"/>`;
  } else if (id === "breeze") {
    // 바람 춤꾼: 끝이 휙 들린 큰 나뭇잎 모자, 뒤로 휘날리는 보라 스카프, 손에 든 부채
    const ribbon = "M-60 60C-88 30 -96 74 -114 54S-124 26 -131 30M-60 70C-84 72 -92 102 -110 92S-122 78 -130 84";
    back = `<path d="${ribbon}" fill="none" stroke="${INK}" stroke-width="${20 + w * 2}" stroke-linecap="round" stroke-linejoin="round"/><path d="${ribbon}" fill="none" stroke="#a884ff" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/><path d="M-66 56C-88 30 -98 70 -113 50" fill="none" stroke="#e2d4ff" stroke-width="6" stroke-linecap="round"/>`;
    hat = `<path d="M-104 -14C-118 -84 -62 -128 8 -120C56 -114 90 -126 134 -158C140 -104 126 -52 102 -16Q52 -46 0 -46Q-54 -46 -104 -14Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-88 -44C-40 -84 50 -76 116 -132M-46 -68L-42 -108M4 -81L18 -114M-24 -75L2 -50M34 -86L60 -52M66 -98L98 -68" fill="none" stroke="${deep}" stroke-opacity="0.75" stroke-width="7" stroke-linecap="round"/>${shine("M-82 -66Q-68 -94 -34 -105", 11)}`;
    const cx = 76;
    const cy = 78;
    let ribs = "";
    for (let k = 0; k < 5; k++) ribs += `<path d="M${cx} ${cy}L${polar(cx, cy, 76, -78 + k * 22).map(n1)}A76 76 0 0 1 ${polar(cx, cy, 76, -56 + k * 22).map(n1)}Z" fill="${k % 2 ? "#fff" : "#a884ff"}"/>`;
    const fan = `M${cx} ${cy}L${polar(cx, cy, 76, -78).map(n1)}A76 76 0 0 1 ${polar(cx, cy, 76, 32).map(n1)}Z`;
    front = `${hand(-86, 48)}<path d="${fan}" fill="#fff" ${ink}/>${ribs}<path d="${arc(cx, cy, 66, -74, 28)}" fill="none" stroke="#ffd43b" stroke-width="9"/><path d="${fan}" fill="none" ${ink}/>${hand(cx + 2, cy - 2)}`;
    mark = `<path d="M-110 56Q0 100 110 56V84Q0 122 -110 84Z" fill="#a884ff" stroke="${INK}" stroke-width="${w * 0.8}"/>`;
  } else if (id === "spark") {
    // 번개 수리공: 노란 안전모에 솟은 번개 더듬이 둘, 보라 전선이 달린 큰 플러그, 허리의 건전지
    const bolt = (x, y, rot, k) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${k} 1)"><path d="M-14 14L-2 -18H-28L-8 -74H24L8 -42H32L4 14Z" fill="url(#${u}g)" ${ink}/><path d="M-13 -30L-1 -62" stroke="#fff" stroke-opacity="0.9" stroke-width="7" stroke-linecap="round"/></g>`;
    const cord = "M-92 60C-140 84 -128 126 -86 114S-30 118 -22 126";
    back = `<path d="${cord}" fill="none" stroke="${INK}" stroke-width="${13 + w * 2}" stroke-linecap="round"/><path d="${cord}" fill="none" stroke="#8f5bff" stroke-width="13" stroke-linecap="round"/>`;
    hat = `${bolt(-58, -96, -30, -1)}${bolt(58, -96, 30, 1)}
      <path d="M-98 -22C-104 -86 -58 -118 0 -118C58 -118 104 -86 98 -22Q50 -50 0 -50Q-50 -50 -98 -22Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-17 -50V-122Q0 -134 17 -122V-50Q0 -54 -17 -50Z" fill="#8f5bff" ${ink}/><path d="M-7 -112V-74" stroke="#cdb4ff" stroke-width="7" stroke-linecap="round"/>
      <path d="M-116 -8C-114 -34 -92 -46 -74 -50Q0 -74 74 -50C92 -46 114 -34 116 -8Q58 -44 0 -44Q-58 -44 -116 -8Z" fill="url(#${u}h)" ${ink}/>${shine("M-90 -32Q-72 -43 -48 -48", 8, 0.85)}${shine("M-78 -66Q-68 -90 -42 -100", 11)}`;
    // 플러그: 몸통은 보라, 쇠 다리 둘이 위로
    front = `${hand(-90, 56)}<g transform="rotate(14 100 50)"><path d="M86 14V-22M114 14V-22" stroke="${INK}" stroke-width="${11 + w * 1.8}" stroke-linecap="round"/><path d="M86 14V-22M114 14V-22" stroke="#dfe6ff" stroke-width="11" stroke-linecap="round"/>
      <path d="M66 12H134V40C134 66 122 78 100 78S66 66 66 40Z" fill="#8f5bff" ${ink}/><path d="M60 4H140V22H60Z" fill="#b795ff" ${ink}/><path d="M106 28L88 52H100L95 70L114 46H102Z" fill="#ffe14d" stroke="${INK}" stroke-width="${w * 0.4}" stroke-linejoin="round"/></g>${hand(98, 84)}`;
    if (o.fine) mark = `<path d="M-110 62Q0 96 110 62V84Q0 118 -110 84Z" fill="#6a45d8" stroke="${INK}" stroke-width="${w * 0.8}"/>`;
    else mark = `<path d="M-110 62Q0 96 110 62V104H-110Z" fill="#6a45d8" stroke="${INK}" stroke-width="${w * 0.8}"/>`;
  } else if (id === "sprout") {
    // 꽃밭 정원사: 챙 넓은 밀짚모자에 큰 분홍 꽃, 꼭대기의 새순, 손에 든 꽃 화분, 몸을 감은 덩굴
    const leaf = (x, y, rot, k) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${k})"><path d="M0 0C-24 -14 -26 -44 0 -64C26 -44 24 -14 0 0Z" fill="url(#${u}h)" ${ink}/><path d="M0 -8V-42" stroke="${deep}" stroke-width="6" stroke-linecap="round"/></g>`;
    const flower = (x, y, k, petal) => `<g transform="translate(${x} ${y}) scale(${k})"><g fill="${petal}" ${ink}>${[0, 72, 144, 216, 288].map((a) => `<circle cx="${n1(polar(0, 0, 19, a - 90)[0])}" cy="${n1(polar(0, 0, 19, a - 90)[1])}" r="15.500"/>`).join("")}</g><g fill="${petal}">${[0, 72, 144, 216, 288].map((a) => `<circle cx="${n1(polar(0, 0, 17, a - 90)[0])}" cy="${n1(polar(0, 0, 17, a - 90)[1])}" r="14"/>`).join("")}</g><circle r="12" fill="#ffd43b" stroke="${INK}" stroke-width="${w * 0.7}"/></g>`;
    shade = "M-104 -8Q0 -34 104 -8V8Q0 -18 -104 8Z";
    hat = `${leaf(-2, -118, -46, 0.86)}${leaf(2, -118, 42, 0.98)}
      <path d="M-68 -46C-72 -104 -40 -126 0 -126S72 -104 68 -46Z" fill="url(#${u}y)" ${ink}/>
      <path d="M-146 -24C-138 -56 -70 -66 0 -66S138 -56 146 -24C142 -4 92 -14 60 -24Q0 -40 -60 -24C-92 -14 -142 -4 -146 -24Z" fill="url(#${u}y)" ${ink}/>
      <path d="M-69 -66C-40 -52 40 -52 69 -66L70 -84C40 -70 -40 -70 -70 -84Z" fill="#ff86c8" stroke="${INK}" stroke-width="${w * 0.7}" stroke-linejoin="round"/>
      ${o.fine ? `<path d="M-124 -30Q-94 -46 -62 -48M124 -30Q100 -43 72 -47M-44 -100Q0 -112 44 -100" fill="none" stroke="#b8781e" stroke-opacity="0.55" stroke-width="5" stroke-linecap="round"/>` : ""}${shine("M-52 -92Q-46 -108 -28 -114", 9)}${flower(-46, -70, 1.02, "#ffb3dc")}`;
    // 화분과 꽃
    front = `${hand(-88, 54)}<path d="M100 44Q96 24 101 6" fill="none" stroke="${INK}" stroke-width="${9 + w * 1.8}" stroke-linecap="round"/><path d="M100 44Q96 24 101 6" fill="none" stroke="#5cc046" stroke-width="9" stroke-linecap="round"/>${leaf(100, 40, -62, 0.56)}${leaf(100, 40, 62, 0.56)}${flower(102, 4, 0.94, "#ffb3dc")}
      <path d="M72 58H130L121 100Q120 106 113 106H89Q82 106 81 100Z" fill="url(#${u}t)" ${ink}/><path d="M64 42H138V62H64Z" fill="#ff9a5c" ${ink}/>${shine("M83 70L87 92", 7, 0.7)}${hand(74, 82)}`;
    mark = `<path d="M-112 34C-70 74 -20 88 40 78S96 52 112 62" fill="none" stroke="${INK}" stroke-width="${10 + w * 1.5}"/><path d="M-112 34C-70 74 -20 88 40 78S96 52 112 62" fill="none" stroke="#5cc046" stroke-width="10"/>${[[-52, 68, 18], [-6, 82, -36], [34, 80, 24]].map(([x, y, a]) => `<path d="M0 0C-12 -6 -13 -22 0 -31C13 -22 12 -6 0 0Z" transform="translate(${x} ${y}) rotate(${a})" fill="${tint}" stroke="${INK}" stroke-width="${w * 0.6}"/>`).join("")}`;
  } else if (id === "yoyo") {
    // 요요 달인: 주황·청록 조각 모자 꼭대기의 바람개비, 들어 올린 손에서 줄로 늘어진 큰 요요
    const teal = "#2fd3c6";
    hat = `<path d="M0 -112V-146" stroke="${INK}" stroke-width="${9 + w * 2}" stroke-linecap="round"/><path d="M0 -112V-146" stroke="#fff3d6" stroke-width="9" stroke-linecap="round"/>
      <g transform="translate(0 -146) rotate(-9)"><path d="M0 0C-14 -30 -66 -32 -88 -12C-92 6 -52 18 0 0Z" fill="${teal}" ${ink}/><path d="M0 0C14 30 66 32 88 12C92 -6 52 -18 0 0Z" fill="url(#${u}h)" ${ink}/>${shine("M-70 -11Q-48 -21 -28 -15", 7, 0.8)}</g><circle cx="0" cy="-146" r="12" fill="url(#${u}g)" ${ink}/>
      <path d="M-101 -20C-108 -84 -62 -118 0 -118C62 -118 108 -84 101 -20Q52 -48 0 -48Q-52 -48 -101 -20Z" fill="url(#${u}h)" ${ink}/>
      <path d="M0 -118C-34 -108 -52 -78 -50 -40Q-24 -48 0 -48T50 -40C52 -78 34 -108 0 -118Z" fill="${teal}" stroke="${INK}" stroke-width="${w * 0.7}" stroke-linejoin="round"/>
      <path d="M0 -116C-13 -100 -17 -76 -16 -46H16C17 -76 13 -100 0 -116Z" fill="#fff3d6" stroke="${INK}" stroke-width="${w * 0.6}" stroke-linejoin="round"/>
      <path d="M-107 -8C-109 -26 -98 -38 -84 -42Q0 -78 84 -42C98 -38 109 -26 107 -8Q54 -44 0 -44Q-54 -44 -107 -8Z" fill="#1fa8a4" ${ink}/>${shine("M-86 -27Q-64 -40 -38 -47", 7, 0.75)}${shine("M-82 -62Q-72 -86 -52 -97", 10)}`;
    const yx = 104;
    const yy = 76;
    front = `${hand(-88, 54)}<path d="M122 -14C96 -2 136 14 ${yx + 2} ${yy - 36}" fill="none" stroke="${INK}" stroke-width="${6 + w * 1.7}" stroke-linecap="round"/><path d="M122 -14C96 -2 136 14 ${yx + 2} ${yy - 36}" fill="none" stroke="#fff3d6" stroke-width="6" stroke-linecap="round"/>${hand(121, -16)}
      <circle cx="${yx}" cy="${yy}" r="43" fill="${teal}" ${ink}/><circle cx="${yx}" cy="${yy}" r="32" fill="#fff3d6"/>${swirl(yx, yy, 32, 4, 75, `fill="url(#${u}h)"`)}<circle cx="${yx}" cy="${yy}" r="32" fill="none" stroke="${INK}" stroke-width="${w * 0.55}"/><circle cx="${yx}" cy="${yy}" r="9.500" fill="url(#${u}g)" stroke="${INK}" stroke-width="${w * 0.6}"/>${shine(arc(yx, yy, 37, 195, 250), 6)}`;
    mark = `<path d="M-110 58Q0 98 110 58V82Q0 120 -110 82Z" fill="${tint}" stroke="${INK}" stroke-width="${w * 0.8}"/>`;
  } else if (id === "twinkle") {
    // 별지기: 옆으로 축 늘어진 남색 잠모자와 끝의 금별, 별무늬 담요, 별이 든 유리 등불
    const st = (x, y, q, fill = "#ffe27a", sw = 0) => `<path d="${roundPoly(starPts(x, y, q, 0.52), q * 0.12)}" fill="${fill}" ${sw ? ink : ""}/>`;
    hat = `<path d="M-98 -20C-104 -78 -64 -122 -6 -140C-44 -160 -96 -148 -118 -112C-130 -90 -132 -70 -130 -50L-112 -52C-112 -70 -104 -88 -90 -94Z" fill="url(#${u}d)" ${ink}/>
      <path d="M-98 -20C-106 -72 -84 -112 -40 -134C-14 -148 36 -140 66 -112C90 -90 104 -56 98 -20Q52 -48 0 -48Q-52 -48 -98 -20Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-44 -132Q-70 -112 -78 -84M-8 -138Q-26 -120 -30 -100" fill="none" stroke="${deep}" stroke-opacity="0.55" stroke-width="7" stroke-linecap="round"/>
      ${st(38, -96, 17)}${st(-24, -78, 12)}${st(68, -62, 10)}${o.fine ? `<circle cx="6" cy="-112" r="4.500" fill="#ffe27a"/><circle cx="24" cy="-66" r="4" fill="#ffe27a"/><circle cx="-56" cy="-60" r="4" fill="#ffe27a"/>` : ""}
      <path d="M-107 -10C-110 -28 -98 -42 -82 -47Q0 -80 82 -47C98 -42 110 -28 107 -10Q54 -44 0 -44Q-54 -44 -107 -10Z" fill="url(#${u}p)" ${ink}/>${shine("M-84 -29Q-60 -42 -34 -49", 7, 0.9)}${st(-121, -34, 29, `url(#${u}g)`, 1)}${shine("M-132 -40L-123 -43L-120 -50", 5)}`;
    front = `${hand(-86, 56)}<path d="M80 6Q100 -26 120 6" fill="none" stroke="${INK}" stroke-width="${7 + w * 1.7}" stroke-linecap="round"/><path d="M80 6Q100 -26 120 6" fill="none" stroke="#ffd43b" stroke-width="7" stroke-linecap="round"/>
      <path d="M72 18H128Q142 50 128 86H72Q58 50 72 18Z" fill="#fff6c8" fill-opacity="0.92" ${ink}/>${st(100, 52, 23, `url(#${u}g)`)}<path d="M66 6H134V21H66ZM66 82H134V98H66Z" fill="url(#${u}g)" ${ink}/>${shine("M76 32Q71 52 76 70", 6, 0.95)}${hand(100, -14)}`;
    mark = `<path d="M-112 48Q0 92 112 48V104H-112Z" fill="url(#${u}d)" stroke="${INK}" stroke-width="${w * 0.8}"/>${st(-46, 86, 11)}${st(4, 90, 9)}${st(48, 82, 10)}`;
  } else if (id === "prank") {
    // 장난꾸러기: 보라·크림 광대 모자의 두 뿔과 방울, 톱니 깃, 손에 낀 커다란 마술 장갑
    const bell = (x, y) => `<circle cx="${x}" cy="${y}" r="17" fill="url(#${u}g)" ${ink}/><path d="M${x - 8} ${y + 3}H${x + 8}M${x} ${y + 3}V${y + 11}" stroke="${INK}" stroke-width="${w * 0.55}" stroke-linecap="round"/><circle cx="${x - 6}" cy="${y - 7}" r="4" fill="#fff"/>`;
    hat = `<path d="M8 -58C-6 -108 -34 -160 -86 -150C-126 -142 -140 -104 -134 -74C-118 -104 -100 -98 -98 -20Q-46 -54 8 -58Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-8 -58C6 -108 34 -160 86 -150C126 -142 140 -104 134 -74C118 -104 100 -98 98 -20Q46 -54 -8 -58Z" fill="url(#${u}y)" ${ink}/>
      <path d="M52 -112L68 -90L56 -66L40 -88ZM92 -112L104 -96L96 -78L82 -94Z" fill="${tint}" stroke="${deep}" stroke-width="3" stroke-linejoin="round"/><path d="M-52 -112L-40 -88L-56 -66L-68 -90ZM-92 -112L-82 -94L-96 -78L-104 -96Z" fill="#ffe9f6" fill-opacity="0.85"/>
      ${shine("M-110 -124Q-98 -140 -78 -139", 9)}${shine("M60 -138Q76 -143 92 -137", 8)}${bell(-134, -66)}${bell(134, -66)}
      <path d="M-104 -12C-106 -30 -96 -40 -82 -45Q0 -76 82 -45C96 -40 106 -30 104 -12Q54 -44 0 -44Q-54 -44 -104 -12Z" fill="url(#${u}g)" ${ink}/>${shine("M-82 -28Q-60 -40 -36 -47", 7, 0.85)}`;
    front = `${hand(-88, 54)}<g transform="translate(103 44) rotate(12)"><path d="M-26 30H26L30 58H-30Z" fill="#ff6fb5" ${ink}/><path d="M-27 34C-40 12 -52 6 -50 -6C-46 -16 -34 -10 -26 0L-28 -34C-28 -48 -12 -48 -10 -34L-8 -44C-6 -56 10 -56 10 -42L12 -36C16 -48 30 -44 28 -32L26 8Q28 24 26 34Z" fill="url(#${u}p)" ${ink}/><path d="M-9 -30V-12M10 -34V-12" stroke="${INK}" stroke-width="${w * 0.6}" stroke-linecap="round"/><path d="M-32 44H32" stroke="#ffd0e8" stroke-width="6" stroke-linecap="round"/></g>`;
    const collar = "M-100 40L-84 74L-58 60L-40 92L-14 72L6 98L28 72L52 90L68 60L92 72L104 40Q0 88 -100 40Z";
    mark = `<path d="${collar}" fill="url(#${u}y)" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linejoin="round"/><path d="M-58 60L-40 92L-14 72L-18 66ZM28 72L52 90L68 60L36 68Z" fill="${tint}"/>`;
  } else if (id === "gulp") {
    // 먹보: 캐러멜이 흘러내리는 푸딩 모자와 꼭대기 체리, 양옆으로 빵빵하게 부푼 볼, 체리 무늬 턱받이, 큰 숟가락
    hat = `<path d="M3 -146Q8 -164 26 -166" fill="none" stroke="${INK}" stroke-width="${7 + w * 1.7}" stroke-linecap="round"/><path d="M3 -146Q8 -164 26 -166" fill="none" stroke="#5fbf4a" stroke-width="7" stroke-linecap="round"/><path d="M24 -165C34 -178 56 -174 64 -162C54 -150 36 -152 24 -165Z" fill="#8be05a" ${ink}/>
      <circle cx="-4" cy="-139" r="24" fill="#ff4a5c" ${ink}/>${shine("M-15 -143Q-13 -153 -3 -155", 7)}
      <path d="M-100 -22L-76 -112Q-72 -128 -54 -128H54Q72 -128 76 -112L100 -22Q50 -48 0 -48Q-50 -48 -100 -22Z" fill="#ffe08a" ${ink}/>
      <path d="M62 -124Q74 -122 77 -110L98 -28Q84 -36 70 -40Q76 -84 62 -124Z" fill="#e8a83c" fill-opacity="0.6"/>
      <path d="M-81 -92L-75 -114Q-71 -128 -54 -128H54Q71 -128 75 -114L81 -92C82 -76 66 -74 62 -88C58 -98 48 -96 46 -86V-72C44 -56 24 -56 22 -72C21 -86 8 -88 4 -78C-2 -64 -20 -68 -20 -82C-22 -94 -36 -94 -38 -84C-40 -64 -60 -62 -62 -80C-64 -92 -80 -78 -81 -92Z" fill="url(#${u}d)" ${ink}/>${shine("M-62 -112Q-58 -118 -48 -118H-14", 9, 0.8)}
      <path d="M-112 -10C-114 -26 -102 -38 -88 -43Q0 -78 88 -43C102 -38 114 -26 112 -10Q56 -46 0 -46Q-56 -46 -112 -10Z" fill="#fff8ee" ${ink}/>${o.fine ? `<path d="M-84 -30L-78 -40M-52 -43L-48 -53M-18 -50L-16 -60M18 -50L16 -60M52 -43L48 -53M84 -30L78 -40" stroke="#ff8fa8" stroke-width="7" stroke-linecap="round"/>` : ""}`;
    const cheek = (s) => `<circle cx="${s * 86}" cy="36" r="37" fill="#ffeccb"/><circle cx="${s * 86}" cy="36" r="37" fill="url(#${u}b)" fill-opacity="0.75"/><path d="${s < 0 ? arc(-86, 36, 37, 92, 292) : arc(86, 36, 37, 248, 448)}" fill="none" ${ink}/><ellipse cx="${s * 88}" cy="42" rx="19" ry="13" fill="#ff7a9e" fill-opacity="0.65"/><ellipse cx="${s * 88 - 9}" cy="22" rx="8" ry="5" fill="#fff" fill-opacity="0.9" transform="rotate(-24 ${s * 88 - 9} 22)"/>`;
    // 숟가락은 볼에 가리지 않게 앞에서 치켜든다
    front = `${cheek(-1)}${cheek(1)}<g transform="translate(113 40) rotate(15) scale(0.86)"><path d="M0 62V-20" stroke="${INK}" stroke-width="${13 + w * 1.9}" stroke-linecap="round"/><path d="M0 62V-20" stroke="#dfe4f6" stroke-width="13" stroke-linecap="round"/><ellipse cx="0" cy="-50" rx="25" ry="33" fill="url(#${u}p)" ${ink}/><ellipse cx="1" cy="-49" rx="14" ry="21" fill="#b9c0e4"/>${shine("M-12 -60Q-10 -70 -2 -74", 6)}</g>${hand(107, 74)}${hand(-98, 82)}`;
    mark = `<path d="M-64 60Q0 96 64 60Q72 112 0 112Q-72 112 -64 60Z" fill="#fff" stroke="${INK}" stroke-width="${w * 0.75}" stroke-linejoin="round"/><circle cx="-9" cy="92" r="8" fill="#ff4a5c"/><circle cx="11" cy="94" r="8" fill="#ff4a5c"/><path d="M-9 85Q-2 78 4 78Q10 82 11 87" fill="none" stroke="#3f9a3a" stroke-width="3.5" stroke-linecap="round"/>`;
  } else if (id === "echo") {
    // 메아리: 눈 덮인 봉우리 모자, 산호색 목도리, 소리 물결이 퍼지는 큰 금빛 나팔
    hat = `<g transform="translate(0 -2) scale(1 0.94)"><path d="M-104 -20C-98 -58 -86 -92 -68 -114Q-58 -126 -46 -114L-36 -102C-28 -128 -18 -152 -4 -172Q6 -184 16 -172C44 -132 84 -76 104 -20Q52 -48 0 -48Q-52 -48 -104 -20Z" fill="url(#${u}h)" ${ink}/>
      <path d="M22 -166C46 -130 84 -76 102 -24Q80 -36 56 -42C62 -84 44 -130 22 -166Z" fill="${deep}" fill-opacity="0.5"/>
      <path d="M-4 -172Q6 -184 16 -172C28 -155 40 -138 52 -118L36 -104L24 -118L8 -98L-8 -116L-28 -104L-34 -106C-26 -130 -18 -152 -4 -172Z" fill="#fff" stroke="${INK}" stroke-width="${w * 0.6}" stroke-linejoin="round"/>
      <path d="M-68 -114Q-58 -126 -46 -114L-34 -100L-48 -90L-58 -100L-72 -86L-83 -88C-79 -98 -74 -107 -68 -114Z" fill="#fff" stroke="${INK}" stroke-width="${w * 0.6}" stroke-linejoin="round"/>${o.fine ? `<path d="M-62 -62L-50 -76L-38 -62M14 -70L28 -86L42 -70" fill="none" stroke="${deep}" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>` : ""}
      ${shine("M0 -160Q-8 -148 -13 -136", 7, 0.6)}</g>
      <path d="M-107 -8C-110 -26 -98 -40 -82 -45Q0 -78 82 -45C98 -40 110 -26 107 -8Q54 -42 0 -42Q-54 -42 -107 -8Z" fill="#ff8a70" ${ink}/>${shine("M-84 -27Q-60 -40 -34 -47", 7, 0.75)}`;
    front = `${hand(-88, 56)}<g transform="translate(83 50) rotate(-28) scale(0.8)">
      <path d="M-46 -8H6C24 -10 40 -22 54 -42Q62 -50 67 -40V40Q62 50 54 42C40 22 24 10 6 8H-46Z" fill="url(#${u}g)" ${ink}/><ellipse cx="64" cy="0" rx="13" ry="45" fill="#b8650c" ${ink}/><ellipse cx="66" cy="0" rx="6" ry="31" fill="#6a2c10"/>
      <path d="M-62 -13H-44V13H-62Z" fill="#fff6e0" ${ink}/><path d="M-8 -12V12M14 -13V13" stroke="#ff8a70" stroke-width="8"/>${shine("M-34 -3H0Q22 -5 42 -26", 5, 0.9)}</g>${hand(78, 60)}`;
    mark = `<path d="M-112 50Q0 96 112 50V80Q0 124 -112 80Z" fill="#ff8a70" stroke="${INK}" stroke-width="${w * 0.8}"/><path d="M-60 72L-68 90M-24 84L-28 102M16 86L18 104M54 76L62 92" stroke="#ffd9c8" stroke-width="7" stroke-linecap="round"/>`;
  } else if (id === "stack") {
    // 저축가: 돼지 저금통 모자(접힌 귀, 콧등, 동전 구멍에 꽂힌 금화), 가계부, 손바닥에 쌓은 동전
    const coin = (x, y) => `<path d="M${x - 31} ${y}V${y + 21}A31 13 0 0 0 ${x + 31} ${y + 21}V${y}Z" fill="#f0a01c" stroke="${INK}" stroke-width="${w * 0.75}" stroke-linejoin="round"/><ellipse cx="${x}" cy="${y}" rx="31" ry="13" fill="#ffe27a" stroke="${INK}" stroke-width="${w * 0.6}"/>`;
    const ear = (s) => `<g transform="scale(${s} 1)"><path d="M36 -116C50 -150 88 -160 116 -148C122 -118 110 -84 84 -70Q58 -84 36 -116Z" fill="url(#${u}h)" ${ink}/><path d="M60 -118C70 -134 88 -140 102 -135C104 -116 96 -98 84 -90Q70 -98 60 -118Z" fill="${deep}" fill-opacity="0.75"/></g>`;
    hat = `<circle cx="0" cy="-139" r="35" fill="url(#${u}g)" ${ink}/><circle cx="0" cy="-139" r="22" fill="none" stroke="#c8780c" stroke-width="5"/>${shine(arc(0, -139, 27, 200, 252), 6)}
      ${ear(-1)}${ear(1)}
      <path d="M-103 -14C-108 -82 -64 -122 0 -122C64 -122 108 -82 103 -14Q54 -40 0 -40Q-54 -40 -103 -14Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-31 -117H31" stroke="${INK}" stroke-width="${8 + w * 0.7}" stroke-linecap="round"/>
      <ellipse cx="0" cy="-68" rx="35" ry="24" fill="#ffd9d2" ${ink}/><ellipse cx="-12" cy="-68" rx="5.5" ry="9" fill="${INK}"/><ellipse cx="12" cy="-68" rx="5.5" ry="9" fill="${INK}"/>${shine("M-21 -78Q-14 -84 -4 -85", 5)}
      <path d="M-66 -70Q-57 -81 -48 -70M48 -70Q57 -81 66 -70" fill="none" stroke="${INK}" stroke-width="${w * 0.8}" stroke-linecap="round"/>
      ${shine("M-84 -56Q-76 -88 -48 -102", 10)}
      <path d="M-107 -8C-110 -26 -98 -38 -82 -43Q0 -74 82 -43C98 -38 110 -26 107 -8Q54 -42 0 -42Q-54 -42 -107 -8Z" fill="#fff0dc" ${ink}/>${o.fine ? `<path d="M-84 -27Q0 -62 84 -27" fill="none" stroke="${deep}" stroke-opacity="0.5" stroke-width="5" stroke-dasharray="9 10" stroke-linecap="round"/>` : ""}`;
    front = `<g transform="translate(-94 48) rotate(-13)"><path d="M-32 -38H24Q32 -38 32 -30V32Q32 40 24 40H-32Z" fill="#fff8e8" ${ink}/><path d="M-38 -42H20Q28 -42 28 -34V28Q28 36 20 36H-38Z" fill="#2fb8a2" ${ink}/><path d="M-38 -42H-24V36H-38Z" fill="#17786e"/><circle cx="3" cy="-4" r="16" fill="url(#${u}g)" stroke="${INK}" stroke-width="${w * 0.6}"/><path d="M3 -12V4" stroke="#c8780c" stroke-width="6" stroke-linecap="round"/>${shine("M-15 -33H12", 5, 0.75)}</g>${hand(-74, 74)}
      ${coin(102, 28)}${coin(98, 3)}${coin(104, -22)}<ellipse cx="96" cy="-26" rx="10" ry="4" fill="#fff" fill-opacity="0.9"/>${hand(100, 66)}`;
    mark = `<path d="M-110 60Q0 92 110 60V120H-110Z" fill="url(#${u}h)" stroke="${INK}" stroke-width="${w * 0.8}"/><circle cx="0" cy="88" r="15" fill="url(#${u}g)" stroke="${INK}" stroke-width="${w * 0.6}"/>`;
  } else if (id === "thump") {
    // 용기: 하트 모양 누빔 솜 모자(두 봉우리), 복슬복슬한 솜 테, 하얀 솜 조끼, 불끈 쥔 벙어리장갑
    const heart = (x, y, k) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 12C-22 -4 -18 -20 -8 -20C-3 -20 0 -16 0 -12C0 -16 3 -20 8 -20C18 -20 22 -4 0 12Z" fill="#ff4a80" stroke="${INK}" stroke-width="${n1((w * 0.6) / k)}" stroke-linejoin="round"/>`;
    const fluff = Array.from({ length: 9 }, (_, i) => { const x = -100 + i * 25; return [x, -29 - 27 * (1 - (x / 100) ** 2), i % 2 ? 18 : 21]; });
    hat = `<path d="M-100 -16C-140 -66 -128 -146 -72 -152C-34 -156 -10 -134 0 -108C10 -134 34 -156 72 -152C128 -146 140 -66 100 -16Q54 -44 0 -44Q-54 -44 -100 -16Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-116 -86L-52 -34M-88 -138L10 -42M-24 -132L66 -36M116 -86L52 -34M88 -138L-10 -42M24 -132L-66 -36" fill="none" stroke="${deep}" stroke-opacity="${o.fine ? 0.5 : 0.35}" stroke-width="${o.fine ? 5 : 6}" stroke-linecap="round"/>
      ${shine("M-106 -98Q-102 -128 -78 -134", 12)}${shine("M44 -132Q56 -138 68 -136", 9, 0.8)}
      <g fill="${INK}" stroke="${INK}" stroke-width="${w * 2}">${fluff.map(([x, y, q]) => `<circle cx="${x}" cy="${n1(y)}" r="${q}"/>`).join("")}</g><g fill="#d8cdf0">${fluff.map(([x, y, q]) => `<circle cx="${x}" cy="${n1(y)}" r="${q}"/>`).join("")}</g><g fill="#fffaf4">${fluff.map(([x, y, q]) => `<circle cx="${x - 1}" cy="${n1(y - 3)}" r="${n1(q * 0.86)}"/>`).join("")}</g>`;
    const mitt = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s} 1) rotate(-14)"><path d="M-17 14H17V30H-17Z" fill="#fffaf4" ${ink}/><path d="M-22 16C-30 0 -28 -26 -6 -30C16 -34 30 -20 26 0Q24 12 18 18H-18Z" fill="url(#${u}h)" ${ink}/><path d="M-22 -2C-34 -6 -36 -20 -26 -22C-18 -22 -14 -12 -14 -4Z" fill="url(#${u}h)" ${ink}/>${shine("M-4 -20Q4 -24 12 -20", 5, 0.85)}</g>`;
    front = `${mitt(-104, 38, -1)}${mitt(104, 38, 1)}${o.fine ? `<g transform="translate(-63 26) rotate(-24)"><rect x="-17" y="-7" width="34" height="14" rx="7" fill="#ffe0b0" stroke="${INK}" stroke-width="${w * 0.55}"/><path d="M-5 -6V6M5 -6V6" stroke="#d99a5c" stroke-width="2.500"/></g>` : ""}`;
    mark = `<path d="M-110 50Q0 88 110 50V120H-110Z" fill="url(#${u}p)" stroke="${INK}" stroke-width="${w * 0.8}"/><path d="M-62 66V104M-30 74V108M30 74V108M62 66V104" stroke="#b8a8e0" stroke-width="6" stroke-linecap="round"/>${heart(0, 90, 1)}`;
  } else {
    // 물감 장인: 비스듬한 베레모, 물감 듬뿍 묻은 큰 붓, 몸에 튄 물감
    back = `<path d="M84 104L112 -40" stroke="${INK}" stroke-width="${17 + w * 2}" stroke-linecap="round"/><path d="M84 104L112 -40" stroke="#c98a52" stroke-width="18" stroke-linecap="round"/><path d="M80 98L106 -36" stroke="#ffe0ae" stroke-width="5" stroke-linecap="round"/>
      <path d="M94 -62L132 -54L126 -20L90 -28Z" fill="url(#${u}g)" ${ink}/>
      <path d="M92 -60C72 -96 104 -122 134 -164C150 -122 160 -86 134 -52Z" fill="#fff3d6" ${ink}/><path d="M85 -82C82 -108 110 -128 134 -164C147 -128 157 -98 146 -72Q134 -88 122 -74Q106 -62 100 -80Q92 -70 85 -82Z" fill="#42a5ff"/><path d="M92 -106Q112 -130 134 -164Q142 -140 148 -118Q136 -128 126 -114Q110 -100 92 -106Z" fill="#ffd43b"/>${shine("M107 -108Q118 -124 128 -138", 6, 0.8)}`;
    hat = `<path d="M-6 -118Q-10 -138 4 -146" fill="none" stroke="${INK}" stroke-width="${10 + w * 1.7}" stroke-linecap="round"/><path d="M-6 -118Q-10 -138 4 -146" fill="none" stroke="${deep}" stroke-width="11" stroke-linecap="round"/>
      <path d="M-124 -40C-138 -92 -66 -130 6 -126C70 -122 108 -84 100 -34C96 -14 50 -52 -8 -46C-56 -42 -112 -10 -124 -40Z" fill="url(#${u}h)" ${ink}/>
      <path d="M-98 -24Q-54 -44 -8 -48Q50 -52 98 -26" fill="none" stroke="${mix(deep, INK, 0.2)}" stroke-width="11" stroke-linecap="round"/>${shine("M-98 -72Q-76 -98 -42 -107", 12)}`;
    front = `${hand(92, 52)}`;
    mark = `<g><path d="M-72 40C-60 30 -46 42 -50 54C-34 58 -42 78 -56 72C-62 86 -82 76 -76 64C-90 58 -84 42 -72 40Z" fill="#42a5ff"/><path d="M12 72C24 66 34 76 28 84C22 94 2 90 4 80Q6 74 12 72Z" fill="#ffd43b"/><circle cx="-22" cy="84" r="8" fill="#3ddc84"/></g>`;
    if (o.fine)
      front += `<g transform="rotate(-12 -92 52)"><path d="M-138 52C-138 24 -112 12 -88 14C-60 16 -46 34 -52 50C-56 60 -72 54 -74 66C-76 82 -90 90 -106 86C-126 82 -138 70 -138 52Z" fill="#f0b878" ${ink}/><circle cx="-116" cy="42" r="9.500" fill="#ff5470"/><circle cx="-92" cy="32" r="9.500" fill="#ffd43b"/><circle cx="-68" cy="38" r="8.500" fill="#3ddc84"/><circle cx="-116" cy="66" r="9" fill="#42a5ff"/><ellipse cx="-92" cy="64" rx="8" ry="6" fill="${INK}"/></g>`;
    else front += hand(-88, 54);
  }
  const face = o.face ? heroFace(o.face, w * 0.85) : "";
  return `${defs}${back}
    <ellipse cx="-40" cy="96" rx="30" ry="17" fill="url(#${u}d)" ${ink}/><ellipse cx="40" cy="96" rx="30" ry="17" fill="url(#${u}d)" ${ink}/>
    <path d="M0 -99C58 -99 100 -56 100 2C100 60 62 99 0 99C-62 99 -100 60 -100 2C-100 -56 -58 -99 0 -99Z" fill="url(#${u}b)" ${ink}/>
    <g clip-path="url(#${u}c)"><path d="${arc(0, 0, 91, 15, 110)}" fill="none" stroke="#ff9a7a" stroke-opacity="0.45" stroke-width="16" filter="url(#${u}s)"/><path d="${shade}" fill="#a8604a" fill-opacity="0.26"/>${mark}</g>
    ${face}${hat}${front}`;
}
/** 초상과 상점 그림에서 짓는 표정 */
const HERO_MOOD = { shepherd: "brave", cue: "wink", olly: "calm", pale: "joy", frost: "blow", boomer: "grin", breeze: "serene", spark: "zap", sprout: "bloom", yoyo: "tongue", twinkle: "sleepy", prank: "smirk", gulp: "munch", echo: "shout", stack: "gleam", thump: "guts" };
/** 판 안 그림: 176×176, 몸 가운데 (88, 103), 몸 반지름 56 (render.ts의 HERO_ART와 맞물린다) */
const heroSvg = (id) => svg(176, 176, `<g transform="translate(88 103) scale(0.56)">${hero(id, { w: 13 })}</g>`);
/** 선택 화면 초상: 360×270, 배경까지 꽉 찬 그림 */
function portraitSvg(id) {
  const { tint, bg } = HEROES[id];
  const r = rng(id.length * 97 + 5);
  const mood = HERO_MOOD[id];
  let deco = "";
  for (let i = 0; i < 30; i++) deco += `<circle cx="${n1(r() * 360)}" cy="${n1(r() * 190)}" r="${n1(0.7 + r() * 1.3)}" fill="#fff" fill-opacity="${(0.3 + r() * 0.5).toFixed(2)}"/>`;
  for (const [x, y, q] of [[42, 58, 11], [322, 46, 9], [300, 150, 7], [66, 150, 6]]) deco += `<path d="${spark(x, y, q)}" fill="#fff" fill-opacity="0.85"/>`;
  for (const [x, y, q] of [[28, 112, 17], [334, 98, 21], [308, 206, 12], [88, 30, 10]]) deco += `<circle cx="${x}" cy="${y}" r="${q}" fill="${tint}" fill-opacity="0.13" stroke="${tint}" stroke-opacity="0.45" stroke-width="2"/><path d="${arc(x, y, q * 0.68, 200, 250)}" fill="none" stroke="#fff" stroke-opacity="0.7" stroke-width="2.5" stroke-linecap="round"/>`;
  return svg(
    360,
    270,
    `<defs>${lin("bg", [[0, bg[1]], [1, bg[0]]])}${rad("halo", [[0, tint, 0.6], [0.6, tint, 0.18], [1, tint, 0]])}${lin("hill", [[0, mix(bg[0], tint, 0.35)], [1, bg[1]]])}${blur("sh", 6)}</defs>
    <rect width="360" height="270" fill="url(#bg)"/><circle cx="180" cy="130" r="165" fill="url(#halo)"/>${deco}
    <path d="M-20 270V236Q60 196 180 212T380 230V270Z" fill="url(#hill)"/><path d="M-20 236Q60 196 180 212T380 230" fill="none" stroke="#fff" stroke-opacity="0.35" stroke-width="3"/>
    <ellipse cx="180" cy="241" rx="92" ry="13" fill="#0b0830" fill-opacity="0.55" filter="url(#sh)"/>
    <g transform="translate(${{ olly: 180, pale: 176, cue: 176, shepherd: 172, frost: 176, boomer: 184, breeze: 182, spark: 176, sprout: 176, yoyo: 172, twinkle: 184, prank: 178, gulp: 172, echo: 172, stack: 180, thump: 180 }[id]} ${{ olly: 160, frost: 162, boomer: 164, spark: 164, sprout: 166, yoyo: 164, twinkle: 163, prank: 165, gulp: 166, echo: 167, stack: 168, thump: 168 }[id] ?? 154}) scale(${{ olly: 0.79, frost: 0.76, boomer: 0.75, breeze: 0.8, spark: 0.78, sprout: 0.77, yoyo: 0.77, twinkle: 0.77, prank: 0.76, gulp: 0.74, echo: 0.75, stack: 0.76, thump: 0.75 }[id] ?? 0.84})">${hero(id, { w: 8.5, face: mood, fine: true })}</g>`,
  );
}

/* ───────────── 보스와 엘리트의 장식 ─────────────
 * 몸 색은 게임 규칙이라 그림에 넣지 않는다: 색 몸통과 색 표식은 render.ts가 PALETTE로 칠하고, 여기서는 그 위에 얹는
 * 색 중립(흰색·금색·강철색·보라 천) 장식과 얼굴만 그린다. 몸 반지름을 100으로 놓고 (0, 0) 둘레에 그린다.
 * 표식 자리(가운데 아래, y 20~70)와 몸통 아래쪽은 비워 둔다. */
function foe(id, w) {
  const ink = `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const line = (d, sw = w, c = INK, op = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const defs = `<defs>
    ${lin("gd", [[0, "#fff6b0"], [0.45, "#ffd43b"], [1, "#d9820f"]], 0.2, 0, 0.8, 1)}
    ${lin("st", [[0, "#f6f8ff"], [0.4, "#b9c0dc"], [0.75, "#7f86ac"], [1, "#565c86"]], 0.2, 0, 0.75, 1)}
    ${rad("wh", [[0, "#ffffff"], [0.6, "#fbf3ff"], [1, "#cdbce8"]], 0.38, 0.32, 0.78)}
    ${lin("nv", [[0, "#6a5fd0"], [0.5, "#3f3698"], [1, "#251c68"]], 0.25, 0, 0.7, 1)}
  </defs>`;
  // 흰자 있는 눈 (적 방울 무리와 같은 눈)
  const eye = (x, y, rx, ry, px, py, q) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#fff" ${ink}/><circle cx="${x + px}" cy="${y + py}" r="${q}" fill="${INK}"/><circle cx="${n1(x + px - q * 0.32)}" cy="${n1(y + py - q * 0.35)}" r="${n1(q * 0.32)}" fill="#fff"/>`;
  // 겹친 동그라미 덩어리: 외곽선 한 겹 + 그늘 + 밝은 알
  const fluff = (list) => `<g fill="${INK}" stroke="${INK}" stroke-width="${w * 2}">${list.map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join("")}</g><g fill="#c3aee0">${list.map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join("")}</g><g fill="#fff4fb">${list.map(([x, y, q]) => `<circle cx="${n1(x - q * 0.08)}" cy="${n1(y - q * 0.12)}" r="${n1(q * 0.86)}"/>`).join("")}</g>`;
  if (id === "wool_giant") {
    // 솜사탕 거인: 온몸을 둘러싼 뭉게뭉게 솜사탕 갈기(연분홍·연하늘), 비스듬히 꽂힌 막대, 심통 난 눈. 앞은 터서 몸 색이 보인다
    const ring = [];
    for (let k = 0; k < 15; k++) {
      const a = 124 + k * 20.86;
      const [x, y] = polar(0, 0, 109 + (k % 2) * 3, a);
      ring.push([n1(x), n1(y), k % 2 ? 22 : 26]);
    }
    const top = [[-50, -76, 30], [48, -78, 31], [-2, -88, 36], [-30, -118, 27], [32, -118, 25]];
    const pink = (l, f) => l.filter((_, k) => k % 2 === f);
    const all = [...ring, ...top];
    return `${defs}<path d="M34 -112L74 -166" stroke="${INK}" stroke-width="${14 + w * 2}" stroke-linecap="round"/><path d="M34 -112L74 -166" stroke="#fff6e0" stroke-width="14" stroke-linecap="round"/><path d="M34 -112L74 -166" stroke="#c9a7e6" stroke-width="14" stroke-dasharray="7 13"/>
      ${fluff(all)}
      <g fill="#ffd0e8" fill-opacity="0.75">${pink(all, 0).map(([x, y, q]) => `<circle cx="${n1(x + q * 0.1)}" cy="${n1(y + q * 0.14)}" r="${n1(q * 0.6)}"/>`).join("")}</g><g fill="#cfe4ff" fill-opacity="0.8">${pink(all, 1).map(([x, y, q]) => `<circle cx="${n1(x + q * 0.1)}" cy="${n1(y + q * 0.14)}" r="${n1(q * 0.6)}"/>`).join("")}</g>
      <g>${all.filter(([, y]) => y < 40).map(([x, y, q]) => line(arc(x, y, n1(q * 0.6), 190, 265), 6, "#ffffff", 0.95)).join("")}</g>
      ${line("M-14 -86C-14 -104 14 -104 14 -86C14 -72 -4 -72 -4 -84M-62 -70C-62 -84 -40 -84 -40 -70M42 -76C42 -90 64 -90 64 -76", 5, "#b48ad0", 0.7)}
      ${eye(-34, -10, 23, 24, 6, 5, 11)}${eye(34, -10, 23, 24, -6, 5, 11)}
      <path d="M-66 -36Q-40 -42 -10 -18L-14 -8Q-38 -28 -62 -22Z" fill="#fff4fb" ${ink}/><path d="M66 -36Q40 -42 10 -18L14 -8Q38 -28 62 -22Z" fill="#fff4fb" ${ink}/>`;
  }
  if (id === "rainbow_shepherd") {
    // 무지개 대왕: 네 색 보석 왕관, 흰 털깃, 말려 올라간 콧수염
    const gem = (x, y, c, q = 9) => `<circle cx="${x}" cy="${y}" r="${q}" fill="${c}" stroke="${INK}" stroke-width="${w * 0.6}"/><circle cx="${n1(x - q * 0.3)}" cy="${n1(y - q * 0.35)}" r="${n1(q * 0.3)}" fill="#fff"/>`;
    const fur = "M-103 22C-116 44 -108 74 -88 84C-78 104 -50 112 -36 104C-18 116 18 116 36 104C50 112 78 104 88 84C108 74 116 44 103 22C96 60 60 82 0 82C-60 82 -96 60 -103 22Z";
    return `${defs}<path d="${fur}" fill="url(#wh)" ${ink}/>
      <g fill="${INK}">${[[-92, 58], [-66, 88], [-28, 97], [12, 97], [50, 93], [84, 70]].map(([x, y]) => `<path d="M${x} ${y - 7}q5 6 0 13q-5 -7 0 -13Z"/>`).join("")}</g>
      <path d="M-24 82L0 90L24 82L18 110L0 100L-18 110Z" fill="url(#gd)" ${ink}/>
      <path d="M-74 -56L-94 -114L-50 -91L-34 -131L0 -97L34 -131L50 -91L94 -114L74 -56Q0 -34 -74 -56Z" fill="url(#gd)" ${ink}/>
      <path d="M-74 -56Q0 -34 74 -56L79 -76Q0 -54 -79 -76Z" fill="#fff0a0" stroke="${INK}" stroke-width="${w * 0.7}" stroke-linejoin="round"/>
      ${gem(-94, -114, "#ff5470", 11)}${gem(-34, -131, "#ffffff", 12)}${gem(34, -131, "#ffffff", 12)}${gem(94, -114, "#3ddc84", 11)}
      ${gem(-48, -61, "#42a5ff", 8)}${gem(0, -55, "#ff6fb5", 10)}${gem(48, -61, "#3ddc84", 8)}
      ${line("M-78 -96L-71 -76M-30 -112L-22 -92", 6, "#ffffff", 0.8)}
      ${eye(-34, -10, 21, 25, 5, 4, 11)}${eye(34, -10, 21, 25, -5, 4, 11)}${line("M-60 -40Q-38 -46 -14 -28M60 -40Q38 -46 14 -28", w * 1.2)}
      <path d="M0 22C-10 10 -32 14 -42 24C-52 34 -66 30 -68 16C-80 34 -62 50 -42 44C-24 42 -8 36 0 28C8 36 24 42 42 44C62 50 80 34 68 16C66 30 52 34 42 24C32 14 10 10 0 22Z" fill="url(#wh)" ${ink}/>`;
  }
  if (id === "moon_bubble") {
    // 보름달 방울: 몸을 감싼 큰 금빛 초승달(끝에 별이 매달린다), 은빛 관, 나른한 눈과 긴 속눈썹, 나비넥타이, 둘레 별
    const star = (x, y, q, c = "url(#gd)") => `<path d="${roundPoly(starPts(x, y, q, 0.5), q * 0.12)}" fill="${c}" ${ink}/>`;
    const lid = (s) => `<g transform="scale(${s} 1)">${eye(35, -8, 22, 25, -4, 6, 11.5)}<path d="M11 -10A24 27 0 0 1 59 -10Q35 -17 11 -10Z" fill="#cfc4f4" ${ink}/>${line("M58 -12L72 -21M59 -4L74 -7", w * 0.8)}</g>`;
    return `${defs}<path d="M74 -136A152 152 0 1 0 112 104A116 116 0 0 1 -78 62A112 112 0 0 1 74 -136Z" fill="url(#gd)" ${ink}/>${line("M-84 -108A134 134 0 0 0 -138 0", 10, "#fffbe0", 0.9)}
      <circle cx="-126" cy="38" r="11" fill="#e09a20" fill-opacity="0.6"/><circle cx="-104" cy="80" r="7" fill="#e09a20" fill-opacity="0.6"/><circle cx="-60" cy="110" r="8" fill="#e09a20" fill-opacity="0.6"/>
      ${star(80, -146, 30)}
      <g fill="#ffffff" fill-opacity="0.2"><circle cx="66" cy="34" r="13"/><circle cx="-66" cy="40" r="10"/><circle cx="50" cy="66" r="7"/></g>
      <path d="M-62 -72L-70 -106L-38 -92L-26 -122L-4 -98L18 -122L30 -92L62 -106L54 -72Q-4 -92 -62 -72Z" fill="url(#wh)" ${ink}/><circle cx="-4" cy="-88" r="9" fill="#7ee8ff" stroke="${INK}" stroke-width="${w * 0.6}"/><circle cx="-7" cy="-91" r="3" fill="#fff"/>
      ${lid(-1)}${lid(1)}<ellipse cx="-66" cy="18" rx="13" ry="8" fill="#ff9ac8" fill-opacity="0.7"/><ellipse cx="66" cy="18" rx="13" ry="8" fill="#ff9ac8" fill-opacity="0.7"/>
      <path d="M0 98L-46 78Q-54 98 -46 120ZM0 98L46 78Q54 98 46 120Z" fill="#ff6fb5" ${ink}/><circle cx="0" cy="99" r="14" fill="#ffb0d8" ${ink}/>
      ${star(142, -58, 25, "#fff3b0")}${star(148, 34, 19, "#fff3b0")}`;
  }
  if (id === "chief_jelly") {
    // 대장 방울: 정모와 금 휘장, 엄한 눈썹
    return `${defs}
      <path d="M-86 -62C-122 -92 -96 -130 -52 -132Q0 -150 52 -132C96 -130 122 -92 86 -62Z" fill="url(#nv)" ${ink}/>${line("M-92 -92Q-84 -114 -56 -119", 9, "#ffffff", 0.75)}
      <path d="M-86 -66Q0 -92 86 -66L88 -42Q0 -68 -88 -42Z" fill="url(#gd)" ${ink}/>
      <path d="M-84 -44Q0 -70 84 -44Q74 -18 50 -30Q0 -46 -50 -30Q-74 -18 -84 -44Z" fill="#251c68" ${ink}/>${line("M-52 -44Q0 -58 40 -47", 6, "#ffffff", 0.55)}
      <path d="${roundPoly(starPts(0, -96, 27, 0.52), 4)}" fill="url(#gd)" ${ink}/>
      ${eye(-34, -2, 20, 22, 5, 4, 11)}${eye(34, -2, 20, 22, -5, 4, 11)}${line("M-58 -26L-16 -16M58 -26L16 -16", w * 1.35)}`;
  }
  if (id === "chameleon") {
    // 변덕 방울: 툭 튀어나온 짝짝이 눈(서로 딴 데를 본다), 돌돌 말린 볏, 뺨의 소용돌이
    const ball = (x, y, q, px, py) => `<circle cx="${x}" cy="${y}" r="${q}" fill="url(#wh)" ${ink}/><circle cx="${x + px}" cy="${y + py}" r="${n1(q * 0.42)}" fill="${INK}"/><circle cx="${n1(x + px - q * 0.14)}" cy="${n1(y + py - q * 0.15)}" r="${n1(q * 0.14)}" fill="#fff"/><path d="M${x - q} ${y - 3}A${q} ${q} 0 0 1 ${x + q} ${y - 3}Q${x} ${y - q * 0.62} ${x - q} ${y - 3}Z" fill="#8f80e0" ${ink}/>`;
    const curl = "M0 -78C-6 -112 14 -142 42 -134C64 -126 60 -98 40 -98C26 -98 24 -114 36 -116";
    return `${defs}${line(curl, 22 + w * 2)}${line(curl, 22, "#e8dcff")}${line(curl, 22, "#8f80e0").replace("/>", ` stroke-dasharray="11 20"/>`).replaceAll('stroke-linecap="round"', 'stroke-linecap="butt"')}
      ${ball(-54, -40, 41, -10, 8)}${ball(56, -36, 35, 9, -2)}
      ${line("M-78 38C-88 30 -76 18 -66 26C-58 36 -72 50 -84 44M78 38C88 30 76 18 66 26C58 36 72 50 84 44", 7, "#ffffff", 0.85)}${line("M-14 4Q-8 10 -2 4M6 4Q12 10 18 4", 6)}`;
  }
  // 갑옷 방울: 강철 투구. 앞이 트여 몸 색이 보이고, 가운데 볏과 양 볼 가리개
  return `${defs}<path d="M-10 -96C-30 -142 6 -166 46 -152C30 -146 28 -140 32 -132C52 -134 62 -124 64 -112C40 -118 22 -112 14 -92Z" fill="url(#wh)" ${ink}/>
    <path d="M-106 34C-116 -62 -66 -112 0 -112C66 -112 116 -62 106 34C104 62 90 78 74 84Q66 58 70 34L74 12Q40 24 14 14L0 30L-14 14Q-40 24 -74 12L-70 34Q-66 58 -74 84C-90 78 -104 62 -106 34Z" fill="url(#st)" ${ink}/>
    <path d="M-12 -110H12L10 12L0 26L-10 12Z" fill="url(#gd)" stroke="${INK}" stroke-width="${w * 0.75}" stroke-linejoin="round"/>
    <path d="M-80 -30Q-46 -44 -20 -22Q-18 4 -30 4Q-60 8 -78 -2Z" fill="${INK}"/><path d="M80 -30Q46 -44 20 -22Q18 4 30 4Q60 8 78 -2Z" fill="${INK}"/>
    <ellipse cx="-46" cy="-13" rx="13" ry="11" fill="#fff3a0"/><ellipse cx="46" cy="-13" rx="13" ry="11" fill="#fff3a0"/><circle cx="-42" cy="-12" r="6" fill="${INK}"/><circle cx="42" cy="-12" r="6" fill="${INK}"/>
    ${line("M-86 -48Q-70 -88 -36 -98", 9, "#ffffff", 0.9)}${line("M94 -20Q100 14 94 44", 6, "#e6e9ff", 0.55)}
    ${[[-90, 14], [-86, 52], [90, 14], [86, 52], [-60, -70], [60, -70]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="6.500" fill="#f4f6ff" stroke="${INK}" stroke-width="${w * 0.45}"/>`).join("")}`;
}
/** 보스 288×288·몸 반지름 80, 엘리트 180×180·몸 반지름 50. 몸 가운데는 (폭의 절반, 폭의 0.56) (render.ts의 FOE_ART와 맞물린다) */
const foeSvg = (id, size, r) => svg(size, size, `<g transform="translate(${size / 2} ${size * 0.56}) scale(${r / 100})">${foe(id, size > 200 ? 9 : 10)}</g>`);

/* ───────────── 색 방울의 장식과 판 안 물건 ─────────────
 * 엘리트처럼 색 몸통 위에 얹는 색 중립 그림. 몸 반지름을 100으로 놓고 그린다.
 * 눈(가로 ±52, 세로 -33~17)과 입 표식(가로 ±27, 세로 26~72)은 색 구별용이라 가리지 않는다.
 * 실제로는 반지름 12~24px로 보이므로 큰 덩어리와 굵은 외곽선만 쓴다. */
function charm(id) {
  const w = 13;
  const ink = `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const line = (d, sw = w, c = INK, op = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const defs = `<defs>${lin("rk", [[0, "#e4e2f4"], [0.45, "#a6a3c4"], [1, "#625d8a"]], 0.2, 0, 0.75, 1)}${rad("wh", [[0, "#ffffff"], [0.6, "#fbf6ff"], [1, "#cdc2ea"]], 0.38, 0.32, 0.78)}${lin("cr", [[0, "#fffdf2"], [1, "#f3dcb0"]])}${lin("pk", [[0, "#ffc0e0"], [1, "#e85aa6"]])}${lin("gn", [[0, "#ffd89a"], [0.5, "#ff9d3c"], [1, "#d85a1c"]])}${lin("tk", [[0, "#e0fbff"], [1, "#58b8f0"]])}</defs>`;
  if (id === "stone") {
    // 바위 투구: 모난 돌이 머리와 옆을 덮고, 턱 밑에도 돌 하나
    return `${defs}<path d="M-108 34L-119 -14L-96 -62L-58 -104L-8 -119L46 -108L92 -70L118 -18L107 36L78 50L70 6L58 -44L22 -58L-14 -50L-52 -56L-68 -8L-76 48Z" fill="url(#rk)" ${ink}/>
      <path d="M-58 -104L-34 -78L-52 -56M46 -108L30 -82L58 -44M-119 -14L-88 -20L-68 -8M118 -18L90 -14L70 6" fill="none" stroke="#4d4878" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"/>
      <path d="M-88 -52L-62 -80M-26 -100L6 -104" stroke="#fff" stroke-opacity="0.85" stroke-width="10" stroke-linecap="round"/><path d="M-42 86L-20 80L24 82L44 90L26 112L-24 112Z" fill="url(#rk)" ${ink}/>`;
  }
  if (id === "twin") {
    // 반으로 나뉠 자리를 꿰맨 실, 까딱이는 구슬 둘
    const seam = (d) => line(d, 24) + `<path d="${d}" stroke="#fff3d6" stroke-width="11" stroke-dasharray="13 9"/>`;
    return `${defs}${line("M-34 -92C-40 -120 -54 -128 -62 -140M34 -92C40 -120 54 -128 62 -140", 13)}<circle cx="-64" cy="-140" r="27" fill="url(#wh)" ${ink}/><circle cx="64" cy="-140" r="27" fill="url(#wh)" ${ink}/>${seam("M0 -96V-44")}${seam("M0 84V97")}`;
  }
  if (id === "baby") {
    // 주름 모자와 리본, 곱슬머리 한 올
    const fr = [[-93, -24, 25], [-78, -66, 28], [-38, -94, 31], [10, -101, 32], [56, -84, 30], [88, -46, 27]];
    return `${defs}<g fill="${INK}" stroke="${INK}" stroke-width="${w * 2}">${fr.map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join("")}</g><g fill="url(#wh)">${fr.map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}"/>`).join("")}</g><path d="M-84 -34Q-50 -70 6 -70T84 -34" fill="none" stroke="#ffffff" stroke-width="22" stroke-linecap="round"/>
      ${line("M-4 -52C-22 -50 -20 -30 -6 -34", 11)}<path d="M54 -100L14 -134Q8 -104 20 -84ZM54 -100L92 -136Q104 -108 90 -84Z" fill="url(#pk)" ${ink}/><circle cx="54" cy="-102" r="17" fill="#ffd0e8" ${ink}/>`;
  }
  if (id === "umbrella") {
    // 사탕 우산: 크림·분홍 줄무늬 지붕, 꼭지 구슬
    const rim = "Q88 -112 62 -84Q31 -110 0 -84Q-31 -110 -62 -84Q-88 -112 -128 -84";
    return `${defs}${line("M0 -84V-62", 14)}<path d="M-128 -84C-122 -146 -66 -178 0 -178S122 -146 128 -84${rim}Z" fill="url(#cr)" ${ink}/>
      <path d="M0 -172C-38 -158 -58 -120 -62 -92Q-90 -112 -121 -92C-112 -142 -62 -170 0 -172ZM0 -172C38 -158 58 -120 62 -92Q31 -112 0 -92Z" fill="url(#pk)"/><path d="M-128 -84C-122 -146 -66 -178 0 -178S122 -146 128 -84${rim}Z" fill="none" ${ink}/>
      <path d="M-92 -126Q-74 -146 -48 -156" stroke="#fff" stroke-width="11" stroke-linecap="round"/><circle cx="0" cy="-184" r="13" fill="#ffd43b" ${ink}/>`;
  }
  if (id === "umbrella-broken") {
    // 접힌 우산: 묶인 채 머리 위에 비스듬히 얹혀 있다
    return `${defs}<g transform="translate(4 -112) rotate(-14)">${line("M70 0H112Q126 0 124 -16", 13)}<path d="M-118 0L74 -34Q88 0 74 34Z" fill="url(#cr)" ${ink}/><path d="M-118 0L74 -34Q78 -24 79 -12ZM-118 0L79 12Q78 24 74 34Z" fill="url(#pk)"/><path d="M-118 0L74 -34Q88 0 74 34Z" fill="none" ${ink}/><path d="M18 -26Q26 0 18 26" fill="none" stroke="#ffd43b" stroke-width="13"/><circle cx="-122" cy="1" r="12" fill="#ffd43b" ${ink}/></g>`;
  }
  // 물총 (오른쪽을 겨눈다. 몸 가장자리에 걸쳐 든다)
  return `${defs}<path d="M66 6H104L98 58Q96 66 86 66H74Q64 66 65 56Z" fill="url(#gn)" ${ink}/><path d="M58 -26H150Q158 -26 158 -18V6Q158 14 150 14H58Q50 14 50 6V-18Q50 -26 58 -26Z" fill="url(#gn)" ${ink}/>
    <path d="M154 -18H184V6H154Z" fill="#fff3d6" ${ink}/><path d="M74 -64H128Q138 -64 138 -54V-26H64V-54Q64 -64 74 -64Z" fill="url(#tk)" ${ink}/><path d="M66 -42Q82 -50 100 -42T136 -42V-28H66Z" fill="#42a5ff"/><path d="M74 -64H128Q138 -64 138 -54V-26H64V-54Q64 -64 74 -64Z" fill="none" ${ink}/><path d="M76 -10H120" stroke="#fff" stroke-opacity="0.85" stroke-width="9" stroke-linecap="round"/>`;
}
/** 160×160, 몸 가운데 (80, 102), 몸 반지름 48 (render.ts의 CHARM_ART와 맞물린다). 물총은 몸 가운데가 (-34, 60)이고 반지름 98 */
const charmSvg = (id) => (id === "squirt" ? svg(160, 132, `<g transform="translate(-34 60) scale(0.98)">${charm(id)}</g>`) : svg(160, 160, `<g transform="translate(80 102) scale(0.48)">${charm(id)}</g>`));

/** 위험 제단: 바닥에 놓인 둥근 돌판. 별 문양과 룬, 둘레의 초 다섯 (불꽃은 render.ts가 그린다: 반지름 0.8 자리) */
function altarSvg() {
  const line = (d, sw, c, op = 1) => `<path d="${d}" fill="none" stroke="${c}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  let s = `<circle cx="120" cy="124" r="112" fill="#0b0826" fill-opacity="0.5"/><circle cx="120" cy="120" r="111" fill="url(#a1)" stroke="${INK}" stroke-width="7"/><circle cx="120" cy="120" r="102" fill="none" stroke="#c79aff" stroke-opacity="0.55" stroke-width="3.5"/><circle cx="120" cy="120" r="76" fill="url(#a2)" stroke="${INK}" stroke-width="5"/>`;
  for (let k = 0; k < 15; k++) if (k % 3) s += `<g transform="rotate(${k * 24} 120 120) translate(120 31)">${line(["M-6 -7L6 7M6 -7L-6 7", "M0 -8V8M-6 -2L0 -8L6 -2", "M-6 6L0 -7L6 6Z"][(k * 7) % 3], 4, "#ff9fd8", 0.9)}</g>`;
  s += `<path d="${roundPoly(starPts(120, 123, 62, 0.45), 5)}" fill="#ff5a9c" fill-opacity="0.22" stroke="#ff9fd8" stroke-width="5" stroke-linejoin="round"/>`;
  for (let k = 0; k < 5; k++) {
    const [x, y] = polar(120, 120, 89, k * 72 - 90);
    s += `<circle cx="${n1(x)}" cy="${n1(y)}" r="13" fill="#fff3d6" stroke="${INK}" stroke-width="5"/><circle cx="${n1(x)}" cy="${n1(y)}" r="6" fill="#ffb347"/>`;
  }
  return svg(240, 240, `<defs>${rad("a1", [[0, "#6a3f9c"], [0.75, "#4e2c80"], [1, "#371c62"]], 0.42, 0.36, 0.7)}${rad("a2", [[0, "#7a3a8c"], [1, "#32195c"]])}</defs>${s}`);
}
/** 회오리 칼날: 위에서 본 바람 소용돌이 (render.ts가 돌린다) */
const bladeSvg = () =>
  svg(128, 128, `<defs>${rad("b", [[0, "#ffffff"], [0.55, "#c8f2ff"], [1, "#6cc4f0"]])}</defs>${swirl(64, 64, 57, 3, 150, `fill="url(#b)" stroke="${INK}" stroke-width="10" stroke-linejoin="round" paint-order="stroke"`)}<circle cx="64" cy="64" r="15" fill="#fff" stroke="${INK}" stroke-width="5"/>`);
/** 보스가 던지는 솜사탕 뭉치 (바탕은 흰 분홍. 색 테는 render.ts가 두른다) */
const cottonSvg = () => {
  const p = [[0, -26, 26], [25, -8, 25], [16, 22, 25], [-16, 22, 25], [-25, -8, 25]];
  const c = (l, f) => l.map(([x, y, q]) => `<circle cx="${64 + x}" cy="${64 + y}" r="${q}" ${f}/>`).join("");
  return svg(128, 128, `${c(p, `fill="${INK}" stroke="${INK}" stroke-width="11"`)}${c(p, `fill="#e9a8d4"`)}${c(p.map(([x, y, q]) => [x - 2, y - 4, q * 0.86]), `fill="#ffe3f1"`)}<circle cx="64" cy="64" r="22" fill="#ffe3f1"/><path d="M52 66C52 52 76 52 76 66C76 78 60 78 60 68" fill="none" stroke="#e08cc4" stroke-width="6" stroke-linecap="round"/><path d="M44 40Q50 30 60 28" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>`);
};
/** 바꿔치기의 마술 장갑 (손끝이 위) */
const gloveSvg = () =>
  svg(96, 96, `<defs>${rad("g", [[0, "#ffffff"], [0.6, "#f6f2ff"], [1, "#b8aee8"]], 0.38, 0.32, 0.8)}</defs><g transform="translate(50 50) scale(0.8)" stroke="${INK}" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"><path d="M-24 28H26L30 50H-28Z" fill="#b87aff"/><path d="M-26 32C-40 12 -50 6 -48 -5C-44 -15 -33 -10 -25 0L-27 -34C-27 -48 -11 -48 -9 -34L-7 -44C-5 -56 11 -56 11 -42L13 -36C17 -48 31 -44 29 -32L27 8Q29 24 27 32Z" fill="url(#g)"/><path d="M-8 -30V-12M11 -34V-12" fill="none" stroke-width="5"/></g>`);
/** 물총알: 오른쪽으로 날아가는 물방울 */
const dropSvg = () =>
  svg(144, 96, `<defs>${lin("d", [[0, "#d8f6ff"], [0.5, "#6cc8ff"], [1, "#2a7fe0"]])}</defs><path d="M8 48C40 40 58 10 96 10A38 38 0 0 1 96 86C58 86 40 56 8 48Z" fill="url(#d)" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/><path d="M78 28Q90 20 104 23" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>`);

/* ───────────── 대표 그림 (1920×1080, 스팀 캡슐 바탕) ─────────────
 * 게임 빌드에는 넣지 않는다 (assets/store/keyart.webp). 로고를 얹을 수 있게 위쪽 가운데는 달과 하늘로 비워 둔다. */

/** 색 방울 한 마리 (반지름 100 기준). render.ts의 bubbleSprite를 큰 그림용으로 옮긴 것: 색마다 입 모양이 다르다. look = 눈이 쏠리는 쪽 */
function bubbleFig(color, key, look = [0, 0], w = 9) {
  const c = { red: "#ff5470", blue: "#42a5ff", yellow: "#ffd43b", green: "#3ddc84" }[color];
  const u = `bf${key}`;
  const mouth = {
    red: `<ellipse cx="0" cy="48" rx="17" ry="20"/>`,
    blue: `<path d="M-19 32H19V62Q19 66 15 66H-15Q-19 66 -19 62Z"/>`,
    yellow: `<path d="M0 28L25 62H-25Z"/>`,
    green: `<path d="M0 26L21 48L0 70L-21 48Z"/>`,
  }[color];
  const eye = (x) => `<ellipse cx="${x}" cy="-8" rx="21" ry="27" fill="#fff" stroke="${INK}" stroke-width="${w * 0.7}"/><circle cx="${x + look[0] * 8}" cy="${-4 + look[1] * 10}" r="12.500" fill="${INK}"/><circle cx="${x + look[0] * 8 - 4}" cy="${-9 + look[1] * 10}" r="4.500" fill="#fff"/>`;
  return `<defs>${rad(u, [[0, mix(c, "#ffffff", 0.68)], [0.42, c], [0.8, mix(c, INK, 0.12)], [1, mix(c, INK, 0.42)]], 0.36, 0.31, 0.76)}</defs>
    <circle r="100" fill="url(#${u})" stroke="${INK}" stroke-width="${w}"/>
    <path d="${arc(0, 0, 84, 15, 78)}" fill="none" stroke="${mix(c, "#ffffff", 0.65)}" stroke-opacity="0.6" stroke-width="11" stroke-linecap="round"/>
    <path d="${arc(0, 0, 76, 198, 246)}" fill="none" stroke="#fff" stroke-opacity="0.95" stroke-width="14" stroke-linecap="round"/><path d="${arc(0, 0, 76, 259, 264)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="13" stroke-linecap="round"/>
    <ellipse cx="-58" cy="26" rx="13" ry="8" fill="#fff" fill-opacity="0.28"/><ellipse cx="58" cy="26" rx="13" ry="8" fill="#fff" fill-opacity="0.28"/>
    ${eye(-34)}${eye(34)}<g fill="#fff" stroke="${INK}" stroke-width="${w * 0.75}" stroke-linejoin="round">${mouth}</g>`;
}

/** 등장인물 부품: 색 방울·날아가는 꼬리·팡 폭발·주인공 (대표 그림과 상점 이미지가 같이 쓴다). look = 방울들이 바라보는 곳 */
function castKit(look) {
  const COLORS = { r: "red", b: "blue", y: "yellow", g: "green" };
  const HEX = { r: "#ff5470", b: "#42a5ff", y: "#ffd43b", g: "#3ddc84" };
  let n = 0;
  // 방울: [x, y, 반지름, 색, 기울기, 흐림]. 눈은 가운데 주인공 쪽을 본다
  const ball = ([x, y, q, c, rot = 0, f = ""]) => {
    const l = Math.hypot(look[0] - x, look[1] - y);
    return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${q / 100})"${f ? ` filter="url(#${f})"` : ""}>${bubbleFig(COLORS[c], n++, [(look[0] - x) / l, (look[1] - y) / l], q > 60 ? 8 : 10)}</g>`;
  };
  // 날아가는 꼬리: 방울 뒤로 갈수록 옅어진다
  const tail = (x0, y0, x1, y1, q, c) => {
    const id = `tl${n++}`;
    const a = Math.atan2(y1 - y0, x1 - x0);
    const px = -Math.sin(a) * q;
    const py = Math.cos(a) * q;
    return `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x0}" y1="${y0}" x2="${x1}" y2="${y1}">${stops([[0, HEX[c], 0], [1, HEX[c], 0.7]])}</linearGradient></defs><path d="M${x0} ${y0}L${n1(x1 + px)} ${n1(y1 + py)}L${n1(x1 - px)} ${n1(y1 - py)}Z" fill="url(#${id})"/>`;
  };
  // 팡! 터지는 순간: 빛 번짐, 별 모양 폭발, 튀는 물방울
  const pop = (x, y, q, c) => {
    const burst = (k, m) => roundPoly(Array.from({ length: 22 }, (_, i) => polar(x, y, q * k * (i % 2 ? m : [1, 0.82, 0.94][(i / 2) % 3]), i * (360 / 22) - 80)), q * 0.06);
    let s = `<circle cx="${x}" cy="${y}" r="${q * 1.35}" fill="${HEX[c]}" fill-opacity="0.55" filter="url(#b20)"/><path d="${burst(1, 0.56)}" fill="${HEX[c]}" stroke="${INK}" stroke-width="${n1(q * 0.07)}" stroke-linejoin="round"/><path d="${burst(0.74, 0.58)}" fill="${mix(HEX[c], "#ffffff", 0.55)}"/><path d="${burst(0.5, 0.6)}" fill="#fffbe6"/>`;
    for (let k = 0; k < 12; k++) {
      const a = k * 30 + 12;
      const d = q * (1.22 + [0, 0.22, 0.1, 0.34][k % 4]);
      const [dx, dy] = polar(x, y, d, a);
      if (k % 3 === 0) s += `<path d="${spark(dx, dy, q * 0.2)}" fill="#fff"/>`;
      else s += `<ellipse rx="${n1(q * [0, 0.15, 0.1][k % 3])}" ry="${n1(q * [0, 0.1, 0.07][k % 3])}" transform="translate(${n1(dx)} ${n1(dy)}) rotate(${a})" fill="${mix(HEX[c], "#ffffff", 0.2)}" stroke="${INK}" stroke-width="${n1(q * 0.04)}"/>`;
    }
    return s;
  };
  const fig = (id, x, y, s, mood, rot, flip = 1) => `<ellipse cx="${x}" cy="${y + s * 108}" rx="${s * 118}" ry="${s * 20}" fill="#1a0c48" fill-opacity="0.55" filter="url(#b8)"/><g transform="translate(${x} ${y}) rotate(${rot}) scale(${s * flip} ${s})">${hero(id, { w: 6.5, face: mood, fine: true, key: "k" })}</g>`;
  return { ball, tail, pop, fig };
}
/** 일곱이 서는 차례: 좁은 그림(작은 캡슐들)용 (왼쪽부터). 홀짝으로 뒷줄·앞줄에 엇갈려 세운다. 로켓·큐대·붓처럼 위로 솟은 소품은 뒷줄에 두어 남의 얼굴을 가리지 않게 한다 */
const LINEUP = [["boomer", -5, 1], ["frost", -3, 1], ["cue", -3, -1], ["olly", 0, 1], ["breeze", 2, 1], ["shepherd", 3, 1], ["pale", 5, 1]];
/** 16명이 모두 서는 차례: 넓은 그림용. 번개 더듬이·바람개비도 위로 솟으므로 뒷줄이다 */
const LINEUP_ALL = [["boomer", -5, 1], ["frost", -4, 1], ["cue", -3, -1], ["olly", -3, 1], ["thump", -2, 1], ["stack", -1, 1], ["echo", -2, 1], ["spark", -1, 1], ["prank", 0, 1], ["gulp", 0, 1], ["yoyo", 1, 1], ["sprout", 1, 1], ["twinkle", 2, 1], ["shepherd", 2, 1], ["pale", 4, 1], ["breeze", 4, 1]];
/** 두 줄로 세운 자리 [id, x, y, 배율, 기울기, 뒤집기] 목록 (뒷줄 먼저, 앞줄 나중) */
function lineup(cx, step, back, front, list = LINEUP_ALL) {
  const at = list.map(([id, rot, flip], i) => [id, cx + (i - (list.length - 1) / 2) * step, ...(i % 2 ? front : back), rot, flip]);
  return [...at.filter((_, i) => i % 2 === 0), ...at.filter((_, i) => i % 2 === 1)];
}
/** 밤 풍경에 쓰는 정의 모음 (그림을 다 그린 뒤에 부른다) */
const sceneDefs = () => `${lin("sky", [[0, "#0d1048"], [0.35, "#23247c"], [0.62, "#5a2f9c"], [0.82, "#a84aa8"], [1, "#d868a8"]])}
      ${lin("wall", [[0, "#5a48b4"], [0.55, "#7c68d4"], [1, "#a894f2"]], 0, 0, 1, 0)}
      ${lin("cl1", [[0, "#ffc4ec"], [1, "#a86ad8", 0.25]])}${lin("cl2", [[0, "#b8c0ff"], [1, "#6a5fd0", 0.2]])}
      ${blur("b3", 1.6)}${blur("b8", 7)}${blur("b14", 13)}${blur("b20", 20)}${blur("b46", 46)}${blur("neb", 90)}
      ${moonDefs(0, 0, 156)}
      ${rad("vig", [[0, "#0b0634", 0], [0.72, "#0b0634", 0], [1, "#0b0634", 0.5]], 0.5, 0.5, 0.72)}`;

function keyartSvg() {
  const W = 1920;
  const H = 1080;
  const r = rng(77);
  const kit = sceneKit(r, W, H);
  const { bub, dome, lolly, tower, cloud } = kit;
  const { ball, tail, pop, fig } = castKit([960, 700]);
  let stars = "";
  for (let i = 0; i < 420; i++) stars += `<circle cx="${n1(r() * W)}" cy="${n1(r() * 720)}" r="${n1(0.7 + r() * r() * 2.2)}" fill="${["#ffffff", "#ffffff", "#ffd9ef", "#bdefff", "#fff0b8"][Math.floor(r() * 5)]}" fill-opacity="${(0.3 + r() * 0.65).toFixed(2)}"/>`;
  for (const [x, y, s] of [[120, 90, 20], [330, 190, 13], [520, 70, 15], [1390, 76, 14], [1500, 170, 16], [1830, 80, 12], [1860, 380, 12], [60, 250, 12], [610, 300, 11], [1330, 330, 11]])
    stars += `<circle cx="${x}" cy="${y}" r="${s * 0.8}" fill="#cfe9ff" fill-opacity="0.45" filter="url(#b8)"/><path d="${spark(x, y, s)}" fill="#fff" fill-opacity="0.95"/>`;

  // 방울 성: 메뉴보다 크게, 왼쪽 뒤에. 오른쪽 뒤에는 작은 탑 둘
  const castle = `<g transform="translate(40 -330) scale(1.32)">${tower(178, 850, 20, 120, "#d25fa8")}${tower(404, 850, 20, 112, "#6f78e8")}${tower(232, 850, 26, 200, "#6f78e8")}${tower(356, 850, 25, 178, "#d25fa8")}${tower(294, 850, 36, 262, "#ec6fb4")}</g>
    <g transform="translate(1180 -120) scale(1.05)">${tower(420, 850, 22, 170, "#6f78e8")}${tower(486, 850, 27, 226, "#ec6fb4")}${tower(548, 850, 20, 140, "#6f78e8")}</g>`;
  const back = [[120, 860, 300, 150, "#7a4fc4", "dot"], [620, 850, 300, 110, "#6a48b8", ""], [1300, 850, 320, 116, "#6c4aba", ""], [1800, 860, 300, 170, "#8254c8", "stripe"]].map((a) => dome(...a)).join("");
  const far = `${lolly(556, 640, 42, "#ff6fb5", -6)}${lolly(78, 610, 50, "#ffd43b", -7)}${lolly(1846, 590, 56, "#ff6fb5", 7)}${lolly(1408, 650, 38, "#42a5ff", 6)}${lolly(1560, 632, 34, "#3ddc84", -4)}`;
  const mid = [[200, 1010, 330, 190, "#5a35a4", "cream"], [1740, 1010, 330, 200, "#5c35a6", "cream"]].map((a) => dome(...a)).join("");
  const stage = dome(960, 1080, 980, 360, "#6a3fb8", "sprinkle");
  const soap = [[700, 180, 34, "#7ee8ff", 0.75, "b3"], [1236, 210, 42, "#ff8fcf", 0.75, "b3"], [232, 330, 30, "#ff8fcf", 0.7, "b3"], [1500, 400, 26, "#7ee8ff", 0.7, "b3"], [1700, 470, 34, "#ffd43b", 0.6, "b3"]].map((a) => bub(...a)).join("");

  const heroes = lineup(950, 95.5, [608, 0.8], [830, 0.94]).map(([id, x, y, s, rot, flip]) => fig(id, x, y, s, HERO_MOOD[id], rot, flip)).join("");

  const swarmFar = [[232, 556, 32, "b", -10], [180, 610, 28, "b", 8], [520, 402, 30, "y", 10], [462, 360, 25, "y", -6], [1452, 420, 28, "g", 6], [1512, 372, 34, "g", -8], [1772, 556, 30, "y", 12], [80, 620, 32, "g", -8], [62, 690, 30, "g", 8], [1836, 610, 34, "r", 10], [1866, 690, 32, "r", -8]].map((a) => ball(a)).join("");
  const swarm = [[196, 752, 52, "r", -12], [110, 800, 66, "r", 10], [232, 868, 58, "y", 6], [1728, 752, 52, "b", 10], [1812, 814, 66, "b", -8], [1690, 872, 56, "g", -10]].map((a) => ball(a)).join("");
  const front = [[330, 968, 76, "g", 9], [742, 1030, 46, "b", -8], [1166, 1034, 48, "y", 8], [1560, 1048, 46, "r", -8]].map((a) => ball(a)).join("");
  const close = ball([92, 1022, 150, "b", 10, "b3"]) + ball([1884, 1040, 140, "y", -10, "b3"]);
  const flying = `${tail(1210, 640, 1392, 372, 30, "r")}${ball([1400, 360, 44, "r", 20])}${tail(560, 600, 330, 226, 30, "y")}${ball([322, 214, 44, "y", -18])}`;

  const body = `<rect width="${W}" height="${H}" fill="url(#sky)"/>
    <g filter="url(#neb)">
      <ellipse cx="300" cy="380" rx="460" ry="240" fill="#ff6fb5" fill-opacity="0.34"/><ellipse cx="1640" cy="420" rx="460" ry="240" fill="#ff6fb5" fill-opacity="0.32"/>
      <ellipse cx="960" cy="260" rx="560" ry="330" fill="#42a5ff" fill-opacity="0.4"/><ellipse cx="960" cy="800" rx="1000" ry="150" fill="#ff8fcf" fill-opacity="0.4"/>
    </g>
    ${stars}
    <g transform="translate(960 352) scale(2)">${moonArt(0, 0, 156)}</g>
    ${cloud(560, 470, 1.3, "cl1", 0.7)}${cloud(1392, 480, 1.3, "cl1", 0.7)}${cloud(1770, 560, 1.1, "cl2", 0.7)}${cloud(120, 560, 1, "cl2", 0.7)}${cloud(1080, 636, 1.1, "cl1", 0.6)}${cloud(800, 650, 1, "cl2", 0.55)}
    ${soap}${castle}${back}
    <ellipse cx="960" cy="800" rx="1100" ry="70" fill="#e07ad8" fill-opacity="0.35" filter="url(#b20)"/>
    ${far}${swarmFar}${mid}${flying}
    ${pop(1660, 270, 96, "b")}${pop(150, 420, 76, "r")}
    ${stage}
    <ellipse cx="960" cy="800" rx="620" ry="200" fill="#bfeaff" fill-opacity="0.28" filter="url(#b46)"/>
    <rect width="${W}" height="${H}" fill="url(#vig)"/>
    ${swarm}${heroes}${front}${close}`;
  return svg(
    W,
    H,
    `<defs>
      ${sceneDefs()}
      ${kit.defs()}
      ${GRAIN(0.03)}
    </defs>
    ${body}
    <rect width="${W}" height="${H}" filter="url(#grain)"/>`,
  );
}

/* ───────────── 아이콘 시트 (8×14칸, 원화 한 칸 96px, 구우면 80px) ─────────────
 * HUD에서는 20px로 보이므로 한 칸에 물체 하나, 굵은 외곽선. 바탕 모양과 색이 종류다:
 * 무기 = 파란 둥근 네모, 패시브 = 분홍 동그라미, 도전 카드 = 주황 팔각, 그 밖(회복·골드·강화 갈래) = 청록 동그라미.
 * 차례는 web/art.ts의 ICONS와 맞물린다. 물체는 가운데 (0, 0), ±46 안에 그린다. */
const ICON_ORDER = [
  "break_shot", "color_puddle", "herd_dog", "hurdle", "kick", "lasso", "magnet_totem", "paint_gun",
  "reflect_wall", "shockwave", "whirlwind", "chain_amp", "prism_lens", "shepherd_bell", "centrifuge", "mirror_shard",
  "thick_fleece", "elasticity", "rainbow_ink", "guiding_star", "swift_hooves", "mixing_palette", "tough", "spicy",
  "heal", "gold", "vigor", "surge", "boon", "own", "power", "aim",
  // 영구 강화 항목 (data/meta_tree.json의 id). 여기 없는 것은 위의 그림을 같이 쓴다 (web/main.ts의 NODE_ICON)
  "fleece", "lick", "second_chance", "strength", "focus", "shock", "reach", "first_move",
  "chalk", "boots", "quick_rack", "keen_eye", "thrift", "crook", "clover", "haggle",
  "regular", "sh_hoof", "sh_dog", "sh_pen", "cue_rail", "cue_english", "cue_break", "olly_rope",
  "olly_boots", "olly_saddle", "pale_splash", "pale_rainbow", "pale_brush",
  // 새 캐릭터 셋: 전용 무기 셋과 전용 강화 아홉
  "frost_breath", "firework_keg", "fan_wind",
  "frost_coat", "frost_air", "frost_core", "boom_powder", "boom_apron", "boom_finale", "breeze_fan", "breeze_step",
  "breeze_tail",
  // 캐릭터 2차 셋: 전용 무기 셋과 전용 강화 아홉
  "spark_wire", "seed_pot", "yoyo",
  "spark_boots", "spark_coil", "spark_core", "sprout_bark", "sprout_sun", "sprout_rain", "yoyo_glove", "yoyo_string",
  "yoyo_bead",
  // 오늘의 장난: 단추의 광대 모자, 따끔따끔, 우유 없는 밤 (나머지 넷은 뜻이 같은 위의 그림을 쓴다: web/art.ts의 PRANK_ICON)
  "prank", "prank_prickly", "prank_dry",
  // 열한째·열두째 캐릭터: 전용 무기 둘과 전용 강화 여섯
  "star_dust", "swap_hand", "twinkle_quilt", "twinkle_lamp", "twinkle_moon", "prank_shoes", "prank_bag", "prank_grin",
  // 바로 팡 카드 셋 (고르면 그 자리에서 터지는 것이라 폭발 모양 바탕)
  "burst_paint", "burst_bombs", "burst_push",
  "cheek_pouch", "echo_horn", "gulp_bib", "gulp_cheek", "gulp_belly", "echo_cape", "echo_voice", "echo_peak",
  // 차곡: 저금통과 전용 강화 셋
  "piggy_bank", "stack_book", "stack_pocket", "stack_interest",
  // 두근: 방울 갑옷과 전용 강화 셋, 갈림길 셋
  "bubble_armor", "thump_padding", "thump_heart", "thump_courage", "fork_crowd", "fork_pact", "fork_pass",
];
function iconsSvg() {
  const w = 6.5;
  const ink = `stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round"`;
  const p = (d, fill, extra = ink) => `<path d="${d}" fill="${fill}" ${extra}/>`;
  const c = (x, y, q, fill, extra = ink) => `<circle cx="${x}" cy="${y}" r="${q}" fill="${fill}" ${extra}/>`;
  const line = (d, sw, col, op = 1) => `<path d="${d}" fill="none" stroke="${col}" stroke-opacity="${op}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  /** 외곽선이 있는 굵은 선 */
  const tube = (d, sw, col) => line(d, sw + w * 1.9, INK) + line(d, sw, col);
  const hi = (d, sw = 5, op = 0.92) => line(d, sw, "#ffffff", op);
  const heart = (x, y, k, fill, sw = w) => `<path transform="translate(${x} ${y}) scale(${k})" d="M0 15C-26 -3 -21 -21 -9 -21C-4 -21 0 -17 0 -12C0 -17 4 -21 9 -21C21 -21 26 -3 0 15Z" fill="${fill}" stroke="${INK}" stroke-width="${n1(sw / k)}" stroke-linejoin="round"/>`;
  const ICON = {
    break_shot: tube("M40 -40L4 -4", 9, "#f0b060") + tube("M10 -10L4 -4", 9, "#4aa8ff") + c(-12, 13, 25, "url(#iwh)") + c(-6, 17, 7.5, "#ff5470", "") + hi(arc(-12, 13, 16, 195, 250)),
    color_puddle: p("M-42 20C-44 6 -26 4 -18 6C-10 -4 14 -4 20 5C34 2 46 10 42 22C38 36 14 32 6 37C-4 42 -14 34 -22 35C-34 36 -41 31 -42 20Z", "url(#ipk)") + p("M2 -42C10 -26 21 -20 21 -7A19 19 0 0 1 -17 -7C-17 -20 -6 -26 2 -42Z", "url(#ibl)") + hi("M-8 -8Q-8 -14 -4 -19") + hi("M-30 17Q-26 12 -18 13", 5, 0.8),
    herd_dog: c(0, 9, 32, "url(#iwh)") + `<ellipse cx="-12" cy="7" rx="5" ry="7" fill="${INK}"/><ellipse cx="12" cy="7" rx="5" ry="7" fill="${INK}"/>` + line("M-5 19Q0 24 5 19", 4, INK) + c(-20, 17, 4.5, "#ff9ab8", "") + c(20, 17, 4.5, "#ff9ab8", "") + p("M0 -24L-26 -41Q-33 -24 -24 -9ZM0 -24L26 -41Q33 -24 24 -9Z", "#ff5f94") + c(0, -24, 8, "#ffb0cc"),
    hurdle: p("M-35 -30Q-16 -30 0 -42Q16 -30 35 -30C38 4 26 28 0 43C-26 28 -38 4 -35 -30Z", "url(#ipk)") + p("M0 -27Q10 -20 22 -19C22 3 14 18 0 28C-14 18 -22 3 -22 -19Q-10 -20 0 -27Z", "url(#igd)", `stroke="${INK}" stroke-width="4"`) + `<path d="${roundPoly(starPts(0, -2, 14, 0.52), 2)}" fill="#fff"/>` + hi("M-28 -20Q-29 -4 -24 8"),
    kick: p(roundPoly(starPts(27, 14, 27, 0.55, 8), 1), "url(#igd)") + p("M-38 -40H-10Q-6 -40 -6 -34V-8C4 -4 14 2 16 16Q16 26 8 26H-36Q-43 26 -43 18L-42 -34Q-42 -40 -38 -40Z", "url(#ird)") + p("M-44 24H15Q19 24 18 30Q17 36 11 36H-38Q-45 36 -45 30Z", "#fff6e0") + p("M-42 -40H-6V-27H-42Z", "#fff6e0") + hi("M-32 -18V6"),
    lasso: tube("M-26 26C0 34 -34 -4 -8 -8C14 -12 2 22 22 14C34 9 26 -8 24 -14", 10, "#ff8fcf") + tube("M-40 40L-27 26", 12, "#8f6bff") + c(18, -23, 20, "url(#ipk)") + hi(arc(18, -23, 12, 190, 250)),
    magnet_totem: tube("M0 12V41", 8, "#fff6e0") + c(0, -10, 29, "#fff") + swirl(0, -10, 28, 5, 120, `fill="#ff5470"`) + c(0, -10, 29, "none") + hi(arc(0, -10, 21, 195, 245)) + tube("M-42 -28Q-49 -10 -42 8M42 -28Q49 -10 42 8", 4.5, "#ffe14d"),
    paint_gun: p("M-12 -38H12V-18H-12Z", "url(#ipk)") + p("M-40 -20H26V-14H38V2H26V6H4L-2 34Q-3 38 -8 38H-24Q-29 38 -28 33L-23 6H-40Q-44 6 -44 0V-14Q-44 -20 -40 -20Z", "url(#icy)") + p("M38 -22C46 -18 47 -2 40 6C34 2 34 -18 38 -22Z", "#ffd43b") + hi("M-34 -11H8") + hi("M-5 -31V-26", 4),
    reflect_wall: tube("M-32 31L32 31", 12, "#7ee8ff") + hi("M-27 28H16", 4) + line("M-32 -32L-6 12L20 -22", 9 + w * 1.7, INK) + p("M35 -42L33 -9L6 -29Z", "#ffd43b") + line("M-32 -32L-6 12L18 -19", 9, "#ffd43b"),
    shockwave: line([0, 90, 180, 270].map((a) => arc(0, 0, 36, a - 29, a + 29)).join(""), 10 + w * 1.8, INK) + line([0, 90, 180, 270].map((a) => arc(0, 0, 36, a - 29, a + 29)).join(""), 10, "#7ee8ff") + c(0, 0, 19, "url(#igd)") + hi("M-9 -4Q-7 -11 0 -11", 5),
    whirlwind: p("M-40 -32C-40 -44 40 -44 40 -32C40 -26 32 -22 26 -20C34 -16 30 -8 18 -4C26 2 20 10 10 13C16 20 8 28 4 42C-8 38 -14 28 -8 20C-20 18 -22 8 -14 3C-28 0 -32 -10 -22 -16C-34 -18 -40 -24 -40 -32Z", "url(#icy)") + line("M-28 -31Q0 -22 28 -31M-16 -12Q2 -5 18 -13M-8 8Q2 13 10 6", 5, "#2f7fc0", 0.85) + hi("M-28 -36Q-12 -40 4 -39", 4),
    chain_amp: tube("M-10 -8L-24 6A13 13 0 0 0 -6 24L4 14", 11, "#ffd43b") + tube("M10 8L24 -6A13 13 0 0 0 6 -24L-4 -14", 11, "#ffb02e") + tube("M-10 -8L-14 -4", 11, "#ffd43b") + hi("M-24 9Q-25 16 -20 20", 4) + line("M-30 -30L-22 -22M30 30L22 22", 6, "#fff3b0"),
    prism_lens: p("M-4 -34L30 26H-38Z", "url(#iwh)") + p("M-4 -34L6 26H-38Z", "#bfeaff", "") + line("M12 -4L42 -14", 6, "#ff5470") + line("M16 4L44 2", 6, "#ffd43b") + line("M20 12L43 18", 6, "#3ddc84") + p("M-4 -34L30 26H-38Z", "none") + hi("M-9 -16L-26 15"),
    shepherd_bell: c(0, 31, 9, "#e8940f") + p("M0 -38C20 -38 26 -20 27 0C28 12 32 16 36 24Q36 28 30 28H-30Q-36 28 -36 24C-32 16 -28 12 -27 0C-26 -20 -20 -38 0 -38Z", "url(#igd)") + line("M-27 14H27", 5, "#b8640a", 0.7) + c(0, -38, 6, "#ffe27a") + hi("M-16 -14Q-14 -26 -6 -29", 6),
    centrifuge: `<g ${ink} fill="url(#ist)">${Array.from({ length: 8 }, (_, k) => `<rect x="-7.500" y="-41" width="15" height="18" rx="3" transform="rotate(${k * 45})"/>`).join("")}</g>` + c(0, 0, 29, "url(#ist)") + c(0, 0, 14, "#7ee8ff") + swirl(0, 0, 12, 3, 100, `fill="#2f7fc0"`) + hi(arc(0, 0, 22, 195, 250)),
    mirror_shard: p("M-8 -42L26 -22L32 14L4 41L-14 14L-32 2L-24 -24Z", "url(#icy)") + p("M-8 -42L-4 -6L-32 2L-24 -24Z", "#ffffff", `fill-opacity="0.75"`) + p("M-4 -6L32 14L4 41L-14 14Z", "#5fb4ec", `fill-opacity="0.8"`) + line("M-8 -42L-4 -6L-32 2M-4 -6L32 14M-4 -6L-14 14", 3, "#ffffff", 0.9) + p("M-8 -42L26 -22L32 14L4 41L-14 14L-32 2L-24 -24Z", "none") + hi("M6 -26L18 -18"),
    thick_fleece: c(0, 0, 38, "#8fe6ff") + c(0, 0, 27, "#e6fbff", `stroke="#4aa8e0" stroke-width="4"`) + p("M0 17C-22 2 -16 -14 -7 -14Q-1 -14 0 -8Q1 -14 7 -14C16 -14 22 2 0 17Z", "#ff5470", `stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"`) + hi(arc(0, 0, 32.5, 195, 250), 6),
    elasticity: tube("M-20 -20L22 -11L-22 0L22 10L-20 20", 8.5, "#5ff0a0") + p("M-29 -37H29V-23H-29Z", "#ffd43b") + p("M-29 23H29V37H-29Z", "#ffd43b") + hi("M-21 -32H4", 4),
    rainbow_ink: p("M-12 -40H12V-24H-12Z", "#8f6bff") + p("M-16 -26H16V-16C28 -12 33 -2 33 10V28Q33 38 23 38H-23Q-33 38 -33 28V10C-33 -2 -28 -12 -16 -16Z", "#fff") + p("M-29.500 2H29.500V11H-29.500Z", "#ff5470", "") + p("M-29.500 11H29.500V20H-29.500Z", "#ffd43b", "") + p("M-29.500 20H29.500V28H-29.500Z", "#3ddc84", "") + p("M-29.500 28H29.500Q29 34.500 23 34.500H-23Q-29 34.500 -29.500 28Z", "#42a5ff", "") + hi("M-22 -2V22", 6, 0.8),
    guiding_star: p("M8 -4L-30 40Q-42 34 -40 24ZM8 -4L-12 42Q-22 44 -28 40Z", "#7ee8ff") + p(roundPoly(starPts(9, -9, 34, 0.52), 4), "url(#igd)") + hi("M-6 -16L4 -18L8 -28", 5),
    swift_hooves: p("M-14 -34H6L10 -16C22 -10 40 -6 41 12Q41 20 34 20H-26Q-32 20 -31 12Z", "url(#igr)") + p("M-32 18H40Q44 18 43 25Q42 33 34 33H-26Q-34 33 -34 24Z", "#fff6e0") + p("M-10 -6C-24 -4 -30 -12 -42 -10C-40 -20 -44 -24 -44 -32C-30 -30 -14 -30 -10 -6Z", "#fff") + line("M6 -14L14 -20M14 -8L22 -14", 5, "#fff"),
    mixing_palette: p("M-40 4C-40 -24 -14 -38 10 -34C34 -30 46 -10 38 8C32 20 16 12 14 24C12 38 -4 40 -18 36C-32 32 -40 20 -40 4Z", "#f0b878") + c(-21, -8, 8.5, "#ff5470", "") + c(0, -20, 8.5, "#ffd43b", "") + c(21, -10, 8.5, "#3ddc84", "") + c(-19, 14, 8.5, "#42a5ff", "") + c(2, 13, 5.5, INK, ""),
    tough: p("M-27 -18L-36 -42L-12 -30ZM27 -18L36 -42L12 -30Z", "#fff6e0") + c(0, 5, 34, "url(#ipu)") + `<ellipse cx="-12" cy="4" rx="8" ry="9" fill="#fff"/><ellipse cx="12" cy="4" rx="8" ry="9" fill="#fff"/>` + c(-10, 6, 4.5, INK, "") + c(10, 6, 4.5, INK, "") + line("M-23 -11L-5 -2M23 -11L5 -2", 6.5, INK) + p("M-13 20Q0 14 13 20L10 27H-10Z", "#fff", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`),
    spicy: tube("M20 -26Q22 -38 32 -40", 7, "#3ddc84") + p("M30 -20C38 14 10 42 -38 36C-14 28 -10 8 -4 -10C0 -24 24 -34 30 -20Z", "url(#ird)") + p("M-6 -14C-4 -30 34 -34 33 -14Q22 -20 14 -12Q4 -20 -6 -14Z", "#3ddc84") + hi("M14 -2Q12 12 2 20"),
    heal: tube("M8 -14L16 -42H28", 6, "#ff8fcf") + p("M-26 -18H26L20 36Q19 41 14 41H-14Q-19 41 -20 36Z", "#e6fbff") + p("M-20 0Q-8 -7 0 0T20 0L16.500 34Q16 37 13 37H-13Q-16 37 -16.500 34Z", "#ff6f8f", "") + p("M-30 -25H30V-15H-30Z", "#fff") + c(-6, 14, 3.5, "#ffd0da", "") + c(6, 23, 4, "#ffd0da", "") + hi("M-17 -6L-14 18", 4, 0.8),
    gold: p("M-15 -26C-24 -40 -10 -36 0 -42C10 -36 24 -40 15 -26C36 -10 42 14 34 28Q28 39 0 39T-34 28C-42 14 -36 -10 -15 -26Z", "url(#ior)") + line("M-15 -23H15", 8, "#fff0a0") + c(0, 10, 17, "url(#igd)", `stroke="${INK}" stroke-width="4.5"`) + `<path d="${roundPoly(starPts(0, 11, 11, 0.52), 1)}" fill="#fffbd0"/>` + hi("M-27 6Q-26 -6 -19 -13"),
    vigor: p("M0 38C-52 6 -42 -32 -18 -32Q-5 -32 0 -20Q5 -32 18 -32C42 -32 52 6 0 38Z", "url(#ird)") + line("M0 -10V16M-13 3H13", 9, "#fff") + hi("M-30 -10Q-29 -20 -20 -22", 6),
    surge: p("M0 -42L34 -8H16V8H-16V-8H-34Z", "url(#icy)") + p("M0 -2L34 30H16V40H-16V30H-34Z", "url(#igd)") + hi("M-16 -16L0 -32"),
    boon: p("M0 -44Q4 -8 38 0Q4 8 0 44Q-4 8 -38 0Q-4 -8 0 -44Z", "url(#igd)") + p("M28 -40Q29 -29 40 -27Q29 -25 28 -14Q27 -25 16 -27Q27 -29 28 -40Z", "#fff", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`) + hi("M-5 -14Q-8 -6 -14 -4"),
    own: p("M-36 28L-42 -22L-18 -4L0 -36L18 -4L42 -22L36 28Q0 38 -36 28Z", "url(#igd)") + c(-41, -23, 5.5, "#ff5470", `stroke="${INK}" stroke-width="4"`) + c(0, -36, 5.5, "#7ee8ff", `stroke="${INK}" stroke-width="4"`) + c(41, -23, 5.5, "#3ddc84", `stroke="${INK}" stroke-width="4"`) + line("M-30 17Q0 25 30 17", 5, "#b8640a", 0.7) + hi("M-29 -5L-27 8"),
    power: p("M2 -43C6 -24 34 -14 34 12C34 30 20 41 0 41S-34 30 -34 12C-34 -2 -24 -10 -20 -22C-14 -18 -10 -14 -9 -8C-2 -16 4 -28 2 -43Z", "url(#ior)") + p("M2 -6C6 6 17 10 17 22C17 32 9 36 0 36S-17 32 -17 22C-17 12 -4 8 2 -6Z", "#fff0a0", ""),
    lick: `<g transform="rotate(-38)">` + p("M-43 -15H43Q48 -15 48 0T43 15H-43Q-48 15 -48 0T-43 -15Z", "#ffd9a8") + p("M-16 -15H16V15H-16Z", "#fff3e0", `stroke="${INK}" stroke-width="4"`) + [-33, 33].map((x) => c(x, -5, 2.8, "#c98a52", "") + c(x, 5, 2.8, "#c98a52", "")).join("") + c(-6, 0, 2.8, "#e0a878", "") + c(6, 0, 2.8, "#e0a878", "") + `</g>`,
    second_chance: p("M-15 2C-28 -12 -44 -12 -46 -26C-34 -24 -20 -24 -10 -14ZM15 2C28 -12 44 -12 46 -26C34 -24 20 -24 10 -14Z", "#fff") + p("M0 34C-36 10 -28 -16 -12 -16Q-3 -16 0 -8Q3 -16 12 -16C28 -16 36 10 0 34Z", "url(#ird)") + `<ellipse cx="0" cy="-33" rx="19" ry="6.500" fill="none" stroke="${INK}" stroke-width="15"/><ellipse cx="0" cy="-33" rx="19" ry="6.500" fill="none" stroke="#ffe14d" stroke-width="6"/>` + hi("M-18 2Q-18 -6 -11 -8"),
    strength: `<g transform="rotate(-28)">` + tube("M-26 0H26", 9, "#e6e9ff") + p("M-32 -26H-18V26H-32ZM18 -26H32V26H18Z", "url(#ird)") + p("M-43 -16H-32V16H-43ZM32 -16H43V16H32Z", "url(#ist)") + hi("M-27 -18V10M23 -18V10", 4) + `</g>`,
    focus: p("M-7 -44H7V-32H-7Z", "#ffd43b") + c(0, 5, 34, "url(#igd)") + c(0, 5, 24, "#fff", `stroke="${INK}" stroke-width="4"`) + line("M0 5V-9M0 5L10 11", 6, INK) + p("M0 5V-19A24 24 0 0 1 24 5Z", "#ff5470", `fill-opacity="0.55"`) + tube("M27 -23L32 -28", 5, "#ffd43b"),
    reach: [0, 90, 180, 270].map((a) => `<g transform="rotate(${a})">` + p("M0 -45L17 -26H7V-14H-7V-26H-17Z", "url(#icy)") + `</g>`).join("") + c(0, 0, 11, "url(#igd)"),
    first_move: tube("M-22 -38V42", 7, "#fff6e0") + p("M-20 -37C-4 -48 10 -26 36 -36V4C12 14 -2 -8 -20 4Z", "url(#ird)") + `<path d="${roundPoly(starPts(8, -16, 13, 0.52), 1)}" fill="#fff3b0"/>`,
    chalk: p("M-32 -12L0 -28L32 -12V22L0 40L-32 22Z", "#2f7fe0") + p("M-32 -12L0 -28L32 -12L0 5Z", "#8ad0ff") + p("M0 5V40L32 22V-12Z", "#1f5cb8", "") + p("M-32 -12L0 -28L32 -12V22L0 40L-32 22Z", "none") + `<ellipse cx="0" cy="-12" rx="14" ry="7" fill="#2f7fe0"/>` + c(-28, -34, 4.5, "#bfe8ff", "") + c(26, -36, 6, "#bfe8ff", "") + c(8, -42, 4, "#bfe8ff", "") + hi("M-24 0V14", 5, 0.7),
    quick_rack: line("M0 -36L36 30H-36Z", 9 + w * 1.8, INK) + p("M0 -36L36 30H-36Z", "#5a3a28", "") + [[0, -12, "#ff5470"], [-11, 7, "#ffd43b"], [11, 7, "#42a5ff"], [-20, 25, "#3ddc84"], [0, 25, "#fff"], [20, 25, "#ff5470"]].map(([x, y, k]) => c(x, y, 9.5, k, `stroke="${INK}" stroke-width="3.5"`)).join("") + line("M0 -36L36 30H-36Z", 8, "#f0b060"),
    keen_eye: p("M-44 0Q0 -44 44 0Q0 44 -44 0Z", "#fff") + c(0, 0, 18, "#42a5ff") + c(0, 0, 8, INK, "") + c(-6, -7, 5.5, "#fff", "") + tube("M-30 -30L-23 -22M0 -42V-33M30 -30L23 -22", 4.5, "#ffe14d"),
    thrift: p("M-20 24H-8V38H-20ZM12 24H24V38H12Z", "#e0489c") + p("M-34 4C-34 -20 -12 -28 6 -27C10 -34 20 -36 26 -34L25 -20C31 -14 34 -9 35 -4H43V13H33C28 24 14 29 0 29C-20 29 -34 20 -34 4Z", "url(#ipk)") + c(20, -6, 4.5, INK, "") + line("M-10 -18H8", 6, INK) + tube("M-34 0Q-44 -2 -42 -11", 4, "#ff86c8") + c(-2, -38, 9, "url(#igd)", `stroke="${INK}" stroke-width="4"`) + hi("M-25 4Q-24 -8 -16 -12", 5),
    crook: tube("M-24 40L4 -20Q8 -30 18 -30H36", 12, "#fff") + line("M-24 40L4 -20Q8 -30 18 -30H36", 12, "#ff5470").replace("/>", ` stroke-dasharray="9 11"/>`).replace('stroke-linecap="round"', 'stroke-linecap="butt"') + c(30, 12, 9, "url(#igd)") + c(8, 28, 6.5, "url(#igd)") + c(-28, -22, 6.5, "url(#igd)"),
    clover: tube("M2 6Q6 28 22 38", 6, "#2fa35e") + [0, 90, 180, 270].map((a) => `<g transform="translate(0 -4) rotate(${a})">` + p("M0 0C-26 -8 -22 -34 -9 -34Q-2 -34 0 -27Q2 -34 9 -34C22 -34 26 -8 0 0Z", "url(#igr)") + `</g>`).join("") + hi("M-12 -30Q-15 -26 -14 -20", 5),
    haggle: line(arc(0, 0, 31, -150, 0) + arc(0, 0, 31, 30, 180), 10 + w * 1.8, INK) + p("M31 20L14 -2H46ZM-31 -20L-46 2H-14Z", "#7ee8ff") + line(arc(0, 0, 31, -150, 0) + arc(0, 0, 31, 30, 180), 10, "#7ee8ff") + c(0, 0, 15, "url(#igd)", `stroke="${INK}" stroke-width="4.5"`) + `<path d="${roundPoly(starPts(0, 1, 9.5, 0.52), 1)}" fill="#fffbd0"/>`,
    regular: p("M-34 -6H34V38H-34Z", "#fff6e0") + p("M-6 10H22V38H-6Z", "#6a45ea", `stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"`) + p("M-26 10H-14V24H-26Z", "#7ee8ff", `stroke="${INK}" stroke-width="4"`) + p("M-32 -38H32L42 -10Q42 2 31.500 2T21 -8Q21 2 10.500 2T0 -8Q0 2 -10.500 2T-21 -8Q-21 2 -31.500 2T-42 -10Z", "#fff") + p("M-32 -38H-16L-21 -8Q-21 0 -31.500 0T-40 -10ZM0 -38H16L21 -8Q21 0 10.500 0T0 -8Z", "#ff5470", "") + p("M-32 -38H32L42 -10Q42 2 31.500 2T21 -8Q21 2 10.500 2T0 -8Q0 2 -10.500 2T-21 -8Q-21 2 -31.500 2T-42 -10Z", "none"),
    sh_hoof: p("M-20 -40H8Q12 -40 12 -34V-10C28 -6 40 2 41 20V26H-26V-34Q-26 -40 -20 -40Z", "url(#ist)") + p("M-30 24H44V38H-30Z", "url(#igd)") + line("M-24 -22H11M-24 -6H14", 4.5, INK, 0.6) + c(28, 13, 4, "#fff", `stroke="${INK}" stroke-width="3"`) + hi("M-16 -32V14", 5),
    sh_dog: tube("M-16 6Q-10 -24 12 -36M20 10Q20 -18 12 -36", 5, "#3ddc84") + p("M12 -36C16 -48 34 -48 44 -38C36 -26 20 -26 12 -36Z", "url(#igr)") + c(-18, 18, 20, "url(#ird)") + c(22, 22, 18, "url(#ird)") + hi(arc(-18, 18, 12, 190, 245)) + hi(arc(22, 22, 11, 190, 245)),
    cue_english: c(0, 4, 26, "url(#iwh)") + c(7, 9, 7.5, "#ff5470", "") + hi(arc(0, 4, 17, 195, 245)) + line("M-40 14A42 42 0 0 1 24 -33", 8 + w * 1.7, INK) + p("M42 -24L18 -44L16 -18Z", "#ffd43b") + line("M-40 14A42 42 0 0 1 22 -32", 8, "#ffd43b"),
    olly_boots: p("M-26 -40H8V-6C24 -4 40 4 40 22V30H-26Z", "url(#ior)") + p("M-31 26H44V39H-31Z", "#fff6e0") + p("M-31 -43H13V-29H-31Z", "#fff6e0") + `<path d="${roundPoly(starPts(-8, -6, 13, 0.52), 1)}" fill="#fff3b0"/>` + hi("M-19 -22V16", 5, 0.8),
    olly_saddle: line("M-16 -20V-28Q-16 -40 0 -40T16 -28V-20", 7 + w * 1.8, INK) + line("M-16 -20V-28Q-16 -40 0 -40T16 -28V-20", 7, "#ffd43b") + p("M-32 -20H32Q37 -20 37 -14L40 30Q40 39 32 39H-32Q-40 39 -40 30L-37 -14Q-37 -20 -32 -20Z", "url(#ipu)") + p("M-37 -14Q-37 -20 -32 -20H32Q37 -20 37 -14L38 2Q0 18 -38 2Z", "#b8a0ff") + c(0, 10, 9, "url(#igd)", `stroke="${INK}" stroke-width="4.5"`) + hi("M-28 -11H-8", 5),
    pale_splash: p("M-6 -30C2 -46 18 -38 16 -24C28 -34 44 -22 34 -8C46 -2 42 18 28 14C32 30 14 40 6 26C-2 42 -24 38 -20 20C-36 26 -46 8 -32 -2C-46 -14 -32 -34 -18 -24C-20 -32 -10 -40 -6 -30Z", "url(#ipk)") + c(-36, 32, 6, "#ff86c8") + c(38, 34, 5, "#ff86c8") + hi("M-20 -8Q-16 -18 -6 -18", 6),
    pale_rainbow: line("M-34 26A34 34 0 0 1 34 26", 30 + w * 1.7, INK) + [[41, "#ff5470"], [33, "#ffd43b"], [25.5, "#3ddc84"]].map(([q, k]) => line(`M${-q} 26A${q} ${q} 0 0 1 ${q} 26`, 8.5, k).replace('stroke-linecap="round"', 'stroke-linecap="butt"')).join("") + p("M-46 34C-50 24 -40 16 -32 21C-28 12 -14 16 -15 26C-8 28 -10 38 -18 38H-38Q-44 38 -46 34ZM46 34C50 24 40 16 32 21C28 12 14 16 15 26C8 28 10 38 18 38H38Q44 38 46 34Z", "#fff"),
    pale_brush: `<g transform="rotate(40)">` + tube("M0 4V42", 9, "#e8a860") + p("M-11 -8H11V8H-11Z", "url(#ist)") + p("M-13 -8C-20 -26 -4 -34 0 -48C6 -34 20 -26 13 -8Z", "#ff86c8") + `</g>` + tube("M-44 -8H-26M-40 10H-28", 5, "#7ee8ff"),
    frost_breath: line([0, 60, 120].map((a) => `M${polar(0, 0, 38, a + 30).map(n1)}L${polar(0, 0, 38, a + 210).map(n1)}`).join("") + [0, 60, 120, 180, 240, 300].map((a) => `M${polar(0, 0, 34, a + 8).map(n1)}L${polar(0, 0, 21, a + 30).map(n1)}L${polar(0, 0, 34, a + 52).map(n1)}`).join(""), 7 + w * 1.8, INK) + line([0, 60, 120].map((a) => `M${polar(0, 0, 38, a + 30).map(n1)}L${polar(0, 0, 38, a + 210).map(n1)}`).join("") + [0, 60, 120, 180, 240, 300].map((a) => `M${polar(0, 0, 34, a + 8).map(n1)}L${polar(0, 0, 21, a + 30).map(n1)}L${polar(0, 0, 34, a + 52).map(n1)}`).join(""), 7.5, "#d8fff8") + c(0, 0, 8, "#7af0e0"),
    firework_keg: tube("M4 -24Q6 -38 20 -36", 5.5, "#fff3d6") + p("M-24 -22Q0 -32 24 -22Q36 8 24 36Q0 46 -24 36Q-36 8 -24 -22Z", "url(#ird)") + p("M-31 -2Q0 -11 31 -2V17Q0 26 -31 17Z", "url(#igd)", `stroke="${INK}" stroke-width="4"`) + p(roundPoly(starPts(27, -34, 16, 0.5, 6), 1), "#ffe14d", `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`) + hi("M-18 -14Q-23 8 -18 28", 6, 0.8),
    fan_wind: p(`M-20 34L${polar(-20, 34, 64, -88).map(n1)}A64 64 0 0 1 ${polar(-20, 34, 64, 0).map(n1)}Z`, "#fff") + [0, 2, 4].map((k) => p(`M-20 34L${polar(-20, 34, 61, -88 + k * 17.6).map(n1)}A61 61 0 0 1 ${polar(-20, 34, 61, -70.4 + k * 17.6).map(n1)}Z`, "#a884ff", "")).join("") + p(`M-20 34L${polar(-20, 34, 64, -88).map(n1)}A64 64 0 0 1 ${polar(-20, 34, 64, 0).map(n1)}Z`, "none") + c(-20, 34, 9, "url(#igd)"),
    frost_coat: p("M2 -4L26 -8L34 34L10 38Z", "#7af0e0") + line("M9 10L28 7M12 24L31 21", 5.5, "#fff") + p("M-38 -16C-38 -34 38 -34 38 -16C38 8 -38 8 -38 -16Z", "#7af0e0") + `<ellipse cx="0" cy="-21" rx="21" ry="6.500" fill="${INK}"/>` + line("M-26 -7Q-24 0 -20 2M-6 -2V7M16 -4Q17 2 15 5", 5.5, "#fff"),
    frost_air: p("M-30 26C-46 24 -46 2 -28 2C-28 -20 4 -26 12 -8C30 -16 44 4 34 14C40 24 30 28 24 27Z", "#fff") + line("M-26 -30V-14M-34 -26L-18 -18M-18 -26L-34 -18", 4.5, "#c9fff5") + line("M30 -40V-24M22 -36L38 -28M38 -36L22 -28", 4.5, "#c9fff5") + tube("M-28 38H0M12 38H26", 5, "#7af0e0"),
    frost_core: p("M-32 -14L0 -30L32 -14V20L0 38L-32 20Z", "url(#icy)") + p("M-32 -14L0 -30L32 -14L0 3Z", "#f0ffff") + p("M0 3V38L32 20V-14Z", "#4fb8d8", `fill-opacity="0.75"`) + p("M-32 -14L0 -30L32 -14V20L0 38L-32 20Z", "none") + hi("M-24 -2V13", 5),
    boom_powder: tube("M-14 42L0 8", 6, "#e8a860") + `<g transform="rotate(22)">` + p("M-14 -18H14V18H-14Z", "#5a78f0") + p("M-19 -16L0 -44L19 -16Z", "url(#ird)") + p("M-14 0H14V9H-14Z", "#fff3d6", "") + hi("M-7 -11V13", 4, 0.75) + `</g>` + line("M-34 -8L-26 -14M-38 10L-28 8", 5, "#ffe14d"),
    boom_apron: line("M-14 -26Q0 -46 14 -26", 6 + w * 1.8, INK) + line("M-14 -26Q0 -46 14 -26", 6, "#fff3d6") + p("M-18 -30H18L22 -6Q34 -4 34 2L30 38H-30L-34 2Q-34 -4 -22 -6Z", "url(#ird)") + p("M-16 8H16V26H-16Z", "url(#igd)", `stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"`) + `<path d="${roundPoly(starPts(0, -13, 10, 0.52), 1)}" fill="#fff3b0"/>`,
    boom_finale: Array.from({ length: 8 }, (_, k) => tube(`M${polar(0, 0, 18, k * 45).map(n1)}L${polar(0, 0, 37, k * 45).map(n1)}`, 6.5, ["#ffd43b", "#ff86c8"][k % 2])).join("") + p(roundPoly(starPts(0, 0, 21, 0.55, 8), 1), "url(#igd)") + c(0, 0, 6, "#fff", ""),
    breeze_step: tube("M-42 -14H-20M-44 4H-24M-38 22H-18", 5, "#c9f6ff") + p("M-14 32C-24 -4 4 -36 42 -38C44 2 22 34 -14 32Z", "#c8ee50") + line("M-14 36L28 -22M-2 16L-4 0M10 0L8 -16M4 10L20 8", 4.5, "#6a9a18") + hi("M-6 -2Q2 -20 18 -27", 5),
    breeze_tail: p("M12 -42L36 -8L0 22L-20 -18Z", "#a884ff") + p("M12 -42L36 -8L0 22Z", "#d2c0ff", "") + p("M12 -42L36 -8L0 22L-20 -18Z", "none") + line("M12 -42L0 22M-20 -18L36 -8", 4, INK) + tube("M0 22Q-14 24 -14 34T-34 40", 4.5, "#ffd43b") + p("M-16 26L-28 22L-24 36ZM-10 32L2 34L-6 42Z", "#ff86c8", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`),
    spark_wire: tube("M-32 28L-18 0L-8 10L4 -30L14 -14L32 -22", 8, "#ffe14d") + [[-32, 28, "#ff86c8"], [4, -30, "#7ee8ff"], [33, -20, "#5ff0a0"]].map(([x, y, k]) => c(x, y, 11.5, k) + hi(arc(x, y, 6, 200, 250), 4)).join("") + p("M22 6L8 26H19L14 43L36 19H25L31 6Z", "url(#igd)", `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`),
    seed_pot: tube("M0 8Q-1 -8 0 -16", 6, "#3ddc84") + p("M0 -12C-10 -36 -34 -38 -42 -30C-38 -12 -18 -4 0 -12ZM0 -12C10 -36 34 -38 42 -30C38 -12 18 -4 0 -12Z", "url(#igr)") + p("M-24 14H24L18 38Q17 42 12 42H-12Q-17 42 -18 38Z", "url(#ior)") + p("M-31 2H31V17H-31Z", "#ffb070") + hi("M-14 23L-11 34", 5, 0.75) + hi("M-32 -27Q-26 -26 -20 -22", 4.5),
    yoyo: tube("M22 -42Q8 -34 2 -14", 5, "#fff3d6") + c(-3, 11, 30, "#2fd3c6") + c(-3, 11, 21, "#fff3d6", "") + swirl(-3, 11, 21, 4, 75, `fill="#ff8a3c"`) + c(-3, 11, 21, "none", `stroke="${INK}" stroke-width="4"`) + c(-3, 11, 6.5, "#ffd43b", `stroke="${INK}" stroke-width="4"`) + c(25, -40, 6.5, "#fff3d6", `stroke="${INK}" stroke-width="4.5"`) + hi(arc(-3, 11, 25.5, 195, 250), 4.5),
    spark_boots: p("M-20 -42H12V-8C28 -6 41 2 41 20V28H-26V-36Q-26 -42 -20 -42Z", "url(#igd)") + p("M-31 25H45V39H-31Z", "#6a45d8") + p("M-31 -44H17V-31H-31Z", "#8f6bff") + p("M-2 -24L-15 -4H-6L-11 13L7 -9H-2L4 -24Z", "#fff", `stroke="${INK}" stroke-width="3.5" stroke-linejoin="round"`),
    spark_coil: tube("M16 18C32 26 26 40 42 36", 8, "#8f6bff") + c(-4, -2, 34, "#8f6bff") + line([27, 20].map((q) => `M${-4 - q} -2A${q} ${q} 0 1 1 ${-4 + q} -2A${q} ${q} 0 1 1 ${-4 - q} -2`).join(""), 4, "#4a2aa8") + c(-4, -2, 12, "#1a5470") + hi(arc(-4, -2, 30.5, 200, 250), 5),
    spark_core: p("M-10 -43H10V-30H-10Z", "url(#ist)") + p("M-24 -32H24Q29 -32 29 -26V36Q29 42 23 42H-23Q-29 42 -29 36V-26Q-29 -32 -24 -32Z", "url(#ipu)") + p("M-29 -14V-26Q-29 -32 -24 -32H24Q29 -32 29 -26V-14Z", "url(#igd)") + p("M6 -8L-14 18H-1L-7 38L15 10H2L10 -8Z", "#ffe14d", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`) + hi("M-20 -24V-20", 5),
    sprout_bark: p("M-32 -34Q-14 -28 0 -40Q14 -28 32 -34C37 0 28 26 0 42C-28 26 -37 0 -32 -34Z", "#b06a34") + line("M-18 -20Q-22 4 -9 24M18 -20Q22 4 9 24M0 -28V-15M0 13V30", 5, "#6e3a18", 0.85) + `<ellipse cx="0" cy="-1" rx="9" ry="11" fill="#e0a060" stroke="#6e3a18" stroke-width="4.5"/>` + p("M22 -30C22 -46 36 -48 46 -44C46 -30 36 -22 22 -30Z", "url(#igr)", `stroke="${INK}" stroke-width="5" stroke-linejoin="round"`) + hi("M-25 -23Q-27 -8 -23 4", 5, 0.75),
    sprout_sun: Array.from({ length: 8 }, (_, k) => tube(`M${polar(0, 0, 32, k * 45).map(n1)}L${polar(0, 0, 41, k * 45).map(n1)}`, 8, "#ff9d3c")).join("") + c(0, 0, 28, "url(#igd)") + line("M-15 -2Q-10 -9 -5 -2M5 -2Q10 -9 15 -2M-8 8Q0 16 8 8", 4.5, INK) + c(-17, 6, 3.5, "#ff8a6a", "") + c(17, 6, 3.5, "#ff8a6a", ""),
    sprout_rain: p("M-16 -42C-6 -26 2 -20 2 -7A18 18 0 0 1 -34 -7C-34 -20 -26 -26 -16 -42Z", "url(#ibl)") + p("M24 -36C30 -26 34 -22 34 -14A10 10 0 0 1 14 -14C14 -22 18 -26 24 -36Z", "url(#icy)") + tube("M12 40Q11 28 12 20", 6, "#3ddc84") + p("M12 24C4 6 -12 8 -18 14C-14 28 0 32 12 24ZM12 24C18 4 36 4 42 12C38 26 24 32 12 24Z", "url(#igr)") + hi("M-26 -8Q-26 -14 -22 -19", 5),
    yoyo_glove: p("M-22 14C-40 2 -44 -14 -34 -18Q-28 -20 -20 -8V-30Q-19 -40 -11 -39T-3 -30Q-2 -42 7 -42T16 -30Q18 -36 25 -35T32 -25V6Q32 18 24 24H-16Z", "url(#ior)") + line("M-3 -28V-12M15 -28V-12", 4.5, INK) + p("M-22 20H28V40H-22Z", "#2fd3c6") + line("M-8 25V35M4 25V35M16 25V35", 4, "#127a78") + hi("M-12 -30V-16", 4.5, 0.8),
    yoyo_string: tube("M12 20C24 38 34 22 44 38", 5, "#fff3d6") + p("M-32 -40H24V-27H-32ZM-32 26H24V39H-32Z", "#2fd3c6") + p("M-24 -27H16V26H-24Z", "#fff3d6") + line("M-21 -17L13 -23M-21 -6L13 -12M-21 5L13 -1M-21 16L13 10M-14 23L13 19", 4, "#d49a52") + hi("M-25 -34H0", 4),
    yoyo_bead: c(-2, 4, 32, "url(#ior)") + `<ellipse cx="-2" cy="4" rx="32" ry="11" transform="rotate(-24 -2 4)" fill="#2fd3c6" stroke="${INK}" stroke-width="4.5"/>` + c(-2, 4, 32, "none") + hi(arc(-2, 4, 23, 200, 250), 7) + `<path d="${spark(30, -29, 16)}" fill="#fff" stroke="${INK}" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/>`,
    prank: p("M-34 20C-38 -8 -44 -14 -46 0C-50 -26 -22 -40 -8 -8L-6 20ZM34 20C38 -8 44 -14 46 0C50 -26 22 -40 8 -8L6 20Z", "url(#ird)") + p("M-18 20C-16 -8 -8 -28 0 -36C8 -28 16 -8 18 20Z", "url(#igr)") + p("M-36 16Q0 6 36 16V32Q0 22 -36 32Z", "url(#igd)") + [[-43, 2], [0, -38], [43, 2]].map(([x, y]) => c(x, y, 7, "#ffe27a", `stroke="${INK}" stroke-width="4.5"`)).join("") + hi("M-7 -14Q-10 -4 -10 6", 4.5),
    prank_prickly: p(Array.from({ length: 20 }, (_, k) => `${k ? "L" : "M"}${polar(0, 0, k % 2 ? 28 : 45, k * 18 - 90).map(n1)}`).join("") + "Z", "#efe8ff") + c(0, 0, 26, "url(#ird)") + line("M-16 -10L-5 -4M16 -10L5 -4", 5, INK) + c(-9, 1, 3.8, INK, "") + c(9, 1, 3.8, INK, "") + line("M-8 14Q0 8 8 14", 5, INK) + hi(arc(0, 0, 19, 200, 245), 4.5),
    prank_dry: p("M-10 -40H10V-26C22 -20 24 -12 24 -2V32Q24 39 17 39H-17Q-24 39 -24 32V-2C-24 -12 -22 -20 -10 -26Z", "url(#iwh)") + p("M-13 -44H13V-33H-13Z", "#7ee8ff") + p("M-20 6Q-8 0 0 6T20 6V20H-20Z", "#ffb0d8", "") + hi("M-15 -6V-1", 5) + line("M-34 -30L34 34", 9 + w * 1.9, INK) + line("M-34 -30L34 34", 9, "#ff4a68"),
    star_dust: line("M-38 -38L-14 -14M-10 -42L4 -22M-42 -10L-22 4", 12, INK) + line("M-38 -38L-14 -14", 5.5, "#ff86c8") + line("M-10 -42L4 -22", 5.5, "#7ee8ff") + line("M-42 -10L-22 4", 5.5, "#5ff0a0") + p(roundPoly(starPts(9, 10, 33, 0.52), 4), "url(#igd)") + hi("M-5 5L4 2L8 -8", 5),
    swap_hand: line("M-36 -8A36 36 0 0 1 24 -28", 9 + w * 1.8, INK) + p("M40 -14L14 -20L32 -40Z", "#ffd43b") + line("M-36 -8A36 36 0 0 1 22 -29", 9, "#ffd43b") + line("M36 8A36 36 0 0 1 -24 28", 9 + w * 1.8, INK) + p("M-40 14L-14 20L-32 40Z", "#c89bff") + line("M36 8A36 36 0 0 1 -22 29", 9, "#c89bff") + p("M-12 17C-20 6 -26 2 -23 -3C-19 -7 -14 -3 -11 1V-13C-11 -20 -3 -20 -2 -13L-1 -17C1 -23 8 -22 8 -15V-12C11 -18 17 -15 16 -9V6Q16 13 12 17Z", "url(#iwh)", `stroke="${INK}" stroke-width="4.5" stroke-linejoin="round"`),
    twinkle_quilt: p("M-32 -36H30Q38 -36 38 -28V24Q30 34 22 26Q14 36 6 27Q-2 37 -10 28Q-18 38 -26 29Q-34 38 -40 28V-28Q-40 -36 -32 -36Z", "#5468e0") + p("M-40 -28Q-40 -36 -32 -36H30Q38 -36 38 -28V-20H-40Z", "#fff6e0") + [[-20, 0, 10], [12, -4, 12], [-2, 18, 7]].map(([x, y, q]) => `<path d="${roundPoly(starPts(x, y, q, 0.5), 1)}" fill="#ffe27a"/>`).join("") + hi("M-30 -29H-4", 4),
    twinkle_lamp: line("M-13 -30Q0 -50 13 -30", 5 + w * 1.7, INK) + line("M-13 -30Q0 -50 13 -30", 5, "#ffd43b") + p("M-20 -20H20Q32 6 20 30H-20Q-32 6 -20 -20Z", "#fff6c8") + `<path d="${roundPoly(starPts(0, 7, 18, 0.52), 2)}" fill="url(#igd)" stroke="#d98a10" stroke-width="3"/>` + p("M-25 -31H25V-19H-25ZM-25 28H25V41H-25Z", "url(#igd)") + hi("M-19 -8Q-23 6 -18 20", 4.5),
    twinkle_moon: p("M12 -42C-20 -44 -42 -20 -40 6C-38 32 -12 46 14 40C26 37 36 28 40 18C16 26 -8 10 -8 -12C-8 -26 0 -38 12 -42Z", "url(#igd)") + p(roundPoly(starPts(24, -14, 17, 0.5), 2), "#fff6c8", `stroke="${INK}" stroke-width="5" stroke-linejoin="round" paint-order="stroke"`) + hi("M-29 -6Q-27 -20 -17 -29", 5.5),
    prank_shoes: p("M-34 -26H-4V0C10 0 22 6 28 -2C34 -12 24 -18 18 -14C16 -28 36 -34 43 -18C50 4 38 28 18 28H-34Z", "url(#ipu)") + p("M-40 -34H2V-20H-40Z", "#ffe9f6") + p("M-36 26H20V37H-36Z", "#ffd43b") + c(20, -14, 7.5, "url(#igd)", `stroke="${INK}" stroke-width="4.5"`) + hi("M-26 -12V14", 5),
    prank_bag: p("M-22 -20C-46 4 -44 40 -16 40H16C44 40 46 4 22 -20Z", "url(#ipu)") + p("M-24 -38Q-12 -30 0 -38Q12 -30 24 -38L18 -20H-18Z", "#c89bff") + tube("M-20 -19H20", 5, "#ffd43b") + line("M-11 4C-11 -8 13 -8 12 4C12 13 0 11 0 20", 7, "#ffffff") + c(0, 30, 4.2, "#fff", "") + hi("M-29 16Q-30 2 -22 -7", 5),
    prank_grin: c(0, 0, 38, "url(#igd)") + line("M-24 -10Q-15 -20 -6 -10M8 -14L26 -8", 6, INK) + p("M-25 6Q2 18 27 -2Q28 28 2 30Q-20 30 -25 6Z", "#fff", `stroke="${INK}" stroke-width="5.5" stroke-linejoin="round"`) + line("M-9 13V28M7 13V29M20 7L21 21", 3.5, INK) + hi(arc(0, 0, 29, 200, 240), 5),
    burst_paint: p("M10 -46L-22 4H-2L-14 26L30 -14H8L26 -46Z", "url(#igd)") + p("M-40 30C-42 18 -28 16 -20 20C-10 10 12 12 18 20C30 16 44 22 40 32C36 44 14 40 6 43C-4 48 -14 42 -22 43C-34 44 -39 40 -40 30Z", "url(#ipk)") + c(-36, 6, 5.5, "#ff86c8") + c(38, 4, 6.5, "#ff86c8") + hi("M-28 28Q-22 24 -14 25", 5),
    burst_bombs: [[-20, 16, "#42a5ff"], [22, 16, "#ffd43b"], [1, -16, "#ff5470"]].map(([x, y, k]) => tube(`M${x + 9} ${y - 16}Q${x + 13} ${y - 25} ${x + 21} ${y - 23}`, 4, "#fff3d6") + c(x, y, 18, "#3a3560") + `<circle cx="${x}" cy="${y}" r="10.500" fill="none" stroke="${k}" stroke-width="5.5"/>` + hi(arc(x, y, 12.5, 200, 250), 4) + `<path d="${spark(x + 22, y - 24, 9)}" fill="#ffe14d"/>`).join(""),
    burst_push: [0, 90, 180, 270].map((a) => `<g transform="rotate(${a + 45})">` + line("M-17 -32Q0 -46 17 -32", 9 + w * 1.7, INK) + line("M-17 -32Q0 -46 17 -32", 9, "#ffffff") + line("M-10 -22Q0 -30 10 -22", 6 + w * 1.5, INK) + line("M-10 -22Q0 -30 10 -22", 6, "#bfeaff") + `</g>`).join("") + c(0, 0, 13, "url(#icy)") + hi(arc(0, 0, 7, 200, 250), 4),
    cheek_pouch: c(-24, 12, 20, "url(#iwh)") + c(24, 12, 20, "url(#iwh)") + p("M0 -30C22 -30 34 -14 34 6C34 26 20 36 0 36S-34 26 -34 6C-34 -14 -22 -30 0 -30Z", "#fff0d8") + `<circle cx="-27" cy="14" r="16" fill="#fff0d8"/><circle cx="27" cy="14" r="16" fill="#fff0d8"/><ellipse cx="-29" cy="17" rx="10" ry="7" fill="#ff7a9e" fill-opacity="0.8"/><ellipse cx="29" cy="17" rx="10" ry="7" fill="#ff7a9e" fill-opacity="0.8"/><ellipse cx="-12" cy="-6" rx="4.500" ry="7" fill="${INK}"/><ellipse cx="12" cy="-6" rx="4.500" ry="7" fill="${INK}"/>` + c(0, 15, 7.5, "#a8285a", `stroke="${INK}" stroke-width="4.5"`) + c(-30, -34, 9, "#42a5ff", `stroke="${INK}" stroke-width="5"`) + c(4, -42, 7, "#ff5470", `stroke="${INK}" stroke-width="5"`) + c(33, -30, 10, "#ffd43b", `stroke="${INK}" stroke-width="5"`),
    echo_horn: `<g transform="translate(-6 6) rotate(-28)">` + p("M-36 -8H-6C8 -10 16 -20 24 -31Q30 -36 32 -29V29Q30 36 24 31C16 20 8 10 -6 8H-36Z", "url(#igd)") + `<ellipse cx="30" cy="0" rx="8" ry="30" fill="#b8650c" ${ink}/>` + p("M-42 -10H-33V10H-42Z", "#fff6e0") + line("M-14 -9V9", 6, "#ff8a70") + hi("M-26 -3H-6Q6 -6 14 -16", 4) + `</g>` + line(arc(4, 0, 38, 292, 350), 6 + w * 1.6, INK) + line(arc(4, 0, 38, 292, 350), 6, "#ffffff") + line("M22 34Q40 28 44 12", 5 + w * 1.5, INK) + line("M22 34Q40 28 44 12", 5, "#8fe8ff"),
    gulp_bib: line("M-22 -30Q0 -50 22 -30", 6 + w * 1.8, INK) + line("M-22 -30Q0 -50 22 -30", 6, "#ff8fa8") + p("M-30 -32Q0 -4 30 -32Q46 -4 34 20Q22 42 0 42T-34 20Q-46 -4 -30 -32Z", "#fff") + c(-8, 22, 8, "#ff4a5c", `stroke="${INK}" stroke-width="4"`) + c(10, 24, 8, "#ff4a5c", `stroke="${INK}" stroke-width="4"`) + line("M-8 14Q-2 4 6 4Q10 8 10 15", 4, "#3f9a3a") + line("M-31 14Q-22 32 0 34T31 14", 3.5, "#ff8fa8", 0.8),
    gulp_cheek: p("M0 -26C30 -26 43 -8 43 10C43 30 24 36 0 36S-43 30 -43 10C-43 -8 -30 -26 0 -26Z", "url(#ipk)") + `<ellipse cx="-13" cy="4" rx="4.500" ry="6.500" fill="${INK}"/><ellipse cx="13" cy="4" rx="4.500" ry="6.500" fill="${INK}"/>` + line("M-6 14Q0 20 6 14", 4, INK) + `<ellipse cx="-27" cy="15" rx="8" ry="5" fill="#ff4a78" fill-opacity="0.7"/><ellipse cx="27" cy="15" rx="8" ry="5" fill="#ff4a78" fill-opacity="0.7"/>` + hi("M-29 -6Q-22 -15 -10 -17", 6) + line("M-34 -34L-28 -26M0 -44V-34M34 -34L28 -26", 6, "#ffe27a"),
    gulp_belly: p("M-44 24H44Q42 40 26 40H-26Q-42 40 -44 24Z", "url(#ist)") + p("M-32 26L-23 -14Q-21 -20 -14 -20H14Q21 -20 23 -14L32 26Z", "#ffe08a") + p("M-25 -8L-23 -15Q-21 -22 -14 -22H14Q21 -22 23 -15L25 -8C24 2 14 2 12 -5C9 -10 3 -8 2 0C0 10 -10 8 -11 -2C-13 -8 -24 4 -25 -8Z", "#a8562c") + c(0, -33, 10, "#ff4a5c") + hi("M-15 -16H-3", 4) + hi("M-23 16L-20 2", 4, 0.7),
    echo_cape: p("M-16 -38Q0 -30 16 -38L24 -24C38 0 42 18 40 34Q28 26 20 36Q10 28 0 38Q-10 28 -20 36Q-28 26 -40 34C-42 18 -38 0 -24 -24Z", "#ff8a70") + p("M-19 -40Q0 -30 19 -40L22 -27Q0 -14 -22 -27Z", "#c9d3f2") + c(0, -24, 7, "url(#igd)", `stroke="${INK}" stroke-width="4"`) + line("M-10 -4Q-14 14 -12 26M10 -4Q14 14 12 26", 4, "#c8503c") + hi("M-26 -10Q-31 4 -31 16", 5, 0.8),
    echo_voice: p("M-42 -2C-36 -20 -22 -28 -10 -20C2 -28 14 -20 18 -2C14 22 2 32 -12 32S-38 22 -42 -2Z", "url(#ird)") + p("M-32 -2Q-12 -10 8 -2Q6 20 -12 22Q-30 20 -32 -2Z", "#6a1238", `stroke="${INK}" stroke-width="4.500" stroke-linejoin="round"`) + p("M-29 -3Q-12 -9 5 -3L3 4Q-12 0 -27 4Z", "#fff", "") + p("M-22 16Q-12 6 -2 16Q-12 22 -22 16Z", "#ff8fa8", "") + [18, 32].map((q, k) => line(arc(8, 0, 12 + q, 325, 395), 6 + w * 1.6, INK) + line(arc(8, 0, 12 + q, 325, 395), 6, k ? "#8fe8ff" : "#ffffff")).join(""),
    echo_peak: p("M-44 34L-22 -2Q-18 -8 -13 -2L-8 5L6 -28Q11 -36 16 -28L44 34Q44 38 40 38H-40Q-44 38 -44 34Z", "#9fb0e6") + p("M6 -28Q11 -36 16 -28L29 0L21 6L14 -2L5 8L-3 -6Z", "#fff", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`) + p("M-22 -2Q-18 -8 -13 -2L-6 9L-14 14L-20 8L-30 12Z", "#fff", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`) + line("M11 -32V-46", 4 + w, INK) + line("M11 -32V-46", 4, "#fff6e0") + p("M13 -48L32 -42L13 -35Z", "#ff5470", `stroke="${INK}" stroke-width="4" stroke-linejoin="round"`),
    piggy_bank: c(4, -34, 14, "url(#igd)", `stroke="${INK}" stroke-width="5"`) + line("M36 0Q46 -8 42 -16", 5 + w, INK) + line("M36 0Q46 -8 42 -16", 5, "#ff9c94") + p("M-22 22H-8V40H-22ZM14 22H28V40H14Z", "#d1505e") + p("M-6 -26C22 -28 40 -12 40 6C40 24 24 32 4 32C-14 32 -26 26 -31 16L-42 12V-2L-33 -6C-28 -18 -20 -25 -6 -26Z", "#ff9c94") + p("M-28 -34L-6 -26L-20 -10Q-28 -20 -28 -34Z", "#ff9c94") + line("M-6 -26H16", 6, INK) + p("M-47 -6H-32V15H-47Z", "#ffd9d2", `stroke="${INK}" stroke-width="5"`) + c(-17, 1, 4.6, INK, "") + hi("M8 -14Q24 -13 29 0", 5),
    stack_book: p("M-26 -38H28Q36 -38 36 -30V34Q36 40 30 40H-26Z", "#fff6e0") + p("M-32 -42H22Q30 -42 30 -34V26Q30 34 22 34H-32Q-36 34 -36 28V-36Q-36 -42 -32 -42Z", "#2fb8a2") + p("M-36 -42H-21V34H-36Z", "#17786e") + c(5, -5, 16, "url(#igd)", `stroke="${INK}" stroke-width="5"`) + line("M5 -13V3", 5.5, "#c8780c") + hi("M-12 -33H14", 4.5, 0.8),
    stack_pocket: p("M-20 -14C-46 6 -46 42 -14 42H14C46 42 46 6 20 -14Z", "#b9703c") + c(-14, -24, 11, "url(#igd)", `stroke="${INK}" stroke-width="5"`) + c(13, -26, 12, "url(#igd)", `stroke="${INK}" stroke-width="5"`) + c(0, -33, 11, "url(#igd)", `stroke="${INK}" stroke-width="5"`) + p("M-28 -20H28V-8H-28Z", "#e8a860") + c(0, 17, 13, "url(#igd)", `stroke="${INK}" stroke-width="5"`) + line("M0 11V23", 5, "#c8780c") + hi("M-29 24Q-30 8 -20 0", 5, 0.8),
    stack_interest: [[-20, 1], [18, 2]].map(([x, n]) => Array.from({ length: n }, (_, k) => `<path d="M${x - 18} ${24 - k * 17}V${35 - k * 17}A18 8 0 0 0 ${x + 18} ${35 - k * 17}V${24 - k * 17}Z" fill="#f0a01c" stroke="${INK}" stroke-width="5"/><ellipse cx="${x}" cy="${24 - k * 17}" rx="18" ry="8" fill="#ffe27a" stroke="${INK}" stroke-width="4.5"/>`).join("")).join("") + tube("M-36 0L-14 -18L16 -32", 8, "#5fe08a") + p("M8 -46L38 -42L24 -16Z", "#5fe08a"),
    bubble_armor: c(0, 0, 40, "#7ee8ff", `fill-opacity="0.25" stroke="${INK}" stroke-width="5"`) + c(0, 0, 36.5, "none", `stroke="#bff4ff" stroke-width="4"`) + c(0, 0, 28, "#7ee8ff", `fill-opacity="0.35" stroke="${INK}" stroke-width="4.5"`) + c(0, 0, 24.5, "none", `stroke="#ffffff" stroke-width="3.5"`) + heart(0, 2, 1.02, "#ff4a80") + hi(arc(0, 0, 36, 205, 245), 6),
    thump_padding: p("M-22 -38L-10 -30Q0 -24 10 -30L22 -38L40 -26L34 -8L28 -12V36Q0 44 -28 36V-12L-34 -8L-40 -26Z", "url(#iwh)") + line("M0 -26V39M-28 2Q0 10 28 2M-28 20Q0 28 28 20", 4, "#a898d8") + heart(-13, -7, 0.52, "#ff4a80", 4) + hi("M-20 -28L-27 -23"),
    thump_heart: heart(0, 6, 1.95, "url(#ird)") + line("M-34 4H-14L-7 -10L4 20L11 4H34", 6 + w, INK) + line("M-34 4H-14L-7 -10L4 20L11 4H34", 6, "#fff") + hi("M-25 -17Q-20 -25 -11 -25", 5.5),
    thump_courage: [0, 45, 90, 270, 315].map((a) => `<path d="M0 -34V-45" transform="rotate(${a} 0 2)" stroke="#ffe14d" stroke-width="7" stroke-linecap="round"/>`).join("") + p("M-16 22H18V40H-16Z", "#fffaf4") + p("M-22 24C-32 6 -30 -22 -6 -26C18 -30 32 -16 28 4Q26 16 20 24Z", "#f2427e") + p("M-22 6C-36 2 -38 -14 -26 -16C-18 -16 -14 -6 -14 4Z", "#f2427e") + hi("M-3 -15Q6 -19 14 -14", 5),
    fork_crowd: [[-24, 14, "#42a5ff", 19], [24, 14, "#ffd43b", 19], [0, -14, "#ff5470", 21]].map(([x, y, k, q]) => c(x, y, q, k) + `<circle cx="${x - q * 0.35}" cy="${y - 1}" r="${q * 0.26}" fill="#fff"/><circle cx="${x + q * 0.35}" cy="${y - 1}" r="${q * 0.26}" fill="#fff"/><circle cx="${x - q * 0.32}" cy="${y}" r="${q * 0.13}" fill="${INK}"/><circle cx="${x + q * 0.32}" cy="${y}" r="${q * 0.13}" fill="${INK}"/>` + line(`M${x - 4} ${y + q * 0.45}Q${x} ${y + q * 0.62} ${x + 4} ${y + q * 0.45}`, 3, INK) + hi(arc(x, y, q * 0.68, 205, 250), 4)).join("") + line("M-40 -28L-32 -20M40 -28L32 -20", 6, "#fff"),
    fork_pact: heart(-7, 10, 1.7, "#ff5a80") + p("M-8 -19L-1 -7L-11 1L-2 11L-8 30", "none", `stroke="${INK}" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"`) + hi("M-29 -9Q-26 -17 -18 -18", 5) + p("M26 -44L44 -22H34V-2H18V-22H8Z", "url(#igd)"),
    fork_pass: p("M-40 40L-13 -28H13L40 40Z", "#8f86d8") + line("M0 34V22M0 10V2M0 -8V-14", 6, "#fff6e0") + p("M0 -46L22 -20H9V-8H-9V-20H-22Z", "url(#igr)") + line("M-27 38L-9 -8M27 38L9 -8", 3.5, "#c9c2ff"),
    aim: c(0, 0, 34, "#fff") + c(0, 0, 23, "#ff5470", "") + c(0, 0, 12, "#fff", "") + c(0, 0, 5.5, "#ff5470", "") + tube("M0 -44V-30M0 44V30M-44 0H-30M44 0H30", 5, "#ffd43b"),
  };
  // 뜻이 같은 항목은 무기·패시브 그림을 청록 바탕에 다시 얹는다
  Object.assign(ICON, { fleece: ICON.thick_fleece, shock: ICON.shockwave, boots: ICON.swift_hooves, sh_pen: ICON.hurdle, cue_rail: ICON.reflect_wall, cue_break: ICON.break_shot, olly_rope: ICON.herd_dog, breeze_fan: ICON.fan_wind });
  const kind = (i) => (i < 11 || ["frost_breath", "firework_keg", "fan_wind", "spark_wire", "seed_pot", "yoyo", "star_dust", "swap_hand", "cheek_pouch", "echo_horn", "piggy_bank", "bubble_armor"].includes(ICON_ORDER[i]) ? "weapon" : ICON_ORDER[i].startsWith("burst_") ? "burst" : i < 22 ? "passive" : i < 24 ? "dare" : "etc");
  const PLATE = {
    weapon: `<rect x="-44" y="-44" width="88" height="88" rx="22" fill="url(#pw)" stroke="${INK}" stroke-width="5"/><rect x="-39.500" y="-39.500" width="79" height="79" rx="18" fill="none" stroke="#8fd8ff" stroke-width="4"/>`,
    passive: `<circle r="45" fill="url(#pp)" stroke="${INK}" stroke-width="5"/><circle r="40.500" fill="none" stroke="#ffb0dc" stroke-width="4"/>`,
    dare: `<path d="${roundPoly(Array.from({ length: 8 }, (_, k) => polar(0, 0, 47, 22.5 + k * 45)), 5)}" fill="url(#pd)" stroke="${INK}" stroke-width="5"/><path d="${roundPoly(Array.from({ length: 8 }, (_, k) => polar(0, 0, 42, 22.5 + k * 45)), 5)}" fill="none" stroke="#ffd08a" stroke-width="4"/>`,
    burst: `<path d="${roundPoly(starPts(0, 0, 47, 0.82, 12), 3)}" fill="url(#pb)" stroke="${INK}" stroke-width="5" stroke-linejoin="round"/><path d="${roundPoly(starPts(0, 0, 41, 0.82, 12), 3)}" fill="none" stroke="#ffe9a0" stroke-width="3.5" stroke-linejoin="round"/>`,
    etc: `<circle r="45" fill="url(#pe)" stroke="${INK}" stroke-width="5"/><circle r="40.500" fill="none" stroke="#a8f5e0" stroke-width="4"/>`,
  };
  // 물체는 바탕보다 조금 작게: 바탕 모양(종류)이 20px에서도 보이게
  const cells = ICON_ORDER.map((id, i) => `<g transform="translate(${(i % 8) * 96 + 48} ${Math.floor(i / 8) * 96 + 48})">${PLATE[kind(i)]}<g transform="scale(${kind(i) === "weapon" ? 0.82 : kind(i) === "burst" ? 0.68 : 0.76})">${ICON[id]}</g></g>`).join("");
  const g3 = (id, a, b, z) => lin(id, [[0, a], [0.5, b], [1, z]], 0.2, 0, 0.8, 1);
  return svg(
    768,
    1440,
    `<defs>${g3("igd", "#fff6b0", "#ffd43b", "#e8940f")}${g3("ird", "#ff9aa8", "#ff4a68", "#c01f48")}${g3("ipk", "#ffd0ea", "#ff86c8", "#e0489c")}${g3("ibl", "#b0dcff", "#42a5ff", "#2068c8")}${g3("icy", "#e0fbff", "#7ee8ff", "#3a9fdc")}${g3("igr", "#b4ffd0", "#3ddc84", "#169a58")}${g3("ior", "#ffd89a", "#ff9d3c", "#d85a1c")}${g3("ipu", "#d0b8ff", "#8f6bff", "#5530c0")}${g3("ist", "#ffffff", "#c0c8e4", "#7f88b0")}${rad("iwh", [[0, "#ffffff"], [0.6, "#f6f2ff"], [1, "#b8b0e0"]], 0.38, 0.32, 0.78)}
      ${lin("pw", [[0, "#4a63d8"], [1, "#2b2f92"]])}${lin("pp", [[0, "#b0449c"], [1, "#6a2478"]])}${lin("pd", [[0, "#e0702c"], [1, "#94301c"]])}${lin("pb", [[0, "#ff8a4a"], [1, "#c8285a"]])}${lin("pe", [[0, "#2a9a94"], [1, "#1a5470"]])}
    </defs>${cells}`,
  );
}

/** [이름, 원화, 저장 너비, 저장 높이, 품질, 저장할 폴더(없으면 web/art: 게임에 들어가는 그림)] */
const ASSETS = [
  ["floor1", floorSvg(FLOORS[0]), 1440, 810, 0.72],
  ["floor2", floorSvg(FLOORS[1]), 1440, 810, 0.72],
  ["floor3", floorSvg(FLOORS[2]), 1440, 810, 0.72],
  ["floor4", floorSvg(FLOORS[3]), 1440, 810, 0.7],
  ["menu", menuSvg(), 1920, 1080, 0.69],
  ["block", blockSvg(), 300, 300, 0.84],
  ["bumper", bumperSvg(), 300, 300, 0.84],
  ["cherry", cherrySvg(), 160, 160, 0.84],
  ["coin", coinSvg(), 128, 128, 0.84],
  ["bomb", bombSvg(), 160, 160, 0.84],
  ["chest", chestSvg(false), 260, 210, 0.84],
  ["chest-boss", chestSvg(true), 260, 210, 0.84],
  ["post", postSvg(), 128, 128, 0.84],
  ["shadow", shadowSvg(), 128, 64, 0.74],
  ["keg", kegSvg(), 144, 144, 0.84],
  ["ice", iceSvg(), 128, 128, 0.82],
  ...Object.keys(HEROES).flatMap((id) => [
    [`hero-${id}`, heroSvg(id), 176, 176, 0.84],
    [`portrait-${id}`, portraitSvg(id), 360, 270, 0.74],
  ]),
  ...["wool_giant", "moon_bubble", "rainbow_shepherd"].map((id) => [`boss-${id}`, foeSvg(id, 288, 80), 288, 288, 0.84]),
  ...["chief_jelly", "chameleon", "armored"].map((id) => [`elite-${id}`, foeSvg(id, 180, 50), 180, 180, 0.84]),
  ...["stone", "twin", "baby", "umbrella", "umbrella-broken"].map((id) => [`charm-${id}`, charmSvg(id), 160, 160, 0.84]),
  ["charm-squirt", charmSvg("squirt"), 120, 99, 0.84],
  ["altar", altarSvg(), 240, 240, 0.8],
  ["blade", bladeSvg(), 128, 128, 0.82],
  ["cotton", cottonSvg(), 96, 96, 0.84],
  ["glove", gloveSvg(), 96, 96, 0.84],
  ["drop", dropSvg(), 108, 72, 0.84],
  ["icons", iconsSvg(), 640, 1200, 0.76],
  // 게임에 넣지 않는 상점용 그림
  ["keyart", keyartSvg(), 1920, 1080, 0.92, "assets/store"],
];

/** 원화를 구워 바이트로 돌려준다. type: image/webp | image/png | image/jpeg, filter: 캔버스 필터(회색판 등) */
export async function bake(page, src, w, h, q, type = "image/webp", filter = "none") {
  const b64 = await page.evaluate(
    async ({ src, w, h, q, type, filter }) => {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const x = c.getContext("2d");
      x.filter = filter;
      x.drawImage(img, 0, 0, w, h);
      return c.toDataURL(type, q).split(",")[1];
    },
    { src, w, h, q, type, filter },
  );
  return Buffer.from(b64, "base64");
}

// 상점 이미지 도구(tools/build-store.mjs)가 같은 원화를 쓴다
export { INK, rng, n1, polar, poly, roundPoly, arc, starPts, spark, mix, lin, rad, blur, svg, GRAIN, swirl, sceneKit, sceneDefs, moonDefs, moonArt, castKit, lineup, LINEUP, LINEUP_ALL, foe, iconsSvg, ICON_ORDER, hero, HEROES, HERO_MOOD, bubbleFig };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage();
  let total = 0;
  for (const [name, src, w, h, q, dir = "web/art"] of ASSETS) {
    if (only.length && !only.includes(name)) continue;
    // 게임 그림은 용량이 빠듯해 png로 구운 뒤 따로 압축한다
    const buf = dir === "web/art" ? toWebp(await bake(page, src, w, h, 1, "image/png"), q) : await bake(page, src, w, h, q);
    mkdirSync(dir, { recursive: true });
    writeFileSync(`${dir}/${name}.webp`, buf);
    if (dir === "web/art") total += buf.length;
    console.log(`${name}.webp ${w}×${h} ${(buf.length / 1024).toFixed(1)}KB`);
  }
  await browser.close();
  console.log(`게임에 들어가는 그림 모두 ${(total / 1024).toFixed(0)}KB`);
}
