import { RULES } from "../core/rules.ts";
import type { StageDef } from "../core/types.ts";

/**
 * 하드 모드의 스테이지: 같은 스테이지에 배율만 곱한 사본 (원본 데이터는 건드리지 않는다).
 * 방울 체력 배율은 엘리트·보스에도 그대로 걸리고, 닿는 피해 배율은 보스 공격 피해에도 걸린다.
 */
export function hardStage(st: StageDef): StageDef {
  return { ...st, enemyHpMul: st.enemyHpMul * RULES.hard.enemyHpMul, contactMul: (st.contactMul ?? 1) * RULES.hard.contactMul };
}

/** 하드 모드 코인 (반올림) */
export function hardCoins(coins: number): number {
  return Math.round(coins * RULES.hard.coinMul);
}
