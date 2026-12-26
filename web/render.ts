import { RULES } from "../src/core/rules.ts";
import type { Color, Enemy, Game } from "../src/core/types.ts";
import { BLADE_RADIUS } from "../src/weapons/weapons.ts";
import { predictBallPath } from "../src/combat/ball.ts";
import { ART, ready, PLACEHOLDER, skinFilter } from "./art.ts";
import { FULL_STARS, SHINE_STARS } from "../src/progression/mastery.ts";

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
const OUTSIDE = "#080a24";
/** 울타리 사탕 벽돌 [벽돌, 밝은 줄, 이음매]: 구간마다 (분홍 / 보랏빛 / 민트 / 끝없는 밤은 금빛) */
const FENCES = [
  ["#ff6fb5", "#ffc2e2", "#a8327c"],
  ["#b48bff", "#e6d6ff", "#6a3cc0"],
  ["#5fe0b4", "#d0ffec", "#1f8a6c"],
  ["#ffc65a", "#fff0c0", "#a8681c"],
] as const;
const INK = "#170f3a";

/** 두 색을 섞는다 (#rrggbb, k=0이면 a, 1이면 b) */
function mix(a: string, b: string, k: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ch = (sh: number): number => Math.round(((pa >> sh) & 255) * (1 - k) + ((pb >> sh) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

export interface Fx {
  kind: "ring" | "text" | "line" | "spark" | "star" | "bubble" | "flash" | "gust" | "swap" | "bolt" | "slurp" | "wave" | "rays" | "shard" | "coin";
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
  /** gust: 부는 방향과 부채꼴 반각 (rad). radius = 닿는 거리 */
  ang?: number;
  half?: number;
  /** text: 글자 크기 배율 (기본 1) */
  size?: number;
  /** text: 큰 연쇄의 무지개 글자 */
  gala?: boolean;
  /** text: 먼저 뜬 글과 겹치지 않게 내린 만큼 (처음 그릴 때 정해 둔다. 월드 단위) */
  shift?: number;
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
/** 월드 1이 화면 몇 픽셀인가 */
function computeScale(cw: number, ch: number): number {
  const vw = RULES.view.w;
  const vh = RULES.view.h;
  // 가로 화면(PC): 세로 620, 가로 1102(16:9 기준)가 늘 다 보이게 한다. 4:3에서 옆이 30% 좁아져 불리했다.
  // 세로 화면은 전처럼 짧은 변에 620을 맞춘다.
  return cw >= ch ? Math.min(ch / 620, cw / 1102) : Math.max(Math.min(cw / vw, ch / vh), Math.min(cw, ch) / 620);
}

export function computeView(g: Game, cw: number, ch: number): View {
  const scale = computeScale(cw, ch);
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
 * face: 눈이 있는 적 방울 / 없으면 내 색 공 (흰 테, 표식이 가운데) / "plain"은 눈도 표식도 없는 몸 (보스·엘리트: 장식 그림과 표식을 위에 얹는다).
 */
const spriteCache = new Map<string, { canvas: HTMLCanvasElement; r: number }>();

/** 기본 색과 색약 보조 색 (tools/cvd-check.mjs: 가장 헷갈리는 쌍의 구별 정도 11 → 29) */
const PALETTE_DEFAULT = { ...PALETTE };
const PALETTE_CVD: Partial<Record<Color, string>> = { red: "#e6004c", green: "#79ec9f", blue: "#1a8cff" };
/** 색약 보조 색을 켜거나 끈다 (그려 둔 방울 그림은 버린다) */
/** 효과 줄이기 (web/quality.ts): 넓은 반투명 칠·점선·입자를 뺀다. 예고·적·공처럼 판단에 필요한 것은 그대로 */
let lowFx = false;
export function setLowEffects(on: boolean): void {
  lowFx = on;
}

export function setColorAssist(on: boolean): void {
  Object.assign(PALETTE, PALETTE_DEFAULT, on ? PALETTE_CVD : {});
  spriteCache.clear();
}
function bubbleSprite(color: Color, rPx: number, face: boolean | "plain"): { canvas: HTMLCanvasElement; r: number } | null {
  if (typeof document === "undefined") return null;
  const r = Math.max(3, Math.round(rPx));
  const key = `${color}|${r}|${face}`;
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
  if (face === "plain") {
    // 얼굴은 장식 그림에 있다
  } else if (face && r >= 6) {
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
export function drawBubble(ctx: CanvasRenderingContext2D, color: Color, x: number, y: number, r: number, face: boolean | "plain" = true, sx = 1, sy = 1): boolean {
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

/**
 * 보스·엘리트 장식 그림(web/art/boss-*, elite-*)의 몸 반지름과 몸 가운데(폭에 대한 비율). tools/build-art.mjs의 foeSvg와 맞물린다.
 */
const FOE_ART = { r: 80 / 288, cx: 0.5, cy: 0.56 };
/** 색 표식(동그라미·네모·세모·마름모)을 놓는 높이와 크기 (몸 반지름에 대한 비율). 콧수염 있는 대왕은 더 아래 작게 */
const FOE_MARK: Record<string, [number, number]> = { rainbow_shepherd: [0.62, 0.55] };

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
  const art = ART.foes[e.kind];
  const dressed = ready(art);
  const drawn = drawBubble(ctx, e.color, x, y, r, dressed ? "plain" : true, 1 + wob, 1 - wob);
  if (!drawn) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  if (dressed) {
    // 보스·엘리트: 금테 → 색 표식 → 장식 그림 순서 (왕관·솜사탕이 금테 위로 올라온다). 체력 막대와 보호막은 아래에서 그린다
    drawRankRing(ctx, v, e, x, y, r);
    const [my, ms] = FOE_MARK[e.kind] ?? [0.48, 0.72];
    glyph(ctx, e.color, x, y + r * my, r * ms);
    const w = r / FOE_ART.r;
    ctx.drawImage(art, x - w * FOE_ART.cx * (1 + wob), y - w * FOE_ART.cy * (1 - wob), w * (1 + wob), w * (1 - wob));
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
    // 상아색 가시에 남색 테 (어두운 바닥에서도 보이게)
    ctx.fillStyle = "#efe8ff";
    ctx.lineJoin = "round";
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a - 0.2) * r, y + Math.sin(a - 0.2) * r);
      ctx.lineTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35);
      ctx.lineTo(x + Math.cos(a + 0.2) * r, y + Math.sin(a + 0.2) * r);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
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
  drawTrait(ctx, v, e, x, y, r, time);
  // 월식: 달 그림자 테 (그동안 피해를 받지 않는다)
  if ((e.boss?.eclipse ?? 0) > 0) {
    ctx.fillStyle = "rgba(10,8,40,0.45)";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#ffe9a6";
    ctx.lineWidth = Math.max(2, 5 * v.scale);
    ctx.setLineDash([10 * v.scale, 8 * v.scale]);
    ctx.beginPath();
    ctx.arc(x, y, r + 14 * v.scale, time * 1.5, time * 1.5 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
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
  if ((e.frozenT ?? 0) > 0) {
    // 언 방울: 얼음 껍질 그림 (가운데가 비쳐 방울 색과 표식이 보인다). 녹기 직전 0.4초는 깜빡인다
    ctx.globalAlpha = (e.frozenT as number) < 0.4 && Math.floor(time * 12) % 2 ? 0.35 : 1;
    sprite(ctx, ART.ice, x, y, r * 3.3);
    ctx.globalAlpha = 1;
  }
  if (e.state === "stunned" && !((e.frozenT ?? 0) > 0)) {
    for (let k = 0; k < 3; k++) {
      const a = time * 5 + (k * Math.PI * 2) / 3;
      dizzyStar(ctx, x + Math.cos(a) * r * 0.9, y - r * 1.1 + Math.sin(a) * r * 0.25, 4.6 * v.scale);
    }
  }
  if (e.rank !== "normal") {
    // 엘리트·보스: 금테와 체력 막대
    if (!dressed) drawRankRing(ctx, v, e, x, y, r);
    // 장식(왕관·모자·솜사탕)이 머리 위로 올라온 만큼 약점 표식과 체력 막대를 올린다
    const lift = !dressed ? 0 : (e.rank === "boss" ? 20 : 7) * v.scale;
    const b = e.boss;
    if (b && b.shield > 0) {
      // 보호막: 무지개 띠 + 남은 쿠션 수만큼 점
      ctx.strokeStyle = INK;
      ctx.lineWidth = 9 * v.scale;
      ctx.beginPath();
      ctx.arc(x, y, r + 12 * v.scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineCap = "butt";
      ctx.lineWidth = 5.5 * v.scale;
      const cols = ["#ff5a5f", "#ffd23f", "#3ccf7a", "#3d8bff"];
      for (let k = 0; k < 4; k++) {
        ctx.strokeStyle = cols[k]!;
        ctx.beginPath();
        const a0 = time * 2 + (k * Math.PI) / 2;
        ctx.arc(x, y, r + 12 * v.scale, a0, a0 + Math.PI / 2);
        ctx.stroke();
      }
      // 남은 겹: 마름모 보석 (방울과 헷갈리지 않게 각지게)
      ctx.strokeStyle = INK;
      ctx.lineJoin = "round";
      for (let k = 0; k < b.shield; k++) {
        const gx = x + (k - (b.shield - 1) / 2) * 17 * v.scale;
        const gy = y + r + 21 * v.scale;
        const q = 7 * v.scale;
        ctx.beginPath();
        for (const [dx, dy] of [[0, -q], [q * 0.85, 0], [0, q], [-q * 0.85, 0]] as const) ctx.lineTo(gx + dx, gy + dy);
        ctx.closePath();
        ctx.lineWidth = 4 * v.scale;
        ctx.stroke();
        ctx.fillStyle = "#bff3ff";
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        for (const [dx, dy] of [[0, -q], [q * 0.3, 0], [-q * 0.85, 0]] as const) ctx.lineTo(gx + dx, gy + dy);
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
      // 화면 위쪽에 붙어 있으면 (울타리에 박힌 경우) 별을 몸 아래에 그린다 (HUD와 겹치지 않게)
      const sy = y - r < 70 * v.scale ? y + r + 10 * v.scale : y - r - 6 * v.scale;
      for (let k = 0; k < 5; k++) {
        const a = time * 4 + (k * Math.PI * 2) / 5;
        dizzyStar(ctx, x + Math.cos(a) * r * 0.9, sy + Math.sin(a) * r * 0.25, 8 * v.scale);
      }
    } else if (b && b.weak) {
      // 약점 색: 머리 위 공 표식 (그 색 공을 맞히면 큰 피해). 깜빡이는 테로 눈에 띄게
      const wy = y - r - (e.rank === "elite" ? 26 : 22) * v.scale - lift;
      const wr = Math.max(7, (e.rank === "boss" ? 13 : 10) * v.scale);
      // 아래를 가리키는 꼬리 → 흰 후광 → 공 (손에 든 공과 같은 그림이라 '이 공을 던지라'로 읽힌다)
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x - wr * 0.62, wy + wr * 0.8);
      ctx.lineTo(x + wr * 0.62, wy + wr * 0.8);
      ctx.lineTo(x, wy + wr * 1.75);
      ctx.closePath();
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(2, 3.5 * v.scale);
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      const beat = 0.5 + 0.5 * Math.sin(time * 6);
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(2, 4 * v.scale);
      ctx.beginPath();
      ctx.arc(x, wy, wr * 1.14, 0, Math.PI * 2);
      ctx.stroke();
      if (!drawBubble(ctx, b.weak, x, wy, wr, false)) glyph(ctx, b.weak, x, wy, wr);
      ctx.strokeStyle = `rgba(255,255,255,${0.75 * (1 - beat)})`;
      ctx.lineWidth = Math.max(1.5, 2 * v.scale);
      ctx.beginPath();
      ctx.arc(x, wy, wr * (1.25 + 0.4 * beat), 0, Math.PI * 2);
      ctx.stroke();
    }
    if (e.rank === "elite") {
      // 체력 막대: 화면 아래 막대와 같은 남색 테의 알약
      const w = r * 2.1;
      const h = Math.max(5, 7 * v.scale);
      const hx = x - w / 2;
      const hy = y - r - 13 * v.scale - lift;
      const o = Math.max(1.5, 2 * v.scale);
      const pill = (px: number, py: number, pw: number, ph: number): void => {
        ctx.beginPath();
        ctx.roundRect(px, py, pw, ph, ph / 2);
        ctx.fill();
      };
      ctx.fillStyle = INK;
      pill(hx - o, hy - o, w + o * 2, h + o * 2);
      ctx.fillStyle = "#4a3f7c";
      pill(hx, hy, w, h);
      const left = Math.max(0, Math.min(1, e.hp / e.maxHp));
      if (left > 0) {
        const fw = Math.max(h, w * left);
        ctx.fillStyle = left < 0.3 ? "#ff7a5c" : "#ffce4a";
        pill(hx, hy, fw, h);
        ctx.fillStyle = "rgba(255,255,255,0.6)";
        pill(hx + h * 0.35, hy + h * 0.16, Math.max(0, fw - h * 0.7), h * 0.28);
      }
    }
  }
}

/** 도감에서 보여 줄 색 (종류가 섞여 보이게 고른다) */
const DEX_COLOR: Record<string, Color> = { gray: "gray", stone: "blue", twin: "yellow", baby: "yellow", umbrella: "blue", squirt: "green", spiky: "red", runner: "yellow", chief_jelly: "blue", armored: "green", chameleon: "green", wool_giant: "red", rainbow_shepherd: "yellow", moon_bubble: "blue" };
/** 도감용 방울 한 마리: 판 안과 같은 그리기 함수로 그린다 (그림이 덜 읽혔으면 읽힌 뒤 다시 그린다) */
export function enemyPortrait(kind: string, rank: Enemy["rank"], trait: Enemy["trait"], size: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const radius = size * (rank !== "normal" ? 0.32 : kind === "baby" ? 0.29 : trait === "spiky" ? 0.32 : trait ? 0.29 : 0.38);
  // 엘리트도 보스로 그린다 (체력 막대 없이)
  const e = { id: 0, kind, rank: rank === "normal" ? rank : "boss", trait, color: DEX_COLOR[kind] ?? "red", x: 0, y: 0, vx: 1, vy: 0, radius, state: "walk", chainT: 0, chainDepth: 0, cause: null, wetT: 0, hp: 1, maxHp: 1, broken: true, dead: false } as unknown as Enemy;
  const off = trait === "sniper" ? -0.12 : 0;
  const v = { scale: 1, ox: size * (0.5 + off), camX: 0, camY: 0, oy: size * (rank !== "normal" || trait === "split" || trait === "guard" ? 0.6 : 0.52) };
  const draw = (): void => {
    if (!ctx) return;
    ctx.clearRect(0, 0, size, size);
    drawEnemy(ctx, v, trait === "guard" ? ({ ...e, trait: null }) : e, 0);
    // 우산은 덮는 범위 없이 우산만
    if (trait === "guard") sprite(ctx, ART.charms.umbrella ?? null, v.ox, v.oy, radius / CHARM_ART.r, CHARM_ART.cx, CHARM_ART.cy);
  };
  draw();
  for (const img of [ART.foes[kind], ART.charms[kind]]) if (img && !img.complete) void img.decode().then(draw, () => {});
  return c;
}

/** 위험 제단: 바닥의 붉은 원, 서 있는 만큼 차오르는 테, 남은 시간 */
function drawAltar(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const c = g.incident;
  if (!c || c.kind !== "altar" || c.state !== "open") return;
  const [x, y] = toScreen(v, c.x, c.y);
  const r = RULES.incidents.altar.radius * v.scale;
  ctx.save();
  sprite(ctx, ART.altar, x, y, r * 1.96);
  // 초의 불꽃 다섯
  for (let k = 0; k < 5; k++) {
    const a = ((k * 72 - 90) * Math.PI) / 180;
    const fx = x + Math.cos(a) * r * 0.727;
    const fy = y + Math.sin(a) * r * 0.727;
    const h = r * (0.2 + 0.035 * Math.sin(time * 11 + k * 2));
    for (const [s, col] of [[1, "#ff7a2c"], [0.55, "#fff0a0"]] as const) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(fx, fy - h * s * 1.25);
      ctx.quadraticCurveTo(fx + h * s * 0.75, fy, fx, fy + h * s * 0.3);
      ctx.quadraticCurveTo(fx - h * s * 0.75, fy, fx, fy - h * s * 1.25);
      ctx.fill();
    }
  }
  ctx.fillStyle = `rgba(255,90,140,${0.1 + 0.06 * Math.sin(time * 5)})`;
  ctx.strokeStyle = "#ff7ac3";
  ctx.lineWidth = Math.max(2, 3 * v.scale);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.setLineDash([8 * v.scale, 6 * v.scale]);
  ctx.stroke();
  ctx.setLineDash([]);
  if (c.hold > 0) {
    ctx.strokeStyle = "#ffe14d";
    ctx.lineWidth = Math.max(3, 7 * v.scale);
    ctx.beginPath();
    ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * c.hold) / RULES.incidents.altar.holdSeconds);
    ctx.stroke();
  }
  ctx.fillStyle = "#fff8e7";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `${Math.round(30 * v.scale)}px Jua, "Gowun Dodum", sans-serif`;
  ctx.lineJoin = "round";
  ctx.strokeStyle = INK;
  ctx.lineWidth = 7 * v.scale;
  ctx.strokeText(`! ${Math.ceil(c.left)}`, x, y);
  ctx.fillText(`! ${Math.ceil(c.left)}`, x, y);
  ctx.restore();
}

/** 장식 그림(web/art/charm-*)의 몸 반지름과 몸 가운데 (폭·높이에 대한 비율). tools/build-art.mjs의 charmSvg와 맞물린다 */
const CHARM_ART = { r: 48 / 160, cx: 80 / 160, cy: 102 / 160 };
const GUN_ART = { r: 98 / 160, cx: -34 / 160, cy: 60 / 132 };
/** 새 방울의 장식: 돌(바위 투구), 쌍둥이(꿰맨 자국과 구슬 둘), 아기(주름 모자), 우산(우산과 덮는 범위), 물총(물총과 조준선) */
function drawTrait(ctx: CanvasRenderingContext2D, v: View, e: Enemy, x: number, y: number, r: number, time: number): void {
  const charm = (name: string, dy = 0): void => sprite(ctx, ART.charms[name] ?? null, x, y + dy, r / CHARM_ART.r, CHARM_ART.cx, CHARM_ART.cy);
  if (e.trait === "heavy") charm("stone");
  else if (e.trait === "split") charm("twin", Math.sin(time * 6 + e.id) * r * 0.05);
  else if (e.kind === "baby") charm("baby");
  else if (e.trait === "guard") {
    if (!e.broken) {
      // 덮는 범위
      ctx.strokeStyle = "rgba(255,255,255,0.5)";
      ctx.fillStyle = "rgba(210,235,255,0.09)";
      ctx.lineWidth = Math.max(1, 2 * v.scale);
      ctx.setLineDash([7 * v.scale, 6 * v.scale]);
      ctx.beginPath();
      ctx.arc(x, y, RULES.traits.guardRadius * v.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }
    charm(e.broken ? "umbrella-broken" : "umbrella");
  } else if (e.trait === "sniper") {
    const aiming = (e.aimT ?? 0) > 0;
    const a = aiming ? e.aimAng! : Math.atan2(e.vy, e.vx);
    if (aiming) {
      // 조준선: 탄이 지나갈 길 (깜빡이며 진해진다)
      const len = RULES.traits.shotSpeed * RULES.traits.shotLife * v.scale;
      ctx.strokeStyle = `rgba(255,255,255,${0.35 + 0.4 * (1 - e.aimT! / RULES.traits.sniperAim)})`;
      ctx.lineWidth = Math.max(2, 3 * v.scale);
      ctx.setLineDash([10 * v.scale, 8 * v.scale]);
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 1.9, y + Math.sin(a) * r * 1.9);
      ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    // 물총: 겨누는 쪽으로 돌린다 (왼쪽을 볼 때는 위아래를 뒤집어 물통이 위에 오게). 겨눌 때 앞으로 내민다
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.scale(1, Math.cos(a) < 0 ? -1 : 1);
    sprite(ctx, ART.charms.squirt ?? null, aiming ? r * 0.18 : 0, r * 0.05, r / GUN_ART.r, GUN_ART.cx, GUN_ART.cy);
    ctx.restore();
  }
}

/** 한 번 그려 두고 되풀이해 붙이는 작은 그림 (별·위험 표식·빗금). 픽셀 크기마다 새로 그려 어느 해상도에서도 흐리지 않다 */
const stampCache = new Map<string, HTMLCanvasElement>();
function stampOf(name: string, w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const key = `${name}|${w}x${h}`;
  let c = stampCache.get(key);
  if (c) return c;
  if (stampCache.size > 80) stampCache.clear();
  c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const x = c.getContext("2d");
  if (!x) return null;
  draw(x);
  stampCache.set(key, c);
  return c;
}
/** 다섯 모 별 (어지러움·그로기·바닥 장식) */
function fiveStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  ctx.beginPath();
  for (let q = 0; q < 10; q++) {
    const a = turn - Math.PI / 2 + (q / 10) * Math.PI * 2;
    const d = q % 2 ? r * 0.52 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}
/** 도는 별 하나: 금빛 별에 남색 테와 윤기 */
function dizzyStar(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const s = Math.max(8, Math.round(r * 2.8));
  sprite(ctx, stampOf("dizzy", s, s, (c) => {
    const m = s / 2;
    const k = s / 2.8;
    c.lineJoin = "round";
    fiveStar(c, m, m, k, 0);
    c.strokeStyle = INK;
    c.lineWidth = k * 0.5;
    c.stroke();
    const g = c.createLinearGradient(0, m - k, 0, m + k);
    g.addColorStop(0, "#fffbd0");
    g.addColorStop(0.55, "#ffdf4a");
    g.addColorStop(1, "#ffb02e");
    c.fillStyle = g;
    c.fill();
  }), x, y, s);
}
/** 타들어 가는 심지의 불똥: 네 갈래 별 두 겹이 깜빡인다 */
function fuseSpark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number): void {
  const big = r * (1.5 + 0.35 * Math.sin(time * 22));
  ctx.fillStyle = "#ff8a2e";
  starShape(ctx, x, y, big, time * 5);
  ctx.fill();
  ctx.fillStyle = "#fff3a6";
  starShape(ctx, x, y, big * 0.62, time * 5 + 0.4);
  ctx.fill();
}

/** 엘리트·보스의 금테 */
function drawRankRing(ctx: CanvasRenderingContext2D, v: View, e: Enemy, x: number, y: number, r: number): void {
  // 남색 테 → 금 → 왼쪽 위 윤기
  const w = Math.max(2, (e.rank === "boss" ? 5 : 3.4) * v.scale);
  const R = r + 3 * v.scale;
  ctx.lineCap = "round";
  for (const [col, lw, from, to] of [[INK, w + 3 * v.scale, 0, Math.PI * 2], [e.rank === "boss" ? "#ffc53d" : "#f3cf7a", w, 0, Math.PI * 2], ["#fff6d2", w * 0.45, Math.PI * 1.02, Math.PI * 1.55]] as const) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.arc(x, y, R, from, to);
    ctx.stroke();
  }
}

/** 위험 빗금 무늬 (한 칸). 이어 붙여도 끊기지 않는다 */
function dangerHatch(u: number): HTMLCanvasElement | null {
  const s = Math.max(12, Math.round(30 * u));
  return stampOf("hatch", s, s, (c) => {
    c.strokeStyle = "rgba(255,150,120,0.34)";
    c.lineWidth = s * 0.3;
    for (const d of [-s, 0, s]) {
      c.beginPath();
      c.moveTo(d - s * 0.2, s * 1.2);
      c.lineTo(d + s * 1.2, -s * 0.2);
      c.stroke();
    }
  });
}
/** 위험 표식: 둥근 세모 안의 느낌표 */
function dangerSign(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  const s = Math.max(16, Math.round(r * 2.5));
  sprite(ctx, stampOf("danger", s, s, (c) => {
    const k = s / 2.5;
    c.translate(s / 2, s / 2 + k * 0.1);
    c.lineJoin = c.lineCap = "round";
    c.beginPath();
    c.moveTo(0, -k * 0.78);
    c.lineTo(k * 0.82, k * 0.6);
    c.lineTo(-k * 0.82, k * 0.6);
    c.closePath();
    c.strokeStyle = INK;
    c.lineWidth = k * 0.66;
    c.stroke();
    c.strokeStyle = c.fillStyle = "#ffd43b";
    c.lineWidth = k * 0.34;
    c.stroke();
    c.fill();
    c.strokeStyle = c.fillStyle = INK;
    c.lineWidth = k * 0.25;
    c.beginPath();
    c.moveTo(0, -k * 0.42);
    c.lineTo(0, k * 0.1);
    c.stroke();
    c.beginPath();
    c.arc(0, k * 0.46, k * 0.15, 0, Math.PI * 2);
    c.fill();
  }), x, y, s);
}

/** 보스·엘리트 공격 예고: 바닥 빨간 영역이 차오른다 (가득 차면 판정). 색만이 아니라 빗금과 느낌표로도 알린다. 탄은 솜사탕 뭉치 */
function drawHazards(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const u = v.scale;
  for (const h of g.hazards) {
    const k = Math.max(0, Math.min(1, 1 - h.t / h.total));
    const [x, y] = toScreen(v, h.x, h.y);
    const pulse = 0.5 + 0.5 * Math.sin(time * 18);
    ctx.save();
    ctx.translate(x, y);
    if (h.kind !== "circle") ctx.rotate(h.ang);
    // 판정 영역 (q: 차오른 비율)
    const area = (q: number): void => {
      ctx.beginPath();
      if (h.kind === "circle") ctx.arc(0, 0, h.r * u * q, 0, Math.PI * 2);
      else if (h.kind === "line") ctx.rect(0, -h.r * u, h.len * u * q, h.r * 2 * u);
      else {
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, h.len * u * q, -h.spread, h.spread);
        ctx.closePath();
      }
    };
    area(1);
    ctx.fillStyle = `rgba(255,50,70,${0.16 + 0.1 * k})`;
    ctx.fill();
    const tile = lowFx ? null : dangerHatch(u);
    const hatch = tile && ctx.createPattern(tile, "repeat");
    if (hatch) {
      ctx.fillStyle = hatch;
      ctx.fill();
    }
    // 차오르는 안쪽: 다 차면 터진다. 앞선에 밝은 줄
    area(k);
    ctx.fillStyle = `rgba(255,64,80,${0.34 + 0.2 * k})`;
    ctx.fill();
    ctx.strokeStyle = `rgba(255,214,190,${0.35 + 0.35 * k})`;
    ctx.lineWidth = Math.max(1.5, 2 * u);
    ctx.stroke();
    // 테두리는 실선: 무기 영역(토템·충격파)은 점선이라 위험 경고와 헷갈리지 않게. 남색 → 빨강 → 가는 밝은 줄
    area(1);
    ctx.lineJoin = "round";
    for (const [col, w] of [["rgba(23,15,58,0.8)", 8], [`rgba(255,${Math.round(70 + 40 * pulse)},88,1)`, 4.5], [`rgba(255,226,214,${0.3 + 0.5 * pulse})`, 1.4]] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = Math.max(1, w * u);
      ctx.stroke();
    }
    // 느낌표: 영역 가운데, 터질 때가 가까울수록 커지며 떤다
    const at = h.kind === "circle" ? 0 : h.kind === "line" ? h.len * 0.5 : h.len * 0.66;
    const room = h.kind === "circle" ? h.r : h.kind === "line" ? h.r * 1.5 : h.len * 0.66 * Math.sin(h.spread) * 1.4;
    const size = Math.min(17, room * 0.5) * (0.85 + 0.3 * k + 0.08 * pulse * k);
    if (size > 6) {
      ctx.translate(at * u, 0);
      if (h.kind !== "circle") ctx.rotate(-h.ang);
      dangerSign(ctx, 0, 0, size * u);
    }
    ctx.restore();
  }
  for (const s of g.shots) {
    const [x, y] = toScreen(v, s.x, s.y);
    const r = s.r * v.scale;
    // 물총알(물방울)과 보스의 솜사탕 뭉치. 그림 밖의 색 테와 붉은 테가 판정 크기다
    const water = s.r === RULES.traits.shotRadius;
    ctx.strokeStyle = PALETTE[s.color];
    ctx.lineWidth = Math.max(2, 3 * v.scale);
    if (water) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(s.vy, s.vx));
      sprite(ctx, ART.drop, 0, 0, r * 3.6, 0.667, 0.5);
      ctx.restore();
    } else {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(time * 3);
      sprite(ctx, ART.cotton, 0, 0, r * 2.35);
      ctx.restore();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(255,80,80,0.9)";
    ctx.lineWidth = Math.max(1, 1.5 * v.scale);
    ctx.beginPath();
    ctx.arc(x, y, r + 3 * v.scale, 0, Math.PI * 2);
    ctx.stroke();
  }
}

const NIGHT_TINT = ["rgba(150,70,230,0.24)", "rgba(255,96,150,0.22)", "rgba(16,30,110,0.42)"];

/**
 * 끝없는 밤의 깊은 밤 셋을 바닥 그림 위에 칠한다. 바닥을 배율에 맞춰 늘려 둘 때 한 번만 그리므로 매 프레임 값이 들지 않는다.
 *  1 보라색 한밤: 달무리와 초승달 · 2 분홍 새벽: 밑에서 밝아 오는 하늘과 구름 · 3 별바다: 은하수와 별자리
 * 방울·예고보다 눈에 띄지 않게 옅게 그린다.
 */
function paintNight(c: CanvasRenderingContext2D, night: number, w: number, h: number, u: number): void {
  // 황금비로 흩뿌린 자리 (늘 같은 그림)
  const at = (i: number, seed: number): [number, number] => [(((i + seed) * 0.6180339) % 1) * w, (((i + seed) * 0.7548776) % 1) * h];
  const glow = (x: number, y: number, r: number, col: string, a: number): void => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, `${col.slice(0, 7)}00`);
    c.globalAlpha = a;
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
    c.globalAlpha = 1;
  };
  const stars = (n: number, seed: number, col: string, alpha: number): void => {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const [x, y] = at(i, seed);
      c.globalAlpha = alpha * (0.55 + 0.45 * ((i * 0.37) % 1));
      if (i % 4 === 0) starShape(c, x, y, (7 + (i % 3) * 3) * u, 0);
      else {
        c.beginPath();
        c.arc(x, y, (1.4 + (i % 3) * 0.7) * u, 0, Math.PI * 2);
      }
      c.fill();
    }
    c.globalAlpha = 1;
  };
  c.save();
  if (night === 1) {
    const g = c.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "rgba(96,40,190,0.42)");
    g.addColorStop(0.5, "rgba(150,70,230,0.18)");
    g.addColorStop(1, "rgba(70,30,160,0.46)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 7; i++) {
      const [x, y] = at(i, 3);
      const r = (46 + (i % 3) * 16) * u;
      glow(x, y, r * 3.4, "#c79bff", 0.24);
      // 초승달: 큰 원에서 비킨 원을 뺀 모양
      c.fillStyle = "#e6ccff";
      c.globalAlpha = 0.2;
      c.beginPath();
      c.arc(x, y, r, 0.6, Math.PI * 2 - 1.5);
      c.arc(x + r * 0.42, y - r * 0.2, r * 0.86, Math.PI * 2 - 1.75, 0.95, true);
      c.fill();
      c.globalAlpha = 1;
    }
    stars(70, 11, "#f0dcff", 0.4);
  } else if (night === 2) {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(110,36,140,0.32)");
    g.addColorStop(0.55, "rgba(214,70,150,0.2)");
    g.addColorStop(1, "rgba(255,110,160,0.24)");
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    glow(w * 0.5, h, w * 0.42, "#ff9fb8", 0.16);
    // 새벽 구름: 납작한 뭉게구름
    for (let i = 0; i < 15; i++) {
      const [x, y] = at(i, 5);
      const r = (24 + (i % 4) * 9) * u;
      c.fillStyle = i % 2 ? "#ffd3dc" : "#ffb3cf";
      c.globalAlpha = 0.13;
      c.beginPath();
      for (const [dx, dy, k] of [[-1.7, 0.25, 0.62], [-0.8, -0.15, 0.95], [0.3, -0.4, 1.15], [1.3, 0, 0.8], [2, 0.3, 0.5]] as const) {
        c.moveTo(x + dx * r + r * k, y + dy * r);
        c.arc(x + dx * r, y + dy * r, r * k, 0, Math.PI * 2);
      }
      c.roundRect(x - r * 2.3, y + r * 0.15, r * 4.8, r * 0.7, r * 0.35);
      c.fill();
    }
    stars(26, 17, "#fff0d8", 0.35);
  } else {
    c.fillStyle = "rgba(12,24,96,0.5)";
    c.fillRect(0, 0, w, h);
    // 은하수: 비스듬한 띠를 따라 빛 무리
    for (let i = 0; i < 26; i++) {
      const q = i / 25;
      glow(w * q, h * (0.86 - 0.72 * q) + Math.sin(i * 2.3) * 60 * u, (150 + (i % 4) * 46) * u, ["#6f8dff", "#b07bff", "#58c9f0"][i % 3]!, 0.11);
    }
    stars(210, 23, "#fff6d8", 0.62);
    // 별자리: 별 몇을 잇는 가는 선
    c.strokeStyle = "rgba(190,215,255,0.26)";
    c.lineWidth = 1.6 * u;
    for (let i = 0; i < 8; i++) {
      const [x, y] = at(i, 31);
      const pts = [[-90, 20], [-38, -34], [14, -10], [52, -58], [104, -26], [66, 34]].map(([dx, dy]) => [x + dx! * u * (i % 2 ? -1 : 1), y + dy! * u * (0.8 + (i % 3) * 0.25)] as const);
      c.beginPath();
      for (const [px, py] of pts) c.lineTo(px, py);
      c.stroke();
      c.fillStyle = "rgba(255,248,215,0.62)";
      pts.forEach(([px, py], k) => {
        starShape(c, px, py, (k % 2 ? 6 : 9) * u, 0);
        c.fill();
      });
    }
  }
  c.restore();
}

