// 그림 파일 만들기: 벡터 원화(SVG)를 브라우저로 구워 web/art/*.webp 로 저장한다.
//   node tools/build-art.mjs
// 게임은 이 파일들을 그대로 불러 쓴다 (web/art.ts). 원화를 고치면 다시 돌리고 npm run build:web.
// 같은 이름의 webp를 다른 그림(직접 그린 그림, 외주 그림)으로 바꿔 넣어도 된다: 크기 비율만 맞추면 된다.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const { chromium } = createRequire(import.meta.url)("playwright");
const INK = "#170f3a";

/** 씨앗 고정 난수 (그림이 돌릴 때마다 같게) */
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const star4 = (cx, cy, r, inner = 0.3) => {
  let d = "";
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
    const q = k % 2 ? r * inner : r;
    d += `${k ? "L" : "M"}${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`;
  }
  return d + "Z";
};
const star5 = (cx, cy, r, inner = 0.45) => {
  let d = "";
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
    const q = k % 2 ? r * inner : r;
    d += `${k ? "L" : "M"}${(cx + Math.cos(a) * q).toFixed(1)} ${(cy + Math.sin(a) * q).toFixed(1)}`;
  }
  return d + "Z";
};
const oct = (cx, cy, r) => {
  const p = [];
  for (let k = 0; k < 8; k++) {
    const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
    p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return p;
};
const pts = (p) => p.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`;
const GRAIN = (op) => `<filter id="grain" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 ${op} 0"/></filter>`;

/* ───────────── 경기장 바닥 (1920×1080, 스테이지 묶음마다 한 장) ───────────── */
const FLOORS = [
  { a: "#151a4a", a2: "#10143c", b: "#1c2260", b2: "#161b4e", grout: "#0a0d2c", glow: "#7ee8ff", glow2: "#ff8fcf", line: "#9fd8ff" },
  { a: "#20164f", a2: "#190f40", b: "#2a1d66", b2: "#211654", grout: "#110a30", glow: "#ff8fcf", glow2: "#ffd43b", line: "#ffb8e2" },
  { a: "#0e2042", a2: "#0a1834", b: "#132a52", b2: "#0f2144", grout: "#061026", glow: "#79ec9f", glow2: "#7ee8ff", line: "#a8f5d0" },
];
function floorSvg(t, seed) {
  const W = 1920;
  const H = 1080;
  const r = rng(seed);
  const tile = (x, y, c1, c2) =>
    `<rect x="${x + 1.5}" y="${y + 1.5}" width="77" height="77" rx="13" fill="url(#${c1})"/>` +
    `<rect x="${x + 5}" y="${y + 5}" width="70" height="70" rx="10" fill="none" stroke="#fff" stroke-opacity="0.035" stroke-width="2"/>` +
    `<path d="M${x + 14} ${y + 6.5}H${x + 66}" stroke="#fff" stroke-opacity="0.07" stroke-width="2.5" stroke-linecap="round"/>` +
    `<path d="M${x + 14} ${y + 74}H${x + 66}" stroke="#000" stroke-opacity="0.16" stroke-width="2.5" stroke-linecap="round"/>`;
  let deco = "";
  // 반짝이, 색종이, 옅은 방울 테 (타일 칸마다 하나쯤, 아주 옅게)
  for (let i = 0; i < 24; i++) {
    for (let j = 0; j < 14; j++) {
      const k = r();
      const cx = i * 80 + 20 + r() * 40;
      const cy = j * 80 + 20 + r() * 40;
      if (k < 0.1) deco += `<path d="${star4(cx, cy, 5 + r() * 5)}" fill="#fff" fill-opacity="${(0.1 + r() * 0.1).toFixed(2)}"/>`;
      else if (k < 0.18) deco += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(16 + r() * 12).toFixed(1)}" fill="none" stroke="${t.glow}" stroke-opacity="0.08" stroke-width="2"/>`;
      else if (k < 0.3) deco += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${(1.5 + r() * 2).toFixed(1)}" fill="${r() < 0.5 ? t.glow : t.glow2}" fill-opacity="0.14"/>`;
    }
  }
  const cx = W / 2;
  const cy = H / 2;
  return svg(
    W,
    H,
    `<defs>
      <linearGradient id="ta" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.a}"/><stop offset="1" stop-color="${t.a2}"/></linearGradient>
      <linearGradient id="tb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${t.b}"/><stop offset="1" stop-color="${t.b2}"/></linearGradient>
      <pattern id="tiles" width="160" height="160" patternUnits="userSpaceOnUse">${tile(0, 0, "tb")}${tile(80, 0, "ta")}${tile(0, 80, "ta")}${tile(80, 80, "tb")}</pattern>
      <radialGradient id="lamp" cx="0.5" cy="0.5" r="0.62"><stop offset="0" stop-color="${t.glow}" stop-opacity="0.09"/><stop offset="0.5" stop-color="${t.glow}" stop-opacity="0.03"/><stop offset="1" stop-color="#000" stop-opacity="0.34"/></radialGradient>
      <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="70"/></filter>
      <filter id="glow" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5"/></filter>
      <linearGradient id="eT" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#03041a" stop-opacity="0.6"/><stop offset="1" stop-color="#03041a" stop-opacity="0"/></linearGradient>
      <linearGradient id="eL" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#03041a" stop-opacity="0.6"/><stop offset="1" stop-color="#03041a" stop-opacity="0"/></linearGradient>
      ${GRAIN(0.035)}
    </defs>
    <rect width="${W}" height="${H}" fill="${t.grout}"/>
    <rect width="${W}" height="${H}" fill="url(#tiles)"/>
    <g filter="url(#soft)" opacity="0.38">
      <ellipse cx="420" cy="260" rx="260" ry="170" fill="${t.glow2}" fill-opacity="0.16"/>
      <ellipse cx="1520" cy="820" rx="280" ry="180" fill="${t.glow}" fill-opacity="0.18"/>
      <ellipse cx="1480" cy="230" rx="200" ry="140" fill="${t.glow}" fill-opacity="0.10"/>
      <ellipse cx="400" cy="850" rx="220" ry="150" fill="${t.glow2}" fill-opacity="0.10"/>
    </g>
    <rect width="${W}" height="${H}" fill="url(#lamp)"/>
    <!-- 경기장 선: 가운데 원, 가운데 문양, 모서리 호, 안쪽 테 (빛 번짐 한 겹 + 선 한 겹) -->
    ${["glow", ""]
      .map(
        (f) => `<g fill="none" stroke="${t.line}" stroke-linecap="round" ${f ? `filter="url(#glow)" stroke-opacity="0.10" stroke-width="12"` : `stroke-opacity="0.13" stroke-width="4"`}>
      <rect x="56" y="56" width="${W - 112}" height="${H - 112}" rx="46"/>
      <circle cx="${cx}" cy="${cy}" r="230"/>
      <circle cx="${cx}" cy="${cy}" r="170" stroke-dasharray="2 22"/>
      <path d="M56 ${cy}H${cx - 230}M${cx + 230} ${cy}H${W - 56}" stroke-dasharray="26 22"/>
      <path d="M56 236A180 180 0 0 0 236 56M${W - 236} 56A180 180 0 0 0 ${W - 56} 236M${W - 56} ${H - 236}A180 180 0 0 0 ${W - 236} ${H - 56}M236 ${H - 56}A180 180 0 0 0 56 ${H - 236}"/>
    </g>`,
      )
      .join("")}
    <g opacity="0.16">
      <circle cx="${cx}" cy="${cy}" r="92" fill="${t.line}" fill-opacity="0.25" stroke="${t.line}" stroke-width="5"/>
      <path d="${star5(cx, cy + 4, 56)}" fill="${t.line}" stroke="${t.line}" stroke-width="8" stroke-linejoin="round"/>
      <path d="M${cx - 62} ${cy - 30}A70 70 0 0 1 ${cx - 22} ${cy - 66}" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
    </g>
    ${deco}
    <rect width="${W}" height="${H}" filter="url(#grain)"/>
    <rect width="${W}" height="90" fill="url(#eT)"/>
    <rect y="${H - 90}" width="${W}" height="90" fill="url(#eT)" transform="rotate(180 ${cx} ${H - 45})"/>
    <rect width="90" height="${H}" fill="url(#eL)"/>
    <rect x="${W - 90}" width="90" height="${H}" fill="url(#eL)" transform="rotate(180 ${W - 45} ${cy})"/>`,
  );
}

