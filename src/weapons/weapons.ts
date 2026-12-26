import { DT, RULES } from "../core/rules.ts";
import { MATCH_COLORS } from "../core/types.ts";
import type { Enemy, Game, LaunchFx, MatchColor, Totem, Wall, WeaponDef, WeaponInstance, WeaponLevel } from "../core/types.ts";
import { damage, popCluster, shockwave } from "../combat/pops.ts";
import { guarded } from "../combat/traits.ts";
import { launch, MAX_ENEMY_RADIUS, WEAPON_LAUNCH } from "../world/physics.ts";
import { bankShots, launchAuxBall, readyClusters } from "../combat/ball.ts";

/**
 * 무기 정의에서 레벨 한 줄을 찾는다. Lv1~3은 branch 없음, Lv4~7은 "A"/"B".
 * 진화는 갈래를 유지한다 (기획: 진화해도 고른 갈래의 Lv7 완성 효과를 그대로 가진다, 최종 14형태).
 * 그래서 갈래를 주면 진화 줄에 그 갈래 Lv7을 합치되, 수치마다 둘 중 더 좋은 쪽을 쓴다:
 * 진화는 Lv7에 무언가를 더하는 것이지 바꿔치기가 아니다 (갈래에서 올린 값이 진화에서 깎이지 않는다).
 */
export function weaponLevel(def: WeaponDef, lv: number | "evo", branch: string | null = null): WeaponLevel {
  if (lv === "evo") {
    const evo = def.levels.find((l) => l.lv === "evo");
    if (!evo) throw new Error(`${def.id}: 진화 없음`);
    if (branch === null) return evo;
    const top = weaponLevel(def, MAX_LEVEL, branch);
    const params = { ...top.params };
    for (const [k, v] of Object.entries(evo.params)) params[k] = k in params ? better(k, params[k] as number, v) : v;
    return {
      ...evo,
      branch,
      params,
      knock: better("knock", top.knock, evo.knock),
      support: better("support", top.support, evo.support),
      damage: better("damage", top.damage, evo.damage),
      cooldown: better("cooldown", top.cooldown, evo.cooldown),
    };
  }
  const row = def.levels.find((l) => l.lv === lv && (lv <= 3 ? true : l.branch === branch));
  if (!row) throw new Error(`${def.id}: Lv${lv}${branch ?? ""} 없음`);
  return row;
}

/** 작을수록 좋은 수치 (나머지는 클수록 좋다) */
export const LOWER_IS_BETTER = new Set(["cooldown", "fuse", "minCushions", "minCluster", "secondDelay", "need", "min", "per"]);

function better(key: string, a: number, b: number): number {
  return LOWER_IS_BETTER.has(key) ? Math.min(a, b) : Math.max(a, b);
}

/**
 * 무기가 건드린 적의 원인 표시. 공이 날려 아직 날아가는 중이면 덮지 않는다 (덮으면 부딪혀도 터지지 않는다).
 * 무기가 실제로 다시 날렸으면 launch가 원인을 비우므로 그때는 무기가 원인이 된다.
 */
function markCause(e: Enemy, id: string): void {
  if (!(e.state === "launched" && e.cause === "ball")) e.cause = id;
}

/** 무기 최고 레벨 (그다음은 진화). Lv4에서 갈래 A/B를 고른다. */
export const MAX_LEVEL = 7;
export const BRANCH_LEVEL = 4;

export function makeWeapon(def: WeaponDef, lv: number | "evo", branch: string | null = null): WeaponInstance {
  if (!def.implemented) throw new Error(`${def.id}: 동작 모듈(${def.behavior})이 아직 없음`);
  if (typeof lv === "number" && lv >= BRANCH_LEVEL && branch === null) throw new Error(`${def.id}: Lv${lv}은 갈래(A/B)가 필요함`);
  return { def, level: weaponLevel(def, lv, branch), cd: 0, fires: 0, hits: 0 };
}

/** 같은 레벨 줄의 갈래 효과 (없으면 null) */
function launchFx(level: WeaponLevel): LaunchFx | null {
  const p = level.params;
  const fx: LaunchFx = {};
  if (p.stunOnImpact) fx.stunOnHit = p.stunOnImpact;
  if (p.landingShockRadius) fx.landShock = p.landingShockRadius;
  if (p.flightMul) fx.dampMul = 1 / p.flightMul;
  // 부채 바람의 비거리 값은 flight라는 이름이다 (얼음 숨의 flight는 언 방울이 팝에 맞을 때만 쓰므로 여기서 읽지 않는다)
  if (p.fan && p.flight) fx.dampMul = 1 / p.flight;
  if (p.homing) fx.homing = p.homing;
  if (p.pierce && level.knock > 0) fx.pierce = p.pierce;
  return Object.keys(fx).length > 0 ? fx : null;
}

/** 이 무기 발사의 LaunchSource (발사마다 새 효과 객체: 관통 횟수가 적마다 따로 줄어야 한다) */
function src(level: WeaponLevel) {
  return { ...WEAPON_LAUNCH, fx: launchFx(level) };
}

/** 같은 색이 서로 닿아 이어진 무리 (목록 안에서만, 반지름 합 + slack) */
function touchingGroup(list: Enemy[], seed: Enemy[], slack: number): Enemy[] {
  const out = [...seed];
  const seen = new Set(out);
  for (let k = 0; k < out.length; k++) {
    const a = out[k] as Enemy;
    for (const b of list) {
      // 엘리트·보스는 매치 무리에 끼지 않는다 (끼면 처치 처리 없이 사라진다: 시뮬에서 최종 보스가 사라져 900초 시간 초과)
      if (seen.has(b) || b.dead || b.rank !== "normal" || b.color !== a.color) continue;
      const reach = a.radius + b.radius + slack;
      if ((a.x - b.x) ** 2 + (a.y - b.y) ** 2 <= reach * reach) {
        seen.add(b);
        out.push(b);
      }
    }
  }
  return out;
}

/** 적 목록을 그 자리에서 바로 터뜨린다 (갈래 완성 효과: 즉시 팝). 2마리 이상이어야 한다. */
function popNow(g: Game, group: Enemy[], trigger: Enemy, opts: { shock?: boolean; by?: string } = {}): boolean {
  // 색 공 규칙: 무기 갈래의 즉시 팝·압축 팝은 쓰지 않는다 (터뜨리는 것은 플레이어의 공)
  if (g.ballMode) return false;
  const live = group.filter((e) => !e.dead && e.rank === "normal");
  if (live.length < 2 || trigger.color === "gray" || trigger.color === "rainbow") return false;
  popCluster(g, live.map((e) => g.enemies.indexOf(e)), trigger, trigger.color as MatchColor, opts);
  return true;
}

function param(level: WeaponLevel, key: string, fallback?: number): number {
  const v = level.params[key] ?? fallback;
  if (v === undefined) throw new Error(`무기 파라미터 ${key} 없음`);
  return v;
}

/** 캐릭터 보정이 들어간 쿨다운 */
function cooldownOf(g: Game, level: WeaponLevel, id = ""): number {
  // 색 공 규칙: 킥은 공이 노릴 같은 색 무리를 흩뜨리므로 덜 자주 찬다 (RULES.ball.kickCooldownMul)
  const mul = g.ballMode && id === "kick" ? RULES.ball.kickCooldownMul : 1;
  return level.cooldown * mul * (1 - g.player.stats.cooldown);
}

function knockOf(g: Game, level: WeaponLevel): number {
  return level.knock * g.player.stats.knock_power;
}

/** (x, y)에서 radius 안의 살아 있는 적 (반지름 포함) */
function enemiesWithin(g: Game, x: number, y: number, radius: number, buf: number[]): Enemy[] {
  g.grid.query(x, y, radius + MAX_ENEMY_RADIUS, buf);
  const out: Enemy[] = [];
  for (const j of buf) {
    const e = g.enemies[j] as Enemy;
    if (e.dead) continue;
    const reach = radius + e.radius;
    const dx = e.x - x;
    const dy = e.y - y;
    if (dx * dx + dy * dy <= reach * reach) out.push(e);
  }
  out.sort((p, q) => p.id - q.id);
  return out;
}

/** pulse (충격파): 주변 적을 사방으로 밀어낸다. 범위 안에 적이 있을 때만 쏜다. */
/** 방금 쏜 무기가 맞힌 적 id (발사 이벤트에 실어 분석에 쓴다) */
let firedIds: number[] = [];

function inCone(g: Game, e: Enemy, coneDeg: number | null, dir: { x: number; y: number } = { x: g.player.faceX, y: g.player.faceY }): boolean {
  if (coneDeg === null) return true;
  const p = g.player;
  const dx = e.x - p.x;
  const dy = e.y - p.y;
  const d = Math.hypot(dx, dy);
  return d < 1e-9 || (dx * dir.x + dy * dir.y) / d >= Math.cos((coneDeg * Math.PI) / 180);
}

/** 가장 가까운 적 쪽 (없으면 바라보는 쪽) */
function towardNearest(g: Game, list: Enemy[]): { x: number; y: number } {
  const p = g.player;
  let best = { x: p.faceX, y: p.faceY };
  let bestD = Infinity;
  for (const e of list) {
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d > 1e-9 && d < bestD) {
      bestD = d;
      best = { x: (e.x - p.x) / d, y: (e.y - p.y) / d };
    }
  }
  return best;
}

/** 플레이어 자리에서 충격파 한 번. 맞힌 적 목록 */
function pulseOnce(g: Game, w: WeaponInstance, radius: number, knock: number, coneDeg: number | null, buf: number[]): Enemy[] {
  const p = g.player;
  const all = enemiesWithin(g, p.x, p.y, radius, buf);
  const dir = w.level.params.seek ? towardNearest(g, all) : undefined;
  const targets = all.filter((e) => inCone(g, e, coneDeg, dir));
  for (const e of targets) {
    launch(e, e.x - p.x, e.y - p.y, knock, src(w.level));
    damage(g, e, w.level.damage);
  }
  return targets;
}

/**
 * Lv4A 집중파: 이동 방향(seek면 가장 가까운 적 쪽) 부채꼴(coneDeg는 반각)로만. Lv7A 완성: 맞은 적이 더 멀리 난다 (flightMul).
 * Lv4B 이중파: secondDelay 뒤 secondKnock으로 한 번 더, Lv7B는 세 번 (waves).
 */
function firePulse(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const radius = param(w.level, "radius") * p.stats.area;
  const coneDeg = w.level.params.coneDeg ?? null;
  const near = enemiesWithin(g, p.x, p.y, radius, buf);
  const dir = w.level.params.seek ? towardNearest(g, near) : undefined;
  const ready = near.filter((e) => inCone(g, e, coneDeg, dir));
  if (ready.length === 0 || ready.length < param(w.level, "minTargets", 1)) return -1;
  const targets = pulseOnce(g, w, radius, knockOf(g, w.level), coneDeg, buf);
  const second = w.level.params.secondKnock;
  if (second) {
    const waves = param(w.level, "waves", 2);
    const delay = param(w.level, "secondDelay", 0.4);
    for (let k = 1; k < waves; k++) {
      g.effects.push({ kind: "pulse", t: delay * k, weapon: w, radius, knock: second * p.stats.knock_power, coneDeg });
    }
  }
  firedIds = targets.map((e) => e.id);
  return targets.length;
}

/**
 * directional (킥): 이동 방향 부채꼴 안의 가장 가까운 적을 이동 방향으로 정확히 날린다.
 * 대상이 없으면 쏘지 않고 기다린다.
 */
function fireDirectional(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const range = param(w.level, "range");
  const cone = Math.cos((param(w.level, "coneDeg", 40) * Math.PI) / 180);
  const maxTargets = param(w.level, "maxTargets", 1);
  const candidates = enemiesWithin(g, p.x, p.y, p.radius + range, buf)
    .filter((e) => e.trait !== "spiky")
    .map((e) => {
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      return { e, d, cos: d > 1e-9 ? (dx * p.faceX + dy * p.faceY) / d : 1 };
    })
    .filter((c) => c.cos >= cone)
    .sort((a, b) => a.d - b.d || a.e.id - b.e.id)
    .slice(0, maxTargets);
  if (candidates.length === 0) return -1;
  const knock = knockOf(g, w.level);
  for (const c of candidates) {
    const [dx, dy] = g.ballMode ? kickToward(g, c.e) : [p.faceX, p.faceY];
    launch(c.e, dx, dy, knock, src(w.level));
    damage(g, c.e, w.level.damage);
  }
  firedIds = candidates.map((c) => c.e.id);
  // Lv7A 완성: 한 번에 찬 적 중 같은 색은 (닿아 있는 같은 색까지) 즉시 팝
  if (w.level.params.samePop) {
    for (const c of MATCH_COLORS) {
      const same = candidates.map((x) => x.e).filter((e) => e.color === c && !e.dead);
      if (same.length >= 2) popNow(g, touchingGroup(g.enemies, same, RULES.physics.contactSlack), same[0] as Enemy, { by: w.def.id });
    }
  }
  return candidates.length;
}

