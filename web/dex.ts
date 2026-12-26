// 도감 화면: 모은 것과 남은 것. 목록은 데이터에서 읽는다 (캐릭터·무기·적·업적이 늘면 저절로 늘어난다).
// main.ts의 화면 도구를 넘겨받는다 (main.ts와 덜 얽히게).
import { NIGHTS, nightRanks, nightStory } from "../src/progression/endless.ts";
import { CHARACTERS, ENEMIES, WEAPONS } from "../src/data/index.ts";
import { COMBOS } from "../src/progression/combos.ts";
import { DECOR } from "../src/progression/decor.ts";
import { FULL_STARS, starsOf } from "../src/progression/mastery.ts";
import { ACHIEVEMENTS, earned, BADGE_STAND_IN } from "../src/progression/achievements.ts";
import { achievementProgress, branchesOf, canEvolve, collection, knownDex, obtainableEnemies, obtainableWeapons, percent } from "../src/progression/dex.ts";
import type { SaveData } from "../src/progression/save.ts";
import { icon, portrait } from "./art.ts";
import badgesUrl from "./art/badges.webp";
import { BADGE_COLS, BADGE_IDS } from "./badges.ts";
import { enemyPortrait } from "./render.ts";
import { uiIcon, type UiIcon } from "./ui-icons.ts";

export interface DexUi {
  el: (tag: string, cls?: string, text?: string) => HTMLElement;
  button: (label: string, onClick: () => void, cls?: string) => HTMLButtonElement;
  row: (children: HTMLElement[], cls?: string) => HTMLElement;
  show: (nodes: HTMLElement[], cls?: string) => void;
  charName: (id: string) => string;
  /** 잠긴 캐릭터의 조건과 진행 글 */
  lockText: (id: string) => string;
  /** 솜씨 별 줄 */
  starRow: (n: number) => HTMLElement;
  /** 이름 줄 (별 다섯이면 왕관) */
  charTitle: (text: string, crowned: boolean) => HTMLElement;
  back: () => void;
}

const TABS = [
  ["characters", "캐릭터"],
  ["weapons", "무기"],
  ["enemies", "방울"],
  ["achievements", "업적"],
  ["records", "기록"],
] as const;
type Tab = (typeof TABS)[number][0];
const TAB_ICON: Record<Tab, UiIcon> = { characters: "level", weapons: "burst", enemies: "bubble", achievements: "trophy", records: "clock" };
/** 탭의 분모가 무엇을 세는지 */
const COUNTS: Record<Tab, string> = {
  characters: "캐릭터마다 세 칸: 열기 · 완주 · 하드 완주",
  weapons: "무기마다: 써 보기 · 진화 · 갈래 A와 B를 끝까지 키우기",
  enemies: "만난 방울의 종류",
  achievements: "달성한 업적",
  records: "지금까지의 기록 (수집률에는 넣지 않는다)",
};
let tab: Tab = "characters";

/** 적 한 줄 설명. 새 적은 data/enemies.json의 desc를 먼저 쓴다 */
const ENEMY_DESC: Record<string, string> = {
  jelly: "가장 흔한 방울. 같은 색 셋이 모이면 터진다.",
  gray: "색이 없어 무리에 끼지 않는다. 다른 팝의 충격으로 치워야 한다.",
  stone: "무겁고 단단하다. 잘 밀리지 않는다.",
  spiky: "몸에 가시가 있어 닿으면 더 아프다.",
  runner: "겁이 많아 가까이 가면 달아난다.",
  chief_jelly: "엘리트. 작은 방울을 거느린다.",
  chameleon: "엘리트. 몸 색을 계속 바꾼다.",
  armored: "엘리트. 갑옷이 팝을 버틴다.",
  wool_giant: "보스. 바닥을 내려찍고 작은 방울을 내보낸다.",
  rainbow_shepherd: "마지막 보스. 색을 바꾸며 방울 무리를 부른다.",
};
function enemyDesc(id: string): string {
  const def = ENEMIES[id] as { desc?: string; rank?: string } | undefined;
  return def?.desc ?? ENEMY_DESC[id] ?? (def?.rank === "boss" ? "보스 방울." : def?.rank === "elite" ? "엘리트 방울." : "방울 나라의 주민.");
}

