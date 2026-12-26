/**
 * 오늘의 장난: 완주한 사람이 판을 시작할 때 고르는 규칙. 켠 만큼 어려워지고 코인을 더 받는다.
 * 일반·하드 모드 위에 얹는다 (끝없는 밤에는 없다). 하나도 안 켜면 스테이지와 게임은 그대로다 (난수도 같다).
 * 배율은 봇 측정(tools/pranks-measure.ts)으로 어려움에 맞춰 잡는다.
 */
import { RULES } from "../core/rules.ts";
import type { Game, StageDef } from "../core/types.ts";
import type { SaveData } from "./save.ts";

export type PrankId = keyof typeof RULES.pranks.list;
export const PRANK_IDS = Object.keys(RULES.pranks.list) as PrankId[];

export const PRANK_TEXT: Record<PrankId, { name: string; desc: string }> = {
  swift: { name: "날쌘 방울", desc: "방울이 빨라진다" },
  prickly: { name: "따끔따끔", desc: "방울에 닿으면 훨씬 아프다" },
  bare: { name: "맨몸의 밤", desc: "방어가 없고, 맞은 뒤 바로 또 맞는다" },
  dry: { name: "우유 없는 밤", desc: "우유도 회복도 없고 체력이 준다" },
  pockets: { name: "작은 주머니", desc: "들 수 있는 무기가 줄어든다" },
  bigshot: { name: "배부른 대장", desc: "엘리트와 보스가 질기고 훨씬 아프게 때린다" },
};

export const isPranksUnlocked = (save: SaveData): boolean => save.wins > 0;

/** 모르는 값과 겹친 값을 버린다 (데이터 순서로) */
export function validPranks(list: readonly unknown[] | undefined): PrankId[] {
  return PRANK_IDS.filter((id) => list?.includes(id));
}

/** 코인 배율: 1 + 켠 규칙의 몫 합 (상한 RULES.pranks.maxBonus) */
export function prankCoinMul(list: readonly PrankId[]): number {
  const sum = validPranks(list).reduce((a, id) => a + RULES.pranks.list[id].bonus, 0);
  return 1 + Math.min(RULES.pranks.maxBonus, Math.round(sum * 100) / 100);
}

/** 켠 수에 맞춘 세기: 1이 아닌 배율은 1에 가깝게, 무기 칸은 덜 줄게 */
export function prankPower(count: number): number {
  const s = RULES.pranks.stack;
  return s[Math.min(s.length, Math.max(1, count)) - 1]!;
}
const eased = (value: number, power: number): number => 1 + (value - 1) * power;

/** scale: 세기를 통째로 덜어 낸다 (오늘의 도전은 RULES.pranks.dailyPower) */
export function prankStage(st: StageDef, list: readonly PrankId[], scale = 1): StageDef {
  if (list.length === 0) return st;
  const P = RULES.pranks.list;
  const k = prankPower(list.length) * scale;
  const speed = list.includes("swift") ? eased(P.swift.speedMul, k) : 1;
  return {
    ...st,
    spawn: st.spawn.map((p) => ({ ...p, speedMul: (p.speedMul ?? 1) * speed })),
    eliteHpMul: list.includes("bigshot") ? (st.eliteHpMul ?? 1) * eased(P.bigshot.hpMul, k) : st.eliteHpMul,
    bossHpMul: list.includes("bigshot") ? eased(P.bigshot.hpMul, k) : st.bossHpMul,
    // 닿는 피해 배율은 보스 공격에도 걸린다 (하드와 같은 손잡이, 그 위에 곱한다)
    contactMul: (st.contactMul ?? 1) * (list.includes("prickly") ? eased(P.prickly.contactMul, k) : 1),
  };
}

/** 게임에 거는 규칙 (스테이지 배율 밖의 것) */
export function prankGame(g: Game, list: readonly PrankId[], scale = 1): void {
  const k = prankPower(list.length) * scale;
  if (list.includes("dry")) {
    g.noMilk = true;
    g.hpMul = eased(RULES.pranks.list.dry.hpMul, k);
    g.noRegen = true;
  }
  if (list.includes("bare")) {
    g.bare = true;
    g.iframeMul = eased(RULES.pranks.list.bare.iframeMul, k);
  }
  if (list.includes("bigshot")) g.specialMul = eased(RULES.pranks.list.bigshot.damageMul, k);
  // 칸 수는 정수: 혼자면 slots, 겹칠수록 원래(4칸)에 가깝게
  if (list.includes("pockets")) g.weaponSlots = Math.round(RULES.cards.weaponSlots - (RULES.cards.weaponSlots - RULES.pranks.list.pockets.slots) * k);
}