/**
 * 색 공 규칙의 킥 방향: 이동 방향 ±kickAim° 안, 500px 안의 가장 가까운 같은 색 적 쪽 (없으면 이동 방향).
 * 킥이 같은 색 무리를 흩뜨려 공이 노릴 곳을 없애던 문제 (11/23 서브 세션 측정) → 오히려 무리를 만든다.
 */
function kickToward(g: Game, e: Enemy): [number, number] {
  const p = g.player;
  const lim = Math.cos((RULES.ball.kickAim * Math.PI) / 180);
  if (RULES.ball.kickAim <= 0) return [p.faceX, p.faceY];
  let best: Enemy | null = null;
  let bestD = 500;
  for (const o of g.enemies) {
    if (o === e || o.dead || o.rank !== "normal" || (o.color !== e.color && o.color !== "rainbow")) continue;
    const dx = o.x - e.x;
    const dy = o.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6 || d >= bestD || (dx * p.faceX + dy * p.faceY) / d < lim) continue;
    best = o;
    bestD = d;
  }
  if (!best) return [p.faceX, p.faceY];
  return [(best.x - e.x) / bestD, (best.y - e.y) / bestD];
}

/** 범위 안에서 가장 많은 매치 색 (동률이면 MATCH_COLORS 순서) */
export function dominantColor(enemies: Enemy[]): { color: MatchColor; count: number } | null {
  let best: { color: MatchColor; count: number } | null = null;
  for (const c of MATCH_COLORS) {
    const n = enemies.filter((e) => e.color === c).length;
    if (n > 0 && (!best || n > best.count)) best = { color: c, count: n };
  }
  return best;
}

/**
 * zone (자석 토템): 플레이어 자리에 토템을 세우고, 범위 안에서 가장 많은 색 하나를 지속 시간 동안 끌어모은다.
 * 그 색이 2마리 이상 있을 때만 세운다.
 */
/**
 * Lv4A 쌍둥이 토템: totems개를 각각 다른 색으로, 그 색 무리의 한가운데에 세운다.
 * Lv4B 압축: 끌려와 맞닿은 같은 색 3마리는 발사 없이도 팝 (Lv7B부터 그 팝이 충격파를 일으킨다).
 * 진화 프리즘 코어: 범위 안의 모든 색을 끌어오며 가장 많은 색으로 칠한다.
 */
function fireZone(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const prm = w.level.params;
  // 범위 보너스는 최대 RULES.totem.areaCap배까지만 영역에 반영한다
  const radius = param(w.level, "radius") * Math.min(p.stats.area, RULES.totem.areaCap);
  const inRange = enemiesWithin(g, p.x, p.y, radius, buf).filter((e) => e.rank === "normal");
  const minN = Math.max(2, param(w.level, "minTargets", 2));
  const counts = MATCH_COLORS.map((c) => ({ c, n: inRange.filter((e) => e.color === c).length }))
    .filter((x) => x.n >= minN)
    .sort((a, b) => b.n - a.n);
  if (counts.length === 0) return -1;
  const n = param(w.level, "totems", 1);
  const chosen = counts.slice(0, n);
  let hits = 0;
  const ids: number[] = [];
  // 토템 자리는 칠하기 전의 색으로 먼저 정한다. 토템이 하나면 플레이어 자리, 여럿이면 그 색 무리의 한가운데.
  // (칠하면서 정하면 진화에서 첫 토템이 전부 제 색으로 칠해, 둘째부터는 무리가 0마리가 되어 자리가 NaN이었다)
  const spots = chosen.map(({ c }) => {
    const own = inRange.filter((e) => e.color === c);
    return n === 1 ? { c, x: p.x, y: p.y } : { c, x: own.reduce((a, e) => a + e.x, 0) / own.length, y: own.reduce((a, e) => a + e.y, 0) / own.length };
  });
  // 진화(모든 색 칠하기): 방울마다 가장 가까운 토템 하나가 맡는다 (여럿이 겹쳐 때리지 않게)
  const nearest = (e: Enemy): MatchColor => spots.reduce((best, s) => (Math.hypot(s.x - e.x, s.y - e.y) < Math.hypot(best.x - e.x, best.y - e.y) ? s : best)).c;
  const claim = prm.prism ? new Map(inRange.filter((e) => e.color !== "rainbow").map((e) => [e.id, nearest(e)])) : null;
  for (const at of spots) {
    const c = at.c;
    const mine = inRange.filter((e) => (claim ? claim.get(e.id) === c : e.color === c));
    g.totems.push({
      x: at.x,
      y: at.y,
      radius,
      color: c,
      t: param(w.level, "duration"),
      pullSpeed: param(w.level, "pullSpeed", 110),
      pulled: new Set(mine.map((e) => e.id)),
      weapon: w,
      contact: !!prm.contactMatch,
      popShock: !!prm.popShock,
      prism: !!prm.prism,
    });
    for (const e of mine) {
      if (prm.prism) e.color = c;
      damage(g, e, w.level.damage);
      ids.push(e.id);
    }
    hits += mine.length;
  }
  // 타격 수 = 지속 시간 동안 끌어온 서로 다른 적 수. 세운 순간의 수만 먼저 세고, 나머지는 tickTotems가 더한다.
  firedIds = ids;
  return hits;
}

/** 같은 색 적끼리 붙어 있는지 보는 여유 (반지름 합 + 이 값) */
const TOUCH_SLACK = 30;

function sameColorCluster(enemies: Enemy[], b: Enemy): number {
  let n = 0;
  for (const e of enemies) {
    if (e.color !== b.color) continue;
    const reach = e.radius + b.radius + TOUCH_SLACK;
    const dx = e.x - b.x;
    const dy = e.y - b.y;
    if (dx * dx + dy * dy <= reach * reach) n++;
  }
  return n;
}

/** 감속 뒤 arrive 속도로 도착하도록 하는 출발 속도 (비행 거리 = (v0 - v) / damping) */
function speedToArrive(dist: number, arrive: number): number {
  return RULES.physics.damping * Math.max(0, dist) + arrive;
}

/** 올가미가 끌어온 적이 짝에 닿을 때의 속도. 충돌 매치 기준(60px/s)보다 넉넉하게. */
export const LASSO_ARRIVE_SPEED = 220;

/**
 * pull (올가미): 사거리 안의 적 하나를 같은 색 짝에게 끌어다 부딪힌다.
 * 짝은 이미 같은 색이 많이 붙어 있는 쪽을 고르고 (3매치를 만들기 쉬운 쪽), 같으면 가까운 쪽.
 * Lv3부터 같은 색을 maxTargets마리까지 같은 짝에게 끌어온다. 짝이 없으면 쏘지 않는다.
 */
function firePull(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const range = param(w.level, "range");
  const maxTargets = param(w.level, "maxTargets", 1);
  const inRange = enemiesWithin(g, p.x, p.y, range, buf).filter((e) => e.state === "walk" && e.rank === "normal" && e.color !== "gray" && e.color !== "rainbow");
  // 가시 젤리는 끌려오지 않지만 짝(목적지)은 될 수 있다
  const movable = (e: Enemy): boolean => e.trait !== "spiky";
  let best: { t: Enemy; b: Enemy; cluster: number; d: number; bp: number } | null = null;
  for (const t of inRange) {
    if (!movable(t)) continue;
    for (const b of inRange) {
      if (b === t || b.color !== t.color) continue;
      const d = Math.hypot(b.x - t.x, b.y - t.y) - t.radius - b.radius;
      if (d < TOUCH_SLACK) continue;
      const cluster = sameColorCluster(inRange, b);
      // 짝은 같은 색이 많이 붙은 쪽, 같으면 플레이어에게 가까운 쪽 (먼 적을 끌어온다), 그다음 끄는 거리가 짧은 쪽
      const bp = Math.hypot(b.x - p.x, b.y - p.y);
      if (!best || cluster > best.cluster || (cluster === best.cluster && (bp < best.bp - 1e-9 || (Math.abs(bp - best.bp) <= 1e-9 && d < best.d)))) {
        best = { t, b, cluster, d, bp };
      }
    }
  }
  if (!best) return -1;
  const { b } = best;
  const pulled = inRange
    .filter((e) => e !== b && movable(e) && e.color === b.color && Math.hypot(b.x - e.x, b.y - e.y) - e.radius - b.radius >= TOUCH_SLACK)
    .sort((x, y) => Math.hypot(b.x - x.x, b.y - x.y) - Math.hypot(b.x - y.x, b.y - y.y) || x.id - y.id);
  // 가장 좋은 대상은 꼭 넣고, 나머지는 짝에 가까운 순서
  const targets = [best.t, ...pulled.filter((e) => e !== best.t)].slice(0, maxTargets);
  firedIds = targets.map((e) => e.id);
  for (const e of targets) damage(g, e, w.level.damage);
  // Lv7A 완성·진화: 끌어온 적과 짝 무리를 그 자리에서 바로 터뜨린다
  if (w.level.params.instantPop) {
    const group = touchingGroup(inRange, [b], TOUCH_SLACK);
    if (popNow(g, [...group, ...targets.filter((e) => !group.includes(e))], targets[0] as Enemy, { by: w.def.id })) return targets.length;
  }
  for (const e of targets) {
    if (e.dead) continue;
    if (w.level.knock > 0) {
      // Lv4B 투척: 짝에 knock 속도로 닿도록 세게 던진다 (끌기는 220). Lv7B는 다른 색을 뚫고 지나감
      const d = Math.hypot(b.x - e.x, b.y - e.y) - e.radius - b.radius;
      launch(e, b.x - e.x, b.y - e.y, speedToArrive(d, knockOf(g, w.level)) * e.mass, src(w.level));
    } else {
      const d = Math.hypot(b.x - e.x, b.y - e.y) - e.radius - b.radius;
      const v = Math.min(w.level.support, speedToArrive(d, LASSO_ARRIVE_SPEED));
      launch(e, b.x - e.x, b.y - e.y, v * e.mass, WEAPON_LAUNCH);
    }
  }
  return targets.length;
}

/** 페인트 총 사거리 (데이터에 없으면) */
export const PAINT_RANGE = 380;
/** 페인트 총 대상 고르기: 이 거리(px)마다 붙는 수 한 마리만큼 덜 친다 */
export const PAINT_NEAR_WEIGHT = 250;

/**
 * projectile (페인트 총): 사거리 안에서 색을 바꾸면 매치가 가장 크게 되는 적을 골라,
 * 옆 무리의 색으로 칠하고 그 무리 쪽으로 살짝 밀어 부딪힌다 (지금은 즉시 명중으로 계산한다).
 * 탄 수만큼 서로 다른 적을 맞힌다. 칠해서 짝이 생기는 적이 없으면 쏘지 않는다.
 */
function fireProjectile(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const range = param(w.level, "range", PAINT_RANGE);
  const shots = param(w.level, "projectiles", 1);
  const inRange = enemiesWithin(g, p.x, p.y, range, buf).filter((e) => e.state === "walk" && e.rank === "normal");
  const options: { e: Enemy; color: MatchColor; n: number; cx: number; cy: number; d: number }[] = [];
  for (const e of inRange) {
    if (e.color === "rainbow") continue;
    let bestC: { color: MatchColor; n: number; cx: number; cy: number } | null = null;
    // 색 공 규칙 + toBall: 지금 든 공 색으로만 칠한다 (공으로 마무리할 판을 깔아 준다)
    const paintColors: readonly MatchColor[] = RULES.paint.toBall && g.ball ? [g.ball.current] : MATCH_COLORS;
    for (const c of paintColors) {
      if (c === e.color) continue;
      let n = 0;
      let cx = 0;
      let cy = 0;
      for (const o of inRange) {
        if (o === e || o.color !== c) continue;
        const reach = e.radius + o.radius + TOUCH_SLACK;
        const dx = o.x - e.x;
        const dy = o.y - e.y;
        if (dx * dx + dy * dy > reach * reach) continue;
        n++;
        cx += o.x;
        cy += o.y;
      }
      if (n > 0 && (!bestC || n > bestC.n)) bestC = { color: c, n, cx: cx / n, cy: cy / n };
    }
    if (bestC) options.push({ e, ...bestC, d: Math.hypot(e.x - p.x, e.y - p.y) });
  }
  if (options.length === 0) return -1;
  // 칠해서 붙는 수가 많은 적, 그리고 가까운 적 우선 (250px 멀어질 때마다 한 마리 몫을 깎는다).
  // 먼 적만 고르면 플레이어 곁의 위협이 남는다 (시뮬: 팔레가 스테이지 1~2부터 가장 많이 맞음).
  const score = (o: { n: number; d: number }) => o.n - o.d / PAINT_NEAR_WEIGHT;
  options.sort((a, b) => score(b) - score(a) || a.e.id - b.e.id);
  const prm = w.level.params;
  const targets = options.slice(0, shots);
  const knock = knockOf(g, w.level);
  const hit = new Set<Enemy>();
  for (const o of targets) {
    if (hit.has(o.e)) continue;
    o.e.color = o.color;
    o.e.wetT = RULES.paint.dry;
    if (RULES.paint.push) launch(o.e, o.cx - o.e.x, o.cy - o.e.y, knock, WEAPON_LAUNCH);
    damage(g, o.e, w.level.damage);
    hit.add(o.e);
    // Lv7A 웅덩이 / 진화 스플래시: 맞은 자리 주변을 같은 색으로
    const splash = prm.splashRadius ?? prm.puddleRadius;
    if (splash) {
      for (const e of inRange) {
        if (hit.has(e) || e.color === "rainbow" || Math.hypot(e.x - o.e.x, e.y - o.e.y) > splash + e.radius) continue;
        e.color = o.color;
        e.wetT = RULES.paint.dry;
        hit.add(e);
      }
    }
    // Lv4B 저격: 같은 선 위 뒤쪽 적을 pierce마리까지 뚫는다. 칠하면 짝이 생기는 적만 칠하고, Lv7B는 첫 적의 색으로 통일.
    if (prm.pierce) {
      const ux = (o.e.x - p.x) / Math.max(1e-9, o.d);
      const uy = (o.e.y - p.y) / Math.max(1e-9, o.d);
      const behind = inRange
        .filter((e) => !hit.has(e) && e.color !== "rainbow")
        .map((e) => ({ e, t: (e.x - p.x) * ux + (e.y - p.y) * uy, off: Math.abs(-(e.x - p.x) * uy + (e.y - p.y) * ux) }))
        .filter((x) => x.t > o.d && x.off <= x.e.radius + 12)
        .sort((a, b) => a.t - b.t)
        .slice(0, prm.pierce);
      for (const { e } of behind) {
        const own = options.find((x) => x.e === e);
        if (prm.unify) e.color = o.color;
        else if (own) e.color = own.color;
        if (own) launch(e, own.cx - e.x, own.cy - e.y, knock, WEAPON_LAUNCH);
        damage(g, e, w.level.damage);
        hit.add(e);
      }
    }
  }
  firedIds = [...hit].map((e) => e.id);
  return hit.size;
}

