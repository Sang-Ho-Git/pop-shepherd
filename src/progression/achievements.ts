import { CHARACTERS, WEAPONS } from "../data/index.ts";
import { DECOR } from "./decor.ts";
import { PRANK_IDS } from "./pranks.ts";
import type { SaveData } from "./save.ts";
import { treeProgress } from "./save.ts";
import { FULL_STARS, SHINE_STARS, starCount } from "./mastery.ts";

/**
 * 스팀 업적. 달성 판정은 세이브만 보는 순수 함수(earned)다.
 * 판 안에서만 알 수 있는 것(레벨·진화·무피해 등)은 withLive로 세이브에 접어 넣고 판정한다.
 * 그래서 옛 세이브도 남은 기록으로 채운 업적은 다음 실행에서 소급해 달성된다.
 * 새 업적을 더하면 docs/achievements.md와 desktop/main.cjs의 점검 목록도 고친다 (tests/desktop.test.ts가 본다).
 */

export const THRESHOLD = {
  chainEasy: 6,
  chainHard: 12,
  level: 40,
  /** 무피해로 인정하는 가장 앞 스테이지 (1·2스테이지는 너무 쉽다) */
  noHitFromStage: 3,
  missions: 3,
  popped: 50_000,
  elites: 100,
  bossStage: 5,
  /** 끝없는 밤 업적 두 개 (넘긴 스테이지 수) */
  endlessFirst: 20,
  endlessSecond: 25,
  pranks: 3,
  /** 금 도장을 받은 주의 수 */
  goldWeeks: 4,
  stamps: 10,
} as const;

/** 판 안에서만 알 수 있어 세이브에 따로 남기는 기록 (옛 세이브에는 없어 0·빈 값) */
export interface Feats {
  /** 누적 엘리트 처치 */
  elites: number;
  /** 한 판 최고 레벨, 한 판에서 성공한 도전 수의 최고 */
  level: number;
  missions: number;
  /** 무피해로 넘긴 적(1), 보스를 쓰러뜨린 적(1) */
  noHit: number;
  boss: number;
  /** 한 번이라도 진화시킨 무기 */
  evolved: string[];
  /** 진화 누적 횟수 (판마다 진화한 무기 수의 합. 없던 세이브는 진화해 본 종류 수) */
  evolutions: number;
  /** 진화시켜 본 "무기:갈래" (솜씨 별: 시작 무기의 두 갈래) */
  evoBranches: string[];
  /** 켜고 완주해 본 장난 (오늘의 도전 완주 포함). 캐릭터 해금 */
  prankKinds: string[];
  /** 하드로 완주한 캐릭터 */
  hardWinners: string[];
}

export function emptyFeats(): Feats {
  return { elites: 0, level: 0, missions: 0, noHit: 0, boss: 0, evolved: [], evolutions: 0, evoBranches: [], prankKinds: [], hardWinners: [] };
}

/** 지금 하고 있는 판에서 아직 세이브에 안 적힌 것 */
export interface Live {
  popped?: number;
  maxChain?: number;
  elites?: number;
  level?: number;
  missions?: number;
  noHit?: boolean;
  boss?: boolean;
  evolved?: string[];
  /** 진화한 무기의 "무기:갈래" */
  evoBranches?: string[];
  /** 끝없는 밤에서 지금까지 넘긴 스테이지 수 */
  endlessReached?: number;
}

export function addFeats(f: Feats, l: Live): Feats {
  return {
    ...f,
    elites: f.elites + Math.max(0, l.elites ?? 0),
    level: Math.max(f.level, l.level ?? 0),
    missions: Math.max(f.missions, l.missions ?? 0),
    noHit: f.noHit || l.noHit ? 1 : 0,
    boss: f.boss || l.boss ? 1 : 0,
    evolutions: f.evolutions + (l.evolved?.length ?? 0),
    evoBranches: [...new Set([...f.evoBranches, ...(l.evoBranches ?? [])])].sort(),
    evolved: [...new Set([...f.evolved, ...(l.evolved ?? [])])].sort(),
  };
}

/** 지금 판의 기록을 접어 넣은 세이브 (판정용. 저장하지 않는다) */
export function withLive(save: SaveData, l: Live): SaveData {
  return {
    ...save,
    totals: { ...save.totals, poppedEnemies: save.totals.poppedEnemies + Math.max(0, l.popped ?? 0) },
    bests: { ...save.bests, maxChain: Math.max(save.bests.maxChain, l.maxChain ?? 0) },
    feats: addFeats(save.feats, l),
    endlessBest: Math.max(save.endlessBest, l.endlessReached ?? 0),
  };
}

