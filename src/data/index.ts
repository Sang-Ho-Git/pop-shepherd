import enemiesJson from "../../data/enemies.json" with { type: "json" };
import charactersJson from "../../data/characters.json" with { type: "json" };
import balanceJson from "../../data/balance.json" with { type: "json" };
import passivesJson from "../../data/passives.json" with { type: "json" };
import shopJson from "../../data/shop.json" with { type: "json" };
import metaJson from "../../data/meta_tree.json" with { type: "json" };
import stage01 from "../../data/stages/stage01.json" with { type: "json" };
import stage02 from "../../data/stages/stage02.json" with { type: "json" };
import stage03 from "../../data/stages/stage03.json" with { type: "json" };
import stage04 from "../../data/stages/stage04.json" with { type: "json" };
import stage05 from "../../data/stages/stage05.json" with { type: "json" };
import stage06 from "../../data/stages/stage06.json" with { type: "json" };
import stage07 from "../../data/stages/stage07.json" with { type: "json" };
import stage08 from "../../data/stages/stage08.json" with { type: "json" };
import stage09 from "../../data/stages/stage09.json" with { type: "json" };
import stage10 from "../../data/stages/stage10.json" with { type: "json" };
import stage11 from "../../data/stages/stage11.json" with { type: "json" };
import stage12 from "../../data/stages/stage12.json" with { type: "json" };
import stage13 from "../../data/stages/stage13.json" with { type: "json" };
import stage14 from "../../data/stages/stage14.json" with { type: "json" };
import stage15 from "../../data/stages/stage15.json" with { type: "json" };
import m1Proving from "../../data/stages/m1_proving.json" with { type: "json" };
import shockwave from "../../data/weapons/shockwave.json" with { type: "json" };
import kick from "../../data/weapons/kick.json" with { type: "json" };
import magnetTotem from "../../data/weapons/magnet_totem.json" with { type: "json" };
import lasso from "../../data/weapons/lasso.json" with { type: "json" };
import paintGun from "../../data/weapons/paint_gun.json" with { type: "json" };
import whirlwind from "../../data/weapons/whirlwind.json" with { type: "json" };
import reflectWall from "../../data/weapons/reflect_wall.json" with { type: "json" };
import hurdle from "../../data/weapons/hurdle.json" with { type: "json" };
import herdDog from "../../data/weapons/herd_dog.json" with { type: "json" };
import breakShot from "../../data/weapons/break_shot.json" with { type: "json" };
import colorPuddle from "../../data/weapons/color_puddle.json" with { type: "json" };
import frostBreath from "../../data/weapons/frost_breath.json" with { type: "json" };
import fireworkKeg from "../../data/weapons/firework_keg.json" with { type: "json" };
import fanWind from "../../data/weapons/fan_wind.json" with { type: "json" };
import sparkWire from "../../data/weapons/spark_wire.json" with { type: "json" };
import seedPot from "../../data/weapons/seed_pot.json" with { type: "json" };
import yoyo from "../../data/weapons/yoyo.json" with { type: "json" };
import starDust from "../../data/weapons/star_dust.json" with { type: "json" };
import swapHand from "../../data/weapons/swap_hand.json" with { type: "json" };
import cheekPouch from "../../data/weapons/cheek_pouch.json" with { type: "json" };
import echoHorn from "../../data/weapons/echo_horn.json" with { type: "json" };
import piggyBank from "../../data/weapons/piggy_bank.json" with { type: "json" };
import bubbleArmor from "../../data/weapons/bubble_armor.json" with { type: "json" };
import type { CharacterDef, EnemyDef, PassiveDef, StageDef, WeaponDef, WeaponLevel } from "../core/types.ts";

/** data/ 아래 JSON을 타입이 붙은 정의로 묶는다. 값 검증은 tests/data.test.ts가 한다. */
export const ENEMIES = enemiesJson as Record<string, EnemyDef>;
export const CHARACTERS = charactersJson as Record<string, CharacterDef>;
export const PASSIVES = passivesJson as Record<string, PassiveDef>;
/** 캠페인 순서 */
export const CAMPAIGN = Array.from({ length: 15 }, (_, i) => `stage${String(i + 1).padStart(2, "0")}`);
export const STAGES: Record<string, StageDef> = {
  stage01: stage01 as StageDef,
  stage02: stage02 as StageDef,
  stage03: stage03 as StageDef,
  stage04: stage04 as StageDef,
  stage05: stage05 as StageDef,
  stage06: stage06 as StageDef,
  stage07: stage07 as StageDef,
  stage08: stage08 as StageDef,
  stage09: stage09 as StageDef,
  stage10: stage10 as StageDef,
  stage11: stage11 as StageDef,
  stage12: stage12 as StageDef,
  stage13: stage13 as StageDef,
  stage14: stage14 as StageDef,
  stage15: stage15 as StageDef,
  m1_proving: m1Proving as StageDef,
};
export const WEAPONS: Record<string, WeaponDef> = Object.fromEntries(
  [shockwave, kick, magnetTotem, lasso, paintGun, whirlwind, reflectWall, hurdle, herdDog, breakShot, colorPuddle, frostBreath, fireworkKeg, fanWind, sparkWire, seedPot, yoyo, starDust, swapHand, cheekPouch, echoHorn, piggyBank, bubbleArmor].map((w) => [w.id, w as unknown as WeaponDef]),
);