/** 대장 스테이지의 바닥 한가운데에 까는 큰 무늬. 멀리서도 '여기는 대장 자리'로 읽히게, 방울보다는 옅게 */
function paintBossFloor(c: CanvasRenderingContext2D, n: number, w: number, h: number, u: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const disc = (r: number, stops: [number, string][]): void => {
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
    for (const [k, col] of stops) g.addColorStop(k, col);
    c.fillStyle = g;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.fill();
  };
  const ring = (r: number, lw: number, col: string): void => {
    c.strokeStyle = col;
    c.lineWidth = lw * u;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
  };
  if (n === 5) {
    // 솜사탕 성: 뭉게뭉게 테두리를 두른 분홍 융단과 네 귀퉁이의 솜사탕
    c.fillStyle = "rgba(255,110,190,0.10)";
    c.fillRect(0, 0, w, h);
    const R = 360 * u;
    c.fillStyle = "rgba(255,170,222,0.17)";
    c.beginPath();
    for (let k = 0; k < 20; k++) {
      const a = (k / 20) * Math.PI * 2;
      const x = cx + Math.cos(a) * R;
      const y = cy + Math.sin(a) * R;
      c.moveTo(x + 66 * u, y);
      c.arc(x, y, 66 * u, 0, Math.PI * 2);
    }
    c.fill();
    disc(R, [[0, "rgba(118,34,126,0.6)"], [0.8, "rgba(96,30,116,0.56)"], [1, "rgba(120,44,136,0.5)"]]);
    ring(R * 0.9, 5, "rgba(255,196,232,0.32)");
    ring(R * 0.82, 2.5, "rgba(255,196,232,0.22)");
    // 돌돌 말린 사탕 무늬
    c.strokeStyle = "rgba(255,190,232,0.16)";
    c.lineWidth = 24 * u;
    c.lineCap = "round";
    for (let k = 0; k < 6; k++) {
      c.beginPath();
      for (let q = 0; q <= 16; q++) {
        const a = (k / 6) * Math.PI * 2 + (q / 16) * 1.5;
        const d = R * (0.16 + (q / 16) * 0.58);
        c.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d);
      }
      c.stroke();
    }
    for (const [sx, sy] of [[0.1, 0.16], [0.9, 0.16], [0.1, 0.84], [0.9, 0.84]] as const) {
      c.fillStyle = "rgba(255,190,230,0.2)";
      c.beginPath();
      for (const [dx, dy, r] of [[-1, 0.2, 0.7], [-0.2, -0.4, 0.95], [0.75, -0.1, 0.8], [0.1, 0.45, 0.8]] as const) {
        c.moveTo(w * sx + dx * 74 * u + r * 74 * u, h * sy + dy * 74 * u);
        c.arc(w * sx + dx * 74 * u, h * sy + dy * 74 * u, r * 74 * u, 0, Math.PI * 2);
      }
      c.fill();
    }
  } else if (n === 10) {
    // 달빛 무도회: 바닥에 비친 큰 보름달, 달의 바다, 비스듬히 내려오는 달빛 줄기
    c.fillStyle = "rgba(20,24,110,0.34)";
    c.fillRect(0, 0, w, h);
    const R = 330 * u;
    c.save();
    c.translate(cx, cy);
    c.rotate(-0.55);
    for (const [x, bw] of [[-560, 120], [-300, 70], [250, 90], [520, 150]] as const) {
      const g = c.createLinearGradient(x * u, 0, (x + bw) * u, 0);
      g.addColorStop(0, "rgba(190,210,255,0)");
      g.addColorStop(0.5, "rgba(190,210,255,0.13)");
      g.addColorStop(1, "rgba(190,210,255,0)");
      c.fillStyle = g;
      c.fillRect(x * u, -w, bw * u, w * 2);
    }
    c.restore();
    disc(R * 1.5, [[0, "rgba(150,170,255,0.16)"], [0.66, "rgba(150,170,255,0.16)"], [1, "rgba(150,170,255,0)"]]);
    disc(R, [[0, "rgba(104,116,200,0.4)"], [1, "rgba(76,88,176,0.44)"]]);
    ring(R, 6, "rgba(226,234,255,0.34)");
    c.fillStyle = "rgba(34,34,110,0.5)";
    for (const [dx, dy, r] of [[-130, -90, 66], [70, -150, 38], [150, 20, 82], [-60, 110, 92], [110, 180, 40], [-210, 40, 34]] as const) {
      c.beginPath();
      c.arc(cx + dx * u, cy + dy * u, r * u, 0, Math.PI * 2);
      c.fill();
    }
    // 달 둘레를 도는 별과 달 모양
    c.fillStyle = "rgba(255,240,190,0.4)";
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      starShape(c, cx + Math.cos(a) * R * 1.17, cy + Math.sin(a) * R * 1.17, (k % 3 ? 6 : 13) * u, a);
      c.fill();
    }
  } else {
    // 무지개 궁전: 가운데서 퍼지는 무지개 고리와 금빛 햇살, 왕관
    c.fillStyle = "rgba(70,40,130,0.26)";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "rgba(255,214,120,0.07)";
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      c.beginPath();
      c.moveTo(cx, cy);
      c.lineTo(cx + Math.cos(a - 0.09) * w, cy + Math.sin(a - 0.09) * w);
      c.lineTo(cx + Math.cos(a + 0.09) * w, cy + Math.sin(a + 0.09) * w);
      c.fill();
    }
    ["255,96,120", "255,170,80", "255,226,100", "96,226,150", "90,170,255", "176,120,255"].forEach((col, i) => ring((390 - i * 27) * u, 27, `rgba(${col},0.19)`));
    disc(240 * u, [[0, "rgba(64,38,120,0.6)"], [1, "rgba(52,34,112,0.55)"]]);
    ring(404 * u, 4, "rgba(255,240,200,0.32)");
    ring(238 * u, 4, "rgba(255,240,200,0.3)");
    c.fillStyle = "rgba(255,216,110,0.34)";
    c.strokeStyle = "rgba(255,244,200,0.4)";
    c.lineWidth = 5 * u;
    c.lineJoin = "round";
    c.beginPath();
    for (const [dx, dy] of [[-104, 74], [-126, -52], [-54, 4], [0, -92], [54, 4], [126, -52], [104, 74]] as const) c.lineTo(cx + dx * u, cy + dy * u);
    c.closePath();
    c.fill();
    c.stroke();
  }
}