/* ───────────── 메뉴 배경 (1920×1080): 방울 나라의 밤 ───────────── */
function menuSvg() {
  const W = 1920;
  const H = 1080;
  const r = rng(11);
  let stars = "";
  for (let i = 0; i < 260; i++) {
    const x = r() * W;
    const y = r() * H * 0.8;
    const s = 0.6 + r() * 1.6;
    stars += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${s.toFixed(1)}" fill="${r() < 0.2 ? "#ffd9ef" : r() < 0.3 ? "#bdefff" : "#fff"}" fill-opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`;
  }
  for (let i = 0; i < 16; i++) stars += `<path d="${star4(r() * W, r() * H * 0.6, 6 + r() * 8, 0.22)}" fill="#fff" fill-opacity="${(0.5 + r() * 0.4).toFixed(2)}"/>`;
  let bokeh = "";
  for (let i = 0; i < 26; i++) {
    const x = r() * W;
    const y = 200 + r() * 760;
    const s = 14 + r() * 46;
    const c = ["#ff5470", "#42a5ff", "#ffd43b", "#3ddc84", "#ff8fcf", "#7ee8ff"][Math.floor(r() * 6)];
    bokeh += `<circle cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" r="${s.toFixed(0)}" fill="${c}" fill-opacity="${(0.05 + r() * 0.07).toFixed(2)}" stroke="${c}" stroke-opacity="0.14" stroke-width="2"/>`;
  }
  const hill = (y, amp, n, off, fill, rim) => {
    let d = `M-40 ${H}L-40 ${y}`;
    const step = (W + 80) / n;
    for (let i = 0; i < n; i++) {
      const x0 = -40 + i * step;
      const hgt = amp * (0.6 + (((i * 7 + off) % 5) / 5) * 0.6);
      d += `Q${(x0 + step / 2).toFixed(0)} ${(y - hgt * 2).toFixed(0)} ${(x0 + step).toFixed(0)} ${y}`;
    }
    const top = d.slice(d.indexOf("L") + 1);
    return `<path d="${d}L${W + 40} ${H}Z" fill="url(#${fill})"/><path d="M${top}" fill="none" stroke="${rim}" stroke-opacity="0.35" stroke-width="5"/>`;
  };
  const mx = 1560;
  const my = 235;
  return svg(
    W,
    H,
    `<defs>
      <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05061e"/><stop offset="0.5" stop-color="#11123f"/><stop offset="0.82" stop-color="#2b1a66"/><stop offset="1" stop-color="#4a2278"/></linearGradient>
      <filter id="neb" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="110"/></filter>
      <filter id="b8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
      <filter id="b40" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="46"/></filter>
      <radialGradient id="moon" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="#eafcff" stop-opacity="0.55"/><stop offset="0.55" stop-color="#8fe3ff" stop-opacity="0.22"/><stop offset="1" stop-color="#7ee8ff" stop-opacity="0.38"/></radialGradient>
      <linearGradient id="h1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c2478"/><stop offset="1" stop-color="#1b1756"/></linearGradient>
      <linearGradient id="h2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#221c66"/><stop offset="1" stop-color="#151146"/></linearGradient>
      <linearGradient id="h3" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#18134f"/><stop offset="1" stop-color="#0c0a30"/></linearGradient>
      ${GRAIN(0.05)}
    </defs>
    <rect width="${W}" height="${H}" fill="url(#sky)"/>
    <g filter="url(#neb)">
      <ellipse cx="380" cy="330" rx="420" ry="200" fill="#7b5cff" fill-opacity="0.30"/>
      <ellipse cx="1250" cy="520" rx="520" ry="190" fill="#ff6fb5" fill-opacity="0.20"/>
      <ellipse cx="1650" cy="200" rx="360" ry="240" fill="#42a5ff" fill-opacity="0.22"/>
      <ellipse cx="700" cy="980" rx="700" ry="200" fill="#ff8fcf" fill-opacity="0.30"/>
    </g>
    ${stars}
    <g filter="url(#b8)">${bokeh}</g>
    <circle cx="${mx}" cy="${my}" r="190" fill="#9fe9ff" fill-opacity="0.35" filter="url(#b40)"/>
    <circle cx="${mx}" cy="${my}" r="128" fill="url(#moon)" stroke="#d9f8ff" stroke-opacity="0.75" stroke-width="5"/>
    <path d="M${mx - 96} ${my - 30}A102 102 0 0 1 ${mx - 34} ${my - 96}" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="12" stroke-linecap="round"/>
    <circle cx="${mx - 104}" cy="${my + 2}" r="6" fill="#fff" fill-opacity="0.8"/>
    <path d="M${mx + 40} ${my + 96}A104 104 0 0 0 ${mx + 98} ${my + 36}" fill="none" stroke="#fff" stroke-opacity="0.3" stroke-width="7" stroke-linecap="round"/>
    ${hill(820, 70, 5, 1, "h1", "#8f7bff")}
    ${hill(900, 60, 7, 3, "h2", "#6c5ce0")}
    ${hill(985, 55, 6, 2, "h3", "#4a3fb0")}
    <rect width="${W}" height="${H}" filter="url(#grain)"/>`,
  );
}

