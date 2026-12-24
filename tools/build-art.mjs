// 그림 파일 만들기: 벡터 원화(SVG)를 브라우저로 구워 web/art/*.webp 로 저장한다.
//   node tools/build-art.mjs              전부 굽기
//   node tools/build-art.mjs block coin   고른 것만 굽기
// 게임은 이 파일들을 그대로 불러 쓴다 (web/art.ts). 원화를 고치면 다시 돌리고 npm run build:web.
// 같은 이름의 webp를 다른 그림(직접 그린 그림, 외주 그림)으로 바꿔 넣어도 된다: 크기 비율만 맞추면 된다.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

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
 * 묶음마다 타일 모양과 가운데 문양이 다르다: 1 사탕 퀼트(팔각+마름모), 2 벌집, 3 비스듬한 마름모 젤리. */
const FLOORS = [
  { seed: 101, kind: "quilt", tiles: ["#181e5a", "#161b52", "#1b2161", "#141949"], gem: ["#22276b", "#29215f"], grout: "#0a0d2c", disc: "#141a50", glow: "#7ee8ff", glow2: "#ff8fcf", line: "#9fd8ff" },
  { seed: 202, kind: "hex", tiles: ["#24175a", "#211551", "#291a5e", "#1e1249"], gem: ["#3a1c62", "#331e62"], grout: "#110a30", disc: "#241454", glow: "#ff8fcf", glow2: "#b78bff", line: "#ffb8e2" },
  { seed: 303, kind: "diamond", tiles: ["#0e2649", "#0d2242", "#102b4f", "#0b1e3b"], gem: ["#0f2f48", "#102a49"], grout: "#061026", disc: "#0d2747", glow: "#79ec9f", glow2: "#7ee8ff", line: "#a8f5d0" },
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
  let defs = t.tiles.map((c, i) => lin(`t${i}`, [[0, mix(c, "#ffffff", 0.07)], [0.45, c], [1, mix(c, t.grout, 0.5)]], 0.15, 0, 0.8, 1)).join("");
  defs += t.gem.map((c, i) => lin(`g${i}`, [[0, mix(c, "#ffffff", 0.1)], [1, mix(c, t.grout, 0.45)]], 0.2, 0, 0.8, 1)).join("");
  // 타일 가장자리: 왼쪽 위는 빛, 오른쪽 아래는 그늘
  defs += lin("edge", [[0, "#ffffff", 0.15], [0.4, "#ffffff", 0.03], [0.65, "#000000", 0.05], [1, "#000000", 0.26]], 0.1, 0, 0.9, 1);
  let out = "";
  const pick = (n) => Math.floor(r() * n);
  if (t.kind === "quilt") {
    const o = (h, k) => [[-h + k, -h], [h - k, -h], [h, -h + k], [h, h - k], [h - k, h], [-h + k, h], [-h, h - k], [-h, -h + k]];
    const dm = (h) => [[0, -h], [h, 0], [0, h], [-h, 0]];
    defs += `<path id="big" d="${roundPoly(o(57.5, 25), 13)}"/><path id="bigE" d="${roundPoly(o(53.5, 23), 12)}"/><path id="dia" d="${roundPoly(dm(25), 8)}"/><path id="diaE" d="${roundPoly(dm(20.5), 7)}"/>`;
    for (let j = 0; j < 9; j++)
      for (let i = 0; i < 16; i++) {
        const c = (i + j) % 2 ? pick(2) : 2 + pick(2);
        out += `<g transform="translate(${i * 120 + 60} ${j * 120 + 60})"><use href="#big" fill="url(#t${c})"/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/><path d="M-37 -34Q-35 -42 -26 -43L6 -43" fill="none" stroke="#fff" stroke-opacity="0.09" stroke-width="5" stroke-linecap="round"/><circle cx="19" cy="-43" r="2.5" fill="#fff" fill-opacity="0.08"/></g>`;
      }
    for (let j = 0; j <= 9; j++)
      for (let i = 0; i <= 16; i++)
        out += `<g transform="translate(${i * 120} ${j * 120})"><use href="#dia" fill="url(#g${(i + j) % 2})"/><use href="#diaE" fill="none" stroke="url(#edge)" stroke-width="3"/><circle cx="-6" cy="-8" r="3" fill="#fff" fill-opacity="0.13"/></g>`;
  } else if (t.kind === "hex") {
    const R = 120 / Math.sqrt(3);
    const hex = (q) => Array.from({ length: 6 }, (_, k) => polar(0, 0, q, k * 60 - 90));
    defs += `<path id="big" d="${roundPoly(hex(R - 2.5), 15)}"/><path id="bigE" d="${roundPoly(hex(R - 7), 13)}"/><path id="in" d="${roundPoly(hex(R * 0.5), 9)}"/>`;
    for (let j = -6; j <= 6; j++)
      for (let i = -9; i <= 9; i++) {
        const x = cx + i * 120 + (j % 2 ? 60 : 0);
        const y = cy + j * R * 1.5;
        const flower = (i - (j - (j & 1)) / 2 + j * 2 + 300) % 3 === 0;
        out += `<g transform="translate(${n1(x)} ${n1(y)})"><use href="#big" fill="url(#${flower ? "g" + pick(2) : "t" + pick(4)})"${flower ? ` fill-opacity="0.72"` : ""}/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/>${flower ? `<use href="#in" fill="#000" fill-opacity="0.09" stroke="url(#edge)" stroke-width="3" transform="rotate(180)"/>` : ""}<path d="M-46 -20Q-46 -28 -39 -32L-13 -47" fill="none" stroke="#fff" stroke-opacity="0.09" stroke-width="5" stroke-linecap="round"/></g>`;
      }
  } else {
    // 비스듬히 깔린 둥근 마름모 (방울과 헷갈리지 않게 둥근 타일은 쓰지 않는다). 한 줄 걸러 안쪽에 물방울 무늬
    const dm = (h) => [[0, -h], [h, 0], [0, h], [-h, 0]];
    defs += `<path id="big" d="${roundPoly(dm(77), 24)}"/><path id="bigE" d="${roundPoly(dm(71.5), 22)}"/>`;
    const drop = "M0 -25C5 -13 17 -4 17 8A17 17 0 0 1 -17 8C-17 -4 -5 -13 0 -25Z";
    for (let j = -7; j <= 7; j++)
      for (let i = -7; i <= 7; i++) {
        const x = cx + i * 160 + (j % 2 ? 80 : 0);
        const y = cy + j * 80;
        const wet = j % 2 !== 0 && (i + (j - 1) / 2) % 2 === 0;
        out += `<g transform="translate(${x} ${y})"><use href="#big" fill="url(#${wet ? "g" + pick(2) : "t" + pick(4)})"/><use href="#bigE" fill="none" stroke="url(#edge)" stroke-width="4"/>${wet ? `<path d="${drop}" fill="#000" fill-opacity="0.1" stroke="${t.line}" stroke-opacity="0.08" stroke-width="3"/><path d="M-9 9A9 9 0 0 0 -2 16" fill="none" stroke="#fff" stroke-opacity="0.1" stroke-width="3" stroke-linecap="round"/>` : ""}<path d="M-50 -6L-13 -43" fill="none" stroke="#fff" stroke-opacity="0.085" stroke-width="5" stroke-linecap="round"/><circle cx="-4" cy="-50" r="2.5" fill="#fff" fill-opacity="0.08"/></g>`;
      }
  }
  return { defs, out };
}

