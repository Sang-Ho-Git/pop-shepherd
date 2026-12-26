import type { Game } from "../core/types.ts";

/** 팝 하나가 났을 때 무기가 모으는 것: 저금통은 터뜨린 방울 수를 저금한다 */
export function chargeOnPop(g: Game, size: number): void {
  for (const w of g.weapons) {
    const need = w.level.params.need;
    if (w.level.params.bankpop && need !== undefined) w.charge = Math.min(need, (w.charge ?? 0) + size);
  }
}
