import { describe, expect, it } from "vitest";
import { popCluster } from "../src/combat/pops.ts";
import { findCluster } from "../src/combat/match.ts";
import { spawnScheduled } from "../src/combat/bosses.ts";
import { goalMet, rebuildGrid, stateHash } from "../src/core/game.ts";
import { RULES } from "../src/core/rules.ts";
import { CAMPAIGN, ENEMIES, stage } from "../src/data/index.ts";
import { nightRanks, nightStory, nextNight, bestGap, newMilestone, ENDLESS, endlessCoins, endlessStage, isEndlessUnlocked } from "../src/progression/endless.ts";
import { surgeMax } from "../src/progression/levelup.ts";
import { runCoins } from "../src/progression/meta.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { runCampaign, startStage } from "../src/sim/campaign.ts";
import { emptyGame, put } from "./helpers.ts";

describe("끝없는 밤: 스테이지", () => {
  it("이번 밤의 한 줄과 다음 변주, 캐릭터별 순위", () => {
    expect([15, 16, 20, 29, 30, 40, 50].map(nightStory)).toEqual(["밤이 시작될 때 멈췄다", "끝없는 밤에 발을 들였다", "깊은 밤을 걸었다", "깊은 밤을 걸었다", "보라색 한밤을 넘었다", "분홍 새벽을 넘었다", "별바다를 지나왔다"]);
    expect(nextNight(24)).toEqual({ name: "보라색 한밤", left: 6 });
    expect(nextNight(30)).toEqual({ name: "분홍 새벽", left: 10 });
    expect(nextNight(50)).toBeNull();
    const s = { characters: { a: { endlessBest: 12 }, b: {}, c: { endlessBest: 31 } } } as unknown as Parameters<typeof nightRanks>[0];
    expect(nightRanks(s)).toEqual([{ id: "c", best: 31 }, { id: "a", best: 12 }]);
  });

  it("25까지는 처음 오름폭, 그 뒤 36까지는 누그러지고 다시 오른다", () => {
    const hp = (n: number): number => endlessStage(n, 1).enemyHpMul;
    const contact = (n: number): number => endlessStage(n, 1).contactMul!;
    // 26부터 36까지 (보스 아닌 판): 방울 체력은 그대로, 닿는 피해는 조금씩 준다
    expect(hp(24) / hp(23)).toBeCloseTo(ENDLESS.hpPerStage);
    expect(hp(34) / hp(33)).toBeCloseTo(ENDLESS.late.hpPerStage);
    expect(contact(34) / contact(33)).toBeCloseTo(ENDLESS.late.contactPerStage);
    expect(hp(38) / hp(37)).toBeCloseTo(ENDLESS.hpPerStage);
    expect(contact(38) / contact(37)).toBeCloseTo(ENDLESS.contactPerStage);
    expect(hp(50)).toBeGreaterThan(hp(36));
  });

  it("1~15는 같은 구성을 짧게, 16부터는 시드로 만든 스테이지", () => {
    const s = endlessStage(1, 5);
    expect(s.duration).toBe(Math.round(stage("stage01").duration * ENDLESS.timeScale));
    expect(s.enemyHpMul).toBe(stage("stage01").enemyHpMul);
    expect(endlessStage(17, 5)).toEqual(endlessStage(17, 5));
    expect(endlessStage(17, 5)).not.toEqual(endlessStage(17, 6));
  });

  it("5스테이지마다 보스, 뒤로 갈수록 더 세다", () => {
    for (let n = CAMPAIGN.length + 1; n <= 40; n++) {
      const s = endlessStage(n, 3);
      expect(s.clear === "boss", `${n}`).toBe(n % ENDLESS.bossEvery === 0);
      if (s.clear === "boss") expect(s.boss).toBeDefined();
      for (const k of Object.keys(s.mix ?? {})) expect(ENEMIES[k], k).toBeDefined();
      for (const e of s.elites ?? []) expect(ENEMIES[e.kind]).toBeDefined();
    }
    expect(endlessStage(20, 1).enemyHpMul).toBeLessThan(endlessStage(30, 1).enemyHpMul);
    expect(endlessStage(17, 1).contactMul!).toBeLessThan(endlessStage(22, 1).contactMul!);
    expect(endlessStage(16, 1).spawn[0]!.interval).toBeGreaterThan(endlessStage(26, 1).spawn[0]!.interval);
  });

  it("일반·하드 스테이지에는 끝없는 밤의 배율이 붙지 않는다", () => {
    for (const hard of [false, true]) {
      const g = startStage(1, "olly", "stage08", null, null, false, true, { hard });
      expect(g.stage!.endless).toBeUndefined();
      expect(g.stage!.xpMul).toBeUndefined();
      expect(g.stage!.duration).toBe(stage("stage08").duration);
      expect(surgeMax(g)).toBe(RULES.cards.surgeMax);
    }
    const e = startStage(1, "olly", "stage08", null, null, false, true, { endless: { seed: 1 } });
    expect(surgeMax(e)).toBe(ENDLESS.surgeMax);
  });

  it("짧은 스테이지는 팝 경험치를 더 준다", () => {
    const xp = (mul: number | undefined): number => {
      const g = emptyGame();
      if (mul) g.stage = { ...endlessStage(1, 1), xpMul: mul };
      for (let i = 0; i < 3; i++) put(g, "red", 100 + i * 28, 100);
      rebuildGrid(g);
      popCluster(g, findCluster(g, 0, 1, "red"), g.enemies[0]!, "red");
      return g.stats.xp;
    };
    expect(xp(2)).toBeCloseTo(xp(undefined) * 2);
  });

  it("같은 시드면 같은 판", () => {
    const a = startStage(77, "olly", "stage18", null, null, false, true, { endless: { seed: 9 } });
    const b = startStage(77, "olly", "stage18", null, null, false, true, { endless: { seed: 9 } });
    expect(stateHash(a)).toBe(stateHash(b));
    expect(a.stage).toEqual(b.stage);
  });
});

