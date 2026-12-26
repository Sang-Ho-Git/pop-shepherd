/** 꾸미기 장식 그리기 (메뉴 배경 위, 판 화면에는 없다). 가운데는 메뉴 판이 덮으니 위·아래·양옆에 놓는다 */
import type { DecorId } from "../src/progression/decor.ts";
import { drawBubble } from "./render.ts";

const COLORS = ["#ff5470", "#ffd43b", "#42a5ff", "#3ddc84", "#ff7ac3"];
const INK = "#170f3a";
const MATCH = ["red", "yellow", "blue", "green"] as const;

export function drawDecor(ctx: CanvasRenderingContext2D, ids: readonly DecorId[], time: number): void {
  if (ids.length === 0) return;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const u = Math.min(w, h) / 720;
  const has = (id: DecorId): boolean => ids.includes(id);
  const circle = (x: number, y: number, r: number, color: string): void => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.save();
  ctx.lineCap = "round";
  if (has("aurora")) {
    for (let k = 0; k < 3; k++) {
      ctx.strokeStyle = ["rgba(126,232,255,0.16)", "rgba(61,220,132,0.14)", "rgba(255,122,195,0.12)"][k]!;
      ctx.lineWidth = (38 - k * 8) * u;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 24 * u) ctx.lineTo(x, (60 + k * 42) * u + Math.sin(x / (170 * u) + time * 0.5 + k * 2) * 24 * u);
      ctx.stroke();
    }
  }
  if (has("rainbow")) {
    for (let k = 0; k < 5; k++) {
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = COLORS[k]!;
      ctx.lineWidth = 9 * u;
      ctx.beginPath();
      ctx.arc(w * 0.14, h * 0.5, (270 - k * 10) * u, Math.PI, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  if (has("meteors")) {
    for (let k = 0; k < 2; k++) {
      const s = ((time + k * 2.3) % 5) / 1.2;
      if (s >= 1) continue;
      const x = w * (k ? 0.95 - 0.3 * s : 0.02 + 0.3 * s);
      const y = h * (0.05 + 0.3 * s);
      ctx.globalAlpha = Math.sin(s * Math.PI);
      ctx.strokeStyle = "#fff6b0";
      ctx.lineWidth = 3 * u;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (k ? 1 : -1) * 90 * u, y - 45 * u);
      ctx.stroke();
      circle(x, y, 4 * u, "#ffffff");
      ctx.globalAlpha = 1;
    }
  }
  if (has("flags")) {
    const n = Math.ceil(w / (46 * u));
    const sag = (x: number): number => 10 * u + Math.abs(Math.sin((x / w) * Math.PI * 3)) * 34 * u;
    ctx.strokeStyle = "rgba(255,248,231,0.7)";
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    for (let i = 0; i <= n; i++) ctx.lineTo((i * w) / n, sag((i * w) / n));
    ctx.stroke();
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) * w) / n;
      const y = sag(x);
      ctx.fillStyle = COLORS[i % COLORS.length]!;
      ctx.beginPath();
      ctx.moveTo(x - 13 * u, y);
      ctx.lineTo(x + 13 * u, y);
      ctx.lineTo(x + Math.sin(time * 2 + i) * 4 * u, y + 30 * u);
      ctx.fill();
    }
  }
  if (has("lanterns")) {
    for (const [fx, len] of [[0.07, 120], [0.16, 74], [0.86, 90], [0.94, 140]] as const) {
      const a = Math.sin(time * 1.3 + fx * 20) * 0.08;
      const x = w * fx + Math.sin(a) * len * u;
      const y = Math.cos(a) * len * u;
      ctx.strokeStyle = "rgba(255,248,231,0.55)";
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(w * fx, 0);
      ctx.lineTo(x, y);
      ctx.stroke();
      circle(x, y + 18 * u, 30 * u, "rgba(255,212,59,0.18)");
      ctx.fillStyle = "#ffd43b";
      ctx.strokeStyle = INK;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const q = (k / 10) * Math.PI * 2 - Math.PI / 2;
        const d = (k % 2 ? 9 : 20) * u;
        ctx.lineTo(x + Math.cos(q) * d, y + 18 * u + Math.sin(q) * d);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  if (has("balloons")) {
    for (let i = 0; i < 7; i++) {
      const t = (time * 0.035 + i * 0.173) % 1;
      const x = w * (i % 2 ? 0.9 : 0.04) + ((i * 37) % 90) * u + Math.sin(time + i) * 10 * u;
      const y = h * (1.1 - 1.25 * t);
      ctx.strokeStyle = "rgba(255,248,231,0.5)";
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + 8 * u, y + 24 * u, x - 4 * u, y + 46 * u);
      ctx.stroke();
      ctx.fillStyle = COLORS[i % COLORS.length]!;
      ctx.beginPath();
      ctx.ellipse(x, y - 20 * u, 17 * u, 22 * u, 0, 0, Math.PI * 2);
      ctx.fill();
      circle(x - 5 * u, y - 28 * u, 4 * u, "rgba(255,255,255,0.7)");
    }
  }
  if (has("trees")) {
    for (const [fx, s, c] of [[0.05, 1, 0], [0.13, 0.65, 2], [0.87, 0.7, 3], [0.95, 1.05, 4]] as const) {
      const x = w * fx;
      const top = h - 150 * s * u;
      ctx.strokeStyle = "#fff8e7";
      ctx.lineWidth = 9 * s * u;
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x, top);
      ctx.stroke();
      for (let r = 48; r > 6; r -= 11) circle(x, top, r * s * u, (r / 11) % 2 < 1 ? "#fff8e7" : COLORS[c]!);
    }
  }
  if (has("flowers")) {
    const n = Math.ceil(w / (54 * u));
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.3 + ((i * 7) % 5) * 0.12) * w) / n;
      const y = h - (16 + ((i * 13) % 4) * 9) * u + Math.sin(time * 1.5 + i) * 2 * u;
      for (let k = 0; k < 5; k++) {
        const q = (k / 5) * Math.PI * 2 + i;
        circle(x + Math.cos(q) * 8 * u, y + Math.sin(q) * 8 * u, 6 * u, COLORS[(i * 2) % COLORS.length]!);
      }
      circle(x, y, 5 * u, "#fff6b0");
    }
  }
  if (has("friends")) {
    for (let i = 0; i < 6; i++) {
      const x = w * (i < 3 ? 0.06 + i * 0.075 : 0.79 + (i - 3) * 0.075);
      const hop = Math.abs(Math.sin(time * 2.4 + i * 1.3));
      drawBubble(ctx, MATCH[i % MATCH.length]!, x, h - 34 * u - hop * 40 * u, 20 * u, true, 1 + (1 - hop) * 0.12, 1 - (1 - hop) * 0.12);
    }
  }
  if (has("fireflies")) {
    for (let i = 0; i < 24; i++) {
      const side = i % 2 ? 0.8 : 0;
      const x = w * (side + ((i * 0.618) % 1) * 0.2) + Math.sin(time * 0.7 + i) * 16 * u;
      const y = h * (0.35 + ((i * 0.381) % 0.6)) + Math.cos(time * 0.9 + i * 2) * 14 * u;
      const a = 0.3 + 0.7 * Math.abs(Math.sin(time * 1.8 + i * 1.9));
      circle(x, y, 9 * u, `rgba(214,255,120,${a * 0.2})`);
      circle(x, y, 3 * u, `rgba(240,255,190,${a})`);
    }
  }
  ctx.restore();
}