/* ───────────── 무대 물건 (투명 배경) ───────────── */

function blockSvg() {
  const c = 150;
  const side = oct(c, c + 8, 126);
  const top = oct(c, c - 12, 100);
  const inner = oct(c, c - 12, 74);
  const facets = top.map((p, i) => `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${inner[i][0].toFixed(1)} ${inner[i][1].toFixed(1)}`).join("");
  return svg(
    300,
    300,
    `<defs>
      <linearGradient id="sd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6d72cf"/><stop offset="0.55" stop-color="#4347a0"/><stop offset="1" stop-color="#23265c"/></linearGradient>
      <linearGradient id="tp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#c9ccff"/><stop offset="0.5" stop-color="#9297ea"/><stop offset="1" stop-color="#6469c2"/></linearGradient>
      <linearGradient id="in" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#b1b5ff"/><stop offset="1" stop-color="#7a7fd8"/></linearGradient>
      <clipPath id="tc"><polygon points="${pts(top)}"/></clipPath>
    </defs>
    <polygon points="${pts(side)}" fill="url(#sd)" stroke="${INK}" stroke-width="11" stroke-linejoin="round"/>
    <path d="M${side[1][0] + 6} ${side[1][1] - 9}L${side[2][0] - 6} ${side[2][1] - 9}" stroke="#aab0ff" stroke-opacity="0.35" stroke-width="5" stroke-linecap="round"/>
    <polygon points="${pts(top)}" fill="url(#tp)" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/>
    <polygon points="${pts(inner)}" fill="url(#in)" stroke="#fff" stroke-opacity="0.28" stroke-width="3" stroke-linejoin="round"/>
    <path d="${facets}" stroke="#fff" stroke-opacity="0.2" stroke-width="3"/>
    <g clip-path="url(#tc)"><path d="M40 150L170 20L205 20L75 150Z" fill="#fff" fill-opacity="0.2"/><path d="M110 190L240 60L252 60L122 190Z" fill="#fff" fill-opacity="0.12"/></g>
    <polyline points="${pts([4, 5, 6].map((k) => oct(c, c - 12, 88)[k]))}" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="${star4(192, 96, 20, 0.24)}" fill="#fff" fill-opacity="0.92"/>
    <path d="${star4(214, 124, 8, 0.24)}" fill="#fff" fill-opacity="0.8"/>`,
  );
}

