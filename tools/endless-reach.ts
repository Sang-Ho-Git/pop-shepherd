/**
 * 끝없는 밤 도달 스테이지: 캐릭터마다 N시드씩 봇. 중앙값·최고·25 도달률.
 * 25 뒤의 누그러짐 없이 재려면 --late '{"from":999,"until":999}'
 *   node tools/endless-reach.ts [--seeds 2] [--coins full|2500] [--jobs 4] [--late '{"hpPerStage":1.05}']
 */
import { fork } from "node:child_process";
import { availableParallelism } from "node:os";
import { fileURLToPath } from "node:url";
import { RULES } from "../src/core/rules.ts";
import { CHARACTERS } from "../src/data/index.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { botSpend, newSave, profileOf } from "../src/progression/save.ts";
import { runCampaign } from "../src/sim/campaign.ts";

const arg = (k: string, d: string): string => {
  const i = process.argv.indexOf(`--${k}`);
  return i >= 0 ? (process.argv[i + 1] ?? d) : d;
};
interface Job {
  character: string;
  seed: number;
}

Object.assign(RULES.endless.late, JSON.parse(arg("late", "{}")));
const coins = arg("coins", "full");
const run = (j: Job): { job: Job; reached: number } => {
  const meta = coins === "full" ? Object.fromEntries(nodesFor(j.character).map((n) => [n.id, n.maxLevel])) : profileOf(botSpend({ ...newSave(), coins: Number(coins) }, j.character), j.character);
  const r = runCampaign(j.seed * 37 + 3, j.character, undefined, { meta, ballMode: true, endless: true, maxStage: 60 });
  return { job: j, reached: r.reached };
};

if (process.argv.includes("--worker")) process.on("message", (j) => process.send!(run(j as Job)));
else {
  const jobs: Job[] = [];
  for (const character of Object.keys(CHARACTERS)) for (let seed = 1; seed <= Number(arg("seeds", "2")); seed++) jobs.push({ character, seed });
  const out: ReturnType<typeof run>[] = [];
  let next = 0;
  const workers = Math.min(Number(arg("jobs", String(availableParallelism()))), jobs.length);
  await Promise.all(
    Array.from({ length: workers }, () => {
      const child = fork(fileURLToPath(import.meta.url), [...process.argv.slice(2), "--worker"]);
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
  const list = out.map((x) => x.reached).sort((a, b) => a - b);
  const median = (list[(list.length - 1) >> 1]! + list[list.length >> 1]!) / 2;
  const at = (n: number): string => `${list.filter((x) => x >= n).length}/${list.length}`;
  console.log(`판 ${list.length} · 중앙 ${median} · 최고 ${list.at(-1)} · 20+ ${at(20)} · 25+ ${at(25)} · 30+ ${at(30)} · 40+ ${at(40)} · 50+ ${at(50)}`);
  console.log(list.join(" "));
}
