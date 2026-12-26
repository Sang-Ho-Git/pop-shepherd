/**
 * 영어가 빠진 문구 목록. 새 문구를 넣은 뒤 돌려서 src/i18n/en.ts에 채운다.
 *   node tools/i18n-missing.mjs
 * 화면에서 옮기는 것과 같은 함수로 판정한다 (자리표시자에는 7을 넣어 본다). 빠져도 게임은 한국어로 나올 뿐이다.
 */
import { collectStrings } from "./i18n-strings.mjs";
import { hasHangul, translate } from "../src/i18n/translate.ts";
import { EN } from "../src/i18n/en.ts";

const missing = [...collectStrings()].filter(([ko]) => EN[ko] === undefined && hasHangul(translate(ko.replace(/\{\d\}/g, "7"))));
let file = "";
for (const [ko, f] of missing) {
  if (f !== file) console.log(`## ${(file = f)}`);
  console.log(`  ${JSON.stringify(ko)}: "",`);
}
console.log(missing.length === 0 ? "빠진 영어 문구 없음" : `빠진 영어 문구 ${missing.length}개`);
