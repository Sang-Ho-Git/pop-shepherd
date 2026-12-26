// 상점 이미지 만들기: 로고, 스팀 캡슐, 라이브러리 이미지, 앱 아이콘, 업적 아이콘 → assets/store/
//   node tools/build-store.mjs                  전부 굽기
//   node tools/build-store.mjs logo capsule     이름이 이 글자로 시작하는 것만 굽기
// 게임 빌드에는 들어가지 않는다. 등장인물과 풍경 원화는 tools/build-art.mjs의 것을 같이 쓴다.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { INK, arc, bake, blur, bubbleFig, castKit, foe, GRAIN, hero, HEROES, HERO_MOOD, ICON_ORDER, iconsSvg, lin, lineup, mix, moonArt, moonDefs, n1, polar, poly, rad, rng, roundPoly, sceneDefs, sceneKit, spark, starPts, svg } from "./build-art.mjs";

import { LATIN } from "./logo-latin.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
/** --en: 영어 제목(임시 "Pop Club")이 들어간 로고·캡슐만 assets/store/en/에 따로 굽는다 */
const EN = process.argv.includes("--en");
const OUT = EN ? "assets/store/en" : "assets/store";

/* ───────────── 로고 ─────────────
 * 글자 모양은 게임 제목과 같은 Jua(SIL OFL 1.1, web/fonts.css에 들어 있는 것)의 윤곽선이다. 글자마다 가운데가 (0, 0), 높이 약 160.
 * 외곽선·입체 옆면·윤기·방울 장식을 얹는다. */
