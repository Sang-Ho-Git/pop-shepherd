import { describe, expect, it } from "vitest";
import { adapt, lowEffects, MIN_SCALE, newQuality } from "../web/quality.ts";
import type { FxMode, Quality } from "../web/quality.ts";

const feed = (q: Quality, gap: number, n: number, mode: FxMode = "auto", max = 1): void => {
  for (let i = 0; i < n; i++) adapt(q, gap, mode, max);
};

describe("느린 PC 화질 단계", () => {
  it("빠르면 아무것도 바꾸지 않는다", () => {
    const q = newQuality(1);
    feed(q, 16.7, 600);
    expect(q.scale).toBe(1);
    expect(lowEffects(q, "auto")).toBe(false);
  });

  it("느리면 해상도를 바닥까지 낮추고, 그래도 느리면 효과를 줄인다", () => {
    const q = newQuality(1);
    feed(q, 40, 60);
    expect(q.scale).toBe(0.8);
    expect(q.autoLow).toBe(false);
    feed(q, 40, 600);
    expect(q.scale).toBe(MIN_SCALE);
    expect(lowEffects(q, "auto")).toBe(true);
  });

  it("끔이면 해상도는 1 아래로 내려가지 않고 효과도 그대로, 켬이면 늘 줄인다", () => {
    const q = newQuality(2);
    feed(q, 60, 1000, "off", 2);
    expect(q.scale).toBe(1);
    expect(lowEffects(q, "off")).toBe(false);
    expect(lowEffects(newQuality(1), "on")).toBe(true);
  });

  it("아주 느리면 60프레임을 기다리지 않고 판단한다", () => {
    const q = newQuality(1);
    feed(q, 150, 15);
    expect(q.scale).toBe(0.8);
  });
});
