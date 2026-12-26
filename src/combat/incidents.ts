import { DT, RULES } from "../core/rules.ts";
import { Rng } from "../core/rng.ts";
import type { Game, StageDef } from "../core/types.ts";
import { spawnEnemy, spawnPoint, spawnSwarm } from "./spawner.ts";

/**
 * 판 안의 작은 사건. 판마다 이야기가 달라지게 가끔 하나가 일어난다.
 *  - 위험 제단: 가까운 곳에 원이 선다. 들어가 서 있으면 가시 떼가 몰려오고, 스테이지를 깨면 상자를 하나 더 연다. 무시해도 된다.
 *  - 무지개 소풍: 어느 색과도 이어지는 무지개 방울이 줄지어 온다 (크게 터뜨릴 기회).
 */

/** 이 스테이지에 걸 사건을 고른다 (판 시드로 정하고 게임 난수는 쓰지 않는다) */
export function rollIncident(seed: number, stageNumber: number, st: StageDef): Game["incident"] {
  const I = RULES.incidents;
  if (stageNumber < I.fromStage || stageNumber > I.toStage || st.clear === "boss") return undefined;
  const r = new Rng(seed * 53 + 5);
  if (r.next() >= I.chance) return undefined;
  return { kind: r.next() < 0.5 ? "altar" : "parade", at: Math.round(st.duration * I.at), x: 0, y: 0, left: 0, hold: 0, state: "wait" };
}

export function tickIncident(g: Game): void {
  const c = g.incident;
  const st = g.stage;
  if (!c || !st || c.state === "done" || g.phase !== "play" || g.time < c.at) return;
  const I = RULES.incidents;
  const p = g.player;
  if (c.kind === "parade") {
    c.state = "done";
    const at = spawnPoint(g);
    // 줄은 플레이어 쪽과 수직으로 선다
    const d = Math.hypot(p.x - at.x, p.y - at.y) || 1;
    const ux = -(p.y - at.y) / d;
    const uy = (p.x - at.x) / d;
    for (let i = 0; i < I.parade; i++) {
      const k = (i - (I.parade - 1) / 2) * 34;
      spawnEnemy(g, "jelly", "rainbow", Math.min(g.arena.w - 20, Math.max(20, at.x + ux * k)), Math.min(g.arena.h - 20, Math.max(20, at.y + uy * k)));
    }
    g.events.push({ type: "incident", what: "parade" });
    return;
  }
  const A = I.altar;
  if (c.state === "wait") {
    // 아레나 가운데 쪽으로 조금 떨어진 곳
    const dx = g.arena.w / 2 - p.x;
    const dy = g.arena.h / 2 - p.y;
    const d = Math.hypot(dx, dy);
    const ux = d > 1 ? dx / d : 1;
    const uy = d > 1 ? dy / d : 0;
    c.x = Math.min(g.arena.w - A.radius, Math.max(A.radius, p.x + ux * A.dist));
    c.y = Math.min(g.arena.h - A.radius, Math.max(A.radius, p.y + uy * A.dist));
    c.left = A.life;
    c.state = "open";
    g.events.push({ type: "incident", what: "altar-open" });
  }
  c.left -= DT;
  const inside = Math.hypot(p.x - c.x, p.y - c.y) <= A.radius;
  c.hold = inside ? c.hold + DT : Math.max(0, c.hold - DT * 2);
  if (c.hold >= A.holdSeconds) {
    c.state = "done";
    spawnSwarm(g, st, "spiky", A.swarmPairs);
    g.held.push("elite");
    g.events.push({ type: "incident", what: "altar-taken" });
  } else if (c.left <= 0) {
    c.state = "done";
    g.events.push({ type: "incident", what: "altar-gone" });
  }
}
