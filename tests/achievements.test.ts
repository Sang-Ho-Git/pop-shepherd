import { describe, expect, it } from "vitest";
import { CHARACTERS, META, WEAPONS } from "../src/data/index.ts";
import { ACHIEVEMENTS, earned, grant, THRESHOLD, withLive } from "../src/progression/achievements.ts";
import { DECOR } from "../src/progression/decor.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { emptyRunStats } from "../src/progression/unlocks.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import type { SaveData } from "../src/progression/save.ts";

const chars = Object.keys(CHARACTERS);
const base = newSave();
const best = (maxChain: number): SaveData => ({ ...base, bests: { ...base.bests, maxChain } });
const feats = (f: Partial<SaveData["feats"]>): SaveData => ({ ...base, feats: { ...base.feats, ...f } });
const winners = (ids: string[]): SaveData => ({ ...base, characters: Object.fromEntries(ids.map((c) => [c, { runs: 1, wins: 1, bestStage: 15 }])) });
const fullTree = (c: string): SaveData => ({ ...base, meta: { [c]: Object.fromEntries(nodesFor(c).map((n) => [n.id, n.maxLevel])) } });
const popped = (n: number): SaveData => ({ ...base, totals: { ...base.totals, poppedEnemies: n } });
const unlocked = (id: string): SaveData => ({ ...base, unlocked: ["olly", id] });

const stamps = (a: number, b: number, c: number): SaveData => ({ ...base, weekly: { history: [], stamps: [a, b, c] } });
const decor = (n: number): SaveData => ({ ...base, decor: { owned: DECOR.slice(0, n).map((d) => d.id), off: [] } });

/** 캐릭터마다 별 n개를 채운 세이브 (완주 → 하드 → 끝없는 밤 → 두 갈래 → 캐릭터 과제 차례) */
const mastered = (ids: string[], n: number): SaveData => ({
  ...base,
  characters: Object.fromEntries(ids.map((c) => [c, { runs: 1, wins: n >= 1 ? 1 : 0, bestStage: 15, endlessBest: n >= 3 ? 20 : 0, bests: n >= 5 ? { ...emptyRunStats(), poppedEnemies: 99999, cushionPops: 999, threeCushions: 999, maxChain: 99 } : undefined }])),
  feats: { ...base.feats, hardWinners: n >= 2 ? ids : [], evoBranches: n >= 4 ? ids.flatMap((c) => ["A", "B"].map((b) => `${CHARACTERS[c]!.startWeapon}:${b}`)) : [] },
});
/** 업적마다 [채운 세이브, 한 끗 모자란 세이브] */
const CASES: Record<string, [SaveData, SaveData]> = {
  WIN_RUN: [{ ...base, wins: 1 }, base],
  WIN_HARD: [{ ...base, hardWins: 1 }, { ...base, wins: 1 }],
  UNLOCK_SHEPHERD: [unlocked("shepherd"), base],
  UNLOCK_CUE: [unlocked("cue"), base],
  UNLOCK_PALE: [unlocked("pale"), base],
  UNLOCK_FROST: [unlocked("frost"), base],
  UNLOCK_BOOMER: [unlocked("boomer"), base],
  UNLOCK_BREEZE: [unlocked("breeze"), base],
  UNLOCK_SPARK: [unlocked("spark"), base],
  UNLOCK_SPROUT: [unlocked("sprout"), base],
  UNLOCK_YOYO: [unlocked("yoyo"), base],
  UNLOCK_TWINKLE: [unlocked("twinkle"), base],
  UNLOCK_PRANK: [unlocked("prank"), base],
  UNLOCK_GULP: [unlocked("gulp"), base],
  UNLOCK_ECHO: [unlocked("echo"), base],
  UNLOCK_STACK: [unlocked("stack"), base],
  UNLOCK_THUMP: [unlocked("thump"), base],
  CHAIN_6: [best(6), best(5)],
  CHAIN_12: [best(12), best(11)],
  LEVEL_40: [feats({ level: 40 }), feats({ level: 39 })],
  NO_HIT_STAGE: [feats({ noHit: 1 }), base],
  FIRST_EVOLVE: [feats({ evolved: ["kick"] }), base],
  FIRST_BOSS: [{ ...base, bestStage: THRESHOLD.bossStage }, { ...base, bestStage: THRESHOLD.bossStage - 1 }],
  MISSION_3: [feats({ missions: 3 }), feats({ missions: 2 })],
  POP_50000: [popped(50_000), popped(49_999)],
  ELITE_100: [feats({ elites: 100 }), feats({ elites: 99 })],
  ALL_EVOLVE: [feats({ evolved: Object.keys(WEAPONS) }), feats({ evolved: Object.keys(WEAPONS).slice(1) })],
  META_FULL: [fullTree("olly"), { ...base, meta: { olly: { [META.nodes[0]!.id]: 1 } } }],
  STAR_FIVE: [mastered(["olly"], 5), mastered(["olly"], 4)],
  STAR_ALL: [mastered(chars, 3), mastered(chars.slice(1), 3)],
  ALL_WIN: [winners(chars), winners(chars.slice(1))],
  ALL_HARD_WIN: [feats({ hardWinners: chars }), feats({ hardWinners: chars.slice(1) })],
  ENDLESS_20: [{ ...base, endlessBest: 20 }, { ...base, endlessBest: 19 }],
  ENDLESS_25: [{ ...base, endlessBest: 25 }, { ...base, endlessBest: 24 }],
  WEEKLY_FIRST: [stamps(1, 0, 0), base],
  WEEKLY_GOLD: [stamps(1, 1, 1), stamps(1, 1, 0)],
  WEEKLY_GOLD_4: [stamps(4, 4, 4), stamps(9, 9, 3)],
  WEEKLY_STAMPS_10: [stamps(4, 3, 3), stamps(4, 3, 2)],
  ENDLESS_30: [{ ...base, endlessBest: 30 }, { ...base, endlessBest: 29 }],
  DECOR_ALL: [decor(DECOR.length), decor(DECOR.length - 1)],
  DAILY_FIRST: [{ ...base, daily: { ...base.daily, days: 1 } }, base],
  DAILY_7: [{ ...base, daily: { ...base.daily, days: 7 } }, { ...base, daily: { ...base.daily, days: 6 } }],
  PRANK_3: [{ ...base, characters: { olly: { runs: 1, wins: 1, bestStage: 15, prankBest: 3 } } }, { ...base, characters: { olly: { runs: 1, wins: 1, bestStage: 15, prankBest: 2 } } }],
  PRANK_ALL: [{ ...base, characters: { cue: { runs: 1, wins: 1, bestStage: 15, prankBest: 6 } } }, { ...base, characters: { cue: { runs: 1, wins: 1, bestStage: 15, prankBest: 5 } } }],
};

