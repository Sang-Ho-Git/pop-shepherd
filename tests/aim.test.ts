import { describe, expect, it } from "vitest";
import { stateHash } from "../src/core/game.ts";
import { readyClusters } from "../src/combat/ball.ts";
import { recordDaily } from "../src/progression/daily.ts";
import { newSave, parseSave, serializeSave } from "../src/progression/save.ts";
import { assistAim, SOFT_AIM } from "../src/sim/aim.ts";
import { botBall, botInput } from "../src/sim/bot.ts";
import { startStage } from "../src/sim/campaign.ts";
import { step } from "../src/core/game.ts";
import type { Game } from "../src/core/types.ts";

/** 봇으로 조금 돌려 같은 색 무리가 있는 장면을 만든다 */
function scene(): Game {
  const g = startStage(7, "olly", "stage02", null, null, false, true);
  for (let i = 0; i < 60 * 40; i++) {
    step(g, { ...botInput(g), throwBall: false });
    if (i > 600 && readyClusters(g, g.ball!.current, 2).some((c) => Math.hypot(c.x - g.player.x, c.y - g.player.y) < 250)) return g;
  }
  throw new Error("무리가 있는 장면을 못 만들었다");
}

const angle = (g: Game, p: { x: number; y: number }): number => Math.atan2(p.y - g.player.y, p.x - g.player.x);

describe("조준 도움", () => {
  it("꺼짐이면 조준 그대로, 상태도 건드리지 않는다", () => {
    const g = scene();
    const aim = { x: 1, y: 2 };
    const before = stateHash(g);
    expect(assistAim(g, aim, "off")).toBe(aim);
    assistAim(g, aim, "auto");
    assistAim(g, aim, "soft");
    expect(stateHash(g)).toBe(before);
  });

  it("자동은 봇과 같은 표적을 겨눈다 (쿨다운 중에도)", () => {
    const g = scene();
    g.ball!.cd = 0;
    const bot = botBall(g);
    g.ball!.cd = 1;
    expect(assistAim(g, null, "auto")).toEqual({ x: bot.aimX, y: bot.aimY });
  });

  it("약하게는 가까운 각도의 무리 쪽으로만 조금 끌린다", () => {
    const g = scene();
    const c = readyClusters(g, g.ball!.current, 2).find((k) => Math.hypot(k.x - g.player.x, k.y - g.player.y) < 250)!;
    const off = angle(g, c) + ((SOFT_AIM.degrees / 2) * Math.PI) / 180;
    const aim = { x: g.player.x + Math.cos(off) * 200, y: g.player.y + Math.sin(off) * 200 };
    const out = assistAim(g, aim, "soft")!;
    const before = Math.abs(off - angle(g, c));
    const after = Math.abs(Math.atan2(Math.sin(angle(g, out) - angle(g, c)), Math.cos(angle(g, out) - angle(g, c))));
    expect(after).toBeLessThan(before);
    expect(Math.hypot(out.x - g.player.x, out.y - g.player.y)).toBeCloseTo(200);
    // 무리에서 멀리 벗어난 조준은 그대로일 수 있지만 16도 넘게 돌리지는 않는다
    for (let a = 0; a < 6.28; a += 0.4) {
      const far = { x: g.player.x + Math.cos(a) * 200, y: g.player.y + Math.sin(a) * 200 };
      const turned = assistAim(g, far, "soft")!;
      expect(Math.abs(Math.atan2(Math.sin(angle(g, turned) - a), Math.cos(angle(g, turned) - a)))).toBeLessThanOrEqual((SOFT_AIM.degrees * Math.PI) / 180);
    }
  });

  it("도전 기록에 조준 도움 표시가 남는다", () => {
    const s = recordDaily(newSave(), { date: "2027-01-01", reached: 3, won: false, time: 100, pops: 10, character: "olly", assist: true }).save;
    const back = parseSave(serializeSave(s));
    expect(back.ok && back.save.daily.history[0]!.assist).toBe(true);
    const plain = recordDaily(newSave(), { date: "2027-01-01", reached: 3, won: false, time: 100, pops: 10, character: "olly" }).save;
    const back2 = parseSave(serializeSave(plain));
    expect(back2.ok && "assist" in back2.save.daily.history[0]!).toBe(false);
  });
});
