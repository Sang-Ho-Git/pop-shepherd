import { DT, RULES } from "../core/rules.ts";
import { MATCH_COLORS } from "../core/types.ts";
import type { Enemy, Game, Input, MatchColor } from "../core/types.ts";
import { MAX_ENEMY_RADIUS } from "../world/physics.ts";
import { spawnEnemy } from "./spawner.ts";
import { findCluster, touching } from "./match.ts";
import { popCluster } from "./pops.ts";
import { weakBallHit } from "./bosses.ts";
import { breakGuard, guarded } from "./traits.ts";

/**
 * 색 공 던지기 (실험 규칙, g.ballMode).
 * 플레이어는 색 공 하나(current)를 들고, 다음 공(next)이 보인다. 조준한 곳으로 던진다.
 * - 같은 색(또는 무지개)에 맞으면: 맞은 적과 닿아 이어진 같은 색 무리 + 공이 3 이상이면 팝.
 *   모자라면 공이 그 자리에서 같은 색 젤리가 되어 무리에 붙는다 (다음 공으로 터뜨릴 수 있다).
 * - 회색에 맞으면 회색이 공 색으로 물들고 공은 사라진다.
 * - 다른 색·엘리트·보스에 맞으면 당구공처럼 맞고 튕긴다 (적은 살짝 밀리기만, 공은 느려진다).
 * - 공은 굴러가며 느려지고, 울타리·바위·반사벽(쿠션)에서 튕긴다. 너무 느려지면 멈춰 사라진다.
 * - 쿠션을 많이 거친 팝일수록 경험치·골드를 더 준다 (3쿠션 이상이 가장 크다).
 * 길잡이 별(aim_assist)이 있으면 던질 때 조준 방향 둘레의 같은 색 무리 쪽으로 꺾어 준다.
 */

/** 공 색 고르기: 플레이어 근처(600px) 색마다, 같은 색끼리 닿은 짝이 많을수록 더 자주. 근처에 없는 색은 absentWeight */
export function rollBallColor(g: Game): MatchColor {
  const colors: MatchColor[] = g.stage?.colors.length ? [...g.stage.colors] : [...MATCH_COLORS];
  const p = g.player;
  const near = g.enemies.filter((e) => !e.dead && e.rank === "normal" && Math.hypot(e.x - p.x, e.y - p.y) < 600);
  const w = colors.map((c) => {
    const mine = near.filter((e) => e.color === c);
    let pairs = 0;
    for (let i = 0; i < mine.length; i++) for (let j = i + 1; j < mine.length; j++) if (touching(mine[i]!, mine[j]!)) pairs++;
    // 11/24: 근처에 그 색 일반 적이 하나도 없으면 거의 안 나오게 (쏠 데가 없는 공을 연달아 들고 몰리던 문제, 실시간 점검)
    if (mine.length === 0) return RULES.ball.absentWeight;
    // 색 웅덩이가 물들인 색은 다음 공 색으로 나오기 쉽다 (웅덩이마다 +4)
    const puddle = g.totems.filter((t) => t.paintRate && t.color === c).length * 4;
    return 1 + mine.length + pairs * RULES.ball.pairWeight + puddle;
  });
  return g.rng.weighted(colors, w);
}

export function initBall(g: Game): void {
  g.ball = { current: rollBallColor(g), next: rollBallColor(g), cd: 0 };
}

/**
 * 같은 색 무리(minSize마리 이상 닿은) 중심들: 조준 보정과 화면 반짝임에 쓴다.
 * 공간 해시를 쓰지 않는다: 화면 그리기·던지기는 해시를 다시 채우기 전에 불리므로, 적 목록을 직접 훑는다.
 */
export function readyClusters(g: Game, color: MatchColor, minSize = 2): { x: number; y: number; ids: number[] }[] {
  const list = g.enemies.filter((e) => !e.dead && e.rank === "normal" && (e.color === color || e.color === "rainbow") && !guarded(g, e));
  const out: { x: number; y: number; ids: number[] }[] = [];
  const seen = new Set<Enemy>();
  for (const start of list) {
    if (seen.has(start)) continue;
    const group = [start];
    seen.add(start);
    for (let k = 0; k < group.length; k++) {
      const a = group[k]!;
      for (const o of list) {
        if (seen.has(o) || !touching(a, o)) continue;
        seen.add(o);
        group.push(o);
      }
    }
    if (group.length < minSize) continue;
    out.push({ x: group.reduce((t, e) => t + e.x, 0) / group.length, y: group.reduce((t, e) => t + e.y, 0) / group.length, ids: group.map((e) => e.id) });
  }
  return out;
}