describe("업적", () => {
  it("id는 대문자·숫자·밑줄이고 겹치지 않는다", () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[A-Z0-9_]+$/);
    expect(Object.keys(CASES).sort()).toEqual([...ids].sort());
  });

  it.each(Object.entries(CASES))("%s: 채우면 달성, 모자라면 아니다", (id, [yes, no]) => {
    expect(earned(yes)).toContain(id);
    expect(earned(no)).not.toContain(id);
  });

  it("새 세이브는 아무것도 없다", () => {
    expect(earned(newSave())).toEqual([]);
  });

  it("판 중의 기록으로 달성하고, 한 번만 알린다", () => {
    const first = grant(newSave(), { level: 40, maxChain: 6 });
    expect(first.fresh.sort()).toEqual(["CHAIN_6", "LEVEL_40"]);
    expect(grant(first.save, { level: 41, maxChain: 7 }).fresh).toEqual([]);
    // 판 중의 누적치는 지금 판 몫을 더해 본다 (저장된 누적은 그대로)
    const s = popped(49_000);
    expect(earned(withLive(s, { popped: 1000 }))).toContain("POP_50000");
    expect(s.totals.poppedEnemies).toBe(49_000);
  });

  it("런 기록이 업적용 기록을 남긴다 (하드 완주 캐릭터, 진화, 엘리트)", () => {
    const r = { character: "olly", reached: 15, won: true, hard: true, coins: 0, elites: 9, level: 44, missions: 2, noHit: true, boss: true, evolved: ["kick"] };
    const s = recordRun(recordRun(newSave(), r), { ...r, character: "cue", evolved: ["lasso", "kick"], level: 30 });
    expect(s.feats).toEqual({ elites: 18, level: 44, missions: 2, noHit: 1, boss: 1, evolved: ["kick", "lasso"], evolutions: 3, evoBranches: [], prankKinds: [], hardWinners: ["olly", "cue"] });
    const back = parseSave(serializeSave(s));
    if (!back.ok) throw new Error(back.error);
    expect(back.save.feats).toEqual(s.feats);
  });

  it("옛 세이브(업적 필드 없음)는 0·빈 값으로 읽고, 남은 기록으로 소급한다", () => {
    const r = parseSave('{"version":2,"wins":1,"hardWins":0,"bestStage":15,"characters":{"olly":{"runs":3,"wins":1,"bestStage":15}},"bests":{"maxChain":8},"totals":{"poppedEnemies":60000}}');
    if (!r.ok) throw new Error(r.error);
    expect(r.save.feats).toEqual(newSave().feats);
    expect(r.save.achieved).toEqual([]);
    expect(grant(r.save).fresh).toEqual(expect.arrayContaining(["WIN_RUN", "CHAIN_6", "FIRST_BOSS", "POP_50000"]));
  });

  it("업적 필드가 이상해도 안전한 값이 된다", () => {
    const r = parseSave('{"version":2,"feats":{"elites":-1,"level":"x","noHit":5,"evolved":[1,"kick","kick"],"hardWinners":7},"achieved":{"a":1}}');
    if (!r.ok) throw new Error(r.error);
    expect(r.save.feats).toEqual({ elites: 0, level: 0, missions: 0, noHit: 1, boss: 0, evolved: ["kick"], evolutions: 1, evoBranches: [], prankKinds: [], hardWinners: [] });
    expect(r.save.achieved).toEqual([]);
  });
});
