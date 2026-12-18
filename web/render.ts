import { RULES } from "../src/core/rules.ts";
import type { Color, Enemy, Game } from "../src/core/types.ts";
import { BLADE_RADIUS } from "../src/weapons/weapons.ts";
import { predictBallPath } from "../src/combat/ball.ts";

/**
 * 캔버스 그리기. 시뮬 상태를 읽기만 한다.
 * 화면은 1280×720 월드 단위를 캔버스에 맞춰 늘리고(가로세로 비율 유지), 플레이어를 따라간다.
 * 색약을 위해 색마다 모양 표식을 함께 그린다 (빨강 ●, 파랑 ■, 노랑 ▲, 초록 ◆).
 */

/**
 * 그림 방식: 방울 아케이드 (docs/2026-12-04-방울-아케이드-디자인.md).
 * 남색 밤 무대 위에 사탕색 방울. 모든 몸은 원 + 남색 굵은 외곽선 + 왼쪽 위 윤기 + 눈.
 */
export const PALETTE: Record<Color, string> = {
  red: "#ff5470",
  blue: "#42a5ff",
  yellow: "#ffd43b",
  green: "#3ddc84",
  rainbow: "#ffffff",
  gray: "#9aa3b5",
};

const GRASS_A = "#12163f";
const GRASS_B = "#181d52";
const OUTSIDE = "#080a24";
const FENCE = "#ff6fb5";
const FENCE_LIGHT = "#ffc2e2";
const FENCE_DARK = "#a8327c";
const INK = "#170f3a";
/** 캐릭터마다 방울 모자 색 */
const HERO_TINT: Record<string, string> = { shepherd: "#7ee8ff", cue: "#3ddc84", olly: "#ffb347", pale: "#ff7ac3" };

/** 두 색을 섞는다 (#rrggbb, k=0이면 a, 1이면 b) */
function mix(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh: number): number => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export interface Fx {
  kind: "ring" | "text" | "line" | "spark" | "star" | "bubble" | "flash";
  x: number;
  y: number;
  t: number;
  life: number;
  color: string;
  radius?: number;
  text?: string;
  /** line: 끝점 */
  x2?: number;
  y2?: number;
  /** spark·star·bubble: 속도 */
  vx?: number;
  vy?: number;
  /** text: 글자 크기 배율 (기본 1) */
  size?: number;
}

/** 화면 모드의 추가 정보 (색 공 조준) */
export interface Aim {
  x: number;
  y: number;
  /** 조준선을 그리는지 (스테이지 1은 늘, 2~3은 처음 25초, 그 뒤로는 없음. 큐는 늘) */
  line: boolean;
  /** 조준선이 보여 주는 쿠션 수 (큐는 3, 나머지는 1) */
  cushions: number;
  /** 지금 공과 같은 색으로 2마리 이상 닿은 무리 (반짝임) */
  ready: Set<number>;
}

export interface View {
  scale: number;
  ox: number;
  oy: number;
  camX: number;
  camY: number;
}

/**
 * 화면 배율: 기본은 1280×720 월드를 캔버스에 맞춘다. 세로 화면(휴대폰)에서는 그러면 너무 작아서,
 * 짧은 변에 월드 620px이 들어오도록 키운다 (보이는 범위는 좁아진다).
 */
export function computeView(g: Game, cw: number, ch: number): View {
  const vw = RULES.view.w;
  const vh = RULES.view.h;
  // 가로 화면(PC): 세로 620, 가로 1102(16:9 기준)가 늘 다 보이게 한다. 4:3에서 옆이 30% 좁아져 불리했다.
  // 세로 화면은 전처럼 짧은 변에 620을 맞춘다.
  const scale = cw >= ch ? Math.min(ch / 620, cw / 1102) : Math.max(Math.min(cw / vw, ch / vh), Math.min(cw, ch) / 620);
  const hw = cw / scale / 2;
  const hh = ch / scale / 2;
  const clamp = (c: number, half: number, size: number, lo = 0, hi = 0): number => (half * 2 >= size ? size / 2 : Math.min(size - half + hi, Math.max(half - lo, c)));
  // 위아래는 HUD 높이만큼 더 밀린다: 구석에 몰린 보스가 아래 체력·경험치 막대에 가려졌다 (12/5)
  return { scale, ox: cw / 2, oy: ch / 2, camX: clamp(g.player.x, hw, g.arena.w), camY: clamp(g.player.y, hh, g.arena.h, (ch * 0.07) / scale, (ch * 0.14) / scale) };
}

function toScreen(v: View, x: number, y: number): [number, number] {
  return [v.ox + (x - v.camX) * v.scale, v.oy + (y - v.camY) * v.scale];
}

function glyph(ctx: CanvasRenderingContext2D, color: Color, x: number, y: number, s: number): void {
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  switch (color) {
    case "red":
      ctx.arc(x, y, s * 0.32, 0, Math.PI * 2);
      break;
    case "blue":
      ctx.rect(x - s * 0.3, y - s * 0.3, s * 0.6, s * 0.6);
      break;
    case "yellow":
      ctx.moveTo(x, y - s * 0.38);
      ctx.lineTo(x + s * 0.36, y + s * 0.28);
      ctx.lineTo(x - s * 0.36, y + s * 0.28);
      break;
    case "green":
      ctx.moveTo(x, y - s * 0.4);
      ctx.lineTo(x + s * 0.34, y);
      ctx.lineTo(x, y + s * 0.4);
      ctx.lineTo(x - s * 0.34, y);
      break;
    default:
      return;
  }
  ctx.closePath();
  ctx.fill();
  // 남색 외곽선: 노랑 몸 위에서도 표식이 읽히게
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, s * 0.07);
  ctx.stroke();
}

/**
 * 방울 그림을 색·크기마다 한 번 그려 두고 복사해 쓴다 (적 수백 마리에 매 프레임 그라데이션을 만들지 않게).
 * face: 눈이 있는 적 방울 / 없으면 내 색 공 (흰 테, 표식이 가운데).
 */
const spriteCache = new Map<string, { canvas: HTMLCanvasElement; r: number }>();

