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
  echo: { name: "작은 메아리", desc: "터질 때의 충격파가 작아진다" },
  dry: { name: "우유 없는 밤", desc: "방울에서 우유가 나오지 않는다" },
  pockets: { name: "작은 주머니", desc: "무기를 셋까지만 든다" },
  bigshot: { name: "배부른 대장", desc: "엘리트와 보스의 체력이 는다" },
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

export function prankStage(st: StageDef, list: readonly PrankId[]): StageDef {
  if (list.length === 0) return st;
  const P = RULES.pranks.list;
  const speed = list.includes("swift") ? P.swift.speedMul : 1;
  return {
    ...st,
    spawn: st.spawn.map((p) => ({ ...p, speedMul: (p.speedMul ?? 1) * speed })),
    eliteHpMul: list.includes("bigshot") ? (st.eliteHpMul ?? 1) * P.bigshot.hpMul : st.eliteHpMul,
    bossHpMul: list.includes("bigshot") ? P.bigshot.hpMul : st.bossHpMul,
    // 닿는 피해 배율은 보스 공격에도 걸린다 (하드와 같은 손잡이, 그 위에 곱한다)
    contactMul: (st.contactMul ?? 1) * (list.includes("prickly") ? P.prickly.contactMul : 1),
  };
}

/** 게임에 거는 규칙 (스테이지 배율 밖의 것) */
export function prankGame(g: Game, list: readonly PrankId[]): void {
  if (list.includes("dry")) g.noMilk = true;
  if (list.includes("echo")) g.shockMul = RULES.pranks.list.echo.shockMul;
  if (list.includes("pockets")) g.weaponSlots = RULES.pranks.list.pockets.slots;
}
