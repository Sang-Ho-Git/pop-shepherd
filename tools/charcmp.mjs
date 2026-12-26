/**
 * 캐릭터별 완주 비교 (11/30): 캐릭터마다 프로세스를 따로 띄워 같은 시드 구간으로 돌린다.
 *   node tools/charcmp.mjs [--seeds 36] [--ball] [--seed-start 1]
 * 결과: 캐릭터별 완주 수 / 시드 수. 스테이지별 상세는 tools/run.ts.
 */
import { spawn } from "node:child_process";
const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const seeds = arg("seeds", "36");
const start = arg("seed-start", "1");
const ball = process.argv.includes("--ball") ? ["--ball"] : [];
const chars = arg("chars", "shepherd,cue,olly,pale,frost,boomer,breeze,spark,sprout,yoyo,twinkle,prank,gulp,echo,stack,thump").split(",");
const rows = await Promise.all(chars.map((ch) => new Promise((resolve) => {
  const p = spawn("node", ["tools/run.ts", "--seeds", seeds, "--seed-start", start, "--character", ch, ...ball], { cwd: new URL("..", import.meta.url).pathname });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.on("close", () => {
    const m = /캐릭터 (\S+) · (\d+)판 · 완주 (\d+)\/(\d+)/.exec(out);
    resolve(m ? { ch: m[1], wins: Number(m[3]), n: Number(m[4]) } : { ch, wins: NaN, n: NaN });
  });
})));
for (const r of rows) console.log(`${r.ch.padEnd(9)} 완주 ${r.wins}/${r.n} (${Math.round((r.wins / r.n) * 100)}%)`);
