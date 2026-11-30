import { describe, expect, it } from "vitest";
import { createGame, rebuildGrid, step } from "../src/core/game.ts";
import { RULES } from "../src/core/rules.ts";
import { character, CHARACTERS, ENEMIES, passiveAllowed, PASSIVES, weapon, weaponAllowed, WEAPONS } from "../src/data/index.ts";
import { candidates, drawCards } from "../src/progression/levelup.ts";
import { rollItems } from "../src/progression/shop.ts";
import { bankShots } from "../src/combat/ball.ts";
import { makeWeapon } from "../src/weapons/weapons.ts";
import { emptyGame, pops, put, run } from "./helpers.ts";

const EXCLUSIVE: Record<string, string> = { shepherd: "hurdle", olly: "herd_dog", cue: "break_shot", pale: "color_puddle" };

function game(charId: string, weapons: ReturnType<typeof makeWeapon>[], ballMode: boolean, seed = 1) {
  const g = createGame({ seed, character: character(charId), enemyDefs: ENEMIES, stage: null, weapons, ballMode });
  return g;
}

describe("캐릭터 전용 무기 + 무기 풀 (11/30)", () => {
  it("모든 캐릭터는 전용 무기로 시작하고, 전용 무기는 다른 캐릭터가 얻지 못한다", () => {
    for (const [id, wid] of Object.entries(EXCLUSIVE)) {
      expect(CHARACTERS[id]!.startWeapon).toBe(wid);
      expect(WEAPONS[wid]!.chars).toEqual([id]);
      for (const other of Object.keys(EXCLUSIVE)) expect(weaponAllowed(other, weapon(wid))).toBe(other === id);
    }
  });

  it("무기 풀은 전용 1 + 공용 5 = 6종이고 모두 실제 무기다", () => {
    for (const c of Object.values(CHARACTERS)) {
      expect(c.weaponPool).toHaveLength(6);
      expect(new Set(c.weaponPool).size).toBe(6);
      expect(c.weaponPool).toContain(c.startWeapon);
      for (const id of c.weaponPool!) expect(WEAPONS[id], `${c.id}:${id}`).toBeDefined();
      expect(c.weaponPool!.filter((id) => !WEAPONS[id]!.chars)).toHaveLength(5);
    }
  });

  it("무기 슬롯은 4칸", () => {
    expect(RULES.cards.weaponSlots).toBe(4);
  });

  it("새 무기 카드와 상점은 자기 풀의 무기만 낸다", () => {
    for (const id of Object.keys(EXCLUSIVE)) {
      const g = game(id, [makeWeapon(weapon(CHARACTERS[id]!.startWeapon), 1)], true);
      const ids = candidates(g).newWeapon.map((c) => ("id" in c ? c.id : ""));
      expect(ids).toHaveLength(5);
      for (const w of ids) expect(CHARACTERS[id]!.weaponPool).toContain(w);
      for (let s = 0; s < 30; s++) {
        g.rng = createGame({ seed: s, character: character(id), enemyDefs: ENEMIES, stage: null }).rng;
        for (const c of [...drawCards(g), ...rollItems(g, 4).map((i) => i.card)]) {
          if (c.kind === "newWeapon") expect(CHARACTERS[id]!.weaponPool, `${id} ${c.id}`).toContain(c.id);
        }
      }
    }
  });

  it("혼색 팔레트는 팔레만 카드로 얻는다", () => {
    expect(passiveAllowed("pale", PASSIVES.mixing_palette!)).toBe(true);
    for (const id of ["shepherd", "olly", "cue"]) {
      expect(passiveAllowed(id, PASSIVES.mixing_palette!)).toBe(false);
      const g = game(id, [], true);
      expect(candidates(g).newPassive.some((c) => "id" in c && c.id === "mixing_palette")).toBe(false);
    }
    expect(candidates(game("pale", [], true)).newPassive.some((c) => "id" in c && c.id === "mixing_palette")).toBe(true);
  });

  it("진화 짝은 전용 패시브 4개가 서로 다르다", () => {
    expect(weapon("hurdle").evolvesWith).toBe("thick_fleece");
    expect(weapon("herd_dog").evolvesWith).toBe("swift_hooves");
    expect(weapon("break_shot").evolvesWith).toBe("guiding_star");
    expect(weapon("color_puddle").evolvesWith).toBe("mixing_palette");
  });
});