/** 기본 색과 색약 보조 색 (tools/cvd-check.mjs: 가장 헷갈리는 쌍의 구별 정도 11 → 29) */
const PALETTE_DEFAULT = { ...PALETTE };
const PALETTE_CVD: Partial<Record<Color, string>> = { red: "#e6004c", green: "#79ec9f", blue: "#1a8cff" };
/** 색약 보조 색을 켜거나 끈다 (그려 둔 방울 그림은 버린다) */
export function setColorAssist(on: boolean): void {
  Object.assign(PALETTE, PALETTE_DEFAULT, on ? PALETTE_CVD : {});
  spriteCache.clear();
}
function bubbleSprite(color: Color, rPx: number, face: boolean): { canvas: HTMLCanvasElement; r: number } | null {
  if (typeof document === "undefined") return null;
  const r = Math.max(3, Math.round(rPx));
  const key = `${color}|${r}|${face ? 1 : 0}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  if (spriteCache.size > 200) spriteCache.clear();
  const pad = Math.ceil(r * 0.12) + 2;
  const c = document.createElement("canvas");
  c.width = c.height = (r + pad) * 2;
  const x = c.getContext("2d");
  if (!x) return null;
  const m = r + pad;
  if (color !== "rainbow") {
    // 몸: 왼쪽 위가 밝고 가장자리가 짙은 사탕 방울
    const base = PALETTE[color];
    const grad = x.createRadialGradient(m - r * 0.35, m - r * 0.4, r * 0.08, m, m, r * 1.05);
    grad.addColorStop(0, mix(base, "#ffffff", 0.6));
    grad.addColorStop(0.5, base);
    grad.addColorStop(1, mix(base, INK, 0.32));
    x.fillStyle = grad;
    x.beginPath();
    x.arc(m, m, r, 0, Math.PI * 2);
    x.fill();
  }
  x.lineCap = "round";
  // 아래 오른쪽 반사광
  x.strokeStyle = "rgba(255,255,255,0.3)";
  x.lineWidth = Math.max(1, r * 0.09);
  x.beginPath();
  x.arc(m, m, r * 0.78, 0.3, 1.2);
  x.stroke();
  // 외곽선 (내 공은 흰 테)
  x.strokeStyle = face ? INK : "#ffffff";
  x.lineWidth = Math.max(1.5, r * (face ? 0.15 : 0.17));
  x.beginPath();
  x.arc(m, m, r, 0, Math.PI * 2);
  x.stroke();
  // 윤기: 왼쪽 위 초승달 + 점
  x.strokeStyle = "rgba(255,255,255,0.92)";
  x.lineWidth = Math.max(1.2, r * 0.12);
  x.beginPath();
  x.arc(m, m, r * 0.76, Math.PI * 1.1, Math.PI * 1.36);
  x.stroke();
  x.fillStyle = "rgba(255,255,255,0.92)";
  x.beginPath();
  x.arc(m + Math.cos(Math.PI * 1.5) * r * 0.76, m + Math.sin(Math.PI * 1.5) * r * 0.76, Math.max(0.8, r * 0.07), 0, Math.PI * 2);
  x.fill();
  if (face && r >= 6) {
    // 눈 둘: 흰자 + 남색 눈동자
    for (const sgn of [-1, 1]) {
      const ex = m + sgn * r * 0.33;
      const ey = m - r * 0.08;
      x.fillStyle = "#ffffff";
      x.strokeStyle = INK;
      x.lineWidth = Math.max(0.8, r * 0.05);
      x.beginPath();
      x.ellipse(ex, ey, r * 0.19, r * 0.25, 0, 0, Math.PI * 2);
      x.fill();
      x.stroke();
      x.fillStyle = INK;
      x.beginPath();
      x.arc(ex + sgn * r * 0.03, ey + r * 0.06, r * 0.11, 0, Math.PI * 2);
      x.fill();
    }
    glyph(x, color, m, m + r * 0.52, r * 0.82);
  } else glyph(x, color, m, m + (face ? r * 0.1 : 0), r);
  const made = { canvas: c, r };
  spriteCache.set(key, made);
  return made;
}

/** 방울 하나를 화면에 그린다 (sx, sy: 가로·세로 늘림. 말랑하게 출렁이는 데 쓴다) */
export function drawBubble(ctx: CanvasRenderingContext2D, color: Color, x: number, y: number, r: number, face = true, sx = 1, sy = 1): boolean {
  const sp = bubbleSprite(color, r, face);
  if (!sp) return false;
  const half = (sp.canvas.width / 2) * (r / sp.r);
  ctx.drawImage(sp.canvas, x - half * sx, y - half * sy, half * 2 * sx, half * 2 * sy);
  return true;
}

/** 연쇄 예감: 연쇄 가능 적이 날아가는 방향 이 거리 안에 같은 색이 있으면 표적을 알린다 */
const CHAIN_LOOK = 120;
const hintBuf: number[] = [];

function drawChainHints(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  for (const e of g.enemies) {
    if (e.dead || e.state !== "launched" || e.chainT <= 0 || e.chainDepth < 1 || e.color === "gray") continue;
    const sp = Math.hypot(e.vx, e.vy);
    if (sp < 120) continue;
    const ux = e.vx / sp;
    const uy = e.vy / sp;
    g.grid.query(e.x, e.y, CHAIN_LOOK + e.radius + 48, hintBuf);
    let best: Enemy | null = null;
    let bestAlong = Infinity;
    for (const j of hintBuf) {
      const o = g.enemies[j];
      if (!o || o === e || o.dead || o.state === "launched" || o.rank !== "normal" || o.color === "gray") continue;
      if (o.color !== e.color && o.color !== "rainbow" && e.color !== "rainbow") continue;
      const dx = o.x - e.x;
      const dy = o.y - e.y;
      const along = dx * ux + dy * uy;
      if (along <= 0 || along > CHAIN_LOOK + o.radius) continue;
      if (Math.abs(dx * uy - dy * ux) > o.radius + e.radius + 10) continue;
      if (along < bestAlong) {
        best = o;
        bestAlong = along;
      }
    }
    if (!best) continue;
    const col = e.color === "rainbow" ? PALETTE[best.color] : PALETTE[e.color];
    const pulse = 0.5 + 0.5 * Math.sin(time * 14);
    const [tx, ty] = toScreen(v, best.x, best.y);
    ctx.strokeStyle = col;
    ctx.lineWidth = Math.max(2, 3 * v.scale);
    ctx.globalAlpha = 0.55 + 0.4 * pulse;
    ctx.setLineDash([6 * v.scale, 5 * v.scale]);
    // 표적 고리: 맞을 같은 색 + 옆에 붙은 같은 색 몇 마리
    ctx.beginPath();
    ctx.arc(tx, ty, (best.radius + 9 + 3 * pulse) * v.scale, 0, Math.PI * 2);
    ctx.stroke();
    let n = 0;
    for (const o of g.enemies) {
      if (n >= 5) break;
      if (o === best || o.dead || o.state === "launched" || o.rank !== "normal" || o.color !== best.color) continue;
      if (Math.hypot(o.x - best.x, o.y - best.y) > best.radius + o.radius + RULES.physics.contactSlack + 2) continue;
      const [ox, oy] = toScreen(v, o.x, o.y);
      ctx.beginPath();
      ctx.arc(ox, oy, (o.radius + 6) * v.scale, 0, Math.PI * 2);
      ctx.stroke();
      n++;
    }
    ctx.setLineDash([]);
    // 화살표: 날아가는 적 앞에서 표적 쪽으로
    const [sx, sy] = toScreen(v, e.x, e.y);
    const ax = sx + ux * (e.radius + 14) * v.scale;
    const ay = sy + uy * (e.radius + 14) * v.scale;
    const hs = 9 * v.scale;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(ax + ux * hs, ay + uy * hs);
    ctx.lineTo(ax - ux * hs * 0.4 - uy * hs * 0.8, ay - uy * hs * 0.4 + ux * hs * 0.8);
    ctx.lineTo(ax - ux * hs * 0.4 + uy * hs * 0.8, ay - uy * hs * 0.4 - ux * hs * 0.8);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawEnemy(ctx: CanvasRenderingContext2D, v: View, e: Enemy, time: number): void {
  const [x, y] = toScreen(v, e.x, e.y);
  const r = e.radius * v.scale;
  if (e.state === "launched") {
    // 발사 잔상. 연쇄 가능(팝 충격파로 날아가 인정 시간이 남음): 자기 색의 길고 밝은 꼬리 + 빛, 남은 시간만큼 옅어진다.
    // 연쇄 불가(휘슬·무기로 날림): 회색/흰 꼬리. 그 밖(내 공 등)은 예전 모양 그대로.
    const live = e.chainT > 0 && e.chainDepth >= 1;
    const muted = !live && (e.cause === "whistle" || (e.cause !== null && e.cause !== "ball" && !e.cause.startsWith("chain")));
    const left = live ? Math.min(1, e.chainT / RULES.chain.window) : 0;
    ctx.lineCap = "round";
    if (live) {
      const base = e.color === "rainbow" ? "#ffffff" : PALETTE[e.color];
      ctx.globalAlpha = 0.25 + 0.6 * left;
      ctx.strokeStyle = base;
      ctx.lineWidth = r * 1.7;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - e.vx * 0.1 * v.scale, y - e.vy * 0.1 * v.scale);
      ctx.stroke();
      // 빛: 몸 둘레의 밝은 고리
      ctx.lineWidth = Math.max(2, 3 * v.scale);
      ctx.globalAlpha = 0.2 + 0.7 * left;
      ctx.beginPath();
      ctx.arc(x, y, r * (1.35 + 0.15 * Math.sin(time * 18)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else {
      ctx.strokeStyle = muted ? "rgba(225,230,235,0.32)" : e.color === "rainbow" ? "rgba(255,255,255,0.35)" : PALETTE[e.color] + "66";
      ctx.lineWidth = r * (muted ? 1.0 : 1.4);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - e.vx * 0.06 * v.scale, y - e.vy * 0.06 * v.scale);
      ctx.stroke();
    }
  }
  if (e.color === "rainbow") {
    const grad = ctx.createConicGradient(time * 2, x, y);
    for (const [i, c] of ["#ff5a5f", "#ffd23f", "#3ccf7a", "#3d8bff", "#ff5a5f"].entries()) grad.addColorStop(i / 4, c);
    ctx.fillStyle = grad;
  } else ctx.fillStyle = PALETTE[e.color];
  if (e.color === "rainbow") {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 방울 몸: 말랑하게 출렁인다 (날아가는 중에는 그대로)
  const wob = e.state === "launched" ? 0 : 0.05 * Math.sin(time * 5 + e.id * 1.7);
  const drawn = drawBubble(ctx, e.color, x, y, r, true, 1 + wob, 1 - wob);
  if (!drawn) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, 2 * v.scale);
  if ((e.slowT ?? 0) > 0) {
    // 회오리 둔화: 하늘색 서리 테
    ctx.strokeStyle = "rgba(170,225,255,0.85)";
    ctx.lineWidth = Math.max(1.5, 3 * v.scale);
    ctx.setLineDash([4 * v.scale, 3 * v.scale]);
    ctx.beginPath();
    ctx.arc(x, y, r + 4 * v.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (e.trait === "spiky") {
    // 가시: 무기로 밀리지 않는다는 표시
    ctx.fillStyle = INK;
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a - 0.2) * r, y + Math.sin(a - 0.2) * r);
      ctx.lineTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35);
      ctx.lineTo(x + Math.cos(a + 0.2) * r, y + Math.sin(a + 0.2) * r);
      ctx.fill();
    }
  } else if (e.trait === "runner") {
    // 겁쟁이 방울: 양옆에서 파닥이는 작은 날개 (도망간다는 표시)
    ctx.fillStyle = "#ffffff";
    const flap = Math.sin(time * 18 + e.id) * 0.35;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + s * r * 1.08, y - r * 0.35, r * 0.42, r * 0.22, s * (-0.5 + flap), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  if (e.wetT > 0) {
    ctx.strokeStyle = "rgba(255,143,216,0.8)";
    ctx.setLineDash([3 * v.scale, 3 * v.scale]);
    ctx.beginPath();
    ctx.arc(x, y, r + 4 * v.scale, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  if (!drawn) glyph(ctx, e.color, x, y + r * 0.1, r);
  if (e.state === "stunned") {
    ctx.fillStyle = "#fff6b0";
    for (let k = 0; k < 3; k++) {
      const a = time * 5 + (k * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 0.9, y - r * 1.1 + Math.sin(a) * r * 0.25, Math.max(1.5, 2.5 * v.scale), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (e.rank !== "normal") {
    // 엘리트·보스: 금테와 체력 막대
    ctx.strokeStyle = e.rank === "boss" ? "#ffcf5a" : "#f1e3b5";
    ctx.lineWidth = Math.max(2, (e.rank === "boss" ? 5 : 3) * v.scale);
    ctx.beginPath();
    ctx.arc(x, y, r + 3 * v.scale, 0, Math.PI * 2);
    ctx.stroke();
    const b = e.boss;
    if (b && b.shield > 0) {
      // 보호막: 무지개 띠 + 남은 쿠션 수만큼 점
      ctx.lineWidth = 5 * v.scale;
      const cols = ["#ff5a5f", "#ffd23f", "#3ccf7a", "#3d8bff"];
      for (let k = 0; k < 4; k++) {
        ctx.strokeStyle = cols[k]!;
        ctx.beginPath();
        const a0 = time * 2 + (k * Math.PI) / 2;
        ctx.arc(x, y, r + 12 * v.scale, a0, a0 + Math.PI / 2);
        ctx.stroke();
      }
      ctx.fillStyle = "#ffffff";
      for (let k = 0; k < b.shield; k++) {
        ctx.beginPath();
        ctx.arc(x + (k - (b.shield - 1) / 2) * 14 * v.scale, y + r + 18 * v.scale, 4.5 * v.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (b && b.groggy > 0) {
      // 그로기: 머리 위로 도는 별 다섯 + 노란 테
      ctx.strokeStyle = `rgba(255,236,120,${0.6 + 0.4 * Math.sin(time * 14)})`;
      ctx.lineWidth = 4 * v.scale;
      ctx.beginPath();
      ctx.arc(x, y, r + 8 * v.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#fff6b0";
      // 화면 위쪽에 붙어 있으면 (울타리에 박힌 경우) 별을 몸 아래에 그린다 (HUD와 겹치지 않게)
      const sy = y - r < 70 * v.scale ? y + r + 10 * v.scale : y - r - 6 * v.scale;
      for (let k = 0; k < 5; k++) {
        const a = time * 4 + (k * Math.PI * 2) / 5;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * r * 0.9, sy + Math.sin(a) * r * 0.25, Math.max(2, 3.5 * v.scale), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b && b.weak) {
      // 약점 색: 머리 위 공 표식 (그 색 공을 맞히면 큰 피해). 깜빡이는 테로 눈에 띄게
      const wy = y - r - (e.rank === "elite" ? 26 : 22) * v.scale;
      const wr = Math.max(7, (e.rank === "boss" ? 13 : 10) * v.scale);
      ctx.fillStyle = PALETTE[b.weak];
      ctx.beginPath();
      ctx.arc(x, wy, wr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(255,255,255,${0.55 + 0.45 * Math.sin(time * 6)})`;
      ctx.lineWidth = Math.max(1.5, 2.5 * v.scale);
      ctx.stroke();
      glyph(ctx, b.weak, x, wy, wr);
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.moveTo(x - wr * 0.5, wy + wr + 1);
      ctx.lineTo(x + wr * 0.5, wy + wr + 1);
      ctx.lineTo(x, wy + wr * 1.6);
      ctx.fill();
    }
    if (e.rank === "elite") {
      const w = r * 2;
      ctx.fillStyle = "rgba(0,0,0,0.55)";
      ctx.fillRect(x - w / 2, y - r - 12 * v.scale, w, 5 * v.scale);
      ctx.fillStyle = "#f1e3b5";
      ctx.fillRect(x - w / 2, y - r - 12 * v.scale, (w * Math.max(0, e.hp)) / e.maxHp, 5 * v.scale);
    }
  }
}

