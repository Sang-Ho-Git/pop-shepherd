/**
 * 주간 도전: 오늘의 도전과 같은 틀을 한 주 동안 고정한다 (시드·캐릭터·장난 둘·시작 덤).
 * 여러 번 다시 해 보며 익히는 판이라, 그 주의 최고 기록과 도장(동·은·금)만 남긴다.
 * 도장은 주마다 새로 받을 수 있어, 다 연 사람에게도 끝이 없다.
 */
import { CHARACTERS } from "../data/index.ts";
import { Rng } from "../core/rng.ts";
import { better, BOONS, challengeSeed, dailyKey, HISTORY, readRecords } from "./daily.ts";
import type { BoonId, DailyChallenge, DailyRecord } from "./daily.ts";
import { PRANK_IDS, validPranks } from "./pranks.ts";
import { refreshUnlocks } from "./unlocks.ts";
import type { SaveData } from "./save.ts";

/** 도장: 넘긴 스테이지(금은 완주)와 그 주에 처음 받을 때의 코인 */
export const STAMPS = [
  { name: "동 도장", stage: 5, coins: 60 },
  { name: "은 도장", stage: 10, coins: 90 },
  { name: "금 도장", stage: 15, coins: 150 },
] as const;

export interface WeeklySave {
  /** 주(월요일 날짜)마다 최고 기록 하나 (새 주가 앞, HISTORY개까지) */
  history: DailyRecord[];
  /** 지금까지 받은 도장 수 [동, 은, 금] */
  stamps: [number, number, number];
}

export const emptyWeekly = (): WeeklySave => ({ history: [], stamps: [0, 0, 0] });

/** 그 주 월요일의 날짜 (기기의 현지 날짜) */
export function weekKey(d: Date): string {
  const monday = new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  return dailyKey(monday);
}

export function weeklyChallenge(monday: string): DailyChallenge {
  const seed = challengeSeed(`pangclub-week-${monday}`);
  const rng = new Rng(seed);
  const character = rng.pick(Object.keys(CHARACTERS));
  // 늘 장난 둘. 따끔따끔은 겹치면 너무 어려워 뺀다
  const pool = PRANK_IDS.filter((p) => p !== "prickly");
  const first = rng.pick(pool);
  const second = rng.pick(pool.filter((p) => p !== first));
  const boon = rng.pick(Object.keys(BOONS) as BoonId[]);
  return { date: monday, seed, character, pranks: validPranks([first, second]), boon, week: true };
}

/** 그 기록이 받는 도장 수 (0~3) */
export const stampsOf = (r: DailyRecord | undefined): number => (r ? STAMPS.filter((s, i) => (i === 2 ? r.won : r.reached >= s.stage)).length : 0);

/** 끝낸 판을 적는다. gained는 이번에 새로 받은 도장(0 동, 1 은, 2 금), bonus는 그 코인 */
export function recordWeekly(save: SaveData, r: DailyRecord): { save: SaveData; bonus: number; best: boolean; gained: number[] } {
  const w = save.weekly;
  const prev = w.history.find((x) => x.date === r.date);
  const best = !prev || better(r, prev);
  const history = [best ? r : prev!, ...w.history.filter((x) => x.date !== r.date)].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, HISTORY);
  const gained: number[] = [];
  for (let i = stampsOf(prev); i < stampsOf(best ? r : prev); i++) gained.push(i);
  const stamps = w.stamps.map((n, i) => n + (gained.includes(i) ? 1 : 0)) as WeeklySave["stamps"];
  const bonus = gained.reduce((sum, i) => sum + STAMPS[i]!.coins, 0);
  const kinds = r.won ? [...new Set([...save.feats.prankKinds, ...weeklyChallenge(r.date).pranks])].sort() : save.feats.prankKinds;
  const next: SaveData = { ...save, coins: save.coins + bonus, feats: { ...save.feats, prankKinds: kinds }, weekly: { history, stamps } };
  return { save: { ...next, unlocked: refreshUnlocks(next) }, bonus, best, gained };
}

export function readWeekly(v: unknown): WeeklySave {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const list = Array.isArray(r.stamps) ? r.stamps : [];
  const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
  return { history: readRecords(r.history), stamps: [num(list[0]), num(list[1]), num(list[2])] };
}
