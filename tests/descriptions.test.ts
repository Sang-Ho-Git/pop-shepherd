/** 설명 글·매개변수가 데이터와 코드에 맞는지 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MATCH_COLORS } from "../src/core/types.ts";
import { WEAPONS, PASSIVES } from "../src/data/index.ts";

const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(`${dir}/${n}`).isDirectory() ? files(`${dir}/${n}`) : [`${dir}/${n}`]));
const code = files("src")
  .filter((f) => !f.endsWith("types.ts"))
  .map((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ""))
  .join("\n");

describe("설명과 데이터", () => {
  it("무기 params의 모든 키를 src에서 읽는다 (allColors는 아래에서 따로)", () => {
    const keys = new Set(Object.values(WEAPONS).flatMap((w) => w.levels.flatMap((l) => Object.keys(l.params))));
    keys.delete("allColors");
    expect([...keys].filter((k) => !new RegExp(`\\.${k}\\b|"${k}"`).test(code))).toEqual([]);
  });

  it("allColors 진화는 개 수가 색 수 이상이라 모든 색 무리를 맡는다", () => {
    for (const w of Object.values(WEAPONS)) for (const l of w.levels) if (l.params.allColors) expect(l.params.dogs).toBeGreaterThanOrEqual(MATCH_COLORS.length);
  });

  it("접촉 피해 감소를 %로 적은 설명은 guard 값과 같다", () => {
    for (const w of Object.values(WEAPONS))
      for (const l of w.levels) {
        const m = /(?:접촉 피해|감소는) -(\d+)%/.exec(l.note);
        if (m) expect(Number(m[1]), `${w.id} ${l.lv}${l.branch ?? ""}`).toBe(Math.round((l.params.guard ?? 0) * 100));
      }
  });

  it("색 공 규칙에서 쓰지 않는 즉시 팝을 약속하지 않는다", () => {
    for (const w of Object.values(WEAPONS)) for (const l of w.levels) expect(l.note, `${w.id} ${l.lv}${l.branch ?? ""}`).not.toMatch(/즉시 팝|압축 팝|기존 규칙|예전 규칙|색 공 규칙/);
  });

  it("패시브 설명에 옛 규칙 말이 없다", () => {
    for (const d of Object.values(PASSIVES)) expect(d.note, d.id).not.toMatch(/색 공 규칙|예전 규칙|기존 규칙/);
  });
});
