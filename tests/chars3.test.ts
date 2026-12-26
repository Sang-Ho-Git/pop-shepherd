/** 총총(별가루)·까불(바꿔치기), 그 해금과 솜씨 별 장식 */
import { describe, expect, it } from "vitest";
import { createGame } from "../src/core/game.ts";
import { character, CHARACTERS, ENEMIES, weapon, weaponAllowed, WEAPONS } from "../src/data/index.ts";
import { dailyChallenge, recordDaily } from "../src/progression/daily.ts";
import { recordWeekly } from "../src/progression/weekly.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { statValue, UNLOCKS } from "../src/progression/unlocks.ts";
import { makeWeapon } from "../src/weapons/weapons.ts";
import { put, run } from "./helpers.ts";

function game(charId: string, lv: number | "evo" = 1, branch: string | null = null) {
  const w = makeWeapon(weapon(CHARACTERS[charId]!.startWeapon), lv, branch);
  const g = createGame({ seed: 1, character: character(charId), enemyDefs: ENEMIES, stage: null, weapons: [w], ballMode: true });
  g.player.hp = g.player.maxHp = 1e9;
  return { g, w };
}
const r = (ch: string, extra: Record<string, unknown> = {}) => ({ character: ch, reached: 15, won: true, coins: 0, ...extra });

describe("데이터", () => {
  it.each([["twinkle", "star_dust"], ["prank", "swap_hand"]])("%s: 전용 무기, 풀 6종, 전용 강화 3개, 다른 캐릭터는 못 얻는다", (ch, wid) => {
    const c = CHARACTERS[ch]!;
    expect(c.startWeapon).toBe(wid);
    expect(c.weaponPool).toHaveLength(6);
    expect(WEAPONS[wid]!.chars).toEqual([ch]);
    for (const other of Object.keys(CHARACTERS)) expect(weaponAllowed(other, weapon(wid))).toBe(other === ch);
    expect(nodesFor(ch).filter((n) => n.chars)).toHaveLength(3);
    expect(c.weaponPool!.filter((id) => !UNLOCKS.weapons![id]).length).toBeGreaterThanOrEqual(4);
  });
});

describe("별가루", () => {
  it("무리에 닿은 방울에 먼저 떨어져 무지개로 만들고, 시간이 지나면 원래 색으로", () => {
    const { g, w } = game("twinkle");
    const { x, y } = g.player;
    put(g, "red", x + 100, y);
    put(g, "red", x + 128, y);
    const b = put(g, "blue", x + 114, y + 26);
    put(g, "green", x - 200, y);
    run(g, 1);
    w.cd = 999;
    expect(g.effects.filter((f) => f.kind === "star")).toHaveLength(1);
    run(g, 45);
    expect(b.color).toBe("rainbow");
    run(g, 60 * 5);
    expect(b.color).toBe("blue");
    expect(b.star).toBeUndefined();
  });
});

describe("바꿔치기", () => {
  it("같은 색 둘 옆의 다른 색을 멀리 있는 같은 색과 바꿔 셋을 만든다. 둘인 곳이 없으면 쏘지 않는다", () => {
    const { g, w } = game("prank");
    const { x, y } = g.player;
    const a = put(g, "red", x + 100, y);
    const b = put(g, "red", x + 128, y);
    const other = put(g, "blue", x + 114, y + 26);
    const far = put(g, "red", x - 180, y);
    const at = { x: other.x, y: other.y };
    const from = { x: far.x, y: far.y };
    run(g, 1);
    expect(w.fires).toBe(1);
    expect(Math.hypot(far.x - at.x, far.y - at.y)).toBeLessThan(2);
    expect(Math.hypot(other.x - from.x, other.y - from.y)).toBeLessThan(2);
    for (const e of [a, b]) expect(Math.hypot(e.x - far.x, e.y - far.y)).toBeLessThan(60);
    w.cd = 0;
    run(g, 1);
    expect(w.fires).toBe(1);
  });
});

describe("새 모드로 여는 해금", () => {
  it("총총: 끝없는 밤 기록", () => {
    const need = UNLOCKS.characters.twinkle!.any[0]!.n;
    let s = recordRun(newSave(), r("olly"));
    s = recordRun(s, r("olly", { endless: true, won: false, reached: need - 1 }));
    expect(s.unlocked).not.toContain("twinkle");
    s = recordRun(s, r("olly", { endless: true, won: false, reached: need }));
    expect(s.unlocked).toContain("twinkle");
  });

  it("까불: 서로 다른 장난 3가지로 완주. 진 판은 안 치고, 오늘의 도전 완료는 하나로 친다", () => {
    let s = recordRun(newSave(), r("olly", { prankIds: ["swift", "dry"] }));
    s = recordRun(s, r("olly", { prankIds: ["swift"] }));
    s = recordRun(s, r("olly", { won: false, reached: 3, prankIds: ["echo"] }));
    expect(statValue(s, "total", "prankKinds")).toBe(2);
    expect(s.unlocked).not.toContain("prank");
    // 끝냈지만 완주하지 못한 도전: 장난은 안 남고 '도전 완료' 하나만 친다
    const c = dailyChallenge("2026-12-26");
    s = recordDaily(s, { date: c.date, reached: 2, won: false, time: 60, pops: 100, character: c.character }).save;
    expect(statValue(s, "total", "prankKinds")).toBe(3);
    expect(s.unlocked).toContain("prank");
    // 도전은 이겨도 그 장난이 해 본 장난에 더해지지 않고, '완료' 하나로만 친다
    const w = recordDaily(newSave(), { date: c.date, reached: 15, won: true, time: 60, pops: 100, character: c.character }).save;
    expect(statValue(w, "total", "prankKinds")).toBe(1);
    expect(recordWeekly(newSave(), { date: "2026-12-21", reached: 15, won: true, time: 60, pops: 100, character: c.character }).save.feats.prankKinds).toEqual([]);
    const p = parseSave(serializeSave({ ...s, skins: ["olly"] }));
    expect(p.ok && p.save.skins).toEqual(["olly"]);
    expect(p.ok && p.save.feats.prankKinds).toEqual(["dry", "swift"]);
  });
});