const GLYPH = {
  pang: "M-71.2 49.8Q-71.2 40.8 -65.9 34.8Q-60.6 28.8 -51.6 25.3Q-42.6 21.8 -30.4 20.4Q-18.2 19 -4.4 19Q9.4 19 21.6 20Q33.8 21 42.8 24.3Q51.8 27.6 57.1 33.6Q62.4 39.6 62.4 49.8Q62.4 59.8 57.1 65.8Q51.8 71.8 42.8 75.1Q33.8 78.4 21.6 79.5Q9.4 80.6 -4.4 80.6Q-18.2 80.6 -30.4 79.5Q-42.6 78.4 -51.6 75.1Q-60.6 71.8 -65.9 65.8Q-71.2 59.8 -71.2 49.8ZM-67.2 4Q-71.2 4 -75.6 2.8Q-80 1.6 -81.6 -2.4Q-82.6 -5.2 -82.3 -9.2Q-82 -13.2 -79.6 -15.2Q-78.2 -16.6 -76.2 -16.8Q-74.2 -17 -72.4 -17Q-71 -17 -69.7 -16.9Q-68.4 -16.8 -67 -16.8Q-66.2 -16.8 -65.7 -16.8Q-65.2 -16.8 -65.2 -17.8Q-64.8 -20 -65 -22.1Q-65.2 -24.2 -65.2 -26.4V-37Q-65.2 -39.2 -65.1 -41.5Q-65 -43.8 -65 -46Q-65 -46.2 -65 -47.1Q-65 -48 -65 -48.9Q-65 -49.8 -65 -50.6Q-65 -51.4 -65 -51.4Q-66.6 -51.4 -68.1 -51.5Q-69.6 -51.6 -71.2 -51.8Q-75 -52.2 -77.4 -53.9Q-79.8 -55.6 -80.6 -59.6Q-81 -61.6 -81 -63.7Q-81 -65.8 -80 -67.8Q-78.4 -70.8 -74.8 -71.8Q-72.2 -72.8 -69.6 -72.5Q-67 -72.2 -64.4 -72.4Q-61 -72.6 -57.9 -72.7Q-54.8 -72.8 -51.4 -72.8Q-47.6 -73 -43.9 -73Q-40.2 -73 -36.2 -73H-2.8Q-0 -73 2.7 -72.7Q5.4 -72.4 8 -71.4Q12.4 -70 14 -65.4Q15.4 -62.4 14.8 -59.3Q14.2 -56.2 11.4 -54.4Q7.8 -52 3.5 -52.2Q-0.8 -52.4 -4.8 -52Q-4.6 -49.4 -4.5 -44.8Q-4.4 -40.2 -4.2 -35.2Q-4 -30.2 -3.9 -25.4Q-3.8 -20.6 -3.8 -17.4Q-1.8 -17.4 0.6 -17.5Q3 -17.6 5.3 -17.5Q7.6 -17.4 9.7 -16.9Q11.8 -16.4 13.6 -15Q16.4 -12.8 16.4 -8.2Q16.4 -3.6 14.2 -0.6Q12.4 1.6 10.1 2.5Q7.8 3.4 5.3 3.8Q2.8 4.2 0.2 4.1Q-2.4 4 -4.8 4ZM58.8 -62.6Q58.8 -62.8 58.8 -60.2Q58.8 -57.6 58.8 -54.1Q58.8 -50.6 58.8 -47.2Q58.8 -43.8 58.8 -42.4Q59.6 -42.4 61.8 -42.3Q64 -42.2 66.4 -42.1Q68.8 -42 71 -41.8Q73.2 -41.6 74.2 -41.4Q78.2 -40.6 79.8 -39.1Q81.4 -37.6 81.8 -35.4Q82.4 -33.2 82.4 -30.3Q82.4 -27.4 81.2 -25.4Q78.8 -21.4 74 -20.9Q69.2 -20.4 63.4 -20.2H58.8V-4.4Q58.6 -2.2 58.2 0.1Q57.8 2.4 56.6 4.6Q55.4 7 53.2 8.6Q50.4 10.6 46.6 10.6Q43.2 10.6 41 9.2Q39 8 37.8 6.2Q36.6 4.4 35.9 2.7Q35.2 1 35 -0.3Q34.8 -1.6 34.8 -1.6V-65.2Q34.6 -66 35 -69.6Q35.4 -73.2 36.6 -75.6Q38.6 -79.8 44.6 -80.4Q52 -81.4 55.6 -77.4Q56.8 -75.8 57.3 -74.3Q57.8 -72.8 58.2 -71.2Q58.8 -69.2 58.9 -67Q59 -64.8 58.8 -62.6ZM35.4 49.8Q35.4 46.4 31.8 44.4Q28.2 42.4 22.5 41.4Q16.8 40.4 9.7 40.1Q2.6 39.8 -4.4 39.8Q-11.4 39.8 -18.3 40.1Q-25.2 40.4 -30.7 41.4Q-36.2 42.4 -39.6 44.4Q-43 46.4 -43 49.8Q-43 52.8 -39.6 54.8Q-36.2 56.8 -30.7 57.8Q-25.2 58.8 -18.3 59.2Q-11.4 59.6 -4.4 59.6Q2.6 59.6 9.7 59.6Q16.8 59.6 22.5 58.8Q28.2 58 31.8 55.9Q35.4 53.8 35.4 49.8ZM-25.8 -19.2Q-25.6 -20.4 -25.7 -21.7Q-25.8 -23 -25.6 -24.2V-36.6Q-25.6 -39.4 -25.6 -42.1Q-25.6 -44.8 -25.8 -47.6Q-25.8 -49 -26.1 -50Q-26.4 -51 -27.8 -51.6Q-29 -52 -30.4 -52Q-31.8 -52 -33.2 -52Q-35 -52 -36.8 -52Q-38.6 -52 -40.2 -51.8Q-41 -51.6 -41.6 -51.7Q-42.2 -51.8 -42.8 -51.4Q-44.4 -50.6 -44.6 -49Q-44.8 -47.4 -44.4 -46Q-44.2 -44.4 -44.3 -42.7Q-44.4 -41 -44.4 -39.4V-22.4Q-44.4 -21.2 -44.5 -19.9Q-44.6 -18.6 -43.6 -17.6Q-42.6 -16.6 -41.2 -17Q-38.8 -17 -36.4 -16.9Q-34 -16.8 -31.6 -17.2Q-30.6 -17.2 -29.7 -17.1Q-28.8 -17 -27.8 -17.2Q-26.6 -17.4 -26.2 -17.7Q-25.8 -18 -25.8 -19.2Z",
  keul: "M-59.4 -14.9Q-57.8 -15.1 -55.8 -15.2Q-53.8 -15.3 -51.6 -15.3H-46.6H-2.6H8.6Q13.6 -15.3 19.8 -15.4Q26 -15.5 32.4 -15.5Q31.4 -18.1 31.6 -20.7Q31.8 -23.3 32 -27.3H-50.6Q-50.8 -27.3 -53.6 -28.8Q-56.4 -30.3 -57.8 -32.5Q-59.2 -34.9 -59.2 -37.9Q-59.2 -40.7 -57.8 -42.9Q-56.4 -44.7 -54.9 -45.1Q-53.4 -45.5 -51.8 -45.9Q-51.4 -45.9 -51.1 -46Q-50.8 -46.1 -50.4 -46.1Q-47 -46.5 -43.6 -46.7Q-41.8 -46.7 -37.3 -46.8Q-32.8 -46.9 -26.9 -47Q-21 -47.1 -14.5 -47.1Q-8 -47.1 -2 -47.2Q4 -47.3 8.6 -47.3Q13.2 -47.3 15.4 -47.3Q19.4 -47.3 23.6 -47.2Q27.8 -47.1 32 -47.1Q32 -50.5 32 -53.7Q32 -56.9 31.8 -60.1Q22.8 -60.9 12.7 -61.1Q2.6 -61.3 -7.4 -61.2Q-17.4 -61.1 -27 -61Q-36.6 -60.9 -45 -61.5Q-47.8 -61.7 -50.6 -61.7Q-53.4 -61.7 -55.7 -62.6Q-58 -63.5 -59.5 -65.9Q-61 -68.3 -60.8 -73.1Q-60.6 -76.9 -57.4 -78.8Q-54.2 -80.7 -50.8 -81.7Q-46.6 -82.7 -42.6 -82.6Q-38.6 -82.5 -34.4 -82.7H19.8Q21 -82.7 22.3 -82.8Q23.6 -82.9 24.8 -82.7H37.4Q39.4 -82.7 41.1 -82.7Q42.8 -82.7 44.6 -82.5Q45.6 -82.5 46.5 -82.5Q47.4 -82.5 48.2 -82.1L50 -81.5Q54 -79.9 56.2 -76.9Q58 -74.5 58.5 -71.5Q59 -68.5 59 -65.7Q59 -61.7 59.1 -56.8Q59.2 -51.9 59.3 -46.8Q59.4 -41.7 59.4 -36.7Q59.4 -31.7 59.2 -27.9Q58.8 -24.1 59 -21.2Q59.2 -18.3 58 -15.1Q60.8 -15.1 63.7 -14.8Q66.6 -14.5 69.4 -13.5Q72.2 -12.5 73.9 -10.1Q75.6 -7.7 75.6 -4.7Q75.6 0.3 71.6 3.7Q68.4 6.5 63.8 6.9Q59.2 7.3 55.2 6.9H-59.6Q-59.8 6.9 -61.4 6.9Q-63 6.9 -65.1 6.5Q-67.2 6.1 -69.5 5.3Q-71.8 4.5 -73.2 2.9Q-75.6 0.5 -75.6 -3.9Q-75.6 -8.1 -73 -10.7Q-70.4 -13.3 -67.6 -13.8Q-64.8 -14.3 -61.8 -14.7Q-61.2 -14.7 -60.6 -14.8Q-60 -14.9 -59.4 -14.9ZM58.4 65.3Q61.6 65.7 64 66.9Q66.4 68.1 67.4 71.3Q69.8 78.5 62.2 81.5Q59.8 82.5 57.4 82.7Q55 82.9 52.8 82.9H-40.2Q-44.2 82.9 -48.5 82.8Q-52.8 82.7 -57.2 82.5Q-61.4 82.3 -64.2 79.5Q-67 76.7 -67.4 72.1L-68 58.1Q-68.2 55.9 -68 52.9Q-67.8 49.9 -66 47.9Q-63.2 44.9 -58.5 44.1Q-53.8 43.3 -49.4 43.3Q-46.6 43.3 -40.1 43.3Q-33.6 43.3 -22.4 43.4Q-11.2 43.5 5.3 43.5Q21.8 43.5 44.6 43.5V36.3H-53.8Q-55.8 36.3 -57.4 36.3Q-59 36.3 -60.6 35.9Q-62.4 35.5 -63.8 35.1Q-65.2 34.7 -66.2 33.1Q-69 28.9 -67.6 24.5Q-67 22.9 -65.8 22Q-64.6 21.1 -63 20.5Q-61.4 19.9 -59.9 19.7Q-58.4 19.5 -57.2 19.3Q-54.2 18.7 -51 18.7Q-48 18.7 -44.6 18.7Q-41.2 18.7 -36.3 18.7Q-31.4 18.7 -24.6 18.8Q-17.8 18.9 -7.9 18.9Q2 18.9 15.3 18.9Q28.6 18.9 46.6 18.9Q56.8 18.9 62.2 22Q67.6 25.1 67.6 32.1V46.3Q67.6 49.1 66.3 51.8Q65 54.5 61.8 56.3Q59.2 57.9 56.6 58Q54 58.1 51.4 58.1H-43.4V65.3Z",
  reop: "M44.5 79.8Q42.7 80.2 36.4 80.3Q30.1 80.4 21.5 80.4Q12.9 80.4 3.1 80.3Q-6.7 80.2 -15.3 80.1Q-23.9 80 -30.1 80Q-36.3 80 -37.9 80Q-41.9 80 -46.3 79.4Q-50.7 78.8 -54.1 76.2Q-56.3 74.4 -57.6 71.7Q-58.9 69 -59.5 66.4Q-60.1 63.8 -60.3 61.8Q-60.5 59.8 -60.5 59.6V43.6Q-60.5 40.6 -60.5 37.7Q-60.5 34.8 -60.4 32.4Q-60.3 30 -60.3 28.5Q-60.3 27 -60.3 26.8Q-60.3 24 -59.3 21.5Q-58.3 19 -55.5 17.8Q-54.1 17.2 -52.4 17Q-50.7 16.8 -49.1 16.6Q-45.7 16.4 -42.2 17.7Q-38.7 19 -37.9 23V30.2Q-37.5 33.2 -36.5 33.1Q-35.5 33 -33.1 33.2H47.9V26Q48.1 22.4 49.5 19.9Q50.9 17.4 54.5 16.8Q57.3 16.2 61.5 16.4Q65.7 16.6 67.9 18.6Q69.9 20.4 69.9 22.9Q69.9 25.4 69.9 27.8Q69.5 37 69.9 46.7Q70.3 56.4 69.3 65.6Q69.1 68.4 68.3 70.3Q67.5 72.2 65.9 74.4Q64.3 76.8 61.6 77.8Q58.9 78.8 55.9 79.2Q52.9 79.6 49.9 79.6Q46.9 79.6 44.5 79.8ZM11.5 8Q9.1 9 6.6 9.3Q4.1 9.6 1.5 9.6H-41.7Q-46.1 9.6 -50.7 9.6Q-55.3 9.6 -59.9 9.2Q-64.3 9 -67.1 6Q-69.9 3 -70.3 -2Q-70.5 -3.8 -70.6 -7.2Q-70.7 -10.6 -70.8 -14.2Q-70.9 -17.8 -70.9 -21Q-70.9 -24.2 -70.9 -25.8V-27.8Q-71.1 -30 -70.9 -32.6Q-70.7 -35.2 -68.9 -37.4Q-66.1 -40.8 -61.2 -41.5Q-56.3 -42.2 -51.7 -42.2H-6.5V-54H-46.5Q-47.7 -54 -48.9 -53.9Q-50.1 -53.8 -51.3 -53.8Q-52.5 -53.6 -53.8 -53.6Q-55.1 -53.6 -56.5 -53.6Q-60.5 -53.6 -63.5 -54.2Q-66.9 -55 -69.1 -58.6Q-70.5 -61 -70.9 -63.9Q-71.3 -66.8 -70.5 -69.4Q-69.5 -72.8 -65.9 -74.5Q-62.3 -76.2 -59.9 -76.6Q-56.9 -77.2 -53.3 -77.2H-49.7Q-48.7 -77.2 -47.7 -77.1Q-46.7 -77 -45.7 -77H-5.1Q5.3 -77 11 -72.8Q16.7 -68.6 16.7 -61V-39.6Q16.7 -36.6 15.4 -32.2Q14.1 -27.8 10.9 -25.8Q8.3 -24.2 5.6 -23.9Q2.9 -23.6 0.1 -23.8H-46.1V-10.6H-0.5Q1.5 -10.6 3.5 -10.6Q5.5 -10.6 7.5 -10.4Q10.9 -10.2 13.2 -8Q15.5 -5.8 16.5 -2.8Q18.9 5 11.5 8ZM42.3 -20.6Q36.5 -21 31.9 -21.3Q27.3 -21.6 24.7 -25.6Q23.5 -27.6 23.5 -30.6Q23.5 -33.6 23.9 -35.8Q24.5 -38 26.1 -39.5Q27.7 -41 31.7 -42Q32.5 -42.2 34.7 -42.3Q36.9 -42.4 39.4 -42.6Q41.9 -42.8 44.1 -42.9Q46.3 -43 47.1 -43V-62.2Q46.9 -64.4 47 -66.6Q47.1 -68.8 47.7 -71Q48.1 -72.6 48.5 -74Q48.9 -75.4 50.3 -77Q51.9 -79 54.8 -79.8Q57.7 -80.6 61.1 -80.2Q67.5 -79.2 69.3 -75.2Q70.5 -72.8 70.8 -69.3Q71.1 -65.8 71.1 -65V-1.6H70.9Q70.9 -1.4 70.7 -0.2Q70.5 1 69.9 2.7Q69.3 4.4 68.1 6.2Q66.9 8 64.9 9.2Q62.1 10.8 59.3 10.8Q55.9 10.8 52.7 8.6Q50.3 7 49.3 4.6Q48.1 2.4 47.7 0.2Q47.3 -2 47.1 -4.2V-20.6ZM-26.1 51.2Q-27.9 51.2 -30 51.1Q-32.1 51 -33.7 51.3Q-35.3 51.6 -36.4 52.5Q-37.5 53.4 -37.5 55.2Q-37.5 57.4 -37.3 58.4Q-36.3 61.8 -34.2 61.9Q-32.1 62 -29.5 61.8Q-23.9 61.8 -17.3 61.9Q-10.7 62 -4.7 62.2Q-4.1 62.2 -0.8 62.2Q2.5 62.2 7.2 62.1Q11.9 62 17.4 62Q22.9 62 27.6 61.9Q32.3 61.8 35.6 61.8Q38.9 61.8 39.5 61.8Q40.5 61.8 41.9 62Q43.3 62.2 44.5 62Q45.7 61.8 46.5 61Q47.3 60.2 47.3 58.6Q47.3 57 47.5 55.8Q47.7 54.6 46.5 53.2Q45.1 51.6 43.2 51.4Q41.3 51.2 39.3 51.4Q39.1 51.4 34.1 51.4Q29.1 51.4 21.9 51.4Q14.7 51.4 6.3 51.3Q-2.1 51.2 -9.2 51.2Q-16.3 51.2 -21.2 51.2Q-26.1 51.2 -26.1 51.2Z",
};
/** 로고 (가운데 0, 0). 폭 약 640, 높이 약 270. deco=false면 작은 장식을 뺀다 (아주 작은 캡슐용) */
const LOGO = { w: 640, h: 272 };
/** 영어 로고의 글자 배치: 낱말 사이를 띄우고 색 셋을 돌려 칠한다. 폭은 한글 로고(약 560)에 맞춘다 */
function latinLetters() {
  const colors = [
    { c: ["#ffd6ee", "#ff7ac3", "#e2409a"], side: "#8a1c66" },
    { c: ["#fffbd0", "#ffe14d", "#ffab1f"], side: "#a85208" },
    { c: ["#dcfaff", "#7ee8ff", "#35a4e8"], side: "#1a4f9c" },
  ];
  const word = "Pop Club";
  const gap = 12;
  const space = 46;
  const widths = [...word].map((ch) => (ch === " " ? space : LATIN[ch].w + gap));
  const total = widths.reduce((a, b) => a + b, 0);
  const k = 600 / total;
  let at = -total / 2;
  let n = 0;
  return [...word].flatMap((ch, i) => {
    const x = (at + widths[i] / 2) * k;
    at += widths[i];
    if (ch === " ") return [];
    const col = colors[n % 3];
    const rot = n % 2 ? 4 : -5;
    n++;
    return [{ g: `en${i}`, d: LATIN[ch].d, x, y: n % 2 ? 4 : -2, rot, k: k * 1.04, ...col }];
  });
}
function logoArt(deco = true) {
  const hangul = [
    { g: "pang", x: -196, y: 4, rot: -7, k: 1.16, c: ["#ffd6ee", "#ff7ac3", "#e2409a"], side: "#8a1c66" },
    { g: "keul", x: 0, y: -2, rot: 4, k: 1.16, c: ["#fffbd0", "#ffe14d", "#ffab1f"], side: "#a85208" },
    { g: "reop", x: 192, y: 4, rot: -4, k: 1.16, c: ["#dcfaff", "#7ee8ff", "#35a4e8"], side: "#1a4f9c" },
  ];
  const L = EN ? latinLetters() : hangul.map((l) => ({ ...l, d: GLYPH[l.g] }));
  const put = (l, dy, attrs) => `<g transform="translate(${l.x} ${l.y + dy}) rotate(${l.rot}) scale(${l.k})"><path d="${l.d}" stroke-linejoin="round" ${attrs}/></g>`;
  let s = "<defs>";
  for (const l of L) s += lin(`lg-${l.g}`, [[0, l.c[0]], [0.42, l.c[1]], [1, l.c[2]]]) + `<clipPath id="lc-${l.g}"><path d="${l.d}"/></clipPath>`;
  s += "</defs>";
  // 바깥 남색 덩어리 → 옆면(색이 있는 입체) → 남색 테 → 글자
  s += L.map((l) => put(l, 15, `fill="${INK}" stroke="${INK}" stroke-width="40"`)).join("") + L.map((l) => put(l, 0, `fill="${INK}" stroke="${INK}" stroke-width="40"`)).join("");
  s += L.map((l) => put(l, 10, `fill="${l.side}" stroke="${l.side}" stroke-width="3"`)).join("");
  // 획 사이 틈이 메워지면 글자가 안 읽힌다: 밝은 테는 글자 안쪽에만 두른다
  s += L.map((l) => put(l, 0, `fill="url(#lg-${l.g})" stroke="${INK}" stroke-width="5" paint-order="stroke"`)).join("");
  s += L.map((l) => put(l, 0, `clip-path="url(#lc-${l.g})" fill="none" stroke="${mix(l.c[0], "#ffffff", 0.5)}" stroke-width="6"`)).join("");
  // 윤기: 글자 윗부분의 밝은 물결
  s += L.map((l) => `<g transform="translate(${l.x} ${l.y}) rotate(${l.rot}) scale(${l.k})"><g clip-path="url(#lc-${l.g})"><path d="M-100 -100H100V-34Q50 -52 0 -36T-100 -30Z" fill="#fff" fill-opacity="0.36"/></g></g>`).join("");
  if (deco) {
    const b = (x, y, q, c, key, look) => `<g transform="translate(${x} ${y}) scale(${q / 100})">${bubbleFig(c, `lg${key}`, look, 13)}</g>`;
    s += b(-300, -84, 30, "blue", 1, [0.7, 0.5]) + b(302, 92, 32, "red", 2, [-0.7, -0.5]) + b(98, -112, 23, "green", 3, [-0.4, 0.8]);
    s += [[-98, -122, 19], [296, -100, 23], [-296, 100, 17]].map(([x, y, q]) => `<path d="${spark(x, y, q)}" fill="#fff" stroke="${INK}" stroke-width="13" stroke-linejoin="round" paint-order="stroke"/>`).join("");
  }
  return s;
}
const logoSvg = (w, h) => svg(w, h, `<g transform="translate(${w / 2} ${h / 2 - 2}) scale(${Math.min(w / (LOGO.w + 60), h / (LOGO.h + 34))})">${logoArt()}</g>`);

