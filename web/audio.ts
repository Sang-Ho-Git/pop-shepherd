/**
 * 효과음 (트리 4.2 손맛). 파일 없이 WebAudio로 합성한다.
 * 브라우저는 사용자가 한 번 누른 뒤에야 소리를 낼 수 있으므로, 첫 클릭·키 입력 때 unlock()을 부른다.
 * 콤보 음정: 연쇄 단계마다 5음계로 한 칸씩 올라간다 (도 레 미 솔 라 …).
 */

const PENTA = [0, 2, 4, 7, 9];
const MUTE_KEY = "pop-shepherd-mute";

let ac: AudioContext | null = null;
let master: GainNode | null = null;
let muted = (() => {
  try {
    return localStorage.getItem(MUTE_KEY) === "1";
  } catch {
    return false;
  }
})();

const VOL_KEY = "pop-shepherd-volume";
/** 볼륨 0~1 (효과음, 음악). 저장해 두고 다음에도 쓴다 */
const vol = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(VOL_KEY) ?? "null") as { sfx?: number; music?: number } | null;
    // 숫자가 아닌 값이 저장돼 있으면 기본값 (그대로 두면 음량에 NaN이 들어가 소리가 통째로 안 났다)
    const level = (x: unknown, d: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.min(1, Math.max(0, x)) : d);
    return { sfx: level(v?.sfx, 0.7), music: level(v?.music, 0.5) };
  } catch {
    return { sfx: 0.7, music: 0.5 };
  }
})();
let musicBus: GainNode | null = null;
const applyGain = (): void => {
  // 효과음 0.7이 전과 같은 크기(0.5)다
  if (master) master.gain.value = muted ? 0 : vol.sfx / 1.4;
  if (musicBus) musicBus.gain.value = muted ? 0 : vol.music * 0.5;
};
export function getVolume(kind: "sfx" | "music"): number {
  return vol[kind];
}
export function setVolume(kind: "sfx" | "music", v: number): void {
  vol[kind] = Math.min(1, Math.max(0, v));
  try {
    localStorage.setItem(VOL_KEY, JSON.stringify(vol));
  } catch {
    // 기억하지 못해도 지금은 적용된다
  }
  applyGain();
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  try {
    localStorage.setItem(MUTE_KEY, m ? "1" : "0");
  } catch {
    // 기억하지 못해도 지금은 적용된다
  }
  applyGain();
}

/** 창을 떠나 있는 동안: 소리를 멈추고 새 소리도 만들지 않는다 (돌아왔을 때 밀린 소리가 한꺼번에 나지 않게) */
let asleep = false;
export function setAsleep(on: boolean): void {
  asleep = on;
  if (!ac) return;
  if (on) void ac.suspend();
  else void ac.resume();
}

export function unlock(): void {
  if (ac) {
    if (ac.state === "suspended") void ac.resume();
    return;
  }
  try {
    ac = new AudioContext();
    master = ac.createGain();
    master.connect(ac.destination);
    musicBus = ac.createGain();
    musicBus.connect(ac.destination);
    applyGain();
    setInterval(musicTick, 120);
  } catch {
    ac = null;
  }
}

/** 동시에 울리는 소리의 상한: 한꺼번에 몰리면 새 소리를 버린다 (겹친 음량이 합쳐져 깨지는 것도 막는다) */
export const MAX_VOICES = 32;
let voices = 0;
export const voiceCount = (): number => voices;
function hold(node: OscillatorNode | AudioBufferSourceNode): void {
  voices++;
  node.onended = () => {
    voices--;
  };
}

