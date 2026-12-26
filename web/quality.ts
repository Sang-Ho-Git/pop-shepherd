/**
 * 느린 PC를 위한 화질 단계 (화면 전용, 시뮬에는 영향 없음).
 * 1) 판 중 프레임 간격 중앙값이 20ms를 넘으면 그리기 해상도를 낮춘다.
 * 2) 설정이 '자동'이고 해상도 바닥에서도 25ms를 넘으면 효과를 줄인다.
 * 3) 17.5ms 안(60fps)이 5초 넘게 이어지면 한 단계씩 되돌린다 (효과 먼저, 그다음 해상도).
 *    같은 단계에서 두 번 느렸으면 그 판에서는 다시 올리지 않는다 (오르내림 반복 방지).
 * 새 판을 시작하면 처음 단계부터 다시 잰다.
 * 설정 '효과 줄이기': 자동(기본) · 켜짐 · 꺼짐. 꺼짐이면 효과를 줄이지 않고 해상도도 1 아래로 내리지 않는다.
 */
export type FxMode = "auto" | "on" | "off";
export const FX_MODES: FxMode[] = ["auto", "on", "off"];
export const FX_LABEL: Record<FxMode, string> = { auto: "자동", on: "켜짐", off: "꺼짐" };

/** 느린 PC에서 내려갈 수 있는 가장 낮은 해상도 (1920×1080이면 1152×648) */
export const MIN_SCALE = 0.6;
const SLOW_MS = 20;
const VERY_SLOW_MS = 25;
const FAST_MS = 17.5;
const WINDOW = 60;
/** 되돌리기 전에 빨라야 하는 시간 (ms) */
export const RECOVER_MS = 5000;
/** 이보다 긴 간격은 튄 값 (창 전환·불러오기)이라 재지 않는다 */
export const SPIKE_MS = 250;
/** 창으로 돌아온 직후는 재지 않는다 (ms) */
export const SETTLE_MS = 1000;

export interface Quality {
  scale: number;
  /** 자동 단계가 효과를 줄였는가 */
  autoLow: boolean;
  gaps: number[];
  /** 빠른 상태가 이어진 시간 (ms) */
  good: number;
  /** 단계마다 느렸던 횟수 (키: 해상도 값 또는 "fx") */
  fails: Record<string, number>;
}

export function newQuality(scale: number): Quality {
  return { scale, autoLow: false, gaps: [], good: 0, fails: {} };
}

export function floorScale(mode: FxMode): number {
  return mode === "off" ? 1 : MIN_SCALE;
}

export function lowEffects(q: Quality, mode: FxMode): boolean {
  return mode === "on" || (mode === "auto" && q.autoLow);
}

/**
 * 이 프레임 간격을 느림 판정에 넣을지. 판이 실제로 돌고(일시정지·카드·메뉴 아님), 창에 초점이 있고,
 * 돌아온 지 1초가 지났고, 튄 값이 아닐 때만. (초점 없는 창은 30fps로 묶일 수 있어 느림이 아니다)
 */
export function measurable(s: { gap: number; playing: boolean; focused: boolean; sinceReturn: number }): boolean {
  return s.playing && s.focused && s.sinceReturn >= SETTLE_MS && s.gap <= SPIKE_MS;
}

const round = (x: number): number => Math.round(x * 100) / 100;
const down = (scale: number, floor: number): number => round(Math.max(floor, scale - (scale > 1 ? 0.25 : 0.2)));
const up = (scale: number, max: number): number => round(Math.min(max, scale + (scale < 1 ? 0.2 : 0.25)));

/** 프레임 간격 하나를 넣는다. 해상도나 효과 단계가 바뀌었으면 true */
export function adapt(q: Quality, gap: number, mode: FxMode, maxScale: number): boolean {
  if (gap > SPIKE_MS) return false;
  q.gaps.push(gap);
  const sum = q.gaps.reduce((a, b) => a + b, 0);
  // 아주 느린 기기는 60프레임이 몇 초라 1.5초치가 차면 바로 판단한다
  if (q.gaps.length < WINDOW && !(q.gaps.length >= 15 && sum > 1500)) return false;
  const median = [...q.gaps].sort((a, b) => a - b)[q.gaps.length >> 1]!;
  q.gaps = [];
  const floor = Math.min(floorScale(mode), maxScale);
  const failed = (k: string | number): void => {
    q.fails[k] = (q.fails[k] ?? 0) + 1;
  };
  if (median > SLOW_MS && q.scale > floor) {
    failed(q.scale);
    q.scale = down(q.scale, floor);
    q.good = 0;
    return true;
  }
  if (median > VERY_SLOW_MS && mode === "auto" && !q.autoLow) {
    failed("fx");
    q.autoLow = true;
    q.good = 0;
    return true;
  }
  if (median > FAST_MS) {
    q.good = 0;
    return false;
  }
  q.good += sum;
  if (q.good < RECOVER_MS) return false;
  q.good = 0;
  if (q.autoLow && (q.fails.fx ?? 0) < 2) {
    q.autoLow = false;
    return true;
  }
  const next = up(q.scale, maxScale);
  if (next > q.scale && (q.fails[next] ?? 0) < 2) {
    q.scale = next;
    return true;
  }
  return false;
}
