/**
 * 느린 PC를 위한 화질 단계 (화면 전용, 시뮬에는 영향 없음).
 * 1) 판 중 프레임 간격 중앙값이 20ms를 넘으면 그리기 해상도를 낮춘다.
 * 2) 설정이 '자동'이고 해상도 바닥에서도 25ms를 넘으면 효과를 줄인다.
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

export interface Quality {
  scale: number;
  /** 자동 단계가 효과를 줄였는가 */
  autoLow: boolean;
  gaps: number[];
  fast: number;
  /** 한 번 느렸던 해상도로는 다시 올리지 않는다 */
  slow: Set<number>;
}

export function newQuality(scale: number): Quality {
  return { scale, autoLow: false, gaps: [], fast: 0, slow: new Set() };
}

export function floorScale(mode: FxMode): number {
  return mode === "off" ? 1 : MIN_SCALE;
}

export function lowEffects(q: Quality, mode: FxMode): boolean {
  return mode === "on" || (mode === "auto" && q.autoLow);
}

const round = (x: number): number => Math.round(x * 100) / 100;

/** 프레임 간격 하나를 넣는다. 해상도가 바뀌었으면 true (캔버스를 다시 잡아야 한다) */
export function adapt(q: Quality, gap: number, mode: FxMode, maxScale: number): boolean {
  if (gap > 500) return false; // 탭 전환 등 (실제 느림이 아님)
  q.gaps.push(gap);
  // 아주 느린 기기는 60프레임이 몇 초라 1.5초치가 차면 바로 판단한다
  if (q.gaps.length < WINDOW && !(q.gaps.length >= 15 && q.gaps.reduce((a, b) => a + b, 0) > 1500)) return false;
  const median = [...q.gaps].sort((a, b) => a - b)[q.gaps.length >> 1]!;
  q.gaps = [];
  const floor = Math.min(floorScale(mode), maxScale);
  if (median > SLOW_MS && q.scale > floor) {
    q.slow.add(q.scale);
    q.scale = round(Math.max(floor, q.scale - (q.scale > 1 ? 0.25 : 0.2)));
    q.fast = 0;
    return true;
  }
  if (median > VERY_SLOW_MS && mode === "auto") q.autoLow = true;
  if (median > FAST_MS) {
    q.fast = 0;
    return false;
  }
  // 충분히 빠르면 (이전에 느렸던 적 없는 해상도로만) 천천히 올린다
  q.fast++;
  const up = round(Math.min(maxScale, q.scale + (q.scale < 1 ? 0.2 : 0.25)));
  if (q.fast >= 4 && up > q.scale && !q.slow.has(up)) {
    q.scale = up;
    q.fast = 0;
    return true;
  }
  return false;
}