/** 던지기: 쿨다운이 끝났고 throwBall이면 조준점 쪽으로 */
export function tickBallThrow(g: Game, input: Input): void {
  const b = g.ball;
  if (!b) return;
  b.cd = Math.max(0, b.cd - DT);
  if (input.swapBall) {
    [b.current, b.next] = [b.next, b.current];
    g.events.push({ type: "ball-swap" });
  }
  if (!input.throwBall || b.cd > 0) return;
  const p = g.player;
  let dx = (input.aimX ?? p.x + p.faceX) - p.x;
  let dy = (input.aimY ?? p.y + p.faceY) - p.y;
  let d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    dx = p.faceX;
    dy = p.faceY;
    d = 1;
  }
  let ang = Math.atan2(dy, dx);
  // 길잡이 별: 조준 방향 ±assist° 안의 같은 색 무리 중 가장 가까운 쪽으로 꺾는다 (180° 이상이면 완전 자동)
  const assist = p.stats.aim_assist;
  if (assist > 0) {
    let best: { a: number; dist: number } | null = null;
    for (const c of readyClusters(g, b.current, 1)) {
      const dist = Math.hypot(c.x - p.x, c.y - p.y);
      if (dist > RULES.ball.range) continue;
      const a = Math.atan2(c.y - p.y, c.x - p.x);
      let diff = a - ang;
      while (diff > Math.PI) diff -= 2 * Math.PI;
      while (diff < -Math.PI) diff += 2 * Math.PI;
      if (Math.abs(diff) > (assist * Math.PI) / 180) continue;
      if (!best || dist < best.dist) best = { a, dist };
    }
    if (best) ang = best.a;
  }
  g.balls.push({
    x: p.x + Math.cos(ang) * (p.radius + RULES.ball.radius),
    y: p.y + Math.sin(ang) * (p.radius + RULES.ball.radius),
    vx: Math.cos(ang) * RULES.ball.speed,
    vy: Math.sin(ang) * RULES.ball.speed,
    color: b.current,
    travel: 0,
    bounces: 0,
    lastHit: -1,
  });
  b.lastThrow = { t: g.time, ang, color: b.current };
  b.current = b.next;
  b.next = rollBallColor(g);
  b.cd = RULES.ball.cooldown * (1 - p.stats.cooldown) * (1 - (p.ballCooldownCut ?? 0));
  g.stats.ballsThrown++;
  g.events.push({ type: "ball-throw", color: g.balls[g.balls.length - 1]!.color });
}

type FlyingBall = { x: number; y: number; vx: number; vy: number; travel?: number };

/** 굴러가는 공의 감속 계수 (1/s): 쿠션 없이 range만큼 가서 minSpeed가 된다 */
export function ballDrag(): number {
  return (RULES.ball.speed - RULES.ball.minSpeed) / RULES.ball.range;
}

function railKeep(g: Game): number {
  return g.player.trait === "three_cushion" ? RULES.ball.cueRailKeep : RULES.ball.railKeep;
}

/** 공이 바위에 닿았으면 바깥으로 밀어내고 반사한다. 닿은 바위 (없으면 null) */
function hitRock(g: Game, ball: FlyingBall): { bumper: boolean } | null {
  for (const rk of g.stage?.rocks ?? []) {
    const dx = ball.x - rk.x;
    const dy = ball.y - rk.y;
    const reach = rk.r + RULES.ball.radius;
    if (dx >= reach || dx <= -reach || dy >= reach || dy <= -reach) continue;
    const d = Math.hypot(dx, dy);
    if (d >= reach || d < 1e-9) continue;
    const nx = dx / d;
    const ny = dy / d;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= 2 * vn * nx;
      ball.vy -= 2 * vn * ny;
    }
    ball.x = rk.x + nx * reach;
    ball.y = rk.y + ny * reach;
    return { bumper: !!rk.bumper };
  }
  return null;
}

/** 막 던진 공이 들고 다니는 울타리를 지나가는 거리 (px) */
const CARRIED_PASS = 220;
/** 방금 공이 튕긴 반사벽 (울타리 7A 각도 보정에 쓴다) */
let lastWall: Game["walls"][number] | null = null;

