import { DT, RULES } from "../core/rules.ts";
import type { Enemy, Game } from "../core/types.ts";
import { spawnEnemy } from "./spawner.ts";

/**
 * 새 방울들의 기믹.
 *  - 우산(guard): 곁의 일반 방울이 매치 무리에 끼지 않는다. 색 공을 직접 맞히거나 팝 충격파가 닿으면 우산이 접힌다.
 *  - 쌍둥이(split): 터지거나 처치되면 같은 색 아기 방울 둘로 갈라진다.
 *  - 물총(sniper): 멈춰 서서 조준선을 보여 준 뒤 느린 물총을 쏜다. 날아가거나 기절하면 조준이 끊긴다.
 */

/** 우산 아래에 있어 매치 무리에 낄 수 없는가 */
export function guarded(g: Game, e: Enemy): boolean {
  if (g.guards.length === 0 || e.trait === "guard") return false;
  const r = RULES.traits.guardRadius;
  for (const q of g.guards) {
    if (q.dead || q.broken) continue;
    const dx = e.x - q.x;
    const dy = e.y - q.y;
    if (dx * dx + dy * dy <= r * r) return true;
  }
  return false;
}

/** 우산 방울의 우산을 접는다. 접을 우산이 있었으면 true */
export function breakGuard(g: Game, e: Enemy): boolean {
  if (e.trait !== "guard" || e.broken) return false;
  e.broken = true;
  const i = g.guards.indexOf(e);
  if (i >= 0) g.guards.splice(i, 1);
  g.events.push({ type: "guard-break", id: e.id, x: e.x, y: e.y });
  return true;
}

/** 쌍둥이 방울이 없어질 때: 아기 방울 둘 (잠깐 기절한 채로 나타나 바로 닿지 않는다) */
export function splitOnDeath(g: Game, e: Enemy): void {
  if (e.trait !== "split") return;
  const dx = g.player.x - e.x;
  const dy = g.player.y - e.y;
  const d = Math.hypot(dx, dy) || 1;
  for (const side of [-1, 1]) {
    const x = Math.min(g.arena.w - 10, Math.max(10, e.x - (dy / d) * 20 * side));
    const y = Math.min(g.arena.h - 10, Math.max(10, e.y + (dx / d) * 20 * side));
    const b = spawnEnemy(g, "baby", e.color, x, y);
    b.state = "stunned";
    b.stunT = 0.6;
  }
  g.events.push({ type: "split", x: e.x, y: e.y, color: e.color });
}

export function tickSnipers(g: Game): void {
  const T = RULES.traits;
  const p = g.player;
  const mul = g.stage?.contactMul ?? 1;
  for (const e of g.enemies) {
    if (e.dead || e.trait !== "sniper") continue;
    if (e.state !== "walk") {
      e.aimT = 0;
      continue;
    }
    if ((e.aimT ?? 0) > 0) {
      e.vx = 0;
      e.vy = 0;
      e.aimT = e.aimT! - DT;
      if (e.aimT <= 0) {
        e.aimT = 0;
        const a = e.aimAng!;
        g.shots.push({ x: e.x + Math.cos(a) * e.radius, y: e.y + Math.sin(a) * e.radius, vx: Math.cos(a) * T.shotSpeed, vy: Math.sin(a) * T.shotSpeed, r: T.shotRadius, t: T.shotLife, dmg: T.shotDamage * mul, color: e.color });
        g.events.push({ type: "squirt", x: e.x, y: e.y });
      }
      continue;
    }
    // 첫 발은 조금 기다렸다 (방울마다 어긋나게)
    e.shootCd = (e.shootCd ?? 1.5 + (e.id % 7) * 0.25) - DT;
    if (e.shootCd <= 0 && Math.hypot(p.x - e.x, p.y - e.y) <= T.sniperRange) {
      e.shootCd = T.sniperEvery;
      e.aimT = T.sniperAim;
      e.aimAng = Math.atan2(p.y - e.y, p.x - e.x);
    }
  }
}
