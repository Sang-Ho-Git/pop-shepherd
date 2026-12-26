import { describe, expect, it } from "vitest";
import { rollIncident, tickIncident } from "../src/combat/incidents.ts";
import { RULES } from "../src/core/rules.ts";
import { stage } from "../src/data/index.ts";
import { startStage } from "../src/sim/campaign.ts";

const I = RULES.incidents;
const game = (kind: "altar" | "parade") => {
  const g = startStage(1, "olly", "stage07", null, null, false, true, { news: false });
  g.incident = { kind, at: 0, x: 0, y: 0, left: 0, hold: 0, state: "wait" };
  return g;
};

describe("판 안의 작은 사건", () => {
  it("6~14스테이지의 보스가 아닌 곳에서만, 시드로 정해 가끔 나온다", () => {
    let hit = 0;
    for (let seed = 0; seed < 300; seed++) {
      expect(rollIncident(seed, 5, stage("stage05"))).toBeUndefined();
      expect(rollIncident(seed, 15, stage("stage15"))).toBeUndefined();
      expect(rollIncident(seed, 8, stage("stage08"))).toEqual(rollIncident(seed, 8, stage("stage08")));
      if (rollIncident(seed, 8, stage("stage08"))) hit++;
    }
    expect(hit / 300).toBeGreaterThan(I.chance - 0.1);
    expect(hit / 300).toBeLessThan(I.chance + 0.1);
  });

  it("제단 안에 서 있으면 가시 떼가 오고 상자가 하나 늘어난다", () => {
    const g = game("altar");
    tickIncident(g);
    expect(g.incident!.state).toBe("open");
    g.player.x = g.incident!.x;
    g.player.y = g.incident!.y;
    for (let t = 0; t < 60 * (I.altar.holdSeconds + 0.5); t++) tickIncident(g);
    expect(g.incident!.state).toBe("done");
    expect(g.held).toEqual(["elite"]);
    expect(g.enemies.filter((e) => e.kind === "spiky")).toHaveLength(I.altar.swarmPairs * 2);
  });

  it("무시하면 그냥 사라진다", () => {
    const g = game("altar");
    for (let t = 0; t < 60 * (I.altar.life + 1); t++) tickIncident(g);
    expect(g.incident!.state).toBe("done");
    expect(g.held).toEqual([]);
    expect(g.enemies).toEqual([]);
  });

  it("무지개 소풍은 무지개 방울을 한 번 부른다", () => {
    const g = game("parade");
    tickIncident(g);
    tickIncident(g);
    expect(g.enemies).toHaveLength(I.parade);
    expect(g.enemies.every((e) => e.color === "rainbow")).toBe(true);
  });
});
