import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync(new URL("../web/main.ts", import.meta.url), "utf8");

describe("결과 화면", () => {
  // 선언 없이 쓴 name은 브라우저 전역 window.name(빈 글)이 되고 타입 검사도 통과한다
  it("머리 줄은 판의 캐릭터 이름을 쓴다", () => {
    expect(src).toContain("resultHead(played, ");
    expect(src).toContain('el("p", "who", CHAR_NAME[id] ?? id)');
  });
});
