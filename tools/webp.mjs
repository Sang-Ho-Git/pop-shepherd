/** 게임에 넣는 그림의 마지막 압축. png 바이트를 받아 webp 바이트를 돌려준다 (tools/webp.py) */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** q: 0~1 */
export function toWebp(png, q) {
  const r = spawnSync("python3", [fileURLToPath(new URL("./webp.py", import.meta.url)), String(Math.round(q * 100))], { input: png, maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || r.stdout.length === 0) throw new Error(`webp 압축 실패 (python3와 pillow가 필요하다: pip install pillow)\n${r.stderr}`);
  return r.stdout;
}