function badge(ui: DexUi, id: string, done: boolean): HTMLElement {
  // 새 업적은 전용 그림을 그리기 전까지 비슷한 그림을 빌린다
  const k = BADGE_IDS.indexOf(BADGE_STAND_IN[id] ?? id);
  const e = ui.el("i", done ? "badge" : "badge locked");
  e.setAttribute("aria-hidden", "true");
  if (k < 0) {
    // 그림 시트에 아직 없는 업적 (tools/build-badges.mjs를 다시 돌리면 생긴다)
    e.textContent = "★";
    return e;
  }
  const rows = Math.ceil(BADGE_IDS.length / BADGE_COLS);
  e.style.backgroundImage = `url("${badgesUrl}")`;
  e.style.backgroundSize = `${BADGE_COLS * 100}% ${rows * 100}%`;
  e.style.backgroundPosition = `${((k % BADGE_COLS) / Math.max(1, BADGE_COLS - 1)) * 100}% ${(Math.floor(k / BADGE_COLS) / Math.max(1, rows - 1)) * 100}%`;
  return e;
}

function meter(ui: DexUi, cur: number, max: number): HTMLElement {
  const bar = ui.el("span", "tbar");
  bar.style.setProperty("--p", `${Math.round((100 * cur) / Math.max(1, max))}%`);
  return bar;
}

/** 해낸 것·남은 것 딱지들: 색만이 아니라 체크 표시로도 가른다 */
function marks(ui: DexUi, list: [boolean, string][]): HTMLElement {
  return ui.row(
    list.map(([on, text]) => ui.el("span", on ? "mk on" : "mk", text)),
    "mks",
  );
}

function card(ui: DexUi, cls: string, parts: (HTMLElement | null)[]): HTMLElement {
  const c = ui.el("div", `dex-card ${cls}`.trim());
  for (const p of parts) if (p) c.append(p);
  return c;
}

function characterCards(ui: DexUi, save: SaveData): HTMLElement[] {
  return Object.keys(CHARACTERS).map((id) => {
    const open = save.unlocked.includes(id);
    const r = save.characters[id];
    const face = portrait(id);
    let pic: HTMLElement | null = null;
    if (face) {
      const img = document.createElement("img");
      img.src = face.src;
      img.alt = "";
      img.className = "dex-pic";
      if (face.filter) img.style.filter = face.filter;
      pic = img;
    }
    const stars = starsOf(save, id);
    const got = stars.filter((s) => s.done).length;
    const next = stars.find((s) => !s.done);
    return card(ui, open ? (got >= FULL_STARS ? "mastered" : "") : "locked", [
      pic,
      ui.charTitle(ui.charName(id), got >= FULL_STARS),
      ...(open
        ? [
            ui.el("span", "", `${r?.runs ?? 0}판 · 최고 ${r?.bestStage ?? 0}스테이지`),
            // 끝없는 밤과 장난 기록은 한 줄에 (카드가 길어지지 않게)
            ...(r?.endlessBest || r?.prankBest ? [ui.el("span", "", [...(r.endlessBest ? [`끝없는 밤 ${r.endlessBest}스테이지`] : []), ...(r.prankBest ? [`장난 ${r.prankBest}개 완주`] : [])].join(" · "))] : []),
            ...(r?.endlessBest ? [marks(ui, NIGHTS.map((n) => [(r.endlessBest ?? 0) >= n.from, `밤 ${n.from}`]))] : []),
            marks(ui, [[(r?.wins ?? 0) > 0, `완주 ${r?.wins ?? 0}`], [save.feats.hardWinners.includes(id), "하드 완주"]]),
            ui.starRow(got),
            ...(next ? [ui.el("span", "marks", `다음 별 · ${next.text}${next.goal !== undefined ? ` ${next.value}/${next.goal}` : ""}`)] : []),
          ]
        : [ui.el("span", "", ui.lockText(id))]),
    ]);
  });
}

