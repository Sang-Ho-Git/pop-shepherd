import { describe, expect, it } from "vitest";
import { buyDecor, DECOR, DECOR_UNLOCK, decorOpen, readDecor, shownDecor, toggleDecor } from "../src/progression/decor.ts";
import { collection, percent } from "../src/progression/dex.ts";
import { newSave, parseSave, serializeSave } from "../src/progression/save.ts";

/** 영구 강화를 충분히 찍어 장식이 열린 세이브 */
const grown = () => ({ ...newSave(), meta: { shepherd: { sturdy: 4, strength: 4, thrift: DECOR_UNLOCK - 8 } } });

describe("방울 나라 꾸미기", () => {
  it("영구 강화를 일정 수 찍기 전에는 살 수 없다", () => {
    const fresh = { ...newSave(), coins: 5000 };
    expect(decorOpen(fresh)).toBe(false);
    expect(buyDecor(fresh, "flags")).toBe(fresh);
    expect(decorOpen(grown())).toBe(true);
    // 산 뒤에 강화를 되돌려도 열려 있다
    expect(decorOpen({ ...buyDecor({ ...grown(), coins: 5000 }, "flags"), meta: {} })).toBe(true);
  });

  it("값의 합은 트리를 다 찍은 뒤 20~40판치 코인", () => {
    const total = DECOR.reduce((a, d) => a + d.price, 0);
    expect(total / 400).toBeGreaterThanOrEqual(20);
    expect(total / 400).toBeLessThanOrEqual(40);
    expect(new Set(DECOR.map((d) => d.id)).size).toBe(DECOR.length);
  });

  it("코인이 있어야 사고, 두 번 사지 않고, 숨겼다 보인다", () => {
    const poor = { ...grown(), coins: 399 };
    expect(buyDecor(poor, "flags")).toBe(poor);
    let s = buyDecor({ ...grown(), coins: 1000 }, "flags");
    expect([s.coins, s.decor.owned]).toEqual([600, ["flags"]]);
    expect(buyDecor(s, "flags")).toBe(s);
    s = toggleDecor(s, "flags");
    expect(shownDecor(s)).toEqual([]);
    expect(shownDecor(toggleDecor(s, "flags"))).toEqual(["flags"]);
    expect(toggleDecor(s, "aurora")).toBe(s);
  });

  it("세이브에 남고 옛·깨진 값은 빈 것, 도감 수집률에 들어간다", () => {
    const s = buyDecor({ ...grown(), coins: 500 }, "flags");
    const back = parseSave(serializeSave(s));
    expect(back.ok && back.save.decor).toEqual(s.decor);
    expect(readDecor(undefined)).toEqual({ owned: [], off: [] });
    expect(readDecor({ owned: ["x", "flags", 3], off: ["aurora"] })).toEqual({ owned: ["flags"], off: [] });
    expect(collection(s).decor).toEqual({ have: 1, total: DECOR.length });
    expect(percent(s)).toBeGreaterThanOrEqual(percent(newSave()));
  });
});