/** 회오리 칼날 반경 (칼날 하나가 적을 치는 원) */
export const BLADE_RADIUS = 30;
/** 회오리: 같은 적을 다시 칠 수 있기까지 (s) */
export const BLADE_REHIT = 0.5;

/**
 * orbit (회오리): 칼날 blades개가 플레이어 둘레 radius를 돈다. 쿨다운 = 한 바퀴 시간.
 * 기존 규칙: 칼날에 닿은 적을 진행 방향(접선)으로 튕긴다. 갈래 B 강풍은 바깥 방향.
 *   진화 사이클론: 반경 2배, 둘레 바깥의 적을 칼날 쪽으로 빨아들인다.
 * 11/26: 색 공 규칙 여부와 상관없이 튕기지 않는다 (예전 규칙에서도 회오리가 둔화·삭제 대신 몸을 날려 버린다는 피드백). 이 함수의 튕기기는 RULES.ball.orbit.legacy 비교용.
 * 색 공 규칙: 튕기지 않는다 (11/24 피드백: 튕긴 적이 같은 색 무리를 흩뜨려 공을 쏘기 어려웠다). tickOrbitBall 참고.
 * 한 바퀴를 발사 1회로 센다 (타격 수 = 한 바퀴에 친 적 수).
 */
function tickOrbit(g: Game, w: WeaponInstance, buf: number[]): void {
  if (!RULES.ball.orbit.legacy) return tickOrbitBall(g, w, buf);
  const p = g.player;
  const lv = w.level;
  const period = Math.max(0.3, cooldownOf(g, lv));
  const radius = param(lv, "radius") * p.stats.area;
  const blades = param(lv, "blades", 1);
  const bladeR = BLADE_RADIUS * p.stats.area;
  w.angle = ((w.angle ?? 0) + (2 * Math.PI * DT) / period) % (2 * Math.PI);
  w.lastHit ??= new Map();
  if (lv.params.suck) {
    for (const e of g.enemies) {
      if (e.dead || e.state !== "walk" || e.rank !== "normal") continue;
      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d <= radius || d > radius * 1.8) continue;
      e.vx += (dx / d) * 60;
      e.vy += (dy / d) * 60;
    }
  }
  const knock = knockOf(g, lv);
  for (let k = 0; k < blades; k++) {
    const a = w.angle + (k / blades) * 2 * Math.PI;
    const bx = p.x + Math.cos(a) * radius;
    const by = p.y + Math.sin(a) * radius;
    for (const e of enemiesWithin(g, bx, by, bladeR, buf)) {
      if (e.state === "launched") continue;
      const last = w.lastHit.get(e.id);
      if (last !== undefined && g.time - last < BLADE_REHIT) continue;
      w.lastHit.set(e.id, g.time);
      const dir = lv.params.outward ? { x: Math.cos(a), y: Math.sin(a) } : { x: -Math.sin(a), y: Math.cos(a) };
      launch(e, dir.x, dir.y, knock, src(lv));
      e.cause = w.def.id;
      damage(g, e, lv.damage);
      w.hits++;
    }
  }
  if (w.lastHit.size > 400) for (const [id, t] of w.lastHit) if (g.time - t > BLADE_REHIT) w.lastHit.delete(id);
  w.spin = (w.spin ?? 0) + DT;
  if (w.spin >= period) {
    w.spin -= period;
    w.fires++;
  }
}

/**
 * 색 공 규칙의 회오리: 칼날에 닿은 적을 튕기지 않고 slowSec초 동안 slow만큼 느리게 한다 (무리 모양이 그대로 남는다).
 * 무적 오라가 되지 않게: 한 바퀴에 칠 수 있는 적은 cap마리 (다 쓰면 칼날이 무뎌져 다음 바퀴까지 쉰다),
 * 회전 주기는 RULES.ball.orbitMinPeriod보다 빠르지 않고, 같은 적은 orbitRehit초 안에 다시 맞지 않는다.
 * 둔화만 한다 (11/30: 여러 번 맞으면 사라지던 삭제는 없앴다 — 빙빙 돌며 지우는 것이 억지스럽다는 피드백).
 * 엘리트·보스는 둔화만 절반. 강풍(push)은 바깥으로 살짝만 민다.
 * freeze(7B 완성): 같은 적을 freeze번째로 칠 때 1초 동안 멈춰 세운다.
 */
function tickOrbitBall(g: Game, w: WeaponInstance, buf: number[]): void {
  const p = g.player;
  const lv = w.level;
  const ob = RULES.ball.orbit;
  const period = Math.max(ob.minPeriod, cooldownOf(g, lv));
  const radius = param(lv, "radius") * p.stats.area;
  const blades = param(lv, "blades", 1);
  const bladeR = BLADE_RADIUS * p.stats.area;
  const slow = param(lv, "slow", 0.4);
  const slowSec = param(lv, "slowSec", 1.5);
  const cap = param(lv, "cap", 3);
  const push = lv.params.push ?? 0;
  w.angle = ((w.angle ?? 0) + (2 * Math.PI * DT) / period) % (2 * Math.PI);
  w.lastHit ??= new Map();
  w.bite ??= 0;
  for (let k = 0; k < blades && w.bite < cap; k++) {
    const a = w.angle + (k / blades) * 2 * Math.PI;
    const bx = p.x + Math.cos(a) * radius;
    const by = p.y + Math.sin(a) * radius;
    for (const e of enemiesWithin(g, bx, by, bladeR, buf)) {
      if (w.bite >= cap) break;
      if (e.state === "launched") continue;
      const last = w.lastHit.get(e.id);
      if (last !== undefined && g.time - last < ob.rehit) continue;
      w.lastHit.set(e.id, g.time);
      w.bite++;
      w.hits++;
      e.cause = w.def.id;
      if (e.rank !== "normal") {
        slowEnemy(e, slow * 0.5, slowSec);
        continue;
      }
      e.bladeHits = (e.bladeHits ?? 0) + 1;
      if (lv.params.freeze && e.bladeHits === lv.params.freeze) slowEnemy(e, 1, 1);
      else slowEnemy(e, slow, slowSec);
      if (push > 0) {
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy) || 1;
        e.x += (dx / d) * push;
        e.y += (dy / d) * push;
      }
    }
  }
  if (w.lastHit.size > 400) for (const [id, t] of w.lastHit) if (g.time - t > ob.rehit) w.lastHit.delete(id);
  w.spin = (w.spin ?? 0) + DT;
  if (w.spin >= period) {
    w.spin -= period;
    w.fires++;
    w.bite = 0;
  }
}

/** 둔화를 건다 (더 센 둔화·더 긴 시간이 남는다) */
function slowEnemy(e: Enemy, mul: number, sec: number): void {
  if ((e.slowT ?? 0) > 0 && (e.slowMul ?? 0) > mul) {
    e.slowT = Math.max(e.slowT ?? 0, Math.min(sec, 0.5));
    return;
  }
  e.slowMul = mul;
  e.slowT = Math.max(e.slowT ?? 0, sec);
}

/** 반사벽이 놓이는 거리: 노리는 적 무리의 뒤쪽 (무리 중심에서 플레이어 반대쪽으로) */
export const WALL_AHEAD = 110;
const WALL_BEHIND = 80;

/**
 * wall (반사벽): 앞쪽 적 무리의 뒤편에, 플레이어→무리 방향과 수직인 벽을 세운다.
 * 공과 날아가던 적은 벽의 어느 쪽에서 닿든 똑같이 튕긴다 (11/24: 벽을 세운 쪽에서 나가는 공만 지나가게 하던 예외를 없앰 —
 * 플레이어가 움직이면 같은 벽이 어떤 때는 통과, 어떤 때는 반사로 보여 일관성이 없었다).
 * 벽이 무리 뒤에 서므로 무리를 빗나간 공·튕겨 나간 적이 무리 쪽으로 돌아온다 (당구의 쿠션 역할).
 * 걸어오는 적에게는 울타리다 (뚫고 지나가지 못한다).
 * 앞쪽 350px 안에 적이 3마리 이상 있을 때만 세운다. 갈래 A는 무리 쪽으로 오므린 V자 2장,
 * 진화 만화경은 플레이어 쪽이 열린 ㄷ자 주머니 3장 (공이 들어가 안에서 여러 번 튕긴다).
 * 타격 수 = 벽 한 번 세운 동안 튕긴 횟수 (tickWalls가 더한다).
 */
function fireWall(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const ahead = enemiesWithin(g, p.x, p.y, 350, buf).filter((e) => inCone(g, e, 70));
  if (ahead.length < 3) return -1;
  // 범위 보너스는 최대 RULES.wall.areaCap배까지만 길이에 반영한다 (화면을 가로지르는 벽 방지)
  const len = param(lv, "length") * Math.min(p.stats.area, RULES.wall.areaCap);
  const t = param(lv, "duration");
  const base = { t, weapon: w, boost: lv.params.boost ?? 1, aimAssist: !!lv.params.aimAssist, shock: lv.params.wallShock ?? 0 };
  const seg = (cx: number, cy: number, ang: number): Wall => ({
    ...base,
    x1: cx + (Math.cos(ang) * len) / 2,
    y1: cy + (Math.sin(ang) * len) / 2,
    x2: cx - (Math.cos(ang) * len) / 2,
    y2: cy - (Math.sin(ang) * len) / 2,
  });
  // 무리 중심과 플레이어→무리 방향
  let mx = 0;
  let my = 0;
  for (const e of ahead) {
    mx += e.x;
    my += e.y;
  }
  mx /= ahead.length;
  my /= ahead.length;
  let dx = mx - p.x;
  let dy = my - p.y;
  const dl = Math.hypot(dx, dy);
  // 비교 실험(RULES.wall.front): 예전처럼 플레이어 이동 방향 앞에 세운다
  if (RULES.wall.front) {
    dx = p.faceX;
    dy = p.faceY;
    mx = p.x + dx * (WALL_AHEAD - WALL_BEHIND);
    my = p.y + dy * (WALL_AHEAD - WALL_BEHIND);
  } else if (dl < 1e-6) {
    dx = p.faceX;
    dy = p.faceY;
  } else {
    dx /= dl;
    dy /= dl;
  }
  const face = Math.atan2(dy, dx);
  const clampX = (x: number): number => Math.max(20, Math.min(g.arena.w - 20, x));
  const clampY = (y: number): number => Math.max(20, Math.min(g.arena.h - 20, y));
  const bx = clampX(mx + dx * WALL_BEHIND);
  const by = clampY(my + dy * WALL_BEHIND);
  // 11/24: 새 벽을 세우면 같은 무기의 이전 벽은 치운다 (동시 1세트). 남아 있는 벽이 다음 무리로 던지는 공 길을 막았다
  // (반사벽 시작 빌드 11~46 완주: 공이 벽을 지나가게 하면 32 → 51/144, docs/2026-11-24-런조정.md)
  if (RULES.wall.oneSet) g.walls = g.walls.filter((wl) => wl.weapon !== w);
  if (lv.params.triangle) {
    // ㄷ자 주머니: 무리 뒤 한 장 + 양옆 두 장 (플레이어 쪽이 열림)
    const half = len * 0.5;
    g.walls.push(seg(bx, by, face + Math.PI / 2));
    const sx = -dy * half;
    const sy = dx * half;
    g.walls.push(seg(clampX(bx + sx - dx * half), clampY(by + sy - dy * half), face));
    g.walls.push(seg(clampX(bx - sx - dx * half), clampY(by - sy - dy * half), face));
  } else if (param(lv, "walls", 1) >= 2) {
    // V자: 무리 뒤 양옆에 플레이어 쪽으로 30° 오므린 벽 두 장 (튕긴 공·적이 가운데로 모인다)
    const sx = -dy * len * 0.45;
    const sy = dx * len * 0.45;
    g.walls.push(seg(clampX(bx + sx), clampY(by + sy), face + Math.PI / 2 + Math.PI / 6), seg(clampX(bx - sx), clampY(by - sy), face + Math.PI / 2 - Math.PI / 6));
  } else {
    g.walls.push(seg(bx, by, face + Math.PI / 2));
  }
  // 상한을 넘으면 오래된 벽부터 치운다 (새 벽이 뒤에 쌓인다)
  if (g.walls.length > RULES.wall.maxActive) g.walls.splice(0, g.walls.length - RULES.wall.maxActive);
  firedIds = [];
  return 0;
}