/** 공이 반사벽(무기)에 닿고 벽 쪽으로 움직이면 거울 반사. 닿은 벽 (없으면 null) */
function hitWall(g: Game, ball: FlyingBall): Game["walls"][number] | null {
  const r = RULES.ball.radius;
  lastWall = null;
  // 비교 실험(RULES.wall.ballPass): 공은 벽을 지나간다 (벽이 공을 막는 손해만 따로 보기)
  if (RULES.wall.ballPass) return null;
  for (const wl of g.walls) {
    // 들고 다니는 울타리(이동 울타리): 막 던진 공은 지나가고, 멀리 갔다 돌아온 공만 튕긴다 (조준선 미리보기는 무시)
    if (wl.carried && (ball.travel ?? 0) < CARRIED_PASS) continue;
    const vx = wl.x2 - wl.x1;
    const vy = wl.y2 - wl.y1;
    const l2 = vx * vx + vy * vy;
    const u = l2 > 0 ? Math.max(0, Math.min(1, ((ball.x - wl.x1) * vx + (ball.y - wl.y1) * vy) / l2)) : 0;
    const qx = wl.x1 + vx * u;
    const qy = wl.y1 + vy * u;
    const dx = ball.x - qx;
    const dy = ball.y - qy;
    if (dx > r || dx < -r || dy > r || dy < -r) continue;
    const d = Math.hypot(dx, dy);
    if (d > r || d < 1e-9) continue;
    const nx = dx / d;
    const ny = dy / d;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn >= 0) continue;
    ball.vx -= 2 * vn * nx;
    ball.vy -= 2 * vn * ny;
    ball.x = qx + nx * (r + 0.5);
    ball.y = qy + ny * (r + 0.5);
    lastWall = wl;
    return wl;
  }
  return null;
}

/**
 * 공을 dt만큼 움직이고 쿠션(울타리·바위·반사벽)에 닿으면 튕긴다. 튕긴 쿠션 종류 (없으면 null).
 * 날아가는 공과 조준선 미리보기가 같이 쓴다 (적은 보지 않는다). 속도 손실은 부른 쪽이 정한다.
 */
export function moveBall(g: Game, ball: FlyingBall, dt: number): "fence" | "rock" | "bumper" | "wall" | null {
  const r = RULES.ball.radius;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  let fence = false;
  if (ball.x < r || ball.x > g.arena.w - r) {
    ball.vx = ball.x < r ? Math.abs(ball.vx) : -Math.abs(ball.vx);
    fence = true;
  }
  if (ball.y < r || ball.y > g.arena.h - r) {
    ball.vy = ball.y < r ? Math.abs(ball.vy) : -Math.abs(ball.vy);
    fence = true;
  }
  if (fence) {
    ball.x = Math.min(g.arena.w - r, Math.max(r, ball.x));
    ball.y = Math.min(g.arena.h - r, Math.max(r, ball.y));
    return "fence";
  }
  const rock = hitRock(g, ball);
  if (rock) return rock.bumper ? "bumper" : "rock";
  return hitWall(g, ball) ? "wall" : null;
}

/** 쿠션에서 튕긴 뒤 속도: 울타리·바위·벽은 조금 잃고, 범퍼는 빨라진다 (던질 때 속도를 넘지 않음) */
export function afterCushion(g: Game, ball: FlyingBall, kind: "fence" | "rock" | "bumper" | "wall"): void {
  const k = kind === "bumper" ? RULES.ball.bumperBoost : railKeep(g);
  const sp = Math.hypot(ball.vx, ball.vy);
  const want = Math.min(RULES.ball.speed, sp * k);
  if (sp > 1e-9) {
    ball.vx *= want / sp;
    ball.vy *= want / sp;
  }
}

/**
 * 조준선 미리보기: 지금 자리에서 ang 방향으로 던지면 공이 지나갈 꺾은선 (쿠션마다 점 하나).
 * 적은 보지 않는다. maxCushions번 튕기거나 멈추면 끝.
 */
export function predictBallPath(g: Game, ang: number, maxCushions: number): { x: number; y: number }[] {
  const p = g.player;
  const ball = {
    x: p.x + Math.cos(ang) * (p.radius + RULES.ball.radius),
    y: p.y + Math.sin(ang) * (p.radius + RULES.ball.radius),
    vx: Math.cos(ang) * RULES.ball.speed,
    vy: Math.sin(ang) * RULES.ball.speed,
  };
  const pts = [{ x: ball.x, y: ball.y }];
  const dt = 1 / 240;
  const keep = Math.exp(-ballDrag() * dt);
  let n = 0;
  for (let i = 0; i < 240 * 3; i++) {
    const kind = moveBall(g, ball, dt);
    ball.vx *= keep;
    ball.vy *= keep;
    if (kind) {
      afterCushion(g, ball, kind);
      pts.push({ x: ball.x, y: ball.y });
      if (++n >= maxCushions) break;
    }
    if (Math.hypot(ball.vx, ball.vy) < RULES.ball.minSpeed) break;
  }
  if (n < maxCushions) pts.push({ x: ball.x, y: ball.y });
  return pts;
}

