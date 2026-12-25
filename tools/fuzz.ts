/**
 * 시뮬 불변식 퍼즈: 일곱 캐릭터 × 일반·하드 × 영구 강화 없음·있음으로 캠페인을 돌리며 매 틱 불변식을 검사한다.
 *   node tools/fuzz.ts [--seeds 30] [--from 1] [--chars olly,cue] [--jobs 4] [--mode bot,chaos,god] [--all-modes] [--json 파일]
 * 판 수 = 시드 × 캐릭터 × 일반·하드 × 강화 없음·있음 (30시드면 840판, 4코어에서 약 2시간).
 * 모드: bot = 봇이 runCampaign과 같은 순서로 진행, chaos = 화면처럼 선택을 맡겨 카드·갈래·상점·입력을 무작위로,
 *       god = chaos에 체력을 계속 채워 뒤 스테이지까지 간다.
 * 위반이 나오면 캐릭터·모드·시드·스테이지·틱을 찍는다 (같은 인자로 다시 돌리면 그대로 재현된다).
 */
import { fork } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stateHash, step } from "../src/core/game.ts";
import { Rng } from "../src/core/rng.ts";
import { RULES } from "../src/core/rules.ts";
import type { Card, Game, Input } from "../src/core/types.ts";
import { CAMPAIGN, CHARACTERS, PASSIVES, passiveAllowed, weaponAllowed, WEAPONS } from "../src/data/index.ts";
import { openHeldChest, grantEvolutionChest, settleChests } from "../src/progression/chest.ts";
import { botChooseCard, canEvolve, cardLabel, needsBranch, resolveChoice, validateFrontChoice, xpTotalFor } from "../src/progression/levelup.ts";
import { applyMeta } from "../src/progression/meta.ts";
import type { MetaProfile } from "../src/progression/meta.ts";
import { newSave, parseSave, recordRun, serializeSave } from "../src/progression/save.ts";
import { botShop, buy, openShop, refreshShop, reroll } from "../src/progression/shop.ts";
import { botInput } from "../src/sim/bot.ts";
import { carryOf, startStage } from "../src/sim/campaign.ts";
import type { Carry } from "../src/sim/campaign.ts";

export type Mode = "bot" | "chaos" | "god";

export interface FuzzOptions {
  character: string;
  seed: number;
  mode: Mode;
  hard: boolean;
  meta: MetaProfile | null;
  /** 돌릴 스테이지 수 (기본 전부) */
  stages?: number;
  /** 스테이지 길이를 이 초로 줄인다 (빠른 점검용) */
  seconds?: number;
}

export interface Violation {
  rule: string;
  stage: string;
  tick: number;
  detail: string;
}

export interface FuzzResult {
  violations: Violation[];
  ticks: number;
  stages: number;
  /** 배열·값의 최댓값 (이상치 보고용) */
  peaks: Record<string, number>;
  /** 날아가는 엘리트·보스의 원인 표시별 틱 수 (참고용: 원인은 덮어써질 수 있어 누가 밀었는지의 증거는 아니다) */
  specialPushed: Record<string, number>;
  /** 결정론 비교용 지문 */
  fingerprint: string;
}

function peak(peaks: Record<string, number>, key: string, v: number): void {
  if (v > (peaks[key] ?? 0)) peaks[key] = v;
}