/* ───────────── 장면 ─────────────
 * 세로를 늘 1080으로 놓고 가로만 비율대로 늘린 화면에서 구도를 잡는다. 크기마다 주인공·로고·달·방울 자리를 따로 준다. */
/**
 * o.moon [x, y, 배율], o.logo [x, y, 폭], o.cast [[id, x, y, 배율, 기울기, 뒤집기]] (뒤에서 앞으로), o.balls / o.front [x, y, 반지름, 색, 기울기, 흐림],
 * o.boss [종류, 몸 색, x, y, 배율], o.pops [x, y, 크기, 색], o.castle [x, 배율], o.ground 앞 언덕 꼭대기 높이,
 * o.dim 전체를 어둡게 덮는 정도, o.grain 0이면 고운 결을 빼서 png 용량을 줄인다
 */
function scene(W, H, o) {
  const VW = Math.round((W / H) * 1080);
  const VH = 1080;
  const r = rng(o.seed ?? 77);
  const kit = sceneKit(r, VW, VH);
  const { dome, lolly, tower, cloud, bub } = kit;
  const look = o.look ?? [VW / 2, 640];
  const { ball, pop, fig } = castKit(look);
  let stars = "";
  for (let i = 0; i < (VW * 420) / 1920; i++) stars += `<circle cx="${n1(r() * VW)}" cy="${n1(r() * 720)}" r="${n1(0.8 + r() * r() * 2.4)}" fill="${["#ffffff", "#ffffff", "#ffd9ef", "#bdefff", "#fff0b8"][Math.floor(r() * 5)]}" fill-opacity="${(0.3 + r() * 0.65).toFixed(2)}"/>`;
  for (let i = 0; i < VW / 190; i++) stars += `<path d="${spark((i + 0.2 + r() * 0.6) * 190, 40 + r() * 380, 10 + r() * 9)}" fill="#fff" fill-opacity="0.9"/>`;
  // 언덕: 폭에 맞춰 이어 놓는다
  const row = (base, h, step, cols, decos) => {
    let s = "";
    const n = Math.ceil(VW / step) + 1;
    for (let i = 0; i < n; i++) s += dome(Math.round(i * step - step * 0.1), base, Math.round(step * 0.66), Math.round(h * (0.72 + ((i * 37) % 10) / 22)), cols[i % cols.length], decos[i % decos.length]);
    return s;
  };
  const castle = (o.castle ?? []).map(([x, k]) => `<g transform="translate(${x} ${860 - 850 * k}) scale(${k}) translate(-304 0)">${tower(188, 850, 20, 120, "#d25fa8")}${tower(410, 850, 20, 112, "#6f78e8")}${tower(242, 850, 26, 200, "#6f78e8")}${tower(364, 850, 25, 178, "#d25fa8")}${tower(304, 850, 36, 262, "#ec6fb4")}</g>`).join("");
  const back = row(870, 150, 430, ["#7a4fc4", "#6a48b8", "#8254c8"], ["dot", "", "stripe"]);
  const candy = (o.lolly ?? []).map((a) => lolly(...a)).join("");
  const stage = dome(o.groundX ?? VW / 2, 1080, Math.max(VW * 0.62, 900), 1080 - (o.ground ?? 850), "#6a3fb8", "sprinkle");
  const clouds = (o.clouds ?? []).map(([x, y, k, c = "cl1", op = 0.7]) => cloud(x, y, k, c, op)).join("");
  const soap = (o.soap ?? []).map(([x, y, q, c]) => bub(x, y, q, c, 0.75, "b3")).join("");
  const cast = (o.cast ?? []).map(([id, x, y, k, rot = 0, flip = 1]) => fig(id, x, y, k, HERO_MOOD[id], rot, flip)).join("");
  // 보스 한 마리 [종류, 몸 색, x, y, 배율]: 주인공들 뒤에서 내려다본다
  const boss = o.boss ? foeAt(...o.boss) : "";
  const balls = (o.balls ?? []).map((a) => ball(a)).join("");
  const front = (o.front ?? []).map((a) => ball(a)).join("");
  const pops = (o.pops ?? []).map((a) => pop(...a)).join("");
  // 로고 뒤의 어둠은 주인공보다 뒤에 깐다 (얼굴이 어두워지지 않게)
  const logoShade = o.logo ? `<ellipse cx="${o.logo[0]}" cy="${o.logo[1]}" rx="${o.logo[2] * 0.56}" ry="${o.logo[2] * 0.25}" fill="#0d0a40" fill-opacity="0.42" filter="url(#b46)"/>` : "";
  const logo = o.logo ? `<g transform="translate(${o.logo[0]} ${o.logo[1]}) scale(${o.logo[2] / LOGO.w})">${logoArt(o.deco ?? true)}</g>` : "";
  const [mx, my, mk] = o.moon;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${VW} ${VH}">
    <rect width="${VW}" height="${VH}" fill="url(#sky)"/>
    <g filter="url(#neb)"><ellipse cx="${VW * 0.14}" cy="380" rx="${VW * 0.22}" ry="240" fill="#ff6fb5" fill-opacity="0.34"/><ellipse cx="${VW * 0.86}" cy="420" rx="${VW * 0.22}" ry="240" fill="#ff6fb5" fill-opacity="0.32"/><ellipse cx="${mx}" cy="${my}" rx="560" ry="330" fill="#42a5ff" fill-opacity="0.4"/><ellipse cx="${VW / 2}" cy="820" rx="${VW * 0.55}" ry="150" fill="#ff8fcf" fill-opacity="0.4"/></g>
    ${stars}<g transform="translate(${mx} ${my}) scale(${mk})">${moonArt(0, 0, 156)}</g>
    ${clouds}${soap}${castle}${back}<ellipse cx="${VW / 2}" cy="830" rx="${VW * 0.6}" ry="70" fill="#e07ad8" fill-opacity="0.35" filter="url(#b20)"/>
    ${candy}${pops}${stage}<ellipse cx="${o.groundX ?? VW / 2}" cy="820" rx="620" ry="200" fill="#bfeaff" fill-opacity="0.28" filter="url(#b46)"/>
    ${logoShade}${balls}${boss}${cast}${front}${logo}
    <defs>${sceneDefs()}${kit.defs()}${GRAIN(0.025)}</defs>
    ${o.dim ? `<rect width="${VW}" height="${VH}" fill="#0b0a30" fill-opacity="${o.dim}"/>` : ""}${o.grain === 0 ? "" : `<rect width="${VW}" height="${VH}" filter="url(#grain)"/>`}</svg>`;
}

/* 크기마다의 구도 (가로는 세로 1080 기준 좌표) */
const header = () =>
  // 2311×1080
  scene(920, 430, {
    moon: [1155, 330, 2.3], logo: [1155, 262, 1160], ground: 720,
    cast: lineup(1155, 136, [702, 0.9], [884, 1.03]),
    balls: [[150, 520, 70, "b", -10], [300, 330, 56, "y", 10], [2150, 500, 72, "r", 10], [2010, 310, 56, "g", -10]],
    front: [[118, 930, 118, "r", -8], [2194, 930, 120, "b", 8]],
    clouds: [[330, 560, 1.4], [1980, 560, 1.4]], castle: [[640, 1.3], [1690, 1.2]],
  });
const LAYOUT = {
  // 상점
  capsule_header: { w: 920, h: 430, src: header },
  capsule_small: {
    w: 462, h: 174, // 2868×1080. 로고가 거의 가득
    src: () => scene(462, 174, { moon: [1434, 520, 3.2], logo: [1434, 520, 2230], deco: false, ground: 900, balls: [[175, 300, 150, "b", -10], [190, 830, 175, "r", 8], [2690, 260, 150, "g", 10], [2680, 820, 178, "y", -8]] }),
  },
  capsule_main: {
    w: 1232, h: 706, // 1885×1080
    src: () =>
      scene(1232, 706, {
        moon: [942, 330, 2.1], logo: [942, 260, 1060], ground: 740,
        cast: lineup(942, 107, [690, 0.77], [858, 0.9]),
        balls: [[210, 742, 58, "r", -12], [100, 812, 70, "r", 10], [1684, 742, 58, "b", 10], [1790, 812, 70, "b", -8], [180, 500, 44, "g", -8], [250, 430, 36, "g", 8], [1700, 480, 46, "y", 8], [1630, 410, 36, "y", -8]],
        front: [[290, 984, 76, "g", 9], [736, 1038, 42, "b", -8], [1150, 1040, 44, "y", 8], [1560, 1030, 50, "r", -8], [70, 1020, 130, "b", 10, "b3"], [1846, 1030, 124, "y", -10, "b3"]],
        pops: [[1740, 190, 86, "b"], [140, 220, 78, "r"]], clouds: [[440, 540, 1.3], [1450, 540, 1.3]], castle: [[330, 1.2], [1560, 1.05]],
        lolly: [[60, 640, 50, "#ffd43b", -7], [1830, 620, 54, "#ff6fb5", 7]],
      }),
  },
  capsule_vertical: {
    w: 748, h: 896, // 902×1080
    src: () =>
      scene(748, 896, {
        moon: [451, 300, 2.15], logo: [451, 216, 800], ground: 800,
        cast: [["spark", 172, 592, 0.92, -5], ["twinkle", 738, 594, 0.92, 4], ["olly", 262, 878, 1.2, -3], ["boomer", 634, 884, 1.16, 3]],
        boss: ["moon_bubble", "#42a5ff", 452, 520, 0.68],
        balls: [[66, 470, 44, "y", -10], [842, 452, 46, "g", 10]],
        front: [[58, 1012, 82, "b", 10], [846, 1010, 86, "r", -8], [438, 1046, 48, "y", 6]],
        clouds: [[130, 520, 0.9], [780, 520, 0.9]], castle: [[454, 1.05]],
      }),
  },
  // 라이브러리
  library_capsule: {
    w: 600, h: 900, // 720×1080
    src: () =>
      scene(600, 900, {
        moon: [360, 300, 1.95], logo: [360, 190, 650], ground: 790,
        cast: [["cue", 152, 556, 0.8, -7, -1], ["prank", 574, 560, 0.8, 4], ["olly", 208, 848, 1.08, -3], ["shepherd", 510, 850, 1.1, 3]],
        boss: ["moon_bubble", "#42a5ff", 360, 492, 0.56],
        balls: [[56, 420, 38, "y", -10], [668, 404, 40, "g", 10], [54, 690, 36, "g", 8], [676, 690, 36, "b", -8]],
        front: [[60, 1006, 80, "b", 10], [664, 1004, 82, "r", -8], [246, 1040, 46, "g", 6], [450, 1036, 50, "y", -6]],
        clouds: [[80, 480, 0.8], [650, 480, 0.8]], castle: [[362, 0.95]],
      }),
  },
  library_header: { w: 920, h: 430, src: header },
  library_hero: {
    // 3344×1080. 글자 없음, png. 창 크기가 바뀌어도 안 잘리는 안전 영역은 가운데 1720×760px (여기 좌표로 x 923~2421, y 209~871):
    // 주인공 열넷을 모두 그 안에 둔다. 스팀이 로고를 얹는 왼쪽 아래와 위 가운데는 비교적 비워 둔다
    w: 3840, h: 1240, type: "png",
    src: () =>
      scene(3840, 1240, {
        moon: [1672, 270, 1.6], ground: 640, look: [1672, 620], grain: 0,
        cast: lineup(1672, 102, [560, 0.77], [730, 0.89]),
        balls: [[900, 640, 50, "r", -12], [800, 720, 58, "r", 10], [2450, 640, 52, "b", 10], [2560, 716, 62, "b", -8], [2500, 850, 52, "g", -10], [2700, 590, 42, "g", 8], [2780, 650, 38, "g", -8], [2900, 760, 60, "y", 8], [620, 520, 38, "b", 8], [545, 465, 32, "b", -8], [2400, 380, 38, "r", 14], [950, 360, 38, "y", -14], [3130, 830, 66, "r", -8]],
        front: [[1330, 930, 56, "g", 9], [2010, 936, 58, "y", 8], [2330, 940, 74, "r", -8], [2760, 940, 88, "b", 8], [3250, 1000, 130, "y", -10, "b3"]],
        pops: [[2690, 260, 92, "b"], [760, 240, 80, "r"]],
        clouds: [[1160, 440, 1.3], [2200, 440, 1.3], [300, 540, 1.4, "cl2"], [3060, 500, 1.5, "cl2"], [700, 620, 1.1]],
        castle: [[400, 1.35], [2900, 1.2]], soap: [[1180, 200, 40, "#7ee8ff"], [2150, 210, 44, "#ff8fcf"], [300, 280, 34, "#ff8fcf"], [3120, 310, 36, "#7ee8ff"]],
        lolly: [[110, 640, 56, "#ffd43b", -7], [2640, 640, 42, "#42a5ff", -5], [3240, 610, 58, "#ff6fb5", 7]],
      }),
  },
  // 상점 페이지 배경: 가운데에 상점 글이 올라가므로 어둡고 잔잔하게. 볼거리는 양옆에만, 글자 없음
  page_background: {
    w: 1438, h: 810, // 1917×1080
    src: () =>
      scene(1438, 810, {
        moon: [1700, 200, 0.95], ground: 868, look: [958, 600], dim: 0.58,
        balls: [[120, 700, 46, "b", -10], [70, 780, 40, "g", 8], [1800, 720, 48, "r", 10], [1860, 800, 40, "y", -8]],
        clouds: [[150, 560, 1], [1760, 560, 1.1], [1500, 330, 0.7, "cl2"]], castle: [[250, 1]],
        soap: [[210, 330, 50, "#ff8fcf"], [90, 480, 34, "#7ee8ff"], [1820, 440, 44, "#ff8fcf"], [1650, 560, 28, "#7ee8ff"]],
        lolly: [[1690, 720, 40, "#ff6fb5", 5]],
      }),
  },
};
/** 앱 아이콘: 몽글 얼굴을 크게 (작게 줄어도 알아보게) */
const appIconSvg = () =>
  svg(
    184,
    184,
    `<defs>${lin("ab", [[0, "#5a6cf0"], [1, "#4a1f8c"]])}${rad("ah", [[0, "#bfeaff", 0.85], [1, "#7ee8ff", 0]])}</defs><rect width="184" height="184" fill="url(#ab)"/><circle cx="92" cy="86" r="100" fill="url(#ah)"/>
    <path d="${spark(24, 30, 13)}${spark(163, 150, 11)}" fill="#fff"/><g transform="translate(90 121) scale(0.6)">${hero("olly", { w: 9, face: "calm", fine: true, key: "app" })}</g>`,
  );

/* ───────────── 업적 아이콘 (256×256) ─────────────
 * 이름은 게임이 부르는 업적 ID와 같다 (web/main.ts의 desktop.achieve): WIN_RUN, WIN_HARD, UNLOCK_<캐릭터>.
 * 그 밖의 업적은 FEATS에 있다 (목록은 docs/achievements.md).
 * 몽글(olly)은 처음부터 열려 있어 해금 업적이 없다. 미달성(_locked)은 같은 그림을 어두운 회색으로 굽는다. */
const badge = (top, bottom, rim, body) =>
  svg(
    256,
    256,
    `<defs>${lin("bg", [[0, top], [1, bottom]])}${rad("ha", [[0, "#ffffff", 0.7], [0.55, rim, 0.3], [1, rim, 0]])}${lin("gd", [[0, "#fff6b0"], [0.45, "#ffd43b"], [1, "#d9820f"]], 0.2, 0, 0.8, 1)}${blur("b6", 6)}${blur("b8", 3)}${blur("b20", 9)}${lin("up", [[0, "#d8ffe4"], [0.45, "#4fe396"], [1, "#159a63"]])}${lin("cr", [[0, "#fff6b0"], [0.45, "#ffd43b"], [1, "#e0820f"]])}</defs>
    <rect width="256" height="256" fill="url(#bg)"/>${Array.from({ length: 12 }, (_, k) => `<path d="${poly([[128, 128], polar(128, 128, 200, k * 30 - 7), polar(128, 128, 200, k * 30 + 7)])}" fill="#fff" fill-opacity="0.08"/>`).join("")}
    <circle cx="128" cy="124" r="122" fill="url(#ha)"/>${body}
    <path d="M-10 -10H266V266H-10ZM34 9A25 25 0 0 0 9 34V222A25 25 0 0 0 34 247H222A25 25 0 0 0 247 222V34A25 25 0 0 0 222 9Z" fill="${INK}" fill-rule="evenodd"/><rect x="11" y="11" width="234" height="234" rx="23" fill="none" stroke="${rim}" stroke-width="6"/>`,
  );
/** 우승컵: 앞면에 별, 양쪽 손잡이. 컵 안에 방울 한 마리가 담겨 있다. extra는 방울 뒤에 그릴 것(뿔) */
const trophy = (color, extra) => {
  const ink = `stroke="${INK}" stroke-width="8" stroke-linejoin="round" stroke-linecap="round"`;
  const handles = "M76 106C44 102 44 152 88 154M180 106C212 102 212 152 168 154";
  return `<path d="${handles}" fill="none" stroke="${INK}" stroke-width="27" stroke-linecap="round"/><path d="${handles}" fill="none" stroke="#ffc52b" stroke-width="12" stroke-linecap="round"/>
    <g transform="translate(128 78) scale(0.48)">${extra}${bubbleFig(color, "tr", [0, 0.2], 14)}</g>
    <path d="M70 96H186C186 142 168 170 140 176V190H116V176C88 170 70 142 70 96Z" fill="url(#gd)" ${ink}/><path d="M62 92H194V108H62Z" fill="#ffe27a" ${ink}/><path d="M94 188H162V204H94Z" fill="url(#gd)" ${ink}/><path d="M80 202H176V222H80Z" fill="#6a45ea" ${ink}/>
    <path d="${roundPoly(starPts(128, 141, 25, 0.52), 3)}" fill="#fffbe0" stroke="#b8640a" stroke-width="5" stroke-linejoin="round"/><path d="M84 120Q86 142 98 156" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="8" stroke-linecap="round"/>`;
};
const sparks = (list) => `<path d="${list.map((a) => spark(...a)).join("")}" fill="#fff"/>`;
const winRun = () => badge("#4a6cf0", "#3a1f8c", "#7ee8ff", trophy("red", "") + sparks([[48, 62, 19], [210, 74, 15], [214, 190, 12]]));
/** 불꽃 (가운데 (x, y), f = -1이면 좌우로 뒤집는다) */
const flame = (x, y, k, f = 1) => `<g transform="translate(${x} ${y}) scale(${k * f} ${k})"><path d="M2 -43C6 -24 34 -14 34 12C34 30 20 41 0 41S-34 30 -34 12C-34 -2 -24 -10 -20 -22C-14 -18 -10 -14 -9 -8C-2 -16 4 -28 2 -43Z" fill="#ff7a2c" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M2 -6C6 6 17 10 17 22C17 32 9 36 0 36S-17 32 -17 22C-17 12 -4 8 2 -6Z" fill="#fff0a0"/></g>`;
const winHard = () => {
  // 하드: 뿔 달린 방울과 타오르는 불꽃
  const horns = `<path d="M-76 -58L-108 -118L-34 -92ZM76 -58L108 -118L34 -92Z" fill="#fff6e0" stroke="${INK}" stroke-width="15" stroke-linejoin="round"/>`;
  return badge("#c8324a", "#3c0f4c", "#ff9d5c", `${flame(46, 176, 1.05)}${flame(210, 176, 1.05, -1)}${flame(72, 206, 0.7, -1)}${flame(184, 206, 0.7)}${trophy("blue", horns)}<path d="M99 56L121 65M157 56L135 65" stroke="${INK}" stroke-width="8" stroke-linecap="round"/>`);
};
const unlock = (id) => {
  const { tint, bg } = HEROES[id];
  const [x, y] = { shepherd: [116, 142], cue: [124, 146], pale: [120, 150], frost: [120, 154], boomer: [132, 152], breeze: [126, 146], spark: [120, 156], sprout: [122, 154], yoyo: [118, 154], twinkle: [132, 154], prank: [126, 156], gulp: [120, 160], echo: [118, 158], stack: [128, 160] }[id];
  return badge(mix(bg[0], tint, 0.25), bg[1], tint, `<ellipse cx="128" cy="${y + 72}" rx="78" ry="11" fill="#0b0830" fill-opacity="0.5" filter="url(#b6)"/><g transform="translate(${x} ${y}) scale(${{ boomer: 0.64, breeze: 0.64, spark: 0.63, sprout: 0.62, yoyo: 0.63, twinkle: 0.61, prank: 0.61, gulp: 0.58, echo: 0.61, stack: 0.6 }[id] ?? 0.68})">${hero(id, { w: 9, face: HERO_MOOD[id], fine: true, key: "ac" })}</g>${sparks([[44, 52, 14], [214, id === "shepherd" ? 60 : 204, 12]])}`);
};
/** 금 고리 사슬 한 마디. deg는 누운 방향 */
const link = (x, y, deg, k = 1) => `<g transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(deg)}) scale(${k})"><rect x="-21" y="-12" width="42" height="24" rx="12" fill="none" stroke="${INK}" stroke-width="19"/><rect x="-21" y="-12" width="42" height="24" rx="12" fill="none" stroke="#ffc52b" stroke-width="9"/><path d="M-12 -14H8" stroke="#fff3b0" stroke-width="4" stroke-linecap="round"/></g>`;
/** 왕관 (가운데 0, 0, 폭 약 84) */
const crown = `<path d="M-36 28L-42 -22L-18 -4L0 -36L18 -4L42 -22L36 28Q0 38 -36 28Z" fill="url(#cr)" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M-30 17Q0 25 30 17" fill="none" stroke="#b8640a" stroke-width="5" stroke-linecap="round"/>${[[-41, -23, "#ff5470"], [0, -36, "#7ee8ff"], [41, -23, "#3ddc84"]].map(([x, y, c]) => `<circle cx="${x}" cy="${y}" r="6.500" fill="${c}" stroke="${INK}" stroke-width="4.500"/>`).join("")}<path d="M-29 -5L-27 8" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`;
const goldStar = (x, y, q, w = 7) => `<path d="${roundPoly(starPts(x, y, q, 0.52), q * 0.1)}" fill="url(#cr)" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round" paint-order="stroke"/><path d="M${n1(x - q * 0.36)} ${n1(y - q * 0.18)}L${n1(x - q * 0.12)} ${n1(y - q * 0.24)}L${n1(x)} ${n1(y - q * 0.5)}" fill="none" stroke="#fff" stroke-opacity="0.9" stroke-width="${n1(q * 0.13)}" stroke-linecap="round" stroke-linejoin="round"/>`;
/** 게임 아이콘 시트의 한 칸을 (x, y)에 크기 s로 */
const SHEET = iconsSvg();
const iconAt = (id, x, y, s) => {
  const k = ICON_ORDER.indexOf(id);
  return SHEET.replace(/^<svg [^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" x="${x}" y="${y}" width="${s}" height="${s}" viewBox="${(k % 8) * 96} ${Math.floor(k / 8) * 96} 96 96">`);
};
/** 보스·엘리트 한 마리: 색 몸통 위에 게임과 같은 장식 */
const foeAt = (id, color, x, y, k) => `<g transform="translate(${x} ${y}) scale(${k})"><defs>${rad(`fo${id}`, [[0, mix(color, "#ffffff", 0.65)], [0.45, color], [1, mix(color, INK, 0.38)]], 0.36, 0.31, 0.76)}</defs><circle r="100" fill="url(#fo${id})" stroke="${INK}" stroke-width="11"/>${foe(id, 10)}</g>`;
const bub = (c, x, y, q, key, look = [0, 0]) => `<g transform="translate(${x} ${y}) scale(${q / 100})">${bubbleFig(c, key, look, 13)}</g>`;
const KIT = castKit([128, 128]);
const friends = (step, back, front) => lineup(128, step, back, front).map(([id, x, y, s, rot, flip]) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s * flip} ${s})">${hero(id, { w: 12, face: HERO_MOOD[id], key: "fr" })}</g>`).join("");

/** 고리 둘 달린 벽걸이 달력. inside는 종이 위에 그릴 것 (종이는 y 108~212) */
const calendar = (inside) => `<defs>${lin("cp", [[0, "#ffffff"], [1, "#ffe9c4"]])}${lin("ch", [[0, "#ff8aa0"], [1, "#d82a55"]])}</defs><rect x="36" y="58" width="184" height="162" rx="24" fill="url(#cp)" stroke="${INK}" stroke-width="10"/><path d="M36 104V82A24 24 0 0 1 60 58H196A24 24 0 0 1 220 82V104Z" fill="url(#ch)" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M56 78Q58 72 66 71H100" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="8" stroke-linecap="round"/>${[84, 172].map((x) => `<path d="M${x} 42V76" stroke="${INK}" stroke-width="24" stroke-linecap="round"/><path d="M${x} 42V76" stroke="#dfe6ff" stroke-width="10" stroke-linecap="round"/>`).join("")}${inside}`;

/** 주간 도장 (web/ui-icons.ts의 동·은·금과 같은 무늬: 별 하나 / 별 둘 / 왕관). q는 반지름 */
const STAMP = { bronze: ["#f7bc88", "#b8622e"], silver: ["#f4f7ff", "#8f9bc8"], gold: ["#ffe88a", "#f0a01e"] };
const stampAt = (kind, x, y, q, rot = 0, w = 7) => {
  const [rim, core] = STAMP[kind];
  const n = 12;
  let d = `M${polar(0, 0, q * 0.92, 0).map(n1)}`;
  for (let i = 1; i <= n; i++) d += `Q${polar(0, 0, q * 1.2, ((i - 0.5) / n) * 360).map(n1)} ${polar(0, 0, q * 0.92, (i / n) * 360).map(n1)}`;
  const pale = (sx, r) => `<path d="${roundPoly(starPts(sx, q * 0.03, r, 0.52), r * 0.08)}" fill="#fff8e7" stroke="${INK}" stroke-width="${n1(w * 0.6)}" stroke-linejoin="round" paint-order="stroke"/>`;
  const mark = kind === "bronze" ? pale(0, q * 0.42) : kind === "silver" ? pale(-q * 0.29, q * 0.3) + pale(q * 0.29, q * 0.3) : `<path d="M${-q * 0.4} ${q * 0.3}L${-q * 0.48} ${-q * 0.24}L${-q * 0.17} 0L0 ${-q * 0.4}L${q * 0.17} 0L${q * 0.48} ${-q * 0.24}L${q * 0.4} ${q * 0.3}Z" fill="#fff8e7" stroke="${INK}" stroke-width="${n1(w * 0.75)}" stroke-linejoin="round"/>`;
  return `<g transform="translate(${x} ${y}) rotate(${rot})"><path d="${d}Z" fill="${rim}" stroke="${INK}" stroke-width="${w}" stroke-linejoin="round"/><circle r="${n1(q * 0.7)}" fill="${core}" stroke="${INK}" stroke-width="${n1(w * 0.6)}"/>${mark}<path d="${arc(0, 0, q * 0.83, 205, 250)}" fill="none" stroke="#fff" stroke-width="${n1(q * 0.1)}" stroke-linecap="round"/></g>`;
};
/** 달력의 빈 날 */
const days = (list) => list.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#e3c9a4"/>`).join("");
const FEATS = {
  // 셋이 사슬로 이어져 차례로 터진다: 둘은 이미 팡, 마지막 하나는 깜짝
  CHAIN_6: () => badge("#ff7a9c", "#5a1f8c", "#ffd0e4", `${KIT.pop(66, 186, 34, "y")}${KIT.pop(130, 127, 37, "b")}${bub("red", 196, 68, 36, "c6", [-0.7, 0.7])}${link(98, 157, -43, 0.82)}${link(163, 98, -43, 0.82)}`),
  CHAIN_12: () => badge("#ffb340", "#8c2a5a", "#fff0a0", `${Array.from({ length: 10 }, (_, k) => link(...polar(128, 128, 88, k * 36), k * 36 + 90, 0.98)).join("")}${KIT.pop(128, 128, 54, "r")}`),
  LEVEL_40: () => badge("#3fc0c8", "#1f3a8c", "#b8fff0", `<path d="M38 214V176H78V214ZM178 214V150H218V214Z" fill="#7ee8ff" fill-opacity="0.55" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M128 84L196 154H158V218H98V154H60Z" fill="url(#up)" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M84 146L126 102M110 166V204" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="8" stroke-linecap="round"/>${goldStar(128, 62, 37)}${sparks([[52, 88, 14], [206, 96, 13]])}`),
  NO_HIT_STAGE: () => badge("#5aa0ff", "#2c2a8c", "#c8f4ff", `<g transform="translate(125 148) scale(0.5)">${hero("olly", { w: 11, face: "serene", key: "nh" })}</g><circle cx="128" cy="130" r="94" fill="#bfefff" fill-opacity="0.2" stroke="${INK}" stroke-width="15"/><circle cx="128" cy="130" r="94" fill="none" stroke="#dffaff" stroke-width="7"/><path d="${arc(128, 130, 78, 196, 244)}" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round"/><path d="${arc(128, 130, 78, 256, 261)}" fill="none" stroke="#fff" stroke-width="11" stroke-linecap="round"/><path d="${arc(128, 130, 80, 30, 62)}" fill="none" stroke="#fff" stroke-opacity="0.6" stroke-width="7" stroke-linecap="round"/>${sparks([[208, 56, 21], [46, 204, 15]])}`),
  // 작은 무기 칸이 빛나며 큰 금테 칸으로
  FIRST_EVOLVE: () => badge("#8a6cff", "#2f1a7c", "#ffe88a", `<circle cx="152" cy="116" r="86" fill="#fff3b0" fill-opacity="0.6" filter="url(#b20)"/>${iconAt("kick", 28, 154, 70)}<rect x="96" y="62" width="124" height="124" rx="31" fill="none" stroke="${INK}" stroke-width="19"/><rect x="96" y="62" width="124" height="124" rx="31" fill="#ffd43b" stroke="#ffd43b" stroke-width="8"/>${iconAt("kick", 94, 60, 128)}${goldStar(208, 66, 31)}${sparks([[74, 62, 17], [200, 214, 14]])}`),
  FIRST_BOSS: () => badge("#ff9ac8", "#6a2a7c", "#ffe0f2", `${foeAt("wool_giant", "#ff5470", 116, 156, 0.62)}<g transform="translate(196 62) rotate(24) scale(0.82)">${crown}</g><path d="M150 52L136 40M160 88L142 92" stroke="#fff" stroke-width="7" stroke-linecap="round"/>${sparks([[48, 56, 16]])}`),
  MISSION_3: () => badge("#ffa04a", "#8c2438", "#ffe2a8", `<circle cx="128" cy="130" r="92" fill="#fff" stroke="${INK}" stroke-width="10"/><circle cx="128" cy="130" r="70" fill="#ff5470"/><circle cx="128" cy="130" r="46" fill="#fff"/><circle cx="128" cy="130" r="23" fill="#ff5470"/><path d="${arc(128, 130, 81, 200, 245)}" fill="none" stroke="#ffd6de" stroke-width="7" stroke-linecap="round"/>${goldStar(128, 82, 34)}${goldStar(82, 158, 34)}${goldStar(174, 158, 34)}`),
  POP_50000: () => badge("#4ac0a0", "#1f3a7c", "#d0fff0", `${[[56, 202, "blue"], [104, 204, "yellow"], [152, 204, "red"], [200, 202, "green"], [80, 162, "red"], [128, 164, "green"], [176, 162, "blue"], [104, 124, "yellow"], [152, 124, "red"]].map(([x, y, c], i) => bub(c, x, y, 27, `p5${i}`, [0, -0.6])).join("")}${KIT.pop(128, 74, 36, "y")}${[[44, 130, "#ff5470", 30], [212, 126, "#ffd43b", -40], [62, 92, "#42a5ff", 50], [198, 84, "#3ddc84", -30]].map(([x, y, c, a]) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="7" transform="rotate(${a} ${x} ${y})" fill="${c}" stroke="${INK}" stroke-width="5"/>`).join("")}`),
  ELITE_100: () => badge("#6a80f0", "#3a1f6c", "#ffe27a", `<path d="M150 104V30" stroke="${INK}" stroke-width="19" stroke-linecap="round"/><path d="M150 104V30" stroke="#fff3d6" stroke-width="7" stroke-linecap="round"/><path d="M154 30C174 18 192 42 216 30V74C192 86 174 62 154 74Z" fill="#8ff5dc" stroke="${INK}" stroke-width="8" stroke-linejoin="round"/>${[[174, 49, 11.5], [199, 60, 8.5], [198, 42, 5]].map(([x, y, q]) => `<circle cx="${x}" cy="${y}" r="${q}" fill="#ff86c8" stroke="${INK}" stroke-width="3.5"/><circle cx="${n1(x - q * 0.32)}" cy="${n1(y - q * 0.36)}" r="${n1(q * 0.27)}" fill="#fff"/>`).join("")}${foeAt("chief_jelly", "#42a5ff", 118, 164, 0.66)}${sparks([[52, 66, 17]])}`),
  ALL_EVOLVE: () => badge("#ff8a6a", "#5a1a6c", "#ffe88a", `<path d="M128 78Q80 48 28 66V200Q80 184 128 212Q176 184 228 200V66Q176 48 128 78Z" fill="#8a4a28" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M128 76Q84 52 38 66V188Q84 174 128 200Q172 174 218 188V66Q172 52 128 76Z" fill="#fff6e0"/><path d="M128 78V200" stroke="#c9a77a" stroke-width="6"/>${["lasso", "herd_dog", "whirlwind", "firework_keg"].map((id, i) => iconAt(id, i < 2 ? 54 : 144, 68 + (i % 2) * 56, 56)).join("")}${goldStar(128, 48, 27)}${sparks([[38, 44, 14], [218, 42, 14]])}`),
  META_FULL: () => badge("#7ad080", "#1f4a7c", "#f0ffa8", `<path d="M112 222L118 150H138L144 222Z" fill="#a8683c" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M128 52C152 52 164 68 162 84C188 82 208 100 202 124C222 140 210 172 180 170C166 188 142 184 128 172C114 184 90 188 76 170C46 172 34 140 54 124C48 100 68 82 94 84C92 68 104 52 128 52Z" fill="url(#up)" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/>${[[94, 112], [162, 112], [128, 104], [72, 146], [184, 146], [109, 148], [147, 148]].map(([x, y]) => goldStar(x, y, 17, 5)).join("")}${goldStar(128, 50, 31)}${sparks([[46, 76, 15], [212, 70, 15]])}`),
  ALL_WIN: () => badge("#5a7cf8", "#4a1f8c", "#ffd43b", `${friends(13.8, [114, 0.205], [180, 0.225])}${sparks([[128, 32, 11]])}`),
  ALL_HARD_WIN: () => badge("#e0453a", "#3c0f4c", "#ffb04a", `${flame(98, 58, 0.74)}${flame(158, 58, 0.74, -1)}${flame(128, 50, 0.8)}<g transform="translate(128 66) scale(0.78)">${crown}</g>${friends(13.8, [148, 0.19], [204, 0.21])}`),
  // 끝없는 밤: 20스테이지는 잠들지 않는 초승달, 25스테이지는 언덕 위로 뜨는 해
  ENDLESS_20: () => badge("#4a3fb8", "#140f46", "#c8b8ff", `<circle cx="120" cy="134" r="84" fill="#ffe27a" fill-opacity="0.35" filter="url(#b20)"/><path d="M150 46C96 46 52 88 52 140C52 192 96 226 146 222C178 220 202 204 214 182C164 196 112 170 112 122C112 88 126 62 150 46Z" fill="#ffe27a" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><circle cx="84" cy="138" r="14" fill="#fff" stroke="${INK}" stroke-width="6"/><circle cx="87" cy="140" r="6" fill="${INK}"/><path d="M84 176Q96 186 110 182" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/>${goldStar(180, 76, 27)}${goldStar(196, 132, 17)}${sparks([[52, 56, 15], [214, 46, 12], [160, 128, 9]])}`),
  ENDLESS_25: () => badge("#ff9a6a", "#5a2a8c", "#fff0a0", `<circle cx="128" cy="150" r="90" fill="#fff3b0" fill-opacity="0.55" filter="url(#b20)"/>${[-72, -36, 0, 36, 72].map((a) => `<path d="M128 82V44" transform="rotate(${a} 128 152)" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path d="M128 82V44" transform="rotate(${a} 128 152)" stroke="#ffe27a" stroke-width="7" stroke-linecap="round"/>`).join("")}<circle cx="128" cy="158" r="62" fill="#ffd43b" stroke="${INK}" stroke-width="10"/><path d="M100 148Q108 138 116 148M140 148Q148 138 156 148M112 166Q128 182 144 166" fill="none" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M20 214Q70 160 128 196Q186 160 236 214V236H20Z" fill="#4ac0a0" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>${sparks([[44, 56, 16], [212, 70, 13]])}`),
  // 오늘의 장난: 셋이면 웃는 가면, 모두면 방울 달린 광대 모자
  // 가면 뒤에 숨은 장난: 끈 달린 웃는 가면
  PRANK_3: () => badge("#ff7ab8", "#4a1a6c", "#ffe0f0", `<defs>${rad("mk", [[0, "#ffffff"], [0.55, "#fff3da"], [1, "#e6b98c"]], 0.36, 0.28, 0.85)}${lin("lp", [[0, "#ff8aa0"], [1, "#c81f50"]])}</defs><path d="M52 98C20 100 24 140 36 158M204 98C236 100 232 140 220 158" fill="none" stroke="${INK}" stroke-width="21" stroke-linecap="round"/><path d="M52 98C20 100 24 140 36 158M204 98C236 100 232 140 220 158" fill="none" stroke="#7ee8ff" stroke-width="8" stroke-linecap="round"/>
    <path d="M46 72Q128 42 210 72C216 150 188 198 128 218C68 198 40 150 46 72Z" fill="url(#mk)" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M62 88Q90 74 122 71" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/>
    <ellipse cx="74" cy="140" rx="17" ry="12" fill="#ff86a8" fill-opacity="0.8"/><ellipse cx="182" cy="140" rx="17" ry="12" fill="#ff86a8" fill-opacity="0.8"/><path d="M72 118Q90 94 110 118M146 118Q166 94 184 118" fill="none" stroke="${INK}" stroke-width="11" stroke-linecap="round"/>
    <path d="M86 146Q128 160 170 146Q166 194 128 196Q90 194 86 146Z" fill="url(#lp)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M93 151Q128 162 163 151L161 162Q128 172 95 162Z" fill="#fff"/><path d="M106 184Q128 168 150 184Q128 196 106 184Z" fill="#ff9ab4"/>${goldStar(204, 64, 25)}${sparks([[42, 44, 15]])}`),
  // 방울 달린 광대 모자를 쓴 방울
  PRANK_ALL: () => badge("#8a5cf0", "#1c1050", "#ffd43b", `<defs>${lin("jr", [[0, "#ff9aa8"], [0.5, "#ff4a68"], [1, "#b81b46"]], 0.2, 0, 0.8, 1)}</defs>${bub("yellow", 128, 170, 58, "pa", [0, -0.3])}
    <path d="M72 136C64 86 50 78 36 104C28 60 76 34 112 88V134ZM184 136C192 86 206 78 220 104C228 60 180 34 144 88V134Z" fill="url(#jr)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M92 134C96 84 112 48 128 38C144 48 160 84 164 134Z" fill="url(#up)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    <path d="M66 76Q78 66 90 76M118 70Q108 92 106 114M168 72Q180 64 192 74" fill="none" stroke="#fff" stroke-opacity="0.85" stroke-width="7" stroke-linecap="round"/><path d="M62 124Q128 104 194 124Q202 140 192 148Q128 126 64 148Q54 140 62 124Z" fill="url(#gd)" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/>
    ${[[36, 108], [128, 36], [220, 108]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="15" fill="url(#gd)" stroke="${INK}" stroke-width="8"/><circle cx="${x - 5}" cy="${y - 5}" r="4" fill="#fff"/>`).join("")}${sparks([[54, 46, 14], [204, 46, 14], [206, 206, 13]])}`),
  // 오늘의 도전: 해가 웃는 달력 한 장, 도장 일곱 개가 찍힌 달력
  DAILY_FIRST: () => badge("#5ac8f0", "#2a3a9c", "#fff0a8", calendar(`<g transform="translate(128 160) scale(0.84) translate(-128 -154)">${Array.from({ length: 10 }, (_, k) => { const a = k * 36; return `<path d="M${polar(128, 154, 47, a).map(n1)}L${polar(128, 154, 57, a).map(n1)}" stroke="${INK}" stroke-width="17" stroke-linecap="round"/><path d="M${polar(128, 154, 47, a).map(n1)}L${polar(128, 154, 57, a).map(n1)}" stroke="#ff9d3c" stroke-width="8" stroke-linecap="round"/>`; }).join("")}<circle cx="128" cy="154" r="37" fill="url(#gd)" stroke="${INK}" stroke-width="8"/><path d="M108 150Q115 140 122 150M134 150Q141 140 148 150M116 163Q128 175 140 163" fill="none" stroke="${INK}" stroke-width="6" stroke-linecap="round"/><path d="${arc(128, 154, 27, 200, 245)}" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/></g>`) + sparks([[30, 40, 14]])),
  DAILY_7: () => badge("#ff8fb0", "#5a1f7c", "#ffe88a", calendar([[84, 134], [128, 134], [172, 134], [66, 180], [107, 180], [148, 180], [190, 179]].map(([x, y], i) => (i === 6 ? goldStar(x, y, 23, 6) : `<circle cx="${x}" cy="${y}" r="15" fill="#ff5470" stroke="${INK}" stroke-width="5.5"/><path d="${roundPoly(starPts(x, y + 1, 10, 0.52), 1)}" fill="#fff3d6"/>`)).join("")) + sparks([[36, 48, 14]])),
  // 한 친구의 머리 위에 금색 별 다섯
  WEEKLY_FIRST: () => badge("#ffb47a", "#6a2f7c", "#ffe0b8", calendar(`${days([[66, 132], [98, 132], [158, 132], [190, 132], [66, 162], [190, 162], [66, 192], [98, 192], [158, 192], [190, 192]])}${stampAt("bronze", 128, 163, 45, -12, 8)}`) + sparks([[34, 44, 14]])),
  WEEKLY_GOLD: () => badge("#ffd05a", "#8c2f5a", "#fff6c0", `<circle cx="136" cy="160" r="92" fill="#fff3b0" fill-opacity="0.75" filter="url(#b20)"/>${calendar(`${days([[64, 130], [64, 160], [64, 190]])}${stampAt("gold", 140, 162, 66, -10, 9)}`)}${sparks([[36, 46, 15], [226, 104, 17], [212, 222, 12]])}`),
  WEEKLY_GOLD_4: () => badge("#8a6cff", "#2f1a7c", "#ffe88a", calendar([[88, 138, -10], [168, 138, 8], [88, 188, 7], [168, 188, -9]].map(([x, y, r]) => stampAt("gold", x, y, 26, r, 6)).join("")) + sparks([[34, 48, 14], [128, 163, 11]])),
  // 펼친 도장첩: 왼쪽 다섯, 오른쪽 다섯
  WEEKLY_STAMPS_10: () => badge("#4ac8b0", "#1f3a7c", "#c8fff0", `<path d="M128 78C104 62 62 60 26 70V204C62 194 104 196 128 212C152 196 194 194 230 204V70C194 60 152 62 128 78Z" fill="#a84a78" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M128 72C104 58 66 56 38 64V188C66 180 104 182 128 198C152 182 190 180 218 188V64C190 56 152 58 128 72Z" fill="#fff6e0" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><path d="M128 72V198" stroke="${INK}" stroke-width="6"/><path d="M120 78Q100 66 76 66M136 78Q156 66 180 66" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>${[["bronze", 62, 92], ["silver", 102, 94], ["bronze", 82, 126], ["gold", 62, 159], ["bronze", 102, 163], ["silver", 154, 94], ["bronze", 194, 92], ["gold", 174, 126], ["silver", 154, 163], ["gold", 194, 159]].map(([k, x, y], i) => stampAt(k, x, y, 17.5, i * 47 % 30 - 15, 4.5)).join("")}${sparks([[42, 38, 14], [214, 36, 12]])}`),
  // 보라색 한밤: 달무리를 두른 큰 초승달 (ENDLESS_20은 얼굴 있는 노란 달, 25는 해돋이)
  ENDLESS_30: () => badge("#8a3fd8", "#1c0a4c", "#dcb0ff", `<circle cx="128" cy="118" r="98" fill="#d49bff" fill-opacity="0.5" filter="url(#b20)"/>${[[94, 0.32], [80, 0.5]].map(([q, op]) => `<circle cx="128" cy="116" r="${q}" fill="none" stroke="#f0d4ff" stroke-opacity="${op}" stroke-width="5"/>`).join("")}<path d="M106 50C150 40 194 70 196 116C198 162 156 194 112 184C96 180 84 172 76 160C116 166 146 142 144 108C142 82 128 62 106 50Z" fill="#f3dcff" stroke="${INK}" stroke-width="10" stroke-linejoin="round"/><path d="M150 62Q180 82 182 116" fill="none" stroke="#fff" stroke-width="8" stroke-linecap="round"/>${goldStar(92, 104, 24)}${goldStar(58, 66, 14)}<path d="M10 210Q40 176 74 192Q92 168 124 184Q156 164 180 190Q214 176 246 208V246H10Z" fill="#5a34a8" stroke="${INK}" stroke-width="9" stroke-linejoin="round"/><path d="M34 206Q48 194 66 202M150 196Q164 190 176 200" fill="none" stroke="#a884f0" stroke-width="7" stroke-linecap="round"/>${sparks([[206, 46, 15], [44, 138, 11], [218, 142, 10]])}`),
  // 꾸미기 왕: 깃발 줄과 별 등불 아래, 왕관 쓰고 리본 맨 방울
  DECOR_ALL: () => badge("#ff8fc8", "#4a2a9c", "#ffe8a0", `<path d="M6 40Q128 96 250 40" fill="none" stroke="${INK}" stroke-width="9"/>${[[34, 53, "#ff5470", 14], [72, 64, "#ffd43b", 9], [184, 64, "#3ddc84", -9], [222, 53, "#42a5ff", -14]].map(([x, y, c, r]) => `<path d="M-17 0H17L0 34Z" transform="translate(${x} ${y - 4}) rotate(${r})" fill="${c}" stroke="${INK}" stroke-width="6.5" stroke-linejoin="round"/>`).join("")}${[[44, 142], [212, 142]].map(([x, y]) => `<path d="M${x} ${y - 46}V${y - 18}" stroke="${INK}" stroke-width="6"/><circle cx="${x}" cy="${y}" r="34" fill="#ffe27a" fill-opacity="0.6" filter="url(#b8)"/>${goldStar(x, y, 25)}`).join("")}${bub("blue", 128, 162, 55, "da", [0, -0.2])}<g transform="translate(128 98) scale(0.86)">${crown}</g><path d="M128 212L92 194Q84 212 92 232ZM128 212L164 194Q172 212 164 232Z" fill="#ff5a9e" stroke="${INK}" stroke-width="7" stroke-linejoin="round"/><circle cx="128" cy="213" r="10" fill="#ffb0cc" stroke="${INK}" stroke-width="6"/>${sparks([[36, 210, 14], [220, 206, 13]])}`),
  STAR_FIVE: () => badge("#ffb04a", "#6a2a7c", "#fff0a0", `<ellipse cx="128" cy="222" rx="70" ry="10" fill="#0b0830" fill-opacity="0.5" filter="url(#b6)"/><g transform="translate(128 166) scale(0.5)">${hero("olly", { w: 11, face: "joy", fine: true, key: "s5" })}</g>${[-70, -36, 0, 36, 70].map((a, i) => goldStar(...polar(128, 146, 94, a - 90).map(n1), i === 2 ? 26 : 22, 6)).join("")}`),
  // 세 친구가 저마다 별을 하나씩 이고 있다
  STAR_ALL: () => badge("#3fb8c8", "#2a2a8c", "#c8fff4", `${[["frost", 62, 168, 0.33], ["yoyo", 194, 168, 0.33], ["shepherd", 128, 182, 0.4]].map(([id, x, y, k]) => `<g transform="translate(${x} ${y}) scale(${k})">${hero(id, { w: 12, face: HERO_MOOD[id], key: "sa" })}</g>`).join("")}${goldStar(58, 84, 30)}${goldStar(198, 84, 30)}${goldStar(128, 66, 39)}${sparks([[92, 36, 11], [166, 36, 11]])}`),
};
const ACHIEVEMENTS = { WIN_RUN: winRun(), WIN_HARD: winHard(), UNLOCK_SHEPHERD: unlock("shepherd"), UNLOCK_CUE: unlock("cue"), UNLOCK_PALE: unlock("pale"), UNLOCK_FROST: unlock("frost"), UNLOCK_BOOMER: unlock("boomer"), UNLOCK_BREEZE: unlock("breeze"), UNLOCK_SPARK: unlock("spark"), UNLOCK_SPROUT: unlock("sprout"), UNLOCK_YOYO: unlock("yoyo"), UNLOCK_TWINKLE: unlock("twinkle"), UNLOCK_PRANK: unlock("prank"), UNLOCK_GULP: unlock("gulp"), UNLOCK_ECHO: unlock("echo"), UNLOCK_STACK: unlock("stack"), ...Object.fromEntries(Object.entries(FEATS).map(([id, draw]) => [id, draw()])) };