/** 굴러가는 공: 한 틱을 두 번에 나눠 움직인다 (빠른 공이 얇은 반사벽을 뚫지 않게) */
const BALL_SUBSTEPS = 2;

/** 날아가는 공: 이동, 쿠션에서 튕김, 감속, 적에 맞으면 판정 */
export function tickBalls(g: Game): void {
  if (g.balls.length === 0) return;
  const keep = [];
  const buf: number[] = [];
  const r = RULES.ball.radius;
  const sub = DT / BALL_SUBSTEPS;
  const drag = Math.exp(-ballDrag() * DT);
  for (const ball of g.balls) {
    let hitIdx = -1;
    for (let s = 0; s < BALL_SUBSTEPS && hitIdx < 0; s++) {
      const kind = moveBall(g, ball, sub);
      if (kind) {
        afterCushion(g, ball, kind);
        // 울타리 7A(각도 보정)·브레이크 샷 진화(쿠션마다 스스로 꺾임): 가까운 같은 색 무리 쪽으로
        if (kind === "wall" && lastWall?.aimAssist) steerBall(g, ball, Math.PI / 7);
        if (ball.steer) steerBall(g, ball, ball.steer);
        ball.bounces++;
        g.events.push({ type: "ball-cushion", x: ball.x, y: ball.y, n: ball.bounces });
      }
      g.grid.query(ball.x, ball.y, r + MAX_ENEMY_RADIUS, buf);
      let hitD = Infinity;
      for (const j of buf) {
        const e = g.enemies[j] as Enemy;
        if (e.dead || e.id === ball.lastHit) continue;
        const d = Math.hypot(e.x - ball.x, e.y - ball.y);
        if (d <= e.radius + r && d < hitD) {
          hitIdx = j;
          hitD = d;
        }
      }
    }
    ball.vx *= drag;
    ball.vy *= drag;
    ball.travel += Math.hypot(ball.vx, ball.vy) * DT;
    if (hitIdx >= 0 && !resolveBallHit(g, ball, hitIdx)) continue;
    if (Math.hypot(ball.vx, ball.vy) < RULES.ball.minSpeed) {
      g.events.push({ type: "ball-miss", x: ball.x, y: ball.y });
      continue;
    }
    keep.push(ball);
  }
  g.balls = keep;
}