export interface Achievement {
  /** 스팀 API 이름 */
  id: string;
  name: string;
  desc: string;
  met(s: SaveData): boolean;
}

const chars = (): string[] => Object.keys(CHARACTERS);
const unlock = (id: string, name: string): Achievement => ({ id: `UNLOCK_${id.toUpperCase()}`, name: `${name} 합류`, desc: `${name}을 연다`, met: (s) => s.unlocked.includes(id) });

/** 어느 캐릭터로든 장난을 가장 많이 켜고 완주한 수 */
export const prankBest = (s: SaveData): number => Math.max(0, ...Object.values(s.characters).map((c) => c.prankBest ?? 0));

export const ACHIEVEMENTS: Achievement[] = [
  { id: "WIN_RUN", name: "밤을 지켰다", desc: "15스테이지를 완주한다", met: (s) => s.wins > 0 },
  { id: "WIN_HARD", name: "매운 밤도 거뜬", desc: "하드 모드로 완주한다", met: (s) => s.hardWins > 0 },
  unlock("shepherd", "뽀글"),
  unlock("cue", "통통"),
  unlock("pale", "알록"),
  unlock("frost", "꽁꽁"),
  unlock("boomer", "펑펑"),
  unlock("breeze", "살랑"),
  unlock("spark", "파직"),
  unlock("sprout", "새록"),
  unlock("yoyo", "빙글"),
  unlock("twinkle", "총총"),
  unlock("prank", "까불"),
  unlock("gulp", "후룩"),
  unlock("echo", "야호"),
  { id: "CHAIN_6", name: "팡팡 연쇄", desc: `연쇄 ×${THRESHOLD.chainEasy}을 만든다`, met: (s) => s.bests.maxChain >= THRESHOLD.chainEasy },
  { id: "CHAIN_12", name: "연쇄 장인", desc: `연쇄 ×${THRESHOLD.chainHard}를 만든다`, met: (s) => s.bests.maxChain >= THRESHOLD.chainHard },
  { id: "LEVEL_40", name: "레벨 부자", desc: `한 판에서 레벨 ${THRESHOLD.level}이 된다`, met: (s) => s.feats.level >= THRESHOLD.level },
  { id: "NO_HIT_STAGE", name: "털끝 하나 안 닿고", desc: `${THRESHOLD.noHitFromStage}스테이지부터, 한 번도 안 맞고 넘긴다`, met: (s) => s.feats.noHit > 0 },
  { id: "FIRST_EVOLVE", name: "반짝 진화", desc: "무기를 진화시킨다", met: (s) => s.feats.evolved.length > 0 },
  { id: "FIRST_BOSS", name: "첫 대장 처치", desc: `${THRESHOLD.bossStage}스테이지 보스를 쓰러뜨린다`, met: (s) => s.feats.boss > 0 || s.bestStage >= THRESHOLD.bossStage },
  { id: "MISSION_3", name: "도전왕", desc: `한 판에서 도전에 ${THRESHOLD.missions}번 성공한다`, met: (s) => s.feats.missions >= THRESHOLD.missions },
  { id: "POP_50000", name: "방울 5만 팡", desc: `방울을 모두 합쳐 ${THRESHOLD.popped.toLocaleString("ko-KR")}마리 터뜨린다`, met: (s) => s.totals.poppedEnemies >= THRESHOLD.popped },
  { id: "ELITE_100", name: "엘리트 해결사", desc: `엘리트를 모두 합쳐 ${THRESHOLD.elites}마리 쓰러뜨린다`, met: (s) => s.feats.elites >= THRESHOLD.elites },
  { id: "ALL_EVOLVE", name: "진화 도감", desc: `무기 ${Object.keys(WEAPONS).length}종을 모두 한 번씩 진화시킨다`, met: (s) => Object.keys(WEAPONS).every((id) => s.feats.evolved.includes(id)) },
  { id: "META_FULL", name: "끝까지 키웠다", desc: "한 캐릭터의 영구 강화를 100% 채운다", met: (s) => chars().some((c) => treeProgress(s, c) >= 1) },
  { id: "ALL_WIN", name: "열네 친구의 밤", desc: "열네 캐릭터 모두로 완주한다", met: (s) => chars().every((c) => (s.characters[c]?.wins ?? 0) > 0) },
  { id: "ALL_HARD_WIN", name: "열네 친구의 매운 밤", desc: "열네 캐릭터 모두로 하드를 완주한다", met: (s) => chars().every((c) => s.feats.hardWinners.includes(c)) },
  { id: "STAR_FIVE", name: "별 다섯 친구", desc: "한 캐릭터의 솜씨 별 다섯을 모두 채운다", met: (s) => chars().some((c) => starCount(s, c) >= FULL_STARS) },
  { id: "STAR_ALL", name: "모두의 별 셋", desc: "모든 캐릭터의 솜씨 별을 셋 이상 채운다", met: (s) => chars().every((c) => starCount(s, c) >= SHINE_STARS) },
];

