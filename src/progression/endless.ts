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

/**
 * 깊은 밤: 30·40·50스테이지부터 이름·바닥 색이 바뀌고 새 방울 떼가 지나가며, 10의 배수에는 보스 둘이 함께 온다.
 * 20대까지는 이 값이 쓰이지 않는다.
 */
export const NIGHTS = [
  { from: 30, name: "보라색 한밤", events: [{ enemy: "umbrella", name: "우산 나들이", sub: "우산부터 접고 터뜨리자" }] },
  { from: 40, name: "분홍 새벽", events: [{ enemy: "twin", name: "쌍둥이 잔치", sub: "터지면 작은 방울 둘이 남는다" }] },
  { from: 50, name: "별바다", events: [{ enemy: "squirt", name: "물총 소동", sub: "멀리서 쏘는 방울부터" }, { enemy: "twin", name: "쌍둥이 잔치", sub: "터지면 작은 방울 둘이 남는다" }] },
] as const;

export const nightOf = (n: number): number => NIGHTS.filter((x) => n >= x.from).length;

/** 둘이 함께 올 때 하나의 체력 몫 (합은 1.2) */
const TWIN_HP = 0.6;
const BOSS_CYCLE = ["rainbow_shepherd", "wool_giant", "moon_bubble"] as const;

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
  // late.from까지와 late.until 뒤는 처음 오름폭, 그 사이는 완만한 오름폭
  const late = Math.max(0, Math.min(n, ENDLESS.late.until) - ENDLESS.late.from);
  const early = k - late;
  const grow = (a: number, b: number): number => Math.pow(a, early) * Math.pow(b, late);
  const rate = grow(ENDLESS.intervalPerStage, ENDLESS.late.intervalPerStage);
  const speed = Math.min(ENDLESS.speedCap, ENDLESS.speed + ENDLESS.speedPerStage * early + ENDLESS.late.speedPerStage * late);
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
  const kindOfBoss = BOSS_CYCLE[(n / ENDLESS.bossEvery) % 3]!;
  const night = nightOf(n);
  const theme = NIGHTS[night - 1];
  const twin = boss && night > 0 && n % 10 === 0 ? BOSS_CYCLE[(n / ENDLESS.bossEvery + 1) % 3]! : undefined;
  // 깊은 밤의 첫 스테이지에서 한 번 알린다
  const note = theme && theme.from === n ? `${theme.name}: 바닥 색이 바뀌고 새 방울 떼가 지나간다` : undefined;
  // 보스 판에는 방울 떼가 없다 (화면이 이미 가득하다)
  const events = theme && !boss ? theme.events.map((e, i) => ({ at: 20 + i * 28, enemy: e.enemy, pairs: 4, name: e.name, sub: e.sub })) : undefined;
  return {
    id,
    name: `끝없는 밤 · ${theme ? `${theme.name} · ` : ""}${picked.map((x) => GIMMICK_NAME[x]).join("와 ")}`,
    ...(night ? { night } : {}),
    ...(twin ? { twin, bossHpMul: TWIN_HP } : {}),
    ...(note ? { note } : {}),
    ...(events ? { events } : {}),
    endless: true,
    xpMul: ENDLESS.xpMul,
    duration,
    colors,
    grayRatio: 0.1,
    maxAlive: 188,
    enemyHpMul: boss ? ENDLESS.bossHpMul * grow(ENDLESS.bossHpPerStage, ENDLESS.late.bossHpPerStage) : ENDLESS.hpMul * grow(ENDLESS.hpPerStage, ENDLESS.late.hpPerStage),
    eliteHpMul: ENDLESS.eliteHpMul,
    contactMul: ENDLESS.contactMul * grow(ENDLESS.contactPerStage, ENDLESS.late.contactPerStage),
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

/** 끝없는 밤에서 축하하는 스테이지 */
export const MILESTONES = [20, 30, 40, 50] as const;

/** 지난 최고와 견준 말: 넘었으면 '+n', 못 넘었으면 남은 수 */
export function bestGap(prev: number, reached: number): string {
  if (prev <= 0) return "첫 기록";
  if (reached > prev) return `지난 최고보다 +${reached - prev}`;
  return reached === prev ? "지난 최고와 같다" : `지난 최고 ${prev}까지 ${prev - reached} 남음`;
}

/** 이번 판에 처음 넘은 축하 스테이지 가운데 가장 큰 것 */
export const newMilestone = (prev: number, reached: number): number | null => [...MILESTONES].reverse().find((m) => prev < m && reached >= m) ?? null;

/** 이번 밤의 한 줄: 넘긴 스테이지 수로 어느 변주까지 갔는지 */
export function nightStory(reached: number): string {
  if (reached >= 50) return "별바다를 지나왔다";
  if (reached >= 40) return "분홍 새벽을 넘었다";
  if (reached >= 30) return "보라색 한밤을 넘었다";
  if (reached >= 20) return "깊은 밤을 걸었다";
  return reached > CAMPAIGN.length ? "끝없는 밤에 발을 들였다" : "밤이 시작될 때 멈췄다";
}

/** 아직 못 간 다음 변주와 거기까지 남은 스테이지. 다 넘었으면 null */
export function nextNight(reached: number): { name: string; left: number } | null {
  const n = NIGHTS.find((x) => reached < x.from);
  return n ? { name: n.name, left: n.from - reached } : null;
}

/** 캐릭터별 최고 밤 순위 (멀리 간 차례, 같으면 적힌 차례) */
export function nightRanks(save: SaveData): { id: string; best: number }[] {
  return Object.entries(save.characters)
    .map(([id, r]) => ({ id, best: r.endlessBest ?? 0 }))
    .filter((x) => x.best > 0)
    .sort((a, b) => b.best - a.best);
}
