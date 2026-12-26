/**
 * 스팀 상점용 스크린샷: 웹 빌드를 1920×1080으로 열어 자동 플레이 장면을 찍는다.
 *   node tools/screenshots.mjs [--lang ko|en] [--only early,card,select] [--out 폴더] [--save tools/saves/meta2500.json]
 * --lang en은 영어 화면으로 찍어 assets/store/screenshots-en/에 남긴다.
 * 장면마다 여러 장을 찍어 <이름>-1.jpg … 로 남긴다. 그중 좋은 것을 골라 쓴다 (고른 것만 저장소에 둔다).
 */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const arg = (k, d) => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? process.argv[i + 1] : d;
};
const lang = arg("lang", "ko");
const locale = lang === "en" ? "en-US" : "ko-KR";
const out = arg("out", lang === "en" ? "assets/store/screenshots-en" : "assets/store/screenshots");
const only = arg("only", "").split(",").filter(Boolean);
const wanted = (name) => only.length === 0 || only.includes(name);
const save = readFileSync(arg("save", "tools/saves/meta2500.json"), "utf8");
const page = fileURLToPath(new URL("../dist/pop-shepherd.html", import.meta.url));
mkdirSync(out, { recursive: true });

// 장면: [이름, 주소 해시, 찍기 시작(초), 장수, 간격(초), 조건]
// 조건 play = 판이 보일 때만, boss = 보스가 있을 때만, card = 레벨업 카드가 떴을 때만
const SCENES = [
  ["early", "auto-olly-x2-s2", 14, 4, 4, "play"],
  ["mid", "auto-cue-x2-s8", 18, 4, 4, "play"],
  ["late", "auto-pale-x2-s13", 18, 4, 4, "play"],
  ["frost", "auto-frost-x2-s9", 16, 4, 4, "play"],
  ["boomer", "auto-boomer-x2-s7", 16, 4, 4, "play"],
  ["breeze", "auto-breeze-x2-s12", 16, 4, 4, "play"],
  ["boss5", "auto-shepherd-x2-s5", 20, 4, 5, "boss"],
  ["boss10", "auto-olly-x2-s10", 24, 4, 5, "boss"],
  ["boss15", "auto-olly-x2-s15", 20, 4, 5, "boss"],
  ["card", "auto-cue-x2-s7", 14, 6, 0.2, "card"],
  // 새 방울: 우산·쌍둥이(14), 물총(12)
  ["umbrella", "auto-olly-x2-s14", 16, 4, 4, "play"],
  ["squirt", "auto-shepherd-x2-s12", 30, 4, 5, "play"],
  // 새 모드로 여는 둘: 총총(별가루), 까불(바꿔치기)
  ["twinkle", "auto-twinkle-x1-s9", 14, 6, 2.5, "play"],
  ["prank", "auto-prank-x1-s9", 14, 6, 2.5, "swap"],
];

const browser = await chromium.launch();
await Promise.all(
  SCENES.filter(([name]) => wanted(name)).map(async ([name, hash, start, count, gap, cond]) => {
    const p = await browser.newPage({ locale, viewport: { width: 1920, height: 1080 } });
    await p.addInitScript((s) => localStorage.setItem("pop-shepherd-save-v1", s), save);
    await p.goto(`file://${page}#${hash}`);
    await p.waitForTimeout(start * 1000);
    let n = 0;
    for (let i = 0; i < (cond === "card" ? 3000 : 400) && n < count; i++) {
      // 바꿔치기 효과는 0.6초라, 횟수가 늘어난 바로 뒤에 찍는다
      if (cond === "swap") await p.waitForFunction((k) => (window.__pop?.swaps ?? 0) > k, await p.evaluate(() => window.__pop?.swaps ?? 0), { timeout: 30000, polling: 30 }).catch(() => {});
      const ok = await p.evaluate((c) => {
        const o = document.querySelector("#overlay");
        if (c === "card") return !!o && !o.hidden && !!o.querySelector("button.card[data-key]");
        if (!o || !o.hidden) return false;
        return c === "boss" ? !!window.__pop?.boss : true;
      }, cond);
      if (ok) {
        n++;
        await p.screenshot({ path: `${out}/${name}-${n}.jpg`, type: "jpeg", quality: 92 });
        await p.waitForTimeout(Math.max(gap, 2.5) * 1000);
      } else await p.waitForTimeout(cond === "card" ? 60 : 500);
    }
    console.log(name, n);
    await p.close();
  }),
);
if (wanted("select")) {
  // 메뉴 화면 둘: 캐릭터 선택, 영구 강화
  const m = await browser.newPage({ locale, viewport: { width: 1920, height: 1080 } });
  // 캐릭터가 모두 열린 세이브로 찍는다 (잠긴 카드는 어둡게 나온다)
  const all = JSON.parse(save);
  all.unlocked = Object.keys(JSON.parse(readFileSync(new URL("../data/characters.json", import.meta.url), "utf8")));
  await m.addInitScript((s) => localStorage.setItem("pop-shepherd-save-v1", s), JSON.stringify(all));
  await m.goto(`file://${page}`);
  await m.waitForTimeout(1200);
  await m.locator("#overlay button").first().click(); // 첫 단추가 시작 (언어와 무관)
  await m.waitForTimeout(800);
  // 마우스를 치우고 새 캐릭터 하나에 초점을 둔다 (아래 설명 칸이 그 캐릭터를 보여 준다)
  await m.mouse.move(2, 2);
  await m.locator(".char").nth(4).focus();
  await m.waitForTimeout(300);
  await m.screenshot({ path: `${out}/select-1.jpg`, type: "jpeg", quality: 92 });
}
// 도감(방울 탭)·오늘의 도전: 완주 기록이 있어야 도전 단추가 열린다. 적·캐릭터를 모두 본 세이브로 만든다
for (const [name, open] of [
  ["dex", async (m) => { await m.locator("#overlay button", { hasText: /도감|Collection/ }).first().click(); await m.locator('[data-dex-tab="enemies"]').click(); }],
  ["daily", async (m) => { await m.locator("#overlay button", { hasText: /오늘의 도전|Daily Challenge/ }).first().click(); }],
]) {
  if (!wanted(name)) continue;
  const m = await browser.newPage({ locale, viewport: { width: 1920, height: 1080 } });
  const full = JSON.parse(save);
  full.wins = Math.max(1, full.wins ?? 0);
  full.bestStage = 15;
  await m.addInitScript((s) => localStorage.setItem("pop-shepherd-save-v1", s), JSON.stringify(full));
  await m.goto(`file://${page}`);
  await m.waitForTimeout(1200);
  await open(m);
  await m.mouse.move(2, 2);
  await m.waitForTimeout(900);
  await m.screenshot({ path: `${out}/${name}-1.jpg`, type: "jpeg", quality: 92 });
  await m.close();
}
await browser.close();
