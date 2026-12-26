import combosJson from "../../data/combos.json" with { type: "json" };
import type { CharacterStats } from "../core/types.ts";

/** 무기 짝 효과: 두 무기를 함께 들면 작은 능력치 덤이 붙는다 (data/combos.json) */
export interface ComboDef {
  id: string;
  name: string;
  weapons: [string, string];
  desc: string;
  bonus: Partial<CharacterStats>;
}

export const COMBOS = combosJson as unknown as ComboDef[];

/** 가진 무기로 켜진 짝 */
export function activeCombos(weaponIds: readonly string[]): ComboDef[] {
  return COMBOS.filter((c) => c.weapons.every((w) => weaponIds.includes(w)));
}

/** 이 무기를 새로 얻으면 켜지는 짝 */
export function combosWith(weaponIds: readonly string[], newId: string): ComboDef[] {
  return activeCombos([...weaponIds, newId]).filter((c) => c.weapons.includes(newId));
}

export function combosOf(weaponId: string): ComboDef[] {
  return COMBOS.filter((c) => c.weapons.includes(weaponId));
}