/** 한 틱 뒤의 상태 검사 */
export function checkState(g: Game, bad: (rule: string, detail: string) => void, peaks: Record<string, number>, pushed: Record<string, number>, manual: boolean): void {
  const p = g.player;
  const num = (name: string, v: number | undefined): void => {
    if (v !== undefined && !Number.isFinite(v)) bad("유한수", `${name}=${v}`);
  };
  for (const [k, v] of Object.entries({ x: p.x, y: p.y, hp: p.hp, maxHp: p.maxHp, gold: p.gold, speed: p.speed, iframes: p.iframes, whistleCd: p.whistleCd, time: g.time, xp: g.stats.xp })) num(`player.${k}`, v);
  for (const [k, v] of Object.entries(p.stats)) num(`stats.${k}`, v);
  if (p.x < -1 || p.y < -1 || p.x > g.arena.w + 1 || p.y > g.arena.h + 1) bad("플레이어 이탈", `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
  if (p.hp > p.maxHp + 1e-6) bad("체력 초과", `${p.hp}/${p.maxHp}`);
  if (p.hp < 0) bad("체력 음수", `${p.hp}`);
  if (!p.dead && p.hp <= 0) bad("죽지 않고 체력 0", `${p.hp}`);
  if (p.dead !== (g.phase === "failed")) bad("사망과 상태 불일치", `dead ${p.dead} phase ${g.phase}`);
  if (p.gold < 0) bad("골드 음수", `${p.gold}`);

  const ids = new Set<number>();
  let alive = 0;
  for (const e of g.enemies) {
    if (e.dead) bad("죽은 적이 남음", `${e.id} ${e.kind}`);
    else alive++;
    if (ids.has(e.id) || e.id >= g.nextId) bad("적 id 중복·범위", `${e.id}`);
    ids.add(e.id);
    for (const k of ["x", "y", "vx", "vy", "hp", "stunT", "chainT", "chainDepth", "radius", "mass", "speed", "wetT"] as const) num(`enemy.${k}`, e[k]);
    num("enemy.frozenT", e.frozenT);
    num("enemy.slowT", e.slowT);
    if (!e.dead && e.hp <= 0) bad("체력 0인 적", `${e.id} ${e.kind} ${e.hp}`);
    if (e.hp > e.maxHp + 1e-6) bad("적 체력 초과", `${e.kind} ${e.hp}/${e.maxHp}`);
    const out = Math.max(e.radius - e.x, e.radius - e.y, e.x - (g.arena.w - e.radius), e.y - (g.arena.h - e.radius));
    peak(peaks, "적 이탈 px", out);
    if (out > e.radius + 1) bad("적 이탈", `${e.kind} ${e.x.toFixed(1)},${e.y.toFixed(1)}`);
    const frozen = (e.frozenT ?? 0) > 0;
    if (frozen && e.state !== "stunned") bad("언 채로 기절 아님", `${e.state} frozenT ${e.frozenT}`);
    if (frozen && e.stunT < e.frozenT! - 1e-6) bad("얼음보다 기절이 짧음", `stunT ${e.stunT} frozenT ${e.frozenT}`);
    if (frozen && e.rank !== "normal") bad("엘리트·보스가 얼음", e.kind);
    if (e.state === "stunned" && e.stunT <= 0) bad("기절인데 시간 0", `${e.kind} ${e.stunT}`);
    if (e.state === "walk" && (e.fx !== null || e.chainDepth !== 0)) bad("걷는데 발사 흔적", `fx ${!!e.fx} depth ${e.chainDepth}`);
    if (e.stunT < 0 || e.chainT < 0 || (e.frozenT ?? 0) < 0) bad("타이머 음수", `${e.stunT} ${e.chainT} ${e.frozenT}`);
    if (e.rank !== "normal" && e.state === "launched") {
      const by = e.cause ?? "none";
      pushed[by] = (pushed[by] ?? 0) + 1;
    }
  }
  for (const f of g.effects) num("effect.t", f.t);
  for (const b of g.balls) for (const v of [b.x, b.y, b.vx, b.vy, b.travel]) num("ball", v);
  for (const s of g.shots) for (const v of [s.x, s.y, s.vx, s.vy, s.t]) num("shot", v);
  for (const h of g.hazards) for (const v of [h.x, h.y, h.t, h.dmg]) num("hazard", v);
  for (const t of g.totems) for (const k of ["x", "y", "t", "radius", "pullSpeed", "paintAcc"] as const) num(`totem.${k}(${t.weapon?.def.id} ${t.weapon?.level.lv}${t.weapon?.level.branch ?? ""})`, t[k]);
  for (const w of g.walls) for (const v of [w.x1, w.y1, w.x2, w.y2, w.t]) num("wall", v);
  for (const w of g.weapons) {
    num("weapon.cd", w.cd);
    num("weapon.hits", w.hits);
  }

  const sizes: Record<string, number> = { effects: g.effects.length, totems: g.totems.length, walls: g.walls.length, balls: g.balls.length, shots: g.shots.length, hazards: g.hazards.length, golds: g.golds.length, milks: g.milks.length, bombs: g.bombs.length, chests: g.chests.length, held: g.held.length, lastHit: Math.max(0, ...g.weapons.map((w) => w.lastHit?.size ?? 0)) };
  for (const [k, v] of Object.entries(sizes)) peak(peaks, k, v);
  peak(peaks, "적", alive);
  if (g.stage) peak(peaks, "적 상한 초과", alive - g.stage.maxAlive);

  if (p.level < 1 || !Number.isInteger(p.level)) bad("레벨", `${p.level}`);
  if (g.leveling && !manual && g.phase === "play" && g.stats.xp >= xpTotalFor(p.level + 1)) bad("레벨업 밀림", `xp ${g.stats.xp} Lv${p.level}`);
  checkBuild(g, bad);
}

function checkBuild(g: Game, bad: (rule: string, detail: string) => void): void {
  const p = g.player;
  const ids = g.weapons.map((w) => w.def.id);
  if (new Set(ids).size !== ids.length || ids.length > RULES.cards.weaponSlots) bad("무기 칸", ids.join(","));
  for (const w of g.weapons) {
    if (!weaponAllowed(p.charId, w.def)) bad("못 얻는 무기", w.def.id);
    const lv = w.level.lv;
    if (lv !== "evo" && (lv < 1 || lv > 7)) bad("무기 레벨", `${w.def.id} ${lv}`);
    if ((lv === "evo" || lv >= 4) && !w.level.branch) bad("갈래 없음", `${w.def.id} ${lv}`);
  }
  const ps = Object.entries(p.passives);
  if (ps.length > RULES.cards.passiveSlots) bad("패시브 칸", ps.map(([k]) => k).join(","));
  for (const [id, lv] of ps) {
    const d = PASSIVES[id];
    if (!d || lv < 1 || lv > d.maxLevel || !passiveAllowed(p.charId, d)) bad("패시브", `${id} ${lv}`);
  }
  for (const [k, n] of Object.entries(p.surge)) if ((n ?? 0) > RULES.cards.surgeMax) bad("한계 돌파 상한", `${k} ${n}`);
}

/** 레벨업·상자 선택지 검사 */
export function checkCards(g: Game, cards: Card[], kind: string, bad: (rule: string, detail: string) => void): void {
  if (cards.length === 0) bad("빈 선택지", kind);
  if (kind === "levelup" && cards.length !== RULES.cards.count) bad("선택지 수", `${cards.length}`);
  const labels = cards.map(cardLabel);
  if (new Set(labels).size !== labels.length) bad("선택지 중복", labels.join(" "));
  const p = g.player;
  for (const c of cards) {
    if (c.kind === "weaponUp") {
      const w = g.weapons.find((x) => x.def.id === c.id);
      if (!w || w.level.lv === "evo" || w.level.lv >= 7) bad("최대인 무기 강화", `${c.id} ${w?.level.lv}`);
    } else if (c.kind === "passiveUp" || c.kind === "newPassive") {
      const lv = p.passives[c.id] ?? 0;
      if (lv >= (PASSIVES[c.id]?.maxLevel ?? 0)) bad("최대인 패시브", c.id);
      if (c.kind === "newPassive" && (lv > 0 || Object.keys(p.passives).length >= RULES.cards.passiveSlots)) bad("새 패시브 조건", c.id);
    } else if (c.kind === "newWeapon") {
      const d = WEAPONS[c.id];
      if (!d || g.weapons.some((w) => w.def.id === c.id) || g.weapons.length >= RULES.cards.weaponSlots || !weaponAllowed(p.charId, d) || g.lockedWeapons.includes(c.id)) bad("새 무기 조건", c.id);
    } else if (c.kind === "evolve" && !canEvolve(g, c.id)) bad("진화 조건", c.id);
  }
}

/** 새 스테이지에 앞 스테이지의 것이 남지 않았는지 */
function checkFresh(g: Game, bad: (rule: string, detail: string) => void): void {
  const left = { enemies: g.enemies, effects: g.effects, totems: g.totems, walls: g.walls, balls: g.balls, hazards: g.hazards, shots: g.shots, golds: g.golds, milks: g.milks, bombs: g.bombs, chests: g.chests, held: g.held, choices: g.choices };
  for (const [k, v] of Object.entries(left)) if (v.length > 0) bad("앞 스테이지 잔재", `${k} ${v.length}`);
  if ((g.player.boons ?? []).length > 0) bad("앞 스테이지 잔재", "반짝 카드");
}

/** chaos의 입력: 봇 조작에 무작위 던지기·바꾸기·입바람·방향을 섞는다 */
function chaosInput(g: Game, r: Rng, held: { x: number; y: number; t: number }): Input {
  const bot = botInput(g);
  if (--held.t <= 0) {
    held.t = r.int(10, 90);
    const a = r.range(0, Math.PI * 2);
    const wild = r.chance(0.35);
    held.x = wild ? Math.cos(a) : 0;
    held.y = wild ? Math.sin(a) : 0;
  }
  const out: Input = { ...bot };
  if (held.x !== 0 || held.y !== 0) {
    out.moveX = held.x;
    out.moveY = held.y;
  }
  if (r.chance(0.02)) out.swapBall = true;
  if (r.chance(0.01)) out.whistle = true;
  if (r.chance(0.05)) {
    out.throwBall = true;
    out.aimX = g.player.x + r.range(-400, 400);
    out.aimY = g.player.y + r.range(-400, 400);
  }
  return out;
}

export function fuzzCampaign(o: FuzzOptions): FuzzResult {
  const violations: Violation[] = [];
  const peaks: Record<string, number> = {};
  const specialPushed: Record<string, number> = {};
  const seen = new Set<string>();
  const r = new Rng(o.seed * 7919 + 13);
  const meta = o.meta ? applyMeta(CHARACTERS[o.character]!, o.meta) : null;
  const manual = o.mode !== "bot";
  let carry: Carry | null = null;
  let ticks = 0;
  let reached = 0;
  const prints: string[] = [];
  const list = CAMPAIGN.slice(0, o.stages ?? CAMPAIGN.length);
  for (const [i, id] of list.entries()) {
    let g: Game | null = null;
    // 같은 규칙은 스테이지마다 처음 한 번만 적는다
    const bad = (rule: string, detail: string): void => {
      const key = `${id}:${rule}`;
      if (seen.has(key)) return;
      seen.add(key);
      violations.push({ rule, stage: id, tick: g?.tick ?? 0, detail });
    };
    try {
      g = startStage(o.seed * 100 + i, o.character, id, carry, meta, manual, true, { hard: o.hard });
      checkFresh(g, bad);
      if (o.seconds && g.stage) g.stage = { ...g.stage, duration: o.seconds };
      const cur = g;
      g.chooseCard = (cards, gg) => {
        checkCards(gg, cards, "auto", bad);
        return botChooseCard(cards, gg);
      };
      const choose = (): void => {
        while (cur.choices.length > 0) {
          validateFrontChoice(cur);
          const ch = cur.choices[0];
          if (!ch) return;
          checkCards(cur, ch.cards, ch.kind, bad);
          const k = Math.floor(r.next() * ch.cards.length);
          resolveChoice(cur, k, needsBranch(cur, ch.cards[k]!) ? (r.chance(0.5) ? "A" : "B") : undefined);
          checkBuild(cur, bad);
        }
      };
      const limit = (g.stage!.clear ?? "survive") === "survive" ? g.stage!.duration + RULES.stage.wrapUpSeconds : RULES.boss.hardLimit;
      const max = Math.round(limit * RULES.tickHz) + 2;
      const held = { x: 0, y: 0, t: 0 };
      for (let t = 0; t < max && (g.phase === "play" || g.phase === "wrapup"); t++) {
        if (o.mode === "god" && !g.player.dead) g.player.hp = g.player.maxHp;
        step(g, manual ? chaosInput(g, r, held) : botInput(g));
        ticks++;
        checkState(g, bad, peaks, specialPushed, manual);
        if (manual) choose();
      }
      prints.push(`${stateHash(g)}/${g.player.level}/${g.player.gold}/${g.stats.xp}/${g.phase}`);
      if (g.phase !== "cleared") break;
      reached++;
      if (manual) {
        // 화면처럼: 클리어 뒤 남은 레벨업 → 상자를 하나씩 → 진화 상자 → 상점
        for (let n = 0; n < 200; n++) {
          step(g, { moveX: 0, moveY: 0, whistle: false });
          if (g.choices.length === 0) break;
          choose();
        }
        while (g.held.length > 0) {
          openHeldChest(g);
          choose();
          checkBuild(g, bad);
        }
        grantEvolutionChest(g);
      } else settleChests(g);
      checkBuild(g, bad);
      g.player.hp = Math.min(g.player.maxHp, g.player.hp + g.player.maxHp * RULES.stage.betweenHeal);
      if (i < list.length - 1) {
        const opts = meta ? { extraSlots: meta.specials.shopSlots, freeRerolls: meta.specials.freeRerolls } : {};
        if (manual) {
          const shop = openShop(g, opts);
          for (let n = 0; n < 8; n++) {
            refreshShop(g, shop);
            const can = shop.items.map((it, k) => ({ it, k })).filter((x) => !x.it.sold && x.it.price <= g!.player.gold);
            if (can.length === 0 || r.chance(0.2)) {
              if (shop.freeRerolls > 0 || r.chance(0.2)) {
                if (shop.freeRerolls > 0 || g.player.gold >= 1000) reroll(g, shop, shop.items.length);
              }
              if (can.length === 0) break;
              continue;
            }
            buy(g, shop, r.pick(can).k);
            choose();
            checkBuild(g, bad);
          }
        } else botShop(g, opts);
      }
      if (g.player.hp > g.player.maxHp + 1e-6 || g.player.gold < 0) bad("상점 뒤 값", `hp ${g.player.hp}/${g.player.maxHp} gold ${g.player.gold}`);
      carry = carryOf(g);
    } catch (e) {
      bad("예외", String((e as Error).stack ?? e).split("\n").slice(0, 4).join(" | "));
      break;
    }
  }
  // 결과를 세이브에 적고 다시 읽어도 같아야 한다
  const save = recordRun(newSave(), { character: o.character, reached, won: reached === CAMPAIGN.length, coins: ticks % 1000, hard: o.hard });
  const back = parseSave(serializeSave(save));
  if (!back.ok || serializeSave(back.save) !== serializeSave(save)) violations.push({ rule: "세이브 왕복", stage: "-", tick: 0, detail: back.ok ? "값이 달라짐" : back.error });
  return { violations, ticks, stages: prints.length, peaks, specialPushed, fingerprint: prints.join(" ") };
}

/* ───────── 명령줄 ───────── */

interface Job {
  character: string;
  seed: number;
  mode: Mode;
  hard: boolean;
  strong: boolean;
}

function strongMeta(character: string): MetaProfile {
  const save = parseSave(readFileSync(new URL("./saves/meta2500.json", import.meta.url), "utf8"));
  if (!save.ok) throw new Error(save.error);
  return save.save.meta[character] ?? {};
}

function runJob(j: Job): FuzzResult & { job: Job; deterministic: boolean | null } {
  const opts = { character: j.character, seed: j.seed, mode: j.mode, hard: j.hard, meta: j.strong ? strongMeta(j.character) : null };
  const a = fuzzCampaign(opts);
  // 다섯 시드에 하나는 두 번 돌려 결과가 같은지 본다
  const deterministic = j.seed % 5 === 1 ? fuzzCampaign(opts).fingerprint === a.fingerprint : null;
  return { ...a, job: j, deterministic };
}

async function main(): Promise<void> {
  const arg = (k: string, d: string): string => {
    const i = process.argv.indexOf(`--${k}`);
    return i >= 0 ? (process.argv[i + 1] ?? d) : d;
  };
  const seeds = Number(arg("seeds", "30"));
  const from = Number(arg("from", "1"));
  const chars = arg("chars", Object.keys(CHARACTERS).join(",")).split(",");
  const modes = arg("mode", "bot,chaos,god").split(",") as Mode[];
  const jobs: Job[] = [];
  // 시드 × 캐릭터 × 일반·하드 × 강화 없음·있음. 모드는 --all-modes면 전부, 아니면 조합마다 돌려 가며 하나씩
  const all = process.argv.includes("--all-modes");
  for (let s = from; s < from + seeds; s++)
    for (const [c, character] of chars.entries())
      for (const hard of [false, true])
        for (const strong of [false, true]) {
          const one = modes[(s + c + (hard ? 1 : 0) + (strong ? 2 : 0)) % modes.length]!;
          for (const mode of all ? modes : [one]) jobs.push({ character, seed: s, mode, hard, strong });
        }
  const workers = Number(arg("jobs", "4"));
  const results: ReturnType<typeof runJob>[] = [];
  let next = 0;
  const start = Date.now();
  await Promise.all(
    Array.from({ length: workers }, () =>
      new Promise<void>((done, fail) => {
        const child = fork(fileURLToPath(import.meta.url), ["--worker"]);
        const feed = (): void => {
          const j = jobs[next++];
          if (j) child.send(j);
          else {
            child.kill();
            done();
          }
        };
        child.on("message", (m) => {
          const res = m as ReturnType<typeof runJob>;
          results.push(res);
          for (const v of res.violations) console.log(`위반 ${v.rule} · ${res.job.character} ${res.job.mode}${res.job.hard ? " hard" : ""}${res.job.strong ? " 강화" : ""} 시드 ${res.job.seed} · ${v.stage} 틱 ${v.tick} · ${v.detail}`);
          if (res.deterministic === false) console.log(`위반 결정론 · ${JSON.stringify(res.job)}`);
          if (results.length % 100 === 0) console.log(`… ${results.length}/${jobs.length} (${Math.round((Date.now() - start) / 1000)}초)`);
          feed();
        });
        child.on("error", fail);
        child.on("exit", (code) => code && fail(new Error(`작업자 종료 ${code}`)));
        feed();
      }),
    ),
  );
  const peaks: Record<string, number> = {};
  const pushed: Record<string, number> = {};
  for (const x of results) {
    for (const [k, v] of Object.entries(x.peaks)) peak(peaks, k, v);
    for (const [k, v] of Object.entries(x.specialPushed)) pushed[k] = (pushed[k] ?? 0) + v;
  }
  const bad = results.reduce((a, x) => a + x.violations.length, 0);
  const summary = {
    campaigns: results.length,
    stages: results.reduce((a, x) => a + x.stages, 0),
    ticks: results.reduce((a, x) => a + x.ticks, 0),
    fullRuns: results.filter((x) => x.stages === CAMPAIGN.length).length,
    determinismChecked: results.filter((x) => x.deterministic !== null).length,
    determinismFailed: results.filter((x) => x.deterministic === false).length,
    violations: bad,
    peaks,
    specialPushed: pushed,
    seconds: Math.round((Date.now() - start) / 1000),
  };
  console.log(JSON.stringify(summary, null, 1));
  const out = arg("json", "");
  if (out) writeFileSync(out, JSON.stringify({ summary, violations: results.flatMap((x) => x.violations.map((v) => ({ ...x.job, ...v }))) }, null, 1));
}

if (process.argv.includes("--worker")) process.on("message", (j) => process.send!(runJob(j as Job)));
else if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