/** 반사벽: 날아가는 적이 벽에 닿고 벽 쪽으로 움직이면 거울 반사. 적분 뒤에 돈다. */
export function tickWalls(g: Game): void {
  if (g.walls.length === 0) return;
  for (const wl of g.walls) wl.t -= DT;
  g.walls = g.walls.filter((wl) => wl.t > 0);
  for (const e of g.enemies) {
    if (e.dead) continue;
    if (e.state !== "launched") {
      // 걸어오는 적에게 벽은 울타리: 뚫고 지나가지 못하고 벽 바깥으로 밀려난다
      for (const wl of g.walls) blockWalker(e, wl);
      continue;
    }
    for (const wl of g.walls) {
      const vx = wl.x2 - wl.x1;
      const vy = wl.y2 - wl.y1;
      const l2 = vx * vx + vy * vy;
      const u = l2 > 0 ? Math.max(0, Math.min(1, ((e.x - wl.x1) * vx + (e.y - wl.y1) * vy) / l2)) : 0;
      const qx = wl.x1 + vx * u;
      const qy = wl.y1 + vy * u;
      const dx = e.x - qx;
      const dy = e.y - qy;
      const d = Math.hypot(dx, dy);
      if (d > e.radius || d < 1e-9) continue;
      const nx = dx / d;
      const ny = dy / d;
      const vn = e.vx * nx + e.vy * ny;
      if (vn >= 0) continue;
      e.vx -= 2 * vn * nx;
      e.vy -= 2 * vn * ny;
      if (wl.aimAssist) aimAtSameColor(g, e, Math.PI / 7);
      const sp = Math.hypot(e.vx, e.vy);
      const want = Math.min(1100, sp * wl.boost);
      if (sp > 1e-9) {
        e.vx *= want / sp;
        e.vy *= want / sp;
      }
      e.x = qx + nx * (e.radius + 0.5);
      e.y = qy + ny * (e.radius + 0.5);
      e.wallBounces++;
      wl.weapon.hits++;
      if (wl.shock > 0) shockwave(g, qx, qy, wl.shock, RULES.match.shockKnock * 0.4, { chainDepth: e.chainDepth, chainT: e.chainT });
      break;
    }
  }
}

/** 평소·기절 상태의 적이 벽에 겹치면 벽에서 가까운 쪽으로 밀어낸다 (벽을 사이에 두고 플레이어를 막는다) */
function blockWalker(e: Enemy, wl: Wall): void {
  const vx = wl.x2 - wl.x1;
  const vy = wl.y2 - wl.y1;
  const l2 = vx * vx + vy * vy;
  const u = l2 > 0 ? Math.max(0, Math.min(1, ((e.x - wl.x1) * vx + (e.y - wl.y1) * vy) / l2)) : 0;
  const qx = wl.x1 + vx * u;
  const qy = wl.y1 + vy * u;
  const dx = e.x - qx;
  const dy = e.y - qy;
  const d = Math.hypot(dx, dy);
  if (d >= e.radius || d < 1e-9) return;
  e.x = qx + (dx / d) * e.radius;
  e.y = qy + (dy / d) * e.radius;
}

