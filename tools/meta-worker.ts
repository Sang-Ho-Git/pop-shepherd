/**
 * tools/meta-curve.ts의 작업자 (worker_threads). 처음에 variant를 적용하고, 받은 일을 하나씩 돌려 결과를 돌려준다.
 *   { kind: "run", seed, character, coins }      코인 c개를 그 캐릭터 트리에 싼 노드부터 쓴 프로필로 런 하나
 *   { kind: "seq", seq, chars, maxRuns }         새 세이브에서 연속 런 (chars를 번갈아, 한 명이면 그 캐릭터만).
 *                                                런마다 방금 한 캐릭터의 트리를 봇이 산다. chars 트리가 다 차거나 maxRuns까지
 */
import { parentPort, workerData } from "node:worker_threads";
import { runCampaign } from "../src/sim/campaign.ts";
import type { CampaignReport } from "../src/sim/campaign.ts";
import { CAMPAIGN } from "../src/data/index.ts";
import { profileForCoins } from "../src/progression/meta.ts";
import { botSpend, newSave, profileOf, recordRun, treeProgress } from "../src/progression/save.ts";
import { VARIANTS } from "./variants.ts";

const { variant, ballMode } = workerData as { variant: string; ballMode: boolean };
for (const v of variant.split("+")) {
  const apply = VARIANTS[v];
  if (!apply) throw new Error(`알 수 없는 variant: ${v}`);
  apply();
}

export type Job = { id: number; kind: "run"; seed: number; character: string; coins: number } | { id: number; kind: "seq"; seq: number; chars: string[]; maxRuns: number };

export interface RunRow {
  won: boolean;
  reached: number;
  coins: number;
  coinsFromGold: number;
  goldLeft: number;
  /** 터뜨린 적 (코인 식 맞추기용) */
  popped: number;
  /** 실패한 판의 마지막 스테이지 기록 (완주면 null): 죽은 원인 분석용 */
  death: {
    stage: number;
    /** 쓰러졌는지 (false면 처치형 스테이지의 시간 초과) */
    died: boolean;
    survived: number;
    hpStart: number;
    damageTaken: number;
    damageFromSpecial: number;
    alivePeak: number;
    elitesSpawned: number;
    elitesKilled: number;
    bossHpLeft: number | null;
  } | null;
  /** 숫자가 NaN·무한대로 깨진 스테이지 수 (버그 감시) */
  badNumbers: number;
}
export interface SeqRow extends RunRow {
  character: string;
  /** 이 런이 끝나고 산 뒤의 캐릭터별 트리 진행 (0~1) */
  trees: Record<string, number>;
  /** 이 런까지 번 코인 합 */
  earned: number;
}

function rowOf(r: CampaignReport): RunRow {
  const last = r.stages[r.stages.length - 1]!;
  const bad = r.stages.filter((s) => Object.values(s).some((v) => typeof v === "number" && !Number.isFinite(v))).length;
  return {
    won: r.won,
    reached: r.reached,
    coins: r.coins,
    coinsFromGold: r.coinsFromGold,
    goldLeft: r.goldLeft,
    popped: r.poppedEnemies,
    death: r.won
      ? null
      : {
          stage: r.stages.length,
          died: last.hpEnd <= 0,
          survived: last.survived,
          hpStart: last.hpStart,
          damageTaken: last.damageTaken,
          damageFromSpecial: last.damageFromSpecial,
          alivePeak: last.alivePeak,
          elitesSpawned: last.elitesSpawned,
          elitesKilled: last.elitesKilled,
          bossHpLeft: last.bossHpLeft,
        },
    badNumbers: bad,
  };
}

parentPort!.on("message", (job: Job) => {
  if (job.kind === "run") {
    const meta = job.coins > 0 ? profileForCoins(job.coins, job.character) : undefined;
    const r = runCampaign(job.seed, job.character, CAMPAIGN, { ballMode, meta });
    const row = rowOf(r);
    parentPort!.postMessage({ id: job.id, row });
    return;
  }
  let save = newSave();
  const rows: SeqRow[] = [];
  let earned = 0;
  for (let i = 0; i < job.maxRuns; i++) {
    const ch = job.chars[(job.seq + i) % job.chars.length] as string;
    const r = runCampaign(job.seq * 1000 + i, ch, CAMPAIGN, { meta: profileOf(save, ch), ballMode });
    save = botSpend(recordRun(save, { ...r, firstGift: true }), ch);
    earned += r.coins;
    const trees = Object.fromEntries(job.chars.map((c) => [c, treeProgress(save, c)]));
    rows.push({ character: ch, ...rowOf(r), trees, earned });
    if (Object.values(trees).every((t) => t >= 1)) break;
  }
  parentPort!.postMessage({ id: job.id, rows });
});
