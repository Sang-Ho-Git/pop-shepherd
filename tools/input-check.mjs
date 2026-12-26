/**
 * 입력이 빠지지 않는지 점검: 마우스·키보드·패드 입력을 화면에 넣고, 게임이 받아들인 횟수(window.__pop의 throws 등)를 센다.
 * 누름과 뗌이 한 프레임 안에 끝나는 입력도 먹어야 한다 (터치패드 톡 치기, 빠른 두드리기).
 *   npm run build:web && node tools/input-check.mjs [빌드 html]
 * 모자라면 종료 코드 1. 입력 사이는 쿨다운보다 길게 둔다.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
const { chromium } = createRequire(import.meta.url)("playwright");

const page = process.argv[2] ? resolve(process.argv[2]) : fileURLToPath(new URL("../dist/pop-shepherd.html", import.meta.url));
const browser = await chromium.launch();

/** 새 시험 판(1스테이지). 가만히 서 있어도 잠깐은 안 쓰러진다 */
async function open(pad = false) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: "ko-KR" });
  await p.addInitScript(() => localStorage.setItem("pop-shepherd-hints-seen", "3"));
  if (pad) {
    await p.addInitScript(() => {
      window.__pad = { connected: true, mapping: "standard", axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      navigator.getGamepads = () => [window.__pad];
    });
  }
  await p.goto(`file://${page}#stage1`);
  await p.mouse.move(900, 200);
  await p.waitForTimeout(800);
  return p;
}
const count = (p, k) => p.evaluate((key) => window.__pop[key] ?? 0, k);
const padPress = async (p, b, ms) => {
  await p.evaluate((i) => (window.__pad.buttons[i] = { pressed: true, value: 1 }), b);
  await p.waitForTimeout(ms);
  await p.evaluate((i) => (window.__pad.buttons[i] = { pressed: false, value: 0 }), b);
};

const rows = [];
/** 한 가지 입력을 n번 넣고 받아들여진 수를 적는다 */
async function test(name, n, key, act, { pad = false, gap = 600, pages = 1 } = {}) {
  let got = 0;
  for (let k = 0; k < pages; k++) {
    const p = await open(pad);
    const before = await count(p, key);
    for (let i = 0; i < n / pages; i++) {
      await act(p);
      await p.waitForTimeout(gap);
    }
    got += (await count(p, key)) - before;
    await p.close();
  }
  rows.push([name, got, n]);
}

await test("마우스: 한 프레임 안 누름·뗌", 20, "throws", (p) => p.mouse.click(900, 200));
await test("키보드 F: 톡", 20, "throws", (p) => p.keyboard.press("KeyF"));
await test("패드 RT: 50ms", 10, "throws", (p) => padPress(p, 7, 50), { pad: true });
await test("패드 A: 50ms", 10, "throws", (p) => padPress(p, 0, 50), { pad: true });
await test("오른쪽 클릭 (공 바꾸기)", 10, "ballSwaps", (p) => p.mouse.click(900, 200, { button: "right" }), { gap: 250 });
await test("키보드 Q", 10, "ballSwaps", (p) => p.keyboard.press("KeyQ"), { gap: 250 });
await test("패드 LB: 50ms", 10, "ballSwaps", (p) => padPress(p, 4, 50), { pad: true, gap: 250 });
await test("패드 X: 50ms", 10, "ballSwaps", (p) => padPress(p, 2, 50), { pad: true, gap: 250 });
// 입바람은 쿨다운이 길어 판마다 한 번
await test("Space 입바람: 톡", 5, "whistles", (p) => p.keyboard.press("Space"), { pages: 5 });
await test("패드 RB: 50ms", 3, "whistles", (p) => padPress(p, 5, 50), { pad: true, pages: 3 });
await test("패드 B: 50ms", 3, "whistles", (p) => padPress(p, 1, 50), { pad: true, pages: 3 });

// 누르고 있기: 3초 동안 쿨다운(0.45초)마다 던진다
{
  const p = await open();
  const before = await count(p, "throws");
  await p.mouse.down();
  await p.waitForTimeout(3000);
  await p.mouse.up();
  await p.waitForTimeout(300);
  rows.push(["마우스 3초 누르고 있기 (6번 이상)", Math.min(6, (await count(p, "throws")) - before), 6]);
  await p.close();
}
// 일시정지: Esc·Start를 누를 때마다 열리고 닫힌다
for (const [name, pad, act] of [["Esc 일시정지·계속", false, (p) => p.keyboard.press("Escape")], ["패드 Start: 50ms", true, (p) => padPress(p, 9, 50)]]) {
  const p = await open(pad);
  let ok = 0;
  for (let i = 0; i < 10; i++) {
    await act(p);
    await p.waitForTimeout(250);
    const paused = await p.evaluate(() => !document.querySelector("#overlay").hidden && document.querySelector("#overlay").textContent.includes("PAUSE"));
    if (paused === (i % 2 === 0)) ok++;
  }
  rows.push([name, ok, 10]);
  await p.close();
}
// 레벨업 카드: 숫자 1로 고른다
{
  let ok = 0;
  const p = await open();
  for (let i = 0; i < 5; i++) {
    await p.evaluate(() => window.__pop.xp(400));
    await p.waitForSelector("#overlay button.card", { timeout: 5000 });
    const title = () => p.evaluate(() => document.querySelector("#overlay")?.textContent ?? "");
    const before = await title();
    await p.keyboard.press("Digit1");
    await p.waitForTimeout(250);
    if ((await title()) !== before) ok++;
    // 남은 선택(갈래·밀린 레벨업)을 마저 넘긴다
    for (let k = 0; k < 40 && (await p.locator("#overlay button.card").count()); k++) {
      await p.keyboard.press("Digit1");
      await p.waitForTimeout(100);
    }
  }
  rows.push(["카드 고르기 1", ok, 5]);
  await p.close();
}
await browser.close();

let bad = 0;
for (const [name, got, n] of rows) {
  if (got < n) bad++;
  console.log(`${got >= n ? "✓" : "✗"} ${name}: ${got}/${n}`);
}
console.log(bad ? `빠지는 입력 ${bad}가지` : "모두 통과");
process.exit(bad ? 1 : 0);