describe("양몰이 개", () => {
  it("무리 밖의 같은 색 적을 무리 쪽으로 몰고, 다른 색은 건드리지 않는다", () => {
    for (const ballMode of [true, false]) {
      const w = makeWeapon(weapon("herd_dog"), 1);
      const g = game("olly", [w], ballMode);
      const { x, y } = g.player;
      const a = put(g, "red", x + 300, y);
      put(g, "red", x + 330, y + 5);
      put(g, "red", x + 300, y + 30);
      const stray = put(g, "red", x + 300, y - 190, { moving: true });
      const other = put(g, "blue", x + 300, y + 190, { moving: true });
      stray.speed = 0;
      other.speed = 0;
      const y0 = stray.y;
      const yo = other.y;
      run(g, 120);
      expect(Math.abs(stray.y - a.y), `ballMode=${ballMode}`).toBeLessThan(Math.abs(y0 - a.y));
      expect(other.y).toBeCloseTo(yo, 0);
      if (ballMode) expect(w.dogs?.length).toBe(1);
    }
  });

  it("갈래 B 포위: 5마리 무리를 멈춰 세운다", () => {
    const w = makeWeapon(weapon("herd_dog"), 4, "B");
    const g = game("olly", [w], true);
    const { x, y } = g.player;
    const grp = [0, 1, 2, 3, 4].map((i) => put(g, "red", x + 300 + (i % 3) * 20, y + Math.floor(i / 3) * 20, { moving: true }));
    run(g, 30);
    expect(grp.some((e) => (e.slowT ?? 0) > 0 && e.slowMul === 1)).toBe(true);
  });
});

describe("이동 울타리", () => {
  it("플레이어 앞에서 걸어오는 적을 막고, 예전 규칙에서는 닿은 적을 앞으로 날린다", () => {
    const w = makeWeapon(weapon("hurdle"), 1);
    const g = game("shepherd", [w], false);
    const { x, y } = g.player;
    const e = put(g, "red", x + 60, y);
    run(g, 5);
    expect(g.walls.length).toBe(1);
    expect(g.walls[0]!.carried).toBe(true);
    expect(e.vx > 0 || e.x > x + 60).toBe(true);
  });

  it("접촉 피해를 줄인다", () => {
    const hurt = (lv: number): number => {
      const w = makeWeapon(weapon("hurdle"), lv, lv >= 4 ? "A" : null);
      const g = game("shepherd", [w], true);
      const e = put(g, "red", g.player.x + 5, g.player.y, { moving: true });
      e.speed = 0;
      e.contactDamage = 40;
      g.player.stats.armor = 0;
      run(g, 3);
      return g.player.maxHp - g.player.hp;
    };
    expect(hurt(1)).toBeLessThan(40);
    expect(hurt(7)).toBeLessThan(hurt(1));
  });

  it("막 던진 공은 지나가고 돌아오는 공은 쿠션이 된다 (조준선 예측은 지나간다)", () => {
    const w = makeWeapon(weapon("hurdle"), 1);
    const g = game("shepherd", [w], true);
    run(g, 2);
    const wall = g.walls[0]!;
    expect(wall.carried).toBe(true);
    const before = g.balls.length;
    g.balls.push({ x: g.player.x, y: g.player.y, vx: 1400, vy: 0, color: "red", travel: 0, bounces: 0, lastHit: -1 });
    run(g, 6);
    expect(g.balls[before]!.bounces).toBe(0);
    expect(g.balls[before]!.vx).toBeGreaterThan(0);
  });
});

