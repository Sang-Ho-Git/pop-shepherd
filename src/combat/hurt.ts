import { RULES } from "../core/rules.ts";
import type { Game } from "../core/types.ts";
import { damage, shockwave } from "./pops.ts";

/**
 * 플레이어가 피해를 입는다 (접촉·보스 공격 공통). 무적 시간을 주고, 쓰러지면 두 번째 기회를 쓰거나 실패.
 * dmg는 방어력을 뺀 뒤의 값이다.
 */
export function hurtPlayer(g: Game, dmg: number): void {
  const p = g.player;
  if (breakArmor(g)) return;
  p.hp -= dmg;
  g.stats.damageTaken += dmg;
  p.iframes = RULES.player.iframes * (g.iframeMul ?? 1);
  g.events.push({ type: "player-hit", damage: dmg, hp: p.hp });
  if (p.hp <= 0 && p.revives > 0) {
    // 두 번째 기회: 체력 절반으로 일어나며 주변 적을 밀어낸다
    p.revives--;
    p.hp = p.maxHp * RULES.player.reviveHpFrac;
    p.iframes = RULES.player.reviveIframes;
    shockwave(g, p.x, p.y, RULES.whistle.radius, RULES.whistle.knock, { chainDepth: 0, chainT: 0 });
    g.events.push({ type: "player-revive" });
    return;
  }
  if (p.hp <= 0) {
    p.hp = 0;
    p.dead = true;
    g.phase = "failed";
    g.events.push({ type: "player-dead" });
  }
}

/** 방울 갑옷이 남아 있으면 한 겹이 대신 맞는다: 피해 없이 무적 시간을 주고 둘레를 밀어낸다 (반격 갈래는 대장도 문다) */
function breakArmor(g: Game): boolean {
  const w = g.weapons.find((x) => x.level.params.armor && (x.charge ?? 0) > 0);
  if (!w) return false;
  const p = g.player;
  const radius = (w.level.params.radius ?? 0) * p.stats.area;
  w.charge = (w.charge ?? 0) - 1;
  p.iframes = RULES.player.iframes * (g.iframeMul ?? 1);
  shockwave(g, p.x, p.y, radius, w.level.knock * p.stats.knock_power, { chainDepth: 0, chainT: 0 });
  const bite = w.level.params.bite ?? 0;
  if (bite > 0) for (const e of g.enemies) if (!e.dead && e.rank !== "normal" && Math.hypot(e.x - p.x, e.y - p.y) <= radius + e.radius) damage(g, e, bite);
  w.hits++;
  g.events.push({ type: "armor-break", x: p.x, y: p.y, radius, left: w.charge });
  return true;
}
