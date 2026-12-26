/**
 * 갈림길: 5·10스테이지 대장을 쓰러뜨린 뒤의 큰 선택 하나. 다음 다섯 스테이지의 모양이 달라진다.
 *  - crowd(붐비는 길): 방울이 더 자주 몰려오고 더 아픈 대신 골드를 더 번다
 *  - pact(대가를 치르는 길): 최대 체력이 줄지만 무기 하나가 바로 한 단계 오른다
 *  - pass(곧장 가기): 아무것도 바뀌지 않는다
 * 일반·하드 모드에만 있다. 오늘의·주간 도전(누구에게나 같은 판)과 끝없는 밤(기록)에는 없고, 처음 세 판에도 나오지 않는다.
 */
import { RULES } from "../core/rules.ts";
import { BRANCH_LEVEL } from "../weapons/weapons.ts";
import type { Game, StageDef } from "../core/types.ts";
import { applyCard } from "./levelup.ts";

export const FORK_IDS = ["crowd", "pact", "pass"] as const;
export type ForkId = (typeof FORK_IDS)[number];

/** 고른 길과 그 효과가 끝나는 스테이지 번호(0부터, 이 번호 앞까지) */
export interface ForkState {
  id: ForkId;
  until: number;
}

/** 방금 깬 스테이지(0부터) 뒤에 갈림길이 있는가 */
export const forkAfter = (stageIndex: number): boolean => (RULES.fork.after as readonly number[]).includes(stageIndex + 1);

/** 이 판에서 갈림길이 열리는가 (처음 세 판은 뺀다) */
export const forkOpen = (runs: number, run: { endless?: boolean; daily?: unknown }): boolean => runs >= RULES.fork.minRuns && !run.endless && !run.daily;

export function forkStage(st: StageDef, id: ForkId): StageDef {
  if (id !== "crowd") return st;
  const { intervalMul, contactMul } = RULES.fork.crowd;
  return { ...st, spawn: st.spawn.map((p) => ({ ...p, interval: p.interval * intervalMul })), contactMul: (st.contactMul ?? 1) * contactMul };
}

/** 게임에 거는 규칙 (능력치를 다시 계산하기 전에 부른다) */
export function forkGame(g: Game, id: ForkId): void {
  if (id === "crowd") g.goldMul = RULES.fork.crowd.goldMul;
  if (id === "pact") g.hpMul = (g.hpMul ?? 1) * RULES.fork.pact.hpMul;
}

/** 바로 올릴 무기: 갈래를 고를 일 없이 한 단계 오를 수 있는 것 가운데 가장 높은 것 */
export function pactWeapon(g: Game): string | null {
  let best: { id: string; lv: number } | null = null;
  for (const w of g.weapons) {
    const lv = w.level.lv;
    if (typeof lv !== "number" || lv + 1 === BRANCH_LEVEL || !w.def.levels.some((l) => l.lv === lv + 1)) continue;
    if (!best || lv > best.lv) best = { id: w.def.id, lv };
  }
  return best?.id ?? null;
}

/** 고른 순간의 보상. 올릴 무기가 없으면 골드로 준다 */
export function takeFork(g: Game, id: ForkId): { weapon: string | null; gold: number } {
  if (id !== "pact") return { weapon: null, gold: 0 };
  const weapon = pactWeapon(g);
  if (weapon) {
    applyCard(g, { kind: "weaponUp", id: weapon });
    return { weapon, gold: 0 };
  }
  g.player.gold += RULES.fork.pact.gold;
  return { weapon: null, gold: RULES.fork.pact.gold };
}
