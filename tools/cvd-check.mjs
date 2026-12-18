// 색약 점검: 방울 색 팔레트를 적록(제1·제2)·청황(제3) 색각으로 바꿔 보고, 색 쌍마다 구별 정도(ΔE, CIE76)를 낸다.
//   node tools/cvd-check.mjs [색=값 ...]   예) node tools/cvd-check.mjs green=#19c9a0
// ΔE 20 아래면 색만으로는 헷갈린다고 본다 (모양 표식이 그 몫을 한다).
const PALETTE = { red: "#ff5470", blue: "#42a5ff", yellow: "#ffd43b", green: "#3ddc84", gray: "#9aa3b5" };
for (const a of process.argv.slice(2)) {
  const [k, v] = a.split("=");
  PALETTE[k] = v;
}
// Machado 외(2009) 완전 색각 이상 행렬 (선형 RGB)
const M = {
  "일반": [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  "제1색각(적)": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  "제2색각(녹)": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  "제3색각(청)": [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const rgb = (h) => [1, 3, 5].map((i) => lin(parseInt(h.slice(i, i + 2), 16) / 255));
const lab = ([r, g, b]) => {
  const c = (v) => Math.min(1, Math.max(0, v));
  [r, g, b] = [c(r), c(g), c(b)];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
};
const names = Object.keys(PALETTE);
let worst = { d: 1e9 };
for (const [kind, m] of Object.entries(M)) {
  const labs = Object.fromEntries(names.map((n) => { const v = rgb(PALETTE[n]); return [n, lab(m.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]))]; }));
  const out = [];
  for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) {
    const d = Math.hypot(...labs[names[i]].map((x, k) => x - labs[names[j]][k]));
    out.push(`${names[i]}-${names[j]} ${d.toFixed(0)}${d < 20 ? " ⚠" : ""}`);
    if (d < worst.d) worst = { d, kind, pair: `${names[i]}-${names[j]}` };
  }
  console.log(kind.padEnd(10), out.join(" · "));
}
console.log(`가장 헷갈리는 쌍: ${worst.kind} ${worst.pair} ΔE ${worst.d.toFixed(0)}`);
