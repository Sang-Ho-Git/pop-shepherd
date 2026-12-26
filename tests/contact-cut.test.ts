import { describe, expect, it } from "vitest";
import { character } from "../src/data/index.ts";
import { applyMeta } from "../src/progression/meta.ts";
import { startStage } from "../src/sim/campaign.ts";

describe("전용 첫 칸의 접촉 피해 감소", () => {
  for (const [ch, node] of [["cue", "cue_rail"], ["breeze", "breeze_step"]] as const) {
    it(`${ch}: ${node} 2단계면 30%가 더해진다`, () => {
      const meta = applyMeta(character(ch), { [node]: 2 });
      expect(meta.specials.contactCut).toBeCloseTo(0.3);
    });
  }

  it("감소가 없는 캐릭터는 강화 없는 런에도 없다", () => {
    expect(applyMeta(character("shepherd"), { sh_dog: 2 }).specials.contactCut).toBe(0);
    expect(startStage(1, "shepherd", "stage01", null, null, false, true).player.contactCut).toBe(0);
  });
});

describe("캐릭터 기본 접촉 피해 감소", () => {
  it("게임을 만들 때 캐릭터의 값이 실리고, 영구 강화와는 큰 쪽만 쓴다", () => {
    const base = character("breeze").contactCut!;
    expect(base).toBeGreaterThan(0);
    expect(startStage(1, "breeze", "stage01", null, null).player.contactCut).toBeCloseTo(base);
    const meta = applyMeta(character("breeze"), { breeze_step: 2 });
    expect(startStage(1, "breeze", "stage01", null, meta).player.contactCut).toBeCloseTo(Math.max(base, meta.specials.contactCut));
  });
});
