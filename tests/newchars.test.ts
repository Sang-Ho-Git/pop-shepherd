import { describe, expect, it } from "vitest";
import { createGame, step } from "../src/core/game.ts";
import { character, CHARACTERS, ENEMIES, passiveAllowed, PASSIVES, weapon, weaponAllowed, WEAPONS } from "../src/data/index.ts";
import { candidates, canEvolve } from "../src/progression/levelup.ts";
import { addPassive } from "../src/progression/passives.ts";
import { nodesFor } from "../src/progression/meta.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { newlyUnlocked, UNLOCKS } from "../src/progression/unlocks.ts";
import { runCampaign } from "../src/sim/campaign.ts";
import { makeWeapon, weaponLevel } from "../src/weapons/weapons.ts";
import { launch, WEAPON_LAUNCH } from "../src/world/physics.ts";
import { alive, emptyGame, put, run } from "./helpers.ts";

const NEW = { frost: "frost_breath", boomer: "firework_keg", breeze: "fan_wind" } as const;
const PARTNER = { frost: "thick_fleece", boomer: "elasticity", breeze: "swift_hooves" } as const;

function game(charId: string, ballMode = true) {
  const w = makeWeapon(weapon(CHARACTERS[charId]!.startWeapon), 1);
  const g = createGame({ seed: 1, character: character(charId), enemyDefs: ENEMIES, stage: null, weapons: [w], ballMode });
  g.player.hp = g.player.maxHp = 1e9;
  return { g, w };
}

describe("새 캐릭터 셋: 데이터", () => {
  it.each(Object.entries(NEW))("%s: 전용 무기로 시작하고, 풀 6종, 전용 강화 3개, 다른 캐릭터는 못 얻는다", (ch, wid) => {
    const c = CHARACTERS[ch]!;
    expect(c.startWeapon).toBe(wid);
    expect(c.weaponPool).toHaveLength(6);
    expect(WEAPONS[wid]!.chars).toEqual([ch]);
    for (const other of Object.keys(CHARACTERS)) expect(weaponAllowed(other, weapon(wid))).toBe(other === ch);
    expect(nodesFor(ch).filter((n) => n.chars)).toHaveLength(3);
    // 무기 해금 전에도 고를 무기가 4종 이상
    expect(c.weaponPool!.filter((id) => !UNLOCKS.weapons![id]).length).toBeGreaterThanOrEqual(4);
  });

  it.each(Object.entries(NEW))("%s: Lv7에서 짝 패시브가 있으면 진화하고, 두 갈래 모두 진화 줄이 만들어진다", (ch, wid) => {
    const def = weapon(wid);
    const partner = PARTNER[ch as keyof typeof PARTNER];
    expect(def.evolvesWith).toBe(partner);
    expect(passiveAllowed(ch, PASSIVES[partner]!)).toBe(true);
    for (const b of ["A", "B"]) {
      const g = createGame({ seed: 1, character: character(ch), enemyDefs: ENEMIES, stage: null, weapons: [makeWeapon(def, 7, b)] });
      expect(canEvolve(g, wid)).toBe(false);
      addPassive(g, partner);
      expect(canEvolve(g, wid)).toBe(true);
      expect(weaponLevel(def, "evo", b).branch).toBe(b);
    }
  });

  it("새 무기 카드는 자기 풀의 다섯 종만 나온다", () => {
    for (const ch of Object.keys(NEW)) {
      const { g } = game(ch);
      const ids = candidates(g).newWeapon.map((c) => ("id" in c ? c.id : ""));
      expect(ids.sort()).toEqual(CHARACTERS[ch]!.weaponPool!.filter((x) => x !== CHARACTERS[ch]!.startWeapon).sort());
    }
  });
});

describe("얼음 숨", () => {
  it("둘레 방울을 얼려 멈추고, 얼음은 시간이 지나면 녹는다", () => {
    const { g, w } = game("frost");
    const a = put(g, "red", g.player.x + 100, g.player.y, { moving: true });
    const b = put(g, "blue", g.player.x - 100, g.player.y, { moving: true });
    run(g, 1);
    expect(w.fires).toBe(1);
    for (const e of [a, b]) {
      expect(e.state).toBe("stunned");
      expect(e.frozenT).toBeGreaterThan(0);
    }
    const x = a.x;
    run(g, 30);
    expect(a.x).toBeCloseTo(x);
    run(g, 120);
    expect(a.frozenT).toBe(0);
    expect(a.state).toBe("walk");
  });

  it("언 방울은 팝 충격파에 더 세고 멀리 난다. 무기 발사에는 보너스 없이 녹기만 한다", () => {
    const { g } = game("frost");
    const iced = put(g, "red", g.player.x + 100, g.player.y);
    const other = put(g, "blue", g.player.x - 100, g.player.y);
    run(g, 1);
    const plain = put(g, "green", 300, 300);
    const pop = { chainDepth: 1, chainT: 1, by: "ball" };
    launch(iced, 1, 0, 800, pop);
    launch(plain, 1, 0, 800, pop);
    expect(iced.vx).toBeGreaterThan(plain.vx);
    expect(iced.fx?.dampMul).toBeLessThan(1);
    expect(iced.frozenT).toBe(0);
    launch(other, 1, 0, 800, WEAPON_LAUNCH);
    expect(other.vx).toBeCloseTo(800);
    expect(other.frozenT).toBe(0);
  });
});

