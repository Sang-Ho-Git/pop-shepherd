import { describe, expect, it } from "vitest";
import { RULES } from "../src/core/rules.ts";
import { step } from "../src/core/game.ts";
import { stage } from "../src/data/index.ts";
import { isPranksUnlocked, PRANK_IDS, PRANK_TEXT, prankCoinMul, prankStage, validPranks } from "../src/progression/pranks.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { earned } from "../src/progression/achievements.ts";
import { botInput } from "../src/sim/bot.ts";
import { startStage } from "../src/sim/campaign.ts";

const play = (g: ReturnType<typeof startStage>, ticks: number): string => {
  for (let i = 0; i < ticks && g.phase === "play"; i++) step(g, botInput(g));
  return JSON.stringify([g.time, g.player.x, g.player.y, g.player.hp, g.stats.xp, g.stats.poppedEnemies, g.enemies.length]);
};

describe("오늘의 장난", () => {
  it("하나도 안 켜면 시뮬이 한 틱도 다르지 않다", () => {
    for (const id of ["stage02", "stage05", "stage12"]) {
      const a = play(startStage(11, "olly", id, null, null, false, true), 1500);
      const b = play(startStage(11, "olly", id, null, null, false, true, { pranks: [] }), 1500);
      expect(b).toBe(a);
    }
    expect(prankStage(stage("stage05"), [])).toBe(stage("stage05"));
    expect(prankCoinMul([])).toBe(1);
  });

  it("규칙마다 걸리는 것: 빠르기, 간격, 우유, 무기 칸, 대장 체력", () => {
    const base = stage("stage05");
    const s = prankStage(base, ["swift", "prickly", "bigshot"]);
    expect(s.spawn[0]!.speedMul).toBeCloseTo((base.spawn[0]!.speedMul ?? 1) * RULES.pranks.list.swift.speedMul);
    expect(s.contactMul).toBeCloseTo((base.contactMul ?? 1) * RULES.pranks.list.prickly.contactMul);
    expect(s.bossHpMul).toBe(RULES.pranks.list.bigshot.hpMul);
    expect(base.spawn[0]!.speedMul).not.toBe(s.spawn[0]!.speedMul); // 원본은 그대로
    const g = startStage(1, "olly", "stage05", null, null, false, true, { pranks: ["dry", "pockets", "echo"] });
    expect(g.shockMul).toBe(RULES.pranks.list.echo.shockMul);
    expect(g.noMilk).toBe(true);
    expect(g.weaponSlots).toBe(3);
    for (let i = 0; i < 4000 && g.phase === "play"; i++) step(g, botInput(g));
    expect(g.stats.milkDrops).toBe(0);
    expect(g.weapons.length).toBeLessThanOrEqual(3);
  });

  it("끝없는 밤에는 걸지 않는다", () => {
    const g = startStage(1, "olly", "stage02", null, null, false, true, { pranks: [...PRANK_IDS], endless: { seed: 3 } });
    expect(g.noMilk).toBeUndefined();
    expect(g.weaponSlots).toBeUndefined();
  });

  it("코인 배율은 켠 몫의 합이고 상한이 있다. 모르는 값은 버린다", () => {
    expect(prankCoinMul(["swift"])).toBeCloseTo(1 + RULES.pranks.list.swift.bonus);
    expect(prankCoinMul(PRANK_IDS)).toBeLessThanOrEqual(1 + RULES.pranks.maxBonus);
    expect(validPranks(["echo", "nope", "swift", "swift"])).toEqual(["swift", "echo"]);
    for (const id of PRANK_IDS) expect(PRANK_TEXT[id].name.length).toBeGreaterThan(0);
  });

  it("완주한 판의 장난 수만 캐릭터별 최고로 남고, 업적이 된다. 첫 완주 뒤에 열린다", () => {
    let s = newSave();
    expect(isPranksUnlocked(s)).toBe(false);
    s = recordRun(s, { character: "olly", reached: 9, won: false, coins: 0, pranks: 5 });
    expect(s.characters.olly!.prankBest).toBeUndefined();
    s = recordRun(s, { character: "olly", reached: 15, won: true, coins: 0, pranks: 3 });
    s = recordRun(s, { character: "olly", reached: 15, won: true, coins: 0, pranks: 1 });
    expect(isPranksUnlocked(s)).toBe(true);
    expect(s.characters.olly!.prankBest).toBe(3);
    expect(earned(s)).toContain("PRANK_3");
    expect(earned(s)).not.toContain("PRANK_ALL");
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.save.characters.olly!.prankBest).toBe(3);
  });
});
