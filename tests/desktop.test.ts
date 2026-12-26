import * as fs from "node:fs";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { describe, expect, it } from "vitest";
import { ACHIEVEMENTS } from "../src/progression/achievements.ts";

const read = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

describe("데스크톱판 설정", () => {
  it("업적 목록: 코드 = 문서 = 점검 스크립트, 모두 아이콘 파일이 있다", () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    const doc = [...read("docs/achievements.md").matchAll(/^\| `([A-Z0-9_]+)` \|/gm)].map((m) => m[1]);
    expect(doc).toEqual(ids);
    for (const id of ids) expect(read("desktop/main.cjs")).toContain(`"${id}"`);
    // 모든 업적은 달성·미달성 아이콘 한 쌍이 있다
    for (const id of ids)
      for (const f of [`${id}.png`, `${id}_locked.png`]) expect(existsSync(new URL(`../assets/store/achievements/${f}`, import.meta.url)), f).toBe(true);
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

describe("저장 폴더 옮기기 (한글 폴더 → PopClub)", () => {
  const { migrateSave } = createRequire(import.meta.url)("../desktop/savefile.cjs") as { migrateSave: (f: typeof fs, p: typeof path, a: string, b: string) => boolean };

  it("새 폴더가 비었을 때만 옛 세이브와 설정 저장소를 복사하고 옛 것은 남긴다", () => {
    const root = fs.mkdtempSync(path.join(tmpdir(), "pop-move-"));
    const [old, neu] = [path.join(root, "팡클럽"), path.join(root, "PopClub")];
    expect(migrateSave(fs, path, old, neu)).toBe(false);
    expect(existsSync(neu)).toBe(false);
    fs.mkdirSync(path.join(old, "Local Storage"), { recursive: true });
    fs.writeFileSync(path.join(old, "Local Storage", "a"), "설정");
    fs.writeFileSync(path.join(old, "save.json"), '{"runs":3}');
    expect(migrateSave(fs, path, old, neu)).toBe(true);
    expect(readFileSync(path.join(neu, "save.json"), "utf8")).toBe('{"runs":3}');
    expect(readFileSync(path.join(neu, "Local Storage", "a"), "utf8")).toBe("설정");
    expect(existsSync(path.join(old, "save.json"))).toBe(true);
    fs.writeFileSync(path.join(old, "save.json"), '{"runs":9}');
    expect(migrateSave(fs, path, old, neu)).toBe(false);
    expect(readFileSync(path.join(neu, "save.json"), "utf8")).toBe('{"runs":3}');
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe("데스크톱 세이브 읽기", () => {
  const { readSave } = createRequire(import.meta.url)("../desktop/savefile.cjs") as { readSave: (f: typeof fs, file: string) => string | null };

  it("덮어쓰다 잘린 본 파일이 더 새것이어도 온전한 임시 파일을 읽는다. 임시 파일이 깨졌으면 본 파일", () => {
    const dir = fs.mkdtempSync(path.join(tmpdir(), "pangclub-read-"));
    const file = path.join(dir, "save.json");
    fs.writeFileSync(file + ".tmp", '{"runs":5}');
    fs.utimesSync(file + ".tmp", new Date(Date.now() - 60000), new Date(Date.now() - 60000));
    fs.writeFileSync(file, '{"runs":');
    expect(readSave(fs, file)).toBe('{"runs":5}');
    fs.writeFileSync(file, '{"runs":6}');
    fs.writeFileSync(file + ".tmp", '{"ru');
    expect(readSave(fs, file)).toBe('{"runs":6}');
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("데스크톱 창 자리", () => {
  type Rect = { x: number; y: number; width: number; height: number };
  const { centered, restore } = createRequire(import.meta.url)("../desktop/window.cjs") as {
    centered: (s: { width: number; height: number }, a: Rect) => Rect;
    restore: (text: string, areas: Rect[]) => { bounds: Rect | null; maximized: boolean; fullScreen: boolean };
  };
  const big = { x: 0, y: 0, width: 1920, height: 1040 };

  it("기본 창은 가운데에, 작은 화면에서는 작업 영역 안으로 줄인다", () => {
    expect(centered({ width: 1296, height: 759 }, big)).toEqual({ x: 312, y: 141, width: 1296, height: 759 });
    expect(centered({ width: 1296, height: 759 }, { x: 0, y: 0, width: 1366, height: 728 })).toEqual({ x: 35, y: 0, width: 1296, height: 728 });
  });

  it("저장한 자리를 되살리되, 화면 밖이거나 못 읽으면 기본", () => {
    const bounds = { x: 100, y: 80, width: 1000, height: 600 };
    expect(restore(JSON.stringify({ bounds, fullScreen: true }), [big])).toEqual({ bounds, maximized: false, fullScreen: true });
    // 걸쳐 있으면 안으로 민다
    expect(restore(JSON.stringify({ bounds: { ...bounds, x: 1500 } }), [big]).bounds).toEqual({ ...bounds, x: 920 });
    // 없어진 둘째 모니터
    expect(restore(JSON.stringify({ bounds: { ...bounds, x: 2400 } }), [big]).bounds).toBeNull();
    expect(restore("{깨짐", [big])).toEqual({ bounds: null, maximized: false, fullScreen: false });
  });
});
