import { describe, expect, it } from "vitest";
import { chargeOnPop } from "../src/combat/charge.ts";
import { hurtPlayer } from "../src/combat/hurt.ts";
import { createGame } from "../src/core/game.ts";
import { character, CHARACTERS, ENEMIES, weapon, weaponAllowed, WEAPONS } from "../src/data/index.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { newSave } from "../src/progression/save.ts";
import { earnedUnlocks } from "../src/progression/unlocks.ts";
import { makeWeapon } from "../src/weapons/weapons.ts";
import { put, run } from "./helpers.ts";

function game(charId: string, lv: number | "evo" = 1, branch: string | null = null) {
  const w = makeWeapon(weapon(CHARACTERS[charId]!.startWeapon), lv, branch);
  const g = createGame({ seed: 1, character: character(charId), enemyDefs: ENEMIES, stage: null, weapons: [w], ballMode: true });
  g.player.hp = g.player.maxHp = 1e9;
  return { g, w };
}

describe("차곡", () => {
  it("전용 무기, 풀 6종, 전용 강화 3개, 다른 캐릭터는 못 얻는다", () => {
    expect(CHARACTERS.stack!.startWeapon).toBe("piggy_bank");
    expect(CHARACTERS.stack!.weaponPool).toHaveLength(6);
    for (const other of Object.keys(CHARACTERS)) expect(weaponAllowed(other, weapon("piggy_bank"))).toBe(other === "stack");
    expect(WEAPONS.piggy_bank!.chars).toEqual(["stack"]);
    expect(nodesFor("stack").filter((n) => n.chars)).toHaveLength(3);
  });

  it("저금통: 덜 차면 그대로, 다 차면 닿아 있는 셋을 터뜨리고 비운다. 둘짜리는 남는다", () => {
    const { g, w } = game("stack");
    const { x, y } = g.player;
    const three = [put(g, "red", x + 100, y), put(g, "red", x + 126, y), put(g, "red", x + 152, y)];
    const two = [put(g, "blue", x - 100, y), put(g, "blue", x - 126, y)];
    w.charge = 59;
    run(g, 2);
    expect(three.every((e) => !e.dead)).toBe(true);
    w.charge = 60;
    const events = run(g, 2);
    expect(events.filter((e) => e.type === "bank")).toHaveLength(1);
    expect(three.every((e) => e.dead)).toBe(true);
    expect(two.every((e) => !e.dead)).toBe(true);
    expect(w.charge).toBe(0);
  });

  it("저금통 알뜰 갈래는 둘짜리도 터뜨린다", () => {
    const { g, w } = game("stack", 7, "A");
    const two = [put(g, "blue", g.player.x - 100, g.player.y), put(g, "blue", g.player.x - 126, g.player.y)];
    w.charge = 100;
    run(g, 2);
    expect(two.every((e) => e.dead)).toBe(true);
  });

  it("해금: 진화 누적 90번", () => {
    const s = newSave();
    s.feats.evolutions = 89;
    expect(earnedUnlocks(s)).not.toContain("stack");
    s.feats.evolutions = 90;
    expect(earnedUnlocks(s)).toContain("stack");
  });
});

describe("두근", () => {
  it("전용 무기와 강화 3개", () => {
    expect(CHARACTERS.thump!.startWeapon).toBe("bubble_armor");
    expect(CHARACTERS.thump!.weaponPool).toHaveLength(6);
    for (const other of Object.keys(CHARACTERS)) expect(weaponAllowed(other, weapon("bubble_armor"))).toBe(other === "thump");
    expect(nodesFor("thump").filter((n) => n.chars)).toHaveLength(3);
  });

  it("갑옷이 대신 맞고 겹이 줄며, 연쇄가 모이면 겹이 는다", () => {
    const { g, w } = game("thump");
    run(g, 1);
    expect(w.charge).toBe(1); // 시작하자마자 한 겹
    const hp = g.player.hp;
    hurtPlayer(g, 10);
    expect(g.player.hp).toBe(hp);
    expect(w.charge).toBe(0);
    g.player.iframes = 0;
    hurtPlayer(g, 10);
    expect(g.player.hp).toBe(hp - 10);
    for (let i = 0; i < 89; i++) chargeOnPop(g, 3, 1);
    expect(w.charge).toBe(0); // 연쇄 팝 90번이 모여야 한 겹
    chargeOnPop(g, 3, 1);
    expect(w.charge).toBe(1);
    for (let i = 0; i < 200; i++) chargeOnPop(g, 3, 2);
    expect(w.charge).toBe(1); // 겹 수 상한
    w.charge = 0;
    for (let i = 0; i < 200; i++) chargeOnPop(g, 3, 0);
    expect(w.charge).toBe(0); // 연쇄가 아닌 팝은 안 센다
  });

  it("해금: 넘긴 스테이지 누적 450", () => {
    const s = newSave();
    s.totals.reached = 449;
    expect(earnedUnlocks(s)).not.toContain("thump");
    s.totals.reached = 450;
    expect(earnedUnlocks(s)).toContain("thump");
  });
});
