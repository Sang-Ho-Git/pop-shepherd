/**
 * 갈림길 밸런스: 길마다 봇 완주율·평균 도달. 강화 코인별로.
 *   node tools/fork-measure.ts [--seeds 2] [--coins 0,2500] [--jobs 4]
 */
import { fork as spawn } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { RULES } from "../src/core/rules.ts";
import { CHARACTERS } from "../src/data/index.ts";
import { FORK_IDS } from "../src/progression/fork.ts";
import type { ForkId } from "../src/progression/fork.ts";
import { botSpend, newSave, profileOf } from "../src/progression/save.ts";
import { runCampaign } from "../src/sim/campaign.ts";

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? (process.argv[i + 1] ?? d) : d;
};
interface Job {
  character: string;
  seed: number;
  coins: number;
  pick: ForkId;
}
Object.assign(RULES.fork.crowd, JSON.parse(arg("crowd", "{}")));
Object.assign(RULES.fork.pact, JSON.parse(arg("pact", "{}")));
const run = (j: Job): Job & { won: boolean; reached: number; gold: number } => {
  const meta = j.coins > 0 ? profileOf(botSpend({ ...newSave(), coins: j.coins }, j.character), j.character) : undefined;
  const r = runCampaign(j.seed * 37 + 3, j.character, undefined, { meta, ballMode: true, fork: j.pick });
  return { ...j, won: r.won, reached: r.reached, gold: r.coins };
};

if (process.argv.includes("--worker")) process.on("message", (j) => process.send!(run(j as Job)));
else {
  const coinList = arg("coins", "0,2500").split(",").map(Number);
  const jobs: Job[] = [];
  for (const coins of coinList)
    for (const pick of arg("picks", FORK_IDS.join(",")).split(",") as ForkId[])
      for (const character of Object.keys(CHARACTERS)) for (let seed = 1; seed <= Number(arg("seeds", "2")); seed++) jobs.push({ character, seed, coins, pick });
  const out: ReturnType<typeof run>[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(Number(arg("jobs", String(availableParallelism()))), jobs.length) }, () => {
      const child = spawn(fileURLToPath(import.meta.url), [...process.argv.slice(2), "--worker"]);
      return new Promise<void>((done) => {
        const feed = (): void => {
          const j = jobs[next++];
          if (j) child.send(j);
          else {
            child.kill();
            done();
          }
        };
        child.on("message", (m) => {
          out.push(m as ReturnType<typeof run>);
          feed();
        });
        feed();
      });
    }),
  );
  for (const coins of coinList)
    for (const pick of FORK_IDS) {
      const l = out.filter((x) => x.coins === coins && x.pick === pick);
      if (l.length === 0) continue;
      const won = l.filter((x) => x.won).length;
      console.log(`강화 ${coins} · ${pick}: 완주 ${won}/${l.length} (${Math.round((100 * won) / l.length)}%) · 평균 도달 ${(l.reduce((a, x) => a + x.reached, 0) / l.length).toFixed(1)} · 판 코인 ${Math.round(l.reduce((a, x) => a + x.gold, 0) / l.length)}`);
    }
}