/** 같은 소리를 다시 낼 수 있을 때까지의 간격 (ms). 같은 틱에 수십 번 불려도 한 번만 난다 */
export const SOUND_GAP: Record<string, number> = {
  pop: 25, stick: 60, cushion: 45, hit: 120, warn: 300, throwBall: 50, chest: 180, whistle: 150,
  clear: 400, levelUp: 200, tick: 200, boss: 800, evolve: 500, bomb: 200, boom: 120, heal: 150,
  death: 1000, revive: 1000, unlock: 600, win: 2000, buy: 80, frost: 250, gust: 250,
  moon: 800, eclipse: 1000, eclipseEnd: 1000, beam: 300, altar: 600, parade: 600,
  dailyStart: 600, dailyDone: 2000, toggle: 80, star: 800, found: 800, zap: 200, starfall: 150, swap: 250, gulp: 300, echo: 150, bank: 400, armorBreak: 150,
  forkOpen: 800, forkPick: 400, coin: 110, bankFull: 600, armorUp: 300, stamp: 800, milestone: 1500, achieve: 800, card: 800,
};
const lastPlayed: Record<string, number> = {};
function gate(name: string): boolean {
  const now = performance.now();
  if (now - (lastPlayed[name] ?? -1e9) < (SOUND_GAP[name] ?? 0)) return false;
  lastPlayed[name] = now;
  return true;
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0): void {
  if (!ac || !master || muted || asleep || voices >= MAX_VOICES) return;
  const t = ac.currentTime + delay;
  const o = ac.createOscillator();
  const gn = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  gn.gain.setValueAtTime(0.0001, t);
  gn.gain.exponentialRampToValueAtTime(vol, t + 0.008);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn).connect(master);
  hold(o);
  o.start(t);
  o.stop(t + dur + 0.02);
}

/** 걸러 낸 잡음. sweepTo를 주면 거르는 높이가 그쪽으로 미끄러진다 (입바람 "후-") */
function noise(dur: number, vol: number, freq: number, sweepTo?: number, delay = 0, q = 1): void {
  if (!ac || !master || muted || asleep || voices >= MAX_VOICES) return;
  const t = ac.currentTime + delay;
  const len = Math.floor(ac.sampleRate * dur);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ac.createBufferSource();
  src.buffer = buf;
  const f = ac.createBiquadFilter();
  f.type = "bandpass";
  f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  const gn = ac.createGain();
  gn.gain.value = vol;
  src.connect(f).connect(gn).connect(master);
  hold(src);
  src.start(t);
}

/** 물방울 소리 "뽁": 사인파가 짧게 위로 솟는다. 방울 나라 소리의 기본 재료 */
function blip(freq: number, dur: number, vol: number, delay = 0, rise = 1.9): void {
  tone(freq, dur, "sine", vol, freq * rise, delay);
}

/** 연쇄 단계 step의 음 (Hz). 단계가 오를수록 5음계로 한 칸씩 */
export function comboPitch(step: number): number {
  const octave = Math.floor(step / PENTA.length);
  const semis = (PENTA[step % PENTA.length] as number) + 12 * octave;
  return 523.25 * Math.pow(2, semis / 12);
}

/**
 * 12/4 방울 나라 소리: 네모·톱니파(딱딱한 전자음)를 빼고 사인파 물방울 "뽁"과 부드러운 잡음으로 바꿨다.
 * 콤보 음정(연쇄 단계마다 5음계 한 칸)은 그대로다.
 */
