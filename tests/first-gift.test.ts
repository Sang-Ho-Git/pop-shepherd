import { describe, expect, it } from "vitest";
import { nodesFor } from "../src/progression/meta.ts";
import { firstRunGift, newSave, recordRun } from "../src/progression/save.ts";
import { CHARACTERS } from "../src/data/index.ts";

/** 처음부터 살 수 있는 가장 싼 노드 값 (데이터에서) */
const cheapest = (c: string): number => Math.min(...nodesFor(c).filter((n) => !n.requires).map((n) => n.costs[0]!));
const run = (coins: number, firstGift = true) => ({ character: "olly", reached: 1, won: false, coins, firstGift });

describe("첫 판 선물", () => {
  it("첫 판 코인이 모자라면 가장 싼 강화 값까지 채운다", () => {
    for (const c of Object.keys(CHARACTERS)) expect(firstRunGift(newSave(), c, 5)).toBe(cheapest(c) - 5);
    expect(recordRun(newSave(), run(5)).coins).toBe(cheapest("olly"));
  });

  it("이미 살 수 있으면 더 주지 않는다", () => {
    expect(recordRun(newSave(), run(500)).coins).toBe(500);
    expect(firstRunGift(newSave(), "olly", cheapest("olly"))).toBe(0);
  });

  it("두 번째 판부터는 없고, 선물을 받지 않는 판(자동 플레이)도 없다", () => {
    const first = recordRun(newSave(), run(0));
    expect(recordRun(first, run(3)).coins).toBe(first.coins + 3);
    expect(recordRun(newSave(), run(5, false)).coins).toBe(5);
  });
});
