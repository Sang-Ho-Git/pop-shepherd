import { describe, expect, it } from "vitest";
import { CHARACTERS } from "../src/data/index.ts";
import { fuzzCampaign } from "../tools/fuzz.ts";

/** tools/fuzz.ts의 빠른 일부: 캐릭터마다 앞 두 스테이지(상자·상점·스테이지 전환 포함), 선택을 무작위로. 전체는 node tools/fuzz.ts */
describe("시뮬 불변식 퍼즈 (빠른 일부)", () => {
  it.each(Object.keys(CHARACTERS))("%s: 무작위 선택·입력으로 두 스테이지를 돌려도 불변식이 깨지지 않는다", (character) => {
    const r = fuzzCampaign({ character, seed: 3, mode: "god", hard: false, meta: null, stages: 2, seconds: 25 });
    expect(r.violations).toEqual([]);
    expect(r.stages).toBe(2);
  }, 60_000);

  it("끝없는 밤: 뒤 스테이지(보스 포함)를 만들며 돌려도 불변식이 깨지지 않는다", () => {
    const r = fuzzCampaign({ character: "olly", seed: 7, mode: "god", hard: false, meta: null, endless: true, stages: 20, seconds: 25 });
    expect(r.violations).toEqual([]);
    expect(r.stages).toBeGreaterThanOrEqual(16);
  }, 120_000);
});
