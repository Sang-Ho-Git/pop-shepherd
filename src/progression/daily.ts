/**
 * 오늘의 도전: 날짜(기기의 현지 날짜)로 정해지는 하루 한 판. 서버 없이 같은 날이면 누구에게나 같은 조건이다.
 *  - 캐릭터, 장난 규칙, 시작 덤, 판 시드가 날짜에서 나온다 (잠긴 캐릭터·무기도 쓴다)
 *  - 영구 강화는 모두 같은 표준 상태(STANDARD_COINS어치)다. 세이브의 강화와 상관없다
 *  - 일반 모드 기록·해금에는 넣지 않고, 그날의 최고 기록과 하루 한 번의 코인 덤만 남긴다
 */
import { CHARACTERS } from "../data/index.ts";
import { Rng } from "../core/rng.ts";
import { applyMeta } from "./meta.ts";
import type { MetaSpecials } from "./meta.ts";
import type { CharacterDef } from "../core/types.ts";
import { PRANK_IDS, validPranks } from "./pranks.ts";
import type { PrankId } from "./pranks.ts";
import { botSpend, newSave, profileOf } from "./save.ts";
import { refreshUnlocks } from "./unlocks.ts";
import type { SaveData } from "./save.ts";

export const STANDARD_COINS = 2500;
/** 남겨 두는 지난 기록 수 */
export const HISTORY = 7;
/** 하루 첫 완료의 코인 덤: base + 넘긴 스테이지 × perStage */
export const DAILY_BONUS = { base: 30, perStage: 5 } as const;

export const BOONS = {
  pouch: { name: "넉넉한 주머니", desc: "골드 250을 들고 시작한다" },
  veteran: { name: "손에 익은 무기", desc: "시작 무기가 Lv3이다" },
  second: { name: "한 번 더", desc: "쓰러져도 한 번 일어난다" },
  sturdy: { name: "튼튼한 방울막", desc: "최대 체력이 20% 많다" },
} as const;
export type BoonId = keyof typeof BOONS;

export interface DailyChallenge {
  date: string;
  seed: number;
  character: string;
  pranks: PrankId[];
  boon: BoonId;
  /** 주간 도전 (date는 그 주 월요일) */
  week?: boolean;
}

export interface DailyRecord {
  date: string;
  /** 넘긴 스테이지 */
  reached: number;
  won: boolean;
  /** 판 시간(초)과 터뜨린 수 */
  time: number;
  pops: number;
  character: string;
  /** 조준 도움을 켜고 한 기록 */
  assist?: boolean;
}

export interface DailySave {
  /** 날짜마다 그날의 최고 기록 하나 (새 날짜가 앞, HISTORY개까지) */
  history: DailyRecord[];
  /** 도전을 끝낸 날 수, 코인 덤을 마지막으로 받은 날 */
  days: number;
  bonusDate: string;
}

export const emptyDaily = (): DailySave => ({ history: [], days: 0, bonusDate: "" });

export const isDailyUnlocked = (save: SaveData): boolean => save.wins > 0;

/** 기기의 현지 날짜 YYYY-MM-DD */
export function dailyKey(d: Date): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** 날짜 글에서 뽑는 판 시드 */
export const challengeSeed = (text: string): number => (hash(text) % 1_000_000) + 1;

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

export function dailyChallenge(date: string): DailyChallenge {
  const seed = challengeSeed(`pangclub-${date}`);
  const rng = new Rng(seed);
  const character = rng.pick(Object.keys(CHARACTERS));
  const first = rng.pick(PRANK_IDS);
  // 둘째 장난은 셋 중 하루꼴. 따끔따끔(닿는 피해)은 혼자만 건다 (겹치면 너무 어렵다)
  const second = rng.next() < 0.34 && first !== "prickly" ? rng.pick(PRANK_IDS.filter((p) => p !== first && p !== "prickly")) : null;
  const boon = rng.pick(Object.keys(BOONS) as BoonId[]);
  return { date, seed, character, pranks: validPranks(second ? [first, second] : [first]), boon };
}

/** 모두 같은 표준 강화에 그날의 시작 덤을 얹은 것 */
export function dailyMeta(c: DailyChallenge): { character: CharacterDef; specials: MetaSpecials } {
  const spent = botSpend({ ...newSave(), coins: STANDARD_COINS }, c.character);
  const m = applyMeta(CHARACTERS[c.character]!, profileOf(spent, c.character));
  const specials = { ...m.specials };
  let character = m.character;
  if (c.boon === "pouch") specials.startGold += 250;
  if (c.boon === "veteran") specials.startWeaponLevel = Math.max(specials.startWeaponLevel, 3);
  if (c.boon === "second") specials.revives += 1;
  if (c.boon === "sturdy") character = { ...character, stats: { ...character.stats, max_hp: Math.round(character.stats.max_hp * 1.2) } };
  return { character, specials };
}

/** a가 b보다 나은 기록인가: 멀리 갔는가 → (완주끼리면) 빨랐는가, 아니면 많이 터뜨렸는가 */
export function better(a: DailyRecord, b: DailyRecord): boolean {
  if (a.reached !== b.reached) return a.reached > b.reached;
  if (a.won && b.won) return a.time < b.time;
  return a.pops > b.pops;
}

/** 끝낸 판을 적는다. bonus는 이번에 받은 코인 덤 (그날 첫 완료만) */
export function recordDaily(save: SaveData, r: DailyRecord): { save: SaveData; bonus: number; best: boolean } {
  const d = save.daily;
  const prev = d.history.find((x) => x.date === r.date);
  const best = !prev || better(r, prev);
  const history = [best ? r : prev!, ...d.history.filter((x) => x.date !== r.date)].sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, HISTORY);
  // 한 스테이지도 못 넘긴 판(바로 접기)은 '완료'로 치지 않는다
  const first = r.reached >= 1 && d.bonusDate !== r.date;
  const bonus = first ? DAILY_BONUS.base + DAILY_BONUS.perStage * r.reached : 0;
  // 완주한 도전의 장난은 해 본 장난에 남고, 장난으로 열리는 캐릭터는 여기서도 열린다
  const kinds = r.won ? [...new Set([...save.feats.prankKinds, ...dailyChallenge(r.date).pranks])].sort() : save.feats.prankKinds;
  const next: SaveData = { ...save, coins: save.coins + bonus, feats: { ...save.feats, prankKinds: kinds }, daily: { ...d, history, days: d.days + (first ? 1 : 0), bonusDate: first ? r.date : d.bonusDate } };
  return {
    save: { ...next, unlocked: refreshUnlocks(next) },
    bonus,
    best,
  };
}

/** 세이브에서 읽은 도전 기록 목록 (깨진 것은 버린다) */
export function readRecords(v: unknown): DailyRecord[] {
  const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
  const str = (x: unknown): string => (typeof x === "string" ? x : "");
  return (Array.isArray(v) ? v : [])
    .filter((x): x is Record<string, unknown> => !!x && typeof x === "object" && /^\d{4}-\d\d-\d\d$/.test(str((x as Record<string, unknown>).date)))
    .map((x) => ({ date: str(x.date), reached: Math.min(15, num(x.reached)), won: x.won === true, time: num(x.time), pops: num(x.pops), character: str(x.character), ...(x.assist === true ? { assist: true } : {}) }))
    .slice(0, HISTORY);
}

export function readDaily(v: unknown): DailySave {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const num = (x: unknown): number => (typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.floor(x) : 0);
  const str = (x: unknown): string => (typeof x === "string" ? x : "");
  const history = readRecords(r.history);
  return { history, days: num(r.days), bonusDate: str(r.bonusDate) };
}