/** 진행 방향을 가장 가까운 같은 색(400px 안) 쪽으로 최대 maxTurn 라디안 돌린다 */
function aimAtSameColor(g: Game, e: Enemy, maxTurn: number): void {
  let best: Enemy | null = null;
  let bestD = 400 * 400;
  for (const o of g.enemies) {
    if (o === e || o.dead || o.rank !== "normal" || (o.color !== e.color && o.color !== "rainbow")) continue;
    const d = (o.x - e.x) ** 2 + (o.y - e.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  if (!best) return;
  const sp = Math.hypot(e.vx, e.vy);
  const cur = Math.atan2(e.vy, e.vx);
  let diff = Math.atan2(best.y - e.y, best.x - e.x) - cur;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  if (Math.abs(diff) > Math.PI / 2) return;
  const a = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
  e.vx = Math.cos(a) * sp;
  e.vy = Math.sin(a) * sp;
}

/** 쿨다운이 끝난 무기를 쏜다. 쏠 대상이 없으면 쿨다운 0에서 기다린다. */
export function fireWeapons(g: Game): void {
  const buf: number[] = [];
  for (const w of g.weapons) {
    // 양몰이 개는 추적 AI보다 먼저 속도를 정해야 해서 tickHerds가 따로 돈다 (적분 앞)
    if (w.level.params.herd) continue;
    if (w.def.behavior === "orbit") {
      if (w.level.params.yoyo) tickYoyo(g, w, buf);
      else tickOrbit(g, w, buf);
      continue;
    }
    // 이동 울타리는 쿨다운 없이 늘 플레이어 앞에 있다
    if (w.level.params.attach) {
      tickHurdle(g, w, buf);
      continue;
    }
    if (w.level.params.wire) tickWires(g);
    if (w.level.params.stardust) tickStars(g);
    w.cd = Math.max(0, w.cd - DT);
    if (w.cd > 0) continue;
    let hits: number;
    switch (w.def.behavior) {
      case "pulse":
        hits = w.level.params.armor ? fireArmor(g, w) : w.level.params.bankpop ? fireBankPop(g, w, buf) : w.level.params.frost ? fireFrost(g, w, buf) : w.level.params.fuse ? fireKegs(g, w, buf) : firePulse(g, w, buf);
        break;
      case "directional":
        hits = w.level.params.fan ? fireFan(g, w, buf) : fireDirectional(g, w, buf);
        break;
      case "zone":
        hits = w.level.params.garden ? fireSeed(g, w, buf) : w.level.params.paint ? firePuddle(g, w, buf) : fireZone(g, w, buf);
        break;
      case "pull":
        hits = w.level.params.swap ? fireSwap(g, w, buf) : w.level.params.gulp ? fireGulp(g, w, buf) : firePull(g, w, buf);
        break;
      case "projectile":
        hits = w.level.params.echo ? fireEcho(g, w) : w.level.params.stardust ? fireStars(g, w, buf) : w.level.params.wire ? fireWire(g, w, buf) : w.level.params.bank ? fireBank(g, w) : fireProjectile(g, w, buf);
        break;
      case "wall":
        hits = fireWall(g, w, buf);
        break;
      default:
        throw new Error(`${w.def.id}: 동작 모듈(${w.def.behavior})이 아직 없음`);
    }
    if (hits < 0) continue;
    w.cd = cooldownOf(g, w.level, w.def.id);
    w.fires++;
    w.hits += hits;
    for (const e of g.enemies) if (firedIds.includes(e.id)) markCause(e, w.def.id);
    g.events.push({ type: "fire", weapon: w.def.id, hits, ids: firedIds });
  }
}

/**
 * 토템 지속: 대상 색의 평소 상태 적을 토템 중심으로 끌어당긴다 (추적 AI보다 우선).
 * 공간 해시를 다시 채우기 전에 돌기 때문에 적 목록을 직접 훑는다 (토템은 몇 개뿐이다).
 */
export function tickTotems(g: Game): void {
  for (const t of g.totems) {
    t.t -= DT;
    const inRange = [];
    for (const e of g.enemies) {
      if (e.dead || e.state !== "walk" || e.color !== t.color || e.rank !== "normal" || e.trait === "spiky") continue;
      const dx = t.x - e.x;
      const dy = t.y - e.y;
      const reach = t.radius + e.radius;
      if (dx * dx + dy * dy <= reach * reach) inRange.push(e);
    }
    if (t.prism) {
      for (const e of g.enemies) {
        if (e.dead || e.state !== "walk" || e.color === t.color || e.color === "rainbow" || e.rank !== "normal") continue;
        const reach = t.radius + e.radius;
        if ((t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= reach * reach) {
          e.color = t.color;
          inRange.push(e);
        }
      }
    }
    // 끌려온 적이 쌓이는 더미의 반경 (원 n개를 빽빽하게 쌓은 크기). 더미 안에 든 적은 더 끌지 않는다.
    // 이게 없으면 끄는 속도가 겹침 해소를 이겨 적이 한 점으로 압축된다 (야간 점검에서 발견).
    const pile = pileRadius(inRange.length);
    for (const e of inRange) {
      const dx = t.x - e.x;
      const dy = t.y - e.y;
      const d = Math.hypot(dx, dy);
      if (t.weapon) e.cause = t.weapon.def.id;
      if (!t.pulled.has(e.id)) {
        t.pulled.add(e.id);
        if (t.weapon) t.weapon.hits++;
      }
      // 색 웅덩이 A: 끌지 않는다 (색만 바꾼다)
      if (t.pullSpeed <= 0) continue;
      if (d < pile) {
        e.vx = 0;
        e.vy = 0;
      } else {
        e.vx = (dx / d) * t.pullSpeed;
        e.vy = (dy / d) * t.pullSpeed;
      }
    }
  }
  for (const t of g.totems) if (t.paintRate) tickPuddle(g, t);
  // 압축: 끌려와 서로 닿은 같은 색 3마리 이상은 발사 없이 팝
  for (const t of g.totems) {
    if (!t.contact) continue;
    // 토템 더미(끌려온 적이 쌓이는 반경) 안에 같은 색이 3마리 이상 모이면 한 무리로 본다
    const pulledHere = g.enemies.filter((e) => !e.dead && e.rank === "normal" && e.color === t.color && t.pulled.has(e.id));
    const pile = pileRadius(pulledHere.length) + MAX_ENEMY_RADIUS;
    const group = pulledHere.filter((e) => (t.x - e.x) ** 2 + (t.y - e.y) ** 2 <= pile * pile);
    if (group.length >= RULES.match.minSize) popNow(g, group, group[0] as Enemy, { shock: t.popShock, by: t.weapon?.def.id ?? "magnet_totem" });
  }
  g.totems = g.totems.filter((t) => t.t > 0);
}

/** 끌려온 적 n마리가 쌓이는 더미의 반경 (원 n개를 빽빽하게 쌓은 크기) */
function pileRadius(n: number): number {
  return Math.max(18, 14 * Math.sqrt(n / 0.85));
}

/** 지연 효과: 이중파의 다음 파동, 착지 충격파 */
export function tickEffects(g: Game): void {
  if (g.effects.length === 0) return;
  const buf: number[] = [];
  const due = g.effects.filter((f) => (f.t -= DT) <= 0);
  g.effects = g.effects.filter((f) => f.t > 0);
  for (const f of due) {
    if (f.kind === "pulse") {
      const hit = pulseOnce(g, f.weapon, f.radius, f.knock, f.coneDeg, buf);
      f.weapon.hits += hit.length;
    } else if (f.kind === "star") {
      landStar(g, f, buf);
    } else if (f.kind === "cracker") {
      explodeKeg(g, f, buf);
    } else if (f.kind === "echo") {
      const lv = f.weapon.level;
      launchAuxBall(g, f.ang, f.color, f.weapon.def.id, lv.params.xpMul ?? 1, lv.params.steer ?? 0);
      g.events.push({ type: "echo", x: g.player.x, y: g.player.y });
    } else if (f.kind === "fan") {
      const n = gust(g, f.weapon, buf);
      f.weapon.hits += n;
    } else {
      shockwave(g, f.x, f.y, f.radius, f.knock, { chainDepth: 0, chainT: 0 });
    }
  }
}


/* ───────────────────────── 캐릭터 전용 무기 (11/30) ───────────────────────── */

/** 같은 색 무리를 다시 찾는 간격 (s) */
const HERD_RECALC = 0.3;
/** 개가 무리 둘레를 도는 거리 = 무리 반지름 + 이 값 */
const HERD_OFFSET = 36;

/** 색마다 가장 큰 같은 색 무리 (2마리 이상), 큰 순서 */
function herdClusters(g: Game): { color: MatchColor; x: number; y: number; ids: Set<number>; n: number; r: number }[] {
  const out: { color: MatchColor; x: number; y: number; ids: Set<number>; n: number; r: number }[] = [];
  for (const color of MATCH_COLORS) {
    let best: { x: number; y: number; ids: number[] } | null = null;
    for (const c of readyClusters(g, color, 2)) if (!best || c.ids.length > best.ids.length) best = c;
    if (best) out.push({ color, x: best.x, y: best.y, ids: new Set(best.ids), n: best.ids.length, r: 18 + 8 * Math.sqrt(best.ids.length) });
  }
  return out.sort((a, b) => b.n - a.n || MATCH_COLORS.indexOf(a.color) - MATCH_COLORS.indexOf(b.color));
}

/**
 * 양몰이 개 (orbit 모듈 재사용): 개가 가장 큰 같은 색 무리 둘레를 돌며, 무리 밖의 같은 색 적(range 안)을 무리 쪽으로 몰아넣는다.
 * 추적 AI보다 먼저 속도를 덮어써야 해서 (토템과 같은 자리) step이 적분 앞에서 부른다.
 * 색 공 규칙: 몰기만 한다 (터뜨리는 건 공). 예전 규칙: 개가 한 마리씩 물어 무리로 던져 부딪힌다 (올가미처럼).
 * 갈래 B 포위: 무리가 minCluster마리 이상이면 개가 몰아세워 stun초 동안 멈춰 세운다 (3초 간격). 7B: 그 무리를 공으로 터뜨리면 보상 ×weakMul.
 * 진화: allColors면 개가 모든 색 무리를 맡는다.
 */
export function tickHerds(g: Game): void {
  for (const w of g.weapons) if (w.level.params.herd) tickHerd(g, w);
}

function tickHerd(g: Game, w: WeaponInstance): void {
  const p = g.player;
  const lv = w.level;
  const period = Math.max(0.6, cooldownOf(g, lv));
  const nDogs = Math.round(param(lv, "dogs", 1));
  const range = param(lv, "range") * p.stats.area;
  const speed = param(lv, "speed", 70);
  w.angle = ((w.angle ?? 0) + (2 * Math.PI * DT) / period) % (2 * Math.PI);
  w.cd = Math.max(0, w.cd - DT);
  // 무리를 다시 찾아 개를 배정한다
  if (w.herdAt === undefined || g.time - w.herdAt >= HERD_RECALC) {
    w.herdAt = g.time;
    const cl = herdClusters(g);
    w.dogs = [];
    if (cl.length > 0) {
      for (let k = 0; k < nDogs; k++) {
        const ci = k % cl.length;
        const c = cl[ci] as (typeof cl)[number];
        w.dogs.push({ x: c.x, y: c.y, cx: c.x, cy: c.y, color: c.color, r: c.r });
      }
    }
    w.herdClusters = cl.slice(0, Math.max(1, Math.min(cl.length, nDogs)));
    // 포위 (갈래 B): 큰 무리를 멈춰 세우고, 7B 약점 표시
    const minC = lv.params.minCluster ?? 5;
    for (const c of w.herdClusters) {
      if (lv.params.weakMul) for (const e of g.enemies) if (c.ids.has(e.id)) e.herdT = g.time + 0.6;
      if (lv.params.surround && c.n >= minC && w.cd <= 0) {
        for (const e of g.enemies) if (c.ids.has(e.id) && e.rank === "normal") slowEnemy(e, 1, lv.params.stun ?? 1);
        w.cd = 3;
        w.fires++;
      }
    }
  }
  // 개 자리 (화면용): 무리 둘레를 돈다. 같은 무리에 여러 마리면 같은 간격으로
  if (w.dogs) {
    const seatCount = new Map<string, number>();
    for (const d of w.dogs) seatCount.set(d.color, (seatCount.get(d.color) ?? 0) + 1);
    const seen = new Map<string, number>();
    for (const d of w.dogs) {
      const i = seen.get(d.color) ?? 0;
      seen.set(d.color, i + 1);
      const a = (w.angle ?? 0) + (i / (seatCount.get(d.color) ?? 1)) * 2 * Math.PI;
      d.x = d.cx + Math.cos(a) * (d.r + HERD_OFFSET);
      d.y = d.cy + Math.sin(a) * (d.r + HERD_OFFSET);
    }
  }
  const clusters = w.herdClusters ?? [];
  if (clusters.length === 0) return;
  // 몰이: 무리 밖의 같은 색 평소 상태 적을 무리 중심으로 (추적 AI보다 우선)
  const biteDue = !g.ballMode && ((w.spin = (w.spin ?? 0) + DT) >= period / 2);
  if (biteDue) w.spin = 0;
  const bit = new Set<number>();
  for (const c of clusters) {
    for (const e of g.enemies) {
      if (e.dead || e.state !== "walk" || e.rank !== "normal" || e.color !== c.color || e.trait === "spiky" || c.ids.has(e.id)) continue;
      const dx = c.x - e.x;
      const dy = c.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d > range || d < 1e-6) continue;
      e.cause = w.def.id;
      if (d < c.r + e.radius + 4) {
        e.vx = 0;
        e.vy = 0;
      } else {
        e.vx = (dx / d) * speed;
        e.vy = (dy / d) * speed;
      }
      if (!w.lastHit) w.lastHit = new Map();
      if (!w.lastHit.has(e.id) || g.time - (w.lastHit.get(e.id) as number) > 3) {
        w.lastHit.set(e.id, g.time);
        w.hits++;
      }
      // 예전 규칙: 개가 가장 가까운 한 마리를 물어 무리 쪽으로 던진다 (올가미 도착 속도)
      if (biteDue && !bit.has(c.ids.size) && d > TOUCH_SLACK * 2) {
        bit.add(c.ids.size);
        const near = g.enemies.find((o) => c.ids.has(o.id) && !o.dead);
        if (near) {
          const gap = Math.hypot(near.x - e.x, near.y - e.y) - e.radius - near.radius;
          if (gap >= TOUCH_SLACK) launch(e, near.x - e.x, near.y - e.y, Math.min(w.level.support, speedToArrive(gap, LASSO_ARRIVE_SPEED)) * e.mass, WEAPON_LAUNCH);
        }
      }
    }
  }
  if (w.lastHit && w.lastHit.size > 300) for (const [id, t] of w.lastHit) if (g.time - t > 3) w.lastHit.delete(id);
  // 한 바퀴를 발사 1회로 센다 (포위가 이미 센 무기도 있다)
  if (!lv.params.surround && (w.spin = (w.spin ?? 0) + (g.ballMode ? DT : 0)) >= period) {
    w.spin = 0;
    w.fires++;
  }
}

/**
 * 이동 울타리 (wall 모듈 재사용): 이동 방향 앞에 울타리를 들고 다닌다 (attach).
 * 걸어오는 적은 울타리를 지나지 못하고(tickWalls의 blockWalker), 날아가는 적과 멀리 갔다 돌아온 색 공은 튕긴다 (쿠션 +1).
 * 접촉 피해는 guard만큼 줄어든다 (game.contactDamage). 갈래 A: 양옆까지 ㄷ자, B 불도저: 앞으로 가며 닿은 적을 민다.
 */
function tickHurdle(g: Game, w: WeaponInstance, buf: number[]): void {
  const p = g.player;
  const lv = w.level;
  g.walls = g.walls.filter((wl) => wl.weapon !== w);
  const len = param(lv, "length") * Math.min(p.stats.area, RULES.wall.areaCap);
  const fl = Math.hypot(p.faceX, p.faceY) || 1;
  const fx = p.faceX / fl;
  const fy = p.faceY / fl;
  const dist = p.radius + 46;
  const base = { t: 0.5, weapon: w, boost: lv.params.boost ?? 1, aimAssist: !!lv.params.aimAssist, shock: lv.params.wallShock ?? 0, carried: true };
  const seg = (cx: number, cy: number, ax: number, ay: number, l: number): Wall => ({
    ...base,
    x1: cx + (ax * l) / 2,
    y1: cy + (ay * l) / 2,
    x2: cx - (ax * l) / 2,
    y2: cy - (ay * l) / 2,
  });
  const cx = p.x + fx * dist;
  const cy = p.y + fy * dist;
  g.walls.push(seg(cx, cy, -fy, fx, len));
  if (lv.params.sides) {
    // ㄷ자: 앞 울타리 양끝에서 몸 뒤쪽으로 접은 두 장
    const arm = len * 0.45;
    for (const sgn of [1, -1]) {
      const ex = cx + -fy * (len / 2) * sgn;
      const ey = cy + fx * (len / 2) * sgn;
      g.walls.push(seg(ex - fx * (arm / 2), ey - fy * (arm / 2), fx, fy, arm));
    }
  }
  // 밀기: 앞 울타리에 닿은 적을 앞으로 날린다 (예전 규칙은 늘, 색 공 규칙은 무리가 흩어지지 않게 갈래 B 불도저만 살짝 민다).
  // 불도저는 더 자주 민다.
  const bull = !!lv.params.bulldoze;
  if (bull || !g.ballMode) {
    const push = knockOf(g, lv);
    const half = len / 2;
    const rehit = bull ? 0.5 : 1.2;
    for (const e of enemiesWithin(g, cx, cy, half + 20, buf)) {
      if (e.state !== "walk" || e.rank !== "normal" || e.trait === "spiky") continue;
      const ox = e.x - cx;
      const oy = e.y - cy;
      const along = ox * fx + oy * fy;
      const side = Math.abs(-ox * fy + oy * fx);
      if (along < -10 || along > 36 || side > half) continue;
      if (g.ballMode) {
        e.x += fx * 90 * DT;
        e.y += fy * 90 * DT;
        e.cause = w.def.id;
        continue;
      }
      w.lastHit ??= new Map();
      const last = w.lastHit.get(e.id);
      if (last !== undefined && g.time - last < rehit) continue;
      w.lastHit.set(e.id, g.time);
      const [dx, dy] = shoveDir(g, e, fx, fy);
      launch(e, dx, dy, push, src(lv));
      damage(g, e, lv.damage);
      e.cause = w.def.id;
      w.hits++;
    }
    if (w.lastHit && w.lastHit.size > 300) for (const [id, t] of w.lastHit) if (g.time - t > rehit) w.lastHit.delete(id);
  }
  // 발사 횟수 대신 3초마다 하나로 센다 (타격 수 = 튕김 수 / 발사)
  if (w.hurdleAt === undefined || g.time - w.hurdleAt >= 3) {
    w.hurdleAt = g.time;
    w.fires++;
  }
}

/** 예전 규칙의 밀기 방향: 앞 ±60°, 500px 안의 가장 가까운 같은 색 쪽 (없으면 앞). 같은 색 쪽으로 보내야 부딪혀 터진다 */
function shoveDir(g: Game, e: Enemy, fx: number, fy: number): [number, number] {
  let best: Enemy | null = null;
  let bestD = 500;
  for (const o of g.enemies) {
    if (o === e || o.dead || o.rank !== "normal" || (o.color !== e.color && o.color !== "rainbow")) continue;
    const dx = o.x - e.x;
    const dy = o.y - e.y;
    const d = Math.hypot(dx, dy);
    if (d < 1e-6 || d >= bestD || (dx * fx + dy * fy) / d < 0.5) continue;
    best = o;
    bestD = d;
  }
  return best ? [(best.x - e.x) / bestD, (best.y - e.y) / bestD] : [fx, fy];
}

/**
 * 브레이크 샷 (projectile 모듈 재사용 + 색 공 물리): 주기마다 보조 색 공을 자동으로 쏜다.
 * 길은 bankShots가 찾는다: 쿠션을 minCushions~cushions번 거쳐 같은 색 무리(3마리 이상)에 맞는 각도.
 * 공 색은 맞출 적의 색이라 늘 터진다. balls개를 서로 다른 색·무리로 쏜다 (같은 색이면 20° 넘게 떨어진 길).
 * 예전 규칙에서도 같다: 공이 맞은 무리는 바로 팝 (보조 공은 무기 효과다). 길이 없으면 쏘지 않고 기다린다.
 */
function fireBank(g: Game, w: WeaponInstance): number {
  const lv = w.level;
  const shots = bankShots(g, param(lv, "minCushions", 1), param(lv, "cushions", 2));
  if (shots.length === 0) return -1;
  // 쿠션이 많고 큰 무리일수록 좋다 (3쿠션은 보상이 크다)
  shots.sort((a, b) => b.size * (1 + 0.35 * b.cushions) - a.size * (1 + 0.35 * a.cushions) || a.ang - b.ang);
  const n = Math.round(param(lv, "balls", 1));
  const picked: typeof shots = [];
  for (const s of shots) {
    if (picked.length >= n) break;
    const dup = picked.some((o) => o.color === s.color && Math.abs(Math.atan2(Math.sin(o.ang - s.ang), Math.cos(o.ang - s.ang))) < (20 * Math.PI) / 180);
    const sameColor = n > 1 && picked.some((o) => o.color === s.color);
    if (dup || sameColor) continue;
    picked.push(s);
  }
  if (picked.length === 0) picked.push(shots[0] as (typeof shots)[number]);
  for (const s of picked) launchAuxBall(g, s.ang, s.color, w.def.id, lv.params.xpMul ?? 1, lv.params.steer ?? 0);
  firedIds = [];
  return picked.length;
}

/**
 * 색 웅덩이 (zone 모듈 재사용): 노릴 색(가장 많은 색, 동률이면 다음 공 색)의 무리 한가운데에 웅덩이를 만든다.
 * 웅덩이 안의 다른 색 적이 초당 rate마리씩 그 색으로 물든다 (tickPuddle). puddles개면 서로 다른 색 무리마다 하나씩.
 * 갈래 B: pullSpeed로 같은 색을 모으고 느리게 한다. 7B: 한가운데 적 한 마리를 무지개로 (rainbowSeed).
 * 근처(420px)에 평소 상태 적이 4마리 이상이고, 칠할 다른 색이 2마리 이상 있을 때만 만든다.
 */
function firePuddle(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const near = enemiesWithin(g, p.x, p.y, 420, buf).filter((e) => e.rank === "normal" && e.state === "walk" && e.color !== "rainbow" && e.trait !== "spiky");
  if (near.length < 4) return -1;
  const next = g.ball?.next;
  const colors = MATCH_COLORS.map((c) => ({ c, n: near.filter((e) => e.color === c).length }))
    .filter((x) => x.n >= 1)
    .sort((a, b) => b.n - a.n || (a.c === next ? -1 : b.c === next ? 1 : 0));
  const radius = param(lv, "radius") * Math.min(p.stats.area, RULES.totem.areaCap);
  let made = 0;
  for (const { c } of colors) {
    if (made >= param(lv, "puddles", 1)) break;
    const own = near.filter((e) => e.color === c);
    const at = { x: own.reduce((a, e) => a + e.x, 0) / own.length, y: own.reduce((a, e) => a + e.y, 0) / own.length };
    const others = near.filter((e) => e.color !== c && Math.hypot(e.x - at.x, e.y - at.y) <= radius + e.radius);
    if (others.length < 2) continue;
    g.totems.push({
      x: at.x,
      y: at.y,
      radius,
      color: c,
      t: param(lv, "duration"),
      pullSpeed: lv.params.pullSpeed ?? 0,
      pulled: new Set(),
      weapon: w,
      paintRate: param(lv, "rate"),
      paintAcc: 1,
      paintAll: !!lv.params.paintAll,
      slow: lv.params.slow,
      instantPop: !!lv.params.instantPop,
    });
    if (lv.params.rainbowSeed) {
      const seed = [...own, ...others].filter((e) => Math.hypot(e.x - at.x, e.y - at.y) <= radius).sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
      if (seed) {
        seed.color = "rainbow";
        seed.wetT = RULES.paint.dry;
      }
    }
    made++;
  }
  if (made === 0) return -1;
  firedIds = [];
  return made;
}

/** 웅덩이 한 틱: 중심에서 가까운 다른 색 적부터 초당 paintRate마리씩 이 색으로 칠한다 */
function tickPuddle(g: Game, t: Totem): void {
  const w = t.weapon;
  t.paintAcc = (t.paintAcc ?? 0) + (t.paintRate ?? 0) * DT;
  while (t.paintAcc >= 1) {
    let best: Enemy | null = null;
    let bestD = Infinity;
    for (const e of g.enemies) {
      if (e.dead || e.state !== "walk" || e.rank !== "normal" || e.color === t.color || e.color === "rainbow" || e.trait === "spiky") continue;
      const d = Math.hypot(e.x - t.x, e.y - t.y);
      if (d > t.radius + e.radius || d >= bestD) continue;
      best = e;
      bestD = d;
    }
    if (!best) {
      t.paintAcc = Math.min(t.paintAcc, 1);
      break;
    }
    t.paintAcc -= 1;
    best.color = t.color;
    best.wetT = RULES.paint.dry;
    if (w) {
      best.cause = w.def.id;
      w.hits++;
    }
    // 예전 규칙: 칠한 적은 같은 색 무리 쪽으로 밀려 부딪친다 (페인트 총과 같다). 색 공 규칙은 색만 바꾼다 (터뜨리는 건 공)
    if (!g.ballMode && w) {
      let mate: Enemy | null = null;
      let md = 320;
      for (const o of g.enemies) {
        if (o === best || o.dead || o.rank !== "normal" || o.color !== t.color) continue;
        const d = Math.hypot(o.x - best.x, o.y - best.y);
        if (d < md) {
          md = d;
          mate = o;
        }
      }
      if (mate) {
        const gap = md - best.radius - mate.radius;
        if (gap >= TOUCH_SLACK) launch(best, mate.x - best.x, mate.y - best.y, Math.min(w.level.support, speedToArrive(gap, LASSO_ARRIVE_SPEED)) * best.mass, WEAPON_LAUNCH);
      }
    }
    // 7A: 칠한 색이 3마리 이상 닿으면 바로 팝 (예전 규칙)
    if (t.instantPop) {
      const grp = touchingGroup(g.enemies, [best], RULES.physics.contactSlack);
      if (grp.length >= RULES.match.minSize) popNow(g, grp, best, { by: w?.def.id ?? "color_puddle" });
    }
  }
  if (t.slow) {
    for (const e of g.enemies) {
      if (e.dead || e.state !== "walk" || e.rank !== "normal") continue;
      if (Math.hypot(e.x - t.x, e.y - t.y) <= t.radius + e.radius) slowEnemy(e, t.slow, 0.3);
    }
  }
}

/* ───────────────────────── 꽁꽁·펑펑·살랑 전용 무기 ───────────────────────── */

/**
 * 얼음 숨 (pulse 모듈 재사용): 둘레의 일반 방울을 가까운 것부터 cap마리까지 freeze초 얼려 멈춘다 (기절 상태라 닿아도 아프지 않다).
 * 얼어 있는 방울이 팝 충격파를 맞으면 boost배 세게, flight배 멀리 난다 (world/physics.ts의 launch). 이미 언 방울은 다시 얼리지 않는다.
 */
function fireFrost(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const radius = param(lv, "radius") * p.stats.area;
  const targets = enemiesWithin(g, p.x, p.y, radius, buf)
    .filter((e) => e.rank === "normal" && e.state !== "launched" && !((e.frozenT ?? 0) > 0))
    .sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - ((b.x - p.x) ** 2 + (b.y - p.y) ** 2) || a.id - b.id)
    .slice(0, param(lv, "cap"));
  if (targets.length < 2) return -1;
  const sec = param(lv, "freeze");
  for (const e of targets) {
    damage(g, e, lv.damage);
    e.state = "stunned";
    e.stunT = sec;
    e.frozenT = sec;
    e.ice = { boost: param(lv, "boost"), flight: param(lv, "flight"), homing: lv.params.homing };
    e.vx = 0;
    e.vy = 0;
  }
  firedIds = targets.map((e) => e.id);
  return targets.length;
}

/** 폭죽 통을 더 놓을 자리를 찾는 거리 (px) */
const KEG_SEEK = 420;

/**
 * 폭죽 통 (pulse 모듈 재사용): 발밑에 통을 두면 fuse초 뒤 터진다. kegs가 2 이상이면 나머지는 방울이 가장 몰린 곳에
 * (앞 통과 겹치지 않게) 조금씩 늦게 터지게 놓는다. 첫 통 둘레에 방울이 2마리 이상 있을 때만 놓는다.
 * 타격 수는 터질 때 센다.
 */
function fireKegs(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const radius = param(lv, "radius") * p.stats.area;
  if (enemiesWithin(g, p.x, p.y, radius * 1.4, buf).length < 2) return -1;
  const fuse = param(lv, "fuse");
  const spots = [{ x: p.x, y: p.y }];
  const near = enemiesWithin(g, p.x, p.y, KEG_SEEK, buf);
  const count = (at: { x: number; y: number }): number => near.filter((e) => (e.x - at.x) ** 2 + (e.y - at.y) ** 2 <= radius * radius).length;
  const free = near.map((e) => ({ x: e.x, y: e.y, n: count(e) })).sort((a, b) => b.n - a.n);
  for (const c of free) {
    if (spots.length >= param(lv, "kegs", 1)) break;
    if (spots.every((s) => Math.hypot(s.x - c.x, s.y - c.y) > radius)) spots.push({ x: c.x, y: c.y });
  }
  const knock = knockOf(g, lv);
  spots.forEach((s, k) => {
    const t = fuse + k * 0.15;
    g.effects.push({ kind: "cracker", t, total: t, weapon: w, x: s.x, y: s.y, radius, knock });
    const second = lv.params.second;
    if (second) g.effects.push({ kind: "cracker", t: t + 0.45, total: 0.45, weapon: w, x: s.x, y: s.y, radius, knock: second * p.stats.knock_power });
  });
  firedIds = [];
  return 0;
}

function explodeKeg(g: Game, f: { weapon: WeaponInstance; x: number; y: number; radius: number; knock: number }, buf: number[]): void {
  const w = f.weapon;
  for (const e of enemiesWithin(g, f.x, f.y, f.radius, buf)) {
    // 엘리트·보스는 밀지 않는다 (계속 밀려 다가오지도 공격하지도 못하면 후반 보스가 너무 쉽다). 피해만 준다
    if (e.rank === "normal") launch(e, e.x - f.x, e.y - f.y, f.knock, src(w.level));
    markCause(e, w.def.id);
    damage(g, e, w.level.damage);
    w.hits++;
  }
  g.events.push({ type: "blast", x: f.x, y: f.y, radius: f.radius });
}

/** 겨눈 방향을 기억하는 시간 (s). 그보다 오래되면 바라보는 쪽 */
const AIM_HOLD = 2.5;
/** 색 바람에서 색 줄 사이 간격 (px) */
const LANE_GAP = 34;

/**
 * 부채 바람 (directional 모듈 재사용): 겨눈 쪽(없으면 바라보는 쪽) 부채꼴의 방울을 앞으로 보내며 가운데 줄로 모은다.
 * sort면 색마다 나란한 다른 줄로 보내 같은 색끼리 붙게 한다. gusts번 연달아 부친다.
 */
function fireFan(g: Game, w: WeaponInstance, buf: number[]): number {
  const n = gust(g, w, buf);
  if (n < 0) return -1;
  for (let k = 1; k < param(w.level, "gusts", 1); k++) g.effects.push({ kind: "fan", t: 0.35 * k, weapon: w });
  return n;
}

function gust(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const range = param(lv, "range") * p.stats.area;
  const coneDeg = param(lv, "coneDeg");
  const cos = Math.cos((coneDeg * Math.PI) / 180);
  const aim = p.aim && g.time - p.aim.t <= AIM_HOLD ? p.aim : { x: p.faceX, y: p.faceY };
  const fx = aim.x;
  const fy = aim.y;
  const targets = enemiesWithin(g, p.x, p.y, range, buf).filter((e) => {
    if (e.trait === "spiky" || e.rank !== "normal") return false;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    return d < 1e-9 || (dx * fx + dy * fy) / d >= cos;
  });
  if (targets.length < 2) return -1;
  const knock = knockOf(g, lv);
  const focus = param(lv, "focus");
  for (const e of targets) {
    // 가운데 줄에서 벗어난 거리 (왼쪽이 +). sort면 색마다 다른 줄
    const side = -(e.x - p.x) * fy + (e.y - p.y) * fx;
    const idx = (MATCH_COLORS as readonly string[]).indexOf(e.color);
    const lane = lv.params.sort && idx >= 0 ? (idx - 1.5) * LANE_GAP : 0;
    const off = lane - side;
    launch(e, fx * focus - fy * off, fy * focus + fx * off, knock, src(lv));
    e.cause = w.def.id;
    damage(g, e, lv.damage);
  }
  firedIds = targets.map((e) => e.id);
  g.events.push({ type: "gust", x: p.x, y: p.y, dx: fx, dy: fy, range, coneDeg });
  return targets.length;
}

/* ───────────────────────── 파직·새록·빙글 전용 무기 ───────────────────────── */

/** 줄의 남은 시간을 줄인다. 시간이 다 되면 끊긴다 */
function tickWires(g: Game): void {
  for (const e of g.enemies) if (e.link && (e.link.t -= DT) <= 0) delete e.link;
}

/**
 * 번개 줄 (projectile 모듈 재사용): 사거리 안에서 가장 가까운 방울부터 같은 색을 jump 거리 안에서 차례로 이어 links마리까지 한 줄로 묶는다.
 * sets면 서로 다른 색으로 줄을 여러 개. 이은 방울은 피해를 입고 stun초 멈춘다. 따라 터지는 것은 combat/pops.ts의 popWired.
 * 두 마리 이상 이어지는 색이 없으면 쏘지 않는다.
 */
function fireWire(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const range = param(lv, "range") * p.stats.area;
  const jump = param(lv, "jump") * p.stats.area;
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const free = enemiesWithin(g, p.x, p.y, range, buf).filter((e) => e.rank === "normal" && !e.link && e.state !== "launched" && e.color !== "gray" && e.color !== "rainbow");
  const chains: Enemy[][] = [];
  for (const color of MATCH_COLORS) {
    const same = free.filter((e) => e.color === color).sort((a, b) => dist(a, p) - dist(b, p) || a.id - b.id);
    const first = same.shift();
    if (!first) continue;
    const chain = [first];
    let last = first;
    while (chain.length < param(lv, "links") && same.length > 0) {
      let best = -1;
      let bestD = jump * jump;
      for (let i = 0; i < same.length; i++) {
        const d = dist(last, same[i] as Enemy);
        if (d <= bestD) {
          best = i;
          bestD = d;
        }
      }
      if (best < 0) break;
      last = same.splice(best, 1)[0] as Enemy;
      chain.push(last);
    }
    if (chain.length >= 2) chains.push(chain);
  }
  if (chains.length === 0) return -1;
  chains.sort((a, b) => b.length - a.length || dist(a[0]!, p) - dist(b[0]!, p));
  const picked = chains.slice(0, param(lv, "sets", 1));
  const knock = knockOf(g, lv);
  const stunT = param(lv, "stun");
  const ids: number[] = [];
  for (const chain of picked) {
    const id = g.nextWire++;
    chain.forEach((e, ord) => {
      e.link = { id, t: param(lv, "hold"), ord, color: e.color, weapon: w, shock: param(lv, "shock"), knock };
      e.cause = w.def.id;
      hold(e, stunT);
      ids.push(e.id);
    });
    for (const e of chain) damage(g, e, lv.damage);
  }
  firedIds = ids;
  return ids.length;
}

/** 방울을 sec초 동안 그 자리에 멈춰 세운다 (이미 더 긴 기절·얼음이면 그대로) */
function hold(e: Enemy, sec: number): void {
  e.state = "stunned";
  e.stunT = Math.max(e.stunT, sec);
  e.fx = null;
  e.chainDepth = 0;
  e.chainT = 0;
  e.vx = 0;
  e.vy = 0;
}

/** 새순을 심을 때 둘레에 있어야 하는 방울을 찾는 거리 */
const SEED_SEEK = 320;
/** 꽃밭이 방울을 붙잡는 간격 (s), 같은 방울을 풀린 뒤 다시 잡기까지의 여유 */
const GARDEN_EVERY = 0.5;
const GARDEN_REST = 2;

/** 새순 화분 (zone 모듈 재사용): 발밑에 새순을 심는다. 같은 화분의 꽃밭이 이미 그 자리에 있으면 벗어날 때까지 기다린다 */
function fireSeed(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const radius = param(lv, "radius") * Math.min(p.stats.area, RULES.totem.areaCap);
  const mine = g.flowers.filter((f) => f.weapon === w);
  if (mine.some((f) => Math.hypot(f.x - p.x, f.y - p.y) < radius * 0.8)) return -1;
  if (enemiesWithin(g, p.x, p.y, SEED_SEEK, buf).length < 2) return -1;
  if (mine.length >= param(lv, "beds")) g.flowers.splice(g.flowers.indexOf(mine[0]!), 1);
  const grow = param(lv, "grow");
  g.flowers.push({ x: p.x, y: p.y, radius, grow, growTotal: grow, t: param(lv, "duration"), weapon: w, caught: new Map(), cd: 0 });
  firedIds = [];
  return 0;
}

/**
 * 꽃밭: 다 자라면 안에 든 방울을 cap마리까지 root초 붙잡고 피해를 준다 (엘리트·보스는 느려지기만).
 * 플레이어가 핀 꽃밭 안에 있으면 초당 heal만큼 회복 (여러 곳이 겹쳐도 가장 큰 값 하나). 시들 때 burst 반경으로 터진다.
 */
export function tickFlowers(g: Game): void {
  if (g.flowers.length === 0) return;
  const p = g.player;
  let heal = 0;
  const buf: number[] = [];
  for (const f of g.flowers) {
    if (f.grow > 0) {
      f.grow -= DT;
      continue;
    }
    f.t -= DT;
    const lv = f.weapon.level;
    if (Math.hypot(p.x - f.x, p.y - f.y) <= f.radius) heal = Math.max(heal, param(lv, "heal"));
    f.cd -= DT;
    if (f.cd <= 0) {
      f.cd = GARDEN_EVERY;
      const root = param(lv, "root");
      let n = 0;
      // 공간 해시는 지난 틱 끝의 것이라 거리를 다시 잰다
      const inside = enemiesWithin(g, f.x, f.y, f.radius, buf).filter((e) => e.state !== "launched");
      for (const e of inside) if (e.state === "stunned" && f.caught.has(e.id)) n++;
      for (const e of inside) {
        if (n >= param(lv, "cap")) break;
        const last = f.caught.get(e.id);
        if (e.state !== "walk" || (last !== undefined && g.time - last < root + GARDEN_REST)) continue;
        f.caught.set(e.id, g.time);
        f.weapon.hits++;
        e.cause = f.weapon.def.id;
        if (e.rank !== "normal") slowEnemy(e, 0.3, 1);
        else {
          n++;
          hold(e, root);
        }
        damage(g, e, lv.damage);
      }
    }
    const burst = lv.params.burst ?? 0;
    if (f.t <= 0 && burst > 0) {
      const radius = Math.max(f.radius, burst);
      for (const e of enemiesWithin(g, f.x, f.y, radius, buf)) {
        if (e.rank === "normal") {
          launch(e, e.x - f.x, e.y - f.y, knockOf(g, lv), src(lv));
          markCause(e, f.weapon.def.id);
        }
        damage(g, e, lv.damage);
        f.weapon.hits++;
      }
      g.events.push({ type: "blast", x: f.x, y: f.y, radius });
    }
  }
  g.flowers = g.flowers.filter((f) => f.grow > 0 || f.t > 0);
  if (heal > 0 && !p.dead) p.hp = Math.min(p.maxHp, p.hp + heal * DT);
}

/** 끝에서 도는 요요가 조준을 따라가는 속도 (px/s), 같은 방울을 다시 치기까지 (s), 줄의 굵기 */
const YOYO_FOLLOW = 480;
const YOYO_REHIT = 0.45;
const STRING_WIDTH = 4;

/** 조준하는 자리 (최근에 겨누었으면 그 자리, 아니면 가장 가까운 방울) */
function yoyoAim(g: Game, reach: number, buf: number[]): { x: number; y: number } | null {
  const p = g.player;
  if (p.aim && p.aimAt && g.time - p.aim.t <= AIM_HOLD) return { x: p.aimAt.x - p.x, y: p.aimAt.y - p.y };
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const e of enemiesWithin(g, p.x, p.y, reach * 1.2, buf)) {
    const d = (e.x - p.x) ** 2 + (e.y - p.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = { x: e.x - p.x, y: e.y - p.y };
    }
  }
  return best;
}

