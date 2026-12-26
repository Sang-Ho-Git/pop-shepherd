/**
 * 오늘의 장난 측정: 규칙 하나씩과 전부를 켰을 때 봇 완주율과 평균 도달 스테이지.
 *   node tools/pranks-measure.ts [--seeds 4] [--jobs 4]
 * 영구 강화 없음과 2500코인 × 일곱 캐릭터 × 시드.
 */
import { fork } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CHARACTERS } from "../src/data/index.ts";
import { PRANK_IDS } from "../src/progression/pranks.ts";
import type { PrankId } from "../src/progression/pranks.ts";
import { runCampaign } from "../src/sim/campaign.ts";

interface Job {
  meta: "0" | "2500";
  set: string;
  character: string;
  seed: number;
}

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? (process.argv[i + 1] ?? d) : d;
};
const save = JSON.parse(readFileSync(new URL("./saves/meta2500.json", import.meta.url), "utf8"));

function run(j: Job): Job & { won: boolean; reached: number } {
  const pranks = (j.set === "all" ? PRANK_IDS : j.set === "none" ? [] : [j.set]) as PrankId[];
  const meta = j.meta === "0" ? undefined : (save.meta[j.character] ?? save.meta.olly);
  const r = runCampaign(j.seed * 37 + 3, j.character, undefined, { meta, ballMode: true, pranks });
  return { ...j, won: r.won, reached: r.reached };
}

if (process.argv.includes("--worker")) process.on("message", (j) => process.send!(run(j as Job)));
else {
  const jobs: Job[] = [];
  for (const meta of arg("meta", "0,2500").split(",") as ("0" | "2500")[])
    for (const set of ["none", ...PRANK_IDS, "all"])
      for (const character of Object.keys(CHARACTERS)) for (let seed = 1; seed <= Number(arg("seeds", "4")); seed++) jobs.push({ meta, set, character, seed });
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
  for (const meta of ["0", "2500"])
    for (const set of ["none", ...PRANK_IDS, "all"]) {
      const g = out.filter((r) => r.meta === meta && r.set === set);
      console.log(`${meta}\t${set}\t완주 ${Math.round((100 * g.filter((r) => r.won).length) / g.length)}%\t평균 도달 ${(g.reduce((a, r) => a + r.reached, 0) / g.length).toFixed(1)}\t(${g.length}판)`);
    }
}
