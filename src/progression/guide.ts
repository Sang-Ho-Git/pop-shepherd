import type { SaveData } from "./save.ts";

/**
 * 캐릭터별 '첫 판 길잡이'를 본 목록. 목록이 없는 옛 세이브는 해 본 캐릭터를 본 것으로 친다.
 * '다시 보기'는 빈 목록으로 만든다 (해 본 캐릭터도 다시 나온다).
 */
export const guidesSeen = (save: SaveData): string[] => save.guides ?? Object.keys(save.characters).filter((id) => save.characters[id]!.runs > 0);

export const wantsGuide = (save: SaveData, id: string): boolean => !guidesSeen(save).includes(id);

export function markGuide(save: SaveData, id: string): SaveData {
  const seen = guidesSeen(save);
  return { ...save, guides: seen.includes(id) ? seen : [...seen, id] };
}