/** 스테이지마다 바닥에 흩뿌리는 무늬: 그 스테이지의 이름에 맞춘 것 (개울=물방울, 꽃밭=꽃잎, 골짜기=구름, 블록=결정, 돌풍=바람결) */
const FLOOR_MOTIF: Record<number, readonly ("drop" | "petal" | "cloud" | "gem" | "wind")[]> = {
  2: ["drop"], 3: ["petal"], 4: ["cloud"], 6: ["petal"], 7: ["gem"], 8: ["wind"], 9: ["drop"], 11: ["drop", "cloud"], 12: ["petal", "wind"], 13: ["gem", "wind"], 14: ["petal", "cloud"],
};
/** 구간이 저물어 가는 색: 구간 안에서 뒤로 갈수록 조금씩 짙게 덮는다 (남색→보라 기운, 보라→자주 기운, 청록→남색 기운) */
const BAND_TINT = ["120,60,190", "190,40,130", "40,60,190"];
function paintStage(c: CanvasRenderingContext2D, n: number, w: number, h: number, u: number): void {
  if (n < 1 || n > 15) return;
  c.save();
  if (n % 5 === 0) {
    // 방울·붉은 예고가 묻히지 않는 세기로 (점검: 바닥 밝기를 앞 스테이지의 1.5배 안쪽으로)
    c.globalAlpha = 0.62;
    paintBossFloor(c, n, w, h, u);
  } else {
    const step = (n - 1) % 5;
    if (step > 0) {
      c.fillStyle = `rgba(${BAND_TINT[Math.floor((n - 1) / 5)]},${(0.035 * step).toFixed(3)})`;
      c.fillRect(0, 0, w, h);
    }
    c.lineCap = c.lineJoin = "round";
    (FLOOR_MOTIF[n] ?? []).forEach((kind, m) => {
      const count = kind === "cloud" ? 13 : kind === "wind" ? 18 : 34;
      for (let i = 0; i < count; i++) {
        const x = ((i * 0.6180339 + m * 0.37 + n * 0.11) % 1) * w;
        const y = ((i * 0.7548776 + m * 0.53 + n * 0.07) % 1) * h;
        const s = (0.75 + ((i * 0.37) % 1) * 0.7) * u;
        c.save();
        c.translate(x, y);
        if (kind === "cloud") {
          c.fillStyle = "rgba(205,215,255,0.085)";
          c.beginPath();
          for (const [dx, dy, r] of [[-62, 10, 26], [-26, -10, 38], [22, -16, 44], [66, 8, 28]] as const) {
            c.moveTo((dx + r) * s, dy * s);
            c.arc(dx * s, dy * s, r * s, 0, Math.PI * 2);
          }
          c.rect(-66 * s, 8 * s, 132 * s, 27 * s);
          c.fill("nonzero");
        } else if (kind === "petal") {
          c.rotate(i * 2.4);
          c.fillStyle = i % 3 ? "rgba(255,168,214,0.17)" : "rgba(255,226,150,0.15)";
          c.beginPath();
          c.moveTo(0, -17 * s);
          c.quadraticCurveTo(15 * s, -6 * s, 0, 17 * s);
          c.quadraticCurveTo(-15 * s, -6 * s, 0, -17 * s);
          c.fill();
        } else if (kind === "drop") {
          c.fillStyle = "rgba(140,220,255,0.15)";
          c.beginPath();
          c.moveTo(0, -20 * s);
          c.quadraticCurveTo(15 * s, 0, 11 * s, 9 * s);
          c.arc(0, 8 * s, 11.5 * s, 0.1, Math.PI - 0.1);
          c.quadraticCurveTo(-15 * s, 0, 0, -20 * s);
          c.fill();
        } else if (kind === "gem") {
          c.rotate(i * 1.3);
          c.fillStyle = "rgba(190,180,255,0.13)";
          c.strokeStyle = "rgba(220,214,255,0.2)";
          c.lineWidth = 2 * s;
          c.beginPath();
          for (const [dx, dy] of [[0, -20], [12, -5], [8, 17], [-8, 17], [-12, -5]] as const) c.lineTo(dx * s, dy * s);
          c.closePath();
          c.fill();
          c.stroke();
          c.beginPath();
          c.moveTo(0, -20 * s);
          c.lineTo(0, 17 * s);
          c.stroke();
        } else {
          c.strokeStyle = "rgba(214,232,255,0.13)";
          c.lineWidth = 5 * s;
          c.beginPath();
          c.moveTo(-90 * s, 8 * s);
          c.quadraticCurveTo(-20 * s, -14 * s, 46 * s, 0);
          c.arc(48 * s, -19 * s, 19 * s, Math.PI / 2, -Math.PI * 0.8, true);
          c.moveTo(-60 * s, 26 * s);
          c.quadraticCurveTo(0, 12 * s, 64 * s, 24 * s);
          c.stroke();
        }
        c.restore();
      }
    });
  }
  c.restore();
}

