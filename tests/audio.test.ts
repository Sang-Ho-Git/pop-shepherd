import { beforeAll, describe, expect, it, vi } from "vitest";

/** 만든 소리 노드를 세는 가짜 WebAudio */
const made: { type: string; onended: null | (() => void) }[] = [];
const gains: { gain: { value: number } }[] = [];
const param = () => ({ value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} });
const node = () => {
  const n = { type: "", onended: null, frequency: param(), Q: param(), gain: param(), buffer: null, connect: (x: unknown) => x, start() {}, stop() {} };
  return n;
};
class FakeContext {
  currentTime = 0;
  sampleRate = 8000;
  state = "running";
  destination = {};
  createGain() { const g = node(); gains.push(g); return g; }
  createOscillator() { const o = node(); made.push(o); return o; }
  createBufferSource() { const s = node(); made.push(s); return s; }
  createBiquadFilter() { return node(); }
  createBuffer(_c: number, len: number) { return { getChannelData: () => new Float32Array(len) }; }
  resume() { return Promise.resolve(); }
  suspend() { return Promise.resolve(); }
}

let now = 0;
let audio: typeof import("../web/audio.ts");
beforeAll(async () => {
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("setInterval", () => 0);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  audio = await import("../web/audio.ts");
  audio.unlock();
});
const endAll = (): void => made.splice(0).forEach((n) => n.onended?.());

describe("효과음", () => {
  it("같은 틱에 수십 번 불려도 소리마다 한 번만 난다", () => {
    for (const name of Object.keys(audio.sfx) as (keyof typeof audio.sfx)[]) {
      endAll();
      now += 10_000;
      const play = audio.sfx[name] as (...a: number[]) => void;
      play(1, 1);
      const once = made.length;
      expect(once, name).toBeGreaterThan(0);
      for (let i = 0; i < 40; i++) play(1, 1);
      expect(made.length, name).toBe(once);
      expect(audio.SOUND_GAP[name], name).toBeGreaterThan(0);
    }
  });

  it("동시에 울리는 소리는 상한을 넘지 않고, 끝나면 다시 난다", () => {
    endAll();
    for (let i = 0; i < 100; i++) {
      now += 10_000;
      audio.sfx.win();
    }
    expect(audio.voiceCount()).toBe(audio.MAX_VOICES);
    endAll();
    expect(audio.voiceCount()).toBe(0);
  });

  it("음소거와 창 벗어남에는 새 소리를 만들지 않고, 효과음 0이면 출력이 0이다", () => {
    for (const off of [() => audio.setMuted(true), () => audio.setAsleep(true)]) {
      endAll();
      off();
      now += 10_000;
      audio.sfx.evolve();
      expect(made.length).toBe(0);
      audio.setMuted(false);
      audio.setAsleep(false);
    }
    audio.setVolume("sfx", 0);
    expect(gains[0]!.gain.value).toBe(0);
  });
});
