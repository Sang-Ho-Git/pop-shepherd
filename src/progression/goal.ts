import { CHARACTERS } from "../data/index.ts";
import { starsOf } from "./mastery.ts";
import type { SaveData } from "./save.ts";
import { nextUnlock } from "./unlocks.ts";
import type { UnlockCondition } from "./unlocks.ts";

/**
 * 다음 목표 한 가지: 잠긴 캐릭터가 있으면 가장 가까운 해금,
 * 다 열렸으면 열린 캐릭터의 솜씨 별 중 가장 많이 채운 것. 첫 판 전에는 없고, 다 채운 뒤에는 주간 도전.
 */
export type Goal =
  | { kind: "unlock"; char: string; cond: UnlockCondition }
  | { kind: "star"; char: string; text: string; value?: number; goal?: number }
  | { kind: "weekly" };

export function nextGoal(save: SaveData): Goal | null {
  if (save.runs === 0) return null;
  const near = nextUnlock(save);
  if (near) return { kind: "unlock", char: near.id, cond: near.cond };
  let best: { g: Goal; p: number } | null = null;
  for (const id of Object.keys(CHARACTERS)) {
    for (const s of starsOf(save, id)) {
      if (s.done) continue;
      // 진행도가 없는 별: 완주 별은 가장 멀리 간 만큼, 하드 별은 완주해 본 캐릭터면 절반
      const rec = save.characters[id];
      const p = s.goal !== undefined ? (s.value ?? 0) / s.goal : s.id === "clear" ? (rec?.bestStage ?? 0) / 15 : (rec?.wins ?? 0) > 0 ? 0.5 : 0;
      if (!best || p > best.p) best = { g: { kind: "star", char: id, text: s.text, ...(s.goal !== undefined ? { value: s.value, goal: s.goal } : {}) }, p };
    }
  }
  // 별까지 다 채운 사람에게는 주마다 새로 받는 도장
  return best?.g ?? (save.wins > 0 ? { kind: "weekly" } : null);
}
