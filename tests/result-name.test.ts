import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync(new URL("../web/main.ts", import.meta.url), "utf8");

describe("결과 화면", () => {
  // 선언 없이 쓴 name은 브라우저 전역 window.name(빈 글)이 되고 타입 검사도 통과한다
  it("요약 줄은 판의 캐릭터 이름으로 시작한다", () => {
    expect(src).toContain('el("p", "lede", `${CHAR_NAME[played] ?? played} · Lv');
  });
});
