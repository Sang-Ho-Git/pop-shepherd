import { describe, expect, it } from "vitest";
import { character } from "../src/data/index.ts";
import { applyMeta } from "../src/progression/meta.ts";
import { startStage } from "../src/sim/campaign.ts";

describe("전용 첫 칸의 접촉 피해 감소", () => {
  for (const [ch, node] of [["cue", "cue_rail"], ["breeze", "breeze_step"]] as const) {
    it(`${ch}: ${node} 2단계면 30% 줄고 스테이지에 실린다`, () => {
      const meta = applyMeta(character(ch), { [node]: 2 });
      expect(meta.specials.contactCut).toBeCloseTo(0.3);
      const g = startStage(1, ch, "stage01", null, meta, false, true);
      expect(g.player.contactCut).toBeCloseTo(0.3);
    });
  }

  it("다른 캐릭터와 강화 없는 런에는 없다", () => {
    expect(applyMeta(character("shepherd"), { sh_dog: 2 }).specials.contactCut).toBe(0);
    expect(startStage(1, "cue", "stage01", null, null, false, true).player.contactCut).toBe(0);
  });
});
