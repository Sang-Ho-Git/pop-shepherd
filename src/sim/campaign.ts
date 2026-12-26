import { forkAfter, forkGame, forkStage, takeFork } from "../progression/fork.ts";
import type { ForkId, ForkState } from "../progression/fork.ts";
import { prankCoinMul, prankGame, prankStage } from "../progression/pranks.ts";
import type { PrankId } from "../progression/pranks.ts";
import { createGame, step } from "../core/game.ts";
import { Rng } from "../core/rng.ts";
import { RULES } from "../core/rules.ts";
import type { CharacterDef, Game, SurgeStat, Input } from "../core/types.ts";
import { applyMeta, runCoins } from "../progression/meta.ts";
import type { MetaProfile, MetaSpecials } from "../progression/meta.ts";
import { botShop } from "../progression/shop.ts";
import { settleChests } from "../progression/chest.ts";
import { CAMPAIGN, character, ENEMIES, stage, weapon } from "../data/index.ts";
import { recomputeStats } from "../progression/passives.ts";
import { makeWeapon } from "../weapons/weapons.ts";
import { hardStage } from "../progression/hard.ts";
import { stageExtras } from "../progression/unlocks.ts";
import { rollIncident } from "../combat/incidents.ts";
import { endlessCoins, endlessStage } from "../progression/endless.ts";
import { botInput } from "./bot.ts";

/** 스테이지 사이에 이어지는 성장 상태 */
export interface Carry {
  level: number;
  /** 누적 경험치 */
  xp: number;
  hp: number;
  passives: Record<string, number>;
  weapons: { id: string; lv: number | "evo"; branch: string | null }[];
  gold: number;
  purchases: number;
  revives: number;
  /** 상점에서 올린 최대 체력 (예전 기록에는 없다) */
  bonusHp?: number;
  /** 한계 돌파 횟수 (예전 기록에는 없다) */
  surge?: Partial<Record<SurgeStat, number>>;
}

export interface StageResult {
  stage: string;
  /** 회오리 칼날에 지워진 적 (색 공 규칙, 점수 없음) */
  cleared: boolean;
  survived: number;
  /** 시작 / 끝 체력 비율 */
  hpStart: number;
  hpEnd: number;
  /** 스테이지 중 최저 체력 비율 */
  hpMin: number;
  levelStart: number;
  levelEnd: number;
  xpGained: number;
  pops: number;
  avgChain: number;
  /** 가장 긴 연쇄 (단계 수) */
  maxChain: number;
  alivePeak: number;
  weapons: string;
  passives: string;
  /** 스테이지에서 터뜨린 적 수 */
  popped: number;
  /** 쿠션을 거쳐 터뜨린 팝 수, 그중 3쿠션 이상 (색 공 규칙에서만 센다) */
  cushionPops: number;
  threeCushions: number;
  /** 해금 과제용 기록 (unlocks.ts stageExtras) */
  extras: ReturnType<typeof stageExtras>;
  /** 스테이지가 끝났을 때 골드, 이 스테이지에서 번 골드 */
  gold: number;
  goldEarned: number;
  /** 이어진 정비 상점에서 산 것, 진화한 무기 */
  bought: string[];
  evolved: string[];
  /** 부활을 썼는지 */
  revived: boolean;
  /** 엘리트: 나온 수, 쓰러뜨린 수 */
  elitesSpawned: number;
  elitesKilled: number;
  /** 보스를 쓰러뜨리는 데 걸린 시간 (s, 등장부터). 보스가 없거나 못 잡았으면 null */
  bossTime: number | null;
  chests: number;
  /** 받은 접촉 피해, 그중 엘리트·보스 몫 */
  damageTaken: number;
  damageFromSpecial: number;
  evolutions: number;
  /** 스테이지가 끝났을 때 남은 보스 체력 비율 (보스가 없으면 null) */
  bossHpLeft: number | null;
  /** 엘리트·보스가 팝으로 입은 피해, 그런 팝 수 */
  specialDamage: number;
  specialHits: number;
  /** 보스가 입은 피해의 출처 (약점 직격·곁의 팝·그로기 중) */
  bossDmg: { weak: number; pop: number; groggy: number };
  /** 떨어진 골드 중 주운 비율 */
  goldPickRate: number;
  /** 처치형 스테이지가 시간 제한에 걸렸는지 */
  timedOut: boolean;
}

