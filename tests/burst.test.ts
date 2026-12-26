import { describe, expect, it } from "vitest";
import { spawnEnemy } from "../src/combat/spawner.ts";
import { step } from "../src/core/game.ts";
import { RULES } from "../src/core/rules.ts";
import { applyCard } from "../src/progression/levelup.ts";
import { emptyGame } from "./helpers.ts";

const idle = { moveX: 0, moveY: 0, whistle: false };

describe("바로 팡 카드", () => {
  it("물감: 가까운 방울을 지금 공 색으로 바꾸고 한 번만 일어난다", () => {
    const g = emptyGame();
    const p = g.player;
    for (let i = 0; i < 20; i++) spawnEnemy(g, "jelly", "blue", p.x + 120 + i * 10, p.y);
    applyCard(g, { kind: "burst", id: "paint" });
    if (g.ball) g.ball.current = "red";
    step(g, idle);
    const color = g.ball?.current ?? "blue";
    expect(g.enemies.filter((e) => e.color === color).length).toBeGreaterThanOrEqual(RULES.cards.burst.paint.count);
    expect(g.events.some((e) => e.type === "burst")).toBe(true);
    expect(p.burst).toBeUndefined();
  });

  it("폭탄: 둘레에 색 폭탄이 놓인다", () => {
    const g = emptyGame();
    applyCard(g, { kind: "burst", id: "bombs" });
    step(g, idle);
    expect(g.bombs.length + g.events.filter((e) => e.type === "bomb-pickup").length).toBeGreaterThanOrEqual(1);
    expect(g.events.filter((e) => e.type === "bomb-drop")).toHaveLength(RULES.cards.burst.bombs.count);
  });
});