/** 깊은 밤의 살아 있는 부분: 몇 별만 반짝인다. 바닥 그림이 아직 없을 때는 색만 덮는다 */
function drawNight(ctx: CanvasRenderingContext2D, g: Game, x: number, y: number, w: number, h: number, scale: number, time: number, baked: boolean): void {
  const night = g.stage?.night ?? 0;
  if (!night) return;
  if (!baked) {
    ctx.fillStyle = NIGHT_TINT[Math.min(3, night) - 1]!;
    ctx.fillRect(x, y, w, h);
    return;
  }
  if (lowFx) return;
  ctx.fillStyle = ["#f0dcff", "#ffe6c8", "#fff6d8"][Math.min(3, night) - 1]!;
  for (let i = 0; i < 30; i++) {
    const sx = x + ((i * 0.6180339 + 0.21) % 1) * w;
    const sy = y + ((i * 0.7548776 + 0.43) % 1) * h;
    if (sx < 0 || sy < 0 || sx > ctx.canvas.width || sy > ctx.canvas.height) continue;
    const tw = Math.sin(time * 1.7 + i * 2.1);
    if (tw <= 0) continue;
    ctx.globalAlpha = tw * 0.5;
    starShape(ctx, sx, sy, (4 + 7 * tw) * scale, 0);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 스테이지 묶음마다 바닥 그림을 바꾼다 (1~5 남색 밤, 6~10 보라 놀이방, 11~15 청록 물가, 16~ 끝없는 밤) */
const stageNo = (g: Game): number => Number(/\d+/.exec(g.stage?.id ?? "")?.[0] ?? 1);
const floorTheme = (n: number): number => Math.min(ART.floors.length - 1, Math.max(0, Math.floor((n - 1) / 5)));

/** 다 그린(또는 그리는 중인) 바닥 한 장. bands만큼 그렸다 */
interface Floor {
  canvas: HTMLCanvasElement;
  x: CanvasRenderingContext2D;
  img: HTMLImageElement;
  /** 크기를 뺀 이름 (판 크기·스테이지·밤) */
  id: string;
  rs: number;
  stage: number;
  night: number;
  bands: number;
}
/** 바닥을 이만큼의 가로 띠로 나눠 칠한다: 통째로 칠하면 한 번에 40~90ms가 들어 스테이지 시작이 툭 끊겼다 */
const FLOOR_BANDS = 16;
let floorNow: Floor | null = null;
let floorNext: Floor | null = null;

const floorScale = (aw: number, ah: number, scale: number): number => Math.min(scale, Math.sqrt(6_000_000 / (aw * ah)));
const floorId = (aw: number, ah: number, stage: number, night: number): string => `${aw}x${ah}n${night}s${stage}`;

function newFloor(aw: number, ah: number, scale: number, stage: number, night: number): Floor | null {
  const img = ART.floors[floorTheme(stage)];
  if (typeof document === "undefined" || !img || !ready(img)) return null;
  const rs = floorScale(aw, ah, scale);
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(aw * rs);
  canvas.height = Math.ceil(ah * rs);
  // 여러 번 읽어도 그래픽 카드에 남아 있게 (willReadFrequently를 안 적으면 브라우저가 느린 쪽으로 옮긴다)
  const x = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
  if (!x) return null;
  x.imageSmoothingQuality = "high";
  return { canvas, x, img, id: floorId(aw, ah, stage, night), rs, stage, night, bands: 0 };
}

/** 바닥을 from번 띠부터 to번 띠 앞까지 칠한다 (띠 끝은 픽셀에 딱 맞아 이음매가 없다) */
function paintFloor(f: Floor, to: number): void {
  const { x, canvas: c } = f;
  const y0 = Math.floor((c.height * f.bands) / FLOOR_BANDS);
  const y1 = Math.floor((c.height * to) / FLOOR_BANDS);
  x.save();
  x.beginPath();
  x.rect(0, y0, c.width, y1 - y0);
  x.clip();
  x.drawImage(f.img, 0, 0, c.width, c.height);
  if (floorTheme(f.stage) < 3) paintStage(x, f.stage, c.width, c.height, f.rs);
  if (f.night > 0) paintNight(x, Math.min(3, f.night), c.width, c.height, f.rs);
  x.restore();
  f.bands = to;
}

/**
 * 다음에 쓸 바닥을 메뉴가 떠 있는 동안 한 프레임에 한 띠씩 미리 칠한다 (정비 화면 → 다음 스테이지, 제목·캐릭터 선택 → 1스테이지).
 * 다 칠하기 전에 판이 시작되면 남은 띠만 마저 칠한다.
 */
export function prepareFloor(stage: number, night: number, cw: number, ch: number): void {
  const { w: aw, h: ah } = RULES.arena;
  const scale = computeScale(cw, ch);
  const id = floorId(aw, ah, stage, night);
  const rs = floorScale(aw, ah, scale);
  if (floorNow?.id === id && floorNow.rs >= rs) return;
  if (floorNext?.id !== id || floorNext.rs !== rs) {
    floorNext = newFloor(aw, ah, scale, stage, night);
    return;
  }
  if (floorNext.bands >= FLOOR_BANDS) return;
  paintFloor(floorNext, floorNext.bands + 1);
  // 그리기 명령은 쓰일 때까지 미뤄진다: 한 점을 읽어 이 띠를 지금 칠하게 한다 (안 읽으면 판 첫 프레임에 몰려 나눈 보람이 없었다)
  floorNext.x.getImageData(0, 0, 1, 1);
}

/**
 * 바닥 그림(web/art/floorN.webp)을 화면 배율에 맞춰 한 번 늘려 둔다 (매 프레임 큰 그림을 늘리지 않게).
 * 600만 픽셀을 넘지 않는 배율까지만 만들고 그 위로는 늘려 붙인다.
 * 판 도중에 해상도가 낮아지면 큰 것을 그대로 쓴다: 느려서 낮춘 순간에 새로 칠하면 더 끊긴다.
 */
function grassImage(aw: number, ah: number, scale: number, night: number, stage: number): Floor | null {
  const id = floorId(aw, ah, stage, night);
  const rs = floorScale(aw, ah, scale);
  if (floorNow?.id === id && floorNow.rs >= rs) return floorNow;
  const f = floorNext?.id === id && floorNext.rs >= rs ? floorNext : newFloor(aw, ah, scale, stage, night);
  if (!f) return null;
  if (f.bands < FLOOR_BANDS) paintFloor(f, FLOOR_BANDS);
  if (f === floorNext) floorNext = null;
  floorNow = f;
  return f;
}

/** 바닥에 드리운 그림자 (물건이 바닥에 놓여 보이게). 부드럽게 번진 그림 한 장을 늘려 쓴다 */
function groundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number): void {
  if (ready(ART.shadow)) ctx.drawImage(ART.shadow, x - rx * 1.3, y - ry * 1.3, rx * 2.6, ry * 2.6);
}

/** 그림 한 장을 (x, y)에 가운데 맞춰 그린다. ax, ay는 그림 안에서 기준점의 위치(0~1) */
function sprite(ctx: CanvasRenderingContext2D, img: HTMLImageElement | HTMLCanvasElement | null, x: number, y: number, w: number, ax = 0.5, ay = 0.5): void {
  if (!img || (img instanceof HTMLImageElement && !ready(img))) return;
  const h = img instanceof HTMLImageElement ? (w * img.naturalHeight) / img.naturalWidth : (w * img.height) / img.width;
  ctx.drawImage(img, x - w * ax, y - h * ay, w, h);
}

/** 그림이 없는 주인공: 다른 주인공 그림에 색만 돌린 것을 한 번 구워 둔다 */
const placeholderCache = new Map<string, HTMLCanvasElement>();
function placeholderHero(id: string): HTMLImageElement | HTMLCanvasElement | null {
  const ph = PLACEHOLDER[id];
  const base = ART.heroes[ph?.base ?? "shepherd"] ?? null;
  if (!ready(base)) return null;
  if (!ph) return base;
  let c = placeholderCache.get(id);
  if (!c) {
    c = document.createElement("canvas");
    c.width = base.naturalWidth;
    c.height = base.naturalHeight;
    const cx = c.getContext("2d");
    if (!cx) return base;
    cx.filter = ph.filter;
    cx.drawImage(base, 0, 0);
    placeholderCache.set(id, c);
  }
  return c;
}

/**
 * 새순 화분의 꽃밭: 자라는 동안은 작은 새순, 피면 덩굴 테두리(물결 선)와 꽃. 범위와 상태를 모양으로 알아본다 (색에만 기대지 않는다).
 * 시들기 직전에는 옅어지며 깜빡인다.
 */
function drawFlowers(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const u = v.scale;
  // 꽃밭 안에서 체력이 차는 동안: 머리 위로 떠오르는 초록 십자
  const p = g.player;
  if (!p.dead && p.hp < p.maxHp && g.flowers.some((f) => f.grow <= 0 && (f.weapon.level.params.heal ?? 0) > 0 && Math.hypot(p.x - f.x, p.y - f.y) <= f.radius)) {
    const [px, py] = toScreen(v, p.x, p.y);
    ctx.fillStyle = "#9dff7a";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5 * u;
    for (let k = 0; k < 3; k++) {
      const rise = (time * 0.9 + k / 3) % 1;
      const x = px + (k - 1) * 17 * u;
      const y = py - (16 + rise * 34) * u;
      const a = 6 * u;
      const b = 2.2 * u;
      ctx.globalAlpha = 1 - rise * 0.8;
      ctx.beginPath();
      for (const [dx, dy] of [[-b, -a], [b, -a], [b, -b], [a, -b], [a, b], [b, b], [b, a], [-b, a], [-b, b], [-a, b], [-a, -b], [-b, -b]] as const) ctx.lineTo(x + dx, y + dy);
      ctx.closePath();
      ctx.stroke();
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const f of g.flowers) {
    const [x, y] = toScreen(v, f.x, f.y);
    const bloom = f.grow <= 0;
    const open = bloom ? 1 : 1 - f.grow / f.growTotal;
    ctx.globalAlpha = bloom && f.t < 1 && Math.floor(time * 8) % 2 ? 0.45 : 1;
    const R = f.radius * u * (0.25 + 0.75 * open);
    // 덩굴 테두리
    ctx.beginPath();
    for (let q = 0; q <= 72; q++) {
      const a = (q / 72) * Math.PI * 2;
      const d = R * (1 + 0.035 * Math.sin(a * 12 + time * 2));
      ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    ctx.fillStyle = "rgba(110,220,130,0.13)";
    if (bloom && !lowFx) ctx.fill();
    ctx.strokeStyle = "rgba(190,255,170,0.85)";
    ctx.lineWidth = 2.5 * u;
    ctx.stroke();
    // 테두리의 잎
    const leaves = lowFx ? 5 : 10;
    ctx.fillStyle = "#8be05a";
    for (let k = 0; k < leaves; k++) {
      const a = (k / leaves) * Math.PI * 2 + 0.3;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * R, y + Math.sin(a) * R, 7 * u, 3.5 * u, a + 1.2, 0, Math.PI * 2);
      ctx.fill();
    }
    // 가운데 꽃 (피기 전에는 새순 두 잎)
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2 * u;
    if (bloom) {
      ctx.fillStyle = "#ffc9e4";
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2 + time * 0.3;
        ctx.beginPath();
        ctx.ellipse(x + Math.cos(a) * 11 * u, y + Math.sin(a) * 11 * u, 9 * u, 6 * u, a, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = "#ffcf3d";
      ctx.beginPath();
      ctx.arc(x, y, 7 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillStyle = "#8be05a";
      for (const s of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(x + s * 7 * u * (0.5 + open), y - 8 * u * open, 9 * u * (0.5 + open / 2), 5 * u, s * -0.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
}

/** 네 갈래 별 */
function starShape(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, turn: number): void {
  ctx.beginPath();
  for (let q = 0; q < 8; q++) {
    const a = turn + (q / 8) * Math.PI * 2;
    const d = q % 2 ? r * 0.38 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
}

/** 번개 줄: 같은 줄의 방울을 이은 차례대로 지그재그 선으로. 끊기기 직전에는 깜빡인다 */
function drawWires(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const lines = new Map<number, Enemy[]>();
  for (const e of g.enemies) {
    if (!e.link || e.dead) continue;
    const l = lines.get(e.link.id);
    if (l) l.push(e);
    else lines.set(e.link.id, [e]);
  }
  if (lines.size === 0) return;
  const u = v.scale;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const list of lines.values()) {
    list.sort((a, b) => a.link!.ord - b.link!.ord);
    ctx.globalAlpha = list[0]!.link!.t < 1 && Math.floor(time * 10) % 2 ? 0.35 : 0.9;
    ctx.beginPath();
    list.forEach((e, i) => {
      const [x, y] = toScreen(v, e.x, e.y);
      if (i === 0) return ctx.moveTo(x, y);
      const [px, py] = toScreen(v, list[i - 1]!.x, list[i - 1]!.y);
      const dx = x - px;
      const dy = y - py;
      const d = Math.hypot(dx, dy) || 1;
      const n = Math.max(2, Math.min(8, Math.round(d / (28 * u))));
      for (let k = 1; k < n; k++) {
        const off = (k % 2 ? 1 : -1) * 6 * u * (lowFx ? 1 : 0.7 + 0.3 * Math.sin(time * 18 + k));
        ctx.lineTo(px + (dx * k) / n - (dy / d) * off, py + (dy * k) / n + (dx / d) * off);
      }
      ctx.lineTo(x, y);
    });
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8.5 * u;
    ctx.stroke();
    // 노란 줄에 보라 빛 테 (파직의 전선 색)
    ctx.strokeStyle = "#9a6bff";
    ctx.lineWidth = 5.5 * u;
    ctx.stroke();
    ctx.strokeStyle = "#ffe14d";
    ctx.lineWidth = 2.5 * u;
    ctx.stroke();
    // 이은 자리: 마름모 꼭지
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5 * u;
    for (const e of list) {
      const [x, y] = toScreen(v, e.x, e.y);
      const top = y - e.radius * u - 4 * u;
      ctx.beginPath();
      ctx.moveTo(x, top - 6 * u);
      ctx.lineTo(x + 4 * u, top);
      ctx.lineTo(x, top + 6 * u);
      ctx.lineTo(x - 4 * u, top);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/** 방울 갑옷의 겹 수와 바뀐 때 (다시 찬 겹이 안에서 부풀어 나오는 데 쓴다. 화면 전용) */
const armorSeen = { n: 0, at: -9 };
/** 방울 갑옷: 남은 겹만큼 방울막이 몸을 감싸고, 발밑 하트가 채운 겹과 빈 겹을 보여 준다 (색 없이도 센다) */
function drawArmor(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const w = g.weapons.find((x) => x.level.params.armor);
  if (!w || g.player.dead) return;
  const n = w.charge ?? 0;
  const cap = w.level.params.cap ?? 1;
  if (n !== armorSeen.n) {
    if (n > armorSeen.n) armorSeen.at = time;
    armorSeen.n = n;
  }
  const u = v.scale;
  const [x, y] = toScreen(v, g.player.x, g.player.y);
  const base = g.player.radius + 10;
  const born = Math.min(1, Math.max(0, (time - armorSeen.at) / 0.35));
  for (let k = n - 1; k >= 0; k--) {
    // 새로 생긴 바깥 겹은 살짝 넘쳤다가 제자리로
    const grow = k === n - 1 && !lowFx ? 0.55 + 0.45 * born + 0.25 * Math.sin(born * Math.PI) : 1;
    const r = (base + k * 6 + (lowFx ? 0 : Math.sin(time * 3 + k) * 0.6)) * grow * u;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    if (k === n - 1) {
      ctx.fillStyle = "rgba(150,232,255,0.14)";
      ctx.fill();
    }
    // 바깥 겹만 또렷하게, 안쪽 겹은 옅게 (다섯 겹이면 과녁처럼 어지러웠다)
    const outer = k === n - 1;
    ctx.strokeStyle = outer ? "rgba(23,15,58,0.8)" : "rgba(23,15,58,0.4)";
    ctx.lineWidth = (outer ? 5 : 3.4) * u;
    ctx.stroke();
    ctx.strokeStyle = outer ? "#bff4ff" : "rgba(191,244,255,0.6)";
    ctx.lineWidth = (outer ? 2.6 : 1.4) * u;
    ctx.stroke();
  }
  if (n > 0) {
    // 막의 윤기
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineCap = "round";
    ctx.lineWidth = 3 * u;
    ctx.beginPath();
    ctx.arc(x, y, (base + (n - 1) * 6 - 4) * u, Math.PI * 1.12, Math.PI * 1.32);
    ctx.stroke();
  }
  const s = 5.4 * u;
  const hy = y + (base + (cap - 1) * 6 + 9) * u;
  for (let k = 0; k < cap; k++) {
    const hx = x + (k - (cap - 1) / 2) * s * 2.3;
    ctx.beginPath();
    ctx.moveTo(hx, hy + s * 0.95);
    ctx.bezierCurveTo(hx - s * 1.7, hy - s * 0.2, hx - s * 0.9, hy - s * 1.35, hx, hy - s * 0.45);
    ctx.bezierCurveTo(hx + s * 0.9, hy - s * 1.35, hx + s * 1.7, hy - s * 0.2, hx, hy + s * 0.95);
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3.4 * u;
    ctx.stroke();
    ctx.fillStyle = k < n ? "#ff5a90" : "#4b4386";
    ctx.fill();
  }
}

/** 저금통: 발밑의 반원 눈금이 금빛으로 차오르고 끝에 동전이 얹힌다. 다 차면 눈금 둘레가 숨 쉬듯 빛난다 */
function drawBankGauge(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const w = g.weapons.find((x) => x.level.params.bankpop);
  if (!w || g.player.dead) return;
  const full = Math.min(1, (w.charge ?? 0) / (w.level.params.need ?? 1));
  const u = v.scale;
  const [x, y] = toScreen(v, g.player.x, g.player.y);
  const r = (g.player.radius + 13) * u;
  const from = Math.PI * 0.86;
  const span = Math.PI * 0.72;
  const bow = (to: number, width: number, color: string): void => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width * u;
    ctx.beginPath();
    ctx.arc(x, y, r, from - span * to, from);
    ctx.stroke();
  };
  ctx.lineCap = "round";
  if (full >= 1) {
    ctx.globalAlpha = lowFx ? 0.4 : 0.35 + 0.2 * Math.sin(time * 7);
    bow(1, 15, "#ffe14d");
    ctx.globalAlpha = 1;
  }
  bow(1, 9, INK);
  bow(1, 5, "#4b4386");
  if (full > 0) bow(full, 5, full >= 1 ? "#ffe14d" : "#ffb92e");
  // 네 칸 눈금: 얼마나 남았는지 색 없이도 보인다
  ctx.strokeStyle = INK;
  ctx.lineCap = "butt";
  ctx.lineWidth = 1.6 * u;
  for (let k = 1; k < 4; k++) {
    const a = from - (span * k) / 4;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * (r - 2.6 * u), y + Math.sin(a) * (r - 2.6 * u));
    ctx.lineTo(x + Math.cos(a) * (r + 2.6 * u), y + Math.sin(a) * (r + 2.6 * u));
    ctx.stroke();
  }
  const tip = from - span * full;
  sprite(ctx, ART.coin, x + Math.cos(tip) * r, y + Math.sin(tip) * r, (full >= 1 ? 17 : 13) * u);
}

/** 요요: 손에서 알까지 곧게 당긴 줄, 알은 도는 원판 (바람개비 무늬) */
function drawYoyos(ctx: CanvasRenderingContext2D, g: Game, v: View, time: number): void {
  const u = v.scale;
  const [px, py] = toScreen(v, g.player.x, g.player.y);
  for (const w of g.weapons) {
    if (!w.yoyos?.length) continue;
    const R = (w.level.params.size ?? 26) * g.player.stats.area * u;
    for (const y of w.yoyos) {
      const [x, yy] = toScreen(v, y.x, y.y);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(x, yy);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 5 * u;
      ctx.stroke();
      ctx.strokeStyle = "#fff3d6";
      ctx.lineWidth = 2.5 * u;
      ctx.stroke();
      // 청록 테, 주황 바람개비 무늬, 금 단추 (빙글이 든 요요와 같은 모양)
      const disc = (d: number, fill: string, line: number) => {
        ctx.beginPath();
        ctx.arc(x, yy, d, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        if (line > 0) {
          ctx.lineWidth = line * u;
          ctx.stroke();
        }
      };
      ctx.strokeStyle = INK;
      disc(R, "#2fd3c6", 3);
      disc(R * 0.76, "#fff3d6", 0);
      ctx.fillStyle = "#ff8a3c";
      for (let k = 0; k < 4; k++) {
        const a = time * 14 + (k * Math.PI) / 2;
        ctx.beginPath();
        ctx.moveTo(x, yy);
        ctx.quadraticCurveTo(x + Math.cos(a) * R * 0.45, yy + Math.sin(a) * R * 0.45, x + Math.cos(a + 0.6) * R * 0.76, yy + Math.sin(a + 0.6) * R * 0.76);
        ctx.arc(x, yy, R * 0.76, a + 0.6, a + 0.6 + Math.PI / 4);
        ctx.quadraticCurveTo(x + Math.cos(a + 0.8) * R * 0.45, yy + Math.sin(a + 0.8) * R * 0.45, x, yy);
        ctx.fill();
      }
      disc(R * 0.24, "#ffd43b", 2);
    }
  }
}

/** 주인공 그림(web/art/hero-*.webp)의 폭, 몸 가운데, 몸 반지름 (tools/build-art.mjs의 heroSvg와 맞물린다) */
const HERO_ART = { w: 176, cx: 88, cy: 103, r: 56 };
/** 마지막으로 본 쪽 (위아래로만 볼 때 좌우가 깜빡이며 바뀌지 않게 기억한다) */
let heroSide = 1;
/**
 * 주인공: 몸·모자·소품은 그림 한 장(왼쪽을 보면 좌우로 뒤집는다), 눈·입·볼은 바라보는 쪽으로 쏠리게 여기서 그린다.
 * 몸 반지름이 충돌 반지름(r)과 같다. 통통 튀는 흔들림은 발을 붙인 채 위아래로 늘었다 줄었다 한다.
 */
/** 지금 주인공의 솜씨 별 수 (장식만: 셋부터 발밑 반짝임, 다섯이면 금테) */
let heroStars = 0;
export function setHeroStars(n: number): void {
  heroStars = n;
}

/** 발밑 장식: 별 셋부터 도는 작은 별, 다 모으면 금색 고리까지 */
function drawStarShine(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, time: number): void {
  if (heroStars < SHINE_STARS) return;
  if (heroStars >= FULL_STARS) {
    ctx.strokeStyle = "rgba(255,225,77,0.8)";
    ctx.lineWidth = Math.max(1.5, r * 0.11);
    ctx.beginPath();
    ctx.ellipse(x, y + r * 0.95, r * 1.25, r * 0.42, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (lowFx) return;
  ctx.fillStyle = "#ffe14d";
  for (let k = 0; k < 3; k++) {
    const a = time * 1.6 + (k * Math.PI * 2) / 3;
    const sx = x + Math.cos(a) * r * 1.25;
    const sy = y + r * 0.95 + Math.sin(a) * r * 0.42;
    const d = r * (0.16 + 0.05 * Math.sin(time * 6 + k));
    ctx.beginPath();
    for (let q = 0; q < 8; q++) {
      const b = (q / 8) * Math.PI * 2;
      const rr = q % 2 ? d * 0.35 : d;
      ctx.lineTo(sx + Math.cos(b) * rr, sy + Math.sin(b) * rr);
    }
    ctx.fill();
  }
}

/** 새 옷을 입었는가 (솜씨 별 셋의 장식 보상) */
let heroSkin = false;
export function setHeroSkin(on: boolean): void {
  heroSkin = on;
}
const skinCache = new Map<string, HTMLCanvasElement>();
/** 주인공 그림의 색을 돌린 것 (한 번 구워 둔다) */
function skinned(id: string, art: HTMLImageElement | HTMLCanvasElement): HTMLImageElement | HTMLCanvasElement {
  let c = skinCache.get(id);
  if (c) return c;
  if (art instanceof HTMLImageElement && !ready(art)) return art;
  c = document.createElement("canvas");
  c.width = art instanceof HTMLImageElement ? art.naturalWidth : art.width;
  c.height = art instanceof HTMLImageElement ? art.naturalHeight : art.height;
  const cx = c.getContext("2d");
  if (!cx) return art;
  cx.filter = skinFilter(id);
  cx.drawImage(art, 0, 0);
  skinCache.set(id, c);
  return c;
}

function drawHero(ctx: CanvasRenderingContext2D, id: string, x: number, y: number, r: number, faceX: number, faceY: number, time: number): void {
  const plain = ART.heroes[id] ?? placeholderHero(id);
  if (!plain) return;
  const art = heroSkin ? skinned(id, plain) : plain;
  if (Math.abs(faceX) > 0.2) heroSide = faceX > 0 ? 1 : -1;
  const bob = Math.sin(time * 7) * 0.035;
  ctx.save();
  ctx.translate(x, y + r);
  ctx.scale((1 - bob) * heroSide, 1 + bob);
  // 색을 돌린 그림은 캔버스라 기본 화질로 줄이면 깨져 보인다 (restore에서 되돌아간다)
  if (art instanceof HTMLCanvasElement) ctx.imageSmoothingQuality = "high";
  sprite(ctx, art, 0, -r, (r * HERO_ART.w) / HERO_ART.r, HERO_ART.cx / HERO_ART.w, HERO_ART.cy / HERO_ART.w);
  // 얼굴 (그림과 같이 뒤집히므로 가로 방향은 늘 앞쪽이 +)
  const fx = Math.abs(faceX) * r * 0.16;
  const fy = -r + r * (0.08 + faceY * 0.07);
  const gap = r * (0.33 - 0.05 * Math.abs(faceX));
  ctx.fillStyle = "rgba(255,122,158,0.5)";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(fx + s * gap * 1.75, fy + r * 0.27, r * 0.14, r * 0.09, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const s of [-1, 1]) {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(fx + s * gap, fy, r * 0.155, r * 0.225, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(fx + s * gap + r * (0.045 * Math.abs(faceX) - 0.02), fy + r * (faceY * 0.07 - 0.07), r * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(1, r * 0.07);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(fx, fy + r * 0.24, r * 0.1, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.restore();
}

/**
 * 메뉴 배경: 방울 나라의 밤 그림(web/art/menu.webp)을 화면에 꽉 차게 깔고, 반짝이는 별만 매 프레임 그린다.
 */
export function drawMenuBackdrop(ctx: CanvasRenderingContext2D, time: number, night = false): void {
  // 꾸미기 장식은 부른 쪽이 이 뒤에 덧그린다 (web/decor.ts)
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const img = ART.menu;
  if (ready(img)) {
    // 비율을 지키며 화면을 덮는다 (넘치는 쪽은 가운데 기준으로 잘라 낸다)
    const k = Math.max(cw / img.naturalWidth, ch / img.naturalHeight);
    const sw = cw / k;
    const sh = ch / k;
    ctx.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, 0, 0, cw, ch);
  } else {
    ctx.fillStyle = "#0b0d2a";
    ctx.fillRect(0, 0, cw, ch);
  }
  const u = Math.min(cw, ch) / 720;
  if (night) {
    // 끝없는 밤: 한층 깊어진 하늘에 금빛 별, 이따금 지나가는 별똥별
    const deep = ctx.createLinearGradient(0, 0, 0, ch);
    deep.addColorStop(0, "rgba(5,4,26,0.72)");
    deep.addColorStop(1, "rgba(14,8,44,0.5)");
    ctx.fillStyle = deep;
    ctx.fillRect(0, 0, cw, ch);
    ctx.fillStyle = "#ffe6a0";
    for (let i = 0; i < 34; i++) {
      ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(time * 0.9 + i * 1.7));
      ctx.beginPath();
      ctx.arc(((i * 0.6180339) % 1) * cw, ((i * 0.3819) % 0.62) * ch, (1 + (i % 4) * 0.5) * u, 0, Math.PI * 2);
      ctx.fill();
    }
    const s = (time % 7) / 1.1;
    if (s < 1) {
      const x = cw * (0.15 + 0.5 * s);
      const y = ch * (0.06 + 0.22 * s);
      const trail = ctx.createLinearGradient(x, y, x - 150 * u, y - 37 * u);
      trail.addColorStop(0, "rgba(255,240,190,0.95)");
      trail.addColorStop(1, "rgba(255,240,190,0)");
      ctx.globalAlpha = Math.sin(s * Math.PI);
      ctx.strokeStyle = trail;
      ctx.lineWidth = 3 * u;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 150 * u, y - 37 * u);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // 반짝이는 별 (네 갈래)
  ctx.fillStyle = "#fff";
  for (let i = 0; i < 16; i++) {
    const sx = (i * 331.7 + 60) % cw;
    const sy = (i * 149.3 + 30) % (ch * 0.7);
    const tw = 0.5 + 0.5 * Math.sin(time * (1.2 + (i % 4) * 0.5) + i * 1.7);
    const r = (3 + (i % 3) * 2) * u * (0.6 + 0.4 * tw);
    ctx.globalAlpha = 0.25 + 0.6 * tw;
    ctx.beginPath();
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2 - Math.PI / 2;
      const d = k % 2 ? r * 0.3 : r;
      ctx.lineTo(sx + Math.cos(a) * d, sy + Math.sin(a) * d);
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

/** 빛살(큰 연쇄·3쿠션·보스 처치): 바닥에 깔아 방울·예고·주인공·조준선이 그 위에 또렷하게 남는다 */
function drawRays(ctx: CanvasRenderingContext2D, v: View, fx: Fx[]): void {
  if (lowFx) return;
  for (const f of fx) {
    if (f.kind !== "rays" || f.t < 0) continue;
    const [x, y] = toScreen(v, f.x, f.y);
    const k = f.t / f.life;
    // 빛살: 길고 짧은 살이 번갈아 돌며 뻗었다가 스러진다
    const reach = (f.radius ?? 160) * v.scale * Math.min(1, 0.35 + k * 3.2);
    const g2 = ctx.createRadialGradient(x, y, reach * 0.06, x, y, reach);
    g2.addColorStop(0, mix(f.color, "#ffffff", 0.6));
    g2.addColorStop(0.35, `${f.color}b0`);
    g2.addColorStop(1, `${f.color}00`);
    // 넓은 것은 판을 가리지 않게 옅게
    ctx.globalAlpha = Math.min(1, (1 - k) * 1.8) * ((f.radius ?? 160) > 250 ? 0.55 : 0.8);
    ctx.fillStyle = g2;
    const turn = f.t * 0.9;
    ctx.beginPath();
    for (let q = 0; q < 14; q++) {
      const a = turn + (q / 14) * Math.PI * 2;
      const d = reach * (q % 2 ? 0.68 : 1);
      const h = q % 2 ? 0.07 : 0.11;
      ctx.moveTo(x, y);
      ctx.lineTo(x + Math.cos(a - h) * d, y + Math.sin(a - h) * d);
      ctx.lineTo(x + Math.cos(a + h) * d, y + Math.sin(a + h) * d);
    }
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

/** 튀어나오는 글이 비켜 갈 가로 띠 (캔버스 픽셀의 위·아래): 위쪽 HUD, 배너, 연쇄 총합 */
let textZones: readonly (readonly [number, number])[] = [];
export function setTextZones(z: readonly (readonly [number, number])[]): void {
  textZones = z;
}
/** 이번 프레임에 놓은 글 자리 [왼쪽, 위, 오른쪽, 아래] */
const placedText: [number, number, number, number][] = [];

export function drawWorld(ctx: CanvasRenderingContext2D, g: Game, v: View, fx: Fx[], time: number, aim: Aim | null = null): void {
  const cw = ctx.canvas.width;
  const ch = ctx.canvas.height;
  const [ax, ay] = toScreen(v, 0, 0);
  const [bx, by] = toScreen(v, g.arena.w, g.arena.h);
  // 바깥 어둠은 울타리 밖 띠만 칠한다 (예전에는 화면 전체를 먼저 칠했다: 폰에서는 캔버스 픽셀이 병목이라 전체 칠하기 한 번이 크다)
  ctx.fillStyle = OUTSIDE;
  if (ay > 0) ctx.fillRect(0, 0, cw, Math.ceil(ay));
  if (by < ch) ctx.fillRect(0, Math.floor(by), cw, ch - Math.floor(by));
  if (ax > 0) ctx.fillRect(0, 0, Math.ceil(ax), ch);
  if (bx < cw) ctx.fillRect(Math.floor(bx), 0, cw - Math.floor(bx), ch);
  const theme = floorTheme(stageNo(g));
  const grass = grassImage(g.arena.w, g.arena.h, v.scale, g.stage?.night ?? 0, stageNo(g));
  if (grass) {
    // 미리 그려 둔 바닥에서 보이는 부분만 복사
    const k = grass.rs / v.scale;
    const dx = Math.max(0, Math.round(ax));
    const dy = Math.max(0, Math.round(ay));
    const dw = Math.min(cw, Math.round(bx)) - dx;
    const dh = Math.min(ch, Math.round(by)) - dy;
    if (dw > 0 && dh > 0) ctx.drawImage(grass.canvas, (dx - ax) * k, (dy - ay) * k, dw * k, dh * k, dx, dy, dw, dh);
  } else {
    ctx.fillStyle = GRASS_A;
    ctx.fillRect(ax, ay, bx - ax, by - ay);
  }
  drawNight(ctx, g, ax, ay, bx - ax, by - ay, v.scale, time, !!grass);
  // 울타리
  const [FENCE, FENCE_LIGHT, FENCE_DARK] = FENCES[Math.min(FENCES.length - 1, theme)]!;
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
  // 모서리 기둥: 알사탕 네 알
  for (const [px, py] of [[ax, ay], [bx, ay], [ax, by], [bx, by]] as const) {
    if (px < -30 * v.scale || py < -30 * v.scale || px > cw + 30 * v.scale || py > ch + 30 * v.scale) continue;
    sprite(ctx, ART.post, px, py, 34 * v.scale);
  }

  // 개울 (맵 기믹)
  for (const st of g.stage?.streams ?? []) {
    const [sx0, sy0] = toScreen(v, 0, st.y);
    const [sx1, sy1] = toScreen(v, g.arena.w, st.y + st.h);
    // 물: 가운데가 짙고 물가로 갈수록 옅다 + 물가 밝은 줄 + 물결 + 떠가는 물방울
    // 그라데이션은 물가 띠 둘에만 쓰고 가운데는 단색으로 채운다 (넓은 그라데이션 칠이 비쌌다. 보이는 색은 같다)
    // 띠의 경계는 정수 좌표로 맞춘다 (소수 좌표로 맞대면 반투명 칠 사이에 실선이 보인다)
    const top = Math.round(sy0 + (sy1 - sy0) * 0.18);
    const bottom = Math.round(sy1 - (sy1 - sy0) * 0.18);
    for (const [from, to] of [[sy0, top], [sy1, bottom]] as const) {
      const water = ctx.createLinearGradient(0, from, 0, to);
      water.addColorStop(0, "rgba(66,165,255,0.10)");
      water.addColorStop(1, "rgba(66,165,255,0.30)");
      ctx.fillStyle = water;
      ctx.fillRect(sx0, Math.min(from, to), sx1 - sx0, Math.abs(to - from));
    }
    ctx.fillStyle = "rgba(66,165,255,0.30)";
    ctx.fillRect(sx0, top, sx1 - sx0, bottom - top);
    // 물가: 남색 그늘 위로 넘실대는 거품 선 (곧은 줄이라 띠를 붙인 듯 보였다)
    const x0 = Math.max(sx0, -30);
    const x1 = Math.min(sx1, cw + 30);
    for (const [edge, s] of [[sy0, 1], [sy1, -1]] as const) {
      ctx.beginPath();
      for (let x = x0; x <= x1 + 16 * v.scale; x += 16 * v.scale) ctx.lineTo(x, edge + s * (3 + 2.6 * Math.sin((x - sx0) / (23 * v.scale) + time * 1.6 * s)) * v.scale);
      ctx.strokeStyle = "rgba(14,12,58,0.5)";
      ctx.lineWidth = 9 * v.scale;
      ctx.stroke();
      ctx.strokeStyle = "rgba(214,247,255,0.72)";
      ctx.lineWidth = 3.4 * v.scale;
      ctx.stroke();
    }
    ctx.strokeStyle = "rgba(126,232,255,0.42)";
    ctx.lineWidth = 2 * v.scale;
    const xa = Math.max(sx0, -30);
    const xb = Math.min(sx1, cw + 30);
    for (let k = 0; k < 4; k++) {
      const yy = sy0 + ((k + 0.5) / 4) * (sy1 - sy0);
      ctx.beginPath();
      for (let x = xa; x <= xb; x += 24 * v.scale) ctx.lineTo(x, yy + Math.sin((x - sx0) / (40 * v.scale) + time * 2 + k) * 4 * v.scale);
      ctx.stroke();
    }
    // 떠가는 소다 방울: 테와 윤기가 있는 빈 방울
    ctx.lineCap = "round";
    for (let k = 0; k < 16; k++) {
      const wx = (k * 137.5 + time * (18 + (k % 3) * 9)) % g.arena.w;
      const wy = st.y + st.h * (0.12 + ((k * 0.283) % 0.76));
      const [fx0, fy0] = toScreen(v, wx, wy + Math.sin(time * 2 + k) * 3);
      if (fx0 < -10 || fx0 > cw + 10) continue;
      const q = (2.6 + (k % 4) * 1.9) * v.scale;
      ctx.fillStyle = "rgba(190,240,255,0.2)";
      ctx.strokeStyle = "rgba(214,247,255,0.62)";
      ctx.lineWidth = Math.max(1, 1.5 * v.scale);
      ctx.beginPath();
      ctx.arc(fx0, fy0, q, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (k % 4 === 0) continue;
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(fx0, fy0, q * 0.55, Math.PI * 1.05, Math.PI * 1.5);
      ctx.stroke();
    }
  }
  // 바위 (맵 기믹)
  for (const rk of g.stage?.rocks ?? []) {
    const [x, y] = toScreen(v, rk.x, rk.y);
    if (rk.bumper) {
      // 꽃 범퍼 그림: 숨 쉬듯 살짝 커졌다 작아지며 천천히 돈다
      const pr = rk.r * (1 + 0.035 * Math.sin(time * 3 + rk.x)) * v.scale;
      groundShadow(ctx, x + 3 * v.scale, y + pr * 0.55, pr * 1.05, pr * 0.6);
      if (ready(ART.bumper)) {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(time * 0.6);
        sprite(ctx, ART.bumper, 0, 0, pr * 2.6);
        ctx.restore();
      }
      continue;
    }
    // 블록 그림: 각진 보석 블록 (충돌은 원이라 원에 거의 맞는 팔각형. 방울과 헷갈리지 않게 각지게)
    const R = rk.r * v.scale;
    groundShadow(ctx, x + R * 0.1, y + R * 0.62, R * 1.12, R * 0.62);
    sprite(ctx, ART.block, x, y, R * 2.48, 0.5, 0.527);
  }
  // 토템 범위
  for (const t of g.totems) {
    const [x, y] = toScreen(v, t.x, t.y);
    ctx.fillStyle = PALETTE[t.color] + "22";
    ctx.strokeStyle = PALETTE[t.color] + "aa";
    ctx.lineWidth = 2 * v.scale;
    if (!lowFx) ctx.setLineDash([8 * v.scale, 6 * v.scale]);
    ctx.beginPath();
    ctx.arc(x, y, t.radius * v.scale, 0, Math.PI * 2);
    if (!lowFx) ctx.fill();
    ctx.stroke();
    ctx.setLineDash([]);
    if (t.paintRate) {
      // 색 웅덩이: 안이 물감으로 가득 찬 얼룩 (막대 없이). 사라지기 전에 옅어진다
      const R = t.radius * v.scale * (lowFx ? 0.4 : 0.9);
      const fade = Math.min(1, t.t / 0.6);
      // 물감 얼룩: 울퉁불퉁한 둘레와 튄 방울, 왼쪽 위 윤기
      const blob = (k: number): void => {
        ctx.beginPath();
        for (let q = 0; q <= 48; q++) {
          const a = (q / 48) * Math.PI * 2;
          const d = R * k * (0.9 + 0.055 * Math.sin(a * 5 + t.x) + 0.045 * Math.sin(a * 8 - t.y + time * 0.8));
          ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        }
        ctx.closePath();
      };
      ctx.globalAlpha = fade * 0.6;
      ctx.fillStyle = mix(PALETTE[t.color], INK, 0.45);
      blob(1);
      ctx.fill();
      ctx.fillStyle = PALETTE[t.color];
      blob(0.93);
      ctx.fill();
      if (!lowFx) {
        ctx.strokeStyle = "rgba(255,255,255,0.7)";
        ctx.lineCap = "round";
        ctx.lineWidth = 4 * v.scale;
        ctx.beginPath();
        ctx.arc(x, y, R * 0.68, Math.PI * 1.08, Math.PI * 1.36);
        ctx.stroke();
        for (let k = 0; k < 4; k++) {
          const a = k * 1.7 + t.x;
          const pop = (time * 0.7 + k * 0.29) % 1;
          ctx.globalAlpha = fade * (1 - pop) * 0.8;
          ctx.lineWidth = 1.8 * v.scale;
          ctx.beginPath();
          ctx.arc(x + Math.cos(a) * R * 0.5, y + Math.sin(a) * R * 0.5, R * (0.03 + 0.09 * pop), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      // 어느 색으로 물드는지: 가운데 모양 표식
      glyph(ctx, t.color, x, y, Math.max(10, t.radius * 0.3) * v.scale);
      continue;
    }
    // 자석 막대사탕: 크림색 막대 위에 색 사탕 (남색 외곽선)
    const u = v.scale;
    const cy = y - 28 * u;
    groundShadow(ctx, x, y + 9 * u, 13 * u, 4.5 * u);
    ctx.lineCap = "round";
    for (const [col, w] of [[INK, 11], ["#fff3d6", 6.4], ["#e3c48f", 1.8]] as const) {
      ctx.strokeStyle = col;
      ctx.lineWidth = w * u;
      ctx.beginPath();
      ctx.moveTo(x + (w < 3 ? 2 * u : 0), cy + 12 * u);
      ctx.lineTo(x + (w < 3 ? 2 * u : 0), y + 7 * u);
      ctx.stroke();
    }
    const cr = 15 * u;
    if (!drawBubble(ctx, t.color, x, cy, cr, "plain")) {
      ctx.fillStyle = PALETTE[t.color];
      ctx.beginPath();
      ctx.arc(x, cy, cr, 0, Math.PI * 2);
      ctx.fill();
    }
    // 사탕의 소용돌이와 색 표식
    ctx.strokeStyle = "rgba(255,255,255,0.8)";
    ctx.lineWidth = 2.6 * u;
    ctx.beginPath();
    for (let q = 4; q <= 16; q++) {
      const a = time * 1.5 + q * 0.5;
      const d = (q / 16) * 11.5 * u;
      ctx.lineTo(x + Math.cos(a) * d, cy + Math.sin(a) * d);
    }
    ctx.stroke();
    glyph(ctx, t.color, x, cy, 11 * u);
    // 나비 리본
    ctx.fillStyle = "#ff86c8";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2 * u;
    ctx.lineJoin = "round";
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x, cy + 17 * u);
      ctx.lineTo(x + s * 11 * u, cy + 12 * u);
      ctx.lineTo(x + s * 11 * u, cy + 22 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(x, cy + 17 * u, 3 * u, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  drawFlowers(ctx, g, v, time);
  // 폭죽 통: 터질 범위(점선)와 도화선. 터지기 직전에는 깜빡인다
  for (const f of g.effects) {
    if (f.kind !== "cracker" || f.total < 0.6) continue;
    const [x, y] = toScreen(v, f.x, f.y);
    const u = v.scale;
    const left = Math.max(0, Math.min(1, f.t / f.total));
    ctx.strokeStyle = "rgba(255,159,67,0.6)";
    ctx.lineWidth = 2 * u;
    ctx.setLineDash([6 * u, 8 * u]);
    ctx.beginPath();
    ctx.arc(x, y, f.radius * u, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    groundShadow(ctx, x, y + 14 * u, 15 * u, 5 * u);
    // 통 그림: 터지기 직전에는 빠르게 부풀었다 줄고 하얗게 번쩍인다
    const hot = left < 0.3;
    const kw = 44 * u * (hot ? 1 + 0.09 * Math.sin(time * 40) : 1);
    sprite(ctx, ART.keg, x, y, kw, 0.5, 0.56);
    if (hot && Math.floor(time * 16) % 2) {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.arc(x, y, kw * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    // 심지 끝 불꽃: 그림의 심지를 따라 타 내려간다
    fuseSpark(ctx, x + kw * 0.08 * left, y - kw * (0.31 + 0.13 * left), 5 * u, time);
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
    // 사탕 줄무늬 + 윗면 윤기
    ctx.lineCap = "butt";
    ctx.strokeStyle = "rgba(255,255,255,0.62)";
    ctx.setLineDash([7 * v.scale, 10 * v.scale]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.lineCap = "round";
    const d = Math.hypot(x2 - x1, y2 - y1) || 1;
    // 윤기는 늘 위쪽(또는 왼쪽) 옆면에
    const side = Math.abs(x2 - x1) > Math.abs(y2 - y1) ? Math.sign(x2 - x1) : -Math.sign(y2 - y1);
    const nx = ((y2 - y1) / d) * side * 2 * v.scale;
    const ny = (-(x2 - x1) / d) * side * 2 * v.scale;
    ctx.strokeStyle = "rgba(255,255,255,0.75)";
    ctx.lineWidth = 1.8 * v.scale;
    ctx.beginPath();
    ctx.moveTo(x1 + nx, y1 + ny);
    ctx.lineTo(x2 + nx, y2 + ny);
    ctx.stroke();
    // 양끝: 알사탕 마개
    for (const [qx, qy] of [[x1, y1], [x2, y2]] as const) {
      ctx.fillStyle = core;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3 * v.scale;
      ctx.beginPath();
      ctx.arc(qx, qy, 8 * v.scale, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.beginPath();
      ctx.arc(qx - 2.6 * v.scale, qy - 2.8 * v.scale, 2.2 * v.scale, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // 바닥 아이템
  // 회복 아이템: 체리 한 쌍 (데이터 이름은 milks 그대로)
  for (const m of g.milks) {
    const u = v.scale;
    const [x, y0] = toScreen(v, m.x, m.y);
    groundShadow(ctx, x, y0 + 12 * u, 11 * u, 3.5 * u);
    sprite(ctx, ART.cherry, x, y0 + Math.sin(time * 3 + m.x) * 1.5 * u, 32 * u, 0.5, 0.55);
  }
  for (const gp of g.golds) {
    const [x, y0] = toScreen(v, gp.x, gp.y);
    if (x < -30 || x > cw + 30 || y0 < -30 || y0 > ch + 30) continue;
    ctx.globalAlpha = gp.t < 4 ? 0.5 + 0.5 * Math.sin(time * 12) : 1;
    const gr = (6 + Math.min(6, gp.amount)) * v.scale;
    groundShadow(ctx, x, y0 + gr * 1.05, gr * 0.9, gr * 0.3);
    sprite(ctx, ART.coin, x, y0 + Math.sin(time * 4 + gp.x * 0.05) * 1.5 * v.scale, gr * 2.56);
    ctx.globalAlpha = 1;
  }
  for (const b of g.bombs) {
    const [x, y] = toScreen(v, b.x, b.y);
    const u = v.scale;
    groundShadow(ctx, x, y + 12 * u, 12 * u, 4 * u);
    // 폭탄 그림 + 색 띠(어느 색 폭탄인지) + 타들어 가는 심지 불꽃
    sprite(ctx, ART.bomb, x, y, 34.3 * u, 0.5, 0.56);
    ctx.strokeStyle = PALETTE[b.color];
    ctx.lineWidth = 3.5 * u;
    ctx.beginPath();
    ctx.arc(x, y, 7.5 * u, 0, Math.PI * 2);
    ctx.stroke();
    // 색 띠만으로는 어느 색인지 알기 어려워 모양 표식도 얹는다
    glyph(ctx, b.color, x, y, 13 * u);
    fuseSpark(ctx, x + 14 * u, y - 15 * u, 4.2 * u, time + b.x);
  }
  for (const c of g.chests) {
    const [x, y0] = toScreen(v, c.x, c.y);
    const boss = c.kind === "boss";
    const s = (boss ? 22 : 16) * v.scale;
    const y = y0 + Math.sin(time * 3) * 2 * v.scale;
    // 뒤에서 도는 빛살 (여기 상자가 있다는 표시)
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(time * 0.8);
    const ray = ctx.createRadialGradient(0, 0, s * 0.4, 0, 0, s * 2.5);
    ray.addColorStop(0, `rgba(255,232,140,${0.5 + 0.14 * Math.sin(time * 6)})`);
    ray.addColorStop(1, "rgba(255,225,120,0)");
    ctx.fillStyle = ray;
    for (let k = 0; k < 8; k++) {
      ctx.rotate(Math.PI / 4);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-s * 0.42, -s * 2.5);
      ctx.lineTo(s * 0.42, -s * 2.5);
      ctx.fill();
    }
    ctx.restore();
    groundShadow(ctx, x, y0 + s * 0.85, s * 1.1, s * 0.3);
    sprite(ctx, boss ? ART.chestBoss : ART.chest, x, y, s * 2.83, 0.5, 0.52);
  }

  drawRays(ctx, v, fx);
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
  drawAltar(ctx, g, v, time);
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
  drawWires(ctx, g, v, time);
  // 별가루: 비스듬히 떨어지는 별과 꼬리, 떨어질 자리의 작은 고리
  for (const f of g.effects) {
    if (f.kind !== "star") continue;
    const e = g.enemies.find((o) => o.id === f.id && !o.dead);
    const [x, y] = toScreen(v, e?.x ?? f.x, e?.y ?? f.y);
    const u = v.scale;
    const left = Math.max(0, Math.min(1, f.t / f.total));
    const sx = x - 120 * left * u;
    const sy = y - 250 * left * u;
    ctx.strokeStyle = `rgba(255,226,122,${0.9 - left * 0.6})`;
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.ellipse(x, y, (12 + 16 * left) * u, (12 + 16 * left) * u, 0, 0, Math.PI * 2);
    ctx.stroke();
    if (!lowFx) {
      // 무지개빛 꼬리 셋
      ["#ff86c8", "#ffe14d", "#7ee8ff"].forEach((c, k) => {
        ctx.globalAlpha = 0.6;
        ctx.strokeStyle = c;
        ctx.lineCap = "round";
        ctx.lineWidth = (5 - k) * u;
        ctx.beginPath();
        ctx.moveTo(sx + (k - 1) * 4 * u, sy - (k - 1) * 2 * u);
        ctx.lineTo(sx - (26 - Math.abs(k - 1) * 8) * u + (k - 1) * 4 * u, sy - (54 - Math.abs(k - 1) * 16) * u - (k - 1) * 2 * u);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = "#ffe14d";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2.4 * u;
    ctx.lineJoin = "round";
    starShape(ctx, sx, sy, 18 * u, time * 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#fffbe0";
    starShape(ctx, sx, sy, 8.5 * u, time * 7);
    ctx.fill();
  }
  // 별을 맞아 무지개가 된 방울: 머리 위 작은 별 (끝나기 직전에는 깜빡인다)
  for (const e of g.enemies) {
    if (!e.star || e.dead || (e.star.t < 0.8 && Math.floor(time * 10) % 2)) continue;
    const [x, y] = toScreen(v, e.x, e.y);
    ctx.fillStyle = "#fff4aa";
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1.5 * v.scale;
    starShape(ctx, x, y - (e.radius + 7) * v.scale, 7 * v.scale, time * 2);
    ctx.fill();
    ctx.stroke();
  }
  drawYoyos(ctx, g, v, time);
  drawBankGauge(ctx, g, v, time);
  drawArmor(ctx, g, v, time);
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
      // 바람 꼬리: 칼날에서 멀수록 가늘고 옅다
      const br = BLADE_RADIUS * p.stats.area * v.scale;
      const R = radius * v.scale;
      const tail = (len: number, w: number, alpha: number): void => {
        ctx.fillStyle = `rgba(200,240,255,${dull ? alpha * 0.4 : alpha})`;
        ctx.beginPath();
        for (let q = 0; q <= 12; q++) ctx.lineTo(cx + Math.cos(a - (len * q) / 12) * (R + (w * (12 - q)) / 12), cy + Math.sin(a - (len * q) / 12) * (R + (w * (12 - q)) / 12));
        for (let q = 11; q >= 0; q--) ctx.lineTo(cx + Math.cos(a - (len * q) / 12) * (R - (w * (12 - q)) / 12), cy + Math.sin(a - (len * q) / 12) * (R - (w * (12 - q)) / 12));
        ctx.fill();
      };
      tail(1, br * 0.42, 0.24);
      if (!lowFx) tail(0.7, br * 0.2, 0.32);
      const [x, y] = toScreen(v, p.x + Math.cos(a) * radius, p.y + Math.sin(a) * radius);
      ctx.save();
      ctx.globalAlpha = dull ? 0.35 : 0.9;
      ctx.translate(x, y);
      ctx.rotate(time * 13);
      sprite(ctx, ART.blade, 0, 0, br * 1.3);
      ctx.restore();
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
    if (b.by === "echo_horn") {
      // 메아리 공: 소리 물결 두 겹이 뒤를 따라온다 (내가 던진 공과 모양으로 구별)
      const a = Math.atan2(b.vy, b.vx);
      const beat = (time * 2.2) % 1;
      ctx.lineCap = "round";
      for (let q = 0; q < 2; q++) {
        const d = RULES.ball.radius * (1.55 + (q + beat) * 0.6) * v.scale;
        for (const [col, w] of [[INK, 5], ["#bff3ff", 2.6]] as const) {
          ctx.globalAlpha = (1 - (q + beat) / 2) * (col === INK ? 0.55 : 1);
          ctx.strokeStyle = col;
          ctx.lineWidth = w * v.scale;
          ctx.beginPath();
          ctx.arc(x, y, d, a + Math.PI - 0.8, a + Math.PI + 0.8);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    } else if (b.by) {
      // 브레이크 샷이 쏜 보조 공: 금빛 테두리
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
  }
  if (!(p.iframes > 0 && Math.floor(time * 20) % 2 === 0)) {
    groundShadow(ctx, px, py + pr * 0.98, pr * 0.95, pr * 0.3);
    drawStarShine(ctx, px, py, pr, time);
    drawHero(ctx, p.charId, px, py, pr, p.faceX, p.faceY, time);
  }
  // 손에 든 공: 소품에 가려지지 않게 주인공 위에 그린다
  if (aim && g.ball) {
    const ang = Math.atan2(aim.y - p.y, aim.x - p.x);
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

  // 돌풍: 바람 방향 줄무늬
  if (g.wind.t > 0) {
    // 줄마다 길이가 다르고, 여섯에 하나는 끝이 말린다. 사이로 꽃잎이 날린다
    const { dx, dy } = g.wind;
    ctx.lineCap = "round";
    ctx.save();
    for (let k = 0; k < 40; k++) {
      const speed = 480 + (k % 5) * 70;
      const span = 80 * v.scale;
      const sx = ((((k * 211 + time * speed * dx) % (cw + span * 2)) + cw + span * 2) % (cw + span * 2)) - span;
      const sy = ((((k * 137 + time * speed * dy) % (ch + span * 2)) + ch + span * 2) % (ch + span * 2)) - span;
      const len = (36 + (k % 4) * 18) * v.scale;
      ctx.setTransform(dx, dy, -dy, dx, sx, sy);
      ctx.strokeStyle = `rgba(226,240,255,${0.2 + (k % 3) * 0.08})`;
      ctx.lineWidth = (1.6 + (k % 3) * 0.6) * v.scale;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      if (k % 6 === 0) {
        const q = 9 * v.scale;
        ctx.arc(len, -q, q, Math.PI / 2, -Math.PI * 0.75, true);
      }
      ctx.stroke();
      if (k % 5 === 2 && !lowFx) {
        ctx.fillStyle = "rgba(255,178,220,0.8)";
        ctx.beginPath();
        ctx.ellipse(len * 0.4, 16 * v.scale + Math.sin(time * 5 + k) * 6 * v.scale, 5 * v.scale, 2.6 * v.scale, time * 6 + k, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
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
    const boss = e.rank === "boss";
    const sz = (boss ? 15 : 12) * v.scale;
    const pad = sz * 2.5;
    const dx = ex - cw / 2;
    const dy = ey - ch / 2;
    const k = Math.min((cw / 2 - pad) / Math.max(1e-6, Math.abs(dx)), (ch / 2 - pad) / Math.max(1e-6, Math.abs(dy)));
    const ax = cw / 2 + dx * k;
    const ay = ch / 2 + dy * k;
    const a = Math.atan2(dy, dx);
    const groggy = (e.boss?.groggy ?? 0) > 0;
    const gold = boss ? "#ffc53d" : "#f3cf7a";
    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = groggy && Math.floor(time * 7) % 2 ? "#fffbd0" : gold;
    ctx.strokeStyle = INK;
    ctx.lineJoin = "round";
    ctx.lineWidth = Math.max(3, 5 * v.scale);
    // 뾰족한 끝이 있는 물방울 모양 금테
    ctx.beginPath();
    ctx.arc(0, 0, sz * 1.3, 0.75, Math.PI * 2 - 0.75);
    ctx.lineTo(sz * 2.1, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
    // 안쪽: 그 적의 색 방울 (지금 몸 색)
    drawBubble(ctx, e.color, ax, ay, sz);
  }

  // 효과
  placedText.length = 0;
  for (const f of fx) {
    const [x, y] = toScreen(v, f.x, f.y);
    // t가 음수면 아직 나올 차례가 아니다 (늦게 터지는 효과)
    if (f.t < 0 || f.kind === "rays") continue;
    // 효과를 줄였으면 장식 입자는 그리지 않는다 (고리·선·글자는 무슨 일이 났는지 알려 주므로 남긴다)
    if (lowFx && (f.kind === "flash" || f.kind === "spark" || f.kind === "star" || f.kind === "bubble" || f.kind === "shard" || f.kind === "coin")) continue;
    const k = f.t / f.life;
    if (f.kind === "flash") {
      // 번쩍: 색을 채운 원이 순식간에 커지며 사라진다 (팝이 터지는 순간)
      const rr = (f.radius ?? 40) * v.scale * (0.55 + 0.45 * k);
      // 가운데가 희고 가장자리로 스러지는 빛 (한 가지 색 원판은 넓게 뜰 때 탁한 얼룩처럼 보였다)
      const glow = ctx.createRadialGradient(x, y, 0, x, y, rr);
      glow.addColorStop(0, "#ffffff");
      glow.addColorStop(Math.max(0.02, 0.4 * (1 - k)), mix(f.color, "#ffffff", 0.35));
      glow.addColorStop(0.72, `${f.color}90`);
      glow.addColorStop(1, `${f.color}00`);
      ctx.globalAlpha = (1 - k) * 0.85;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(x, y, rr, 0, Math.PI * 2);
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
      if (!lowFx && (f.radius ?? 60) <= 110) {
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
    } else if (f.kind === "bolt") {
      // 물감 벼락: 위에서 (x, y)로 꽂히는 지그재그. 꽂힌 뒤 가늘어지며 사라진다
      const u = v.scale;
      const down = Math.min(1, k * 4);
      const w = (1 - k) * u;
      const pts = [[34, -230], [6, -150], [26, -140], [-6, -66], [14, -58], [0, 0]] as const;
      const n = Math.max(2, Math.ceil(down * pts.length));
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.2);
      ctx.beginPath();
      for (const [dx, dy] of pts.slice(0, n)) ctx.lineTo(x + dx * u, y + dy * u);
      for (const [col, lw] of [[INK, 17], [f.color, 11], ["#ffffff", 3.5]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw * w;
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (f.kind === "swap") {
      // 바꿔치기: 두 자리를 잇는 굽은 화살표 둘이 엇갈려 지나가고, 가운데서 마술 장갑이 휙 돈다
      const [x2, y2] = toScreen(v, f.x2 ?? f.x, f.y2 ?? f.y);
      const u = v.scale;
      const mx = (x + x2) / 2;
      const my = (y + y2) / 2;
      const bend = 0.28;
      const nx = -(y2 - y) * bend;
      const ny = (x2 - x) * bend;
      const go = Math.min(1, k * 2.2);
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.globalAlpha = Math.min(1, (1 - k) * 2);
      for (const [ax, ay, bx, by, s, col] of [[x, y, x2, y2, 1, "#c89bff"], [x2, y2, x, y, -1, "#ffd43b"]] as const) {
        const at = (q: number): [number, number] => {
          const cx = mx + nx * s;
          const cy = my + ny * s;
          return [(1 - q) ** 2 * ax + 2 * (1 - q) * q * cx + q * q * bx, (1 - q) ** 2 * ay + 2 * (1 - q) * q * cy + q * q * by];
        };
        const from = Math.max(0, go - 0.55);
        ctx.beginPath();
        for (let q = 0; q <= 12; q++) ctx.lineTo(...at(from + ((go - from) * q) / 12));
        ctx.strokeStyle = INK;
        ctx.lineWidth = 8 * u;
        ctx.stroke();
        ctx.strokeStyle = col;
        ctx.lineWidth = 4.5 * u;
        ctx.stroke();
        const [hx, hy] = at(go);
        const [px0, py0] = at(Math.max(0, go - 0.06));
        const a = Math.atan2(hy - py0, hx - px0);
        ctx.fillStyle = col;
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2.2 * u;
        ctx.beginPath();
        for (const [d, t] of [[13, 0], [10, 2.35], [10, -2.35]] as const) ctx.lineTo(hx + Math.cos(a + t) * d * u, hy + Math.sin(a + t) * d * u);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      // 두 자리의 뽀얀 연기
      for (const [qx, qy] of [[x, y], [x2, y2]] as const)
        for (let q = 0; q < (lowFx ? 0 : 6); q++) {
          const a = (q / 6) * Math.PI * 2 + 0.4;
          const d = (10 + 22 * Math.sqrt(k)) * u;
          ctx.globalAlpha = 0.65 * (1 - k);
          ctx.fillStyle = q % 2 ? "#f2e6ff" : "#ffffff";
          ctx.beginPath();
          ctx.arc(qx + Math.cos(a) * d, qy + Math.sin(a) * d, 8 * (1 - k * 0.5) * u, 0, Math.PI * 2);
          ctx.fill();
        }
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      ctx.save();
      ctx.translate(mx, my);
      ctx.rotate((k - 0.4) * 2.4);
      sprite(ctx, ART.glove, 0, 0, 46 * u * Math.min(1, k * 6));
      ctx.restore();
      ctx.globalAlpha = 1;
    } else if (f.kind === "shard") {
      // 방울 껍질 조각: 휜 조각이 빙글빙글 돌며 날아가 떨어진다
      const sx = x + (f.vx ?? 0) * f.t * v.scale;
      const sy = y + ((f.vy ?? 0) * f.t + 420 * f.t * f.t) * v.scale;
      const r = (f.radius ?? 20) * v.scale * (1 - k * 0.35);
      const a = (f.ang ?? 0) + f.t * ((f.vx ?? 0) > 0 ? 7 : -7);
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.5);
      ctx.beginPath();
      ctx.arc(sx, sy, r, a - 0.75, a + 0.75);
      ctx.arc(sx + Math.cos(a) * r * 0.1, sy + Math.sin(a) * r * 0.1, r * 0.46, a + 0.95, a - 0.95, true);
      ctx.closePath();
      ctx.lineJoin = "round";
      ctx.strokeStyle = INK;
      ctx.lineWidth = Math.max(2, 3.6 * v.scale);
      ctx.stroke();
      ctx.fillStyle = f.color;
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = Math.max(1, 2 * v.scale);
      ctx.beginPath();
      ctx.arc(sx, sy, r * 0.86, a - 0.45, a + 0.1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (f.kind === "coin") {
      // 저금통에서 솟구친 동전: 빙글 돌며 포물선으로 떨어진다
      const cx = x + (f.vx ?? 0) * f.t * v.scale;
      const cy = y + ((f.vy ?? 0) * f.t + 420 * f.t * f.t) * v.scale;
      const w = (f.radius ?? 11) * 2.2 * v.scale;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - k) * 3);
      ctx.translate(cx, cy);
      ctx.scale(0.35 + 0.65 * Math.abs(Math.cos(f.t * 11 + (f.vx ?? 0))), 1);
      sprite(ctx, ART.coin, 0, 0, w);
      ctx.restore();
    } else if (f.kind === "slurp") {
      // 후루룩: 삼킨 자리에서 볼까지 굽은 길을 따라 방울 알갱이 셋이 줄지어 작아지며 빨려 든다
      const [x2, y2] = toScreen(v, f.x2 ?? f.x, f.y2 ?? f.y);
      const cx = (x + x2) / 2 - (y2 - y) * 0.22;
      const cy = (y + y2) / 2 + (x2 - x) * 0.22;
      const at = (q: number): [number, number] => [(1 - q) ** 2 * x + 2 * (1 - q) * q * cx + q * q * x2, (1 - q) ** 2 * y + 2 * (1 - q) * q * cy + q * q * y2];
      const head = Math.min(1, k * 1.25);
      ctx.lineCap = "round";
      ctx.globalAlpha = 0.4 * (1 - k);
      ctx.strokeStyle = f.color;
      ctx.lineWidth = (f.radius ?? 12) * 0.9 * v.scale;
      ctx.beginPath();
      for (let q = 0; q <= 10; q++) ctx.lineTo(...at(Math.max(0, head - 0.5) + ((head - Math.max(0, head - 0.5)) * q) / 10));
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (let q = lowFx ? 0 : 2; q >= 0; q--) {
        const go = head - q * 0.17;
        if (go <= 0 || go >= 1) continue;
        const [sx, sy] = at(go);
        const r = (f.radius ?? 12) * (1 - q * 0.26) * (1 - go * 0.55) * v.scale;
        ctx.fillStyle = f.color;
        ctx.strokeStyle = INK;
        ctx.lineWidth = Math.max(1.5, 2.4 * v.scale);
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(sx - r * 0.32, sy - r * 0.36, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (f.kind === "wave") {
      // 소리 물결: 남색 테를 두른 활꼴 셋이 앞으로 퍼지며 가늘어진다
      const reach = (f.radius ?? 110) * v.scale;
      const half = f.half ?? 0.6;
      const a = f.ang ?? 0;
      ctx.lineCap = "round";
      for (let q = 0; q < 3; q++) {
        const go = k * 1.35 - q * 0.17;
        if (go <= 0 || go >= 1) continue;
        const rr = reach * (0.26 + 0.74 * go);
        for (const [col, w] of [[INK, 9], [q === 1 ? "#ffffff" : f.color, 5]] as const) {
          ctx.globalAlpha = (1 - go) * (col === INK ? 0.7 : 1);
          ctx.strokeStyle = col;
          ctx.lineWidth = w * (1 - go * 0.55) * v.scale;
          ctx.beginPath();
          ctx.arc(x, y, rr, a - half, a + half);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    } else if (f.kind === "gust") {
      // 부채 바람: 옅은 부채꼴 위로 초승달 물결 셋이 잇따라 밀려 나간다 (끊긴 줄이 바람결로 보인다)
      const range = (f.radius ?? 190) * v.scale;
      const half = f.half ?? 0.8;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(f.ang ?? 0);
      const cone = ctx.createRadialGradient(0, 0, range * 0.12, 0, 0, range);
      cone.addColorStop(0, "rgba(226,212,255,0.34)");
      cone.addColorStop(1, "rgba(226,212,255,0)");
      ctx.globalAlpha = 1 - k;
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, range, -half, half);
      ctx.fill();
      ctx.lineCap = "round";
      for (let q = 0; q < 3; q++) {
        const go = Math.min(1, Math.max(0, k * 1.5 - q * 0.2));
        if (go <= 0) continue;
        const rr = range * (0.2 + 0.76 * (1 - (1 - go) ** 2));
        const h = half * (0.92 - q * 0.12);
        ctx.globalAlpha = (1 - k) * (0.95 - q * 0.2);
        ctx.strokeStyle = q === 1 ? "#cbb4ff" : "#ffffff";
        ctx.lineWidth = Math.max(1.5, (6 - q) * v.scale * (1 - k * 0.5));
        ctx.setLineDash([rr * h * 0.62, rr * h * 0.2]);
        ctx.lineDashOffset = -q * rr * 0.17;
        ctx.beginPath();
        ctx.arc(0, 0, rr, -h, h);
        ctx.stroke();
      }
      ctx.restore();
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
      // 톡 튀어나와 잠깐 또렷이 머물다가 끝의 1/3에서 스러진다
      const size = f.size ?? 1;
      const pop = f.t < 0.09 ? 0.55 + 7.2 * f.t : f.t < 0.18 ? 1.2 - 2.2 * (f.t - 0.09) : 1;
      ctx.globalAlpha = Math.min(1, (1 - k) * 2.8);
      ctx.font = `${Math.round(22 * size * v.scale)}px Jua, "Gowun Dodum", sans-serif`;
      ctx.textAlign = "center";
      ctx.lineJoin = "round";
      const lw = Math.max(3, 6 * size * v.scale);
      // 화면 끝에서 글자가 잘리지 않게 안쪽으로 당긴다
      const half = ctx.measureText(f.text).width / 2 + lw + 20 * v.scale;
      const tx = ctx.canvas.width > half * 2 ? Math.min(ctx.canvas.width - half, Math.max(half, x)) : x;
      const px1 = 22 * size * v.scale;
      const up = px1 * 1.05;
      const down = px1 * 0.4;
      const rise = Math.max(26 * size * v.scale, y - 30 * v.scale * k);
      const hw = half - 20 * v.scale;
      if (f.shift === undefined) {
        // 처음 뜰 때 먼저 뜬 글과 겹치면 한 줄씩 내린다. 너무 멀어지면 제자리에 둔다
        let at = rise;
        for (let n = 0; n < 4; n++) {
          const hit = placedText.find(([l, a, r, b]) => tx + hw > l && tx - hw < r && at + down > a && at - up < b);
          if (!hit) break;
          at = hit[3] + up + 1;
        }
        f.shift = at - rise > 90 * v.scale ? 0 : (at - rise) / v.scale;
      }
      let ty = rise + f.shift * v.scale;
      // 위쪽 HUD·연쇄 총합·배너 자리는 비켜 그 아래로 (띠는 위에서 아래 차례)
      let moved = false;
      for (const [a, b] of textZones)
        if (ty + down > a && ty - up < b) {
          ty = b + up;
          moved = true;
        }
      // 비켜 온 글끼리 한 줄에 몰리지 않게 이어서 쌓는다
      for (let n = 0; moved && n < 4; n++) {
        const hit = placedText.find(([l, a, r, b]) => tx + hw > l && tx - hw < r && ty + down > a && ty - up < b);
        if (!hit) break;
        ty = hit[3] + up + 1;
      }
      placedText.push([tx - hw, ty - up, tx + hw, ty + down]);
      ctx.save();
      ctx.translate(tx, ty - px1 * 0.35);
      if (!lowFx) ctx.scale(pop, pop);
      // 아케이드 글자: 남색 그림자와 굵은 외곽선, 위가 밝은 사탕색
      ctx.strokeStyle = ctx.fillStyle = INK;
      ctx.lineWidth = lw;
      ctx.strokeText(f.text, 0, px1 * 0.35 + 2.4 * size * v.scale);
      ctx.strokeText(f.text, 0, px1 * 0.35);
      const candy = f.gala ? ctx.createLinearGradient(-hw * 0.9, 0, hw * 0.9, 0) : ctx.createLinearGradient(0, -px1 * 0.45, 0, px1 * 0.45);
      if (f.gala) ["#ff8fcf", "#ffd84a", "#8dffb0", "#7ee8ff", "#c9a6ff"].forEach((c, i) => candy.addColorStop(i / 4, c));
      else {
        candy.addColorStop(0, mix(f.color, "#ffffff", 0.75));
        candy.addColorStop(0.55, f.color);
        candy.addColorStop(1, mix(f.color, "#ff8a3c", 0.22));
      }
      ctx.fillStyle = candy;
      ctx.fillText(f.text, 0, px1 * 0.35);
      ctx.restore();
      ctx.lineJoin = "miter";
      ctx.globalAlpha = 1;
    }
  }
}
