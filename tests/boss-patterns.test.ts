import { describe, expect, it } from "vitest";
import { inHazard, tickBosses, tickHazards } from "../src/combat/bosses.ts";
import { hitSpecials } from "../src/combat/pops.ts";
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

describe("보름달 방울 (10스테이지)", () => {
  it("10스테이지는 보스 스테이지이고 연쇄 팝에 더 아프다", () => {
    expect(stage("stage10").boss!.kind).toBe("moon_bubble");
    const hurt = (depth: number): number => {
      const g = emptyGame();
      const e = spawnEnemy(g, "moon_bubble", "gray", 500, 300);
      e.color = "red";
      hitSpecials(g, 520, 300, 60, 3, "blue", depth);
      return e.maxHp - e.hp;
    };
    expect(hurt(1)).toBeGreaterThan(hurt(0) * 4);
  });

  it("왈츠는 틈 하나를 남기고, 달빛 줄은 플레이어 자리에서 엇갈린다", () => {
    const a = boss("moon_bubble", 0);
    expect(a.g.hazards.map((h) => h.act)).toEqual(Array(7).fill("waltz"));
    const b = boss("moon_bubble", 1);
    expect(b.g.hazards).toHaveLength(2);
    for (const h of b.g.hazards) expect(inHazard(h, b.g.player.x, b.g.player.y)).toBe(true);
  });

  it("끝없는 밤의 보스는 셋이 돌아가며 온다", () => {
    expect([20, 25, 30].map((n) => endlessStage(n, 1).boss!.kind)).toEqual(["wool_giant", "moon_bubble", "rainbow_shepherd"]);
  });
});

describe("월식", () => {
  it("큰 팝 한 방에도 2/3 선에서 멈추고, 월식 동안은 피해가 없고, 지나면 다시 깎인다", () => {
    const g = emptyGame();
    const e = spawnEnemy(g, "moon_bubble", "gray", 500, 300);
    const hit = () => hitSpecials(g, 520, 300, 60, 200, "blue", 5);
    hit();
    expect(e.hp).toBeCloseTo(e.maxHp * 0.66);
    tickBosses(g);
    expect(e.boss!.eclipse).toBeGreaterThan(10);
    hit();
    expect(e.hp).toBeCloseTo(e.maxHp * 0.66);
    for (let t = 0; t < 60 * 14; t++) tickBosses(g);
    // 끝나는 순간을 한 번만 알린다 (화면·소리)
    expect(g.events.filter((x) => x.type === "eclipse-end")).toHaveLength(1);
    hit();
    expect(e.hp).toBeCloseTo(e.maxHp * 0.33);
    tickBosses(g);
    for (let t = 0; t < 60 * 14; t++) tickBosses(g);
    hit();
    expect(e.dead).toBe(true);
  });
});
