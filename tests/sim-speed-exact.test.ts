import { describe, expect, it } from "vitest";
import { Rng } from "../src/core/rng.ts";
import { RULES } from "../src/core/rules.ts";
import { reachMask } from "../src/combat/ball.ts";
import { SpatialHash } from "../src/world/spatialHash.ts";
import { pushApart } from "../src/world/physics.ts";
import { emptyGame, put } from "./helpers.ts";

/** 속도를 위해 건너뛰는 계산이 결과를 바꾸지 않는지 */
describe("시뮬 속도: 건너뛰기는 결과를 바꾸지 않는다", () => {
  it("공이 적에 닿는 자리는 표시가 늘 참이다 (경기장 가장자리 포함)", () => {
    const g = emptyGame({});
    const r = new Rng(7);
    for (let i = 0; i < 80; i++) put(g, "red", r.range(0, g.arena.w), r.range(0, g.arena.h));
    const near = reachMask(g, RULES.ball.radius);
    let hits = 0;
    for (let i = 0; i < 20000; i++) {
      const e = g.enemies[r.int(0, g.enemies.length - 1)]!;
      const x = e.x + r.range(-40, 40);
      const y = e.y + r.range(-40, 40);
      if (!g.enemies.some((o) => Math.hypot(o.x - x, o.y - y) <= o.radius + RULES.ball.radius)) continue;
      hits++;
      expect(near(x, y)).toBe(true);
    }
    expect(hits).toBeGreaterThan(1000);
  });

  it("공간 해시는 비우고 다시 채워도 새로 만든 것과 같다", () => {
    const r = new Rng(3);
    const used = new SpatialHash(800, 600, 40);
    for (let round = 0; round < 5; round++) {
      const fresh = new SpatialHash(800, 600, 40);
      used.clear();
      for (let i = 0; i < 100; i++) {
        const x = r.range(-20, 820);
        const y = r.range(-20, 620);
        used.insert(i, x, y);
        fresh.insert(i, x, y);
      }
      for (let k = 0; k < 50; k++) {
        const x = r.range(0, 800);
        const y = r.range(0, 600);
        expect(used.query(x, y, 60, [])).toEqual(fresh.query(x, y, 60, []));
      }
    }
  });

  it("맞닿지 않은 두 적은 그대로, 겹친 두 적은 떨어진다", () => {
    const g = emptyGame({});
    const a = put(g, "red", 100, 100);
    const b = put(g, "blue", 100 + a.radius * 2, 100);
    pushApart(a, b, 1);
    expect([a.x, b.x]).toEqual([100, 100 + a.radius * 2]);
    b.x = 100 + a.radius;
    pushApart(a, b, 1);
    expect(b.x - a.x).toBeCloseTo(a.radius + b.radius, 6);
  });
});
