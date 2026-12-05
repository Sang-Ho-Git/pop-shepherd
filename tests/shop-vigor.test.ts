import { describe, expect, it } from "vitest";
import { SHOP } from "../src/data/index.ts";
import { buy, openShop, priceOf } from "../src/progression/shop.ts";
import { carryOf, startStage } from "../src/sim/campaign.ts";

/** 12/5 방울막 덧대기: 빌드가 다 찬 뒤 골드를 쓸 곳 */
describe("방울막 덧대기", () => {
  /** 빌드가 다 찬 상태 (무기 4개 진화, 패시브 6개 만렙) */
  const full = () => {
    const first = startStage(1, "olly", "stage01", null, null, true, true);
    const carry = carryOf(first);
    carry.weapons = ["herd_dog", "shockwave", "kick", "lasso"].map((id) => ({ id, lv: "evo" as const, branch: "A" }));
    carry.passives = { thick_fleece: 5, chain_amp: 5, elasticity: 5, shepherd_bell: 5, swift_hooves: 5, prism_lens: 5 };
    return startStage(2, "olly", "stage12", carry, null, true, true);
  };

  it("빌드가 덜 찬 첫 상점에는 나오지 않는다", () => {
    const g = startStage(1, "olly", "stage01", null, null, true, true);
    expect(openShop(g).items.some((it) => it.card.kind === "vigor")).toBe(false);
  });

  it("빌드가 다 차면 나오고, 살 때마다 최대 체력이 오르고 값도 오르며 계속 살 수 있다", () => {
    const g = full();
    const shop = openShop(g);
    const i = shop.items.findIndex((it) => it.card.kind === "vigor");
    expect(i).toBeGreaterThanOrEqual(0);
    g.player.gold = 10_000;
    const hp0 = g.player.maxHp;
    const price0 = shop.items[i]!.price;
    buy(g, shop, i);
    buy(g, shop, i);
    expect(g.player.maxHp).toBe(hp0 + SHOP.vigorHp * 2);
    expect(shop.items[i]!.sold).toBe(false);
    expect(shop.items[i]!.price).toBeGreaterThan(price0);
    expect(shop.items[i]!.price).toBe(priceOf(g, "vigor"));
  });

  it("오른 최대 체력은 다음 스테이지로 이어진다", () => {
    const g = full();
    const shop = openShop(g);
    g.player.gold = 10_000;
    buy(g, shop, shop.items.findIndex((it) => it.card.kind === "vigor"));
    const next = startStage(3, "olly", "stage13", carryOf(g), null, true, true);
    expect(next.player.maxHp).toBe(g.player.maxHp);
  });
});