/** 공이 적에 맞았을 때. 공이 계속 굴러가면 true (당구처럼 맞고 튕김), 끝나면 false */
function resolveBallHit(g: Game, ball: Game["balls"][number], hitIdx: number): boolean {
  const e = g.enemies[hitIdx] as Enemy;
  // 우산: 어느 색 공이든 직접 맞히면 우산이 접힌다 (공은 사라진다)
  if (breakGuard(g, e)) return false;
  const same = e.rank === "normal" && (e.color === ball.color || e.color === "rainbow");
  if (e.color === "gray" && e.rank === "normal") {
    // 회색: 공 색으로 물든다 (매치가 안 되던 회색이 쓸모가 생긴다). 공은 사라진다
    e.color = ball.color;
    g.events.push({ type: "ball-stick", id: e.id, x: e.x, y: e.y });
    return false;
  }
  // 엘리트·보스: 약점 색 공 직격·보호막 깎기 (bosses.ts). 공을 썼으면 끝, 아니면 아래처럼 맞고 튕긴다
  if (e.rank !== "normal" && weakBallHit(g, e, ball.color, ball.bounces, ball.x, ball.y)) return false;
  if (!same) {
    // 다른 색: 적은 살짝 밀기만 한다 (날리지 않는다: 날아간 적이 뒤의 같은 색에 부딪혀 터지는 일이 없게)
    const sp = Math.max(1e-6, Math.hypot(ball.vx, ball.vy));
    e.x += (ball.vx / sp) * RULES.ball.nudge;
    e.y += (ball.vy / sp) * RULES.ball.nudge;
    g.events.push({ type: "ball-bounce", id: e.id, x: ball.x, y: ball.y });
    if (!RULES.ball.carom) return false;
    // 당구: 공은 맞은 적의 표면에서 반사되어 느려진 채 계속 굴러간다 (같은 적에 바로 또 맞지 않게 기억)
    const dx = ball.x - e.x;
    const dy = ball.y - e.y;
    const d = Math.max(1e-6, Math.hypot(dx, dy));
    const nx = dx / d;
    const ny = dy / d;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= 2 * vn * nx;
      ball.vy -= 2 * vn * ny;
    }
    ball.vx *= RULES.ball.caromKeep;
    ball.vy *= RULES.ball.caromKeep;
    ball.x = e.x + nx * (e.radius + RULES.ball.radius + 0.5);
    ball.y = e.y + ny * (e.radius + RULES.ball.radius + 0.5);
    ball.lastHit = e.id;
    // 큐(당구사): 공끼리 맞은 것도 쿠션으로 센다
    if (RULES.ball.cueCaromCushion && g.player.trait === "three_cushion") {
      ball.bounces++;
      g.events.push({ type: "ball-cushion", x: ball.x, y: ball.y, n: ball.bounces });
    }
    return true;
  }
  const group = findCluster(g, hitIdx, hitIdx, ball.color).slice(1);
  if (group.length + 1 >= RULES.match.minSize) {
    g.stats.ballPops++;
    const herded = e.herdT !== undefined && e.herdT > g.time ? (g.weapons.find((w) => w.level.params.weakMul)?.level.params.weakMul ?? 1) : 1;
    const bank = ball.xpMul && ball.bounces >= 3 ? ball.xpMul : 1;
    popCluster(g, group, e, ball.color, { by: ball.by ?? "ball", cushion: ball.bounces > 0, cushions: ball.bounces, mul: herded * bank });
    return false;
  }
  // 모자람: 공이 그 자리에서 같은 색 젤리가 되어 붙는다 (맞은 적 쪽으로 반지름만큼 붙여 놓는다)
  const d = Math.max(1e-6, Math.hypot(ball.x - e.x, ball.y - e.y));
  const gap = e.radius + 14;
  const j = spawnEnemy(g, "jelly", ball.color, e.x + ((ball.x - e.x) / d) * gap, e.y + ((ball.y - e.y) / d) * gap);
  j.state = "stunned";
  j.stunT = Math.max(RULES.ball.stickStun, j.frozenT ?? 0);
  g.stats.spawned--; // 소환 통계에는 넣지 않는다
  g.events.push({ type: "ball-stick", id: j.id, x: j.x, y: j.y });
  return false;
}

/** 공의 방향을 가장 가까운(700px 안) 같은 색 무리 쪽으로 최대 maxTurn 라디안 돌린다 */
function steerBall(g: Game, ball: { x: number; y: number; vx: number; vy: number; color: MatchColor }, maxTurn: number): void {
  let best: { x: number; y: number } | null = null;
  let bestD = 700 * 700;
  for (const c of readyClusters(g, ball.color, 1)) {
    const d = (c.x - ball.x) ** 2 + (c.y - ball.y) ** 2;
    if (d < bestD && d > 40 * 40) {
      bestD = d;
      best = c;
    }
  }
  if (!best) return;
  const sp = Math.hypot(ball.vx, ball.vy);
  const cur = Math.atan2(ball.vy, ball.vx);
  let diff = Math.atan2(best.y - ball.y, best.x - ball.x) - cur;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  if (Math.abs(diff) > Math.PI / 2) return;
  const a = cur + Math.max(-maxTurn, Math.min(maxTurn, diff));
  ball.vx = Math.cos(a) * sp;
  ball.vy = Math.sin(a) * sp;
}

/** 브레이크 샷이 노릴 수 있는 길 하나: 던질 각도, 처음 맞을 적의 색, 터질 무리 크기, 거친 쿠션 수 */
export interface BankShot {
  ang: number;
  color: MatchColor;
  size: number;
  cushions: number;
}

/**
 * 브레이크 샷 길 찾기: 플레이어 자리에서 72방향으로 공을 굴려 보아 (적은 처음 맞는 것만 본다),
 * minC~maxC번 쿠션을 거쳐 같은 색 무리(3마리 이상 닿은)에 맞는 길을 모은다. 공 색은 처음 맞는 적의 색이다.
 * 조준선 미리보기(predictBallPath)와 같은 물리를 쓰고, 쿠션이 많을수록 점수가 높다 (큐의 3쿠션).
 */
