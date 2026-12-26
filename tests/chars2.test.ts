/** 파직(번개 줄)·새록(새순 화분)·빙글(요요)과 그 해금 */
import { describe, expect, it } from "vitest";
import { createGame } from "../src/core/game.ts";
import { character, CHARACTERS, ENEMIES, passiveAllowed, PASSIVES, weapon, weaponAllowed, WEAPONS } from "../src/data/index.ts";
import { popCluster } from "../src/combat/pops.ts";
import { candidates, canEvolve } from "../src/progression/levelup.ts";
import { addPassive } from "../src/progression/passives.ts";
import { nodesFor, profileForCoins, applyMeta } from "../src/progression/meta.ts";
import { newSave, parseSave, recordRun } from "../src/progression/save.ts";
import { newlyUnlocked, statValue, UNLOCKS } from "../src/progression/unlocks.ts";
import { makeWeapon, weaponLevel } from "../src/weapons/weapons.ts";
import { emptyGame, put, run } from "./helpers.ts";

const NEW = { spark: "spark_wire", sprout: "seed_pot", yoyo: "yoyo" } as const;
const PARTNER = { spark: "chain_amp", sprout: "shepherd_bell", yoyo: "centrifuge" } as const;

function game(charId: string, lv: number | "evo" = 1, branch: string | null = null) {
  const w = makeWeapon(weapon(CHARACTERS[charId]!.startWeapon), lv, branch);
  const g = createGame({ seed: 1, character: character(charId), enemyDefs: ENEMIES, stage: null, weapons: [w], ballMode: true });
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
    expect(c.weaponPool!.filter((id) => !UNLOCKS.weapons![id]).length).toBeGreaterThanOrEqual(4);
    // 첫 전용 강화는 생존에 도움이 된다
    expect(nodesFor(ch).find((n) => n.chars)!.effect.contactCut).toBeGreaterThan(0);
    expect(applyMeta(character(ch), profileForCoins(2500, ch)).specials.contactCut).toBeGreaterThan(0);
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
      const ids = candidates(game(ch).g).newWeapon.map((c) => ("id" in c ? c.id : ""));
      expect(ids.sort()).toEqual(CHARACTERS[ch]!.weaponPool!.filter((x) => x !== CHARACTERS[ch]!.startWeapon).sort());
    }
  });
});

