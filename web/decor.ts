/**
 * 꾸미기 장식 그리기 (메뉴 배경 위, 판 화면에는 없다). 가운데는 메뉴 판이 덮으니 위·아래·양옆에 놓는다.
 * 조각(깃발·꽃·사탕…)은 남색 외곽선·그라데이션·윤기로 배경 그림과 결을 맞추고, 크기마다 한 번만 그려 두었다가 찍는다.
 * 꾸미기 화면 카드의 미리보기도 같은 조각으로 만든다 (아래 installPreviews).
 */
import type { DecorId } from "../src/progression/decor.ts";
import { drawBubble } from "./render.ts";

type Ctx = CanvasRenderingContext2D;
/** 밝은 색, 제 색, 그늘 색 */
const HUES = [
  ["#ffb0be", "#ff5470", "#b81b46"],
  ["#fff3b0", "#ffd43b", "#e08a10"],
  ["#b4e0ff", "#42a5ff", "#1f62c4"],
  ["#b8ffd4", "#3ddc84", "#148a50"],
  ["#ffd4ec", "#ff7ac3", "#c23a8c"],
] as const;
const INK = "#170f3a";
const MATCH = ["red", "yellow", "blue", "green"] as const;
const hue = (i: number): (typeof HUES)[number] => HUES[i % HUES.length]!;

/** 왼쪽 위가 밝은 칠 (반지름 r짜리 물체, 가운데 0, 0) */
function gloss(c: Ctx, i: number, r: number): CanvasGradient {
  const g = c.createLinearGradient(-r * 0.6, -r, r * 0.6, r);
  hue(i).forEach((col, k) => g.addColorStop(k / 2, col));
  return g;
}
function star(c: Ctx, r: number, inner = 0.52): void {
  c.beginPath();
  for (let k = 0; k < 10; k++) {
    const q = (k / 10) * Math.PI * 2 - Math.PI / 2;
    c.lineTo(Math.cos(q) * r * (k % 2 ? inner : 1), Math.sin(q) * r * (k % 2 ? inner : 1));
  }
  c.closePath();
}

