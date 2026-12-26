import { describe, expect, it } from "vitest";
import { EN } from "../src/i18n/en.ts";
import { defaultLang, hasHangul, translate } from "../src/i18n/translate.ts";
import { newSave, parseSave, serializeSave } from "../src/progression/save.ts";
import { restartNotices } from "../web/notices.ts";

describe("영어 번역", () => {
  it("영어 표에는 한글이 없고, 자리표시자는 원문에 있는 것만 쓴다", () => {
    for (const [ko, en] of Object.entries(EN)) {
      expect(hasHangul(en), ko).toBe(false);
      for (const m of en.match(/\{\d\}/g) ?? []) expect(ko, ko).toContain(m);
    }
  });

  it("조립한 줄도 옮긴다", () => {
    expect(translate("체력 130 · 방어 2 · 속도 90% · 쿨다운 −10%")).toBe("HP 130 · Armor 2 · Speed 90% · Cooldown −10%");
    expect(translate("Lv7 완성: 완성이 아닌 글")).toContain("Lv7");
    expect(translate("Color Puddle · 쌍웅덩이 Lv4 → Lv5")).toBe("Color Puddle · Twin puddles Lv4 → Lv5");
    expect(translate("넓은 모으기 0/2")).toBe("Wide gather 0/2");
    expect(translate("소식: 골드 바람 (골드가 1.5배로 떨어진다)")).toBe("News: Gold breeze (Gold drops ×1.5)");
    expect(translate("2분 버텨라")).toBe("Survive 2 min");
    // 캐릭터가 열 명일 때의 제목 줄 (깊이 제한에 걸려 한국어로 남았다)
    expect(hasHangul(translate("영구 강화 · 몽글\u00a057% · 뽀글\u00a077% · 통통 80% · 알록 80% · 꽁꽁 80% · 펑펑 80% · 살랑 80% · 파직 1% · 새록 2% · 빙글 3%"))).toBe(false);
    // 장난 접힌 줄과 결과 줄 (처음에 "×· 2"로 나왔다)
    expect(translate("오늘의 장난 · 2개 · 코인 ×1.5")).toBe("Tonight's pranks · 2 on · coins ×1.5");
    expect(translate("장난 2개 · 코인 ×1.5")).toBe("Pranks 2 · coins ×1.5");
    // 좁은 화면 HUD의 진화 무기 표시
    expect(translate("충격파 ★")).toBe("Shockwave ★");
    // 새 항목이 여섯을 넘는 줄 (흐름 점검에서 끝부분이 한국어로 남았다)
    expect(hasHangul(translate("도감에 새로: 킥, 풍선껌 채찍, 충격파, 짝꿍 방울 진화, 풍선껌 채찍 진화, 자석 막대사탕 진화 외 9개"))).toBe(false);
  });

  it("없는 문구는 한국어 그대로, 한글이 없으면 그대로", () => {
    expect(translate("아직 표에 없는 새 문장")).toBe("아직 표에 없는 새 문장");
    expect(translate("STAGE 1 · 120")).toBe("STAGE 1 · 120");
  });

  it("처음 언어는 기기 언어, 고른 값은 세이브에 남는다", () => {
    expect([defaultLang("ko-KR"), defaultLang("en-US"), defaultLang("ja"), defaultLang(undefined)]).toEqual(["ko", "en", "en", "en"]);
    const load = (o: object) => {
      const r = parseSave(JSON.stringify(o));
      if (!r.ok) throw new Error(r.error);
      return r.save.lang;
    };
    const base = JSON.parse(serializeSave(newSave()));
    expect(load(base)).toBeUndefined();
    expect(load({ ...base, lang: "en" })).toBe("en");
    expect(load({ ...base, lang: "xx" })).toBeUndefined();
  });
});

describe("접고 다시 하기 알림", () => {
  it("새로 열린 무기도 다음 판에서 알리고, 영어로도 나온다", () => {
    const lines = restartNotices({ gift: 0, unlocked: [], weapons: ["반사벽"], achieved: [] });
    expect(lines).toEqual(["새 무기: 반사벽"]);
    expect(translate(lines[0]!)).toBe("New weapon: Bounce Wall");
  });
});

describe("카드 번호가 붙은 이름표", () => {
  it("번호를 떼고 옮긴다", () => {
    expect(translate("1 · 무기 강화")).toBe("1 · Weapon up");
    expect(translate("3 · 새 패시브")).toBe("3 · New passive");
  });
});
