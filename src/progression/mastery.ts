import masteryJson from "../../data/mastery.json" with { type: "json" };
import { CHARACTERS } from "../data/index.ts";
import type { SaveData } from "./save.ts";
import type { RunStats } from "./unlocks.ts";

/**
 * 캐릭터 솜씨 별: 캐릭터마다 남는 목표 다섯. 세이브의 기록만 보고 판정한다.
 * 보상은 장식뿐이다 (카드 테두리, 판 안 발밑 반짝임). 능력치는 주지 않는다.
 */
export interface StarDef {
  id: string;
  kind: "wins" | "hard" | "endless" | "branches" | "own";
  n?: number;
}
export interface OwnTask {
  stat: keyof RunStats;
  n: number;
  text: string;
}
export const MASTERY = masteryJson as { stars: StarDef[]; own: Record<string, OwnTask> };

/** 발밑 반짝임이 붙는 별 수, 다 모은 별 수 */
export const SHINE_STARS = 3;
export const FULL_STARS = MASTERY.stars.length;

export interface Star {
  id: string;
  done: boolean;
  /** 할 일 (화면 글) */
  text: string;
  /** 지금 값과 목표 (여러 번 해야 하는 과제에만) */
  value?: number;
  goal?: number;
}

export function starsOf(save: SaveData, characterId: string): Star[] {
  const rec = save.characters[characterId];
  return MASTERY.stars.map((s): Star => {
    switch (s.kind) {
      case "wins":
        return { id: s.id, done: (rec?.wins ?? 0) > 0, text: "15스테이지 완주" };
      case "hard":
        return { id: s.id, done: save.feats.hardWinners.includes(characterId), text: "하드 모드 완주" };
      case "endless": {
        const goal = s.n!;
        const value = Math.min(goal, rec?.endlessBest ?? 0);
        return { id: s.id, done: value >= goal, text: `끝없는 밤 ${goal}스테이지`, value, goal };
      }
      case "branches": {
        const start = CHARACTERS[characterId]!.startWeapon;
        const value = ["A", "B"].filter((b) => save.feats.evoBranches.includes(`${start}:${b}`)).length;
        return { id: s.id, done: value >= 2, text: "시작 무기를 두 갈래 모두 진화", value, goal: 2 };
      }
      case "own": {
        const task = MASTERY.own[characterId]!;
        const value = Math.min(task.n, rec?.bests?.[task.stat] ?? 0);
        return { id: s.id, done: value >= task.n, text: task.text, value, goal: task.n };
      }
    }
  });
}

export function starCount(save: SaveData, characterId: string): number {
  return starsOf(save, characterId).filter((s) => s.done).length;
}