/** 요요 알의 목표: 조준 방향(벌어진 각만큼 돌려)으로 reach를 넘지 않게 */
function yoyoTarget(aim: { x: number; y: number }, reach: number, spread: number): { x: number; y: number } {
  const d = Math.min(reach, Math.max(60, Math.hypot(aim.x, aim.y)));
  const a = Math.atan2(aim.y, aim.x) + spread;
  return { x: Math.cos(a) * d, y: Math.sin(a) * d };
}

/**
 * 요요 (orbit 모듈 재사용): count개를 조준 쪽으로 던진다. 나가며(out) 치고, 끝에서 hang초 돌며(hang) 조준을 따라가고, 손으로 돌아온다(back).
 * 알에 닿은 방울은 바깥으로 날아가며 피해를 입는다. 플레이어와 알 사이 줄은 걸어오는 방울이 넘지 못하고 (snag이면 걸린 방울이 잠깐 멈춘다),
 * 그래서 움직이면 줄로 방울을 쓸어 낸다. 모두 돌아온 뒤에 쿨다운이 돈다.
 */
function tickYoyo(g: Game, w: WeaponInstance, buf: number[]): void {
  const p = g.player;
  const lv = w.level;
  const reach = param(lv, "reach") * p.stats.area;
  const size = param(lv, "size") * p.stats.area;
  const speed = param(lv, "speed");
  w.yoyos ??= [];
  if (w.yoyos.length === 0) {
    w.cd = Math.max(0, w.cd - DT);
    if (w.cd > 0) return;
    const aim = yoyoAim(g, reach, buf);
    if (!aim) return;
    const count = param(lv, "count");
    for (let k = 0; k < count; k++) {
      const spread = (k - (count - 1) / 2) * 0.7;
      const t = yoyoTarget(aim, reach, spread);
      w.yoyos.push({ x: p.x, y: p.y, phase: "out", t: param(lv, "hang"), spread, tx: t.x, ty: t.y, hit: new Map() });
    }
    w.fires++;
    g.events.push({ type: "fire", weapon: w.def.id, hits: 0, ids: [] });
  }
  const knock = knockOf(g, lv);
  const snag = lv.params.snag ?? 0;
  for (const y of w.yoyos) {
    const ox = y.x;
    const oy = y.y;
    if (y.phase === "hang") {
      y.t -= DT;
      const aim = p.aim && p.aimAt && g.time - p.aim.t <= AIM_HOLD ? { x: p.aimAt.x - p.x, y: p.aimAt.y - p.y } : null;
      if (aim) {
        const t = yoyoTarget(aim, reach, y.spread);
        y.tx = t.x;
        y.ty = t.y;
      }
      if (y.t <= 0) y.phase = "back";
    }
    const gx = y.phase === "back" ? p.x : p.x + y.tx;
    const gy = y.phase === "back" ? p.y : p.y + y.ty;
    const dx = gx - y.x;
    const dy = gy - y.y;
    const d = Math.hypot(dx, dy);
    const step = (y.phase === "hang" ? YOYO_FOLLOW : speed) * DT;
    if (d <= step) {
      y.x = gx;
      y.y = gy;
      if (y.phase === "out") y.phase = "hang";
      else if (y.phase === "back") y.t = -1;
    } else {
      y.x += (dx / d) * step;
      y.y += (dy / d) * step;
    }
    // 알: 닿은 방울을 친다 (날아가는 중인 방울은 두 번 치지 않는다)
    const mx = y.x - ox;
    const my = y.y - oy;
    for (const e of enemiesWithin(g, y.x, y.y, size, buf)) {
      if (e.state === "launched") continue;
      const last = y.hit.get(e.id);
      if (last !== undefined && g.time - last < YOYO_REHIT) continue;
      y.hit.set(e.id, g.time);
      w.hits++;
      if (e.rank === "normal") {
        const rx = e.x - y.x;
        const ry = e.y - y.y;
        // 나가고 돌아올 때는 바깥 + 진행 방향, 끝에서 돌 때는 바깥
        const k = y.phase === "hang" ? 0 : 0.15;
        launch(e, rx + mx * k * size, ry + my * k * size, knock, src(lv));
        markCause(e, w.def.id);
      }
      damage(g, e, lv.damage);
    }
    // 줄: 걸어오는 방울은 넘지 못한다
    const vx = y.x - p.x;
    const vy = y.y - p.y;
    const l2 = vx * vx + vy * vy;
    if (l2 < 1) continue;
    const mid = Math.sqrt(l2) / 2;
    for (const e of enemiesWithin(g, p.x + vx / 2, p.y + vy / 2, mid + STRING_WIDTH, buf)) {
      if (e.dead || e.state === "launched" || e.rank !== "normal") continue;
      const u = Math.max(0, Math.min(1, ((e.x - p.x) * vx + (e.y - p.y) * vy) / l2));
      const qx = p.x + vx * u;
      const qy = p.y + vy * u;
      const ex = e.x - qx;
      const ey = e.y - qy;
      const ed = Math.hypot(ex, ey);
      const min = e.radius + STRING_WIDTH;
      if (ed >= min || ed < 1e-9) continue;
      e.x = Math.max(e.radius, Math.min(g.arena.w - e.radius, qx + (ex / ed) * min));
      e.y = Math.max(e.radius, Math.min(g.arena.h - e.radius, qy + (ey / ed) * min));
      e.cause = w.def.id;
      if (snag > 0 && e.state === "walk") {
        const last = y.hit.get(e.id);
        if (last === undefined || g.time - last >= snag + 1) {
          y.hit.set(e.id, g.time);
          hold(e, snag);
          w.hits++;
        }
      }
    }
  }
  const before = w.yoyos.length;
  w.yoyos = w.yoyos.filter((y) => !(y.phase === "back" && y.t < 0));
  if (before > 0 && w.yoyos.length === 0) w.cd = cooldownOf(g, lv);
}

