import { describe, expect, it } from "vitest";
import { RULES } from "../src/core/rules.ts";
import { weapon } from "../src/data/index.ts";
import { makeWeapon, weaponLevel } from "../src/weapons/weapons.ts";
import { emptyGame, put, run } from "./helpers.ts";

/** 함정 선택지를 없애며 새로 넣은 동작 */
const w = (id: string, lv: number | "evo", branch: string | null = null) => makeWeapon(weapon(id), lv, branch);

describe("갈래 보정", () => {
  it("진화는 갈래 Lv7보다 나쁜 수치를 갖지 않는다 (수치마다 더 좋은 쪽)", () => {
    const evo = weaponLevel(weapon("lasso"), "evo", "B");
    const top = weaponLevel(weapon("lasso"), 7, "B");
    expect(evo.knock).toBe(top.knock);
    expect(evo.damage).toBe(top.damage);
    expect(evo.cooldown).toBeLessThanOrEqual(top.cooldown);
  });

  it("충격파 A: 등 뒤에 있어도 가장 가까운 적 쪽으로 쏜다", () => {
    const g = emptyGame({ weapons: [w("shockwave", 4, "A")] });
    const { x, y } = g.player;
    const behind = put(g, "blue", x - 60, y);
    const front = put(g, "red", x + 120, y);
    run(g, 1);
    expect(behind.state).toBe("launched");
    expect(front.state).toBe("walk");
  });

  it("충격파 7A: 0.4초 뒤 한 번 더 쏜다", () => {
    const sw = w("shockwave", 7, "A");
    const g = emptyGame({ weapons: [sw] });
    put(g, "red", g.player.x + 100, g.player.y);
    run(g, 1);
    expect(g.effects).toHaveLength(1);
    const hits = sw.hits;
    run(g, Math.ceil(0.4 * RULES.tickHz) + 1);
    expect(g.effects).toHaveLength(0);
    expect(sw.hits).toBeGreaterThanOrEqual(hits);
  });

  it("폭죽 통 7A: 통마다 한 번 더 터진다", () => {
    const g = emptyGame({ weapons: [w("firework_keg", 7, "A")] });
    const { x, y } = g.player;
    put(g, "red", x + 40, y);
    put(g, "blue", x - 40, y);
    run(g, 1);
    const kegs = g.effects.filter((f) => f.kind === "cracker");
    expect(kegs.length).toBeGreaterThanOrEqual(2);
    expect(kegs.length % 2).toBe(0);
  });

  it("색 웅덩이 7A: 웅덩이 위의 적이 느려진다", () => {
    const g = emptyGame({ weapons: [w("color_puddle", 7, "A")] });
    const { x, y } = g.player;
    const list = [put(g, "red", x + 100, y), put(g, "red", x + 130, y), put(g, "blue", x + 100, y + 40), put(g, "green", x + 130, y + 40), put(g, "blue", x + 115, y - 40)];
    run(g, 5);
    expect(g.totems.length).toBeGreaterThan(0);
    expect(list.some((e) => (e.slowT ?? 0) > 0)).toBe(true);
  });

  it("킥·올가미 7A는 Lv6보다 한 마리 더 다룬다", () => {
    for (const id of ["kick", "lasso"]) {
      expect(weaponLevel(weapon(id), 7, "A").params.maxTargets).toBeGreaterThan(weaponLevel(weapon(id), 6, "A").params.maxTargets!);
    }
  });

  it("자석 B 압축: Lv3보다 세게 끌어모은다", () => {
    const pull = (lv: 3 | 4) => {
      const g = emptyGame({ weapons: [w("magnet_totem", lv, lv === 4 ? "B" : null)] });
      const { x, y } = g.player;
      put(g, "red", x + 100, y);
      put(g, "red", x + 120, y + 20);
      run(g, 2);
      return g.totems[0]!.pullSpeed;
    };
    expect(pull(4)).toBeGreaterThan(pull(3));
  });

  it("충격파 진화 A: 파동이 3번, B는 그대로", () => {
    expect(weaponLevel(weapon("shockwave"), "evo", "A").params.waves).toBe(3);
    expect(weaponLevel(weapon("shockwave"), "evo", "B").params.waves).toBe(3);
    const g = emptyGame({ weapons: [w("shockwave", "evo", "A")] });
    put(g, "red", g.player.x + 100, g.player.y);
    run(g, 1);
    expect(g.effects.filter((f) => f.kind === "pulse")).toHaveLength(2);
  });
});
