// 메뉴 화면의 작은 그림 (설정 줄·기록 칸·코인·자물쇠·체크). 32×32 벡터라 크게 띄워도 흐리지 않다.
// 주소는 CSS 변수 --ui-<이름>으로 넣는다: 요소는 uiIcon(), 꾸밈용 ::before는 var(--ui-lock)처럼 쓴다.
const P = (d: string, fill: string): string => `<path d="${d}" fill="${fill}"/>`;
const C = (x: number, y: number, r: number, fill: string): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>`;
const R = (x: number, y: number, w: number, h: number, r: number, fill: string): string => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
/** 외곽선 없는 윤기 */
const G = (d: string): string => `<path d="${d}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="2.2"/>`;
/** 색 선 (남색 테를 두른 선) */
const L = (d: string, c: string, w = 3): string => `<path d="${d}" fill="none" stroke-width="${w + 4}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;

/** 물결 테두리 (도장·리본) */
function seal(x: number, y: number, r: number, n: number): string {
  let d = "";
  for (let i = 0; i <= n; i++) {
    const at = (k: number, q: number): string => `${(x + Math.cos((k / n) * Math.PI * 2) * q).toFixed(1)} ${(y + Math.sin((k / n) * Math.PI * 2) * q).toFixed(1)}`;
    d += i === 0 ? `M${at(0, r * 0.9)}` : `Q${at(i - 0.5, r * 1.2)} ${at(i, r * 0.9)}`;
  }
  return `${d}z`;
}
const star = (x: number, y: number, r: number): string =>
  `<path d="M${Array.from({ length: 10 }, (_, i) => `${(x + Math.sin((i * Math.PI) / 5) * (i % 2 ? r * 0.5 : r)).toFixed(1)} ${(y - Math.cos((i * Math.PI) / 5) * (i % 2 ? r * 0.5 : r)).toFixed(1)}`).join("L")}z" fill="#fff8e7" stroke-width="1.6"/>`;
/** 주간 도장 하나: 물결 테두리 안의 짙은 동그라미와 무늬 */
const stampArt = (rim: string, core: string, mark: string): string => P(seal(16, 16, 12.6, 12), rim) + `<circle cx="16" cy="16" r="9.6" fill="${core}" stroke-width="1.6"/>${mark}` + G("M7 12.5a10 10 0 0 1 3-4");

const DRAW = {
  coin: C(16, 16, 12.5, "#ffc62e") + `<circle cx="16" cy="16" r="8.4" fill="#ffe27a" stroke="#d98a10" stroke-width="1.6"/>` + `<path d="M16 9.6l1.9 4 4.4.5-3.3 3 .9 4.3-3.9-2.2-3.9 2.2.9-4.3-3.3-3 4.4-.5z" fill="#ff9f1a" stroke="none"/>` + G("M7.4 13.5a9 9 0 0 1 4-5"),
  lock: L("M10.5 15v-4a5.5 5.5 0 0 1 11 0v4", "#c9c6f2") + R(6, 14, 20, 14, 4, "#8f8bd0") + C(16, 20, 2.2, "#170f3a") + P("M16 21v3", "none"),
  check: C(16, 16, 12.5, "#2fc98a") + `<path d="M9.8 16.4l4.4 4.4 8.2-9" fill="none" stroke-width="7"/><path d="M9.8 16.4l4.4 4.4 8.2-9" fill="none" stroke="#fff" stroke-width="3.4"/>`,
  lang: C(16, 16, 12.5, "#7ee8ff") + `<g fill="none" stroke-width="2"><ellipse cx="16" cy="16" rx="5.4" ry="12.4"/><path d="M4 12h24M4 20h24"/></g>` + G("M7 11.5a10 10 0 0 1 4-4.4"),
  sfx: P("M16 4c5.6 0 8 4 8 9 0 6 3 7.6 3 10H5c0-2.4 3-4 3-10 0-5 2.4-9 8-9z", "#ffd43b") + C(16, 26, 3, "#ff8f5a") + G("M11.4 12c0-2.6 1-4 2.8-4.6"),
  music: P("M12 7l15-3v17h-4V11l-7 1.4V24h-4z", "#ff86c8") + C(10.5, 24, 4.6, "#ff86c8") + C(21.5, 21.5, 4.6, "#ff86c8"),
  sound: P("M4 12h6l7-6v20l-7-6H4z", "#b9a4ff") + L("M21 11.5a6 6 0 0 1 0 9", "#7ee8ff", 2.6) + L("M24.5 7.5a12 12 0 0 1 0 17", "#7ee8ff", 2.6),
  size: L("M20 20l7 7", "#ff8f5a", 4) + C(13.5, 13.5, 9.5, "#bff3ff") + `<path d="M13.5 9v9M9 13.5h9" fill="none" stroke-width="3"/>`,
  color: P("M16 4a12 12 0 1 0 0 24c3 0 2.5-2.6 1.6-4-1-1.7.2-3.5 2.4-3.5h3.5c3 0 4.5-2.2 4.5-5C28 9 22.5 4 16 4z", "#fff1d6") + `<g stroke-width="1.6">${C(11, 11.5, 2.6, "#ff5a6e")}${P("M18 6.5l2.9 5h-5.8z", "#ffd43b")}${R(7.5, 16.5, 5, 5, .5, "#4aa3ff")}${P("M23 10.5l2.6 2.8-2.6 2.8-2.6-2.8z", "#3ddc84")}</g>`,
  full: R(3.5, 6, 25, 17, 3.5, "#4aa3ff") + P("M12 27.5h8M16 23v4", "none") + `<path d="M8.5 13v-2.8h3M23.5 16v2.8h-3" fill="none" stroke="#fff" stroke-width="2.6"/>`,
  fx: P("M14 3.5l2.8 8.7 8.7 2.8-8.7 2.8L14 26.5l-2.8-8.7L2.5 15l8.7-2.8z", "#ffe14d") + P("M25 20l1.3 3.7L30 25l-3.7 1.3L25 30l-1.3-3.7L20 25l3.7-1.3z", "#ff86c8"),
  aim: C(16, 16, 11, "#fff8e7") + C(16, 16, 6.6, "#ff5a6e") + C(16, 16, 2.4, "#fff8e7") + L("M16 2.5v5M16 24.5v5M2.5 16h5M24.5 16h5", "#ffd43b", 2.4),
  shake: `<g transform="rotate(-8 16 16)">${R(6.5, 9, 19, 13, 3, "#4aa3ff")}<path d="M10 14.5v-1.8h2.5" fill="none" stroke="#fff" stroke-width="2.2"/></g>` + L("M4.5 6.5l-2 3 2 3M27.5 19.5l2 3-2 3", "#ffd43b", 2.2) + L("M25 4.5l3 1.5M4 26l3 1.5", "#ff86c8", 2.2),
  guide: P("M16 3.5a9.5 9.5 0 0 1 5.5 17.2c-1 .8-1.5 1.7-1.5 2.8h-8c0-1.1-.5-2-1.5-2.8A9.5 9.5 0 0 1 16 3.5z", "#ffe27a") + R(12, 23.5, 8, 5, 2, "#b9b6ea") + G("M10.5 12.5a5.5 5.5 0 0 1 3.6-4.6"),
  key: R(2.5, 8, 27, 17, 4, "#8a86e0") + `<g stroke-width="1.5">${[6.5, 12.2, 17.9].map((x) => R(x, 11.5, 4, 4, 1, "#fff8e7")).join("")}${R(23.3, 11.5, 3, 4, 1, "#ffd43b")}${R(9, 18, 14, 3.8, 1, "#fff8e7")}</g>`,
  pad: P("M10 8.5h12c5 0 7.5 6 7.5 12 0 5.5-4.5 5.5-7 1.5h-13c-2.5 4-7 4-7-1.5 0-6 2.5-12 7.5-12z", "#ff86c8") + `<path d="M10.5 12.5v5.6M7.7 15.3h5.6" fill="none" stroke-width="2.6"/>` + `<g stroke-width="1.5">${C(21, 17, 1.9, "#7ee8ff")}${C(24.2, 13.8, 1.9, "#ffd43b")}</g>`,
  save: P("M4 13l3-7h18l3 7z", "#ffb347") + R(4, 13, 24, 14.5, 3, "#ff8f5a") + `<path d="M16 15.5v7M12.5 19.5l3.5 3.8 3.5-3.8" fill="none" stroke="#fff" stroke-width="2.8"/>`,
  clock: C(16, 16, 12.5, "#fff8e7") + `<path d="M16 9v7.5l5 2.8" fill="none"/>` + `<circle cx="16" cy="16" r="1.7" fill="#ff5a9e" stroke="none"/>`,
  trophy: L("M8.5 8H4.5c0 5 2 7 5 7.5M23.5 8h4c0 5-2 7-5 7.5", "#ffb11a", 2) + P("M8.5 4.5h15v7c0 5-3 8-7.5 8s-7.5-3-7.5-8z", "#ffd43b") + P("M14 19.5h4v4h-4z", "#ffb11a") + R(9.5, 23.5, 13, 4.5, 2, "#b07a4a") + G("M12 8v4"),
  flag: L("M8 4.5v23.5", "#fff8e7", 2.4) + P("M9 5.5c5-3 8 2.5 17 0-2 4-2 6 0 10-8 2.5-12-3-17 0z", "#ff5a9e"),
  bubble: C(16, 16, 12.5, "#ff7a8e") + C(11.8, 16, 2, "#170f3a") + C(20.2, 16, 2, "#170f3a") + C(16, 21, 1.8, "#170f3a") + G("M7.6 13a9.2 9.2 0 0 1 4.8-5"),
  burst: P("M16 2.5l3.2 6.3 6.6-2.4-1.2 7 6.4 2.9-6 3.7 2 6.9-7-1-3.6 5.6-4-5.8-6.9 1.7 1.6-6.9-5.9-3.5 6-3.3-1.5-7 7 2z", "#ffb347") + C(16, 16.5, 4.2, "#fff3b0"),
  chain: C(9, 21.5, 6, "#7ee8ff") + C(23, 21.5, 6, "#ff86c8") + C(16, 10, 6.5, "#ffd43b") + G("M12.7 9a3.6 3.6 0 0 1 2.4-2.4"),
  bank: P("M4 5.5h24v6H4z", "#8a5cff") + `<path d="M6 27l9.5-14.5L24 24" fill="none" stroke-width="6.5"/><path d="M6 27l9.5-14.5L24 24" fill="none" stroke="#7ee8ff" stroke-width="2.6"/>` + C(25, 25, 4, "#ff5a6e"),
  level: P("M16 3.5l11 11h-6.5v6h-9v-6H5z", "#3ddc84") + R(11.5, 23, 9, 5, 2, "#7ee8ff"),
  moon: P("M20.5 4A12.5 12.5 0 1 0 28 21.5 10.5 10.5 0 0 1 20.5 4z", "#ffe27a") + `<path d="M25 7l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1z" fill="#fff" stroke-width="1.4"/>`,
  cal: R(4, 6, 24, 22, 4.5, "#fff8e7") + P("M4 14v-3.5A4.5 4.5 0 0 1 8.5 6h15a4.5 4.5 0 0 1 4.5 4.5V14z", "#ff5a9e") + P("M10.5 3.5v5M21.5 3.5v5", "none") + `<path d="M10.5 21l4 3.5 7-7" fill="none" stroke="#2fb67c" stroke-width="3.4"/>`,
  skull: P("M16 4.5c7 0 11 4.5 11 10 0 3.8-2 6-4 7v3.5a2.5 2.5 0 0 1-2.5 2.5h-9A2.5 2.5 0 0 1 9 25v-3.5c-2-1-4-3.2-4-7 0-5.5 4-10 11-10z", "#ff7a6e") + `<path d="M9.5 13l5 2.5M22.5 13l-5 2.5" fill="none"/>` + C(12, 17.5, 1.8, "#170f3a") + C(20, 17.5, 1.8, "#170f3a") + P("M13 23h6", "none"),
  deco: R(4, 11, 24, 17, 3, "#b9a4ff") + P("M14 11h4v17h-4z", "#ffd43b") + P("M4 11h24v5H4z", "#d6c8ff") + P("M16 11C10 11 7 8.5 8.5 6S14 5 16 11c2-6 6-7.5 7.5-5S22 11 16 11z", "#ff86c8"),
  // 주간 도전: 리본 달린 도장 (오늘의 도전은 달력)
  weekly: P("M9 17l-4 12 5.5-1.5 3 3.5 3-11zM23 17l4 12-5.5-1.5-3 3.5-3-11z", "#ff5a9e") + P(seal(16, 13, 11.5, 10), "#8a6cff") + C(16, 13, 7, "#fff8e7") + `<path d="M12.5 13.2l2.6 2.6 4.6-5" fill="none" stroke="#2fb67c" stroke-width="3"/>`,
  // 주간 도장: 색만이 아니라 별의 수(하나·둘)와 왕관으로도 갈린다
  bronze: stampArt("#f0a870", "#b8622e", star(16, 16.4, 5.6)),
  silver: stampArt("#eef2ff", "#97a2cc", star(11.8, 16.2, 4) + star(20.2, 16.2, 4)),
  gold: stampArt("#ffe27a", "#f0a01e", `<path d="M9.5 21l-1.2-8.5 4.5 3L16 10l3.2 5.5 4.5-3L22.5 21z" fill="#fff8e7" stroke-width="1.8"/>`),
};
export type UiIcon = keyof typeof DRAW;

export function installUiIcons(): void {
  const s = document.createElement("style");
  s.textContent = `:root{${Object.entries(DRAW)
    .map(([k, body]) => `--ui-${k}:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g stroke="#170f3a" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`)}")`)
    .join(";")}}`;
  document.head.append(s);
}

export function uiIcon(k: UiIcon): HTMLElement {
  const i = document.createElement("i");
  i.className = "ui";
  i.setAttribute("aria-hidden", "true");
  i.style.setProperty("--i", `var(--ui-${k})`);
  return i;
}
