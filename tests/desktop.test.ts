import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("데스크톱판 설정", () => {
  it("게임이 부르는 업적 8개마다 아이콘 파일(달성·미달성)이 있다", () => {
    const main = read("web/main.ts");
    expect(main).toContain('achieve("WIN_RUN")');
    expect(main).toContain('achieve("WIN_HARD")');
    expect(main).toContain("achieve(`UNLOCK_${id.toUpperCase()}`)");
    const unlocks = JSON.parse(read("data/unlocks.json")) as { characters: Record<string, unknown> };
    const ids = ["WIN_RUN", "WIN_HARD", ...Object.keys(unlocks.characters).filter((k) => !k.startsWith("_")).map((k) => `UNLOCK_${k.toUpperCase()}`)];
    expect(ids).toHaveLength(8);
    for (const id of ids)
      for (const f of [`${id}.png`, `${id}_locked.png`]) expect(existsSync(new URL(`../assets/store/achievements/${f}`, import.meta.url)), f).toBe(true);
    // 점검 스크립트가 부르는 목록도 같다
    for (const id of ids) expect(read("desktop/main.cjs")).toContain(`"${id}"`);
  });

  it("설치 파일의 이름·버전·아이콘", () => {
    const pkg = JSON.parse(read("desktop/package.json"));
    expect(pkg.productName).toBe("팡클럽");
    expect(pkg.build.productName).toBe("팡클럽");
    expect(pkg.build.nsis.shortcutName).toBe("팡클럽");
    expect(pkg.version).toBe(JSON.parse(read("package.json")).version);
    const png = readFileSync(new URL(`../desktop/${pkg.build.win.icon}`, import.meta.url));
    // PNG 머리말의 가로·세로: 윈도우 아이콘은 256px 이상이어야 한다
    expect(png.readUInt32BE(16)).toBeGreaterThanOrEqual(256);
    expect(png.readUInt32BE(20)).toBe(png.readUInt32BE(16));
  });
});
