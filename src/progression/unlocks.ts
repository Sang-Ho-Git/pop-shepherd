import unlocksJson from "../../data/unlocks.json" with { type: "json" };
import { CHARACTERS } from "../data/index.ts";
import type { SaveData } from "./save.ts";
import type { Game } from "../core/types.ts";

/**
 * 캐릭터 해금 (런 밖). 처음에는 data/unlocks.json의 start만 열려 있고,
 * 나머지는 런 기록(세이브에 쌓인 최고 기록·누적 기록)이 조건 중 하나를 채우면 열린다.
 * 한 번 열린 캐릭터는 다시 잠기지 않는다.
 */

/** 런 하나에서 나오는 기록 중 해금에 쓰는 것 (런마다 누적과 최고를 세이브에 남긴다) */
export interface RunStats {
  poppedEnemies: number;
  /** 쿠션을 거쳐 터뜨린 팝 수 (색 공 규칙에서만 센다) */
  cushionPops: number;
  /** 그중 3쿠션 이상 */
  threeCushions: number;
  /** 가장 긴 연쇄 */
  maxChain: number;
  /** 색 폭탄을 터뜨린 횟수 */
  bombPops: number;
  /** 한 번에 BIG_POP마리 이상 터뜨린 팝 수 */
  bigPops: number;
  /** 연쇄가 LONG_CHAIN단계까지 이어진 횟수 */
  longChains: number;
  /** 주운 체리 수 */
  cherries: number;
  /** 한 번도 안 맞고 넘긴 스테이지 수 */
  cleanStages: number;
}
/** 누적 기록: 런 기록 + 클리어한 스테이지 수 합 */
export type RunTotals = RunStats & { reached: number };
export const RUN_STAT_KEYS = ["poppedEnemies", "cushionPops", "threeCushions", "maxChain", "bombPops", "bigPops", "longChains", "cherries", "cleanStages"] as const satisfies readonly (keyof RunStats)[];

/** 조건에 쓸 수 있는 기록: 런 기록 + 클리어 스테이지(reached), 런 수(runs) */
export type UnlockStat = keyof RunStats | "reached" | "runs" | "wins" | "evolved" | "winChars" | "hardWins" | "elites" | "evolutions" | "endlessBest" | "prankKinds";
/** evolved: 진화시켜 본 서로 다른 무기 수, winChars: 완주해 본 서로 다른 캐릭터 수, hardWins: 하드 완주 수, elites: 쓰러뜨린 엘리트 누적, evolutions: 진화 누적 횟수 (판마다 진화한 무기 수의 합) */
export const UNLOCK_STATS: readonly UnlockStat[] = [...RUN_STAT_KEYS, "reached", "runs", "wins", "evolved", "winChars", "hardWins", "elites", "evolutions", "endlessBest", "prankKinds"];

export interface UnlockCondition {
  /** best: 한 판 최고 기록, total: 모든 판 누적 */
  kind: "best" | "total";
  stat: UnlockStat;
  n: number;
  /** 이 캐릭터의 기록만 본다 (stat reached·runs·wins에만) */
  char?: string;
}
export interface UnlockRule {
  /** 이 중 하나만 채우면 열린다 */
  any: UnlockCondition[];
  /** 선택 화면에 보일 조건 글 */
  text: string;
  /** 보통 몇 판째에 열리는지 (캐릭터만. '다음 해금'을 고를 때 남은 판을 어림하는 데 쓴다) */
  at?: number;
}
export interface UnlockData {
  start: string[];
  characters: Record<string, UnlockRule>;
  /** 무기 해금 (12/4): 여기 적힌 무기는 조건을 채우기 전에는 새 무기로 나오지 않는다. 적히지 않은 무기는 처음부터 열려 있다 */
  weapons?: Record<string, UnlockRule>;
  /** 하드 모드 해금 */
  hard?: UnlockRule;
}
export const UNLOCKS = unlocksJson as UnlockData;

export function emptyRunStats(): RunStats {
  return { poppedEnemies: 0, cushionPops: 0, threeCushions: 0, maxChain: 0, bombPops: 0, bigPops: 0, longChains: 0, cherries: 0, cleanStages: 0 };
}
/** 스테이지 하나가 끝났을 때 판 기록에 더할 값 (시뮬과 화면이 같이 쓴다) */
export function stageExtras(s: Game["stats"], cleared: boolean): Pick<RunStats, "bombPops" | "bigPops" | "longChains" | "cherries" | "cleanStages"> {
  return { bombPops: s.bombPops, bigPops: s.bigPops, longChains: s.longChains, cherries: s.milkPicked, cleanStages: cleared && s.damageTaken === 0 ? 1 : 0 };
}
export function emptyTotals(): RunTotals {
  return { ...emptyRunStats(), reached: 0 };
}

/** 세이브에서 조건 하나의 현재 값 */
export function statValue(save: SaveData, kind: UnlockCondition["kind"], stat: UnlockStat, char?: string): number {
  if (char !== undefined) {
    const rec = save.characters[char];
    return stat === "reached" ? (rec?.bestStage ?? 0) : stat === "wins" ? (rec?.wins ?? 0) : stat === "runs" ? (rec?.runs ?? 0) : 0;
  }
  if (stat === "wins") return save.wins;
  // 아래 셋은 세이브에 이미 있는 기록으로 센다 (옛 세이브도 그대로 판정된다)
  if (stat === "evolved") return save.feats.evolved.length;
  if (stat === "winChars") return Object.values(save.characters).filter((c) => c.wins > 0).length;
  if (stat === "hardWins") return save.hardWins;
  if (stat === "elites") return save.feats.elites;
  if (stat === "evolutions") return save.feats.evolutions;
  if (stat === "endlessBest") return save.endlessBest;
  // 오늘의 도전을 끝낸 적이 있으면 장난 하나로 친다
  if (stat === "prankKinds") return save.feats.prankKinds.length + (save.daily.days > 0 ? 1 : 0);
  if (stat === "runs") return save.runs; // 한 판 최고 런 수는 뜻이 없으니 best도 누적으로 본다
  if (stat === "reached") return kind === "best" ? save.bestStage : save.totals.reached;
  return kind === "best" ? save.bests[stat] : save.totals[stat];
}

