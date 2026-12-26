/** 주간 도전 도장 도달률: 앞으로 N주를 봇이 표준 강화로 해 본다. node tools/weekly-measure.ts [주 수] */
import { RULES } from "../src/core/rules.ts";
import { dailyMeta } from "../src/progression/daily.ts";
import { STAMPS, weekKey, weeklyChallenge } from "../src/progression/weekly.ts";
import { runCampaign } from "../src/sim/campaign.ts";

const weeks = Number(process.argv[2] ?? 24);
const count = [0, 0, 0];
for (let i = 0; i < weeks; i++) {
  const c = weeklyChallenge(weekKey(new Date(2027, 0, 4 + i * 7)));
  const r = runCampaign(c.seed, c.character, undefined, { ballMode: true, pranks: c.pranks, prankScale: RULES.pranks.dailyPower, applied: dailyMeta(c) });
  STAMPS.forEach((s, k) => {
    if (k === 2 ? r.won : r.reached >= s.stage) count[k]!++;
  });
  console.log(c.date, c.character, c.pranks.join("+"), c.boon, "→", r.reached, r.won ? "완주" : "");
}
console.log("도장 [동, 은, 금]", count.join(" · "), `/ ${weeks}주`);