export const sfx = {
  /** 팝: 방울이 터지는 "뽁!" + 톡 터지는 막 소리. 큰 무리일수록 길고 낮은 울림이 붙는다 */
  pop(size: number, chainDepth: number): void {
    const f = comboPitch(chainDepth);
    blip(f * 0.6, 0.07 + size * 0.008, 0.34, 0, 1.7);
    tone(f, 0.14 + size * 0.015, "triangle", 0.2, undefined, 0.02);
    noise(0.035, 0.22, 3200, 1200, 0, 0.8);
    if (size >= 5) tone(f * 0.5, 0.3, "sine", 0.22, f * 0.35, 0.02);
  },
  /** 공 던지기: 빨대로 "퐁" */
  throwBall(): void {
    tone(620, 0.09, "sine", 0.22, 300);
    noise(0.05, 0.1, 1400, 700);
  },
  /** 공이 무리에 붙음: 말랑한 "톡" */
  stick(): void {
    blip(420, 0.06, 0.18, 0, 1.35);
  },
  /** 쿠션: 유리구슬이 벽에 "딱" 부딪히는 소리. 쿠션 수가 늘수록 음이 올라간다 */
  cushion(n: number): void {
    const f = comboPitch(Math.min(9, n + 1)) * 1.5;
    tone(f, 0.09, "triangle", 0.2, f * 0.7);
    noise(0.03, 0.14, 2600, 1800, 0, 1.2);
  },
  /** 내가 맞음: 둔한 "붕" (물속에서 부딪힌 느낌) */
  hit(): void {
    tone(210, 0.2, "sine", 0.34, 80);
    noise(0.08, 0.16, 500, 200);
  },
  /** 입바람: "후-" 하는 바람에 물방울이 뒤따라 떠오른다 */
  whistle(): void {
    noise(0.32, 0.3, 900, 2600, 0, 0.7);
    blip(700, 0.06, 0.12, 0.1);
    blip(980, 0.06, 0.11, 0.17);
    blip(1320, 0.07, 0.1, 0.24);
  },
  /** 레벨업: 물방울 셋이 올라가고 끝에 반짝 */
  levelUp(): void {
    [0, 2, 4].forEach((s, i) => blip(comboPitch(s + 5) * 0.75, 0.12, 0.22, i * 0.07, 1.34));
    tone(comboPitch(12), 0.3, "sine", 0.14, undefined, 0.22);
  },
  /** 스테이지 끝 카운트다운: 물방울 틱 (마지막 1초는 한 음 높게) */
  tick(last = false): void {
    blip(last ? 780 : 560, 0.07, 0.2, 0, 1.25);
  },
  /** 보스 공격 예고: 낮은 물방울 두 번 (아래로 떨어지는 음이라 팝과 구별된다) */
  warn(): void {
    tone(330, 0.13, "triangle", 0.2, 220);
    tone(330, 0.13, "triangle", 0.2, 220, 0.16);
  },
  /** 보스 등장: 깊은 물속에서 큰 방울이 올라오는 소리 */
  boss(): void {
    tone(70, 0.9, "sine", 0.4, 150);
    tone(105, 0.9, "triangle", 0.14, 225);
    noise(0.7, 0.12, 200, 600, 0, 0.6);
    blip(300, 0.1, 0.12, 0.55);
    blip(420, 0.1, 0.1, 0.7);
  },
  /** 상자·보상: 반짝이는 물방울 네 개 */
  chest(): void {
    [4, 7, 9, 12].forEach((s, i) => {
      blip(comboPitch(s) * 0.8, 0.1, 0.18, i * 0.06, 1.25);
      tone(comboPitch(s) * 2, 0.16, "sine", 0.06, undefined, i * 0.06 + 0.02);
    });
  },
  /** 스테이지 클리어: 물방울 여섯이 차례로 올라가고 마지막에 화음 */
  clear(): void {
    [0, 2, 4, 7, 9, 12].forEach((s, i) => blip(comboPitch(s) * 0.8, 0.13, 0.2, i * 0.08, 1.25));
    [12, 16, 19].forEach((s) => tone(comboPitch(0) * Math.pow(2, s / 12), 0.5, "sine", 0.1, undefined, 0.5));
  },
  /** 무기 진화: 아래에서 솟아오르는 긴 음 뒤에 높은 화음과 반짝임 */
  evolve(): void {
    tone(130, 0.5, "sine", 0.26, 520);
    noise(0.45, 0.14, 500, 4000, 0, 0.7);
    [12, 16, 19, 24].forEach((s) => tone(comboPitch(0) * Math.pow(2, s / 12), 0.6, "triangle", 0.1, undefined, 0.45));
    [10, 12, 14].forEach((s, i) => blip(comboPitch(s), 0.08, 0.12, 0.55 + i * 0.07, 1.3));
  },
  /** 색 폭탄: 낮게 "펑" 하고 물방울이 흩어진다 */
  bomb(): void {
    tone(160, 0.35, "sine", 0.34, 50);
    noise(0.25, 0.3, 700, 200, 0, 0.6);
    [6, 9, 11].forEach((s, i) => blip(comboPitch(s), 0.06, 0.12, 0.05 + i * 0.04, 1.6));
  },
  /** 폭죽 통 폭발: 짧은 "펑" (입바람의 "후-"와 구별) */
  boom(): void {
    tone(120, 0.22, "sine", 0.3, 55);
    noise(0.14, 0.24, 1100, 300, 0, 0.7);
  },
  /** 우유 회복: 부드럽게 올라가는 두 음 */
  heal(): void {
    tone(440, 0.14, "sine", 0.18, 550);
    tone(660, 0.2, "sine", 0.16, 830, 0.1);
  },
  /** 쓰러짐: 천천히 내려가는 세 음 */
  death(): void {
    [0, 1, 2].forEach((i) => tone(330 / Math.pow(1.3, i), 0.35, "sine", 0.24, 250 / Math.pow(1.3, i), i * 0.22));
    noise(0.4, 0.14, 400, 120);
  },
  /** 두 번째 기회: 내려갔다가 다시 솟는다 */
  revive(): void {
    tone(200, 0.4, "sine", 0.26, 800);
    [7, 9, 12].forEach((s, i) => blip(comboPitch(s), 0.1, 0.16, 0.25 + i * 0.08, 1.25));
  },
  /** 새로 열림·업적: 짧은 "따라란" */
  unlock(): void {
    [0, 4, 7].forEach((s, i) => blip(comboPitch(0) * Math.pow(2, s / 12), 0.14, 0.2, i * 0.11, 1.15));
    tone(comboPitch(0) * 2, 0.45, "triangle", 0.14, undefined, 0.33);
  },
  /** 완주: 긴 팡파르 */
  win(): void {
    [0, 4, 7, 12, 7, 12, 16].forEach((s, i) => blip(comboPitch(0) * Math.pow(2, s / 12), 0.16, 0.2, i * 0.13, 1.12));
    [0, 4, 7, 12].forEach((s) => tone(comboPitch(0) * Math.pow(2, s / 12), 1.1, "triangle", 0.09, undefined, 0.95));
  },
  /** 상점·영구 강화에서 삼: 동전 "짤랑" */
  buy(): void {
    tone(1320, 0.07, "triangle", 0.16);
    tone(1760, 0.14, "triangle", 0.14, undefined, 0.06);
  },
  /** 보름달 방울 등장: 보스 소리 위에 높고 긴 달빛 음 셋 */
  moon(): void {
    [19, 23, 26].forEach((s, i) => tone(comboPitch(0) * Math.pow(2, s / 12), 0.7, "sine", 0.08, undefined, 0.35 + i * 0.18));
  },
  /** 월식 시작: 빛이 꺼지듯 길게 내려간다 */
  eclipse(): void {
    tone(660, 0.8, "sine", 0.22, 110);
    tone(445, 0.8, "triangle", 0.1, 74, 0.05);
    noise(0.6, 0.1, 1800, 200, 0, 0.7);
  },
  /** 월식 끝: 빛이 돌아오듯 올라가며 반짝 (이제 때릴 수 있다) */
  eclipseEnd(): void {
    tone(220, 0.4, "sine", 0.2, 880);
    [9, 12].forEach((s, i) => blip(comboPitch(s), 0.09, 0.16, 0.3 + i * 0.09, 1.25));
  },
  /** 달빛 줄 예고: 높은 데서 빛이 모이는 소리 (다른 예고의 낮은 두 방울과 구별) */
  beam(): void {
    tone(520, 0.4, "triangle", 0.14, 1560);
    noise(0.35, 0.06, 3000, 6000, 0, 2);
  },
  /** 위험 제단이 열림: 낮게 두 번 두드리고 올라간다 */
  altar(): void {
    tone(196, 0.18, "triangle", 0.24);
    tone(196, 0.18, "triangle", 0.24, undefined, 0.2);
    tone(294, 0.4, "sine", 0.2, 392, 0.4);
  },
  /** 무지개 소풍: 통통 튀는 물방울 행렬 */
  parade(): void {
    [5, 7, 9, 7, 10, 12].forEach((s, i) => blip(comboPitch(s) * 0.75, 0.09, 0.15, i * 0.09, 1.35));
  },
  /** 오늘의 도전 시작: "준비, 땅!" */
  dailyStart(): void {
    [0, 0, 7].forEach((s, i) => blip(comboPitch(0) * Math.pow(2, s / 12), 0.12, 0.2, i * 0.16, 1.2));
  },
  /** 오늘의 도전을 마침 (완주가 아니어도) */
  dailyDone(): void {
    [0, 4, 7, 12].forEach((s, i) => blip(comboPitch(0) * Math.pow(2, s / 12), 0.14, 0.18, i * 0.1, 1.15));
  },
  /** 켜고 끄기 (장난·장식): 켜면 올라가고 끄면 내려간다 */
  toggle(on: number): void {
    blip(on ? 520 : 700, 0.07, 0.18, 0, on ? 1.5 : 0.65);
  },
  /** 솜씨 별 달성: 높은 반짝임 셋 (앞의 팡파르와 겹치지 않게 조금 늦게) */
  star(): void {
    [12, 16, 19].forEach((s, i) => tone(comboPitch(0) * Math.pow(2, s / 12) * 2, 0.25, "sine", 0.12, undefined, 0.5 + i * 0.1));
  },
  /** 도감 새 항목: 조용한 두 방울 */
  found(): void {
    blip(880, 0.08, 0.1, 0.45, 1.3);
    blip(1175, 0.09, 0.1, 0.55, 1.3);
  },
  /** 얼음 숨: 맑게 사각거린다 */
  frost(): void {
    noise(0.16, 0.12, 5200, 6800, 0, 2);
    blip(1760, 0.08, 0.07, 0.03, 1.2);
  },
  /** 번개 줄을 타고 터짐: 짧게 "지직" */
  zap(): void {
    noise(0.09, 0.14, 3800, 7000, 0, 3);
    tone(1500, 0.07, "triangle", 0.1, 600);
  },
  /** 별가루가 떨어짐: 높은 "띵" */
  starfall(): void {
    blip(1568, 0.1, 0.1, 0, 1.25);
    blip(2093, 0.12, 0.07, 0.06, 1.15);
  },
  /** 바꿔치기: 오르락내리락 "뾰롱" */
  swap(): void {
    tone(520, 0.1, "sine", 0.16, 900);
    tone(900, 0.1, "sine", 0.13, 520, 0.08);
  },
  /** 볼주머니: 낮게 "후룩" */
  gulp(): void {
    tone(330, 0.11, "sine", 0.24, 150);
    blip(240, 0.09, 0.2, 0.11, 2.2);
  },
  /** 메아리: 두 번 작아지며 울린다 */
  echo(): void {
    tone(740, 0.12, "triangle", 0.13, 620);
    tone(740, 0.12, "triangle", 0.06, 620, 0.14);
  },
  /** 방울 갑옷이 깨짐: 유리처럼 "퐁-쨍" */
  armorBreak(): void {
    blip(880, 0.1, 0.22, 0, 0.6);
    noise(0.1, 0.16, 4200, 2000, 0.02, 2);
  },
  /** 저금통: 동전이 쏟아지듯 "짤랑" */
  bank(): void {
    [1319, 1568, 2093].forEach((f, k) => blip(f, 0.09, 0.14, k * 0.05, 1.15));
    noise(0.12, 0.12, 2400, 900, 0.12);
  },
  /** 갈림길 창이 뜸: 낮게 부풀었다가 세 방울이 갈라져 퍼진다 */
  forkOpen(): void {
    tone(196, 0.45, "triangle", 0.2, 294);
    [4, 7, 11].forEach((s, i) => blip(comboPitch(s) * 0.75, 0.14, 0.16, 0.18 + i * 0.12, 1.25));
  },
  /** 길을 고름. 0 붐비는 길: 몰려오는 잰 방울, 1 대가를 치르는 길: 내렸다가 힘 있게 오름, 2 곧장 가기: 가벼운 두 음 */
  forkPick(path: number): void {
    if (path === 0) [0, 2, 4, 7, 9].forEach((s, i) => blip(comboPitch(s), 0.07, 0.19, i * 0.045, 1.5));
    else if (path === 1) {
      tone(330, 0.18, "sine", 0.28, 165);
      noise(0.08, 0.14, 700, 300);
      [7, 11, 14].forEach((s) => tone(comboPitch(0) * Math.pow(2, s / 12), 0.35, "triangle", 0.1, undefined, 0.2));
    } else [7, 12].forEach((s, i) => tone(comboPitch(0) * Math.pow(2, s / 12), 0.12, "sine", 0.18, undefined, i * 0.09));
  },
  /** 저금통에 동전이 쌓임: 작은 "칭". 찰수록(fill 0~1) 음이 오른다 */
  coin(fill: number): void {
    const f = 1568 * Math.pow(2, Math.round(Math.min(1, Math.max(0, fill)) * 7) / 12);
    tone(f, 0.05, "triangle", 0.09);
    tone(f * 1.5, 0.07, "sine", 0.05, undefined, 0.025);
  },
  /** 저금통이 가득 참: 다음 공에 터진다는 신호 */
  bankFull(): void {
    [1568, 2093, 2637].forEach((f, k) => tone(f, 0.16, "triangle", 0.13, undefined, k * 0.07));
  },
  /** 방울 갑옷이 한 겹 다시 참: 부드럽게 차오르는 "뽀옹" */
  armorUp(): void {
    tone(392, 0.2, "sine", 0.2, 784);
    blip(1047, 0.08, 0.1, 0.14, 1.2);
  },
  /** 주간 도장: 쿵 찍고, 도장이 높을수록(0 동, 1 은, 2 금) 음이 많아진다 */
  stamp(tier: number): void {
    const after = 0.9; // 결과 팡파르 뒤에
    tone(110, 0.14, "sine", 0.36, 70, after);
    noise(0.05, 0.22, 900, 300, after);
    [0, 4, 7, 12].slice(0, Math.min(2, Math.max(0, tier)) + 2).forEach((s, i) => blip(comboPitch(5) * Math.pow(2, s / 12), 0.14, 0.17, after + 0.12 + i * 0.09, 1.15));
  },
  /** 끝없는 밤 20·30·40·50: 밤이 깊어지는 짧은 팡파르. 높은 스테이지일수록 반음 위 */
  milestone(stage: number): void {
    const up = Math.pow(2, Math.max(0, Math.floor(stage / 10) - 2) / 12);
    [0, 7, 12].forEach((s, i) => tone(comboPitch(0) * Math.pow(2, s / 12) * up, 0.3, "triangle", 0.15, undefined, i * 0.14));
    [12, 16, 19].forEach((s) => tone(comboPitch(0) * Math.pow(2, s / 12) * up, 0.7, "sine", 0.09, undefined, 0.45));
    [19, 24].forEach((s, i) => blip(comboPitch(0) * Math.pow(2, s / 12) * up, 0.1, 0.1, 0.6 + i * 0.12, 1.2));
  },
  /** 업적 알림: 맑은 종 두 번 (새로 열림의 "따라란"과 구별) */
  achieve(): void {
    [0, 0.13].forEach((d, i) => {
      const f = i === 0 ? 1047 : 1568;
      tone(f, 0.3, "sine", 0.18, undefined, d);
      tone(f * 2.01, 0.18, "sine", 0.05, undefined, d);
    });
  },
  /** 결과 화면에 새 친구 카드: 팡파르 뒤에 카드가 뒤집히듯 "샤랑" */
  card(): void {
    noise(0.14, 0.12, 2000, 6000, 1.1, 1.5);
    [12, 16, 19, 24].forEach((s, i) => blip(comboPitch(0) * Math.pow(2, s / 12), 0.1, 0.13, 1.18 + i * 0.06, 1.15));
  },
  /** 부채 바람: 낮은 "휙" */
  gust(): void {
    noise(0.18, 0.14, 500, 1500, 0, 0.8);
  },
};