function weaponCards(ui: DexUi, save: SaveData): HTMLElement[] {
  const d = knownDex(save);
  return obtainableWeapons().map((id) => {
    const def = WEAPONS[id]!;
    const used = d.used.includes(id);
    const evolved = save.feats.evolved.includes(id);
    const ic = icon(id, evolved);
    if (ic && !used) ic.classList.add("unseen");
    return card(ui, used ? "" : "locked", [
      ic,
      ui.el("strong", "", used ? def.name : "?"),
      ui.el("span", "", used ? (def.levels[0]?.note ?? "").replace(/^기본: /, "") : "아직 들어 본 적 없다"),
      marks(ui, [...branchesOf(id).map((b): [boolean, string] => [d.branches.includes(`${id}:${b}`), `갈래 ${b}`]), ...(canEvolve(id) ? [[evolved, "진화"] as [boolean, string]] : [])]),
    ]);
  });
}

/** 짝 효과 모음: 아직 안 들어 본 쪽은 그림자와 '?'. 이름과 효과는 늘 보인다 (이런 게 있다는 것을 알게) */
function duoCards(ui: DexUi, save: SaveData): HTMLElement[] {
  const d = knownDex(save);
  return COMBOS.map((c) => {
    const icons = ui.row(
      c.weapons.map((w) => {
        const ic = icon(w) ?? ui.el("span", "", "?");
        if (!d.used.includes(w)) ic.classList.add("unseen");
        return ic;
      }),
      "duo-icons",
    );
    const all = c.weapons.every((w) => d.used.includes(w));
    return card(ui, all ? "duo-card" : "duo-card locked", [
      icons,
      ui.el("strong", "", c.name),
      ui.el("span", "", c.weapons.map((w) => (d.used.includes(w) ? WEAPONS[w]!.name : "?")).join(" + ")),
      ui.el("span", "marks", c.desc),
    ]);
  });
}

function enemyCards(ui: DexUi, save: SaveData): HTMLElement[] {
  const d = knownDex(save);
  const shown = [...new Set([...obtainableEnemies(), ...d.seen.filter((id) => ENEMIES[id])])];
  return shown.map((id) => {
    const seen = d.seen.includes(id);
    const def = ENEMIES[id]!;
    const pic = enemyPortrait(id, def.rank ?? "normal", def.trait ?? null, 144);
    pic.className = "dex-foe";
    pic.setAttribute("aria-hidden", "true");
    if (!seen) pic.classList.add("unseen");
    return card(ui, seen ? "" : "locked", [
      pic,
      ui.el("strong", "", seen ? ENEMIES[id]!.name : "?"),
      ui.el("span", "", seen ? enemyDesc(id) : "아직 만난 적 없다"),
      ui.el("span", "marks", `쓰러뜨림 ${(d.defeated[id] ?? 0).toLocaleString("ko-KR")}`),
    ]);
  });
}

function achievementCards(ui: DexUi, save: SaveData): HTMLElement[] {
  const got = new Set([...save.achieved, ...earned(save)]);
  return ACHIEVEMENTS.map((a) => {
    const done = got.has(a.id);
    const [cur, max] = achievementProgress(save, a.id);
    const percentOnly = a.id.startsWith("UNLOCK_") || a.id === "META_FULL";
    return card(ui, done ? "ach done" : "ach locked", [
      badge(ui, a.id, done),
      ui.el("strong", "", a.name),
      ui.el("span", "", a.desc),
      ui.el("span", done ? "marks got" : "marks", done ? "달성" : percentOnly ? `${cur}%` : `${cur.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}`),
      meter(ui, cur, max),
    ]);
  });
}

function playTime(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return h > 0 ? `${h}시간 ${m}분` : `${m}분`;
}

