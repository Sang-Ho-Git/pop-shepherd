import { describe, expect, it } from "vitest";
import { stateHash } from "../src/core/game.ts";
import { CHARACTERS } from "../src/data/index.ts";
import { collection } from "../src/progression/dex.ts";
import { dailyMeta } from "../src/progression/daily.ts";
import type { DailyRecord } from "../src/progression/daily.ts";
import { nextGoal } from "../src/progression/goal.ts";
import { MASTERY } from "../src/progression/mastery.ts";
import { newSave, parseSave, serializeSave } from "../src/progression/save.ts";
import { recordWeekly, STAMPS, stampsOf, weekKey, weeklyChallenge } from "../src/progression/weekly.ts";
import { startStage } from "../src/sim/campaign.ts";

const rec = (date: string, o: Partial<DailyRecord> = {}): DailyRecord => ({ date, reached: 5, won: false, time: 500, pops: 100, character: "olly", ...o });

describe("주간 도전", () => {
  it("월요일부터 일요일까지 같은 판이고, 장난은 늘 둘", () => {
    expect(weekKey(new Date(2026, 11, 21, 0, 1))).toBe("2026-12-21");
    expect(weekKey(new Date(2026, 11, 27, 23, 59))).toBe("2026-12-21");
    expect(weekKey(new Date(2027, 0, 1))).toBe("2026-12-28");
    const c = weeklyChallenge("2026-12-28");
    expect(weeklyChallenge("2026-12-28")).toEqual(c);
    const make = () => startStage(c.seed, c.character, "stage01", null, dailyMeta(c), false, true, { pranks: c.pranks });
    expect(stateHash(make())).toBe(stateHash(make()));
    for (let i = 0; i < 40; i++) {
      const w = weeklyChallenge(weekKey(new Date(2027, 0, 4 + i * 7)));
      expect(w.pranks).toHaveLength(2);
      expect(w.pranks).not.toContain("prickly");
    }
  });

  it("도장과 코인은 주마다 한 번씩만, 나아진 만큼 받는다", () => {
    let r = recordWeekly(newSave(), rec("2027-01-04", { reached: 4 }));
    expect([r.gained, r.bonus]).toEqual([[], 0]);
    r = recordWeekly(r.save, rec("2027-01-04", { reached: 10 }));
    expect([r.gained, r.bonus]).toEqual([[0, 1], STAMPS[0].coins + STAMPS[1].coins]);
    r = recordWeekly(r.save, rec("2027-01-04", { reached: 7 }));
    expect([r.gained, r.best, stampsOf(r.save.weekly.history[0])]).toEqual([[], false, 2]);
    r = recordWeekly(r.save, rec("2027-01-04", { reached: 15, won: true }));
    expect([r.gained, r.save.weekly.stamps]).toEqual([[2], [1, 1, 1]]);
    r = recordWeekly(r.save, rec("2027-01-11"));
    expect(r.save.weekly.stamps).toEqual([2, 1, 1]);
    expect(collection(r.save).stamps).toEqual({ have: 3, total: 3 });
    expect([r.save.runs, r.save.wins, r.save.daily.days]).toEqual([0, 0, 0]);
  });

  it("세이브에 남고, 옛 세이브·깨진 값은 빈 기록", () => {
    const s = recordWeekly(newSave(), rec("2027-01-04")).save;
    const back = parseSave(serializeSave(s));
    expect(back.ok && back.save.weekly).toEqual(s.weekly);
    const old = JSON.parse(serializeSave(newSave()));
    delete old.weekly;
    const a = parseSave(JSON.stringify(old));
    expect(a.ok && a.save.weekly).toEqual({ history: [], stamps: [0, 0, 0] });
    const bad = parseSave(JSON.stringify({ ...old, weekly: { history: [3], stamps: ["x", -1, 2.5] } }));
    expect(bad.ok && bad.save.weekly).toEqual({ history: [], stamps: [0, 0, 2] });
  });

  it("해금과 별을 다 채운 사람에게는 다음 목표로 뜬다", () => {
    const ids = Object.keys(CHARACTERS);
    const bests = Object.fromEntries(Object.values(MASTERY.own).map((t) => [t.stat, 1e9]));
    const full = newSave();
    full.runs = 60;
    full.wins = 20;
    full.unlocked = ids;
    full.characters = Object.fromEntries(ids.map((id) => [id, { runs: 1, wins: 1, bestStage: 15, endlessBest: 999, bests: { ...full.bests, ...bests } }]));
    full.feats.hardWinners = ids;
    full.feats.evoBranches = ids.flatMap((id) => ["A", "B"].map((b) => `${CHARACTERS[id]!.startWeapon}:${b}`));
    expect(nextGoal(full)).toEqual({ kind: "weekly" });
  });
});
