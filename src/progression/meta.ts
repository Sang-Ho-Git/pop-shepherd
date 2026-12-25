import type { CharacterDef } from "../core/types.ts";
import { CAMPAIGN, META } from "../data/index.ts";
import type { MetaNode } from "../data/index.ts";

/**
 * 2.3 영구 강화 트리 (런 밖). 캐릭터마다 트리를 따로 갖는다 (11/24): 노드 id → 산 레벨.
 * 1단계 노드는 바로, 2단계는 1단계 3레벨, 가지 끝은 2단계를 다 채워야 열린다 (data/meta_tree.json의 requires).
 * 공통 노드는 모든 캐릭터가, 전용 노드(chars)는 그 캐릭터만 산다. 코인 지갑은 공용 (src/progression/save.ts).
 */
export type MetaProfile = Record<string, number>;
/** 캐릭터 id → 그 캐릭터의 트리 */
export type MetaBook = Record<string, MetaProfile>;

/** 런 시작 때 적용되는 특수 효과 */
export interface MetaSpecials {
  revives: number;
  startWeaponLevel: number;
  freeRerolls: number;
  shopSlots: number;
  startGold: number;
  ballCooldownCut: number;
  cushionBonusUp: number;
  /** 접촉 피해 감소 비율 (통통·살랑 전용 첫 칸) */
  contactCut: number;
}

export function metaNode(id: string): MetaNode {
  const n = META.nodes.find((x) => x.id === id);
  if (!n) throw new Error(`알 수 없는 영구 강화: ${id}`);
  return n;
}

/** 캐릭터가 살 수 있는 노드인지 (공통 노드이거나 그 캐릭터 전용) */
export function nodeForCharacter(n: MetaNode, characterId: string): boolean {
  return !n.chars || n.chars.includes(characterId);
}

/** 캐릭터의 트리 (공통 + 전용, 데이터 순서) */
export function nodesFor(characterId: string): MetaNode[] {
  return META.nodes.filter((n) => nodeForCharacter(n, characterId));
}

/** 다음 레벨 정가 (다 찼으면 null) */
export function nextCost(profile: MetaProfile, id: string): number | null {
  const n = metaNode(id);
  const lv = profile[id] ?? 0;
  return lv >= n.maxLevel ? null : (n.costs[lv] as number);
}

/** 다른 캐릭터들이 이 노드를 가장 높이 산 레벨 (공유 할인 판정) */
export function sharedLevel(book: MetaBook, characterId: string, id: string): number {
  let best = 0;
  for (const [c, p] of Object.entries(book)) if (c !== characterId) best = Math.max(best, p[id] ?? 0);
  return best;
}

/**
 * 캐릭터가 다음 레벨을 살 때 실제 값 (다 찼으면 null).
 * 공통 노드는 다른 캐릭터가 이미 그 레벨까지 샀으면 shareDiscount만큼 싸다 (익힌 기술을 다시 배우는 값).
 */
export function costFor(book: MetaBook, characterId: string, id: string): { cost: number; shared: boolean } | null {
  const profile = book[characterId] ?? {};
  const full = nextCost(profile, id);
  if (full === null) return null;
  const lv = profile[id] ?? 0;
  const shared = !metaNode(id).chars && sharedLevel(book, characterId, id) > lv;
  return { cost: shared ? Math.round(full * (1 - (META.shareDiscount ?? 0))) : full, shared };
}

export function isUnlocked(profile: MetaProfile, id: string): boolean {
  const req = metaNode(id).requires ?? {};
  return Object.entries(req).every(([r, lv]) => (profile[r] ?? 0) >= lv);
}

export function canBuyNode(profile: MetaProfile, id: string, coins: number, cost = nextCost(profile, id)): boolean {
  return cost !== null && cost <= coins && isUnlocked(profile, id);
}

export function buyNode(profile: MetaProfile, id: string): MetaProfile {
  if (!isUnlocked(profile, id)) throw new Error(`${id}: 아직 잠김`);
  if (nextCost(profile, id) === null) throw new Error(`${id}: 이미 최대`);
  return { ...profile, [id]: (profile[id] ?? 0) + 1 };
}

/** 한 캐릭터의 트리를 전부 채우는 정가 (할인 없이) */
export function totalTreeCost(characterId: string): number {
  return nodesFor(characterId).reduce((a, n) => a + n.costs.reduce((x, y) => x + y, 0), 0);
}

/** 프로필이 규칙(최대 레벨, 선행 조건, 캐릭터 전용)을 지키는지 */
export function validateProfile(profile: MetaProfile, characterId?: string): void {
  for (const [id, lv] of Object.entries(profile)) {
    const n = metaNode(id);
    if (lv < 0 || lv > n.maxLevel) throw new Error(`${id}: 레벨 ${lv}`);
    if (lv > 0 && !isUnlocked(profile, id)) throw new Error(`${id}: 선행 조건 미달`);
    if (lv > 0 && characterId !== undefined && !nodeForCharacter(n, characterId)) throw new Error(`${id}: ${characterId} 전용 노드가 아님`);
  }
}

