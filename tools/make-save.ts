/**
 * 점검용 세이브 만들기: 완주 기록이 있고(캐릭터·무기·하드 열림), 캐릭터마다 코인 N을 영구 강화에 쓴 상태.
 *   npx tsx tools/make-save.ts 2500 > tools/saves/meta2500.json
 */
import { readFileSync } from "node:fs";
import { botSpend } from "../src/progression/save.ts";
import type { SaveData } from "../src/progression/save.ts";

const coins = Number(process.argv[2] ?? 2500);
let save = JSON.parse(readFileSync(new URL("./saves/won.json", import.meta.url), "utf8")) as SaveData;
for (const ch of ["olly", "shepherd", "cue", "pale", "frost", "boomer", "breeze", "spark", "sprout", "yoyo", "twinkle", "prank", "gulp", "echo", "stack", "thump"]) {
  save = botSpend({ ...save, coins }, ch);
}
save = { ...save, coins: 0 };
console.log(JSON.stringify(save));
