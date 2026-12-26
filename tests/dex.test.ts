import { DECOR } from "../src/progression/decor.ts";
import { describe, expect, it } from "vitest";
import { CHARACTERS, ENEMIES, WEAPONS } from "../src/data/index.ts";
import { ACHIEVEMENTS, BADGE_STAND_IN } from "../src/progression/achievements.ts";
import { achievementProgress, collection, dexHasNews, emptyDex, knownDex, markDexViewed, obtainableEnemies, obtainableWeapons, percent, stageKinds } from "../src/progression/dex.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { newlyUnlockedExtras } from "../src/progression/unlocks.ts";
import type { SaveData } from "../src/progression/save.ts";
import { step } from "../src/core/game.ts";
import { botInput } from "../src/sim/bot.ts";
import { startStage } from "../src/sim/campaign.ts";

const load = (text: string): SaveData => {
  const r = parseSave(text);
  if (!r.ok) throw new Error(r.error);
  return r.save;
};

describe("도감 기록", () => {
  it("옛 세이브(dex 없음)는 빈 기록으로 읽고, 모르는 필드는 남긴다", () => {
    const old = JSON.parse(serializeSave(newSave()));
    delete old.dex;
    expect(load(JSON.stringify(old)).dex).toEqual(emptyDex());
    old.dex = { used: ["kick", 3], defeated: { jelly: 5, gray: -1 }, playSeconds: "x", later: 7 };
    expect(load(JSON.stringify(old)).dex).toMatchObject({ used: ["kick"], defeated: { jelly: 5 }, playSeconds: 0, later: 7 });
  });

  it("판 기록이 쌓이고, 쓰러뜨린 적은 만난 적이 된다", () => {
    const run = { character: "olly", reached: 1, won: false, coins: 0, dex: { used: ["herd_dog"], defeated: { jelly: 3 }, playSeconds: 90 } };
    const s = recordRun(recordRun(newSave(), run), run);
    expect(s.dex).toMatchObject({ used: ["herd_dog"], seen: ["jelly"], defeated: { jelly: 6 }, playSeconds: 180 });
  });

  it("옛 기록의 깬 스테이지·해 본 캐릭터로 본 것을 안다", () => {
    const s = { ...newSave(), bestStage: 5, characters: { olly: { runs: 1, wins: 0, bestStage: 5 } } };
    const d = knownDex(s);
    expect(d.seen).toContain("wool_giant");
    expect(d.used).toContain(CHARACTERS.olly!.startWeapon);
  });

  it("목록은 데이터에서 읽는다: 스테이지에 나오는 적, 누구든 가질 수 있는 무기", () => {
    expect(stageKinds("stage05")).toContain("wool_giant");
    for (const id of obtainableEnemies()) expect(ENEMIES[id]).toBeDefined();
    for (const c of Object.values(CHARACTERS)) for (const w of c.weaponPool ?? []) expect(obtainableWeapons()).toContain(w);
    for (const id of obtainableWeapons()) expect(WEAPONS[id]).toBeDefined();
  });

  it("수집률: 새 세이브는 낮고, 전부 채우면 100", () => {
    const s = newSave();
    expect(percent(s)).toBeLessThan(5);
    const chars = Object.keys(CHARACTERS);
    const weapons = obtainableWeapons();
    const full: SaveData = {
      ...s,
      wins: 1,
      hardWins: 1,
      unlocked: chars,
      characters: Object.fromEntries(chars.map((c) => [c, { runs: 1, wins: 1, bestStage: 15 }])),
      feats: { ...s.feats, evolved: Object.keys(WEAPONS), hardWinners: chars },
      achieved: ACHIEVEMENTS.map((a) => a.id),
      decor: { owned: DECOR.map((d) => d.id), off: [] },
      weekly: { history: [], stamps: [1, 1, 1] },
      dex: { ...emptyDex(), used: weapons, branches: weapons.flatMap((w) => [`${w}:A`, `${w}:B`]), seen: obtainableEnemies() },
    };
    expect(percent(full)).toBe(100);
    for (const t of Object.values(collection(full))) expect(t.have).toBe(t.total);
  });

  it("업적 진행도는 목표를 넘지 않고, 달성하면 꽉 찬다", () => {
    const s = { ...newSave(), bests: { ...newSave().bests, maxChain: 4 } };
    expect(achievementProgress(s, "CHAIN_6")).toEqual([4, 6]);
    expect(achievementProgress({ ...s, achieved: ["CHAIN_12"] }, "CHAIN_12")).toEqual([12, 12]);
    for (const a of ACHIEVEMENTS) {
      const [cur, max] = achievementProgress(s, a.id);
      expect(max, a.id).toBeGreaterThan(0);
      expect(cur, a.id).toBeLessThanOrEqual(max);
    }
  });

  it("시뮬: 종류별 처치 수의 합 = 터뜨린 수 + 직접 처치 + 엘리트·보스", () => {
    for (const [seed, id] of [[3, "stage04"], [5, "stage05"]] as const) {
      const g = startStage(seed, "olly", id, null);
      for (let t = 0; t < 4000 && g.phase !== "failed" && g.phase !== "cleared"; t++) step(g, botInput(g));
      const s = g.stats;
      const sum = Object.values(s.defeated).reduce((a, b) => a + b, 0);
      expect(sum).toBeGreaterThan(0);
      expect(sum).toBe(s.poppedEnemies + s.killedEnemies + s.elitesKilled + s.bossKilled);
      for (const k of Object.keys(s.defeated)) expect(ENEMIES[k], k).toBeDefined();
    }
  });
});

describe("도감 배지 시트", () => {
  it("아이콘 파일이 있는 업적은 모두 시트에 있다 (tools/build-badges.mjs)", async () => {
    const { BADGE_IDS } = await import("../web/badges.ts");
    const { existsSync } = await import("node:fs");
    for (const a of ACHIEVEMENTS)
      if (existsSync(new URL(`../assets/store/achievements/${a.id}.png`, import.meta.url))) expect(BADGE_IDS).toContain(BADGE_STAND_IN[a.id] ?? a.id);
  });
});

describe("도감 새 항목 표시, 끝없는 밤 열림 알림", () => {
  it("판을 안 한 세이브에는 없고, 모은 것이 늘면 켜지고, 열어 보면 꺼진다", () => {
    expect(dexHasNews(newSave())).toBe(false);
    const s = recordRun(newSave(), { character: "olly", reached: 0, won: false, coins: 0, dex: { used: ["herd_dog"], seen: ["jelly"] } });
    expect(dexHasNews(s)).toBe(true);
    const seen = markDexViewed(s);
    expect(dexHasNews(seen)).toBe(false);
    expect(dexHasNews(recordRun(seen, { character: "olly", reached: 0, won: false, coins: 0, dex: { used: ["kick"] } }))).toBe(true);
  });

  it("첫 완주에만 끝없는 밤이 새로 열린 것으로 알린다", () => {
    const a = newSave();
    const b = recordRun(a, { character: "olly", reached: 15, won: true, coins: 0 });
    expect(newlyUnlockedExtras(a, b).endless).toBe(true);
    expect(newlyUnlockedExtras(b, recordRun(b, { character: "olly", reached: 15, won: true, coins: 0 })).endless).toBe(false);
  });
});