export function conditionMet(save: SaveData, c: UnlockCondition): boolean {
  return statValue(save, c.kind, c.stat, c.char) >= c.n;
}

/** 조건 하나의 진행 (0~1) */
export function conditionProgress(save: SaveData, c: UnlockCondition): number {
  return c.n <= 0 ? 1 : Math.min(1, statValue(save, c.kind, c.stat, c.char) / c.n);
}

/** 기록만으로 열려야 하는 캐릭터 (처음부터 열린 캐릭터 포함, 데이터 순서) */
export function earnedUnlocks(save: SaveData): string[] {
  const out = UNLOCKS.start.filter((id) => CHARACTERS[id]);
  for (const [id, rule] of Object.entries(UNLOCKS.characters)) {
    if (!CHARACTERS[id] || out.includes(id)) continue;
    if (rule.any.some((c) => conditionMet(save, c))) out.push(id);
  }
  return out;
}

/**
 * 세이브의 해금 목록을 기록에 맞게 고친다: 이미 열린 것은 그대로(없어진 캐릭터만 버린다),
 * 조건을 채운 것과 해본 적 있는 캐릭터(runs > 0)는 연다. 해금 규칙이 없는 캐릭터(새로 추가했는데 규칙을 안 적은 경우)도 연다.
 */
export function refreshUnlocks(save: SaveData): string[] {
  const set = new Set(save.unlocked.filter((id) => CHARACTERS[id]));
  for (const id of earnedUnlocks(save)) set.add(id);
  for (const [id, rec] of Object.entries(save.characters)) if (CHARACTERS[id] && rec.runs > 0) set.add(id);
  for (const id of Object.keys(CHARACTERS)) if (!UNLOCKS.start.includes(id) && !UNLOCKS.characters[id]) set.add(id);
  return Object.keys(CHARACTERS).filter((id) => set.has(id)).sort((a, b) => order(a) - order(b));
}

/** 데이터 순서 (start 먼저, 그다음 해금 규칙 순) */
function order(id: string): number {
  const all = [...UNLOCKS.start, ...Object.keys(UNLOCKS.characters)];
  const i = all.indexOf(id);
  return i < 0 ? all.length : i;
}

export function isCharacterUnlocked(save: SaveData, id: string): boolean {
  return save.unlocked.includes(id);
}

/**
 * 아직 잠긴 캐릭터 중 가장 가까이 온 것과 그 조건 (다 열렸으면 null).
 * 비율만 보면 '하드 완주 1/2'처럼 드물게 오르는 조건이 늘 앞서므로, 남은 비율 × 보통 열리는 판수(at)로 남은 판을 어림해 가장 작은 것을 고른다.
 */
export function nextUnlock(save: SaveData): { id: string; cond: UnlockCondition } | null {
  let best: { id: string; cond: UnlockCondition; left: number } | null = null;
  for (const [id, rule] of Object.entries(UNLOCKS.characters)) {
    if (!CHARACTERS[id] || isCharacterUnlocked(save, id)) continue;
    for (const cond of rule.any) {
      const left = (1 - conditionProgress(save, cond)) * (rule.at ?? 10);
      if (!best || left < best.left) best = { id, cond, left };
    }
  }
  return best && { id: best.id, cond: best.cond };
}

/** 런 기록 전후로 새로 열린 캐릭터 */
export function newlyUnlocked(before: SaveData, after: SaveData): string[] {
  return after.unlocked.filter((id) => !before.unlocked.includes(id));
}

/* ───────── 무기 해금·하드 모드 (12/4) ─────────
 * 캐릭터와 달리 세이브에 목록을 따로 두지 않는다: 기록(누적·최고)은 줄지 않으므로 그때그때 조건으로 판정해도 다시 잠기지 않는다.
 */

function ruleMet(save: SaveData, rule: UnlockRule | undefined): boolean {
  return !rule || rule.any.some((c) => conditionMet(save, c));
}

export function isWeaponUnlocked(save: SaveData, weaponId: string): boolean {
  return ruleMet(save, UNLOCKS.weapons?.[weaponId]);
}

/** 아직 잠긴 무기 id (게임 설정의 lockedWeapons로 넘긴다) */
export function lockedWeapons(save: SaveData): string[] {
  return Object.keys(UNLOCKS.weapons ?? {}).filter((id) => !isWeaponUnlocked(save, id));
}

export function isHardUnlocked(save: SaveData): boolean {
  return ruleMet(save, UNLOCKS.hard);
}

/** 런 기록 전후로 새로 열린 무기와 하드 모드 */
export function newlyUnlockedExtras(before: SaveData, after: SaveData): { weapons: string[]; hard: boolean; endless: boolean } {
  const was = lockedWeapons(before);
  const now = lockedWeapons(after);
  // 끝없는 밤은 일반 모드를 처음 완주하면 열린다 (endless.ts isEndlessUnlocked)
  return { weapons: was.filter((id) => !now.includes(id)), hard: !isHardUnlocked(before) && isHardUnlocked(after), endless: before.wins === 0 && after.wins > 0 };
}
