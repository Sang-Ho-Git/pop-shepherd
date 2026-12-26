import { describe, expect, it } from "vitest";
import { CHARACTERS } from "../src/data/index.ts";
import { loadSave, memoryStore, newSave, parseSave, pickSaveText, recordRun, serializeSave } from "../src/progression/save.ts";

const good = JSON.stringify({ ...newSave(), coins: 500 });

describe("세이브 내구성", () => {
  it.each(["", "{", "null", "[]", '"글"', "123", '{"version":99}', "undefined"])("깨진 내용 %j: 새 세이브로 시작하고 원본을 넘겨준다", (text) => {
    let kept: string | null = null;
    const s = loadSave(memoryStore(text), (t) => (kept = t));
    expect(s).toEqual(newSave());
    expect(kept).toBe(text);
  });

  it("음수·숫자 아님·무한대·아주 큰 수는 안전한 값이 된다", () => {
    const r = parseSave('{"version":2,"coins":-5,"runs":"10","wins":null,"bestStage":1e308,"hardBest":-1,"totals":{"reached":1e999},"characters":{"olly":{"runs":-3,"wins":{},"bestStage":999}}}');
    if (!r.ok) throw new Error(r.error);
    expect([r.save.coins, r.save.runs, r.save.wins, r.save.bestStage, r.save.hardBest, r.save.totals.reached]).toEqual([0, 0, 0, 15, 0, 0]);
    expect(r.save.characters.olly).toEqual({ runs: 0, wins: 0, bestStage: 15 });
    const big = parseSave('{"version":2,"coins":1e308}');
    if (!big.ok) throw new Error(big.error);
    expect(big.save.coins).toBe(Number.MAX_SAFE_INTEGER);
  });

  it("모르는 캐릭터·강화 id는 버리고, 필드 모양이 틀려도 뜬다", () => {
    const r = parseSave('{"version":2,"coins":10,"meta":{"ghost":{"sturdy":1},"olly":{"없는강화":3,"sturdy":1},"cue":7},"unlocked":["ghost",3,"cue"],"characters":{"ghost":{"runs":1},"olly":null},"totals":5,"bests":"x"}');
    if (!r.ok) throw new Error(r.error);
    expect(r.save.meta).toEqual({ olly: { sturdy: 1 } });
    expect(r.save.unlocked.every((id) => CHARACTERS[id])).toBe(true);
    expect(r.save.unlocked).toContain("cue");
    expect(() => recordRun(r.save, { character: "olly", reached: 1, won: false, coins: 1 })).not.toThrow();
    expect(parseSave(serializeSave(r.save)).ok).toBe(true);
  });

  it("데스크톱: 멀쩡한 세이브 파일이 기준, 깨진 파일은 브라우저 세이브를 덮지 않는다", () => {
    const local = JSON.stringify({ ...newSave(), coins: 1 });
    expect(pickSaveText(good, local)).toEqual({ text: good, rejected: null });
    expect(pickSaveText("{깨짐", local)).toEqual({ text: local, rejected: "{깨짐" });
    expect(pickSaveText("{깨짐", null)).toEqual({ text: null, rejected: "{깨짐" });
    expect(pickSaveText(null, local)).toEqual({ text: local, rejected: null });
    expect(pickSaveText("", local)).toEqual({ text: local, rejected: null });
  });
});

describe("잘린 세이브와 옛 버전", () => {
  it("중간에 잘린 세이브는 읽지 않고 원본을 넘긴다", () => {
    const full = serializeSave({ ...newSave(), coins: 1234, runs: 7 });
    for (const n of [1, Math.floor(full.length / 2), full.length - 1]) {
      let kept: string | null = null;
      expect(loadSave(memoryStore(full.slice(0, n)), (t) => (kept = t))).toEqual(newSave());
      expect(kept).toBe(full.slice(0, n));
    }
  });

  it("버전 1 세이브는 쓴 코인을 돌려받고 새 항목은 빈 값이다", () => {
    const r = parseSave('{"version":1,"coins":100,"meta":{"sturdy":1},"runs":3,"wins":1}');
    if (!r.ok) throw new Error(r.error);
    expect(r.save.coins).toBeGreaterThan(100);
    expect([r.save.meta, r.save.decor, r.save.endlessBest, r.save.wins]).toEqual([{}, { owned: [], off: [] }, 0, 1]);
  });

  it("모르는 장식·옷·길잡이 id가 섞여도 뜬다", () => {
    const r = parseSave('{"version":2,"decor":{"owned":["ghost","flags"],"off":["ghost"]},"skins":["ghost",4],"guides":"x","daily":7}');
    if (!r.ok) throw new Error(r.error);
    expect(r.save.decor).toEqual({ owned: ["flags"], off: [] });
    expect(r.save.skins).toEqual(["ghost"]);
    expect(parseSave(serializeSave(r.save)).ok).toBe(true);
  });
});