function recordCards(ui: DexUi, save: SaveData): HTMLElement[] {
  const d = knownDex(save);
  const n = (v: number): string => v.toLocaleString("ko-KR");
  // 주간 도장은 세 가지를 저마다의 그림과 개수로
  const stamps = ui.el("strong", "stamp-count");
  (["bronze", "silver", "gold"] as const).forEach((k, i) => stamps.append(uiIcon(k), String(save.weekly.stamps[i] ?? 0)));
  const rows: [UiIcon, string, string | HTMLElement][] = [
    ["flag", "판 수", n(save.runs)],
    ["trophy", "완주", n(save.wins)],
    ["level", "최고 스테이지", n(save.bestStage)],
    ["skull", "하드 완주", n(save.hardWins)],
    ["moon", "끝없는 밤 최고", n(save.endlessBest)],
    ["cal", "오늘의 도전 한 날", n(save.daily.days)],
    ["weekly", "주간 도장 (동·은·금)", stamps],
    ["deco", "꾸미기 장식", `${save.decor.owned.length} / ${DECOR.length}`],
    ["clock", "플레이 시간", playTime(d.playSeconds)],
    ["bubble", "터뜨린 방울", n(save.totals.poppedEnemies)],
    ["burst", "한 판 최다 팝", n(save.bests.poppedEnemies)],
    ["chain", "가장 긴 연쇄", n(save.bests.maxChain)],
    ["bank", "쿠션 팝", n(save.totals.cushionPops)],
    ["bank", "3쿠션 이상", n(save.totals.threeCushions)],
    ["skull", "쓰러뜨린 엘리트", n(save.feats.elites)],
    ["level", "한 판 최고 레벨", n(save.feats.level)],
  ];
  const stats = rows.map(([i, k, v]) => card(ui, "stat", [uiIcon(i), ui.el("span", "", k), typeof v === "string" ? ui.el("strong", "", v) : v]));
  // 끝없는 밤: 캐릭터마다 가장 멀리 간 기록과 그때 든 무기 (멀리 간 차례)
  const nights = nightRanks(save)
    .filter((x) => CHARACTERS[x.id])
    .map(({ id, best }, rank) => {
      const r = save.characters[id]!;
      const build = ui.el("div", "night-build");
      for (const entry of r.endlessBuild ?? []) {
        const [w, lv] = entry.split(":");
        const ic = WEAPONS[w!] ? icon(w!, lv === "evo") : null;
        if (ic) {
          ic.setAttribute("title", WEAPONS[w!]!.name);
          build.append(ic);
        }
      }
      return card(ui, "stat night", [uiIcon("moon"), ui.el("span", "", `${rank + 1}위 ${ui.charName(id)}`), ui.el("strong", "", `${best}스테이지`), ui.el("em", "night-title", nightStory(best)), build]);
    });
  return [...stats, ...nights];
}

const BUILD: Record<Tab, (ui: DexUi, save: SaveData) => HTMLElement[]> = {
  characters: characterCards,
  weapons: weaponCards,
  enemies: enemyCards,
  achievements: achievementCards,
  records: recordCards,
};

export function renderDex(ui: DexUi, save: SaveData): void {
  const t = collection(save);
  const tabs = ui.row(
    TABS.map(([id, label]) => {
      const c = id === "records" ? null : t[id];
      const b = ui.button("", () => {
        tab = id;
        renderDex(ui, save);
        window.scrollTo(0, 0);
      }, id === tab ? "ctab on" : "ctab");
      b.append(uiIcon(TAB_ICON[id]), ui.el("strong", "", label));
      if (c) b.append(ui.el("span", "", `${c.have}/${c.total}`), meter(ui, c.have, c.total));
      b.setAttribute("aria-pressed", String(id === tab));
      b.dataset.dexTab = id;
      return b;
    }),
    "dex-tabs",
  );
  const head = ui.el("div", "dex-head");
  const whole = ui.row([ui.el("h2", "", `도감 · 수집률 ${percent(save)}%`), meter(ui, percent(save), 100)], "dex-title");
  head.append(whole, tabs, ui.el("p", "small dex-count", `${COUNTS[tab]}${tab === "records" ? "" : " · 수집률은 앞의 네 탭과 꾸미기 장식, 주간 도장 세 가지를 합친 비율"}`));
  const duos = tab === "weapons" ? [ui.el("h3", "dex-sub", "짝 효과 · 두 무기를 함께 들면 작은 덤이 붙는다"), ui.row(duoCards(ui, save), "dex-grid dex-duos")] : [];
  ui.show([head, ...duos, ui.row(BUILD[tab](ui, save), `dex-grid dex-${tab}`), ui.row([ui.button("뒤로", ui.back, "btn ghost")])], "panel dex");
  // 고른 탭에 초점 (LB·RB로 바꿔도 패드 A가 보이는 탭을 누른다)
  document.querySelector<HTMLElement>(".dex-tabs .on")?.focus({ preventScroll: true });
}

/** 패드 LB·RB: 옆 탭으로 */
export function stepDexTab(ui: DexUi, save: SaveData, dir: number): void {
  const i = TABS.findIndex(([id]) => id === tab);
  tab = TABS[(i + dir + TABS.length) % TABS.length]![0];
  renderDex(ui, save);
  window.scrollTo(0, 0);
}