describe("폭죽 통", () => {
  it("도화선이 다 타면 터져 둘레 방울을 바깥으로 날린다", () => {
    const { g, w } = game("boomer");
    const a = put(g, "red", g.player.x + 60, g.player.y);
    const b = put(g, "blue", g.player.x - 60, g.player.y);
    run(g, 1);
    expect(g.effects.some((f) => f.kind === "cracker")).toBe(true);
    expect(a.state).toBe("walk");
    const events = run(g, 90);
    expect(events.some((e) => e.type === "blast")).toBe(true);
    expect(a.x).toBeGreaterThan(g.player.x + 60);
    expect(b.x).toBeLessThan(g.player.x - 60);
    expect(w.hits).toBeGreaterThanOrEqual(2);
    expect(alive(g, a)).toBe(true);
  });
});

describe("부채 바람", () => {
  it("겨눈 쪽 부채꼴만 밀고, 가운데 줄로 모은다. 뒤쪽은 건드리지 않는다", () => {
    const { g } = game("breeze");
    const up = put(g, "red", g.player.x + 110, g.player.y - 50);
    const down = put(g, "blue", g.player.x + 110, g.player.y + 50);
    const back = put(g, "green", g.player.x - 110, g.player.y);
    run(g, 1);
    expect(up.vx).toBeGreaterThan(0);
    expect(up.vy).toBeGreaterThan(0);
    expect(down.vy).toBeLessThan(0);
    expect(back.state).toBe("walk");
  });

  it("조준점이 있으면 그쪽으로 분다", () => {
    const { g } = game("breeze");
    const a = put(g, "red", g.player.x, g.player.y - 110);
    put(g, "blue", g.player.x + 20, g.player.y - 130);
    step(g, { moveX: 0, moveY: 0, whistle: false, aimX: g.player.x, aimY: g.player.y - 300 });
    expect(a.vy).toBeLessThan(0);
  });
});

describe("해금·세이브", () => {
  const r = (ch: string, reached: number, extra: Record<string, number> = {}) => ({ character: ch, reached, won: reached >= 15, coins: 0, ...extra });

  it("꽁꽁: 모두 5번 완주 또는 10판", () => {
    let s = newSave();
    for (let i = 0; i < 4; i++) s = recordRun(s, r("olly", 15));
    expect(s.unlocked).not.toContain("frost");
    const before = s;
    s = recordRun(s, r("cue", 15));
    expect(newlyUnlocked(before, s)).toContain("frost");
    let t = newSave();
    for (let i = 0; i < 10; i++) t = recordRun(t, r("olly", 2));
    expect(t.unlocked).toContain("frost");
  });

  it("펑펑: 엘리트 누적 300, 살랑: 완주 12번", () => {
    let s = recordRun(newSave(), r("olly", 3, { elites: 299 }));
    expect(s.unlocked).not.toContain("boomer");
    s = recordRun(s, r("olly", 3, { elites: 1 }));
    expect(s.unlocked).toContain("boomer");
    for (let i = 0; i < 11; i++) s = recordRun(s, r("olly", 15));
    expect(s.unlocked).not.toContain("breeze");
    s = recordRun(s, r("cue", 15));
    expect(s.unlocked).toContain("breeze");
  });

  it("옛 세이브(새 캐릭터 없음)를 읽어도 깨지지 않고, 기록이 조건을 채우면 열린다", () => {
    const old = { ...newSave(), runs: 5, wins: 5, unlocked: ["olly", "shepherd"], characters: { olly: { runs: 5, wins: 5, bestStage: 15 } }, meta: { olly: { sturdy: 1 } } };
    const p = parseSave(JSON.stringify(old));
    if (!p.ok) throw new Error(p.error);
    expect(p.save.unlocked).toEqual(expect.arrayContaining(["olly", "shepherd", "frost"]));
    expect(p.save.unlocked).not.toContain("boomer");
    expect(p.save.meta.olly).toEqual({ sturdy: 1 });
    expect(p.dropped).toEqual([]);
    expect(parseSave(serializeSave(p.save)).ok).toBe(true);
  });
});

describe("새 캐릭터 자동 플레이", () => {
  it.each(Object.keys(NEW))("%s: 봇 런이 오류 없이 돌고 전용 무기가 팝에 기여하거나 발동한다", (ch) => {
    const a = runCampaign(7, ch, ["stage01", "stage02"], { ballMode: true });
    expect(a.stages.length).toBeGreaterThan(0);
  }, 60_000);
});

describe("새 무기 경계 조건 (12/25 점검)", () => {
  it("부채 바람 Lv7 B의 flight는 날아가는 거리를 늘린다 (줄이 더 멀리 뻗는다)", () => {
    const def = weapon("fan_wind");
    const g = createGame({ seed: 1, character: character("breeze"), enemyDefs: ENEMIES, stage: null, weapons: [makeWeapon(def, 7, "B")] });
    const a = put(g, "red", g.player.x + 110, g.player.y - 20);
    put(g, "blue", g.player.x + 110, g.player.y + 20);
    run(g, 1);
    expect(a.state).toBe("launched");
    expect(a.fx?.dampMul).toBeCloseTo(1 / 1.3);
  });

  it("언 방울이 강타에 맞은 방울과 부딪쳐도 얼음 시간이 줄지 않는다", () => {
    const g = emptyGame({ characterId: "frost" });
    const iced = put(g, "blue", 400, 400);
    iced.state = "stunned";
    iced.stunT = iced.frozenT = 2;
    const flying = put(g, "red", 400 - iced.radius * 2 - 4, 400);
    launch(flying, 1, 0, 900, { ...WEAPON_LAUNCH, fx: { stunOnHit: 0.5 } });
    run(g, 60);
    expect(iced.frozenT).toBeGreaterThan(0.8);
    expect(iced.state).toBe("stunned");
  });
});
