/**
 * 판 끝의 이야기: 판 기록에서 '이번 판 한마디'와 무기마다 맞힌 방울 수를 뽑는다. 화면 글만 만들고 게임은 건드리지 않는다.
 * (색 공 규칙에서는 팝이 거의 공의 몫이라, 무기의 기여는 터뜨린 수가 아니라 맞힌(날리거나 끌어온) 수로 본다)
 */
import { WEAPONS } from "../data/index.ts";

export interface RunStory {
  /** 무기마다 맞힌(날리거나 끌어온) 방울 수 */
  hits: Record<string, number>;
  /** 가장 긴 연쇄와 그 스테이지 */
  chain: number;
  chainStage: number;
  /** 체력이 LOW 아래인 채 버틴 시간 (s) */
  lowTime: number;
}

export const LOW_HP = 0.1;
const CHAIN_FROM = 6;
const LOW_FROM = 3;
/** 이만큼도 못 맞혔으면 '가장 많이 맞힌 무기'는 말할 거리가 아니다 */
const HITS_FROM = 30;

export const emptyStory = (): RunStory => ({ hits: {}, chain: 0, chainStage: 0, lowTime: 0 });

/** 스테이지 하나의 기록을 더한다 (무기의 hits는 스테이지마다 0부터 센 값) */
export function addStage(s: RunStory, stageNo: number, weapons: readonly { def: { id: string }; hits: number }[], maxChain: number, lowTime: number): RunStory {
  const hits = { ...s.hits };
  for (const w of weapons) hits[w.def.id] = (hits[w.def.id] ?? 0) + w.hits;
  const longer = maxChain > s.chain;
  return { hits, chain: longer ? maxChain : s.chain, chainStage: longer ? stageNo : s.chainStage, lowTime: s.lowTime + lowTime };
}

/** 많이 맞힌 차례 */
export function contributions(s: RunStory): { id: string; name: string; hits: number }[] {
  return Object.entries(s.hits)
    .filter(([id, n]) => n > 0 && WEAPONS[id])
    .map(([id, n]) => ({ id, name: WEAPONS[id]!.name, hits: Math.round(n) }))
    .sort((a, b) => b.hits - a.hits);
}

/** 한마디 (많아야 두 줄). firsts는 이 판에서 처음 해낸 것 */
export function storyLines(s: RunStory, firsts: string[] = []): string[] {
  const lines: string[] = [];
  if (firsts.length > 0) lines.push(`처음으로 ${firsts[0]}`);
  if (s.lowTime >= LOW_FROM) lines.push(`체력 10% 아래에서 ${Math.round(s.lowTime)}초 동안 살아남았다`);
  if (s.chain >= CHAIN_FROM) lines.push(`STAGE ${s.chainStage}에서 ×${s.chain} 연쇄가 터졌다`);
  const top = contributions(s)[0];
  if (top && top.hits >= HITS_FROM) lines.push(`가장 많이 맞힌 무기는 ${top.name} (${top.hits}번 맞힘)`);
  return lines.slice(0, 2);
}

/**
 * 처음 몇 판에 일찍 쓰러졌을 때 한마디 대신 알려 줄 것 하나: 공을 안 던졌다 → 거의 못 터뜨렸다 → 둘러싸였다.
 */
export function rookieTip(thrown: number, popped: number): string {
  if (thrown < 3) return "색 공을 던져 보자: 겨눈 곳으로 클릭하거나 톡 친다";
  if (popped < 30) return "같은 색 무리에 던지면 공까지 3마리가 되어 터진다";
  return "둘러싸이기 전에 계속 움직이자. 급하면 입바람으로 밀어낸다";
}
