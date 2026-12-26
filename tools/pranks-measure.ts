/**
 * 오늘의 장난 측정: 조합(cell)마다 봇 완주율·평균 도달 스테이지·한 판 코인 기대값.
 *   node tools/pranks-measure.ts [--seeds 3] [--jobs 4] [--meta full,2500] [--cells 파일.json]
 * cells: [{ "name": "swift 1.3", "pranks": ["swift"], "tune": { "swift": { "speedMul": 1.3 } }, "hard": false }]
 * 주지 않으면 지금 값으로 없음·하나씩·둘·셋·전부·하드를 잰다.
 */
import { fork } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RULES } from "../src/core/rules.ts";
import { CHARACTERS } from "../src/data/index.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { PRANK_IDS, prankCoinMul } from "../src/progression/pranks.ts";
import type { PrankId } from "../src/progression/pranks.ts";
import { runCampaign } from "../src/sim/campaign.ts";

interface Cell {
  name: string;
  pranks: PrankId[];
  tune?: Record<string, Record<string, number>>;
  hard?: boolean;
}
interface Job {
  meta: string;
  cell: Cell;
  character: string;
  seed: number;
}

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? (process.argv[i + 1] ?? d) : d;
};
const save = JSON.parse(readFileSync(new URL("./saves/meta2500.json", import.meta.url), "utf8"));
const fullTree = (c: string): Record<string, number> => Object.fromEntries(nodesFor(c).map((n) => [n.id, n.maxLevel]));
const original = JSON.stringify(RULES.pranks.list);
const stack: number[] = [...RULES.pranks.stack];

function run(j: Job): { meta: string; cell: string; won: boolean; reached: number; coins: number } {
  // 시험 값은 그 판 동안만 (일꾼 프로세스를 다시 쓴다)
  Object.assign(RULES.pranks.list, JSON.parse(original));
  (RULES.pranks as unknown as { stack: number[] }).stack = [...stack];
  for (const [id, v] of Object.entries(j.cell.tune ?? {})) {
    if (id === "stack") (RULES.pranks as unknown as { stack: number[] }).stack = Object.values(v);
    else Object.assign((RULES.pranks.list as unknown as Record<string, object>)[id]!, v);
  }
  const meta = j.meta === "full" ? fullTree(j.character) : j.meta === "0" ? undefined : (save.meta[j.character] ?? save.meta.olly);
  const r = runCampaign(j.seed * 37 + 3, j.character, undefined, { meta, ballMode: true, pranks: j.cell.pranks, hard: j.cell.hard });
  return { meta: j.meta, cell: j.cell.name, won: r.won, reached: r.reached, coins: r.coins };
}

if (process.argv.includes("--worker")) process.on("message", (j) => process.send!(run(j as Job)));
else {
  const defaults: Cell[] = [
    { name: "none", pranks: [] },
    ...PRANK_IDS.map((id) => ({ name: id, pranks: [id] })),
    { name: "2:prickly+swift", pranks: ["prickly", "swift"] },
    { name: "2:bare+dry", pranks: ["bare", "dry"] },
    { name: "2:pockets+bigshot", pranks: ["pockets", "bigshot"] },
    { name: "3:swift+bare+pockets", pranks: ["swift", "bare", "pockets"] },
    { name: "3:prickly+dry+bigshot", pranks: ["prickly", "dry", "bigshot"] },
    { name: "6:all", pranks: [...PRANK_IDS] },
    { name: "hard", pranks: [], hard: true },
  ];
  const cells: Cell[] = arg("cells", "") ? JSON.parse(readFileSync(arg("cells", ""), "utf8")) : defaults;
  const metas = arg("meta", "full,2500").split(",");
  const jobs: Job[] = [];
  for (const meta of metas) for (const cell of cells) for (const character of Object.keys(CHARACTERS)) for (let seed = 1; seed <= Number(arg("seeds", "3")); seed++) jobs.push({ meta, cell, character, seed });
  const out: ReturnType<typeof run>[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Number(arg("jobs", "4")) }, () =>
      new Promise<void>((done) => {
        const child = fork(fileURLToPath(import.meta.url), ["--worker"]);
        const give = (): void => {
          const j = jobs[next++];
          if (j) child.send(j);
          else {
            child.kill();
            done();
          }
        };
        child.on("message", (r) => {
          out.push(r as ReturnType<typeof run>);
          give();
        });
        give();
      }),
    ),
  );
  for (const meta of metas) {
    let base = 0;
    for (const cell of cells) {
      const g = out.filter((r) => r.meta === meta && r.cell === cell.name);
      const win = (100 * g.filter((r) => r.won).length) / g.length;
      // 기대값: 판이 끝날 때 받는 코인(장난 배율 포함)의 평균을 장난 없음과 견준다
      const coins = g.reduce((a, r) => a + r.coins, 0) / g.length * (cell.hard ? RULES.hard.coinMul : 1);
      if (cell.name === "none") base = coins;
      console.log(`${meta}\t${cell.name}\t완주 ${Math.round(win)}%\t평균 도달 ${(g.reduce((a, r) => a + r.reached, 0) / g.length).toFixed(1)}\t코인 ${Math.round(coins)} (×${base ? (coins / base).toFixed(2) : "1"})\t배율 ${cell.hard ? RULES.hard.coinMul : prankCoinMul(cell.pranks)}\t(${g.length}판)`);
    }
  }
}
