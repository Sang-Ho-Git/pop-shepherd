/**
 * 캐릭터 선택 화면이 1280×720에 넘치지 않는지 점검: 빈 세이브(대부분 잠김)·첫 완주 직후·넷 잠김·모두 열림 × 장난 줄 접힘/펼침 × ko/en.
 *   npm run build:web && node tools/select-fit.mjs [빌드 html] [--shots 폴더]
 * 고른 캐릭터의 설명 줄이 안 보이거나 '새 옷' 단추가 이름을 덮어도 실패다.
 * 넘치는 조합이 있으면 종료 코드 1. 장난 줄은 완주한 세이브에만 있어 빈 세이브는 접힘만 잰다.
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");

const args = process.argv.slice(2);
const shotAt = args.indexOf("--shots");
const shots = shotAt >= 0 ? resolve(args.splice(shotAt, 2)[1]) : null;
const html = args[0] ? resolve(args[0]) : fileURLToPath(new URL("../dist/pop-shepherd.html", import.meta.url));
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));

const four = read("./saves/meta2500.json");
// 모두 열림: 별 셋 이상인 캐릭터를 두어 '새 옷' 단추와 왕관도 함께 잰다
const best = { poppedEnemies: 20000, cushionPops: 200, threeCushions: 60, maxChain: 20 };
const star = { runs: 5, wins: 2, bestStage: 15, endlessBest: 22, bests: best };
const ids = Object.keys(read("../data/characters.json"));
const all = { ...four, unlocked: ids, characters: { ...four.characters, ...Object.fromEntries(ids.slice(0, 8).map((id) => [id, star])) }, feats: { hardWinners: ids.slice(0, 8), evolved: ["herd_dog"], evoBranches: ["herd_dog:A", "herd_dog:B"] } };
// 첫 완주 직후: 거의 다 잠겼는데 장난 줄이 있다 (가장 키가 크다)
const early = { version: four.version, coins: 0, meta: {}, runs: 3, wins: 1, bestStage: 15, characters: { olly: { runs: 3, wins: 1, bestStage: 15 } }, unlocked: ["olly", "shepherd"] };
const SAVES = [["empty", null], ["early", early], ["four", four], ["all", all]];

const browser = await chromium.launch();
let bad = 0;
for (const locale of ["ko-KR", "en-US"]) {
  for (const [name, save] of SAVES) {
    for (const open of save ? [false, true] : [false]) {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale });
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(String(e)));
      if (save) await page.addInitScript((s) => localStorage.setItem("pop-shepherd-save-v1", s), JSON.stringify(save));
      await page.goto(`file://${html}`);
      await page.locator(".btn.start").click();
      await page.waitForSelector(".panel.select");
      if (open) await page.locator(".pranks > button").click();
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const o = document.getElementById("overlay");
        const panel = document.querySelector(".panel.select").getBoundingClientRect();
        const back = [...document.querySelectorAll(".panel.select .btn")].at(-1).getBoundingClientRect();
        const cards = document.querySelectorAll(".panel.select .char").length;
        // 고른 캐릭터의 설명 줄이 화면 안에 보이는가
        const detail = document.querySelector(".panel.select .char-detail");
        const lines = [...detail.querySelectorAll("p, .star-list")].filter((e) => e.getBoundingClientRect().height > 0 && e.getBoundingClientRect().bottom <= 720).length;
        // '새 옷' 단추가 카드의 이름 글자를 덮는가
        const covered = [...document.querySelectorAll(".panel.select .char-slot")].filter((slot) => {
          const b = slot.querySelector(".skin-btn").getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(slot.querySelector("strong"));
          return [...range.getClientRects()].some((r) => r.left < b.right - 1 && r.right > b.left + 1 && r.top + 4 < b.bottom && r.bottom > b.top + 1);
        }).length;
        const skins = document.querySelectorAll(".panel.select .skin-btn").length;
        return { lines, covered, skins, panel: Math.round(panel.bottom), back: Math.round(back.bottom), over: o.scrollHeight - o.clientHeight, wide: o.scrollWidth - o.clientWidth, top: Math.round(panel.top), cards };
      });
      // 패널 아래 테두리(장식 그림자 12px)까지 화면 안이어야 한다
      const ok = m.over <= 0 && m.wide <= 0 && m.top >= 0 && m.panel <= 720 && m.back <= 720 && m.lines >= 1 && m.covered === 0 && errors.length === 0;
      if (!ok) bad++;
      console.log(`${ok ? "맞음" : "넘침"}  ${locale.slice(0, 2)} ${name.padEnd(5)} 장난 ${open ? "펼침" : "접힘"}  패널 ${m.top}~${m.panel} · 뒤로 ${m.back} · 넘친 높이 ${m.over} · 카드 ${m.cards} · 설명 줄 ${m.lines} · 새 옷 ${m.skins}개 중 이름 덮음 ${m.covered}${errors.length ? ` · 오류 ${errors[0]}` : ""}`);
      if (shots) await page.screenshot({ path: `${shots}/fit-${locale.slice(0, 2)}-${name}-${open ? "open" : "closed"}.png` });
      await context.close();
    }
  }
}
await browser.close();
console.log(bad === 0 ? "모두 1280×720에 맞음" : `${bad}개 조합이 넘침`);
process.exit(bad === 0 ? 0 : 1);
