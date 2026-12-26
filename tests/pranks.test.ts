import { describe, expect, it } from "vitest";
import { RULES } from "../src/core/rules.ts";
import { step } from "../src/core/game.ts";
import { stage } from "../src/data/index.ts";
import { isPranksUnlocked, PRANK_IDS, PRANK_TEXT, prankCoinMul, prankGame, prankStage, validPranks } from "../src/progression/pranks.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { earned } from "../src/progression/achievements.ts";
import type { Game } from "../src/core/types.ts";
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

  it("규칙마다 걸리는 것: 빠르기, 닿는 피해, 우유, 무기 칸, 대장 체력 (하나만 켜면 제 세기)", () => {
    const base = stage("stage05");
    const P = RULES.pranks.list;
    const s = prankStage(base, ["swift"]);
    expect(s.spawn[0]!.speedMul).toBeCloseTo((base.spawn[0]!.speedMul ?? 1) * P.swift.speedMul);
    expect(base.spawn[0]!.speedMul).not.toBe(s.spawn[0]!.speedMul); // 원본은 그대로
    expect(prankStage(base, ["prickly"]).contactMul).toBeCloseTo((base.contactMul ?? 1) * P.prickly.contactMul);
    expect(prankStage(base, ["bigshot"]).bossHpMul).toBe(P.bigshot.hpMul);
    const start = (p: "dry" | "pockets" | "bare") => startStage(1, "olly", "stage05", null, null, false, true, { pranks: [p] });
    const bare = start("bare");
    expect(bare.player.stats.armor).toBe(0);
    expect(bare.iframeMul).toBe(P.bare.iframeMul);
    const dry = start("dry");
    expect(dry.player.stats.regen).toBe(0);
    expect(dry.player.hp).toBe(dry.player.maxHp);
    const pockets = start("pockets");
    expect(pockets.weaponSlots).toBe(P.pockets.slots);
    for (const g of [dry, pockets]) for (let i = 0; i < 4000 && g.phase === "play"; i++) step(g, botInput(g));
    expect(dry.noMilk).toBe(true);
    expect(dry.stats.milkDrops).toBe(0);
    expect(pockets.weapons.length).toBeLessThanOrEqual(P.pockets.slots);
  });

  it("겹쳐 켜면 각 장난의 세기가 줄어든다", () => {
    const base = stage("stage05");
    const one = prankStage(base, ["prickly"]).contactMul!;
    const three = prankStage(base, ["swift", "prickly", "bigshot"]).contactMul!;
    expect(three).toBeLessThan(one);
    expect(three).toBeGreaterThan(base.contactMul ?? 1);
  });

  it("끝없는 밤에는 걸지 않는다", () => {
    const g = startStage(1, "olly", "stage02", null, null, false, true, { pranks: [...PRANK_IDS], endless: { seed: 3 } });
    expect(g.noMilk).toBeUndefined();
    expect(g.weaponSlots).toBeUndefined();
  });

  it("코인 배율은 켠 몫의 합이고 상한이 있다. 모르는 값은 버린다", () => {
    expect(prankCoinMul(["swift"])).toBeCloseTo(1 + RULES.pranks.list.swift.bonus);
    expect(prankCoinMul(PRANK_IDS)).toBeLessThanOrEqual(1 + RULES.pranks.maxBonus);
    expect(validPranks(["bare", "nope", "swift", "swift"])).toEqual(["swift", "bare"]);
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

it("오늘의 도전은 장난을 덜어 낸다: 무기는 셋, 속도는 조금만", () => {
  const g = {} as Game;
  prankGame(g, ["pockets", "bare"], 1);
  const full = g.weaponSlots!;
  const soft = {} as Game;
  prankGame(soft, ["pockets"], RULES.pranks.dailyPower);
  expect(soft.weaponSlots).toBe(3);
  expect(full).toBeLessThan(RULES.cards.weaponSlots);
});
