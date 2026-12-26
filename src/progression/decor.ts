/**
 * 방울 나라 꾸미기: 코인으로 메뉴 배경에 놓는 장식을 모은다. 게임의 힘은 바꾸지 않는다 (영구 강화를 다 찍은 뒤 코인 쓸 곳).
 * 값의 합은 11,000코인: 완주 한 판이 400 안팎이라 30판쯤 모으면 다 산다.
 */
import type { SaveData } from "./save.ts";

export const DECOR = [
  { id: "flags", name: "축제 장식 끈", desc: "하늘에 걸린 세모 색종이", price: 400 },
  { id: "fireflies", name: "밤 불빛", desc: "어두운 구석에 깜빡이는 불빛", price: 600 },
  { id: "flowers", name: "꽃밭", desc: "발치에 핀 색색의 꽃", price: 700 },
  { id: "balloons", name: "풍선 다발", desc: "하늘로 떠오르는 풍선", price: 900 },
  { id: "trees", name: "막대사탕 나무", desc: "양옆에 선 사탕 나무", price: 1000 },
  { id: "friends", name: "방울 친구들", desc: "아래에서 통통 튀는 방울", price: 1100 },
  { id: "lanterns", name: "별 등불", desc: "위에서 흔들리는 등불", price: 1200 },
  { id: "meteors", name: "흐르는 별", desc: "이따금 흐르는 별빛", price: 1300 },
  { id: "rainbow", name: "밤 무지개", desc: "하늘에 걸린 옅은 무지개", price: 1800 },
  { id: "aurora", name: "오로라", desc: "하늘에 일렁이는 빛의 띠", price: 2000 },
] as const;

export type DecorId = (typeof DECOR)[number]["id"];

export interface DecorSave {
  owned: string[];
  /** 샀지만 지금은 숨긴 것 */
  off: string[];
}

export const emptyDecor = (): DecorSave => ({ owned: [], off: [] });

const known = (v: unknown): string[] => (Array.isArray(v) ? DECOR.map((d) => d.id as string).filter((id) => v.includes(id)) : []);

export function readDecor(v: unknown): DecorSave {
  const r = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const owned = known(r.owned);
  return { owned, off: known(r.off).filter((id) => owned.includes(id)) };
}

/** 지금 배경에 놓을 장식 */
export const shownDecor = (save: SaveData): DecorId[] => DECOR.map((d) => d.id).filter((id) => save.decor.owned.includes(id) && !save.decor.off.includes(id));

/** 사기. 이미 있거나 코인이 모자라면 그대로 */
export function buyDecor(save: SaveData, id: string): SaveData {
  const d = DECOR.find((x) => x.id === id);
  if (!d || save.decor.owned.includes(id) || save.coins < d.price) return save;
  return { ...save, coins: save.coins - d.price, decor: { ...save.decor, owned: [...save.decor.owned, id] } };
}

export function toggleDecor(save: SaveData, id: string): SaveData {
  if (!save.decor.owned.includes(id)) return save;
  const off = save.decor.off.includes(id) ? save.decor.off.filter((x) => x !== id) : [...save.decor.off, id];
  return { ...save, decor: { ...save.decor, off } };
}
