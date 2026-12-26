import { describe, expect, it } from "vitest";
import { CHARACTERS, WEAPONS } from "../src/data/index.ts";
import { activeCombos, COMBOS, combosWith } from "../src/progression/combos.ts";
import { resolveChoice } from "../src/progression/levelup.ts";
import { startStage } from "../src/sim/campaign.ts";

describe("무기 짝 효과", () => {
  it("짝의 무기는 실제로 있고, 누군가는 함께 들 수 있다", () => {
    expect(COMBOS.length).toBeGreaterThanOrEqual(4);
    for (const c of COMBOS) {
      for (const w of c.weapons) expect(WEAPONS[w], c.id).toBeDefined();
      expect(Object.values(CHARACTERS).some((ch) => c.weapons.every((w) => ch.weaponPool?.includes(w))), c.id).toBe(true);
    }
  });

  it("둘 다 들어야 켜진다", () => {
    expect(activeCombos(["kick"])).toEqual([]);
    expect(activeCombos(["kick", "reflect_wall"]).map((c) => c.id)).toEqual(["wall_kick"]);
    expect(combosWith(["reflect_wall"], "kick").map((c) => c.id)).toEqual(["wall_kick"]);
  });

  it("카드로 짝을 맞추면 능력치가 바로 오르고, 다음 스테이지에도 남는다", () => {
    const g = startStage(1, "shepherd", "stage02", { level: 3, xp: 0, hp: 100, passives: {}, weapons: [{ id: "kick", lv: 1, branch: null }], gold: 0, purchases: 0, revives: 0 }, null, true, true, { news: false });
    const before = g.player.stats.knock_power;
    g.choices.push({ kind: "levelup", level: 4, cards: [{ kind: "newWeapon", id: "reflect_wall" }] });
    resolveChoice(g, 0);
    expect(g.player.stats.knock_power).toBeCloseTo(before + 0.08);
    const next = startStage(2, "shepherd", "stage03", { level: 4, xp: 0, hp: 100, passives: {}, weapons: [{ id: "kick", lv: 1, branch: null }, { id: "reflect_wall", lv: 1, branch: null }], gold: 0, purchases: 0, revives: 0 }, null, true, true, { news: false });
    expect(next.player.stats.knock_power).toBeCloseTo(before + 0.08);
  });
});
