import { CAMPAIGN, stage } from "../data/index.ts";
import { Rng } from "../core/rng.ts";
import { RULES } from "../core/rules.ts";
import type { MatchColor, StageDef } from "../core/types.ts";
import { runCoins } from "./meta.ts";
import type { SaveData } from "./save.ts";

/**
 * 끝없는 밤: 일반 모드를 한 번 완주하면 열리는 기록 경쟁 모드.
 *  - 1~15스테이지는 같은 구성을 timeScale만큼 짧게 (밤이 빨리 지나간다). 적이 덜 나오는 만큼 경험치·골드를 더 준다.
 *    15스테이지까지가 약 18분이라, 그 뒤로 이어져도 한 판이 20~30분 안에 대부분 끝난다.
 *  - 16스테이지부터는 후반 스테이지의 기믹과 적 조합을 섞어 만든다 (같은 판 시드면 같은 스테이지).
 *    스테이지마다 체력·수·속도·닿는 피해가 오르고, 5스테이지마다 보스가 더 세져 돌아온다.
 * 일반·하드 모드의 스테이지는 이 파일을 거치지 않는다.
 */
export const isEndlessUnlocked = (save: SaveData): boolean => save.wins > 0;

export const ENDLESS = RULES.endless;

const GIMMICKS = ["fog", "stream", "wind", "blocks", "bumpers"] as const;
type Gimmick = (typeof GIMMICKS)[number];
const GIMMICK_NAME: Record<Gimmick, string> = { fog: "안개", stream: "소다 개울", wind: "돌풍", blocks: "블록", bumpers: "꽃 범퍼" };

/** 1~15: 캠페인 스테이지를 짧게 */
function shortStage(st: StageDef): StageDef {
  const k = ENDLESS.timeScale;
  return {
    ...st,
    endless: true,
    xpMul: ENDLESS.xpMul,
    duration: Math.round(st.duration * k),
    spawn: st.spawn.map((p) => ({ ...p, from: p.from * k, to: p.to * k })),
    elites: st.elites?.map((e) => ({ ...e, at: Math.round(e.at * k) })),
    boss: st.boss ? { ...st.boss, at: Math.round(st.boss.at * k) } : undefined,
    events: st.events?.map((e) => ({ ...e, at: Math.round(e.at * k) })),
  };
}

/** n번째 스테이지(1부터). seed는 판 시드: 같은 판이면 같은 스테이지가 나온다 */
export function endlessStage(n: number, seed: number): StageDef {
  const id = `stage${String(n).padStart(2, "0")}`;
  if (n <= CAMPAIGN.length) return shortStage(stage(id));
  const k = n - CAMPAIGN.length;
  const rng = new Rng((seed * 131 + n * 977) >>> 0);
  const colors: MatchColor[] = ["red", "blue", "yellow", "green"];
  const boss = n % ENDLESS.bossEvery === 0;
  // 기믹 둘: 블록과 꽃 범퍼는 같은 자리를 쓰니 하나만
  const first = rng.pick([...GIMMICKS]);
  const rocky = (x: Gimmick): boolean => x === "blocks" || x === "bumpers";
  const second = rng.pick(GIMMICKS.filter((x) => x !== first && !(rocky(x) && rocky(first))));
  const picked: Gimmick[] = boss ? [first] : [first, second];
  const has = (x: Gimmick): boolean => picked.includes(x);
  const mix: Record<string, number> = {};
  const kinds = [...ENDLESS.kinds];
  const count = boss ? 2 : 3;
  for (let i = 0; i < count && kinds.length > 0; i++) {
    const kind = kinds.splice(rng.int(0, kinds.length - 1), 1)[0]!;
    mix[kind] = ENDLESS.mixWeight[kind] ?? 0.12;
  }
  const rate = Math.pow(ENDLESS.intervalPerStage, k);
  const speed = Math.min(ENDLESS.speedCap, ENDLESS.speed + ENDLESS.speedPerStage * k);
  const duration = ENDLESS.stageSeconds;
  const phases = ENDLESS.intervals.map((iv, i) => ({
    from: (duration / ENDLESS.intervals.length) * i,
    to: (duration / ENDLESS.intervals.length) * (i + 1),
    interval: Math.max(ENDLESS.minInterval, iv * rate),
    speedMul: speed + i * 0.08,
    colors: i === 0 ? colors.slice(0, 3) : colors,
  }));
  const rocks = has("blocks")
    ? stage("stage13").rocks
    : has("bumpers")
      ? stage("stage12").rocks
      : undefined;
  const eliteKinds = ["chief_jelly", "chameleon", "armored"];
  const e0 = rng.int(0, 2);
  const elites = boss
    ? [{ at: 6, kind: eliteKinds[e0]! }]
    : [
        { at: 8, kind: eliteKinds[e0]! },
        { at: 32, kind: eliteKinds[(e0 + 1) % 3]! },
      ];
  // 보스는 셋이 돌아가며 온다 (20: 거인, 25: 보름달, 30: 대왕 …)
  const kindOfBoss = ["rainbow_shepherd", "wool_giant", "moon_bubble"][(n / ENDLESS.bossEvery) % 3]!;
  return {
    id,
    name: `끝없는 밤 · ${picked.map((x) => GIMMICK_NAME[x]).join("와 ")}`,
    endless: true,
    xpMul: ENDLESS.xpMul,
    duration,
    colors,
    grayRatio: 0.1,
    maxAlive: 188,
    enemyHpMul: boss ? ENDLESS.bossHpMul * Math.pow(ENDLESS.bossHpPerStage, k) : ENDLESS.hpMul * Math.pow(ENDLESS.hpPerStage, k),
    eliteHpMul: ENDLESS.eliteHpMul,
    contactMul: ENDLESS.contactMul * Math.pow(ENDLESS.contactPerStage, k),
    pairs: [3, 5],
    mix,
    spawn: phases,
    clear: boss ? "boss" : "survive",
    boss: boss ? { at: 10, kind: kindOfBoss, ...(k >= ENDLESS.bossEvery ? { extra: { rainbow_shepherd: ["rain", "slam"], wool_giant: ["ring", "splash"], moon_bubble: ["rain", "ring"] }[kindOfBoss] } : {}) } : undefined,
    elites,
    fog: has("fog") || undefined,
    streams: has("stream") ? [{ y: rng.int(0, 1) === 0 ? 270 : 660, h: 150 }] : undefined,
    wind: has("wind") ? { every: 11, duration: 4 } : undefined,
    rocks,
  };
}

/**
 * 끝없는 밤의 코인: 15스테이지까지는 일반 모드 몫의 coinScale배 (걸리는 시간이 그만큼 짧다),
 * 그 뒤는 스테이지마다 조금씩, extraCap까지.
 */
export function endlessCoins(reached: number, popped: number, gold: number): { total: number; fromStages: number; fromExtra: number } {
  const base = runCoins(Math.min(reached, CAMPAIGN.length), popped, gold).total;
  const fromStages = Math.round(base * ENDLESS.coinScale);
  const fromExtra = Math.min(ENDLESS.extraCap, Math.max(0, reached - CAMPAIGN.length) * ENDLESS.coinPerExtra);
  return { total: fromStages + fromExtra, fromStages, fromExtra };
}
