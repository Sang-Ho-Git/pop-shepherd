/**
 * 도감의 업적 그림: assets/store/achievements의 달성 아이콘을 작게 줄여 한 장(web/art/badges.webp)에 모은다.
 *   node tools/build-badges.mjs   (업적을 더하거나 그림을 바꾼 뒤)
 * 잠긴 모습은 화면에서 흑백으로 그린다. 시트에 없는 업적은 화면이 기본 아이콘을 쓴다.
 */
import { createRequire } from "node:module";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { toWebp } from "./webp.mjs";
const { chromium } = createRequire(import.meta.url)("playwright");

const dir = new URL("../assets/store/achievements/", import.meta.url);
const ids = readdirSync(dir).filter((f) => f.endsWith(".png") && !f.endsWith("_locked.png")).map((f) => f.slice(0, -4)).sort();
const CELL = 72;
const COLS = 6;
const browser = await chromium.launch();
const page = await browser.newPage();
const url = await page.evaluate(async ({ pngs, CELL, COLS }) => {
  const c = document.createElement("canvas");
  c.width = COLS * CELL;
  c.height = Math.ceil(pngs.length / COLS) * CELL;
  const x = c.getContext("2d");
  x.imageSmoothingQuality = "high";
  for (const [i, src] of pngs.entries()) {
    const img = new Image();
    img.src = src;
    await img.decode();
    x.drawImage(img, (i % COLS) * CELL, Math.floor(i / COLS) * CELL, CELL, CELL);
  }
  return c.toDataURL("image/png");
}, { pngs: ids.map((id) => `data:image/png;base64,${readFileSync(new URL(`${id}.png`, dir)).toString("base64")}`), CELL, COLS });
await browser.close();
writeFileSync(new URL("../web/art/badges.webp", import.meta.url), toWebp(Buffer.from(url.split(",")[1], "base64"), 0.72));
writeFileSync(new URL("../web/badges.ts", import.meta.url), `// tools/build-badges.mjs가 만든 파일
export const BADGE_COLS = ${COLS};
export const BADGE_IDS: readonly string[] = ${JSON.stringify(ids)};
`);
console.log(`업적 그림 ${ids.length}개`);
