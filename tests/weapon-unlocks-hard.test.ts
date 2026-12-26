import { describe, expect, it } from "vitest";
import { RULES } from "../src/core/rules.ts";
import { CHARACTERS, stage, WEAPONS } from "../src/data/index.ts";
import { hardCoins, hardStage } from "../src/progression/hard.ts";
import { candidates } from "../src/progression/levelup.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { isHardUnlocked, isWeaponUnlocked, lockedWeapons, newlyUnlockedExtras, UNLOCK_STATS, UNLOCKS } from "../src/progression/unlocks.ts";
import { startStage } from "../src/sim/campaign.ts";

/** 12/4 무기 해금·하드 모드 */
describe("무기 해금", () => {
  it("해금 규칙의 무기는 실제 공용 무기이고 조건의 기록 이름이 맞다", () => {
    for (const [id, rule] of Object.entries(UNLOCKS.weapons ?? {})) {
      expect(WEAPONS[id], id).toBeDefined();
      expect(WEAPONS[id]!.chars, `${id}: 전용 무기는 잠그지 않는다`).toBeUndefined();
      for (const c of rule.any) expect(UNLOCK_STATS).toContain(c.stat);
    }
  });

  it("전부 잠겨도 캐릭터마다 무기 칸(4)을 채울 무기가 남는다", () => {
    const locked = Object.keys(UNLOCKS.weapons ?? {});
    for (const ch of Object.values(CHARACTERS)) {
      const left = (ch.weaponPool ?? []).filter((w) => !locked.includes(w));
      expect(left.length, ch.id).toBeGreaterThanOrEqual(RULES.cards.weaponSlots);
      expect(left, `${ch.id}: 시작 무기는 잠기지 않는다`).toContain(ch.startWeapon);
    }
  });

  it("새 세이브는 잠겨 있고, 기록이 쌓이면 열리며 다시 잠기지 않는다", () => {
    let save = newSave();
    expect(lockedWeapons(save).sort()).toEqual(Object.keys(UNLOCKS.weapons ?? {}).sort());
    const before = save;
    for (let i = 0; i < 4; i++) save = recordRun(save, { character: "olly", reached: 2, won: false, coins: 0 });
    expect(lockedWeapons(save)).toEqual([]);
    expect(newlyUnlockedExtras(before, save).weapons.sort()).toEqual(Object.keys(UNLOCKS.weapons ?? {}).sort());
    expect(isWeaponUnlocked(save, "kick")).toBe(true);
  });

  it("잠긴 무기는 새 무기 후보에 나오지 않는다", () => {
    const open = startStage(1, "shepherd", "stage01", null);
    const shut = startStage(1, "shepherd", "stage01", null, null, false, false, { lockedWeapons: ["reflect_wall", "whirlwind"] });
    const ids = (g: typeof open): string[] => candidates(g).newWeapon.map((c) => ("id" in c ? c.id : ""));
    expect(ids(open)).toContain("reflect_wall");
    expect(ids(shut)).not.toContain("reflect_wall");
    expect(ids(shut)).not.toContain("whirlwind");
    expect(ids(shut)).toContain("kick");
  });
});

describe("하드 모드", () => {
  it("완주 1번에 열린다", () => {
    let save = newSave();
    expect(isHardUnlocked(save)).toBe(false);
    save = recordRun(save, { character: "olly", reached: 14, won: false, coins: 0 });
    expect(isHardUnlocked(save)).toBe(false);
    const before = save;
    save = recordRun(save, { character: "olly", reached: 15, won: true, coins: 0 });
    expect(isHardUnlocked(save)).toBe(true);
    expect(newlyUnlockedExtras(before, save).hard).toBe(true);
  });

  it("스테이지 사본에 배율만 곱하고 원본은 그대로 둔다", () => {
    const st = stage("stage09");
    const hp = st.enemyHpMul;
    const h = hardStage(st);
    expect(h.enemyHpMul).toBeCloseTo(hp * RULES.hard.enemyHpMul);
    expect(h.contactMul).toBeCloseTo((st.contactMul ?? 1) * RULES.hard.contactMul);
    expect(st.enemyHpMul).toBe(hp);
    expect(h.spawn[0]!.speedMul).toBeCloseTo((st.spawn[0]!.speedMul ?? 1) * RULES.hard.speedMul);
    expect(hardCoins(100)).toBe(Math.round(100 * RULES.hard.coinMul));
  });

  it("캐릭터별 배율은 6스테이지부터 체력과 닿는 피해에만 더 곱한다", () => {
    const st = stage("stage09");
    const own = RULES.hard.charMul.boomer!;
    const base = hardStage(st, 8);
    const h = hardStage(st, 8, "boomer");
    expect(h.enemyHpMul).toBeCloseTo(base.enemyHpMul * own);
    expect(h.contactMul).toBeCloseTo(base.contactMul! * own);
    expect(h.spawn).toEqual(base.spawn);
    expect(hardStage(st, 1, "boomer")).toEqual(hardStage(st, 1));
  });

  it("앞 스테이지는 낮은 배율을 쓰고 속도는 올리지 않는다", () => {
    const st = stage("stage02");
    const h = hardStage(st, 1);
    expect(h.enemyHpMul).toBeCloseTo(st.enemyHpMul * RULES.hard.earlyEnemyHpMul);
    expect(h.contactMul).toBeCloseTo((st.contactMul ?? 1) * RULES.hard.earlyContactMul);
    expect(h.spawn.map((p) => p.speedMul)).toEqual(st.spawn.map((p) => p.speedMul ?? 1));
  });

  it("하드 완주 기록은 세이브에 남고, 예전 세이브는 0으로 읽는다", () => {
    let save = recordRun(newSave(), { character: "olly", reached: 15, won: true, coins: 0 });
    save = recordRun(save, { character: "olly", reached: 9, won: false, coins: 0, hard: true });
    save = recordRun(save, { character: "olly", reached: 15, won: true, coins: 0, hard: true });
    expect([save.hardWins, save.hardBest]).toEqual([1, 15]);
    const back = parseSave(serializeSave(save));
    expect(back.ok && back.save.hardWins).toBe(1);
    const old = JSON.parse(serializeSave(save)) as Record<string, unknown>;
    delete old.hardWins;
    delete old.hardBest;
    const r = parseSave(JSON.stringify(old));
    expect(r.ok && [r.save.hardWins, r.save.hardBest]).toEqual([0, 0]);
  });
});