/* ───────────────────────── 총총·까불 전용 무기 ───────────────────────── */

/** 별이 떨어지기까지 (s) */
const STAR_FALL = 0.6;

/** 일반 방울이면서 색 공으로 맞출 수 있는 색인가 */
const matchable = (e: Enemy): boolean => !e.dead && e.rank === "normal" && (MATCH_COLORS as readonly string[]).includes(e.color);

/** e에 닿아 있는 같은 색 무리 중 가장 큰 것의 크기 (e와 다른 색). 무지개가 되면 그만큼 무리가 자란다 */
function helps(list: Enemy[], e: Enemy): number {
  const count: Record<string, number> = {};
  for (const o of list) {
    if (o === e || o.color === e.color) continue;
    const reach = e.radius + o.radius + TOUCH_SLACK;
    if ((o.x - e.x) ** 2 + (o.y - e.y) ** 2 <= reach * reach) count[o.color] = (count[o.color] ?? 0) + 1;
  }
  return Math.max(0, ...Object.values(count));
}

/**
 * 별가루 (projectile 모듈 재사용): 사거리 안에서 무지개가 되면 가장 쓸모 있는 방울(다른 색 무리에 닿은 것)부터 stars마리를 골라
 * 별을 떨어뜨린다. 맞은 방울은 glow초 동안 무지개가 되어 어느 색 공과도 맞는다.
 */
