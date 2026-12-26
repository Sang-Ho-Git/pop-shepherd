/**
 * 효과음 파형 재기: 귀 대신 수치로. 소리마다 OfflineAudioContext로 구워 길이·피크·RMS·중심 주파수를 잰다.
 *   node tools/sound-measure.mjs [이름…]   (없으면 전부. 효과음 음량은 기본값 0.7)
 */
import { build } from "esbuild";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");

const js = (await build({ entryPoints: [fileURLToPath(new URL("../web/audio.ts", import.meta.url))], bundle: true, format: "iife", globalName: "A", write: false })).outputFiles[0].text;
const ARGS = { pop: [5, 3], cushion: [2], forkPick: [0], coin: [0.5], stamp: [2], milestone: [30], toggle: [1] };
const names = process.argv.slice(2);
const b = await chromium.launch();
const p = await b.newPage();
await p.setContent("<title>sound</title>");
const out = await p.evaluate(
  async ([js, ARGS, names]) => {
    const rate = 44100;
    const render = async (calls, sfxVolume) => {
      const ctx = new OfflineAudioContext(1, rate * 4, rate);
      window.AudioContext = function () { return ctx; };
      const A = new Function(`${js}; return A;`)();
      A.unlock();
      if (sfxVolume !== undefined) A.setVolume("sfx", sfxVolume);
      for (const [n, args] of calls) A.sfx[n](...args);
      return (await ctx.startRendering()).getChannelData(0);
    };
    const fft = (re, im) => {
      const n = re.length;
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
      }
      for (let len = 2; len <= n; len <<= 1) {
        const a = (-2 * Math.PI) / len;
        for (let i = 0; i < n; i += len)
          for (let k = 0; k < len / 2; k++) {
            const c = Math.cos(a * k), s = Math.sin(a * k);
            const x = i + k, y = i + k + len / 2;
            const tr = re[y] * c - im[y] * s, ti = re[y] * s + im[y] * c;
            re[y] = re[x] - tr; im[y] = im[x] - ti; re[x] += tr; im[x] += ti;
          }
      }
    };
    const measure = (d) => {
      let first = -1, last = -1, peak = 0;
      for (let i = 0; i < d.length; i++) {
        const v = Math.abs(d[i]);
        if (v > peak) peak = v;
        if (v > 0.002) { if (first < 0) first = i; last = i; }
      }
      if (first < 0) return { len: 0, peak: 0, rms: 0, hz: 0, lo: 0, hi: 0 };
      let sum = 0;
      for (let i = first; i <= last; i++) sum += d[i] * d[i];
      const n = 1 << Math.ceil(Math.log2(last - first + 1));
      const re = new Float64Array(n), im = new Float64Array(n);
      for (let i = first; i <= last; i++) re[i - first] = d[i];
      fft(re, im);
      let total = 0, weighted = 0;
      const power = [];
      for (let k = 1; k < n / 2; k++) {
        const e = re[k] * re[k] + im[k] * im[k];
        power.push(e);
        total += e;
        weighted += (e * k * rate) / n;
      }
      // 에너지의 5%와 95%가 있는 높이 (대역)
      let acc = 0, lo = 0, hi = 0;
      for (let k = 0; k < power.length; k++) {
        acc += power[k];
        if (!lo && acc >= total * 0.05) lo = ((k + 1) * rate) / n;
        if (!hi && acc >= total * 0.95) hi = ((k + 1) * rate) / n;
      }
      return { len: (last - first) / rate, peak, rms: Math.sqrt(sum / (last - first + 1)), hz: weighted / total, lo, hi };
    };
    window.AudioContext = OfflineAudioContext;
    const all = Object.keys(new Function(`${js}; return A;`)().sfx);
    const list = names.length ? names : all;
    const rows = [];
    for (const n of list) rows.push({ name: n, ...measure(await render([[n, ARGS[n] ?? []]])) });
    const fresh = ["forkOpen", "forkPick", "coin", "bankFull", "armorUp", "stamp", "milestone", "achieve", "card"].filter((n) => all.includes(n));
    const mix = measure(await render([...fresh, "pop", "hit", "chest", "clear", "evolve", "win"].map((n) => [n, ARGS[n] ?? []])));
    const zero = measure(await render(all.map((n) => [n, ARGS[n] ?? []]), 0));
    return { rows, mix, zero };
  },
  [js, ARGS, names],
);
console.log("| 소리 | 길이(s) | 피크 | RMS | 중심(Hz) | 대역 5~95%(Hz) |\n| --- | --- | --- | --- | --- | --- |");
for (const r of out.rows) console.log(`| ${r.name} | ${r.len.toFixed(2)} | ${r.peak.toFixed(3)} | ${r.rms.toFixed(3)} | ${Math.round(r.hz)} | ${Math.round(r.lo)}~${Math.round(r.hi)} |`);
console.log(`겹쳐 울림(새 소리 + 팝·맞음·상자·클리어·진화·완주): 피크 ${out.mix.peak.toFixed(3)} · 효과음 0: 피크 ${out.zero.peak.toFixed(3)}`);
await b.close();
