/**
 * 조준 도움 (설정, 기본 꺼짐). 입력 단계에서 조준점만 바꾼다. 던지기와 공 바꾸기는 사람이 한다.
 *  - soft(약하게): 조준한 방향 가까이에 같은 색 무리가 있으면 그쪽으로 조금 끌린다
 *  - auto(자동): 자동 플레이 봇이 고르는 표적을 그대로 겨눈다 (공을 바꾸지는 않으니 봇보다 낫지 않다)
 */
import { RULES } from "../core/rules.ts";
import { readyClusters } from "../combat/ball.ts";
import type { Game } from "../core/types.ts";
import { botBall } from "./bot.ts";

export const AIM_MODES = ["off", "soft", "auto"] as const;
export type AimMode = (typeof AIM_MODES)[number];

/** 약하게: 끌어당기는 범위(도)와 세기 (1이면 무리를 정확히 겨눈다) */
export const SOFT_AIM = { degrees: 16, pull: 0.6 } as const;

export interface Point {
  x: number;
  y: number;
}

/** 지금 공으로 겨눌 곳. 겨눌 것이 없으면 null */
function autoTarget(g: Game): Point | null {
  const b = g.ball!;
  // 쿨다운 중에도 조준선은 표적을 따라간다. 다음 공을 지금 공으로 치면 바꾸기를 고르지 않는다
  const r = botBall({ ...g, ball: { ...b, cd: 0, next: b.current } });
  return r.aimX === undefined || r.aimY === undefined ? null : { x: r.aimX, y: r.aimY };
}

function softTarget(g: Game, aim: Point): Point | null {
  const p = g.player;
  const dist = Math.hypot(aim.x - p.x, aim.y - p.y);
  if (dist < 1e-6) return null;
  const ang = Math.atan2(aim.y - p.y, aim.x - p.x);
  // 둘 이상 모인 무리를 먼저, 없으면 한 마리라도
  for (const minSize of [2, 1]) {
    let best: number | null = null;
    for (const c of readyClusters(g, g.ball!.current, minSize)) {
      if (Math.hypot(c.x - p.x, c.y - p.y) > RULES.ball.range) continue;
      const diff = Math.atan2(Math.sin(Math.atan2(c.y - p.y, c.x - p.x) - ang), Math.cos(Math.atan2(c.y - p.y, c.x - p.x) - ang));
      if (Math.abs(diff) <= (SOFT_AIM.degrees * Math.PI) / 180 && (best === null || Math.abs(diff) < Math.abs(best))) best = diff;
    }
    if (best !== null) {
      const a = ang + best * SOFT_AIM.pull;
      return { x: p.x + Math.cos(a) * dist, y: p.y + Math.sin(a) * dist };
    }
  }
  return null;
}

/** 도움을 얹은 조준점. 도울 것이 없으면 받은 조준 그대로 */
export function assistAim(g: Game, aim: Point | null, mode: AimMode): Point | null {
  if (mode === "off" || !g.ball) return aim;
  if (mode === "auto") return autoTarget(g) ?? aim;
  return (aim && softTarget(g, aim)) ?? aim;
}
