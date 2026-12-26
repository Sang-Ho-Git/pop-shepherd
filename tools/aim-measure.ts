/** 조준 도움 '자동'의 세기: 늘 던지기를 누른 손 + 자동 조준을 봇과 견준다. node tools/aim-measure.ts [시드 수] [강화 코인] */
import { CHARACTERS } from "../src/data/index.ts";
import { assistAim } from "../src/sim/aim.ts";
import { botInput } from "../src/sim/bot.ts";
import { botSpend, newSave, profileOf } from "../src/progression/save.ts";
import { runCampaign } from "../src/sim/campaign.ts";
import type { Game, Input } from "../src/core/types.ts";

/** 움직임은 봇, 던지기는 늘 누른 채, 조준만 도움에 맡긴다. 공은 바꾸지 않는다 */
const held = (g: Game): Input => {
  const move = botInput(g);
  const p = g.player;
  const aim = assistAim(g, { x: p.x + p.faceX * 200, y: p.y + p.faceY * 200 }, "auto")!;
  return { moveX: move.moveX, moveY: move.moveY, whistle: move.whistle, throwBall: true, aimX: aim.x, aimY: aim.y };
};
for (const [name, input] of [["봇", botInput], ["자동 조준", held]] as const) {
  let won = 0, reached = 0, n = 0;
  for (const id of Object.keys(CHARACTERS))
    for (let s = 1; s <= Number(process.argv[2] ?? 1); s++) {
      const r = runCampaign(s * 37 + 3, id, undefined, { meta: profileOf(botSpend({ ...newSave(), coins: Number(process.argv[3] ?? 2500) }, id), id), ballMode: true, input });
      n++; reached += r.reached; if (r.won) won++;
    }
  console.log(`${name}: 완주 ${won}/${n}, 평균 도달 ${(reached / n).toFixed(1)}`);
}
