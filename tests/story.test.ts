import { describe, expect, it } from "vitest";
import { addStage, contributions, emptyStory, rookieTip, storyLines } from "../src/progression/story.ts";

const w = (id: string, hits: number) => ({ def: { id }, hits });

describe("이번 판 한마디", () => {
  const s = addStage(addStage(emptyStory(), 1, [w("kick", 10)], 4, 0), 7, [w("kick", 30), w("lasso", 5)], 9, 4.2);

  it("스테이지 기록을 더하고 가장 긴 연쇄의 스테이지를 기억한다", () => {
    expect([s.chain, s.chainStage, s.hits.kick]).toEqual([9, 7, 40]);
    expect(contributions(s).map((c) => [c.id, c.hits])).toEqual([["kick", 40], ["lasso", 5]]);
  });

  it("많아야 두 줄: 처음 한 것, 버틴 시간, 연쇄, 무기 차례", () => {
    expect(storyLines(s, ["15스테이지를 완주했다"])).toEqual(["처음으로 15스테이지를 완주했다", "체력 10% 아래에서 4초 동안 살아남았다"]);
    expect(storyLines(addStage(emptyStory(), 2, [w("kick", 45)], 2, 1))).toEqual(["가장 많이 맞힌 무기는 킥 (45번 맞힘)"]);
    expect(storyLines(addStage(emptyStory(), 1, [w("kick", 6)], 0, 0))).toEqual([]);
    expect(storyLines(emptyStory())).toEqual([]);
  });

  it("첫 판들의 도움말은 가장 앞에서 막힌 것 하나", () => {
    expect(rookieTip(0, 0)).toContain("던져 보자");
    expect(rookieTip(10, 5)).toContain("3마리");
    expect(rookieTip(40, 200)).toContain("움직이자");
  });
});