// 모든 효과음은 같은 간격 문을 지난다
for (const name of Object.keys(sfx) as (keyof typeof sfx)[]) {
  const play = sfx[name] as (...args: number[]) => void;
  (sfx as unknown as Record<string, (...args: number[]) => void>)[name] = (...args) => {
    if (gate(name)) play(...args);
  };
}


/* ───────── 배경 음악: 파일 없이 합성한 잔잔한 5음계 돌림 ─────────
 * 네 마디 화음(도·라·파·솔)을 돌며 낮은 음 + 물방울 아르페지오 + 가끔 높은 방울.
 * mood "play"는 조금 빠르고 아르페지오가 촘촘하다. */
let mood: "menu" | "play" | "off" = "menu";
let nextBeat = 0;
let beat = 0;
export function setMusicMood(m: "menu" | "play" | "off"): void {
  mood = m;
}
const ROOTS = [0, -3, -7, -5]; // 도 라 파 솔 (반음)
const ARP = [0, 7, 12, 16, 12, 7, 19, 12];
function mnote(semi: number, dur: number, v: number, t: number, type: OscillatorType = "sine"): void {
  if (!ac || !musicBus) return;
  const o = ac.createOscillator();
  const gn = ac.createGain();
  o.type = type;
  o.frequency.value = 261.63 * Math.pow(2, semi / 12);
  gn.gain.setValueAtTime(0.0001, t);
  gn.gain.exponentialRampToValueAtTime(v, t + 0.02);
  gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(gn).connect(musicBus);
  o.start(t);
  o.stop(t + dur + 0.05);
}
function musicTick(): void {
  if (!ac || !musicBus || ac.state !== "running") return;
  if (mood === "off" || muted || vol.music <= 0) {
    nextBeat = 0;
    return;
  }
  const step = mood === "play" ? 0.21 : 0.3; // 8분음표 길이(초)
  if (nextBeat < ac.currentTime) nextBeat = ac.currentTime + 0.05;
  while (nextBeat < ac.currentTime + 0.3) {
    const bar = Math.floor(beat / 8) % 4;
    const i = beat % 8;
    const root = ROOTS[bar] as number;
    if (i === 0) {
      mnote(root - 12, step * 7, 0.22, nextBeat, "triangle");
      mnote(root + 7 - 12, step * 7, 0.1, nextBeat);
    }
    if (mood === "play" || i % 2 === 0) mnote(root + (ARP[i] as number), step * 1.8, i % 4 === 0 ? 0.16 : 0.11, nextBeat);
    // 두 마디에 한 번 높은 방울 두 개
    if (i === 6 && bar % 2 === 1) {
      mnote(root + 24, 0.25, 0.07, nextBeat);
      mnote(root + 28, 0.3, 0.06, nextBeat + step);
    }
    beat++;
    nextBeat += step;
  }
}