/** 가운데 문양: 바닥에 박아 넣은 둥근 메달. 고리·꽃잎·면이 나뉜 별 */
function floorEmblem(t, cx, cy) {
  const L = t.line;
  let o = `<circle cx="${cx}" cy="${cy}" r="236" fill="${t.grout}"/><circle cx="${cx}" cy="${cy}" r="230" fill="url(#disc)"/>`;
  // 바깥 고리: 번갈아 밝고 어두운 사탕 조각
  const n = { quilt: 20, hex: 24, diamond: 30 }[t.kind];
  for (let k = 0; k < n; k++) {
    const a0 = (k * 360) / n + 1;
    const a1 = ((k + 1) * 360) / n - 1;
    o += `<path d="${arc(cx, cy, 211, a0 + 1, a1 - 1)}" fill="none" stroke="${k % 2 ? t.glow2 : L}" stroke-opacity="${k % 2 ? 0.055 : 0.085}" stroke-width="22"/>`;
  }
  o += `<circle cx="${cx}" cy="${cy}" r="228" fill="none" stroke="${L}" stroke-opacity="0.2" stroke-width="4"/><circle cx="${cx}" cy="${cy}" r="194" fill="none" stroke="${L}" stroke-opacity="0.13" stroke-width="2.5"/>`;
  // 묶음마다 다른 안쪽 장식
  if (t.kind === "quilt") {
    // 별빛 살 열 갈래와 구슬
    for (let k = 0; k < 10; k++) {
      const a = k * 36 - 90;
      const [bx, by] = polar(cx, cy, 170, a);
      o += k % 2 ? `<path d="${poly([polar(cx, cy, 182, a), polar(cx, cy, 70, a - 9), polar(cx, cy, 70, a + 9)])}" fill="${L}" fill-opacity="0.045"/>` : "";
      o += `<circle cx="${n1(bx)}" cy="${n1(by)}" r="${k % 2 ? 4 : 7}" fill="${k % 2 ? L : t.glow2}" fill-opacity="0.15"/>`;
    }
  } else if (t.kind === "hex") {
    // 꽃잎 열 장
    for (let k = 0; k < 10; k++)
      o += `<g transform="rotate(${k * 36} ${cx} ${cy})"><path d="M${cx} ${cy - 86}C${cx - 48} ${cy - 118} ${cx - 34} ${cy - 180} ${cx} ${cy - 184}C${cx + 34} ${cy - 180} ${cx + 48} ${cy - 118} ${cx} ${cy - 86}Z" fill="${k % 2 ? t.glow2 : L}" fill-opacity="${k % 2 ? 0.045 : 0.065}" stroke="${L}" stroke-opacity="0.1" stroke-width="2.5"/></g>`;
  } else {
    // 물결 고리 두 겹
    for (const [q, w, op] of [[164, 9, 0.13], [142, 7, 0.09]]) {
      const p = Array.from({ length: 180 }, (_, k) => polar(cx, cy, q + Math.sin((k / 180) * Math.PI * 2 * 15) * w, k * 2));
      o += `<path d="${poly(p)}" fill="${L}" fill-opacity="0.025" stroke="${L}" stroke-opacity="${op}" stroke-width="3" stroke-linejoin="round"/>`;
    }
  }
  // 별: 둥근 바탕 별 위에 면 열 개 (왼쪽 위에서 빛)
  const S = starPts(cx, cy + 5, 108, 0.5);
  o += `<path d="${roundPoly(starPts(cx, cy + 5, 126, 0.53), 16)}" fill="${t.grout}" fill-opacity="0.55" stroke="${L}" stroke-opacity="0.16" stroke-width="3"/>`;
  S.forEach((p, i) => {
    const q = S[(i + 1) % 10];
    const mid = Math.atan2((p[1] + q[1]) / 2 - cy, (p[0] + q[0]) / 2 - cx);
    const lit = 0.5 + 0.5 * Math.cos(mid + (Math.PI * 3) / 4);
    const alt = i % 2 ? 0.055 : 0;
    o += `<path d="${poly([[cx, cy + 5], p, q])}" fill="${L}" fill-opacity="${(0.05 + lit * 0.06 + alt).toFixed(3)}"/>`;
  });
  o += `<path d="${arc(cx, cy, 211, 205, 246)}" fill="none" stroke="#fff" stroke-opacity="0.09" stroke-width="9" stroke-linecap="round"/>`;
  return o;
}

