import { describe, expect, it } from "vitest";
import { stateHash } from "../src/core/game.ts";
import { CHARACTERS } from "../src/data/index.ts";
import { better, BOONS, dailyChallenge, dailyKey, dailyMeta, isDailyUnlocked, recordDaily, DAILY_BONUS } from "../src/progression/daily.ts";
import type { DailyRecord } from "../src/progression/daily.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { startStage } from "../src/sim/campaign.ts";

const rec = (date: string, o: Partial<DailyRecord> = {}): DailyRecord => ({ date, reached: 5, won: false, time: 500, pops: 100, character: "olly", ...o });

describe("오늘의 도전", () => {
  it("날짜가 같으면 조건도 판도 같고, 날짜마다 달라진다", () => {
    expect(dailyKey(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
    const c = dailyChallenge("2026-12-28");
    expect(dailyChallenge("2026-12-28")).toEqual(c);
    const make = () => startStage(c.seed, c.character, "stage01", null, dailyMeta(c), false, true, { pranks: c.pranks });
    expect(stateHash(make())).toBe(stateHash(make()));
    const days = Array.from({ length: 60 }, (_, i) => dailyChallenge(dailyKey(new Date(2027, 0, 1 + i))));
    expect(new Set(days.map((d) => d.character)).size).toBeGreaterThanOrEqual(8);
    expect(new Set(days.map((d) => d.boon)).size).toBe(Object.keys(BOONS).length);
    for (const d of days) {
      expect(CHARACTERS[d.character]).toBeDefined();
      expect(d.pranks.length).toBeGreaterThanOrEqual(1);
      if (d.pranks.includes("prickly")) expect(d.pranks).toEqual(["prickly"]);
    }
  });

  it("표준 강화는 세이브와 상관없이 늘 같다", () => {
    const c = dailyChallenge("2027-03-01");
    expect(dailyMeta(c)).toEqual(dailyMeta(c));
  });

  it("그날의 최고만 남고, 코인 덤은 하루 한 번, 일반 기록은 그대로", () => {
    let s = newSave();
    let r = recordDaily(s, rec("2027-01-01"));
    expect(r.bonus).toBe(DAILY_BONUS.base + DAILY_BONUS.perStage * 5);
    s = r.save;
    r = recordDaily(s, rec("2027-01-01", { reached: 3 }));
    expect([r.bonus, r.best, r.save.daily.history[0]!.reached, r.save.daily.days]).toEqual([0, false, 5, 1]);
    for (let i = 2; i <= 10; i++) s = recordDaily(s, rec(`2027-01-${String(i).padStart(2, "0")}`)).save;
    expect(s.daily.history).toHaveLength(7);
    expect(s.daily.history[0]!.date).toBe("2027-01-10");
    expect(s.daily.days).toBe(10);
    expect([s.runs, s.wins, s.bestStage]).toEqual([0, 0, 0]);
    expect(recordDaily(newSave(), rec("2027-01-01", { reached: 0 })).bonus).toBe(0);
  });

  it("세이브에 남고, 옛 세이브·깨진 값은 빈 기록", () => {
    const s = recordDaily(newSave(), rec("2027-01-01")).save;
    const back = parseSave(serializeSave(s));
    expect(back.ok && back.save.daily).toEqual(s.daily);
    const old = JSON.parse(serializeSave(newSave()));
    delete old.daily;
    const a = parseSave(JSON.stringify(old));
    expect(a.ok && a.save.daily.history).toEqual([]);
    const bad = parseSave(JSON.stringify({ ...old, daily: { history: [{ date: "x" }, 3], days: -1 } }));
    expect(bad.ok && [bad.save.daily.history, bad.save.daily.days]).toEqual([[], 0]);
  });

  it("더 나은 기록: 멀리, 그다음 완주는 빠르게, 아니면 많이", () => {
    expect(better(rec("a", { reached: 6 }), rec("a"))).toBe(true);
    expect(better(rec("a", { won: true, reached: 15, time: 100 }), rec("a", { won: true, reached: 15, time: 200 }))).toBe(true);
    expect(better(rec("a", { pops: 200 }), rec("a"))).toBe(true);
  });

  it("완주한 뒤에 열린다", () => {
    expect(isDailyUnlocked(newSave())).toBe(false);
    expect(isDailyUnlocked(recordRun(newSave(), { character: "olly", reached: 15, won: true, coins: 0 }))).toBe(true);
  });
});
