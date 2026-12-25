import { describe, expect, it } from "vitest";
import { weapon } from "../src/data/index.ts";
import { makeWeapon } from "../src/weapons/weapons.ts";
import { launch } from "../src/world/physics.ts";
import { runOutcome } from "../src/progression/outcome.ts";
import { interruptedToast } from "../web/notices.ts";
import { emptyGame, put, run } from "./helpers.ts";

const w = (id: string, lv: number, branch: string | null = null) => makeWeapon(weapon(id), lv, branch);

describe("코드 다시 읽기에서 찾은 것", () => {
  it("공이 날린 방울이 날아가는 중에 자석 막대사탕이 서도 원인은 공이다 (부딪히면 터진다)", () => {
    const g = emptyGame({ weapons: [w("magnet_totem", 1)] });
    const { x, y } = g.player;
    const flying = put(g, "red", x + 60, y);
    put(g, "red", x - 60, y);
    launch(flying, 0, 1, 500, { chainDepth: 0, chainT: 0, by: "ball" });
    run(g, 1);
    expect(g.totems.length).toBeGreaterThan(0);
    expect(flying.cause).toBe("ball");
  });

  it("폭죽이 못 미는 가시 방울도 공이 날린 중이면 원인이 남는다", () => {
    const g = emptyGame({ weapons: [w("firework_keg", 1)] });
    const { x, y } = g.player;
    const spiky = put(g, "red", x + 30, y);
    spiky.trait = "spiky";
    spiky.hp = 1000;
    put(g, "blue", x - 30, y);
    run(g, 1);
    const keg = g.effects.find((f) => f.kind === "cracker")!;
    keg.t = 1 / 60;
    launch(spiky, 0, 1, 500, { chainDepth: 0, chainT: 0, by: "ball" });
    spiky.x = x + 30;
    spiky.y = y;
    run(g, 1);
    expect(spiky.state).toBe("launched");
    expect(spiky.cause).toBe("ball");
  });

  it("클리어 직후(상점 전)에 판을 접어도 방금 깬 스테이지는 센다", () => {
    expect(runOutcome(3, 15, false, false)).toEqual({ reached: 3, won: false });
    expect(runOutcome(3, 15, false, true)).toEqual({ reached: 4, won: false });
    expect(runOutcome(14, 15, false, true)).toEqual({ reached: 15, won: true });
    expect(runOutcome(14, 15, true, true)).toEqual({ reached: 15, won: true });
  });

  it("다 못 보여 준 업적 알림은 다음 스테이지에서 다시 띄운다", () => {
    expect(interruptedToast({ text: "업적 달성: 가", t: 2.7, toast: true })).toBe("업적 달성: 가");
    expect(interruptedToast({ text: "업적 달성: 가", t: 0.5, toast: true })).toBeNull();
    expect(interruptedToast({ text: "조작 안내", t: 5 })).toBeNull();
    expect(interruptedToast(null)).toBeNull();
  });
});
