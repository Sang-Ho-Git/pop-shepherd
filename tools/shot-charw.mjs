/**
 * 11/30 캐릭터 전용 무기 확인: 네 캐릭터가 자기 전용 무기로 시작한 판(자동 플레이)을 찍고, 캐릭터 선택 화면도 찍는다.
 *   npm run build:web && node tools/shot-charw.mjs [출력 폴더]  → charw-<무기>.png, charw-select.png
 * 전용 무기는 Lv3으로 올려 동작이 잘 보이게 한다.
 */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const out = process.argv[2] ?? "docs/shots";
const page = fileURLToPath(new URL("../dist/pop-shepherd.html", import.meta.url));
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ locale: "ko-KR", viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });

const CASES = [
  { ch: "olly", weapon: "herd_dog", file: "charw-herd_dog.png", ready: (s) => s.dogs > 0 },
  { ch: "shepherd", weapon: "hurdle", file: "charw-hurdle.png", ready: (s) => s.carried > 0 },
  { ch: "cue", weapon: "break_shot", file: "charw-break_shot.png", ready: (s) => s.aux > 0 },
  { ch: "pale", weapon: "color_puddle", file: "charw-color_puddle.png", ready: (s) => s.puddle > 0 },
];
for (const c of CASES) {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${c.ch}: ${e}`));
  await p.goto(`file://${page}#auto-${c.ch}-s6-x1`);
  await p.waitForTimeout(600);
  await p.evaluate((w) => globalThis.__pop.give(w, 3, null), c.weapon);
  let shot = false;
  for (let k = 0; k < 600 && !shot; k++) {
    const s = await p.evaluate(() => {
      const d = globalThis.__pop;
      return { screen: d.screen, dogs: d.dogs ?? 0, carried: d.carried ?? 0, aux: d.aux ?? 0, puddle: d.puddle ?? 0 };
    });
    if (s.screen === "result") break;
    if (s.screen === "play" && c.ready(s)) {
      await p.waitForTimeout(c.ch === "cue" ? 150 : 3500);
      await p.screenshot({ path: `${out}/${c.file}` });
      shot = true;
    }
    await p.waitForTimeout(100);
  }
  console.log(c.ch, c.weapon, shot ? "찍음" : "장면이 안 나옴");
  await p.close();
}
{
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`select: ${e}`));
  await p.goto(`file://${page}#auto-rec-x8`);
  await p.waitForTimeout(800);
  const btn = p.getByRole("button", { name: /시작|런|새 판/ }).first();
  if (await btn.count()) await btn.click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/charw-select.png` });
  await p.close();
}
console.log(errors.length ? errors : "오류 없음");
await browser.close();
