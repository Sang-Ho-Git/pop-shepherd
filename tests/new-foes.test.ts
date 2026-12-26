import { describe, expect, it } from "vitest";
import { findCluster } from "../src/combat/match.ts";
import { popCluster } from "../src/combat/pops.ts";
import { rebuildGrid, step } from "../src/core/game.ts";
import { RULES } from "../src/core/rules.ts";
import { NO_INPUT } from "../src/core/types.ts";
import { CAMPAIGN, ENEMIES, stage } from "../src/data/index.ts";
import { startStage } from "../src/sim/campaign.ts";
import { emptyGame, put, run } from "./helpers.ts";

describe("새 방울", () => {
  it("스테이지 1~7에는 새 방울도 사건도 없고, 스테이지의 적·사건 id는 모두 있다", () => {
    for (const [i, id] of CAMPAIGN.entries()) {
      const st = stage(id);
      for (const k of Object.keys(st.mix ?? {})) expect(ENEMIES[k], `${id} ${k}`).toBeDefined();
      for (const e of st.events ?? []) expect(ENEMIES[e.enemy], `${id} ${e.enemy}`).toBeDefined();
      if (i < 7) {
        expect(st.events, id).toBeUndefined();
        for (const k of Object.keys(st.mix ?? {})) expect(["spiky", "runner"]).toContain(k);
      }
    }
  });

  it("돌방울이 끼면 팝 충격파가 커진다", () => {
    const reach = (kind: string): boolean => {
      const g = emptyGame();
      put(g, "red", 100, 100, { kind });
      put(g, "red", 128, 100);
      put(g, "red", 156, 100);
      const far = put(g, "blue", 128 + 115, 100);
      rebuildGrid(g);
      popCluster(g, findCluster(g, 0, 1, "red"), g.enemies[0]!, "red");
      return far.state === "launched";
    };
    expect(reach("jelly")).toBe(false);
    expect(reach("stone")).toBe(true);
  });

  it("쌍둥이는 터지면 같은 색 아기 둘로 갈라진다", () => {
    const g = emptyGame();
    put(g, "red", 100, 100, { kind: "twin" });
    put(g, "red", 132, 100);
    put(g, "red", 160, 100);
    rebuildGrid(g);
    popCluster(g, findCluster(g, 0, 1, "red"), g.enemies[0]!, "red");
    const babies = g.enemies.filter((e) => !e.dead);
    expect(babies.map((e) => e.kind)).toEqual(["baby", "baby"]);
    expect(babies.every((e) => e.color === "red")).toBe(true);
    expect(g.events.some((e) => e.type === "split")).toBe(true);
  });

  it("우산 아래의 방울은 무리를 이루지 못하고, 우산이 접히면 된다", () => {
    const g = emptyGame();
    for (let i = 0; i < 3; i++) put(g, "red", 500 + i * 28, 300);
    const u = put(g, "blue", 528, 360, { kind: "umbrella" });
    rebuildGrid(g);
    expect(findCluster(g, 0, 1, "red").length).toBeLessThan(RULES.match.minSize);
    u.broken = true;
    rebuildGrid(g);
    expect(findCluster(g, 0, 1, "red")).toHaveLength(3);
  });

  it("색 공을 직접 맞히면 우산이 접힌다", () => {
    const g = emptyGame();
    g.ballMode = true;
    const u = put(g, "blue", g.player.x + 200, g.player.y, { kind: "umbrella" });
    step(g, { ...NO_INPUT, throwBall: true, aimX: u.x, aimY: u.y });
    run(g, 40);
    expect(u.broken).toBe(true);
    expect(u.dead).toBe(false);
  });

  it("물총 방울은 거리를 두고 멈춰 조준한 뒤 쏘고, 맞으면 아프다", () => {
    const g = emptyGame();
    g.stage = { ...stage("stage12"), spawn: stage("stage12").spawn, elites: undefined, events: undefined, maxAlive: 0, wind: undefined, rocks: undefined };
    const s = put(g, "red", g.player.x + 300, g.player.y, { kind: "squirt", moving: true });
    const events = run(g, 60 * 6);
    expect(events.some((e) => e.type === "squirt")).toBe(true);
    expect(events.some((e) => e.type === "hazard-hit")).toBe(true);
    expect(Math.hypot(s.x - g.player.x, s.y - g.player.y)).toBeGreaterThan(250);
    expect(g.player.hp).toBeLessThan(g.player.maxHp);
  });

  it("날아가는 물총 방울은 조준이 끊긴다", () => {
    const g = emptyGame();
    const s = put(g, "red", g.player.x + 300, g.player.y, { kind: "squirt" });
    s.aimT = 0.5;
    s.aimAng = Math.PI;
    s.state = "stunned";
    s.stunT = 1;
    run(g, 5);
    expect(s.aimT).toBe(0);
    expect(g.shots).toHaveLength(0);
  });

  it("상한이 있는 방울은 그보다 많이 나오지 않고, 사건은 정한 시각에 한 번 일어난다", () => {
    const g = startStage(3, "olly", "stage12", null, null, false, true, { news: false });
    let max = 0;
    let fired = 0;
    for (let t = 0; t < 60 * 80; t++) {
      g.player.maxHp = g.player.hp = 1e9;
      step(g, NO_INPUT);
      fired += g.events.filter((e) => e.type === "stage-event").length;
      max = Math.max(max, g.enemies.filter((e) => e.trait === "sniper").length);
    }
    expect(fired).toBe(1);
    expect(max).toBeGreaterThan(0);
    expect(max).toBeLessThanOrEqual(RULES.traits.cap.sniper! + 1);
  }, 60_000);
});