function bumperSvg() {
  const c = 150;
  let ink = "";
  let pet = "";
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const px = c + Math.cos(a) * 72;
    const py = c + Math.sin(a) * 72;
    const deg = (a * 180) / Math.PI;
    ink += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="61" fill="${INK}"/>`;
    pet += `<g transform="rotate(${deg.toFixed(1)} ${c} ${c})"><circle cx="${c + 72}" cy="${c}" r="54" fill="url(#pt)"/><ellipse cx="${c + 90}" cy="${c}" rx="24" ry="30" fill="#fff" fill-opacity="0.3"/><path d="M${c + 44} ${c}H${c + 104}" stroke="#d94c9c" stroke-opacity="0.45" stroke-width="4" stroke-linecap="round"/></g>`;
  }
  return svg(
    300,
    300,
    `<defs>
      <radialGradient id="pt" cx="0.6" cy="0.5" r="0.6"><stop offset="0" stop-color="#ffd3ec"/><stop offset="0.6" stop-color="#ff8fcf"/><stop offset="1" stop-color="#ee62b0"/></radialGradient>
      <radialGradient id="ct" cx="0.38" cy="0.32" r="0.8"><stop offset="0" stop-color="#fff8b8"/><stop offset="0.5" stop-color="#ffd43b"/><stop offset="1" stop-color="#ee9a12"/></radialGradient>
    </defs>
    ${ink}${pet}
    <circle cx="${c}" cy="${c}" r="52" fill="url(#ct)" stroke="${INK}" stroke-width="8"/>
    <circle cx="${c}" cy="${c}" r="32" fill="none" stroke="#e08a0c" stroke-opacity="0.6" stroke-width="5" stroke-dasharray="3 11" stroke-linecap="round"/>
    <path d="M${c - 36} ${c - 12}A38 38 0 0 1 ${c - 10} ${c - 37}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="8" stroke-linecap="round"/>`,
  );
}