describe("번개 줄", () => {
  it("떨어진 같은 색을 이어 멈춰 세우고, 다른 색은 잇지 않는다. 시간이 지나면 끊긴다", () => {
    const { g, w } = game("spark");
    const { x, y } = g.player;
    const a = put(g, "red", x + 100, y);
    const b = put(g, "red", x + 220, y);
    const c = put(g, "blue", x - 100, y);
    run(g, 1);
    expect(w.fires).toBe(1);
    expect(a.link?.id).toBe(b.link?.id);
    expect(a.link).toBeDefined();
    expect(c.link).toBeUndefined();
    expect(a.state).toBe("stunned");
    w.cd = 999;
    run(g, 60 * 6);
    expect(a.link).toBeUndefined();
  });

  it("이은 방울 하나가 팝에 들면 줄의 나머지가 따라 터지고 연쇄가 한 단계 오른다", () => {
    const { g, w } = game("spark");
    const { x, y } = g.player;
    const a = put(g, "red", x + 100, y);
    const far = put(g, "red", x + 250, y);
    run(g, 1);
    w.cd = 999;
    const m = put(g, "red", a.x + 28, a.y);
    const n = put(g, "red", a.x, a.y + 28);
    g.events = [];
    popCluster(g, [a, m, n].map((e) => g.enemies.indexOf(e)), m, "red", { by: "ball" });
    expect(far.dead).toBe(true);
    const zap = g.events.find((e) => e.type === "zap");
    expect(zap).toBeDefined();
    const chained = g.events.filter((e) => e.type === "pop").at(-1) as { chainDepth: number; by: string; ids: number[] };
    expect(chained.chainDepth).toBe(1);
    expect(chained.by).toBe("spark_wire");
    expect(chained.ids).toEqual([far.id]);
    expect(g.stats.popsBy.spark_wire).toBe(1);
    // 도감의 처치 수에도 잡힌다
    expect(Object.values(g.stats.defeated).reduce((a, n) => a + n, 0)).toBe(4);
  });

  it("우산 아래의 이은 방울은 따라 터지지 않고, 따라 터진 쌍둥이는 갈라진다", () => {
    const { g, w } = game("spark");
    const { x, y } = g.player;
    const a = put(g, "red", x + 100, y);
    const safe = put(g, "red", x + 230, y);
    const twin = put(g, "red", x + 250, y - 150, { kind: "twin" });
    run(g, 1);
    w.cd = 999;
    safe.link = twin.link = { ...a.link! };
    const umbrella = put(g, "blue", safe.x + 40, safe.y, { kind: "umbrella" });
    g.guards = [umbrella];
    const m = put(g, "red", a.x + 28, a.y);
    const n = put(g, "red", a.x, a.y + 28);
    popCluster(g, [a, m, n].map((e) => g.enemies.indexOf(e)), m, "red", { by: "ball" });
    expect(safe.dead).toBe(false);
    expect(twin.dead).toBe(true);
    expect(g.enemies.filter((e) => e.kind === "baby")).toHaveLength(2);
  });

  it("줄이 없는 팝은 그대로다", () => {
    const g = emptyGame({});
    const list = [put(g, "red", 100, 100), put(g, "red", 128, 100), put(g, "red", 114, 124)];
    const other = put(g, "red", 600, 600);
    popCluster(g, list.map((e) => g.enemies.indexOf(e)), list[0]!, "red");
    expect(other.dead).toBe(false);
    expect(g.events.some((e) => e.type === "zap")).toBe(false);
  });

  it("7A는 두 색, 진화는 네 색을 따로 잇는다", () => {
    for (const [lv, sets] of [[7, 2], ["evo", 4]] as const) {
      const { g } = game("spark", lv, "A");
      const { x, y } = g.player;
      (["red", "blue", "green", "yellow"] as const).forEach((c, i) => {
        put(g, c, x + 80 + i * 10, y - 120 + i * 70);
        put(g, c, x + 180 + i * 10, y - 120 + i * 70);
      });
      run(g, 1);
      expect(new Set(g.enemies.filter((e) => e.link).map((e) => e.link!.id)).size).toBe(sets);
    }
  });
});

describe("새순 화분", () => {
  it("심은 새순이 자라 꽃밭이 되면 들어온 방울을 붙잡고, 안에 선 동안 체력이 찬다. 시간이 지나면 시든다", () => {
    const { g, w } = game("sprout");
    g.player.maxHp = 100;
    g.player.hp = 50;
    g.player.stats.regen = 0;
    const a = put(g, "red", g.player.x + 60, g.player.y);
    put(g, "blue", g.player.x - 60, g.player.y);
    run(g, 1);
    expect(g.flowers).toHaveLength(1);
    expect(a.state).toBe("walk");
    w.cd = 999;
    run(g, 100);
    expect(a.state).toBe("stunned");
    expect(g.player.hp).toBeGreaterThan(50);
    run(g, 60 * 8);
    expect(g.flowers).toHaveLength(0);
  });

  it("같은 자리에는 겹쳐 심지 않고, 화분 수를 넘으면 오래된 꽃밭부터 치운다", () => {
    const { g, w } = game("sprout", 3);
    const near = () => {
      put(g, "red", g.player.x + 250, g.player.y, { moving: false });
      put(g, "blue", g.player.x + 250, g.player.y + 40, { moving: false });
    };
    near();
    run(g, 1);
    w.cd = 0;
    run(g, 1);
    expect(g.flowers).toHaveLength(1);
    for (let k = 0; k < 2; k++) {
      g.player.x += 200;
      near();
      w.cd = 0;
      run(g, 1);
    }
    expect(g.flowers).toHaveLength(2);
  });

  it("7B는 시든 꽃밭이 터져 둘레를 날린다", () => {
    const { g, w } = game("sprout", 7, "B");
    put(g, "red", g.player.x + 60, g.player.y);
    put(g, "blue", g.player.x - 60, g.player.y);
    run(g, 1);
    w.cd = 999;
    g.flowers[0]!.grow = 0;
    g.flowers[0]!.t = 0.01;
    const events = run(g, 2);
    expect(events.some((e) => e.type === "blast")).toBe(true);
  });
});

