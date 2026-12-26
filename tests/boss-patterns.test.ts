import { describe, expect, it } from "vitest";
import { inHazard, tickBosses, tickHazards } from "../src/combat/bosses.ts";
import { spawnEnemy } from "../src/combat/spawner.ts";
import { stage } from "../src/data/index.ts";
import { endlessStage } from "../src/progression/endless.ts";
import { emptyGame } from "./helpers.ts";

/** 보스 하나를 놓고 atkN번째 공격을 바로 쓰게 한다 */
function boss(kind: string, atkN: number) {
  const g = emptyGame();
  const e = spawnEnemy(g, kind, "red", g.player.x + 400, g.player.y);
  e.boss!.atkCd = 0;
  e.boss!.atkN = atkN;
  tickBosses(g);
  return { g, e };
}

describe("보스 고유 공격", () => {
  it("솜뭉치 비: 여러 곳에 예고가 깔리고, 떨어진 자리에 약점 색 방울이 남는다", () => {
    const { g, e } = boss("wool_giant", 3);
    expect(g.hazards.map((h) => h.act)).toEqual(Array(5).fill("rain"));
    for (let t = 0; t < 200; t++) tickHazards(g);
    const drops = g.enemies.filter((x) => x !== e && x.kind === "jelly");
    expect(drops).toHaveLength(5);
    expect(drops.every((x) => x.color === e.boss!.weak)).toBe(true);
    expect(g.player.hp).toBeLessThan(g.player.maxHp);
  });

  it("무지개 고리: 틈이 하나 있고, 틈에는 탄이 가지 않는다", () => {
    const { g, e } = boss("rainbow_shepherd", 4);
    const h = g.hazards[0]!;
    expect(h.act).toBe("ring");
    const open = h.ang - Math.PI;
    const at = (a: number): [number, number] => [e.x + Math.cos(a) * 200, e.y + Math.sin(a) * 200];
    expect(inHazard(h, ...at(open))).toBe(false);
    expect(inHazard(h, ...at(open + Math.PI))).toBe(true);
    for (let t = 0; t < 120 && g.shots.length === 0; t++) tickHazards(g);
    expect(g.shots.length).toBeGreaterThan(10);
    for (const s of g.shots) {
      const d = Math.atan2(s.vy, s.vx) - open;
      expect(Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))).toBeGreaterThan(0.55);
    }
  });

  it("캠페인 보스는 패턴을 섞지 않고, 끝없는 밤 깊은 곳의 보스는 섞는다", () => {
    expect(stage("stage05").boss!.extra).toBeUndefined();
    expect(endlessStage(15, 1).boss!.extra).toBeUndefined();
    expect(endlessStage(20, 1).boss!.extra).toBeDefined();
  });
});