describe("브레이크 샷", () => {
  it("쿠션을 거쳐 같은 색 무리를 맞히는 길을 찾아 보조 공을 쏘고, 그 공이 터뜨린다 (두 규칙 모두)", () => {
    for (const ballMode of [true, false]) {
      const w = makeWeapon(weapon("break_shot"), 1);
      const g = game("cue", [w], ballMode);
      // 위 울타리 가까이에서, 정면(쿠션 0번)으로도 닿고 위 울타리를 거쳐서도 닿는 무리: minCushions 1이라 쿠션 길만 쓴다
      g.player.y = 200;
      const { x } = g.player;
      const cx = x + 200;
      const cy = 150;
      for (const [dx, dy] of [[0, 0], [28, 0], [14, 24], [-14, 24]]) put(g, "green", cx + dx, cy + dy);
      rebuildGrid(g);
      const shots = bankShots(g, 1, 2);
      expect(shots.length, `ballMode=${ballMode}`).toBeGreaterThan(0);
      const all = pops(run(g, 600));
      expect(w.fires).toBeGreaterThan(0);
      expect(all.length, `ballMode=${ballMode}`).toBeGreaterThan(0);
      expect(all[0]!.by).toBe("break_shot");
    }
  });

  it("길이 없으면 쏘지 않고 기다린다", () => {
    const w = makeWeapon(weapon("break_shot"), 1);
    const g = game("cue", [w], true);
    put(g, "red", g.player.x + 300, g.player.y);
    run(g, 60);
    expect(w.fires).toBe(0);
    expect(g.balls.length).toBe(0);
  });
});

describe("색 웅덩이", () => {
  it("웅덩이 안의 다른 색 적이 가장 많은 색으로 물든다 (두 규칙 모두)", () => {
    for (const ballMode of [true, false]) {
      const w = makeWeapon(weapon("color_puddle"), 1);
      const g = game("pale", [w], ballMode);
      const { x, y } = g.player;
      const reds = [0, 1, 2].map((i) => put(g, "red", x + 150 + i * 20, y));
      const blues = [0, 1].map((i) => put(g, "blue", x + 160 + i * 20, y + 40));
      run(g, 30 * 5);
      expect(g.totems.length + w.fires, `ballMode=${ballMode}`).toBeGreaterThan(0);
      expect(blues.every((e) => e.color === "red"), `ballMode=${ballMode}`).toBe(true);
      expect(reds.every((e) => e.color === "red")).toBe(true);
    }
  });

  it("끌지 않는 웅덩이(A)는 적을 붙들지 않는다", () => {
    const w = makeWeapon(weapon("color_puddle"), 1);
    const g = game("pale", [w], true);
    const { x, y } = g.player;
    for (let i = 0; i < 3; i++) put(g, "red", x + 150 + i * 20, y);
    const mover = put(g, "red", x + 160, y + 60, { moving: true });
    mover.speed = 0;
    run(g, 5);
    expect(mover.vx).toBeCloseTo(0, 5);
  });
});

describe("전용 무기 Lv7·진화가 돌아간다", () => {
  it.each(Object.values(EXCLUSIVE))("%s: 모든 레벨 줄이 만들어지고 몇 초 돌려도 오류가 없다", (id) => {
    const charId = Object.entries(EXCLUSIVE).find(([, w]) => w === id)![0];
    for (const lv of [1, 3, "4A", "4B", "7A", "7B", "evo"] as const) {
      const lvNum = lv === "evo" ? "evo" : Number.parseInt(String(lv), 10);
      const branch = lv === "evo" ? "A" : typeof lv === "string" ? lv.slice(-1) : null;
      const w = makeWeapon(weapon(id), lvNum, branch);
      const g = game(charId, [w], true, 7);
      const { x, y } = g.player;
      for (let i = 0; i < 6; i++) put(g, i < 4 ? "red" : "blue", x + 120 + i * 18, y + (i % 2) * 40, { moving: true });
      run(g, 240);
      expect(g.player.dead || g.enemies.length >= 0).toBe(true);
    }
  });
});