/** 보스·엘리트 공격 예고: 바닥 빨간 영역이 차오른다 (가득 차면 판정). 탄은 솜사탕 뭉치 */
function drawHazards(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  for (const h of g.hazards) {
    const k = Math.max(0, Math.min(1, 1 - h.t / h.total));
    const [x, y] = toScreen(v, h.x, h.y);
    const pulse = 0.5 + 0.5 * Math.sin(time * 18);
    ctx.save();
    ctx.beginPath();
    if (h.kind === "circle") ctx.arc(x, y, h.r * v.scale, 0, Math.PI * 2);
    else if (h.kind === "line") {
      ctx.translate(x, y);
      ctx.rotate(h.ang);
      ctx.rect(0, -h.r * v.scale, h.len * v.scale, h.r * 2 * v.scale);
    } else {
      ctx.moveTo(x, y);
      ctx.arc(x, y, h.len * v.scale, h.ang - h.spread, h.ang + h.spread);
      ctx.closePath();
    }
    ctx.fillStyle = `rgba(255,60,60,${0.12 + 0.1 * k})`;
    ctx.fill();
    // 테두리는 실선: 무기 영역(토템·충격파)은 점선이라 위험 경고와 헷갈리지 않게
    ctx.strokeStyle = `rgba(255,80,80,${0.6 + 0.4 * pulse})`;
    ctx.lineWidth = Math.max(2.5, 3.5 * v.scale);
    ctx.stroke();
    // 차오르는 안쪽: 다 차면 터진다
    ctx.beginPath();
    if (h.kind === "circle") ctx.arc(x, y, h.r * v.scale * k, 0, Math.PI * 2);
    else if (h.kind === "line") ctx.rect(0, -h.r * v.scale, h.len * v.scale * k, h.r * 2 * v.scale);
    else {
      ctx.moveTo(x, y);
      ctx.arc(x, y, h.len * v.scale * k, h.ang - h.spread, h.ang + h.spread);
      ctx.closePath();
    }
    ctx.fillStyle = `rgba(255,70,70,${0.28 + 0.2 * k})`;
    ctx.fill();
    ctx.restore();
  }
  for (const s of g.shots) {
    const [x, y] = toScreen(v, s.x, s.y);
    const r = s.r * v.scale;
    // 솜사탕 뭉치: 분홍빛 흰 덩이
    ctx.fillStyle = "#ffe3f1";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE[s.color];
    ctx.lineWidth = Math.max(2, 3 * v.scale);
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,80,80,0.9)";
    ctx.lineWidth = Math.max(1, 1.5 * v.scale);
    ctx.beginPath();
    ctx.arc(x, y, r + 3 * v.scale, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/**
 * 풀밭(바탕색 + 바둑판)을 경기장 크기로 한 번 그려 둔 그림. 배율이 바뀔 때만 다시 그린다.
 * 너무 크면(고해상도 데스크톱, 800만 픽셀 넘음) 만들지 않고 예전처럼 칸마다 칠한다.
 */
let grassCache: { canvas: HTMLCanvasElement; key: string } | null = null;
function grassImage(aw: number, ah: number, tile: number, scale: number): HTMLCanvasElement | null {
  const w = Math.ceil(aw * scale);
  const h = Math.ceil(ah * scale);
  if (w * h > 8_000_000 || typeof document === "undefined") return null;
  const key = `${aw}x${ah}@${scale}`;
  if (grassCache?.key === key) return grassCache.canvas;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d", { alpha: false });
  if (!x) return null;
  x.fillStyle = GRASS_A;
  x.fillRect(0, 0, w, h);
  x.fillStyle = GRASS_B;
  for (let i = 0; i < aw / tile; i++) {
    for (let j = 0; j < ah / tile; j++) {
      if ((i + j) % 2) continue;
      x.fillRect(i * tile * scale, j * tile * scale, tile * scale + 0.5, tile * scale + 0.5);
    }
  }
  // 바닥 무늬: 옅은 방울 테와 별 점 (적 방울과 헷갈리지 않게 아주 옅게)
  x.lineWidth = Math.max(1, 2 * scale);
  for (let i = 0; i < aw / tile; i++) {
    for (let j = 0; j < ah / tile; j++) {
      const cx = (i + 0.5) * tile * scale;
      const cy = (j + 0.5) * tile * scale;
      const h = (i * 7 + j * 13) % 5;
      if (h === 0) {
        x.strokeStyle = "rgba(126,232,255,0.07)";
        x.beginPath();
        x.arc(cx, cy, tile * 0.3 * scale, 0, Math.PI * 2);
        x.stroke();
        x.beginPath();
        x.arc(cx, cy, tile * 0.22 * scale, Math.PI * 1.1, Math.PI * 1.4);
        x.stroke();
      } else if (h === 2) {
        x.fillStyle = "rgba(255,255,255,0.09)";
        x.beginPath();
        x.arc(cx + tile * 0.2 * scale, cy - tile * 0.15 * scale, Math.max(1, 2 * scale), 0, Math.PI * 2);
        x.fill();
      }
    }
  }
  grassCache = { canvas: c, key };
  return c;
}

export function drawWorld(ctx: CanvasRenderingContext2D, g: Game, v: View, fx: Fx[], time: number, aim: Aim | null = null): void {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  // 풀밭: 바둑판 무늬 (움직임이 보이게)
  const tile = 80;
  const [ax, ay] = toScreen(v, 0, 0);
  const [bx, by] = toScreen(v, g.arena.w, g.arena.h);
  // 바깥 어둠은 울타리 밖 띠만 칠한다 (예전에는 화면 전체를 먼저 칠했다: 폰에서는 캔버스 픽셀이 병목이라 전체 칠하기 한 번이 크다)
  ctx.fillStyle = OUTSIDE;
  if (ay > 0) ctx.fillRect(0, 0, cw, Math.ceil(ay));
  if (by < ch) ctx.fillRect(0, Math.floor(by), cw, ch - Math.floor(by));
  if (ax > 0) ctx.fillRect(0, 0, Math.ceil(ax), ch);
  if (bx < cw) ctx.fillRect(Math.floor(bx), 0, cw - Math.floor(bx), ch);
  const grass = grassImage(g.arena.w, g.arena.h, tile, v.scale);
  if (grass) {
    // 미리 그려 둔 풀밭에서 보이는 부분만 복사 (매 프레임 바둑판 칸 수십 개를 칠하지 않게)
    const dx = Math.round(ax);
    const dy = Math.round(ay);
    const sx = Math.max(0, -dx);
    const sy = Math.max(0, -dy);
    const sw = Math.min(grass.width - sx, cw - Math.max(0, dx));
    const sh = Math.min(grass.height - sy, ch - Math.max(0, dy));
    if (sw > 0 && sh > 0) ctx.drawImage(grass, sx, sy, sw, sh, Math.max(0, dx), Math.max(0, dy), sw, sh);
  } else {
    ctx.fillStyle = GRASS_A;
    ctx.fillRect(ax, ay, bx - ax, by - ay);
    ctx.fillStyle = GRASS_B;
    const x0 = Math.max(0, Math.floor((v.camX - cw / v.scale / 2) / tile));
    const x1 = Math.min(g.arena.w / tile, Math.ceil((v.camX + cw / v.scale / 2) / tile));
    const y0 = Math.max(0, Math.floor((v.camY - ch / v.scale / 2) / tile));
    const y1 = Math.min(g.arena.h / tile, Math.ceil((v.camY + ch / v.scale / 2) / tile));
    for (let i = x0; i < x1; i++) {
      for (let j = y0; j < y1; j++) {
        if ((i + j) % 2) continue;
        const [sx, sy] = toScreen(v, i * tile, j * tile);
        ctx.fillRect(sx, sy, tile * v.scale + 0.5, tile * v.scale + 0.5);
      }
    }
  }
  // 울타리
  // 사탕 벽돌 테두리: 남색 외곽 + 분홍 벽돌 + 벽돌 이음매 + 바깥쪽 밝은 줄
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 15 * v.scale;
  ctx.strokeRect(ax, ay, bx - ax, by - ay);
  ctx.strokeStyle = FENCE;
  ctx.lineWidth = 10 * v.scale;
  ctx.strokeRect(ax, ay, bx - ax, by - ay);
  ctx.strokeStyle = FENCE_DARK;
  ctx.setLineDash([3 * v.scale, 29 * v.scale]);
  ctx.strokeRect(ax, ay, bx - ax, by - ay);
  ctx.setLineDash([]);
  ctx.strokeStyle = FENCE_LIGHT;
  ctx.lineWidth = 2 * v.scale;
  ctx.strokeRect(ax - 2.5 * v.scale, ay - 2.5 * v.scale, bx - ax + 5 * v.scale, by - ay + 5 * v.scale);
  ctx.lineJoin = "miter";

  // 개울 (맵 기믹)
  for (const st of g.stage?.streams ?? []) {
    const [sx0, sy0] = toScreen(v, 0, st.y);
    const [sx1, sy1] = toScreen(v, g.arena.w, st.y + st.h);
    ctx.fillStyle = "rgba(66,165,255,0.26)";
    ctx.fillRect(sx0, sy0, sx1 - sx0, sy1 - sy0);
    ctx.strokeStyle = "rgba(126,232,255,0.45)";
    ctx.lineWidth = 2 * v.scale;
    for (let k = 0; k < 4; k++) {
      const yy = sy0 + ((k + 0.5) / 4) * (sy1 - sy0);
      ctx.beginPath();
      for (let x = sx0; x <= sx1; x += 24 * v.scale) ctx.lineTo(x, yy + Math.sin(x / (40 * v.scale) + time * 2 + k) * 4 * v.scale);
      ctx.stroke();
    }
  }
  // 바위 (맵 기믹)
  for (const rk of g.stage?.rocks ?? []) {
    const [x, y] = toScreen(v, rk.x, rk.y);
    if (rk.bumper) {
      // 꽃 범퍼: 꽃잎 여섯 장
      // 남색 외곽(조금 큰 꽃잎)을 먼저, 그 위에 분홍 꽃잎
      for (const [grow, col] of [[3, INK], [0, "#ff8fcf"]] as const) {
        ctx.fillStyle = col;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + time * 0.6;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * rk.r * 0.6 * v.scale, y + Math.sin(a) * rk.r * 0.6 * v.scale, (rk.r * 0.45 + grow) * v.scale, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = "#ffe14d";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5 * v.scale;
      ctx.beginPath();
      ctx.arc(x, y, rk.r * 0.45 * v.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.arc(x - rk.r * 0.15 * v.scale, y - rk.r * 0.15 * v.scale, rk.r * 0.1 * v.scale, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }
    // 바위: 각진 보랏빛 블록 (팔각 기둥. 충돌은 원이라 원에 거의 맞는 팔각형으로 그린다. 방울과 헷갈리지 않게 둥근 윤기 없음)
    const R = rk.r * v.scale;
    const oct = (rad: number, dx: number, dy: number): void => {
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
        ctx.lineTo(x + dx + Math.cos(a) * rad, y + dy + Math.sin(a) * rad);
      }
      ctx.closePath();
    };
    ctx.lineJoin = "miter";
    // 옆면(짙은 색) → 윗면(밝은 색, 위로 살짝 올려 입체감) → 윗면 왼쪽 위 모서리 밝은 줄
    ctx.fillStyle = "#3f437a";
    oct(R * 1.04, 0, 0);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 4 * v.scale;
    ctx.stroke();
    ctx.fillStyle = "#6b70b3";
    oct(R * 0.8, 0, -R * 0.12);
    ctx.fill();
    ctx.lineWidth = 2.5 * v.scale;
    ctx.stroke();
    ctx.strokeStyle = "#a9aeea";
    ctx.lineWidth = 3 * v.scale;
    ctx.lineCap = "butt";
    ctx.beginPath();
    for (const k of [4, 5, 6]) {
      const a = Math.PI / 8 + (k / 8) * Math.PI * 2;
      ctx.lineTo(x + Math.cos(a) * R * 0.66, y - R * 0.12 + Math.sin(a) * R * 0.66);
    }
    ctx.stroke();
  }
  // 토템 범위
  for (const t of g.totems) {
    const [x, y] = toScreen(v, t.x, t.y);
    ctx.fillStyle = PALETTE[t.color] + "22";
    ctx.strokeStyle = PALETTE[t.color] + "aa";
    ctx.lineWidth = 2 * v.scale;
    ctx.setLineDash([8 * v.scale, 6 * v.scale]);
    ctx.beginPath();
    ctx.arc(x, y, t.radius * v.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    if (t.paintRate) {
      // 색 웅덩이: 안이 물감으로 가득 찬 얼룩 (막대 없이). 사라지기 전에 옅어진다
      ctx.globalAlpha = Math.min(1, t.t / 0.6) * 0.55;
      ctx.fillStyle = PALETTE[t.color];
      ctx.beginPath();
      ctx.arc(x, y, t.radius * v.scale * 0.92, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#fff8";
      ctx.lineWidth = 2 * v.scale;
      for (let k = 0; k < 3; k++) {
        const a = time * 0.8 + k * 2.1;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * t.radius * 0.35 * v.scale, y + Math.sin(a) * t.radius * 0.35 * v.scale, t.radius * 0.14 * v.scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      continue;
    }
    // 자석 막대사탕: 크림색 막대 위에 색 사탕 (남색 외곽선)
    ctx.fillStyle = "#fff3d6";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5 * v.scale;
    ctx.fillRect(x - 5 * v.scale, y - 20 * v.scale, 10 * v.scale, 28 * v.scale);
    ctx.strokeRect(x - 5 * v.scale, y - 20 * v.scale, 10 * v.scale, 28 * v.scale);
    if (!drawBubble(ctx, t.color, x, y - 26 * v.scale, 10 * v.scale, false)) {
      ctx.fillStyle = PALETTE[t.color];
      ctx.beginPath();
      ctx.arc(x, y - 24 * v.scale, 8 * v.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    // 막대사탕 소용돌이
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1.6 * v.scale;
    ctx.beginPath();
    for (let q = 0; q <= 14; q++) {
      const a = time * 1.5 + q * 0.6;
      const d = (q / 14) * 7.5 * v.scale;
      ctx.lineTo(x + Math.cos(a) * d, y - 26 * v.scale + Math.sin(a) * d);
    }
    ctx.stroke();
  }
  // 반사벽: 공과 날아온 양이 튕기는 단단한 쿠션 (캐릭터는 지나간다). 어두운 테두리 + 밝은 면 + 양끝 기둥
  for (const w of g.walls) {
    const [x1, y1] = toScreen(v, w.x1, w.y1);
    const [x2, y2] = toScreen(v, w.x2, w.y2);
    const core = w.carried ? "#ffe14d" : w.boost > 1 ? "#ff9f43" : "#7ee8ff";
    // 사라지기 0.5초 전부터 깜빡인다 (언제 공 길이 열리는지 보이게)
    ctx.globalAlpha = w.carried ? 1 : w.t < 0.5 ? (Math.floor(w.t * 12) % 2 === 0 ? 0.25 : 0.9) : 1;
    ctx.lineCap = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 14 * v.scale;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.strokeStyle = core;
    ctx.lineWidth = 8 * v.scale;
    ctx.stroke();
    ctx.strokeStyle = "rgba(255,255,255,0.7)";
    ctx.lineWidth = 2 * v.scale;
    ctx.stroke();
    ctx.fillStyle = INK;
    for (const [qx, qy] of [[x1, y1], [x2, y2]] as const) {
      ctx.beginPath();
      ctx.arc(qx, qy, 8 * v.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // 바닥 아이템
  // 회복 아이템: 체리 한 쌍 (데이터 이름은 milks 그대로)
  for (const m of g.milks) {
    const [x, y] = toScreen(v, m.x, m.y);
    const u = v.scale;
    ctx.strokeStyle = "#3ddc84";
    ctx.lineWidth = 2.2 * u;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 5 * u, y + 2 * u);
    ctx.quadraticCurveTo(x - 2 * u, y - 9 * u, x + 3 * u, y - 11 * u);
    ctx.moveTo(x + 6 * u, y + 3 * u);
    ctx.quadraticCurveTo(x + 6 * u, y - 6 * u, x + 3 * u, y - 11 * u);
    ctx.stroke();
    for (const [cx, cy] of [[-5, 4], [6, 5]] as const) {
      ctx.fillStyle = "#ff5470";
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.arc(x + cx * u, y + cy * u, 5.5 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(x + (cx - 1.8) * u, y + (cy - 1.8) * u, 1.5 * u, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  for (const gp of g.golds) {
    const [x, y] = toScreen(v, gp.x, gp.y);
    ctx.globalAlpha = gp.t < 4 ? 0.5 + 0.5 * Math.sin(time * 12) : 1;
    const gr = (6 + Math.min(6, gp.amount)) * v.scale;
    ctx.fillStyle = "#ffe14d";
    ctx.beginPath();
    ctx.arc(x, y, gr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2 * v.scale;
    ctx.stroke();
    // 동전 안쪽 테와 윤기
    ctx.strokeStyle = "#e09a1a";
    ctx.lineWidth = 1.5 * v.scale;
    ctx.beginPath();
    ctx.arc(x, y, gr * 0.58, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(x - gr * 0.35, y - gr * 0.35, gr * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
  for (const b of g.bombs) {
    const [x, y] = toScreen(v, b.x, b.y);
    ctx.fillStyle = "#1b1b1f";
    ctx.beginPath();
    ctx.arc(x, y, 12 * v.scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE[b.color];
    ctx.lineWidth = 4 * v.scale;
    ctx.stroke();
  }
  for (const c of g.chests) {
    const [x, y] = toScreen(v, c.x, c.y);
    const s = (c.kind === "boss" ? 22 : 16) * v.scale;
    ctx.fillStyle = c.kind === "boss" ? "#ff7ac3" : "#7b5cff";
    ctx.fillRect(x - s, y - s * 0.7, s * 2, s * 1.4);
    ctx.fillStyle = "#ffe14d";
    ctx.fillRect(x - s, y - s * 0.15, s * 2, s * 0.3);
    ctx.fillRect(x - s * 0.18, y - s * 0.7, s * 0.36, s * 1.4);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5 * v.scale;
    ctx.strokeRect(x - s, y - s * 0.7, s * 2, s * 1.4);
    ctx.strokeStyle = `rgba(255,220,120,${0.4 + 0.4 * Math.sin(time * 6)})`;
    ctx.lineWidth = 3 * v.scale;
    ctx.strokeRect(x - s - 4 * v.scale, y - s * 0.7 - 4 * v.scale, s * 2 + 8 * v.scale, s * 1.4 + 8 * v.scale);
  }

  // 지금 공으로 터뜨릴 수 있는 무리: 바닥에 빛
  if (aim && aim.ready.size > 0) {
    ctx.fillStyle = `rgba(255,243,196,${0.22 + 0.12 * Math.sin(time * 8)})`;
    for (const e of g.enemies) {
      if (!aim.ready.has(e.id)) continue;
      const [x, y] = toScreen(v, e.x, e.y);
      ctx.beginPath();
      ctx.arc(x, y, (e.radius + 9) * v.scale, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // 바닥 경고는 적 아래, 탄은 적 위에 (drawHazards가 둘 다 그리므로 경고 먼저)
  drawHazards(ctx, g, v, time);
  // 적 (보스는 맨 위에)
  // 화면 밖 적은 건너뛴다 (폰 세로 화면은 경기장의 1/3쯤만 보인다). 잔상·가시·표식이 닿는 여유를 두어 보이는 것은 그대로
  const onScreen = (e: Enemy): boolean => {
    const [x, y] = toScreen(v, e.x, e.y);
    const m = (e.radius * 2.2 + 40 + Math.hypot(e.vx, e.vy) * 0.06) * v.scale;
    return x > -m && y > -m && x < cw + m && y < ch + m;
  };
  for (const e of g.enemies) if (e.rank === "normal" && onScreen(e)) drawEnemy(ctx, v, e, time);
  for (const e of g.enemies) if (e.rank !== "normal") drawEnemy(ctx, v, e, time);
  drawChainHints(ctx, g, v, time);

  // 회오리 칼날: 지나간 자리에 바람 꼬리. 색 공 규칙에서 이번 바퀴 cap을 다 쓰면 무뎌져 흐려진다
  const p = g.player;
  for (const w of g.weapons) {
    // 짝꿍 방울(herd)도 동작 종류는 orbit이지만 칼날이 없다 (12/04: 아무 일도 안 하는 칼날이 캐릭터 둘레에 그려지던 것)
    if (w.def.behavior !== "orbit" || w.level.params.herd) continue;
    const radius = (w.level.params.radius ?? 80) * p.stats.area;
    const blades = w.level.params.blades ?? 1;
    const dull = (w.bite ?? 0) >= (w.level.params.cap ?? 3);
    const [cx, cy] = toScreen(v, p.x, p.y);
    for (let k = 0; k < blades; k++) {
      const a = (w.angle ?? 0) + (k / blades) * Math.PI * 2;
      ctx.strokeStyle = dull ? "rgba(200,240,255,0.12)" : "rgba(200,240,255,0.35)";
      ctx.lineWidth = BLADE_RADIUS * p.stats.area * v.scale * 0.5;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(cx, cy, radius * v.scale, a - 0.9, a);
      ctx.stroke();
      const [x, y] = toScreen(v, p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius);
      ctx.fillStyle = dull ? "rgba(200,240,255,0.3)" : "rgba(200,240,255,0.9)";
      ctx.beginPath();
      ctx.arc(x, y, BLADE_RADIUS * p.stats.area * v.scale * 0.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 짝꿍 방울: 무리 둘레를 도는 꼬마 도우미 (맡은 무리 색 리본), 무리와 이어 주는 점선, 지나간 자리에 작은 방울 꼬리
  for (const w of g.weapons) {
    for (const d of w.dogs ?? []) {
      const [dx, dy] = toScreen(v, d.x, d.y);
      const [cx, cy] = toScreen(v, d.cx, d.cy);
      ctx.setLineDash([4 * v.scale, 6 * v.scale]);
      ctx.strokeStyle = PALETTE[d.color] + "88";
      ctx.lineWidth = 2 * v.scale;
      ctx.beginPath();
      ctx.moveTo(dx, dy);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.setLineDash([]);
      const r = 12 * v.scale;
      // 도는 방향 (각이 커지는 쪽)의 반대편으로 방울 꼬리 셋
      const ang = Math.atan2(dy - cy, dx - cx);
      const tx = -Math.sin(ang);
      const ty = Math.cos(ang);
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 1.5 * v.scale;
      for (let q = 1; q <= 3; q++) {
        ctx.globalAlpha = 0.8 - q * 0.2;
        ctx.beginPath();
        ctx.arc(dx - tx * r * (0.9 + q * 0.75), dy - ty * r * (0.9 + q * 0.75) + Math.sin(time * 9 + q) * 2 * v.scale, r * (0.42 - q * 0.08), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      // 몸: 크림색 꼬마 방울 + 윤기
      const body = ctx.createRadialGradient(dx - r * 0.35, dy - r * 0.4, r * 0.1, dx, dy, r * 1.05);
      body.addColorStop(0, "#ffffff");
      body.addColorStop(0.6, "#fff3d6");
      body.addColorStop(1, "#e8cfa0");
      ctx.fillStyle = body;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 2.5 * v.scale;
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // 눈: 가는 방향을 본다
      for (const sgn of [-1, 1]) {
        const ex = dx + tx * r * 0.28 - ty * sgn * r * 0.34;
        const ey = dy + ty * r * 0.28 + tx * sgn * r * 0.34;
        ctx.fillStyle = INK;
        ctx.beginPath();
        ctx.arc(ex, ey, r * 0.17, 0, Math.PI * 2);
        ctx.fill();
      }
      // 리본: 맡은 무리 색 (머리 위 나비 리본)
      ctx.fillStyle = PALETTE[d.color];
      ctx.lineWidth = 1.8 * v.scale;
      for (const sgn of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(dx, dy - r * 0.95);
        ctx.lineTo(dx + sgn * r * 0.7, dy - r * 1.45);
        ctx.lineTo(dx + sgn * r * 0.7, dy - r * 0.6);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(dx, dy - r * 0.98, r * 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 날아가는 색 공
  for (const b of g.balls) {
    const [x, y] = toScreen(v, b.x, b.y);
    // 꼬리: 빠를수록 길다 (굴러가며 느려지는 게 보이게)
    ctx.strokeStyle = PALETTE[b.color];
    ctx.globalAlpha = 0.35;
    ctx.lineWidth = RULES.ball.radius * 1.4 * v.scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - b.vx * 0.045 * v.scale, y - b.vy * 0.045 * v.scale);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (!drawBubble(ctx, b.color, x, y, RULES.ball.radius * v.scale, false)) {
      ctx.fillStyle = PALETTE[b.color];
      ctx.beginPath();
      ctx.arc(x, y, RULES.ball.radius * v.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 * v.scale;
      ctx.stroke();
      glyph(ctx, b.color, x, y, RULES.ball.radius * v.scale);
    }
    // 브레이크 샷이 쏜 보조 공: 금빛 테두리
    if (b.by) {
      ctx.strokeStyle = "#ffd166";
      ctx.lineWidth = 3 * v.scale;
      ctx.beginPath();
      ctx.arc(x, y, RULES.ball.radius * 1.5 * v.scale, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 플레이어
  const [px, py] = toScreen(v, p.x, p.y);
  const pr = p.radius * v.scale;
  // 조준선과 손에 든 공
  if (aim && g.ball) {
    const ang = Math.atan2(aim.y - p.y, aim.x - p.x);
    if (aim.line) {
      // 당구 조준선: 쿠션(울타리·바위·반사벽)에서 꺾이는 길을 미리 보여 준다. 꺾인 곳마다 작은 점
      const pts = predictBallPath(g, ang, aim.cushions);
      ctx.strokeStyle = g.ball.cd > 0 ? "rgba(244,239,225,0.18)" : "rgba(244,239,225,0.5)";
      ctx.setLineDash([6 * v.scale, 8 * v.scale]);
      ctx.lineWidth = 2 * v.scale;
      ctx.beginPath();
      ctx.moveTo(px, py);
      for (const q of pts.slice(1)) {
        const [qx, qy] = toScreen(v, q.x, q.y);
        ctx.lineTo(qx, qy);
      }
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "#9fe3ff";
      for (const q of pts.slice(1, -1)) {
        const [qx, qy] = toScreen(v, q.x, q.y);
        ctx.beginPath();
        ctx.arc(qx, qy, 4 * v.scale, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const hx = px + Math.cos(ang) * (pr + 12 * v.scale);
    const hy = py + Math.sin(ang) * (pr + 12 * v.scale);
    const hr = RULES.ball.radius * v.scale * (g.ball.cd > 0 ? 0.7 : 1);
    if (!drawBubble(ctx, g.ball.current, hx, hy, hr, false)) {
      ctx.fillStyle = PALETTE[g.ball.current];
      ctx.beginPath();
      ctx.arc(hx, hy, hr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = 2 * v.scale;
      ctx.stroke();
      glyph(ctx, g.ball.current, hx, hy, hr);
    }
  }
  if (!(p.iframes > 0 && Math.floor(time * 20) % 2 === 0)) {
    // 방울 친구: 크림색 몸 + 캐릭터 색 방울 모자 + 바라보는 쪽으로 쏠린 두 눈
    const tint = HERO_TINT[p.charId] ?? "#7ee8ff";
    const bob = Math.sin(time * 7) * pr * 0.04;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.5 * v.scale;
    ctx.fillStyle = tint;
    ctx.beginPath();
    ctx.arc(px, py - pr * 0.98 + bob, pr * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const body = ctx.createRadialGradient(px - pr * 0.35, py - pr * 0.4, pr * 0.1, px, py, pr * 1.05);
    body.addColorStop(0, "#ffffff");
    body.addColorStop(0.6, "#fff3d6");
    body.addColorStop(1, "#e8cfa0");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // 모자 띠
    ctx.strokeStyle = tint;
    ctx.lineWidth = pr * 0.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(px, py, pr * 0.8, Math.PI * 1.22, Math.PI * 1.78);
    ctx.stroke();
    // 눈: 바라보는 방향으로 쏠린다
    const fx0 = px + p.faceX * pr * 0.26;
    const fy0 = py + p.faceY * pr * 0.26 + pr * 0.05;
    for (const sgn of [-1, 1]) {
      const ex = fx0 - p.faceY * sgn * pr * 0.34;
      const ey = fy0 + p.faceX * sgn * pr * 0.34;
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(1, 1.2 * v.scale);
      ctx.beginPath();
      ctx.arc(ex, ey, pr * 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex + p.faceX * pr * 0.09, ey + p.faceY * pr * 0.09, pr * 0.13, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 돌풍: 바람 방향 줄무늬
  if (g.wind.t > 0) {
    ctx.strokeStyle = "rgba(230,240,235,0.25)";
    ctx.lineWidth = 2 * v.scale;
    const len = 60 * v.scale;
    for (let k = 0; k < 40; k++) {
      const sx = ((k * 211 + time * 600 * g.wind.dx) % cw + cw) % cw;
      const sy = ((k * 137 + time * 600 * g.wind.dy) % ch + ch) % ch;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + g.wind.dx * len, sy + g.wind.dy * len);
      ctx.stroke();
    }
  }
  // 안개 (맵 기믹, 화면 전용): 플레이어 둘레만 밝다
  if (g.stage?.fog) {
    const fr = RULES.terrain.fogRadius * v.scale;
    const grad = ctx.createRadialGradient(px, py, fr * 0.55, px, py, fr);
    grad.addColorStop(0, "rgba(8,10,36,0)");
    grad.addColorStop(1, "rgba(8,10,36,0.9)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, cw, ch);
  }

  // 화면 밖 엘리트·보스: 가장자리에 방향 표시 (그로기면 노랗게 깜빡임: 지금 때릴 틈)
  for (const e of g.enemies) {
    if (e.dead || e.rank === "normal") continue;
    const [ex, ey] = toScreen(v, e.x, e.y);
    const m = e.radius * v.scale * 0.5;
    if (ex > -m && ex < cw + m && ey > -m && ey < ch + m) continue;
    const pad = 26 * v.scale;
    const dx = ex - cw / 2;
    const dy = ey - ch / 2;
    const k = Math.min((cw / 2 - pad) / Math.max(1e-6, Math.abs(dx)), (ch / 2 - pad) / Math.max(1e-6, Math.abs(dy)));
    const ax = cw / 2 + dx * k;
    const ay = ch / 2 + dy * k;
    const a = Math.atan2(dy, dx);
    const groggy = (e.boss?.groggy ?? 0) > 0;
    const sz = (e.rank === "boss" ? 16 : 12) * v.scale;
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = groggy ? `rgba(255,236,120,${0.6 + 0.4 * Math.sin(time * 14)})` : e.rank === "boss" ? "#ffcf5a" : "#f1e3b5";
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(1.5, 2 * v.scale);
    ctx.beginPath();
    ctx.moveTo(sz, 0);
    ctx.lineTo(-sz * 0.7, sz * 0.75);
    ctx.lineTo(-sz * 0.7, -sz * 0.75);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 효과
  for (const f of fx) {
    const [x, y] = toScreen(v, f.x, f.y);
    // t가 음수면 아직 나올 차례가 아니다 (늦게 터지는 효과)
    if (f.t < 0) continue;
    const k = f.t / f.life;
    if (f.kind === "flash") {
      // 번쩍: 색을 채운 원이 순식간에 커지며 사라진다 (팝이 터지는 순간)
      const rr = (f.radius ?? 40) * v.scale * (0.55 + 0.45 * k);
      ctx.globalAlpha = (1 - k) * 0.55;
      ctx.fillStyle = f.color;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = (1 - k) * 0.8;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, rr * 0.45 * (1 - k), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (f.kind === "ring") {
      ctx.strokeStyle = f.color;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = 4 * v.scale * (1 - k) + 1;
      ctx.beginPath();
      const rr = (f.radius ?? 60) * v.scale * (0.3 + 0.7 * k);
      ctx.arc(x, y, rr, 0, Math.PI * 2);
      ctx.stroke();
      // 작은 고리(팝·튕김)는 방울이 터지듯 물방울 여섯이 함께 튄다
      if ((f.radius ?? 60) <= 110) {
        ctx.fillStyle = f.color;
        const a0 = (f.x * 0.37 + f.y * 0.61) % 6.283;
        const dr = Math.max(1.5, (f.radius ?? 60) * 0.07 * v.scale * (1 - k));
        for (let q = 0; q < 6; q++) {
          const a = a0 + (q / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * rr * 1.18, y + Math.sin(a) * rr * 1.18, dr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
    } else if (f.kind === "line") {
      const [x2, y2] = toScreen(v, f.x2 ?? f.x, f.y2 ?? f.y);
      ctx.strokeStyle = f.color;
      ctx.globalAlpha = 1 - k;
      ctx.lineWidth = (f.radius ?? 3) * v.scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (f.kind === "spark") {
      const sx = x + (f.vx ?? 0) * f.t * v.scale;
      const sy = y + (f.vy ?? 0) * f.t * v.scale;
      ctx.fillStyle = f.color;
      ctx.globalAlpha = 1 - k;
      ctx.beginPath();
      ctx.arc(sx, sy, (f.radius ?? 4) * v.scale * (1 - k * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    } else if (f.kind === "star") {
      // 반짝 별: 네 갈래 별이 톡 튀어나와 돌면서 작아진다
      const sx = x + (f.vx ?? 0) * f.t * v.scale;
      const sy = y + (f.vy ?? 0) * f.t * v.scale;
      const rr = (f.radius ?? 8) * v.scale * (k < 0.2 ? k / 0.2 : 1 - (k - 0.2) * 0.9);
      if (rr > 0.5) {
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(k * 2.5 + f.x);
        ctx.beginPath();
        for (let q = 0; q < 8; q++) {
          const a = (q / 8) * Math.PI * 2;
          const d = q % 2 ? rr * 0.38 : rr;
          ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
        }
        ctx.closePath();
        ctx.fillStyle = f.color;
        ctx.fill();
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1, 1.5 * v.scale);
        ctx.stroke();
        ctx.restore();
      }
    } else if (f.kind === "bubble") {
      // 빈 방울: 테와 윤기만 있는 작은 방울이 커지며 옅어진다
      const sx = x + (f.vx ?? 0) * f.t * v.scale;
      const sy = y + (f.vy ?? 0) * f.t * v.scale;
      const rr = (f.radius ?? 8) * v.scale * (0.7 + 0.5 * k);
      ctx.globalAlpha = (1 - k) * 0.9;
      ctx.strokeStyle = f.color;
      ctx.lineWidth = Math.max(1.2, 2 * v.scale);
      ctx.beginPath();
      ctx.arc(sx, sy, rr, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(sx, sy, rr * 0.62, Math.PI * 1.1, Math.PI * 1.4);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (f.text) {
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = f.color;
      ctx.font = `${Math.round(22 * (f.size ?? 1) * v.scale)}px Jua, "Gowun Dodum", sans-serif`;
      ctx.textAlign = "center";
      // 아케이드 글자: 남색 굵은 외곽선
      ctx.lineJoin = "round";
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(3, 5 * (f.size ?? 1) * v.scale);
      // 화면 끝에서 글자가 잘리지 않게 안쪽으로 당긴다
      const half = ctx.measureText(f.text).width / 2 + ctx.lineWidth + 20 * v.scale;
      const tx = ctx.canvas.width > half * 2 ? Math.min(ctx.canvas.width - half, Math.max(half, x)) : x;
      const ty = Math.max(26 * (f.size ?? 1) * v.scale, y - 30 * v.scale * k);
      ctx.strokeText(f.text, tx, ty);
      ctx.fillText(f.text, tx, ty);
      ctx.lineJoin = "miter";
      ctx.globalAlpha = 1;
    }
  }
}