export function bankShots(g: Game, minC: number, maxC: number): BankShot[] {
  const p = g.player;
  const r = RULES.ball.radius;
  const dt = 1 / 120;
  const keep = Math.exp(-ballDrag() * dt);
  const buf: number[] = [];
  const out: BankShot[] = [];
  const N = 72;
  // 공이 적에 닿을 수 있는 칸을 한 번 표시해 둔다: 72길 × 360걸음마다 공간 해시를 묻지 않게.
  // 길이 없으면 이 탐색이 매 틱 돌아 시뮬 시간의 30%를 넘었다
  const near = reachMask(g, r);
  for (let a = 0; a < N; a++) {
    const ang = (a * 2 * Math.PI) / N;
    const ball = {
      x: p.x + Math.cos(ang) * (p.radius + r),
      y: p.y + Math.sin(ang) * (p.radius + r),
      vx: Math.cos(ang) * RULES.ball.speed,
      vy: Math.sin(ang) * RULES.ball.speed,
      travel: 0,
    };
    let cushions = 0;
    let hit = -1;
    for (let i = 0; i < 120 * 3 && hit < 0; i++) {
      const kind = moveBall(g, ball, dt);
      ball.vx *= keep;
      ball.vy *= keep;
      ball.travel += Math.hypot(ball.vx, ball.vy) * dt;
      if (kind) {
        afterCushion(g, ball, kind);
        if (++cushions > maxC) break;
      }
      if (near(ball.x, ball.y)) g.grid.query(ball.x, ball.y, r + MAX_ENEMY_RADIUS, buf);
      else buf.length = 0;
      let bd = Infinity;
      for (const j of buf) {
        const e = g.enemies[j] as Enemy;
        if (e.dead) continue;
        const ex = e.x - ball.x;
        const ey = e.y - ball.y;
        const reach = e.radius + r;
        if (ex > reach || ex < -reach || ey > reach || ey < -reach) continue;
        const d = Math.hypot(e.x - ball.x, e.y - ball.y);
        if (d <= e.radius + r && d < bd) {
          bd = d;
          hit = j;
        }
      }
      if (Math.hypot(ball.vx, ball.vy) < RULES.ball.minSpeed) break;
    }
    if (hit < 0 || cushions < minC) continue;
    const e = g.enemies[hit] as Enemy;
    if (e.rank !== "normal" || e.color === "gray" || e.color === "rainbow") continue;
    const size = findCluster(g, hit, hit, e.color).length;
    if (size + 1 < RULES.match.minSize) continue;
    out.push({ ang, color: e.color, size, cushions });
  }
  return out;
}

/** 반지름 r인 공이 살아 있는 적 누군가에 닿을 수 있는 자리인지 (칸 단위로 넉넉하게: 참이면 정확히 재야 한다) */
export function reachMask(g: Game, r: number): (x: number, y: number) => boolean {
  const size = 24;
  const cols = Math.ceil(g.arena.w / size) + 2;
  const rows = Math.ceil(g.arena.h / size) + 2;
  const mask = new Uint8Array(cols * rows);
  const col = (x: number): number => Math.min(cols - 1, Math.max(0, Math.floor(x / size) + 1));
  const row = (y: number): number => Math.min(rows - 1, Math.max(0, Math.floor(y / size) + 1));
  for (const e of g.enemies) {
    if (e.dead) continue;
    const reach = e.radius + r;
    const c1 = col(e.x + reach);
    const r1 = row(e.y + reach);
    for (let y = row(e.y - reach); y <= r1; y++) for (let x = col(e.x - reach); x <= c1; x++) mask[y * cols + x] = 1;
  }
  return (x, y) => mask[row(y) * cols + col(x)] === 1;
}

/** 무기가 보조 색 공 하나를 쏜다 (브레이크 샷) */
export function launchAuxBall(g: Game, ang: number, color: MatchColor, by: string, xpMul: number, steer: number): void {
  const p = g.player;
  g.balls.push({
    x: p.x + Math.cos(ang) * (p.radius + RULES.ball.radius),
    y: p.y + Math.sin(ang) * (p.radius + RULES.ball.radius),
    vx: Math.cos(ang) * RULES.ball.speed,
    vy: Math.sin(ang) * RULES.ball.speed,
    color,
    travel: 0,
    bounces: 0,
    lastHit: -1,
    by,
    xpMul: xpMul > 1 ? xpMul : undefined,
    steer: steer > 0 ? steer : undefined,
  });
  g.events.push({ type: "ball-throw", color });
}