function floorSvg(t) {
  const W = 1920;
  const H = 1080;
  const cx = W / 2;
  const cy = H / 2;
  const r = rng(t.seed);
  const { defs, out } = floorTiles(t, r);
  // 바닥에 박힌 소용돌이 사탕 넉 점 (네 귀퉁이 쪽)
  let inlay = "";
  for (const [x, y, s] of [[480, 300, 1], [1440, 300, -1], [480, 780, -1], [1440, 780, 1]])
    inlay += `<circle cx="${x}" cy="${y}" r="54" fill="${t.grout}" fill-opacity="0.8"/><circle cx="${x}" cy="${y}" r="49" fill="url(#disc)"/>${swirl(x, y, 47, 6, 80 * s, `fill="${t.glow2}" fill-opacity="0.085"`)}<circle cx="${x}" cy="${y}" r="48" fill="none" stroke="${t.line}" stroke-opacity="0.15" stroke-width="3"/><path d="${arc(x, y, 38, 205, 250)}" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="5" stroke-linecap="round"/>`;
  // 반짝이와 설탕 가루
  let deco = "";
  for (let i = 0; i < 70; i++) deco += `<circle cx="${n1(r() * W)}" cy="${n1(r() * H)}" r="${n1(1.2 + r() * 1.8)}" fill="${r() < 0.5 ? t.glow : t.glow2}" fill-opacity="${(0.1 + r() * 0.12).toFixed(2)}"/>`;
  for (let i = 0; i < 26; i++) deco += `<path d="${spark(r() * W, r() * H, 7 + r() * 9)}" fill="#fff" fill-opacity="${(0.1 + r() * 0.12).toFixed(2)}"/>`;
  // 경기장 선: 겹테, 가운데 줄, 모서리 호
  const court = (sw) => `<rect x="54" y="54" width="${W - 108}" height="${H - 108}" rx="54"${sw}/><path d="M54 244A190 190 0 0 0 244 54M${W - 244} 54A190 190 0 0 0 ${W - 54} 244M${W - 54} ${H - 244}A190 190 0 0 0 ${W - 244} ${H - 54}M244 ${H - 54}A190 190 0 0 0 54 ${H - 244}"${sw}/><path d="M${cx} 54V${cy - 236}M${cx} ${cy + 236}V${H - 54}"${sw}/>`;
  return svg(
    W,
    H,
    `<defs>${defs}
      ${rad("disc", [[0, mix(t.disc, t.line, 0.05)], [0.7, t.disc], [1, mix(t.disc, t.grout, 0.45)]])}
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
    ${inlay}
    <g fill="none" stroke="${t.glow}" stroke-opacity="0.13" stroke-width="16" filter="url(#glow)">${court("")}<circle cx="${cx}" cy="${cy}" r="230"/></g>
    <g fill="none" stroke="${t.line}" stroke-opacity="0.17" stroke-width="5" stroke-linecap="round">${court("")}</g>
    <rect x="68" y="68" width="${W - 136}" height="${H - 136}" rx="42" fill="none" stroke="${t.line}" stroke-opacity="0.11" stroke-width="3" stroke-dasharray="1 15" stroke-linecap="round"/>
    ${floorEmblem(t, cx, cy)}
    ${deco}
    <rect width="${W}" height="${H}" fill="url(#lamp)"/>
    <rect width="${W}" height="${H}" filter="url(#grain)"/>`,
  );
}