function cherrySvg() {
  // 가운데 (100,110), 게임 단위 1 = 6.25px
  const fruit = (x, y) =>
    `<circle cx="${x}" cy="${y}" r="34" fill="url(#ch)" stroke="${INK}" stroke-width="10"/>` +
    `<path d="M${x - 20} ${y - 8}A24 24 0 0 1 ${x - 4} ${y - 22}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="7" stroke-linecap="round"/>` +
    `<path d="M${x - 14} ${y + 20}A26 26 0 0 0 ${x + 22} ${y + 12}" fill="none" stroke="#8f1238" stroke-opacity="0.5" stroke-width="6" stroke-linecap="round"/>`;
  const stem = "M70 118Q84 56 120 40M138 124Q140 70 120 40";
  return svg(
    200,
    200,
    `<defs>
      <radialGradient id="ch" cx="0.36" cy="0.32" r="0.8"><stop offset="0" stop-color="#ff9db0"/><stop offset="0.45" stop-color="#ff5470"/><stop offset="1" stop-color="#c8204c"/></radialGradient>
      <linearGradient id="lf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ff5b5"/><stop offset="1" stop-color="#22b866"/></linearGradient>
    </defs>
    <path d="${stem}" fill="none" stroke="${INK}" stroke-width="20" stroke-linecap="round"/>
    <path d="${stem}" fill="none" stroke="#3ddc84" stroke-width="9" stroke-linecap="round"/>
    <g transform="rotate(-22 150 36)"><ellipse cx="152" cy="36" rx="34" ry="17" fill="url(#lf)" stroke="${INK}" stroke-width="8"/><path d="M124 36H178" stroke="#178a4c" stroke-width="4" stroke-linecap="round"/></g>
    ${fruit(68, 138)}${fruit(138, 146)}`,
  );
}

function coinSvg() {
  const c = 100;
  return svg(
    200,
    200,
    `<defs>
      <radialGradient id="cf" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="#fffbc4"/><stop offset="0.5" stop-color="#ffd43b"/><stop offset="1" stop-color="#f2a516"/></radialGradient>
      <linearGradient id="cs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2a516"/><stop offset="1" stop-color="#c2760a"/></linearGradient>
    </defs>
    <circle cx="${c}" cy="${c + 12}" r="78" fill="#b56c08" stroke="${INK}" stroke-width="12"/>
    <circle cx="${c}" cy="${c - 2}" r="78" fill="url(#cf)" stroke="${INK}" stroke-width="12"/>
    <circle cx="${c}" cy="${c - 2}" r="56" fill="none" stroke="#e0920f" stroke-width="7"/>
    <path d="${star5(c, c + 2, 36)}" fill="url(#cs)" stroke="#c2760a" stroke-width="5" stroke-linejoin="round"/>
    <path d="M${c - 58} ${c - 18}A62 62 0 0 1 ${c - 20} ${c - 60}" fill="none" stroke="#fff" stroke-opacity="0.95" stroke-width="10" stroke-linecap="round"/>
    <circle cx="${c + 44}" cy="${c + 40}" r="5" fill="#fff" fill-opacity="0.7"/>`,
  );
}

function bombSvg() {
  // 가운데 (100,110), 몸통 반지름 70 (게임 12). 색 띠와 불꽃은 게임이 덧그린다
  return svg(
    200,
    200,
    `<defs><radialGradient id="bb" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="#6c6c96"/><stop offset="0.45" stop-color="#34344f"/><stop offset="1" stop-color="#15152a"/></radialGradient></defs>
    <path d="M134 52Q156 12 182 24" fill="none" stroke="${INK}" stroke-width="18" stroke-linecap="round"/>
    <path d="M134 52Q156 12 182 24" fill="none" stroke="#fff3d6" stroke-width="8" stroke-linecap="round" stroke-dasharray="10 7"/>
    <rect x="112" y="34" width="40" height="30" rx="8" transform="rotate(32 132 49)" fill="#55557a" stroke="${INK}" stroke-width="8"/>
    <circle cx="100" cy="112" r="70" fill="url(#bb)" stroke="${INK}" stroke-width="12"/>
    <path d="M50 96A52 52 0 0 1 84 60" fill="none" stroke="#fff" stroke-opacity="0.75" stroke-width="10" stroke-linecap="round"/>
    <path d="M70 162A56 56 0 0 0 150 142" fill="none" stroke="#8f8fd0" stroke-opacity="0.3" stroke-width="7" stroke-linecap="round"/>`,
  );
}