ACHIEVEMENTS.push(
  { id: "ENDLESS_20", name: "잠 못 드는 밤", desc: `끝없는 밤에서 ${THRESHOLD.endlessFirst}스테이지를 넘긴다`, met: (s) => s.endlessBest >= THRESHOLD.endlessFirst },
  { id: "ENDLESS_25", name: "새벽이 올 때까지", desc: `끝없는 밤에서 ${THRESHOLD.endlessSecond}스테이지를 넘긴다`, met: (s) => s.endlessBest >= THRESHOLD.endlessSecond },
  { id: "PRANK_3", name: "장난꾸러기", desc: `오늘의 장난을 ${THRESHOLD.pranks}개 이상 켜고 완주한다`, met: (s) => prankBest(s) >= THRESHOLD.pranks },
  { id: "PRANK_ALL", name: "장난의 달인", desc: "오늘의 장난을 모두 켜고 완주한다", met: (s) => prankBest(s) >= PRANK_IDS.length },
);

ACHIEVEMENTS.push(
  { id: "DAILY_FIRST", name: "오늘도 팡", desc: "오늘의 도전을 한 번 끝낸다", met: (s) => s.daily.days >= 1 },
  { id: "DAILY_7", name: "일곱 번의 오늘", desc: "서로 다른 날 7번 오늘의 도전을 끝낸다", met: (s) => s.daily.days >= 7 },
);

const stampTotal = (s: SaveData): number => s.weekly.stamps.reduce((a, n) => a + n, 0);

ACHIEVEMENTS.push(
  { id: "WEEKLY_FIRST", name: "이번 주의 첫 도장", desc: "주간 도전에서 도장을 처음 받는다", met: (s) => s.weekly.stamps[0] > 0 },
  { id: "WEEKLY_GOLD", name: "금빛 한 주", desc: "주간 도전에서 금 도장을 받는다", met: (s) => s.weekly.stamps[2] > 0 },
  { id: "WEEKLY_GOLD_4", name: "네 번의 금빛", desc: `서로 다른 주에 금 도장을 ${THRESHOLD.goldWeeks}번 받는다`, met: (s) => s.weekly.stamps[2] >= THRESHOLD.goldWeeks },
  { id: "WEEKLY_STAMPS_10", name: "도장 수집가", desc: `주간 도전 도장을 모두 합쳐 ${THRESHOLD.stamps}개 모은다`, met: (s) => stampTotal(s) >= THRESHOLD.stamps },
  { id: "ENDLESS_30", name: "보라색 한밤", desc: "끝없는 밤에서 30스테이지를 넘긴다", met: (s) => s.endlessBest >= 30 },
  { id: "DECOR_ALL", name: "방울 나라 꾸미기 왕", desc: `꾸미기 장식 ${DECOR.length}가지를 모두 산다`, met: (s) => DECOR.every((d) => s.decor.owned.includes(d.id)) },
);

/** 전용 그림을 그리기 전까지 그림을 빌려 쓰는 업적 (그림을 넣고 build-badges를 다시 돌리면 지운다) */
export const BADGE_STAND_IN: Record<string, string> = {
  WEEKLY_FIRST: "DAILY_FIRST",
  WEEKLY_GOLD: "DAILY_7",
  WEEKLY_GOLD_4: "DAILY_7",
  WEEKLY_STAMPS_10: "DAILY_7",
  ENDLESS_30: "ENDLESS_25",
  DECOR_ALL: "META_FULL",
};

/** 이 세이브의 기록이 채우는 업적 id */
export function earned(save: SaveData): string[] {
  return ACHIEVEMENTS.filter((a) => a.met(save)).map((a) => a.id);
}

/** 새로 달성한 업적을 세이브에 적는다. fresh가 비면 save는 그대로다 */
export function grant(save: SaveData, live: Live = {}): { save: SaveData; fresh: string[] } {
  const fresh = earned(withLive(save, live)).filter((id) => !save.achieved.includes(id));
  return { save: fresh.length > 0 ? { ...save, achieved: [...save.achieved, ...fresh] } : save, fresh };
}

export function achievementName(id: string): string {
  return ACHIEVEMENTS.find((a) => a.id === id)?.name ?? id;
}
