import { describe, expect, it } from "vitest";
import { weapon } from "../src/data/index.ts";
import { makeWeapon } from "../src/weapons/weapons.ts";
import { emptyGame, put, run } from "./helpers.ts";

describe("퍼즈 점검에서 찾은 버그 (12/25)", () => {
  it("자석 막대사탕 A 갈래 진화: 토템 셋이 모두 제자리에 서고, 방울은 한 번만 맞는다", () => {
    const w = makeWeapon(weapon("magnet_totem"), "evo", "A");
    const g = emptyGame({ characterId: "olly", weapons: [w] });
    const colors = ["red", "blue", "yellow"] as const;
    const list = colors.flatMap((c, i) => {
      const x = g.player.x + [-90, 0, 90][i]!;
      return [put(g, c, x, g.player.y + 60), put(g, c, x, g.player.y + 100)];
    });
    for (const e of list) e.hp = e.maxHp = 1000;
    run(g, 1);
    expect(g.totems).toHaveLength(3);
    for (const t of g.totems) expect([t.x, t.y].every(Number.isFinite)).toBe(true);
    expect(new Set(g.totems.map((t) => t.color)).size).toBe(3);
    const dmg = list.map((e) => 1000 - e.hp);
    expect(new Set(dmg.filter((d) => d > 0))).toEqual(new Set([w.level.damage * g.player.stats.direct_dmg]));
  });

  it.each([["firework_keg", "boomer"], ["fan_wind", "breeze"], ["frost_breath", "frost"]])("%s는 엘리트를 밀거나 얼리지 않는다 (피해만)", (id, characterId) => {
    const g = emptyGame({ characterId, weapons: [makeWeapon(weapon(id), 1)] });
    const elite = put(g, "red", g.player.x + 90, g.player.y, { kind: "chief_jelly" });
    elite.boss!.summonT = -100;
    elite.boss!.atkCd = 100;
    put(g, "blue", g.player.x + 100, g.player.y + 50);
    put(g, "blue", g.player.x + 100, g.player.y - 50);
    let launched = false;
    for (let i = 0; i < 90; i++) {
      run(g, 1);
      launched ||= elite.state !== "walk" || (elite.frozenT ?? 0) > 0;
    }
    expect(g.weapons[0]!.fires).toBeGreaterThan(0);
    expect(launched).toBe(false);
  });
});