describe("끝없는 밤: 기록과 코인", () => {
  it("일반 모드를 완주해야 열린다", () => {
    expect(isEndlessUnlocked(newSave())).toBe(false);
    expect(isEndlessUnlocked(recordRun(newSave(), { character: "olly", reached: 15, won: true, coins: 0 }))).toBe(true);
  });

  it("기록은 따로 남고 일반 모드 기록·완주 수를 바꾸지 않는다", () => {
    let s = recordRun(newSave(), { character: "olly", reached: 8, won: false, coins: 10 });
    s = recordRun(s, { character: "olly", reached: 23, won: false, coins: 50, endless: true });
    s = recordRun(s, { character: "cue", reached: 19, won: false, coins: 0, endless: true });
    expect(s.endlessBest).toBe(23);
    expect(s.characters.olly!.endlessBest).toBe(23);
    expect(s.characters.cue!.endlessBest).toBe(19);
    expect(s.bestStage).toBe(8);
    expect(s.characters.olly!.bestStage).toBe(8);
    expect(s.wins).toBe(0);
    const r = parseSave(serializeSave(s));
    expect(r.ok && r.save.endlessBest).toBe(23);
    expect(r.ok && r.save.characters.olly!.endlessBest).toBe(23);
  });

  it("옛 세이브(필드 없음)는 0으로 읽는다", () => {
    const old = JSON.parse(serializeSave(newSave()));
    delete old.endlessBest;
    const r = parseSave(JSON.stringify(old));
    expect(r.ok && r.save.endlessBest).toBe(0);
  });

  it("코인은 일반보다 적고, 15스테이지 뒤의 몫에는 상한이 있다", () => {
    expect(endlessCoins(15, 0, 0).total).toBeLessThan(runCoins(15, 0, 0).total);
    expect(endlessCoins(20, 0, 0).total).toBeGreaterThan(endlessCoins(16, 0, 0).total);
    expect(endlessCoins(999, 0, 0).fromExtra).toBe(ENDLESS.extraCap);
  });

  it("봇이 끝없는 밤을 죽을 때까지 돈다", () => {
    const r = runCampaign(1, "olly", undefined, { ballMode: true, endless: true, maxStage: 3 });
    expect(r.won).toBe(false);
    expect(r.reached).toBeGreaterThan(0);
    expect(r.reached).toBeLessThanOrEqual(3);
  });
});

describe("깊은 밤", () => {
  it("20대까지는 그대로고, 30·40·50부터 이름과 바닥 단계·방울 떼가 더해진다", () => {
    for (let n = 1; n < 30; n++) {
      const st = endlessStage(n, 3);
      expect([st.night, st.twin], String(n)).toEqual([undefined, undefined]);
    }
    expect([31, 41, 51, 77].map((n) => endlessStage(n, 3).night)).toEqual([1, 2, 3, 3]);
    expect(endlessStage(41, 3).name).toContain("분홍 새벽");
    expect(endlessStage(31, 3).events!.length).toBeGreaterThan(0);
    expect([30, 40, 50].every((n) => endlessStage(n, 3).note)).toBe(true);
  });

  it("10의 배수 보스는 둘이 함께 오고, 둘 다 터뜨려야 클리어다", () => {
    for (const n of [30, 40, 50, 60]) {
      const st = endlessStage(n, 3);
      expect(st.twin, String(n)).toBeDefined();
      expect(st.twin).not.toBe(st.boss!.kind);
    }
    expect(endlessStage(35, 3).twin).toBeUndefined();
    const g = startStage(1, "olly", "stage30", null, null, false, true, { endless: { seed: 3 } });
    g.time = g.stage!.boss!.at + 9;
    spawnScheduled(g);
    spawnScheduled(g);
    expect(g.enemies.filter((e) => e.rank === "boss")).toHaveLength(2);
    g.stats.bossKilled = 1;
    expect(goalMet(g)).toBe(false);
    g.stats.bossKilled = 2;
    expect(goalMet(g)).toBe(true);
  });
});

describe("끝없는 밤 기록", () => {
  it("지난 최고와의 차이와 처음 넘은 축하 스테이지", () => {
    expect([bestGap(0, 5), bestGap(18, 21), bestGap(21, 21), bestGap(21, 19)]).toEqual(["첫 기록", "지난 최고보다 +3", "지난 최고와 같다", "지난 최고 21까지 2 남음"]);
    expect([newMilestone(18, 19), newMilestone(19, 20), newMilestone(0, 41), newMilestone(30, 35)]).toEqual([null, 20, 40, null]);
  });

  it("최고를 넘은 판의 무기만 남고, 옛 세이브는 빈 채로 읽힌다", () => {
    const run = (s: ReturnType<typeof newSave>, reached: number, build: string[]) => recordRun(s, { character: "olly", reached, won: false, coins: 0, endless: true, build });
    let s = run(newSave(), 18, ["kick:3:"]);
    s = run(s, 12, ["lasso:1:"]);
    expect([s.characters.olly!.endlessBest, s.characters.olly!.endlessBuild]).toEqual([18, ["kick:3:"]]);
    const back = parseSave(serializeSave(s));
    expect(back.ok && back.save.characters.olly!.endlessBuild).toEqual(["kick:3:"]);
    const old = parseSave('{"version":2,"characters":{"olly":{"runs":1,"endlessBest":9}}}');
    expect(old.ok && old.save.characters.olly!.endlessBuild).toBeUndefined();
  });
});
