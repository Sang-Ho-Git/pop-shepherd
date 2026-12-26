import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { earned } from "../src/progression/achievements.ts";
import { collection, percent } from "../src/progression/dex.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";

const text = (p: string): string => readFileSync(new URL(p, import.meta.url), "utf8");

/** 12/24 형식(업적·도감·언어·끝없는 밤·장난·오늘의 도전이 생기기 전)의 세이브를 지금 빌드가 읽는다 */
describe("옛 세이브", () => {
  const raw = JSON.parse(text("fixtures/save-1224.json"));
  const load = (t: string) => {
    const r = parseSave(t);
    if (!r.ok) throw new Error(r.error);
    return r;
  };

  it("코인·트리·기록·열린 캐릭터가 그대로다", () => {
    const { save, dropped } = load(JSON.stringify(raw));
    expect(dropped).toEqual([]);
    for (const k of ["coins", "runs", "wins", "bestStage", "hardWins", "hardBest", "meta"] as const) expect(save[k], k).toEqual(raw[k]);
    for (const [id, c] of Object.entries(raw.characters)) expect(save.characters[id], id).toMatchObject(c as object);
    for (const id of raw.unlocked) expect(save.unlocked).toContain(id);
    expect(save.totals).toMatchObject(raw.totals);
    expect(save.bests).toMatchObject(raw.bests);
  });

  it("새 칸은 기본값이고, 남은 기록으로 업적·도감이 채워진다", () => {
    const { save } = load(JSON.stringify(raw));
    expect(save.endlessBest).toBe(0);
    expect(save.achieved).toEqual([]);
    expect(save.lang).toBeUndefined();
    expect(save.dex.used).toEqual([]);
    expect(save.feats.level).toBe(0);
    expect(earned(save)).toEqual(expect.arrayContaining(["WIN_RUN", "WIN_HARD", "UNLOCK_CUE"]));
    expect(percent(save)).toBeGreaterThan(5);
    expect(collection(save).enemies.have).toBeGreaterThan(5);
  });

  it("한 판 하고 저장했다 다시 읽어도 옛 값이 남는다", () => {
    const { save } = load(JSON.stringify(raw));
    const next = recordRun(save, { character: "olly", reached: 3, won: false, coins: 10 });
    const again = load(serializeSave(next)).save;
    expect(again.runs).toBe(raw.runs + 1);
    expect(again.coins).toBe(raw.coins + 10);
    expect(again.unlocked).toEqual(next.unlocked);
    expect(again.characters.olly!.wins).toBe(3);
  });

  it("점검용 세이브 파일도 읽힌다", () => {
    for (const f of ["../tools/saves/won.json", "../tools/saves/meta2500.json"]) expect(parseSave(text(f)).ok, f).toBe(true);
  });
});

it("새 항목(주간 도장·도전 기록의 조준 도움·도움 표시·새 옷·꾸미기)은 내보내기→가져오기에 그대로 남는다", () => {
  const rec = { date: "2027-01-04", reached: 9, won: false, time: 300, pops: 1200, character: "olly", assist: true };
  const save = { ...newSave(), daily: { history: [rec], days: 1, bonusDate: rec.date }, weekly: { history: [rec], stamps: [2, 1, 0] as [number, number, number] }, guides: ["olly", "echo"], skins: ["olly"], lang: "en" as const, decor: { owned: ["flags"], off: ["flags"] } };
  const r = parseSave(serializeSave(save));
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  for (const k of ["daily", "weekly", "guides", "skins", "lang", "decor"] as const) expect(r.save[k]).toEqual(save[k]);
});

it("차곡 기록과 진화 누적은 왕복에 남고, 누적이 없는 옛 세이브는 진화해 본 무기 수부터 센다", () => {
  const base = newSave();
  const save = { ...base, unlocked: ["olly", "stack"], feats: { ...base.feats, evolutions: 95, evolved: ["kick"] }, characters: { stack: { runs: 3, wins: 1, bestStage: 15 } } };
  const r = parseSave(serializeSave(save));
  expect(r.ok && r.save.feats.evolutions).toBe(95);
  expect(r.ok && r.save.characters.stack).toMatchObject({ runs: 3, wins: 1, bestStage: 15 });
  const old = JSON.parse(serializeSave(save)) as { feats: { evolutions?: number; evolved: string[] } };
  delete old.feats.evolutions;
  const o = parseSave(JSON.stringify(old));
  expect(o.ok && o.save.feats.evolutions).toBe(1);
});
