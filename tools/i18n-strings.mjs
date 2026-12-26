// 화면에 나올 수 있는 한국어 문구를 소스와 데이터에서 모은다 (i18n-missing.mjs와 영어 표 점검용).
// 템플릿 `${...}` 자리는 {0}, {1} 자리표시자가 된다.
import ts from "typescript";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const HANGUL = /[가-힣]/;
const walk = (d) => readdirSync(root + d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${d}/${e.name}`) : [`${d}/${e.name}`]));

/** 개발용 화면(웹판의 스테이지 시험·테스트 설정)과 점검용 코드는 번역하지 않는다 */
const SKIP_FILES = /src\/i18n\/|testsave\.ts|core\/rng\.ts|data\/index\.ts|m1_proving|smoke\.cjs/;
const SKIP_FUNCTIONS = new Set(["renderTestSave", "renderDevPick", "autoStep", "autoRun", "parseSave", "languageLabel"]);

function skipped(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isThrowStatement(p)) return true;
    if (ts.isNewExpression(p) && /Error$/.test(p.expression.getText())) return true;
    if (ts.isCallExpression(p) && /^(console\.\w+|dbg\.log\.push)$/.test(p.expression.getText())) return true;
    if (ts.isFunctionDeclaration(p) && p.name && SKIP_FUNCTIONS.has(p.name.text)) return true;
  }
  return false;
}

/** 문구 → 처음 나온 파일 */
export function collectStrings() {
  const out = new Map();
  const add = (s, f) => {
    const key = s.trim();
    if (HANGUL.test(key) && !key.startsWith("await ") && !key.startsWith("button(") && !out.has(key)) out.set(key, f);
  };
  const files = [...walk("web").filter((f) => f.endsWith(".ts")), ...walk("src"), ...walk("data"), "desktop/main.cjs"].filter((f) => !SKIP_FILES.test(f));
  for (const f of files) {
    const text = readFileSync(root + f, "utf8");
    if (f.endsWith(".json")) {
      const visit = (v, k) => {
        if (typeof v === "string") {
          if (!k.startsWith("_") && !/comment/i.test(k)) add(v, f);
        } else if (v && typeof v === "object") for (const [kk, x] of Object.entries(v)) visit(x, Array.isArray(v) ? k : kk);
      };
      visit(JSON.parse(text), "");
      continue;
    }
    const sf = ts.createSourceFile(f, text, ts.ScriptTarget.Latest, true);
    const visit = (n) => {
      if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && !skipped(n)) add(n.text, f);
      else if (ts.isTemplateExpression(n) && !skipped(n)) add(n.head.text + n.templateSpans.map((s, i) => `{${i}}${s.literal.text}`).join(""), f);
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  // 무기 갈래 이름: Lv4 설명의 ": " 앞부분이 카드·HUD에 따로 나온다
  for (const f of walk("data/weapons")) for (const l of JSON.parse(readFileSync(root + f, "utf8")).levels) if (l.lv === 4) add(l.note.split(":")[0], f);
  const html = readFileSync(`${root}web/index.html`, "utf8").replace(/<style[\s\S]*?<\/style>|<!--[\s\S]*?-->|<script[\s\S]*?<\/script>/g, "");
  for (const m of html.matchAll(/(?:aria-label|title|alt|placeholder)="([^"]*)"|>([^<]*)</g)) add(m[1] ?? m[2] ?? "", "web/index.html");
  return out;
}
