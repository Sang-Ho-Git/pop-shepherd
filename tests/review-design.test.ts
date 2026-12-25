import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { restartNotices, tutorialMayShow } from "../web/notices.ts";
import { adapt, lowEffects, measurable, MIN_SCALE, newQuality, RECOVER_MS } from "../web/quality.ts";
import type { Quality } from "../web/quality.ts";

const { readSave, writeSave } = createRequire(import.meta.url)("../desktop/savefile.cjs") as {
  readSave(fs: unknown, file: string): string | null;
  writeSave(fs: unknown, file: string, text: string): boolean;
};

describe("접고 다시 하기의 알림", () => {
  it("첫 판 선물·새로 열림·업적을 다음 판에 띄우고, 없으면 아무것도 없다", () => {
    expect(restartNotices({ gift: 55, unlocked: ["뽀글"], achieved: ["뽀글 합류"] })).toEqual(["첫 판 선물 +55 코인", "새로 열림: 뽀글", "업적 달성: 뽀글 합류"]);
    expect(restartNotices({ gift: 0, unlocked: [], achieved: [] })).toEqual([]);
  });

  it("조작 안내는 그 알림을 덮지 않는다", () => {
    expect(tutorialMayShow({ text: "선물", t: 3, toast: true })).toBe(false);
    expect(tutorialMayShow({ text: "안내", t: 3 })).toBe(true);
    expect(tutorialMayShow(null)).toBe(true);
  });
});

/** 같은 간격의 프레임을 ms만큼 넣는다 */
const feed = (q: Quality, gap: number, ms: number): void => {
  for (let t = 0; t < ms; t += gap) adapt(q, gap, "auto", 1);
};

describe("화질 되돌리기", () => {
  it("5초 넘게 빠르면 효과부터, 그다음 해상도를 한 단계씩 되돌린다", () => {
    const q = newQuality(1);
    feed(q, 40, 30_000);
    expect([q.scale, lowEffects(q, "auto")]).toEqual([MIN_SCALE, true]);
    feed(q, 16, RECOVER_MS / 2);
    expect(q.autoLow).toBe(true);
    feed(q, 16, RECOVER_MS);
    expect([q.scale, q.autoLow]).toEqual([MIN_SCALE, false]);
    feed(q, 16, RECOVER_MS + 1000);
    expect(q.scale).toBe(0.8);
  });

  it("같은 단계에서 두 번 느리면 그 판에서는 다시 올리지 않는다 (오르내림 방지)", () => {
    const q = newQuality(1);
    let changes = 0;
    // 해상도 1에서는 느리고 0.8에서는 빠른 기기
    for (let t = 0; t < 120_000; ) {
      const gap = q.scale > 0.9 ? 30 : 16;
      if (adapt(q, gap, "auto", 1)) changes++;
      t += gap;
    }
    expect(q.scale).toBe(0.8);
    expect(changes).toBe(3); // 내림, 한 번 더 올려 봄, 다시 내림
  });

  it("초점 없음·일시정지와 카드·돌아온 직후·튄 값은 재지 않는다", () => {
    const ok = { gap: 33, playing: true, focused: true, sinceReturn: 5000 };
    expect(measurable(ok)).toBe(true);
    for (const bad of [{ focused: false }, { playing: false }, { sinceReturn: 300 }, { gap: 400 }]) expect(measurable({ ...ok, ...bad })).toBe(false);
  });
});

describe("모르는 세이브 필드 보존", () => {
  it("더 새 빌드가 붙인 필드가 읽고 다시 써도, 판을 기록해도 남는다", () => {
    const next = { ...newSave(), skins: ["gold"], feats: { ...newSave().feats, combo: 7 }, totals: { ...newSave().totals, jumps: 3 }, characters: { olly: { runs: 1, wins: 0, bestStage: 3, skin: "gold" } } };
    const r = parseSave(JSON.stringify(next));
    if (!r.ok) throw new Error(r.error);
    const back = JSON.parse(serializeSave(recordRun(r.save, { character: "olly", reached: 4, won: false, coins: 1 })));
    expect(back.skins).toEqual(["gold"]);
    expect(back.feats.combo).toBe(7);
    expect(back.totals.jumps).toBe(3);
    expect(back.characters.olly).toMatchObject({ runs: 2, bestStage: 4, skin: "gold" });
  });
});

/** 파일 시스템 흉내: 시각이 쓸 때마다 늘고, 원하는 동작을 실패시킬 수 있다 */
function fakeFs(fail: { rename?: boolean; direct?: boolean } = {}) {
  const files = new Map<string, { text: string; time: number }>();
  let clock = 0;
  return {
    files,
    writeFileSync(f: string, text: string) {
      if (fail.direct && f === "save.json") throw new Error("EPERM");
      files.set(f, { text, time: ++clock });
    },
    renameSync(a: string, b: string) {
      if (fail.rename) throw new Error("EPERM");
      files.set(b, files.get(a)!);
      files.delete(a);
    },
    unlinkSync(f: string) {
      files.delete(f);
    },
    readFileSync(f: string) {
      const x = files.get(f);
      if (!x) throw new Error("ENOENT");
      return x.text;
    },
    statSync(f: string) {
      return { mtimeMs: files.get(f)!.time };
    },
  };
}

describe("데스크톱 세이브 파일", () => {
  it("이름 바꾸기가 실패하면 바로 덮어쓴다", () => {
    const fs = fakeFs({ rename: true });
    expect(writeSave(fs, "save.json", '{"a":1}')).toBe(true);
    expect([...fs.files.keys()]).toEqual(["save.json"]);
    expect(readSave(fs, "save.json")).toBe('{"a":1}');
  });

  it("둘 다 실패하면 남은 임시 파일이 더 새것일 때 다음에 그것을 읽는다", () => {
    const fs = fakeFs({ rename: true, direct: true });
    fs.files.set("save.json", { text: '{"old":1}', time: 0 });
    expect(writeSave(fs, "save.json", '{"new":1}')).toBe(false);
    expect(readSave(fs, "save.json")).toBe('{"new":1}');
  });

  it("임시 파일이 깨졌거나 더 오래됐으면 본 파일, 아무것도 없으면 null", () => {
    const fs = fakeFs();
    expect(readSave(fs, "save.json")).toBeNull();
    fs.files.set("save.json", { text: '{"main":1}', time: 5 });
    fs.files.set("save.json.tmp", { text: '{"잘림', time: 9 });
    expect(readSave(fs, "save.json")).toBe('{"main":1}');
    fs.files.set("save.json.tmp", { text: '{"tmp":1}', time: 2 });
    expect(readSave(fs, "save.json")).toBe('{"main":1}');
  });
});