export interface CampaignReport {
  seed: number;
  character: string;
  /** 클리어한 스테이지 수 (0~10) */
  reached: number;
  won: boolean;
  stages: StageResult[];
  /** 런이 끝나고 받는 영구 강화 코인 (남은 골드 몫 포함) */
  coins: number;
  /** 런이 끝날 때 남은 골드와 그중 코인으로 바뀐 몫 */
  goldLeft: number;
  coinsFromGold: number;
  /** 런 전체 기록 (해금 조건 판정용, 세이브의 RunResult와 같은 이름) */
  poppedEnemies: number;
  cushionPops: number;
  threeCushions: number;
  maxChain: number;
  bombPops: number;
  bigPops: number;
  longChains: number;
  cherries: number;
  cleanStages: number;
}

export interface CampaignOptions {
  /** 잠긴 무기 id (해금 전 상태로 돌려 보기) */
  lockedWeapons?: string[];
  /** 하드 모드 */
  hard?: boolean;
  /** 오늘의 장난 */
  pranks?: PrankId[];
  /** 장난 세기를 덜어 낸다 (오늘의 도전) */
  prankScale?: number;
  /** 이미 적용한 영구 강화 (오늘의 도전의 표준 상태). meta 대신 쓴다 */
  applied?: { character: CharacterDef; specials: MetaSpecials };
  /** 영구 강화 (기본: 없음) */
  meta?: MetaProfile;
  /** 정비 상점을 쓰는지 (기본 true) */
  shop?: boolean;
  /** 색 공 규칙 (실험) */
  ballMode?: boolean;
  /** 갈림길마다 고를 길 (없으면 갈림길 없음) */
  fork?: ForkId;
  /** 끝없는 밤 (stages는 무시하고 죽을 때까지, maxStage까지) */
  endless?: boolean;
  maxStage?: number;
  /** 스테이지 사이마다 다음 스테이지로 넘길 상태를 알려 준다 (시험 진입로용 빌드 만들기) */
  onCarry?: (nextIndex: number, carry: Carry) => void;
  /** 입력을 바꿔 돌려 보기 (측정용, 기본은 봇) */
  input?: (g: Game) => Input;
}

/** 캐릭터의 시작 무기. 동작이 아직 없는 무기(올가미·물감총)는 킥으로 대신한다. */
export function startWeapon(characterId: string): string {
  const id = character(characterId).startWeapon;
  return weapon(id).implemented ? id : "kick";
}

/** 성장 상태를 이어 받아 스테이지 하나를 만든다. 끝없는 밤이면 extra.endless에 판 시드를 넣는다 */
export function startStage(
  seed: number,
  characterId: string,
  stageId: string,
  carry: Carry | null,
  meta: { character: CharacterDef; specials: MetaSpecials } | null = null,
  /** 화면용: 레벨업·상자 선택을 사람에게 맡긴다 */
  manual = false,
  /** 색 공 규칙 (실험) */
  ballMode = false,
  /** 잠긴 무기(해금 전), 하드 모드 */
  extra: { lockedWeapons?: string[]; hard?: boolean; /** false면 방울 나라 소식을 끈다 */ news?: boolean; /** 갈림길에서 고른 길 */ fork?: ForkState; /** 도전 카드 배율 */ dare?: { hpMul?: number; contactMul?: number }; endless?: { seed: number }; /** 오늘의 장난 */ pranks?: PrankId[]; /** 장난 세기를 덜어 낸다 (오늘의 도전) */ prankScale?: number } = {},
): Game {
  const startLv = meta?.specials.startWeaponLevel ?? 1;
  const n = Number(/\d+$/.exec(stageId)?.[0] ?? 0);
  const index = extra.endless ? n - 1 : CAMPAIGN.indexOf(stageId);
  const def = extra.endless ? endlessStage(n, extra.endless.seed) : stage(stageId);
  const base = extra.hard && !extra.endless ? hardStage(def, index, characterId) : def;
  const dared = extra.dare ? { ...base, enemyHpMul: base.enemyHpMul * (extra.dare.hpMul ?? 1), contactMul: (base.contactMul ?? 1) * (extra.dare.contactMul ?? 1) } : base;
  const pranks = extra.endless ? [] : (extra.pranks ?? []);
  const fork = extra.fork && index < extra.fork.until ? extra.fork.id : "pass";
  const st0 = forkStage(prankStage(dared, pranks, extra.prankScale), fork);
  const g = createGame({
    seed,
    character: meta?.character ?? character(characterId),
    enemyDefs: ENEMIES,
    stage: st0,
    lockedWeapons: extra.lockedWeapons,
    weapons: (carry?.weapons ?? [{ id: startWeapon(characterId), lv: startLv, branch: null }]).map((w) => makeWeapon(weapon(w.id), w.lv, w.branch)),
    leveling: true,
    manualChoices: manual,
    ballMode,
  });
  prankGame(g, pranks, extra.prankScale);
  forkGame(g, fork);
  if (carry) {
    g.player.level = carry.level;
    g.player.passives = { ...carry.passives };
    g.stats.xp = carry.xp;
    g.player.bonusHp = carry.bonusHp ?? 0;
    g.player.surge = { ...(carry.surge ?? {}) };
    recomputeStats(g);
    g.player.hp = Math.min(g.player.maxHp, carry.hp);
    g.player.gold = carry.gold;
    g.player.purchases = carry.purchases;
    g.player.revives = carry.revives;
  } else {
    // 첫 스테이지: 장난이 최대 체력을 바꾸면 여기서 다시 계산한다
    if (g.hpMul || g.bare || g.noRegen) {
      recomputeStats(g);
      g.player.hp = g.player.maxHp;
    }
    // 맨몸의 밤은 부활도 없다. 덜어 낸 장난(오늘의 도전)은 덤으로 받은 부활을 살려 둔다
    g.player.revives = g.bare && (extra.prankScale ?? 1) === 1 ? 0 : (meta?.specials.revives ?? 0);
    g.player.gold = meta?.specials.startGold ?? 0;
  }
  // 방울 나라 소식: 시드로 정한다 (같은 시드면 같은 소식). 첫 스테이지와 보스 스테이지에는 없다.
  if (extra.news !== false && index >= 1 && def.clear !== "boss") {
    const r = new Rng(seed * 31 + 17);
    const ids = Object.keys(RULES.news.list);
    if (r.next() < RULES.news.chance) {
      g.news = r.pick(ids);
      g.player.stageBuff = { ...RULES.news.list[g.news] };
      const hp = g.player.hp;
      recomputeStats(g);
      g.player.hp = Math.min(g.player.maxHp, hp);
    }
  }
  // 작은 사건: 소식이 없는 스테이지에서만 (한 번에 하나)
  if (!g.news) g.incident = rollIncident(seed, n, def);
  // 당구 가지 효과는 스테이지마다 다시 건다 (런 상태가 아니라 영구 강화)
  g.player.ballCooldownCut = meta?.specials.ballCooldownCut ?? 0;
  g.player.cushionBonusUp = meta?.specials.cushionBonusUp ?? 0;
  g.player.contactCut = Math.max(character(characterId).contactCut ?? 0, meta?.specials.contactCut ?? 0);
  return g;
}

