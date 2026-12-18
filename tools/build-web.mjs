// 웹 빌드: web/main.ts를 하나의 스크립트로 묶어 web/index.html에 넣는다 → dist/pop-shepherd.html
//   npm run build:web
import { build } from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const out = await build({
  entryPoints: ["web/main.ts"],
  bundle: true,
  format: "iife",
  minify: true,
  target: "es2022",
  write: false,
  charset: "utf8",
  legalComments: "none",
  // 그림 파일(web/art/*.webp)은 한 파일 안에 같이 넣는다
  loader: { ".webp": "dataurl" },
});
const js = out.outputFiles[0].text.replaceAll("</script", "<\\/script");
// 글꼴 내장 (오프라인에서도 같은 글꼴): tools/subset-fonts.py가 만든 web/fonts.css를 넣는다
const fonts = readFileSync("web/fonts.css", "utf8");
const known = new Set(readFileSync("web/fonts.chars.txt", "utf8"));
const missing = [...new Set(js + readFileSync("web/index.html", "utf8"))].filter((c) => c >= "가" && c <= "힣" && !known.has(c));
if (missing.length > 0) console.warn(`글꼴에 없는 한글 ${missing.length}자: ${missing.join("")} → python3 tools/subset-fonts.py 다시 돌릴 것`);
const html = readFileSync("web/index.html", "utf8")
  .replace("<!--FONTS-->", () => `<style>${fonts}</style>`)
  .replace("<!--BUNDLE-->", () => `<script>${js}</script>`);
mkdirSync("dist", { recursive: true });
writeFileSync("dist/pop-shepherd.html", html);
console.log(`dist/pop-shepherd.html ${(html.length / 1024).toFixed(0)}KB`);
