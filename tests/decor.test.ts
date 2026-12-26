import { describe, expect, it } from "vitest";
import { buyDecor, DECOR, readDecor, shownDecor, toggleDecor } from "../src/progression/decor.ts";
import { collection, percent } from "../src/progression/dex.ts";
import { newSave, parseSave, serializeSave } from "../src/progression/save.ts";

describe("방울 나라 꾸미기", () => {
  it("값의 합은 트리를 다 찍은 뒤 20~40판치 코인", () => {
    const total = DECOR.reduce((a, d) => a + d.price, 0);
    expect(total / 400).toBeGreaterThanOrEqual(20);
    expect(total / 400).toBeLessThanOrEqual(40);
    expect(new Set(DECOR.map((d) => d.id)).size).toBe(DECOR.length);
  });

  it("코인이 있어야 사고, 두 번 사지 않고, 숨겼다 보인다", () => {
    const poor = { ...newSave(), coins: 399 };
    expect(buyDecor(poor, "flags")).toBe(poor);
    let s = buyDecor({ ...newSave(), coins: 1000 }, "flags");
    expect([s.coins, s.decor.owned]).toEqual([600, ["flags"]]);
    expect(buyDecor(s, "flags")).toBe(s);
    s = toggleDecor(s, "flags");
    expect(shownDecor(s)).toEqual([]);
    expect(shownDecor(toggleDecor(s, "flags"))).toEqual(["flags"]);
    expect(toggleDecor(s, "aurora")).toBe(s);
  });

  it("세이브에 남고 옛·깨진 값은 빈 것, 도감 수집률에 들어간다", () => {
    const s = buyDecor({ ...newSave(), coins: 500 }, "flags");
    const back = parseSave(serializeSave(s));
    expect(back.ok && back.save.decor).toEqual(s.decor);
    expect(readDecor(undefined)).toEqual({ owned: [], off: [] });
    expect(readDecor({ owned: ["x", "flags", 3], off: ["aurora"] })).toEqual({ owned: ["flags"], off: [] });
    expect(collection(s).decor).toEqual({ have: 1, total: DECOR.length });
    expect(percent(s)).toBeGreaterThanOrEqual(percent(newSave()));
  });
});