/** 조각 그림: 가운데 (0, 0), 크기 단위는 1280×720 화면의 px. half는 그림 반 폭 */
const PIECES: Record<string, { half: number; draw: (c: Ctx, i: number) => void }> = {
  // 세모 색종이: 위쪽 가운데가 (0, 0)
  flag: {
    half: 40,
    draw: (c, i) => {
      const shape = new Path2D("M-15 -1H15L1.5 32Q0 34 -1.5 32Z");
      c.fillStyle = gloss(c, i, 26);
      c.fill(shape);
      c.save();
      c.clip(shape);
      c.fillStyle = "rgba(255,255,255,0.55)";
      if (i % 2) for (const [x, y] of [[-6, 6], [6, 6], [0, 16]] as const) {
        c.beginPath();
        c.arc(x, y, 2.6, 0, Math.PI * 2);
        c.fill();
      }
      else c.fillRect(-16, 7, 32, 5);
      c.restore();
      c.stroke(shape);
    },
  },
  flower: {
    half: 20,
    draw: (c, i) => {
      for (const pass of [0, 1]) for (let k = 0; k < 5; k++) {
        const q = (k / 5) * Math.PI * 2 - Math.PI / 2;
        c.beginPath();
        c.arc(Math.cos(q) * 7.6, Math.sin(q) * 7.6, pass ? 6 : 6.4, 0, Math.PI * 2);
        if (pass) {
          c.fillStyle = gloss(c, i, 15);
          c.fill();
        } else c.stroke();
      }
      c.beginPath();
      c.arc(0, 0, 4.8, 0, Math.PI * 2);
      c.fillStyle = i % 5 === 1 ? "#fff6e0" : "#ffd43b";
      c.fill();
      c.lineWidth = 1.8;
      c.stroke();
    },
  },
  // 막대사탕: 안에서 휘어 나가는 소용돌이
  candy: {
    half: 58,
    draw: (c, i) => {
      const R = 48;
      c.beginPath();
      c.arc(0, 0, R, 0, Math.PI * 2);
      c.fillStyle = "#fff8ec";
      c.fill();
      c.fillStyle = gloss(c, i, R);
      const n = 6;
      for (let k = 0; k < n; k++) {
        c.beginPath();
        c.moveTo(0, 0);
        const edge = (a0: number, t: number): [number, number] => [Math.cos(a0 + t * 2) * R * t, Math.sin(a0 + t * 2) * R * t];
        const a0 = (k / n) * Math.PI * 2;
        for (let t = 0; t <= 1.001; t += 0.1) c.lineTo(...edge(a0, t));
        c.arc(0, 0, R, a0 + 2, a0 + 2 + Math.PI / n);
        for (let t = 1; t >= 0; t -= 0.1) c.lineTo(...edge(a0 + Math.PI / n, t));
        c.fill();
      }
      const shade = c.createRadialGradient(-14, -16, 6, 0, 0, R);
      shade.addColorStop(0, "rgba(255,255,255,0.35)");
      shade.addColorStop(0.55, "rgba(255,255,255,0)");
      shade.addColorStop(1, "rgba(60,20,90,0.3)");
      c.fillStyle = shade;
      c.beginPath();
      c.arc(0, 0, R, 0, Math.PI * 2);
      c.fill();
      c.lineWidth = 4.5;
      c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.95)";
      c.lineWidth = 5.5;
      c.beginPath();
      c.arc(0, 0, R * 0.77, Math.PI * 1.1, Math.PI * 1.36);
      c.stroke();
    },
  },
  bow: {
    half: 26,
    draw: (c, i) => {
      c.fillStyle = gloss(c, i, 16);
      for (const s of [-1, 1]) {
        c.beginPath();
        c.moveTo(0, 0);
        c.quadraticCurveTo(s * 12, -16, s * 21, -10);
        c.quadraticCurveTo(s * 24, 0, s * 20, 10);
        c.quadraticCurveTo(s * 11, 13, 0, 0);
        c.fill();
        c.stroke();
      }
      c.beginPath();
      c.arc(0, 0, 5.5, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    },
  },
  balloon: {
    half: 34,
    draw: (c, i) => {
      c.fillStyle = gloss(c, i, 24);
      c.beginPath();
      c.moveTo(-4.5, 28);
      c.lineTo(4.5, 28);
      c.lineTo(0, 21);
      c.closePath();
      c.fill();
      c.stroke();
      c.beginPath();
      c.ellipse(0, 0, 18.5, 23, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.strokeStyle = "rgba(255,255,255,0.9)";
      c.lineWidth = 3.6;
      c.beginPath();
      c.ellipse(0, 0, 12.5, 16.5, 0, Math.PI * 1.08, Math.PI * 1.38);
      c.stroke();
    },
  },
  // 별 등불: 번지는 빛, 꼭지, 통통한 별
  lantern: {
    half: 56,
    draw: (c) => {
      const glow = c.createRadialGradient(0, 0, 8, 0, 0, 54);
      glow.addColorStop(0, "rgba(255,226,122,0.6)");
      glow.addColorStop(1, "rgba(255,212,59,0)");
      c.fillStyle = glow;
      c.fillRect(-56, -56, 112, 112);
      c.fillStyle = "#e08a10";
      c.beginPath();
      c.rect(-4.5, -27, 9, 8);
      c.fill();
      c.stroke();
      star(c, 23, 0.56);
      c.lineWidth = 7;
      c.stroke();
      const g = c.createRadialGradient(0, 2, 2, 0, 0, 23);
      g.addColorStop(0, "#fffbe0");
      g.addColorStop(0.5, "#ffe14d");
      g.addColorStop(1, "#ffa81f");
      c.fillStyle = g;
      c.fill();
      c.strokeStyle = "#fff";
      c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(-11, -4);
      c.lineTo(-5, -6);
      c.lineTo(-2, -12);
      c.stroke();
    },
  },
  meteor: {
    half: 22,
    draw: (c) => {
      const glow = c.createRadialGradient(0, 0, 2, 0, 0, 21);
      glow.addColorStop(0, "rgba(255,246,176,0.8)");
      glow.addColorStop(1, "rgba(255,246,176,0)");
      c.fillStyle = glow;
      c.fillRect(-22, -22, 44, 44);
      star(c, 10, 0.5);
      c.fillStyle = "#fffbe0";
      c.fill();
    },
  },
  // 고깔모자 (방울 친구들): 아래 가운데가 (0, 0)
  hat: {
    half: 26,
    draw: (c, i) => {
      c.beginPath();
      c.moveTo(-10, 0);
      c.quadraticCurveTo(0, 5, 10, 0);
      c.lineTo(0, -21);
      c.closePath();
      c.fillStyle = gloss(c, i, 16);
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(0, -21, 4, 0, Math.PI * 2);
      c.fillStyle = "#fff8e7";
      c.fill();
      c.stroke();
    },
  },
  firefly: {
    half: 12,
    draw: (c) => {
      const glow = c.createRadialGradient(0, 0, 1, 0, 0, 12);
      glow.addColorStop(0, "rgba(250,255,214,1)");
      glow.addColorStop(0.25, "rgba(226,255,140,0.75)");
      glow.addColorStop(1, "rgba(200,255,110,0)");
      c.fillStyle = glow;
      c.fillRect(-12, -12, 24, 24);
    },
  },
};

const cache = new Map<string, HTMLCanvasElement>();
/** 조각 하나를 (x, y)에 찍는다. k = 배율, i = 색 차례, rot = 기울기 */
function stamp(ctx: Ctx, name: string, x: number, y: number, k: number, i = 0, rot = 0): void {
  const p = PIECES[name]!;
  const q = Math.max(0.25, Math.round(k * 20) / 20);
  const key = `${name}|${i % 5}|${q}`;
  let c = cache.get(key);
  if (!c) {
    if (cache.size > 150) cache.clear();
    c = document.createElement("canvas");
    c.width = c.height = Math.ceil(p.half * 2 * q);
    const g = c.getContext("2d");
    if (!g) return;
    g.translate(c.width / 2, c.height / 2);
    g.scale(q, q);
    g.lineJoin = g.lineCap = "round";
    g.strokeStyle = INK;
    g.lineWidth = 2.6;
    p.draw(g, i % 5);
    cache.set(key, c);
  }
  const s = p.half * k;
  if (rot === 0) {
    // 제 크기 그대로 정수 자리에 (늘려 붙이지 않아 빠르다)
    ctx.drawImage(c, Math.round(x - c.width / 2), Math.round(y - c.height / 2));
    return;
  }
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.drawImage(c, -s, -s, s * 2, s * 2);
  ctx.restore();
}
/** 외곽선이 있는 선 (지금 경로) */
function rope(ctx: Ctx, color: string, w: number, edge: number): void {
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + edge * 2;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}
function lolly(ctx: Ctx, x: number, top: number, base: number, k: number, i: number): void {
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.lineTo(x, top);
  rope(ctx, "#fff3dc", 8 * k, 2.6 * k);
  ctx.setLineDash([7 * k, 12 * k]);
  ctx.lineCap = "butt";
  ctx.strokeStyle = hue(i)[1];
  ctx.globalAlpha *= 0.55;
  ctx.stroke();
  ctx.globalAlpha /= 0.55;
  ctx.setLineDash([]);
  ctx.lineCap = "round";
  stamp(ctx, "candy", x, top, k, i);
  stamp(ctx, "bow", x, top + 55 * k, k * 0.85, i + 1);
}
/** 무지개 띠: 양 끝이 아래로 갈수록 옅어진다 */
function rainbow(ctx: Ctx, cx: number, base: number, rx: number, ry: number, band: number, alpha: number): void {
  const cols = ["255,120,140", "255,180,100", "255,230,120", "120,230,160", "110,190,255", "190,150,255"];
  cols.forEach((c, k) => {
    const g = ctx.createLinearGradient(0, base - ry, 0, base);
    g.addColorStop(0, `rgba(${c},${alpha})`);
    g.addColorStop(0.55, `rgba(${c},${alpha * 0.8})`);
    g.addColorStop(1, `rgba(${c},0)`);
    ctx.strokeStyle = g;
    ctx.lineWidth = band + 0.8;
    ctx.beginPath();
    ctx.ellipse(cx, base, rx - k * band, ry - k * band, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
  });
}
/** 오로라 한 자락: 물결치는 아랫단에서 위로 번져 사라지는 빛의 커튼 */
function aurora(ctx: Ctx, w: number, y: number, tall: number, color: string, alpha: number, phase: number, u: number): void {
  const wave = (x: number): number => y + Math.sin(x / (190 * u) + phase) * 26 * u + Math.sin(x / (71 * u) - phase * 0.7) * 8 * u;
  const g = ctx.createLinearGradient(0, y - tall, 0, y + 34 * u);
  g.addColorStop(0, `rgba(${color},0)`);
  g.addColorStop(0.75, `rgba(${color},${alpha})`);
  g.addColorStop(1, `rgba(${color},${alpha * 0.25})`);
  ctx.fillStyle = g;
  ctx.beginPath();
  for (let x = -24 * u; x <= w + 24 * u; x += 24 * u) ctx.lineTo(x, wave(x));
  for (let x = w + 24 * u; x > -24 * u; x -= 24 * u) ctx.lineTo(x, wave(x) - tall);
  ctx.fill();
  ctx.strokeStyle = `rgba(${color},${alpha * 1.1})`;
  ctx.lineWidth = 2.5 * u;
  ctx.beginPath();
  for (let x = 0; x <= w + 24 * u; x += 24 * u) ctx.lineTo(x, wave(x));
  ctx.stroke();
}

/** 넓고 번지는 것은 제 크기로 한 번만 그려 두고 붙인다 (넓은 그라데이션을 매 프레임 칠하거나 늘려 붙이면 메뉴가 느려진다) */
const layers = new Map<string, HTMLCanvasElement>();
function layer(name: string, w: number, h: number, draw: (c: Ctx) => void): HTMLCanvasElement {
  const old = layers.get(name);
  if (old && old.width === w && old.height === h) return old;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  layers.set(name, c);
  const x = c.getContext("2d");
  if (x) draw(x);
  return c;
}

export function drawDecor(ctx: Ctx, ids: readonly DecorId[], time: number): void {
  if (ids.length === 0) return;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const u = Math.min(w, h) / 720;
  const has = (id: DecorId): boolean => ids.includes(id);
  ctx.save();
  ctx.lineCap = ctx.lineJoin = "round";
  if (has("aurora")) {
    const lw = Math.ceil(w * 1.3);
    const c = layer("aurora", lw, Math.ceil(245 * u), (x) => {
      aurora(x, lw, 110 * u, 90 * u, "230,140,240", 0.26, 4.2, u);
      aurora(x, lw, 150 * u, 130 * u, "120,235,220", 0.3, 0, u);
      aurora(x, lw, 205 * u, 110 * u, "130,240,160", 0.2, 2.1, u);
    });
    // 화면에 보이는 만큼만 잘라 천천히 미끄러뜨린다
    const sx = Math.round((lw - w) * (0.5 + 0.5 * Math.sin(time * 0.17)));
    ctx.drawImage(c, sx, 0, w, c.height, 0, 0, w, c.height);
  }
  // 화면을 가로지르는 큰 무지개: 양 끝은 언덕 뒤로 사라지고 꼭대기는 메뉴 판 위로 보인다
  if (has("rainbow")) {
    const c = layer("rainbow", w, Math.ceil(h * 0.8), (x) => rainbow(x, w / 2, h * 0.8, w * 0.46, h * 0.72, 13 * u, 0.42));
    // 세로로 잘라 띠가 지나는 높이만 붙인다 (빈 곳까지 붙이면 넓어서 느리다)
    const n = 32;
    const arch = (x: number, rx: number, ry: number): number => h * 0.8 - ry * Math.sqrt(Math.max(0, 1 - ((x - w / 2) / rx) ** 2));
    for (let i = 0; i < n; i++) {
      const x0 = Math.round((i * w) / n);
      const x1 = Math.round(((i + 1) * w) / n);
      const near = Math.abs(x0 - w / 2) < Math.abs(x1 - w / 2) ? x0 : x1;
      const far = near === x0 ? x1 : x0;
      const y0 = Math.max(0, Math.floor(arch(near, w * 0.46 + 8 * u, h * 0.72 + 8 * u)));
      const y1 = Math.min(c.height, Math.ceil(arch(far, w * 0.46 - 74 * u, h * 0.72 - 74 * u)));
      if (y1 > y0) ctx.drawImage(c, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
    }
  }
  if (has("meteors")) {
    for (let k = 0; k < 2; k++) {
      const s = ((time + k * 2.3) % 5) / 1.2;
      if (s >= 1) continue;
      const dir = k ? -1 : 1;
      const x = w * (k ? 0.97 - 0.28 * s : 0.03 + 0.28 * s);
      const y = h * (0.05 + 0.3 * s);
      const tx = x - dir * 130 * u;
      const ty = y - 74 * u;
      ctx.globalAlpha = Math.sin(s * Math.PI);
      const tail = ctx.createLinearGradient(x, y, tx, ty);
      tail.addColorStop(0, "rgba(255,246,176,0.95)");
      tail.addColorStop(1, "rgba(255,190,120,0)");
      ctx.fillStyle = tail;
      ctx.beginPath();
      ctx.moveTo(x + dir * 3 * u, y - 5 * u);
      ctx.lineTo(tx, ty);
      ctx.lineTo(x - dir * 3 * u, y + 5 * u);
      ctx.fill();
      stamp(ctx, "meteor", x, y, u, 0, time * 4);
      ctx.globalAlpha = 1;
    }
  }
  if (has("lanterns")) {
    for (const [fx, len] of [[0.05, 158], [0.125, 104], [0.885, 112], [0.955, 172]] as const) {
      const a = Math.sin(time * 1.3 + fx * 20) * 0.08;
      const x = w * fx + Math.sin(a) * len * u;
      const y = Math.cos(a) * len * u;
      ctx.beginPath();
      ctx.moveTo(w * fx, 0);
      ctx.lineTo(x, y);
      rope(ctx, "#cdbdf2", 1.8 * u, 1.3 * u);
      stamp(ctx, "lantern", x, y + 22 * u, u);
    }
  }
  if (has("flags")) {
    // 줄과 깃발을 한 장으로 그려 두고 바람에 살짝 오르내린다
    const c = layer("flags", w, Math.ceil(86 * u), (x) => {
      const n = Math.ceil(w / (44 * u));
      const sag = (q: number): number => 12 * u + Math.abs(Math.sin((q / w) * Math.PI * 3)) * 34 * u;
      x.lineCap = x.lineJoin = "round";
      x.beginPath();
      for (let i = 0; i <= n * 2; i++) x.lineTo((i * w) / (n * 2), sag((i * w) / (n * 2)));
      rope(x, "#fff3dc", 2.4 * u, 1.6 * u);
      for (let i = 0; i < n; i++) stamp(x, "flag", ((i + 0.5) * w) / n, sag(((i + 0.5) * w) / n), u, i, Math.sin(i * 2.4) * 0.12);
    });
    ctx.drawImage(c, 0, Math.round(Math.sin(time * 1.6) * 2.2 * u - 2 * u));
  }
  if (has("balloons")) {
    for (let i = 0; i < 7; i++) {
      const t = (time * 0.035 + i * 0.173) % 1;
      const x = w * (i % 2 ? 0.9 : 0.04) + ((i * 37) % 90) * u + Math.sin(time + i) * 10 * u;
      const y = h * (1.1 - 1.25 * t);
      ctx.strokeStyle = "rgba(255,243,220,0.75)";
      ctx.lineWidth = 1.8 * u;
      ctx.beginPath();
      ctx.moveTo(x, y + 28 * u);
      ctx.bezierCurveTo(x + 9 * u, y + 42 * u, x - 9 * u, y + 56 * u, x + 2 * u, y + 72 * u);
      ctx.stroke();
      stamp(ctx, "balloon", x, y, u * (0.95 + (i % 3) * 0.1), i, Math.sin(time + i) * 0.07);
    }
  }
  if (has("trees")) {
    for (const [fx, s, c] of [[0.13, 0.68, 2], [0.87, 0.72, 3], [0.05, 1, 0], [0.95, 1.05, 4]] as const) {
      const tw = Math.ceil(120 * s * u);
      const th = Math.ceil(224 * s * u);
      const tree = layer(`tree${c}`, tw, th, (x) => {
        x.lineCap = x.lineJoin = "round";
        lolly(x, tw / 2, 58 * s * u, th + 8 * u, s * u, c);
      });
      ctx.drawImage(tree, Math.round(w * fx - tw / 2), h - th);
    }
  }
  if (has("flowers")) {
    // 두 줄: 뒤에는 작고 어둡게, 앞에는 크게. 줄기와 잎이 있다.
    // 줄마다 한 장으로 그려 두고 좌우로 살랑인다
    for (const back of [true, false]) {
      const fh = Math.ceil(76 * u);
      const pad = Math.ceil(6 * u);
      const c = layer(back ? "flowers0" : "flowers1", w + pad * 2, fh, (x0) => {
        x0.lineCap = x0.lineJoin = "round";
        const n = Math.ceil(w / ((back ? 62 : 74) * u));
        for (let i = 0; i < n; i++) {
          const k = back ? 0.72 : 0.95 + ((i * 5) % 3) * 0.14;
          const x = pad + ((i + (back ? 0.75 : 0.3) + ((i * 7) % 5) * 0.09) * w) / n;
          const tall = (back ? 44 : 22 + ((i * 13) % 4) * 7) * u;
          const lean = Math.sin(i * 2.3) * 4 * u;
          const y = fh - tall;
          x0.beginPath();
          x0.moveTo(x, fh + 4);
          x0.quadraticCurveTo(x, fh - tall * 0.5, x + lean, y);
          rope(x0, back ? "#2f9a68" : "#4fd68a", 3 * k * u, 1.5 * k * u);
          x0.fillStyle = back ? "#2f9a68" : "#6ee69c";
          x0.strokeStyle = INK;
          x0.lineWidth = 1.5 * k * u;
          const side = i % 2 ? 1 : -1;
          x0.beginPath();
          x0.ellipse(x + side * 7 * k * u, fh - tall * 0.32, 7.5 * k * u, 3.6 * k * u, side * -0.5, 0, Math.PI * 2);
          x0.fill();
          x0.stroke();
          stamp(x0, "flower", x + lean, y, k * u, i * 2 + (back ? 1 : 0), Math.sin(i * 2.3) * 0.2);
        }
      });
      ctx.drawImage(c, Math.round(-pad + Math.sin(time * 1.2 + (back ? 1.5 : 0)) * 2.5 * u), h - fh);
    }
  }
  if (has("friends")) {
    for (let i = 0; i < 6; i++) {
      const x = w * (i < 3 ? 0.06 + i * 0.075 : 0.79 + (i - 3) * 0.075);
      const hop = Math.abs(Math.sin(time * 2.4 + i * 1.3));
      const y = h - 34 * u - hop * 40 * u;
      const sy = 1 - (1 - hop) * 0.12;
      ctx.fillStyle = `rgba(11,6,52,${0.45 - hop * 0.22})`;
      ctx.beginPath();
      ctx.ellipse(x, h - 9 * u, (20 - hop * 5) * u, 5 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      drawBubble(ctx, MATCH[i % MATCH.length]!, x, y, 21 * u, true, 1 + (1 - hop) * 0.12, sy);
      stamp(ctx, "hat", x + 3 * u, y - 17 * sy * u, u, i + 4, 0.16);
    }
  }
  if (has("fireflies")) {
    for (let i = 0; i < 24; i++) {
      const side = i % 2 ? 0.8 : 0;
      const x = w * (side + ((i * 0.618) % 1) * 0.2) + Math.sin(time * 0.7 + i) * 16 * u;
      const y = h * (0.35 + ((i * 0.381) % 0.6)) + Math.cos(time * 0.9 + i * 2) * 14 * u;
      ctx.globalAlpha = 0.25 + 0.75 * Math.abs(Math.sin(time * 1.8 + i * 1.9));
      stamp(ctx, "firefly", x, y, u * (1 + (i % 3) * 0.25));
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

/** 카드 미리보기 한 장 (128×80) */
const PREVIEW: Record<DecorId, (c: Ctx) => void> = {
  flags: (c) => {
    c.beginPath();
    c.moveTo(-4, 16);
    c.quadraticCurveTo(64, 44, 132, 16);
    rope(c, "#fff3dc", 2.6, 1.7);
    for (let i = 0; i < 4; i++) stamp(c, "flag", 19 + i * 30, i % 3 ? 28 : 23, 1.05, i, (1.5 - i) * 0.09);
  },
  fireflies: (c) => {
    for (const [x, y, k] of [[22, 52, 1.6], [48, 24, 1.1], [68, 56, 1.3], [90, 28, 2], [112, 58, 1.2], [36, 70, 0.9], [106, 12, 0.9]] as const) stamp(c, "firefly", x, y, k);
  },
  flowers: (c) => {
    for (const [x, y, k, i] of [[28, 44, 1.25, 0], [100, 46, 1.25, 2], [64, 34, 1.6, 4]] as const) {
      c.beginPath();
      c.moveTo(x, 84);
      c.lineTo(x, y);
      rope(c, "#4fd68a", 4, 1.8);
      stamp(c, "flower", x, y, k, i);
    }
  },
  balloons: (c) => {
    for (const [x, y, i] of [[38, 34, 2], [90, 32, 1], [64, 26, 0]] as const) {
      c.strokeStyle = "rgba(255,243,220,0.85)";
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(x, y + 22);
      c.lineTo(64, 82);
      c.stroke();
      stamp(c, "balloon", x, y, 0.95, i, (x - 64) * 0.008);
    }
  },
  trees: (c) => {
    lolly(c, 30, 36, 86, 0.5, 2);
    lolly(c, 98, 38, 86, 0.48, 3);
    lolly(c, 64, 34, 86, 0.62, 0);
  },
  friends: (c) => {
    for (const [x, y, i] of [[28, 56, 0], [100, 56, 2], [64, 44, 1]] as const) {
      drawBubble(c, MATCH[i]!, x, y, 19, true);
      stamp(c, "hat", x + 2, y - 16, 0.95, i + 4, 0.16);
    }
  },
  lanterns: (c) => {
    for (const [x, y] of [[34, 52], [94, 36]] as const) {
      c.beginPath();
      c.moveTo(x, -4);
      c.lineTo(x, y - 24);
      rope(c, "#cdbdf2", 2, 1.4);
      stamp(c, "lantern", x, y, 1);
    }
  },
  meteors: (c) => {
    for (const [x, y, l] of [[86, 54, 74], [44, 32, 46]] as const) {
      const g = c.createLinearGradient(x, y, x - l, y - l * 0.6);
      g.addColorStop(0, "rgba(255,246,176,0.95)");
      g.addColorStop(1, "rgba(255,190,120,0)");
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(x + 4, y - 6);
      c.lineTo(x - l, y - l * 0.6);
      c.lineTo(x - 4, y + 6);
      c.fill();
      stamp(c, "meteor", x, y, l / 46, 0, 0.3);
    }
  },
  rainbow: (c) => rainbow(c, 64, 84, 56, 72, 6.5, 0.95),
  aurora: (c) => {
    aurora(c, 128, 66, 62, "120,235,220", 0.75, 0.4, 0.42);
    aurora(c, 128, 44, 40, "230,140,240", 0.6, 2.6, 0.42);
  },
};
/** 미리보기를 그려 CSS로 붙인다 (카드는 main.ts가 만든다: data-decor로 고른다) */
function installPreviews(): void {
  const css: string[] = [];
  for (const [id, draw] of Object.entries(PREVIEW)) {
    const c = document.createElement("canvas");
    c.width = 192;
    c.height = 120;
    const x = c.getContext("2d");
    if (!x) return;
    x.scale(1.5, 1.5);
    x.lineCap = x.lineJoin = "round";
    draw(x);
    css.push(`.node.decor[data-decor="${id}"]::before { background-image: url("${c.toDataURL()}"), linear-gradient(180deg, #14123f 0%, #4a2f86 100%); }`);
  }
  const st = document.createElement("style");
  st.textContent = css.join("\n");
  document.head.append(st);
}
if (typeof document !== "undefined") installPreviews();