/* ───────────── 굽기 ───────────── */
const jobs = [
  ["logo.png", logoSvg(1280, 560), 1280, 560],
  ["library_logo.png", logoSvg(1280, 560), 1280, 560],
  ...Object.entries(LAYOUT).map(([n, l]) => [`${n}.${l.type ?? "jpg"}`, l.src(), l.w, l.h]),
  ["app_icon.jpg", appIconSvg(), 184, 184],
  ["shortcut_icon.png", appIconSvg(), 256, 256],
  // 데스크톱 앱·설치 파일 아이콘 (상점 바로가기 아이콘과 같은 그림)
  ["../../desktop/build/icon.png", appIconSvg(), 512, 512],
  ...Object.entries(ACHIEVEMENTS).flatMap(([id, src]) => [
    [`achievements/${id}.png`, src, 256, 256],
    [`achievements/${id}_locked.png`, src, 256, 256, "grayscale(1) brightness(0.5) contrast(0.85)"],
  ]),
];
const only = process.argv.slice(2).filter((a) => a !== "--en");
/** 영어판은 글자가 들어가는 것만 (대표 그림·배경·아이콘은 같은 그림을 쓴다) */
const TEXTED = /^(logo|library_logo|library_capsule|library_header|capsule_)/;
const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, src, w, h, filter] of jobs) {
  if (EN && !TEXTED.test(name)) continue;
  if (only.length && !only.some((o) => name.startsWith(o))) continue;
  const png = name.endsWith(".png");
  const buf = await bake(page, src, w, h, 0.93, png ? "image/png" : "image/jpeg", filter);
  mkdirSync(dirname(`${OUT}/${name}`), { recursive: true });
  writeFileSync(`${OUT}/${name}`, buf);
  console.log(`${name} ${w}×${h} ${(buf.length / 1024).toFixed(0)}KB`);
}
await browser.close();