export function carryOf(g: Game): Carry {
  return {
    level: g.player.level,
    xp: g.stats.xp,
    hp: g.player.hp,
    passives: { ...g.player.passives },
    weapons: g.weapons.map((w) => ({ id: w.def.id, lv: w.level.lv, branch: w.level.branch })),
    gold: g.player.gold,
    purchases: g.player.purchases,
    revives: g.player.revives,
    bonusHp: g.player.bonusHp,
    surge: { ...g.player.surge },
  };
}

/** 봇으로 스테이지 1부터 10까지 이어서 돌린다. 죽으면 거기서 끝. */
export function runCampaign(seed: number, characterId: string, stages: string[] = CAMPAIGN, opts: CampaignOptions = {}): CampaignReport {
  const out: StageResult[] = [];
  let carry: Carry | null = null;
  const meta = opts.applied ?? (opts.meta ? applyMeta(character(characterId), opts.meta) : null);
  let forked: ForkState | undefined;
  const list = opts.endless ? Array.from({ length: opts.maxStage ?? 60 }, (_, i) => `stage${String(i + 1).padStart(2, "0")}`) : stages;
  for (const [i, id] of list.entries()) {
    const g = startStage(seed * 100 + i, characterId, id, carry, meta, false, opts.ballMode ?? false, { lockedWeapons: opts.lockedWeapons, hard: opts.hard, endless: opts.endless ? { seed } : undefined, pranks: opts.pranks, prankScale: opts.prankScale, fork: forked });
    const goldStart = g.player.gold;
    const revivesStart = g.player.revives;
    const hpStart = g.player.hp / g.player.maxHp;
    const levelStart = g.player.level;
    const xpStart = g.stats.xp;
    let hpMin = hpStart;
    const survive = (g.stage!.clear ?? "survive") === "survive";
    const limit = survive ? g.stage!.duration + RULES.stage.wrapUpSeconds : RULES.boss.hardLimit;
    const ticks = Math.round(limit * RULES.tickHz) + 2;
    for (let t = 0; t < ticks && (g.phase === "play" || g.phase === "wrapup"); t++) {
      step(g, (opts.input ?? botInput)(g));
      hpMin = Math.min(hpMin, g.player.hp / g.player.maxHp);
    }
    // 모아 둔 상자는 스테이지가 끝난 뒤 정비 상점 앞에서 연다 (+ 정비 상점의 진화 상자). 죽거나 시간 초과면 미개봉 상자는 사라진다.
    const chestEvolved = g.phase === "cleared" ? settleChests(g) : [];
    const s = g.stats;
    out.push({
      stage: id,
      cleared: g.phase === "cleared",
      survived: g.time,
      hpStart,
      hpEnd: Math.max(0, g.player.hp) / g.player.maxHp,
      hpMin: Math.max(0, hpMin),
      levelStart,
      levelEnd: g.player.level,
      xpGained: s.xp - xpStart,
      pops: s.pops,
      avgChain: s.rootPops > 0 ? s.pops / s.rootPops : 0,
      maxChain: s.maxChain,
      alivePeak: s.alivePeak,
      weapons: g.weapons.map((w) => `${w.def.id}${w.level.lv}${w.level.branch ?? ""}`).join(" "),
      passives: Object.entries(g.player.passives).map(([k, v]) => `${k}${v}`).join(" "),
      popped: s.poppedEnemies,
      cushionPops: s.cushionPops,
      threeCushions: s.threeCushions,
      extras: stageExtras(s, g.phase === "cleared"),
      gold: g.player.gold,
      goldEarned: g.player.gold - goldStart,
      bought: [],
      evolved: chestEvolved,
      revived: g.player.revives < revivesStart,
      elitesSpawned: s.elitesSpawned,
      elitesKilled: s.elitesKilled,
      bossTime: s.bossKilled > 0 && g.stage!.boss ? s.bossKilledAt - g.stage!.boss.at : null,
      chests: s.chestsOpened,
      damageTaken: s.damageTaken,
      damageFromSpecial: s.damageFromSpecial,
      evolutions: s.evolutions,
      bossHpLeft: (() => {
        if (!g.stage!.boss) return null;
        if (s.bossKilled > 0) return 0;
        const b = g.enemies.find((e) => e.rank === "boss");
        return b ? b.hp / b.maxHp : 1;
      })(),
      specialDamage: s.specialDamage,
      specialHits: s.specialHits,
      bossDmg: { weak: s.bossDmgWeak, pop: s.bossDmgPop, groggy: s.bossDmgGroggy },
      goldPickRate: s.goldDropped > 0 ? s.goldPicked / s.goldDropped : 1,
      timedOut: !g.player.dead && g.phase !== "cleared",
    });
    if (g.phase !== "cleared") break;
    // 스테이지 사이: 최대 체력의 일부를 회복한 뒤 정비 상점
    g.player.hp = Math.min(g.player.maxHp, g.player.hp + g.player.maxHp * RULES.stage.betweenHeal);
    if (opts.shop !== false && i < list.length - 1) {
      const res = botShop(g, meta ? { extraSlots: meta.specials.shopSlots, freeRerolls: meta.specials.freeRerolls } : {});
      const last = out[out.length - 1] as StageResult;
      last.bought = res.bought;
      last.evolved = [...chestEvolved, ...res.evolved];
    }
    // 갈림길: 측정에서는 늘 같은 길을 고른다
    if (opts.fork && !opts.endless && forkAfter(i)) {
      takeFork(g, opts.fork);
      forked = { id: opts.fork, until: i + 1 + RULES.fork.stages };
    }
    carry = carryOf(g);
    opts.onCarry?.(i + 1, carry);
  }
  const reached = out.filter((r) => r.cleared).length;
  const poppedEnemies = out.reduce((a, r) => a + r.popped, 0);
  // 런이 끝날 때(완주·실패 모두) 남은 골드: 마지막으로 돌린 스테이지가 끝난 순간의 골드
  const goldLeft = out[out.length - 1]?.gold ?? 0;
  const normal = runCoins(reached, poppedEnemies, goldLeft, list.length);
  const c0 = opts.endless ? { total: endlessCoins(reached, poppedEnemies, goldLeft).total, fromGold: 0 } : normal;
  const c = { ...c0, total: Math.round(c0.total * prankCoinMul(opts.endless ? [] : (opts.pranks ?? []))) };
  return {
    seed,
    character: characterId,
    reached,
    won: !opts.endless && reached === stages.length,
    stages: out,
    coins: c.total,
    goldLeft,
    coinsFromGold: c.fromGold,
    poppedEnemies,
    cushionPops: out.reduce((a, r) => a + r.cushionPops, 0),
    threeCushions: out.reduce((a, r) => a + r.threeCushions, 0),
    bombPops: out.reduce((a, r) => a + r.extras.bombPops, 0),
    bigPops: out.reduce((a, r) => a + r.extras.bigPops, 0),
    longChains: out.reduce((a, r) => a + r.extras.longChains, 0),
    cherries: out.reduce((a, r) => a + r.extras.cherries, 0),
    cleanStages: out.reduce((a, r) => a + r.extras.cleanStages, 0),
    maxChain: out.reduce((a, r) => Math.max(a, r.maxChain), 0),
  };
}
