/** 캐릭터 솜씨 별과 해금 안내 */
import { describe, expect, it } from "vitest";
import { CHARACTERS, weapon } from "../src/data/index.ts";
import { FULL_STARS, MASTERY, starCount, starsOf } from "../src/progression/mastery.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { nextUnlock, UNLOCKS } from "../src/progression/unlocks.ts";

const chars = Object.keys(CHARACTERS);
const r = (character: string, extra: Record<string, unknown> = {}) => ({ character, reached: 15, won: true, coins: 0, ...extra });

describe("솜씨 별", () => {
  it("캐릭터마다 별 다섯과 과제가 있다", () => {
    expect(FULL_STARS).toBe(5);
    expect(Object.keys(MASTERY.own).sort()).toEqual([...chars].sort());
    for (const c of chars) {
      expect(starsOf(newSave(), c)).toHaveLength(5);
      expect(starCount(newSave(), c)).toBe(0);
      expect(weapon(CHARACTERS[c]!.startWeapon).levels.some((l) => l.branch === "B")).toBe(true);
    }
  });

  it("완주·하드·끝없는 밤·두 갈래 진화·캐릭터 과제를 차례로 센다", () => {
    let s = recordRun(newSave(), r("cue"));
    expect(starCount(s, "cue")).toBe(1);
    s = recordRun(s, r("cue", { hard: true }));
    s = recordRun(s, r("cue", { endless: true, reached: 20, won: false }));
    expect(starCount(s, "cue")).toBe(3);
    s = recordRun(s, r("cue", { evolved: ["break_shot"], evoBranches: ["break_shot:A"] }));
    expect(starsOf(s, "cue").find((x) => x.id === "branches")).toMatchObject({ done: false, value: 1, goal: 2 });
    s = recordRun(s, r("cue", { evolved: ["break_shot"], evoBranches: ["break_shot:B"], threeCushions: 39 }));
    expect(starCount(s, "cue")).toBe(4);
    s = recordRun(s, r("cue", { threeCushions: 40 }));
    expect(starCount(s, "cue")).toBe(5);
    // 다른 캐릭터에는 번지지 않는다
    expect(starCount(s, "olly")).toBe(0);
    expect(s.achieved).toEqual([]);
    const p = parseSave(serializeSave(s));
    expect(p.ok && starCount(p.save, "cue")).toBe(5);
  });

  it("옛 세이브(캐릭터별 최고·갈래 기록 없음)는 남은 기록만 인정하고 깨지지 않는다", () => {
    const old = { version: 2, coins: 0, runs: 3, wins: 1, unlocked: ["olly"], characters: { olly: { runs: 3, wins: 1, bestStage: 15 } }, feats: { evolved: ["kick", "herd_dog"] } };
    const p = parseSave(JSON.stringify(old));
    if (!p.ok) throw new Error(p.error);
    expect(starCount(p.save, "olly")).toBe(1);
    expect(p.save.feats.evoBranches).toEqual([]);
    // 진화 누적 횟수는 해 본 종류 수부터
    expect(p.save.feats.evolutions).toBe(2);
  });
});

describe("다음 해금 안내 (열 명)", () => {
  it("아홉 모두에 조건이 있고, 잠긴 것 중 가장 많이 채운 것을 가리킨다", () => {
    expect(Object.keys(UNLOCKS.characters)).toHaveLength(9);
    const s = newSave();
    s.unlocked = ["olly", "shepherd", "cue", "frost"];
    s.runs = 9;
    s.wins = 5;
    s.totals.poppedEnemies = 80_000;
    expect(nextUnlock(s)?.id).toBe("pale");
    s.unlocked.push("pale");
    s.feats.elites = 290;
    expect(nextUnlock(s)?.id).toBe("boomer");
    s.unlocked = chars.filter((c) => c !== "yoyo");
    expect(nextUnlock(s)?.id).toBe("yoyo");
    s.unlocked = chars;
    expect(nextUnlock(s)).toBeNull();
  });
});