export interface Balance {
  normalizer: number;
  tolerance: number;
  targetLp: Record<string, number>;
  /** 스테이지별 접촉 피해 배율 계획 (CAMPAIGN 순서) */
  stageContactMul: { values: number[] };
}
export const BALANCE = balanceJson as Balance;

export type ShopKind = "weaponUp" | "newWeapon" | "passiveUp" | "newPassive" | "heal" | "vigor";
export interface ShopDef {
  goldPerPop: number;
  fillerGold: number;
  slots: number;
  rerollCost: number;
  /** 한 번 살 때마다 모든 가격이 이만큼 (복리로) 오른다 */
  inflation: number;
  healFrac: number;
  /** 방울막 덧대기 한 번에 오르는 최대 체력 */
  vigorHp: number;
  prices: Record<ShopKind, number>;
}
export const SHOP = shopJson as ShopDef;

export interface MetaEffect {
  max_hp_pct?: number;
  armor?: number;
  revive?: number;
  knock_power?: number;
  cooldown?: number;
  startWeaponLevel?: number;
  gold_find?: number;
  freeRerolls?: number;
  shopSlots?: number;
  move_speed?: number;
  pickup?: number;
  regen?: number;
  chain_radius?: number;
  aim_assist?: number;
  area?: number;
  luck?: number;
  /** 회복 드롭 확률 증가 */
  heal_find?: number;
  /** 무지개 젤리가 섞여 나올 확률 */
  rainbow?: number;
  /** 런 시작 골드 */
  startGold?: number;
  /** 색 공 쿨다운 감소 비율 */
  ballCooldown?: number;
  /** 쿠션 보너스 배율 증가 (0.25 = 쿠션 보너스 ×1.25) */
  cushionBonus?: number;
  /** 접촉 피해 감소 비율 (0.15 = 15% 덜 아프다, 무기의 guard와 곱해진다) */
  contactCut?: number;
}
export interface MetaNode {
  id: string;
  branch: string;
  /** 이 캐릭터들만 살 수 있는 전용 노드 (없으면 모든 캐릭터의 공통 노드) */
  chars?: string[];
  name: string;
  maxLevel: number;
  costs: number[];
  requires?: Record<string, number>;
  effect: MetaEffect;
  note: string;
}
export interface MetaTree {
  /**
   * 런이 끝나고 받는 코인 (11/25 식): 스테이지 i 클리어 = perStage + stageSquare × i²,
   * 완주 winBonus, 터뜨린 적 × perPoppedEnemy, 남은 골드 × perGold × (클리어 스테이지 ÷ 전체)^goldDepthPow.
   * 일찍 끝난 런은 적게, 깊이 간 런은 많이 받는다.
   */
  coins: {
    perStage: number;
    stageSquare?: number;
    winBonus?: number;
    perPoppedEnemy: number;
    /** 런이 끝날 때 남은 골드 1당 코인 (깊이 배율 전) */
    perGold?: number;
    /** 남은 골드 몫에 곱하는 (클리어 ÷ 전체 스테이지)의 지수 (0이면 깊이와 무관) */
    goldDepthPow?: number;
  };
  /** 다른 캐릭터가 이미 산 공통 노드 레벨의 할인율 (0.4 = 40% 싸게) */
  shareDiscount?: number;
  nodes: MetaNode[];
}
export const META = metaJson as MetaTree;

/**
 * 발사력 점수 (밸런스 시트와 같은 식):
 * LP = (날리는 힘 + 보조 가치) × 타격 수 × 조준 계수 ÷ 쿨다운 ÷ 정규화 상수
 */
export function lp(level: WeaponLevel, targets: number = level.targets): number {
  return ((level.knock + level.support) * targets * level.aim) / level.cooldown / BALANCE.normalizer;
}

export function targetLp(level: WeaponLevel): number {
  const t = BALANCE.targetLp[String(level.lv)];
  if (t === undefined) throw new Error(`목표 LP 없음: Lv${level.lv}`);
  return t;
}

export function character(id: string): CharacterDef {
  const c = CHARACTERS[id];
  if (!c) throw new Error(`알 수 없는 캐릭터: ${id}`);
  return c;
}

export function weapon(id: string): WeaponDef {
  const w = WEAPONS[id];
  if (!w) throw new Error(`알 수 없는 무기: ${id}`);
  return w;
}

export function stage(id: string): StageDef {
  const s = STAGES[id];
  if (!s) throw new Error(`알 수 없는 스테이지: ${id}`);
  return s;
}

/**
 * 이 캐릭터가 얻을 수 있는 무기인가 (11/30 캐릭터 전용 무기 + 무기 풀 제한).
 * 전용 무기(def.chars)는 그 캐릭터만, 그 밖에는 캐릭터의 무기 풀(weaponPool)에 들어 있는 것만. 풀이 없는 캐릭터(시험용)는 제한이 없다.
 */
export function weaponAllowed(characterId: string | undefined, def: WeaponDef): boolean {
  if (def.chars && (!characterId || !def.chars.includes(characterId))) return false;
  const pool = characterId ? CHARACTERS[characterId]?.weaponPool : undefined;
  return !pool || pool.includes(def.id);
}

/** 이 캐릭터가 카드로 얻을 수 있는 패시브인가 (전용 패시브는 그 캐릭터만) */
export function passiveAllowed(characterId: string | undefined, def: PassiveDef): boolean {
  return !def.chars || (!!characterId && def.chars.includes(characterId));
}