describe("요요", () => {
  it("겨눈 쪽으로 나갔다가 돌아오고, 닿은 방울을 친다. 돌아온 뒤에야 쿨다운이 돈다", () => {
    const { g, w } = game("yoyo");
    const a = put(g, "red", g.player.x + 160, g.player.y);
    const hp = a.hp;
    run(g, 1);
    expect(w.yoyos).toHaveLength(1);
    expect(w.cd).toBe(0);
    run(g, 40);
    expect(a.hp).toBeLessThan(hp);
    run(g, 120);
    expect(w.yoyos!.length === 0 || w.fires >= 2).toBe(true);
  });

  it("팽팽한 줄은 걸어오는 방울이 넘지 못한다", () => {
    const { g, w } = game("yoyo");
    const { x, y } = g.player;
    put(g, "blue", x + 230, y);
    run(g, 30);
    const head = w.yoyos![0]!;
    const e = put(g, "red", (x + head.x) / 2, y + 2);
    run(g, 1);
    expect(Math.abs(e.y - y)).toBeGreaterThanOrEqual(e.radius);
  });

  it("4A는 두 개, 진화는 세 개를 던진다", () => {
    for (const [lv, n] of [[4, 2], ["evo", 3]] as const) {
      const { g, w } = game("yoyo", lv, "A");
      put(g, "red", g.player.x + 200, g.player.y);
      run(g, 1);
      expect(w.yoyos).toHaveLength(n);
    }
  });
});

describe("해금", () => {
  const r = (ch: string, extra: Record<string, unknown> = {}) => ({ character: ch, reached: 15, won: true, coins: 0, ...extra });

  it("파직: 서로 다른 무기 6종 진화 (몇 판을 해도 진화가 모자라면 잠겨 있다)", () => {
    let s = newSave();
    for (let i = 0; i < 30; i++) s = recordRun(s, { character: "olly", reached: 3, won: false, coins: 0 });
    s = recordRun(s, r("olly", { evolved: ["kick", "lasso", "herd_dog", "shockwave", "whirlwind"] }));
    expect(s.unlocked).not.toContain("spark");
    expect(statValue(s, "total", "evolved")).toBe(5);
    const before = s;
    s = recordRun(s, r("olly", { evolved: ["kick", "magnet_totem"] }));
    expect(newlyUnlocked(before, s)).toContain("spark");
  });

  it("새록: 서로 다른 캐릭터 넷으로 완주 (같은 캐릭터의 완주는 한 번으로 센다)", () => {
    let s = newSave();
    for (const ch of ["olly", "olly", "olly", "olly", "shepherd", "cue"]) s = recordRun(s, r(ch));
    expect(statValue(s, "total", "winChars")).toBe(3);
    expect(s.unlocked).not.toContain("sprout");
    s = recordRun(s, r("pale"));
    expect(s.unlocked).toContain("sprout");
  });

  it("빙글: 하드 완주", () => {
    let s = recordRun(newSave(), r("olly"));
    expect(s.unlocked).not.toContain("yoyo");
    s = recordRun(s, r("olly", { hard: true }));
    expect(s.unlocked).toContain("yoyo");
  });

  it("옛 세이브도 남은 기록으로 판정한다 (진화 기록이 없으면 0)", () => {
    const old = { version: 2, coins: 0, runs: 9, wins: 5, hardWins: 1, unlocked: ["olly"], characters: Object.fromEntries(["olly", "shepherd", "cue", "pale"].map((c) => [c, { runs: 2, wins: 1, bestStage: 15 }])) };
    const p = parseSave(JSON.stringify(old));
    if (!p.ok) throw new Error(p.error);
    expect(p.save.unlocked).toEqual(expect.arrayContaining(["sprout", "yoyo"]));
    expect(p.save.unlocked).not.toContain("spark");
  });
});