function chestSvg(boss) {
  // 가운데 (130,110). 반너비 s = 90px
  const body = boss ? ["#ff9fd6", "#ff6fb5", "#d9448f"] : ["#a28bff", "#7b5cff", "#5536d6"];
  const lid = boss ? ["#ffc4e6", "#ff8fcf", "#e85aa8"] : ["#c0b0ff", "#9a82ff", "#6d4ff0"];
  const band = (x) =>
    `<rect x="${x}" y="30" width="24" height="150" fill="url(#gd)" stroke="${INK}" stroke-width="6"/>` +
    `<circle cx="${x + 12}" cy="52" r="4.5" fill="#fff8c0"/><circle cx="${x + 12}" cy="160" r="4.5" fill="#c2760a"/>`;
  return svg(
    260,
    210,
    `<defs>
      <linearGradient id="bd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${body[1]}"/><stop offset="1" stop-color="${body[2]}"/></linearGradient>
      <linearGradient id="ld" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${lid[0]}"/><stop offset="0.6" stop-color="${lid[1]}"/><stop offset="1" stop-color="${lid[2]}"/></linearGradient>
      <linearGradient id="gd" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff3a0"/><stop offset="0.5" stop-color="#ffd43b"/><stop offset="1" stop-color="#e89a10"/></linearGradient>
    </defs>
    <rect x="38" y="96" width="184" height="86" rx="14" fill="url(#bd)" stroke="${INK}" stroke-width="9"/>
    <path d="M52 166H208" stroke="#000" stroke-opacity="0.18" stroke-width="8" stroke-linecap="round"/>
    <path d="M32 104V78A50 50 0 0 1 82 28H178A50 50 0 0 1 228 78V104Z" fill="url(#ld)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    <path d="M56 62A30 30 0 0 1 84 42H150" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="8" stroke-linecap="round"/>
    <path d="M32 104H228" stroke="${INK}" stroke-width="7"/>
    ${band(56)}${band(180)}
    <rect x="106" y="84" width="48" height="52" rx="10" fill="url(#gd)" stroke="${INK}" stroke-width="7"/>
    <circle cx="130" cy="104" r="7.5" fill="${INK}"/><path d="M130 106V122" stroke="${INK}" stroke-width="6" stroke-linecap="round"/>
    ${boss ? `<path d="${star5(130, 56, 22)}" fill="url(#gd)" stroke="${INK}" stroke-width="6" stroke-linejoin="round"/>` : `<circle cx="130" cy="58" r="11" fill="url(#gd)" stroke="${INK}" stroke-width="5"/>`}
    <path d="${star4(214, 36, 16, 0.24)}" fill="#fff" fill-opacity="0.95"/>`,
  );
}

function postSvg() {
  return svg(
    200,
    200,
    `<defs>
      <radialGradient id="pb" cx="0.36" cy="0.3" r="0.85"><stop offset="0" stop-color="#fffbc4"/><stop offset="0.5" stop-color="#ffd43b"/><stop offset="1" stop-color="#ee9a12"/></radialGradient>
      <clipPath id="pc"><circle cx="100" cy="100" r="76"/></clipPath>
    </defs>
    <circle cx="100" cy="100" r="78" fill="url(#pb)" stroke="${INK}" stroke-width="14"/>
    <g clip-path="url(#pc)" fill="none" stroke="#ff6fb5" stroke-opacity="0.9" stroke-width="16" stroke-linecap="round">
      <path d="M100 100Q130 80 120 40"/><path d="M100 100Q120 130 160 120"/><path d="M100 100Q70 120 80 160"/><path d="M100 100Q80 70 40 80"/>
    </g>
    <path d="M44 84A60 60 0 0 1 84 44" fill="none" stroke="#fff" stroke-opacity="0.95" stroke-width="11" stroke-linecap="round"/>`,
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
  ["floor1", floorSvg(FLOORS[0], 101), 1920, 1080, 0.82],
  ["floor2", floorSvg(FLOORS[1], 202), 1920, 1080, 0.82],
  ["floor3", floorSvg(FLOORS[2], 303), 1920, 1080, 0.82],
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
const browser = await chromium.launch();
const page = await browser.newPage();
let total = 0;
for (const [name, src, w, h, q] of ASSETS) {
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