function fireStars(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const range = param(lv, "range") * p.stats.area;
  const falling = new Set(g.effects.flatMap((f) => (f.kind === "star" ? [f.id] : [])));
  const near = enemiesWithin(g, p.x, p.y, range, buf).filter(matchable);
  const options = near
    .filter((e) => !e.star && !falling.has(e.id))
    .map((e) => ({ e, score: helps(near, e), d: Math.hypot(e.x - p.x, e.y - p.y) }))
    .sort((a, b) => b.score - a.score || a.d - b.d || a.e.id - b.e.id)
    .slice(0, param(lv, "stars"));
  if (options.length === 0) return -1;
  options.forEach((o, k) => {
    const t = STAR_FALL + k * 0.08;
    g.effects.push({ kind: "star", t, total: t, weapon: w, id: o.e.id, x: o.e.x, y: o.e.y });
  });
  firedIds = [];
  return 0;
}

function landStar(g: Game, f: { weapon: WeaponInstance; id: number; x: number; y: number }, buf: number[]): void {
  const w = f.weapon;
  const lv = w.level;
  const e = g.enemies.find((x) => x.id === f.id && !x.dead);
  const x = e?.x ?? f.x;
  const y = e?.y ?? f.y;
  g.events.push({ type: "star-land", x, y });
  if (e && matchable(e)) {
    e.star = { t: param(lv, "glow"), color: e.color };
    e.color = "rainbow";
    e.cause = w.def.id;
    if (e.state !== "launched") hold(e, param(lv, "stun"));
    w.hits++;
    damage(g, e, lv.damage);
  }
  const burst = lv.params.burst ?? 0;
  if (burst <= 0) return;
  const knock = knockOf(g, lv);
  for (const o of enemiesWithin(g, x, y, burst, buf)) {
    if (o === e || o.rank !== "normal") continue;
    launch(o, o.x - x, o.y - y, knock, src(lv));
    markCause(o, w.def.id);
    w.hits++;
  }
}

/** 무지개 시간이 끝나면 원래 색으로 (그사이 칠해져 다른 색이 됐으면 그대로) */
function tickStars(g: Game): void {
  for (const e of g.enemies) {
    if (!e.star || (e.star.t -= DT) > 0) continue;
    if (e.color === "rainbow") e.color = e.star.color;
    delete e.star;
  }
}

/**
 * 바꿔치기 (pull 모듈 재사용): 같은 색이 딱 둘 닿아 있는 곳을 찾아, 그 옆의 다른 색 방울을 떨어져 있는 같은 색 방울과 자리를 바꾼다.
 * 그 자리에 같은 색 셋이 모여 공 한 번에 터진다. swaps곳까지. surprise면 밀려난 방울이 옮겨 간 자리에 충격파.
 */
function fireSwap(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const range = param(lv, "range") * p.stats.area;
  const near = enemiesWithin(g, p.x, p.y, range, buf).filter((e) => matchable(e) && e.state !== "launched");
  const used = new Set<Enemy>();
  const slack = RULES.physics.contactSlack;
  const touching = (a: Enemy, b: Enemy): boolean => Math.hypot(a.x - b.x, a.y - b.y) <= a.radius + b.radius + TOUCH_SLACK;
  const byDist = [...near].sort((a, b) => (a.x - p.x) ** 2 + (a.y - p.y) ** 2 - ((b.x - p.x) ** 2 + (b.y - p.y) ** 2) || a.id - b.id);
  let made = 0;
  const ids: number[] = [];
  for (const a of byDist) {
    if (made >= param(lv, "swaps")) break;
    if (used.has(a)) continue;
    const group = touchingGroup(near, [a], slack);
    if (group.length !== 2 || group.some((e) => used.has(e))) continue;
    const x = byDist.find((e) => e.color !== a.color && !used.has(e) && group.some((m) => touching(m, e)));
    if (!x) continue;
    const y = byDist.find((e) => e.color === a.color && !used.has(e) && !group.includes(e) && !group.some((m) => touching(m, e)) && e !== x);
    if (!y) continue;
    const [ax, ay, bx, by] = [x.x, x.y, y.x, y.y];
    x.x = bx;
    x.y = by;
    y.x = ax;
    y.y = ay;
    for (const e of [...group, x, y]) used.add(e);
    for (const e of [x, y]) {
      hold(e, param(lv, "stun"));
      e.cause = w.def.id;
      ids.push(e.id);
    }
    g.events.push({ type: "swap", ax, ay, bx, by });
    damage(g, x, lv.damage);
    const surprise = lv.params.surprise ?? 0;
    if (surprise > 0) {
      for (const o of enemiesWithin(g, bx, by, surprise, [])) {
        if (o === x || used.has(o) || o.rank !== "normal") continue;
        launch(o, o.x - bx, o.y - by, knockOf(g, lv), src(lv));
        markCause(o, w.def.id);
      }
    }
    made++;
  }
  if (made === 0) return -1;
  firedIds = ids;
  return ids.length;
}

/** 메아리 나팔: 쿨다운이 끝난 뒤에 던진 색 공을 따라 echoes번, spread도씩 번갈아 벌려 다시 쏜다 */
const ECHO_DELAY = 0.3;
const ECHO_GAP = 0.16;
function fireEcho(g: Game, w: WeaponInstance): number {
  const last = g.ball?.lastThrow;
  if (!last || g.time - last.t > 0.1) return -1;
  const lv = w.level;
  const n = Math.round(param(lv, "echoes"));
  const spread = (param(lv, "spread") * Math.PI) / 180;
  for (let k = 0; k < n; k++) {
    // 0, +1, -1, +2 … 순서로 벌린다 (첫 메아리는 던진 쪽 그대로)
    const side = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2);
    g.effects.push({ kind: "echo", t: ECHO_DELAY + k * ECHO_GAP, weapon: w, ang: last.ang + side * spread, color: last.color });
  }
  firedIds = [];
  return n;
}

/** 볼주머니가 뿜은 방울이 겨눈 자리에 닿을 때의 빠르기, 한 마리씩 벌려 놓는 간격 */
const SPIT_ARRIVE = 90;
/** 삼킨 몫이 대장에게 들어가는 배수 */
const GULP_BOSS = 3;
/**
 * 볼주머니 (pull 모듈 재사용): suck 안의 같은 색 방울을 mouth마리까지 삼켜, range 안에서 가장 큰 같은 색 무리 쪽으로 쏟아 낸다.
 * 뿜은 방울은 날아가는 방울이라 무리에 닿아 붙는다 (터뜨리는 것은 내 색 공). 삼킬 색은 지금 공 색을 먼저 본다.
 */
function fireGulp(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  const suck = param(lv, "suck") * p.stats.area;
  const range = param(lv, "range") * p.stats.area;
  const near = enemiesWithin(g, p.x, p.y, range, buf).filter((e) => matchable(e) && e.rank === "normal" && e.state === "walk");
  const dist = (e: Enemy): number => Math.hypot(e.x - p.x, e.y - p.y);
  const slack = RULES.physics.contactSlack;
  let best: { food: Enemy[]; at: Enemy; score: number } | null = null;
  for (const color of MATCH_COLORS) {
    const same = near.filter((e) => e.color === color);
    const food = same.filter((e) => dist(e) <= suck).sort((a, b) => dist(a) - dist(b) || a.id - b.id).slice(0, Math.round(param(lv, "mouth")));
    if (food.length === 0) continue;
    const eaten = new Set(food);
    let at: Enemy | null = null;
    let size = 0;
    for (const e of same) {
      if (eaten.has(e)) continue;
      const group = touchingGroup(same.filter((o) => !eaten.has(o)), [e], slack).length;
      // 무리가 크고, 같으면 멀수록 (가까운 위협을 멀리 보낸다)
      if (group > size || (group === size && at && dist(e) > dist(at))) {
        at = e;
        size = group;
      }
    }
    if (!at) continue;
    const score = food.length + size + (color === g.ball?.current ? 1.5 : 0);
    if (!best || score > best.score) best = { food, at, score };
  }
  if (!best) return -1;
  const { food, at } = best;
  const from = food.map((e) => ({ x: e.x, y: e.y }));
  const dx = at.x - p.x;
  const dy = at.y - p.y;
  const d = Math.hypot(dx, dy) || 1;
  const ux = dx / d;
  const uy = dy / d;
  const ids: number[] = [];
  food.forEach((e, k) => {
    // 입 앞에 한 줄로 내놓고 차례로 뿜는다 (겹쳐 놓으면 서로 밀어낸다)
    const lead = p.radius + e.radius + 4 + k * (e.radius * 2 + 2);
    e.x = p.x + ux * lead;
    e.y = p.y + uy * lead;
    const gap = Math.max(20, d - lead - e.radius - at.radius);
    launch(e, ux, uy, Math.min(knockOf(g, lv), speedToArrive(gap, SPIT_ARRIVE)) * e.mass, src(lv));
    markCause(e, w.def.id);
    damage(g, e, lv.damage);
    ids.push(e.id);
  });
  // 대장이 범위 안에 있으면 삼킨 몫만큼 한 입 맞힌다 (뿜은 방울만으로는 엘리트·보스를 못 건드린다)
  const boss = enemiesWithin(g, p.x, p.y, range, []).filter((e) => e.rank !== "normal").sort((a, b) => dist(a) - dist(b) || a.id - b.id)[0];
  if (boss) damage(g, boss, lv.damage * food.length * GULP_BOSS);
  g.events.push({ type: "gulp", from, x: at.x, y: at.y, ...(boss ? { boss: { x: boss.x, y: boss.y } } : {}) });
  firedIds = ids;
  return ids.length;
}

/**
 * 저금통 (pulse 모듈 재사용): 저금이 need만큼 차면, 둘레 radius에서 같은 색이 min마리 이상 닿아 있는 무리를 한꺼번에 터뜨린다.
 * 터뜨릴 무리가 없으면 저금을 그대로 둔다.
 */
function fireBankPop(g: Game, w: WeaponInstance, buf: number[]): number {
  const p = g.player;
  const lv = w.level;
  if ((w.charge ?? 0) < param(lv, "need")) return -1;
  const radius = param(lv, "radius") * p.stats.area;
  const near = enemiesWithin(g, p.x, p.y, radius, buf)
    .filter((e) => matchable(e) && e.rank === "normal" && !guarded(g, e))
    .sort((a, b) => a.id - b.id);
  const seen = new Set<Enemy>();
  const groups: Enemy[][] = [];
  for (const e of near) {
    if (seen.has(e)) continue;
    const group = touchingGroup(near, [e], RULES.physics.contactSlack);
    for (const o of group) seen.add(o);
    if (group.length >= param(lv, "min")) groups.push(group);
  }
  if (groups.length === 0) return -1;
  let hits = 0;
  for (const group of groups) {
    const alive = group.filter((e) => !e.dead);
    if (alive.length === 0) continue;
    popCluster(g, alive.map((e) => g.enemies.indexOf(e)), alive[0]!, alive[0]!.color as MatchColor, { by: w.def.id, mul: lv.params.xpMul ?? 1 });
    hits += alive.length;
  }
  // 이 팝들로 다시 차지 않게 마지막에 비운다
  w.charge = 0;
  g.events.push({ type: "bank", x: p.x, y: p.y, radius });
  firedIds = [];
  return hits;
}

/** 방울 갑옷: 쿨다운마다 한 겹이 저절로 다시 생긴다 (연쇄로도 는다: combat/charge.ts). 대신 맞는 것은 combat/hurt.ts */
function fireArmor(g: Game, w: WeaponInstance): number {
  if ((w.charge ?? 0) >= param(w.level, "cap")) return -1;
  w.charge = (w.charge ?? 0) + 1;
  firedIds = [];
  return 0;
}
