import type { Game } from "../core/types.ts";

/** 팝 하나가 났을 때 무기가 모으는 것: 저금통은 터뜨린 방울 수를 저금하고, 방울 갑옷은 연쇄(depth 1 이상) 팝이 per번 모이면 한 겹이 는다 */
export function chargeOnPop(g: Game, size: number, depth: number): void {
  for (const w of g.weapons) {
    const need = w.level.params.need;
    if (w.level.params.bankpop && need !== undefined) w.charge = Math.min(need, (w.charge ?? 0) + size);
    const cap = w.level.params.cap;
    if (w.level.params.armor && cap !== undefined && depth >= 1 && (w.charge ?? 0) < cap) {
      w.chained = (w.chained ?? 0) + 1;
      if (w.chained >= (w.level.params.per ?? 1)) {
        w.chained = 0;
        w.charge = (w.charge ?? 0) + 1;
      }
    }
  }
}