/* ───────────── 메뉴 배경 (1920×1080): 방울 나라의 밤 ─────────────
 * 가운데(가로 480~1440)는 메뉴 패널 자리라 조용하게, 볼거리는 양옆에 둔다. */
function menuSvg() {
  const W = 1920;
  const H = 1080;
  const r = rng(11);
  let defs = "";
  let uid = 0;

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

  // 떠다니는 비눗방울: 테두리가 짙고 속이 비치는 유리알
  const bub = (x, y, q, c, op, f) => {
    const id = `bb${uid++}`;
    defs += rad(id, [[0, c, 0.1], [0.62, c, 0.2], [0.9, c, 0.55], [1, mix(c, "#ffffff", 0.45), 0.8]], 0.5, 0.5, 0.5);
    return `<g opacity="${op}"${f ? ` filter="url(#${f})"` : ""}><circle cx="${x}" cy="${y}" r="${q}" fill="url(#${id})"/><path d="${arc(x, y, q * 0.74, 200, 250)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="${n1(q * 0.13)}" stroke-linecap="round"/><circle cx="${n1(x - q * 0.3)}" cy="${n1(y + q * 0.62)}" r="${n1(q * 0.05)}" fill="#fff" fill-opacity="0.5"/><path d="${arc(x, y, q * 0.8, 25, 70)}" fill="none" stroke="#fff" stroke-opacity="0.4" stroke-width="${n1(q * 0.07)}" stroke-linecap="round"/></g>`;
  };
  const bubbles =
    [[250, 410, 74, "#ff6fb5", 0.5, "b3"], [410, 640, 40, "#42a5ff", 0.55, "b3"], [110, 640, 52, "#ffd43b", 0.38, "b5"], [1700, 610, 62, "#ff6fb5", 0.5, "b3"], [1510, 690, 34, "#3ddc84", 0.5, "b3"], [1850, 330, 38, "#ffd43b", 0.42, "b3"], [60, 230, 34, "#3ddc84", 0.42, "b5"]].map((b) => bub(...b)).join("") +
    [[640, 480, 46, "#7ee8ff", 0.16, "b8"], [860, 620, 60, "#ff8fcf", 0.14, "b8"], [1180, 560, 50, "#b78bff", 0.18, "b8"], [1330, 430, 30, "#ff5470", 0.2, "b8"], [1000, 330, 36, "#42a5ff", 0.14, "b8"]].map((b) => bub(...b)).join("");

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
  const castle = `<g opacity="0.8">${tower(214, 850, 20, 130, "#a24f9e")}${tower(394, 850, 20, 118, "#5a5cc4")}${tower(256, 850, 25, 186, "#5a5cc4")}${tower(352, 850, 24, 170, "#a24f9e")}${tower(304, 850, 33, 232, "#b85aa6")}<ellipse cx="304" cy="850" rx="190" ry="60" fill="#8c6be0" fill-opacity="0.5" filter="url(#b20)"/></g>`;

  // 솜사탕 구름: 바닥이 평평한 뭉게구름
  const cloud = (x, y, k, c, op) => `<g transform="translate(${x} ${y}) scale(${k})" opacity="${op}"><path d="M-150 30C-190 30 -190 -14 -148 -14C-146 -52 -92 -66 -70 -38C-52 -86 24 -88 40 -40C66 -62 112 -46 110 -12C160 -20 172 30 130 30Z" fill="url(#${c})"/><path d="M40 -40C66 -62 112 -46 110 -12C130 -16 144 -8 148 4M-56 -54C-34 -82 22 -80 38 -46" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="5" stroke-linecap="round"/></g>`;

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
      ${rad("moonB", [[0, "#dff7ff", 0.5], [0.5, "#8fd6ff", 0.32], [0.82, "#7fb4ff", 0.42], [1, "#e6fbff", 0.85]], 0.44, 0.42, 0.6)}
      ${lin("irP", [[0, "#ff8fcf", 0], [0.6, "#ff8fcf", 0.75], [1, "#ffd9a0", 0.7]], 0, 0, 1, 1)}
      ${lin("irC", [[0, "#9ffcff", 0.85], [0.6, "#a18bff", 0.35], [1, "#a18bff", 0]], 0, 0, 1, 1)}
      <clipPath id="mc"><circle cx="${mx}" cy="${my}" r="${mr}"/></clipPath>
      ${defs}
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
    <circle cx="${mx}" cy="${my}" r="215" fill="#8fdcff" fill-opacity="0.42" filter="url(#b46)"/>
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
    <path d="${arc(mx, my, mr - 24, 28, 62)}" fill="none" stroke="#fff" stroke-opacity="0.45" stroke-width="8" stroke-linecap="round"/>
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

function shadowSvg() {
  return svg(
    200,
    100,
    `<defs><radialGradient id="s"><stop offset="0" stop-color="#03041a" stop-opacity="0.6"/><stop offset="0.6" stop-color="#03041a" stop-opacity="0.35"/><stop offset="1" stop-color="#03041a" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="100" cy="50" rx="100" ry="50" fill="url(#s)"/>`,
  );
}

/** [이름, 원화, 저장 너비, 저장 높이, 품질] */
const ASSETS = [
  ["floor1", floorSvg(FLOORS[0]), 1920, 1080, 0.82],
  ["floor2", floorSvg(FLOORS[1]), 1920, 1080, 0.82],
  ["floor3", floorSvg(FLOORS[2]), 1920, 1080, 0.82],
  ["menu", menuSvg(), 1920, 1080, 0.85],
  ["block", blockSvg(), 300, 300, 0.9],
  ["bumper", bumperSvg(), 300, 300, 0.9],
  ["cherry", cherrySvg(), 160, 160, 0.9],
  ["coin", coinSvg(), 128, 128, 0.9],
  ["bomb", bombSvg(), 160, 160, 0.9],
  ["chest", chestSvg(false), 260, 210, 0.9],
  ["chest-boss", chestSvg(true), 260, 210, 0.9],
  ["post", postSvg(), 128, 128, 0.9],
  ["shadow", shadowSvg(), 128, 64, 0.8],
];

mkdirSync("web/art", { recursive: true });
const only = process.argv.slice(2);
const browser = await chromium.launch();
const page = await browser.newPage();
let total = 0;
for (const [name, src, w, h, q] of ASSETS) {
  if (only.length && !only.includes(name)) continue;
  const b64 = await page.evaluate(
    async ({ src, w, h, q }) => {
      const img = new Image();
      img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);
      await img.decode();
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      return c.toDataURL("image/webp", q).split(",")[1];
    },
    { src, w, h, q },
  );
  const buf = Buffer.from(b64, "base64");
  writeFileSync(`web/art/${name}.webp`, buf);
  total += buf.length;
  console.log(`${name}.webp ${w}×${h} ${(buf.length / 1024).toFixed(1)}KB`);
}
await browser.close();
console.log(`모두 ${(total / 1024).toFixed(0)}KB`);
