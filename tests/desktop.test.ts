import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/progression/achievements.ts";

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("데스크톱판 설정", () => {
  it("업적 목록: 코드 = 문서 = 점검 스크립트, 처음 8개는 아이콘 파일이 있다", () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    const doc = [...read("docs/achievements.md").matchAll(/^\| `([A-Z0-9_]+)` \|/gm)].map((m) => m[1]);
    expect(doc).toEqual(ids);
    for (const id of ids) expect(read("desktop/main.cjs")).toContain(`"${id}"`);
    // 아이콘이 있는 업적 (달성·미달성 한 쌍). 새 업적을 그리면 이 목록을 늘린다
    const drawn = ["WIN_RUN", "WIN_HARD", "UNLOCK_SHEPHERD", "UNLOCK_CUE", "UNLOCK_PALE", "UNLOCK_FROST", "UNLOCK_BOOMER", "UNLOCK_BREEZE", "CHAIN_6", "CHAIN_12", "LEVEL_40", "NO_HIT_STAGE", "FIRST_EVOLVE", "FIRST_BOSS", "MISSION_3", "POP_50000", "ELITE_100", "ALL_EVOLVE", "META_FULL", "ALL_WIN", "ALL_HARD_WIN"];
    for (const id of drawn) {
      expect(ids).toContain(id);
      for (const f of [`${id}.png`, `${id}_locked.png`]) expect(existsSync(new URL(`../assets/store/achievements/${f}`, import.meta.url)), f).toBe(true);
    }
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
