/** 끝없는 밤 도달 스테이지: 트리를 다 찍은 열두 캐릭터를 봇이 N시드씩. node tools/endless-reach.ts [시드 수] */
import { CHARACTERS } from "../src/data/index.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { runCampaign } from "../src/sim/campaign.ts";

const reached: number[] = [];
for (const id of Object.keys(CHARACTERS)) {
  const meta = Object.fromEntries(nodesFor(id).map((n) => [n.id, n.maxLevel]));
  for (let s = 1; s <= Number(process.argv[2] ?? 2); s++) {
    const r = runCampaign(s * 37 + 3, id, undefined, { meta, ballMode: true, endless: true, maxStage: 55 });
    reached.push(r.reached);
    console.log(id, s, r.reached);
  }
}
for (const n of [20, 25, 30, 40, 50]) console.log(`${n} 이상: ${reached.filter((x) => x >= n).length}/${reached.length}`);
console.log("최고", Math.max(...reached));