/** 캐릭터 능력치에 영구 강화를 더한 사본과 특수 효과 */
export function applyMeta(ch: CharacterDef, profile: MetaProfile): { character: CharacterDef; specials: MetaSpecials } {
  validateProfile(profile, ch.id);
  const s = { ...ch.stats };
  const sp: MetaSpecials = { revives: 0, startWeaponLevel: 1, freeRerolls: 0, shopSlots: 0, startGold: 0, ballCooldownCut: 0, cushionBonusUp: 0, contactCut: 0 };
  for (const [id, lv] of Object.entries(profile)) {
    if (lv <= 0) continue;
    const e = metaNode(id).effect;
    if (e.max_hp_pct) s.max_hp = Math.round(s.max_hp * (1 + e.max_hp_pct * lv));
    if (e.armor) s.armor += e.armor * lv;
    if (e.knock_power) s.knock_power += e.knock_power * lv;
    if (e.cooldown) s.cooldown += e.cooldown * lv;
    if (e.gold_find) s.gold_find += e.gold_find * lv;
    if (e.revive) sp.revives += e.revive * lv;
    if (e.startWeaponLevel) sp.startWeaponLevel += e.startWeaponLevel * lv;
    if (e.freeRerolls) sp.freeRerolls += e.freeRerolls * lv;
    if (e.shopSlots) sp.shopSlots += e.shopSlots * lv;
    if (e.move_speed) s.move_speed += e.move_speed * lv;
    if (e.pickup) s.pickup += e.pickup * lv;
    if (e.regen) s.regen += e.regen * lv;
    if (e.chain_radius) s.chain_radius += e.chain_radius * lv;
    if (e.aim_assist) s.aim_assist += e.aim_assist * lv;
    if (e.area) s.area += e.area * lv;
    if (e.luck) s.luck += e.luck * lv;
    if (e.heal_find) s.heal_find += e.heal_find * lv;
    if (e.rainbow) s.rainbow += e.rainbow * lv;
    if (e.startGold) sp.startGold += e.startGold * lv;
    if (e.ballCooldown) sp.ballCooldownCut += e.ballCooldown * lv;
    if (e.contactCut) sp.contactCut += e.contactCut * lv;
    if (e.cushionBonus) sp.cushionBonusUp += e.cushionBonus * lv;
  }
  return { character: { ...ch, stats: s }, specials: sp };
}

/** 런이 끝나고 받는 코인과 그 내역 */
export interface RunCoins {
  /** 클리어한 스테이지 보상 (뒤 스테이지일수록 크다) */
  fromStages: number;
  /** 완주 보너스 */
  fromWin: number;
  /** 터뜨린 적 몫 */
  fromPops: number;
  /** 스테이지·완주·적 몫 합 */
  base: number;
  /** 런이 끝날 때 남은 인게임 골드에서 온 몫 (완주·실패 모두, 깊이 간 만큼 비율이 오른다) */
  fromGold: number;
  total: number;
}

/** 스테이지 i(1부터)를 클리어하면 받는 코인 (반올림 전) */
export function stageCoins(i: number): number {
  return META.coins.perStage + (META.coins.stageSquare ?? 0) * i * i;
}

/**
 * 런 코인 (11/25 식): 일찍 끝난 런은 적게, 깊이 간 런·완주·남은 골드를 많이.
 * @param totalStages 캠페인 스테이지 수 (완주·깊이 판정)
 */
export function runCoins(stagesCleared: number, poppedEnemies: number, goldLeft = 0, totalStages = CAMPAIGN.length): RunCoins {
  const c = META.coins;
  const n = Math.max(0, Math.floor(stagesCleared));
  let st = 0;
  for (let i = 1; i <= n; i++) st += stageCoins(i);
  const fromStages = Math.round(st);
  const fromWin = n >= totalStages ? (c.winBonus ?? 0) : 0;
  const fromPops = Math.round((c.perPoppedEnemy ?? 0) * Math.max(0, poppedEnemies));
  const depth = totalStages > 0 ? Math.min(1, n / totalStages) : 1;
  const fromGold = Math.floor(Math.max(0, goldLeft) * (c.perGold ?? 0) * Math.pow(depth, c.goldDepthPow ?? 0));
  const base = fromStages + fromWin + fromPops;
  return { fromStages, fromWin, fromPops, base, fromGold, total: base + fromGold };
}

/** 런이 끝나고 받는 코인 (남은 골드 몫 포함) */
export function coinsForRun(stagesCleared: number, poppedEnemies: number, goldLeft = 0, totalStages = CAMPAIGN.length): number {
  return runCoins(stagesCleared, poppedEnemies, goldLeft, totalStages).total;
}

/**
 * 시뮬용: 코인 c개를 한 캐릭터 트리에 쓴 프로필. 살 수 있는 노드 중 가장 싼 것부터 산다
 * (같으면 데이터 순서: 생존 → 화력 → 솜씨 → 경제 → 전용). 다른 캐릭터 트리가 없다고 본다 (할인 없음).
 */
export function profileForCoins(coins: number, characterId: string): MetaProfile {
  let profile: MetaProfile = {};
  let left = coins;
  for (;;) {
    const options = nodesFor(characterId)
      .filter((n) => canBuyNode(profile, n.id, left))
      .map((n) => ({ id: n.id, cost: nextCost(profile, n.id) as number }))
      .sort((a, b) => a.cost - b.cost);
    const pick = options[0];
    if (!pick) return profile;
    profile = buyNode(profile, pick.id);
    left -= pick.cost;
  }
}
