import { describe, expect, it } from "vitest";
import { WEAPONS } from "../src/data/index.ts";
import { LOWER_IS_BETTER, weaponLevel } from "../src/weapons/weapons.ts";
import type { WeaponDef, WeaponLevel } from "../src/core/types.ts";

/**
 * 함정 선택지 막기: 어느 무기·갈래든 다음 레벨·진화에서 수치가 내려가지 않고,
 * 색 공 규칙에서 아무 일도 안 하는 값만 바뀌는 단계가 없어야 한다.
 */
const STEPS = [1, 2, 3, 4, 5, 6, 7, "evo"] as const;

/** 일부러 맞바꾼 단계: "무기 갈래 이전→다음 수치" → 이유 (총 효과는 커진다) */
const ALLOWED: Record<string, string> = {
  "shockwave B 3→4 cooldown": "두 번째 파동이 생긴다: 초당 파동 0.43 → 0.54",
  "shockwave B 5→6 cooldown": "반경 150 → 180(넓이 +44%), 피해 4 → 5",
  "shockwave B 6→7 cooldown": "세 번째 파동: 초당 파동 0.68 → 0.92",
  "kick B 3→4 cooldown": "피해 7 → 10, 힘 750 → 950: 초당 피해 7 → 9.1",
  "magnet_totem A 3→4 cooldown": "막대사탕 2개: 초당 설치 0.29 → 0.46",
  "lasso A 2→3 cooldown": "한 번에 2마리: 초당 0.5 → 0.77마리",
  "lasso B 2→3 cooldown": "한 번에 2마리: 초당 0.5 → 0.77마리",
  "lasso B 3→4 maxTargets": "한 마리를 세게 던지는 갈래: 초당 피해 2.3 → 2.8, 던진 적이 부딪친다",
  "paint_gun A 2→3 cooldown": "탄 2발: 초당 0.63 → 0.87발",
  "paint_gun B 2→3 cooldown": "탄 2발: 초당 0.63 → 0.87발",
  "paint_gun B 3→4 cooldown": "관통 2: 한 발이 3마리까지, 피해 5 → 7",
  "paint_gun B 3→4 projectiles": "관통 2: 한 발이 3마리까지, 피해 5 → 7 (초당 피해 4.3 → 8.5)",
  "whirlwind A 2→3 cooldown": "한 바퀴 3 → 4마리: 초당 5마리 그대로, 반경 80 → 95",
  "whirlwind A 3→4 cooldown": "칼날 2개, 한 바퀴 5마리: 초당 5 → 5.6마리",
  "whirlwind B 2→3 cooldown": "한 바퀴 3 → 4마리: 초당 5마리 그대로, 반경 80 → 95",
  "reflect_wall A 3→4 cooldown": "벽 2장: 벽 길이 × 유지 시간 비율 1.0 → 1.84",
  "break_shot A 3→4 minCushions": "2쿠션 이상만 쏘는 대신 3쿠션 보상 ×2",
  "firework_keg A 3→4 knock": "통 2개: 터지는 넓이 +60%",
  "firework_keg A 3→4 radius": "통 2개: 터지는 넓이 +60%",
  "firework_keg B 3→4 cooldown": "피해 5 → 8, 반경 145 → 200: 초당 피해 1.6 → 2.2",
  "firework_keg B 3→4 fuse": "큰 통은 도화선이 길다: 피해 5 → 8, 넓이 1.9배",
};

/** 색 공 규칙에서 읽지 않거나 아무 일도 안 하는 값 (예전 규칙용) */
const INERT = new Set(["samePop", "instantPop", "contactMatch", "popShock"]);
const INERT_BY_WEAPON: Record<string, string[]> = { whirlwind: ["knock", "damage", "flightMul"], paint_gun: ["knock"], hurdle: ["knock", "damage"] };

function at(d: WeaponDef, lv: (typeof STEPS)[number], branch: string): WeaponLevel {
  return weaponLevel(d, lv, typeof lv === "number" && lv < 4 ? null : branch);
}

function values(l: WeaponLevel): Record<string, number> {
  return { knock: l.knock, damage: l.damage, cooldown: l.cooldown, ...l.params };
}

/** 모든 무기 × 갈래 × 이웃한 두 단계 */
function steps(): { id: string; prev: Record<string, number>; next: Record<string, number> }[] {
  return Object.values(WEAPONS).flatMap((d) =>
    ["A", "B"].flatMap((b) => STEPS.slice(1).map((lv, i) => ({ id: `${d.id} ${b} ${STEPS[i]}→${lv}`, prev: values(at(d, STEPS[i]!, b)), next: values(at(d, lv, b)) }))),
  );
}

const better = (k: string, a: number, b: number): boolean => (LOWER_IS_BETTER.has(k) ? b < a : b > a);

describe("데이터: 함정 선택지가 없다", () => {
  it("다음 단계·진화에서 수치가 내려가지 않는다 (허용 목록 빼고)", () => {
    const drops = steps().flatMap(({ id, prev, next }) => Object.keys(prev).filter((k) => better(k, next[k] ?? 0, prev[k]!)).map((k) => `${id} ${k}`));
    expect(drops.filter((x) => !ALLOWED[x])).toEqual([]);
    // 허용 목록에 남아 있는 낡은 항목이 없다
    expect(Object.keys(ALLOWED).filter((x) => !drops.includes(x))).toEqual([]);
  });

  it("색 공 규칙에서 효과 없는 값만 바뀌는 단계가 없다", () => {
    const empty = steps().filter(({ id, prev, next }) => {
      const inert = new Set([...INERT, ...(INERT_BY_WEAPON[id.split(" ")[0]!] ?? [])]);
      return !Object.keys(next).some((k) => !inert.has(k) && (k in prev ? better(k, prev[k]!, next[k]!) : next[k]! > 0));
    });
    expect(empty.map((x) => x.id)).toEqual([]);
  });
});
