import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { detonateBomb } from "../src/combat/pops.ts";
import { spawnEnemy } from "../src/combat/spawner.ts";
import { startStage } from "../src/sim/campaign.ts";

describe("다시 읽기 (12/26)", () => {
  // 쌍둥이는 "터지거나 처치되면" 갈라지는데 색 폭탄으로 터질 때만 그냥 사라졌다
  it("색 폭탄으로 터진 쌍둥이도 아기 방울 둘로 갈라지고, 그 폭탄에 바로 다시 터지지 않는다", () => {
    const g = startStage(1, "olly", "stage11", null);
    spawnEnemy(g, "twin", "red", g.player.x + 100, g.player.y);
    spawnEnemy(g, "twin", "red", g.player.x - 100, g.player.y);
    const n = detonateBomb(g, "red");
    expect(n).toBeGreaterThanOrEqual(2);
    const babies = g.enemies.filter((e) => !e.dead && e.kind === "baby");
    expect(babies.length).toBe(4);
    expect(babies.every((b) => b.color === "red" && b.state === "stunned")).toBe(true);
  });

  // 번역된 글과 원문을 견주면 영어에서 HUD를 매 프레임 다시 썼다
  it("화면 글을 견줄 때는 원문(koText)을 쓴다", () => {
    const src = readFileSync(new URL("../web/main.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/\.textContent !== /);
  });
});
