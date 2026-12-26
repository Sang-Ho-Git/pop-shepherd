import { rebuildGrid, step } from "../src/core/game.ts";
import { spawnEnemy } from "../src/combat/spawner.ts";
import { launch } from "../src/world/physics.ts";
import { RULES } from "../src/core/rules.ts";
import type { Card, CharacterStats, Game, Input } from "../src/core/types.ts";
import { CAMPAIGN, CHARACTERS, ENEMIES, META, PASSIVES, SHOP, stage, WEAPONS } from "../src/data/index.ts";
import type { MetaNode } from "../src/data/index.ts";
import { botCardScore, botChooseBranch, botChooseCard, needsBranch, resolveChoice, validateFrontChoice, xpTotalFor } from "../src/progression/levelup.ts";
import { botInput } from "../src/sim/bot.ts";
import { applyMeta, costFor, isUnlocked, nodesFor, runCoins } from "../src/progression/meta.ts";
import type { MetaSpecials } from "../src/progression/meta.ts";
import { addPassive, recomputeStats } from "../src/progression/passives.ts";
import * as TS from "../src/progression/testsave.ts";
import { adapt, FX_LABEL, FX_MODES, lowEffects, measurable, newQuality } from "./quality.ts";
import type { FxMode } from "./quality.ts";
import { runOutcome } from "../src/progression/outcome.ts";
import { ENDLESS, endlessCoins, endlessStage, isEndlessUnlocked, bestGap, MILESTONES, newMilestone, nightRanks, nightStory, nextNight } from "../src/progression/endless.ts";
import { surgeMax } from "../src/progression/levelup.ts";
import { buyDecor, DECOR, DECOR_UNLOCK, decorOpen, shownDecor, toggleDecor, upgradeCount } from "../src/progression/decor.ts";
import { drawDecor } from "./decor.ts";
import { addStage, contributions, emptyStory, LOW_HP, rookieTip, storyLines } from "../src/progression/story.ts";
import type { RunStory } from "../src/progression/story.ts";
import { BOONS, DAILY_BONUS, dailyChallenge, dailyKey, dailyMeta, isDailyUnlocked, recordDaily } from "../src/progression/daily.ts";
import type { DailyChallenge, DailyRecord } from "../src/progression/daily.ts";
import { AIM_MODES, assistAim } from "../src/sim/aim.ts";
import type { AimMode } from "../src/sim/aim.ts";
import { forkAfter, forkOpen, pactWeapon, takeFork } from "../src/progression/fork.ts";
import type { ForkId, ForkState } from "../src/progression/fork.ts";
import { recordWeekly, STAMPS, stampsOf, weekKey, weeklyChallenge } from "../src/progression/weekly.ts";
import { activeCombos, combosWith } from "../src/progression/combos.ts";
import { interruptedToast, restartNotices, tutorialMayShow } from "./notices.ts";
import type { Notice, RunNews } from "./notices.ts";
import { achievementName, grant, THRESHOLD } from "../src/progression/achievements.ts";
import type { Live } from "../src/progression/achievements.ts";
import { guidesSeen, markGuide, wantsGuide } from "../src/progression/guide.ts";
import { acknowledgeRefund, browserStore, firstRunGift, loadSave, parseSave, pickSaveText, profileOf, recordRun, serializeSave, spendOnMeta, treeProgress, writeSave } from "../src/progression/save.ts";
import type { SaveData } from "../src/progression/save.ts";
import { FULL_STARS, SHINE_STARS, starCount, starsOf } from "../src/progression/mastery.ts";
import { nextGoal } from "../src/progression/goal.ts";
import { conditionProgress, isCharacterUnlocked, isHardUnlocked, isWeaponUnlocked, lockedWeapons, newlyUnlocked, newlyUnlockedExtras, nextUnlock, stageExtras, statValue, UNLOCKS } from "../src/progression/unlocks.ts";
import { dexHasNews, emptyDex, knownDex, markDexViewed, mergeDex, percent } from "../src/progression/dex.ts";
import type { Dex } from "../src/progression/dex.ts";
import { renderDex, stepDexTab } from "./dex.ts";
import type { DexUi } from "./dex.ts";
import { hardCoins } from "../src/progression/hard.ts";
import type { UnlockCondition } from "../src/progression/unlocks.ts";
import { grantEvolutionChest, openChest, openHeldChest } from "../src/progression/chest.ts";
import { buy, openShop, refreshShop, reroll } from "../src/progression/shop.ts";
import type { ShopItem, ShopState } from "../src/progression/shop.ts";
import { carryOf, startStage } from "../src/sim/campaign.ts";
import type { Carry } from "../src/sim/campaign.ts";
import { makeWeapon, weaponLevel, MAX_LEVEL, BRANCH_LEVEL } from "../src/weapons/weapons.ts";
import { isPranksUnlocked, PRANK_IDS, PRANK_TEXT, prankCoinMul, validPranks } from "../src/progression/pranks.ts";
import type { PrankId } from "../src/progression/pranks.ts";
import { currentLang, koText, setLang } from "./i18n.ts";
import { defaultLang, LANG_LABEL, LANGS, translate } from "../src/i18n/translate.ts";
import type { CharacterDef, StageDef } from "../src/core/types.ts";
import { icon, portrait, skinFilter } from "./art.ts";
import { installUiIcons, uiIcon, type UiIcon } from "./ui-icons.ts";
import { computeView, drawBubble, drawMenuBackdrop, drawWorld, prepareFloor, setTextZones, PALETTE, setColorAssist, setHeroSkin, setHeroStars, setLowEffects } from "./render.ts";
import type { Aim, Fx, View } from "./render.ts";
import { readyClusters } from "../src/combat/ball.ts";
import { getVolume, isMuted, setMusicMood, setMuted, setVolume, sfx, setAsleep, unlock } from "./audio.ts";
import devBuildsJson from "./dev-builds.json" with { type: "json" };

/** 시험 진입로 빌드: 봇 런에서 스테이지 N 시작 때 실제로 넘어온 상태 (tools/dev-builds.ts로 만든다) */
const DEV_BUILDS = devBuildsJson as unknown as Record<string, Record<string, Carry>>;

/* ───────────────────────── 기본 ───────────────────────── */

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} 없음`);
  return el as T;
};
const canvas = $<HTMLCanvasElement>("game");
// 불투명 캔버스: 모든 픽셀을 매 프레임 칠하므로 투명도가 필요 없다 (합성할 때 섞기를 건너뛴다)
const ctx = canvas.getContext("2d", { alpha: false })!;
const overlay = $<HTMLDivElement>("overlay");
const hud = $<HTMLDivElement>("hud");
/** 데스크톱판(Electron)이 내주는 기능: 세이브 파일(스팀 클라우드용), 스팀 업적, 종료. 웹에서는 없다 */
const desktop = (window as unknown as {
  popDesktop?: {
    initialSave: string | null;
    saveWritten(text: string): void;
    achieve(id: string): void;
    quit(): void;
    backupBroken(text: string): void;
    toggleFullscreen(): void;
    isFullscreen(): boolean;
    onFocus(cb: (on: boolean) => void): void;
    onFullscreen(cb: (on: boolean) => void): void;
  };
}).popDesktop;
const SAVE_KEY = "pop-shepherd-save-v1";
/** 읽지 못한 세이브 원문을 남겨 두는 곳 (새 세이브가 덮어쓰기 전에) */
const BROKEN_KEY = `${SAVE_KEY}-broken`;
/** 이번에 켤 때 깨진 세이브가 있었다 (제목 화면에서 한 번 알린다) */
let saveBroken = false;
function keepBroken(text: string): void {
  saveBroken = true;
  try {
    localStorage.setItem(BROKEN_KEY, text);
  } catch {
    // 남길 수 없어도 게임은 된다
  }
}
// 데스크톱판은 세이브 파일이 기준이다 (저장할 때마다 파일에도 쓰므로 같고, 클라우드로 받은 새 파일이 있으면 그것을 쓴다)
try {
  if (desktop) {
    const picked = pickSaveText(desktop.initialSave, localStorage.getItem(SAVE_KEY));
    if (picked.rejected !== null) {
      keepBroken(picked.rejected);
      desktop.backupBroken(picked.rejected);
    }
    if (picked.text !== null) localStorage.setItem(SAVE_KEY, picked.text);
    // 파일이 없고 브라우저 저장만 있으면 지금 파일을 만든다 (다음 판이 끝날 때까지 클라우드에 안 올라가지 않게)
    if (desktop.initialSave === null && picked.text !== null && parseSave(picked.text).ok) desktop.saveWritten(picked.text);
  }
} catch {
  // 저장소를 못 써도 게임은 된다
}
const store = ((): ReturnType<typeof browserStore> => {
  const base = browserStore(SAVE_KEY);
  if (!desktop) return base;
  return { ...base, write: (text: string) => {
    base.write(text);
    desktop.saveWritten(text);
  } };
})();
let save: SaveData = loadSave(store, keepBroken);
// 언어: 고른 적이 없으면 기기 언어로 (한국어 기기만 한국어)
setLang(save.lang ?? defaultLang(navigator.language));

/** 색 공 던지기 규칙만 남겼다 (12/4: 옛 규칙 "무기로만 날리기"와 켜고 끄는 버튼을 뺐다). 엔진의 ballMode 옵션은 테스트·시뮬용으로 남아 있다 */
const ballMode = true;

/** 하드 모드 (12/4): 완주 1번에 열린다. 켜고 끈 것을 브라우저에 기억한다. 처음에는 꺼져 있다. */
const HARD_KEY = "pop-shepherd-hard";
let hardMode = (() => {
  try {
    return localStorage.getItem(HARD_KEY) === "on";
  } catch {
    return false;
  }
})();
function setHardMode(on: boolean): void {
  hardMode = on;
  try {
    localStorage.setItem(HARD_KEY, on ? "on" : "off");
  } catch {
    // 기억하지 못해도 이번 판에는 적용된다
  }
}

const CHAR_ORDER = ["olly", "shepherd", "cue", "pale", "frost", "boomer", "breeze", "spark", "sprout", "yoyo", "twinkle", "prank", "gulp", "echo", "stack", "thump"];
const CHAR_NAME: Record<string, string> = { shepherd: "뽀글", cue: "통통", olly: "몽글", pale: "알록", frost: "꽁꽁", boomer: "펑펑", breeze: "살랑", spark: "파직", sprout: "새록", yoyo: "빙글", twinkle: "총총", prank: "까불", gulp: "후룩", echo: "야호", stack: "차곡", thump: "두근" };
/** 캐릭터 소개. 숫자는 쓰지 않는다 (능력치 줄이 data/characters.json에서 만든다: 예전에 소개의 체력·쿨다운이 데이터와 어긋났다) */
const CHAR_BLURB: Record<string, string> = {
  olly: "모으기 달인. 느리지만 단단하다. 짝꿍 방울이 같은 색을 한 무리로 모아 주어, 한 방에 크게 터뜨린다. 처음이라면 몽글.",
  shepherd: "튼튼한 방패지기. 범퍼 방패를 앞세워 방울을 막고 밀어낸다. 공은 방패에서 쿠션이 된다.",
  cue: "당구 고수. 조준선이 늘 보이고 쿠션에서 속도를 덜 잃는다. 브레이크 샷이 쿠션 길을 계산해 보조 공을 쏜다.",
  pale: "물감 장인. 터질 때 연쇄가 멀리 번진다. 색 웅덩이로 주변을 한 색으로 물들여 큰 무리를 만든다.",
  frost: "얼음 술사. 방울을 얼려 멈춰 세우고, 언 방울은 팝에 맞으면 더 멀리 날아 연쇄를 잇는다.",
  boomer: "폭죽쟁이. 직격이 세고 방울을 멀리 날린다. 폭죽 통을 두고 빠지면 방울이 벽과 무리로 날아간다.",
  breeze: "바람 춤꾼. 가장 빠르고 멀리서도 줍는다. 부채 바람으로 방울을 한쪽으로 몰아 줄을 세운다.",
  spark: "번개 수리공. 떨어진 방울도 줄로 잇는다. 이은 것 하나만 터뜨리면 줄을 타고 모두 터진다.",
  sprout: "꽃밭 정원사. 새순을 심어 자리를 지킨다. 덩굴이 방울을 붙잡고, 꽃밭 안에서는 체력이 찬다.",
  yoyo: "요요 달인. 조준을 따라 요요를 끌고 다닌다. 알로 치고 곧게 당긴 줄로 방울을 쓸어 낸다.",
  twinkle: "별지기. 별을 떨어뜨려 방울을 무지개로 만든다. 무지개는 어느 색 공에도 터진다.",
  prank: "장난꾸러기. 방울의 자리를 몰래 바꿔 같은 색 셋을 만들어 낸다. 던지기만 하면 팡!",
  gulp: "간식쟁이. 가까운 방울을 삼켜 멀리 있는 같은 색 무리에 토해 낸다. 다가오는 방울이 곧 탄약이다.",
  echo: "메아리꾼. 던진 색 공을 메아리가 한 번 더 던진다. 잘 겨눌수록 두 배로 터진다.",
  thump: "겁 없는 아이. 방울 갑옷이 닿는 피해를 대신 맞는다. 연쇄를 낼수록 갑옷이 두꺼워진다.",
  stack: "알뜰한 저축가. 터뜨린 방울을 저금통에 모았다가, 다 차면 닿아 있는 무리를 한꺼번에 터뜨린다.",
};
/** 선택 카드의 한 줄: 그 캐릭터가 실제로 하는 일 */
const CHAR_LINE: Record<string, string> = {
  olly: "같은 색을 한 무리로 모은다",
  shepherd: "방패로 막고 밀어낸다",
  cue: "쿠션 길로 보조 공을 쏜다",
  pale: "웅덩이로 한 색을 만든다",
  frost: "얼려 멈추고 멀리 날린다",
  boomer: "폭죽 통으로 크게 날린다",
  breeze: "바람으로 방울을 쓸어 모은다",
  spark: "줄로 이어 함께 터뜨린다",
  sprout: "꽃밭에 붙잡고 회복한다",
  yoyo: "요요와 줄로 쓸어 낸다",
  twinkle: "별로 무지개 방울을 만든다",
  prank: "자리를 바꿔 셋을 만든다",
  gulp: "삼켜서 무리에 쏟아 낸다",
  echo: "던진 공이 한 번 더 나간다",
  stack: "모았다가 한꺼번에 터뜨린다",
  thump: "연쇄가 방패가 된다",
};
/** 캐릭터를 처음 하는 판에 한 번 알려 주는 쓰는 법 */
const CHAR_GUIDE: Record<string, string> = {
  olly: "몽글: 짝꿍 방울이 같은 색을 모아 준다. 모인 무리에 공을 던지자",
  shepherd: "뽀글: 범퍼 방패는 걷는 쪽 앞에 선다. 방울을 막아 주고, 공은 방패에서 튕긴다",
  cue: "통통: 벽이나 블록에 한 번 튕겨 맞히면 더 세다. 조준선이 길을 보여 준다",
  pale: "알록: 색 웅덩이가 방울을 한 색으로 물들인다. 그 색 공을 던지자",
  frost: "꽁꽁: 언 방울은 터지는 충격을 받으면 더 멀리 난다. 언 방울 옆을 터뜨리자",
  boomer: "펑펑: 폭죽 통은 발밑에 놓인다. 놓고 빠지면 방울이 날아가 부딪힌다",
  breeze: "살랑: 부채 바람은 겨눈 쪽으로 분다. 방울을 모아 놓고 공을 던지자",
  spark: "파직: 줄로 이어진 방울은 하나만 터뜨려도 다 따라 터진다",
  sprout: "새록: 꽃밭 안에 서면 체력이 차고, 들어온 방울은 붙잡힌다",
  yoyo: "빙글: 요요는 조준을 따라 움직인다. 줄을 휘둘러 방울을 쓸어 내자",
  twinkle: "총총: 별 맞은 무지개 방울은 어느 색 공에도 터진다. 무지개를 노리자",
  prank: "까불: 방울 자리가 바뀌어 같은 색 셋이 생긴다. 그곳에 같은 색 공을 던지자",
  gulp: "후룩: 가까운 방울을 삼켜 무리에 쏟아 낸다. 쏟은 곳에 같은 색 공을 던지자",
  echo: "야호: 색 공을 던지면 메아리 공이 뒤따른다. 잘 겨눠 던지면 두 번 터진다",
  thump: "두근: 연쇄를 낼수록 방울 갑옷이 겹겹이 쌓인다. 한 겹이 한 대를 대신 맞는다",
  stack: "차곡: 터뜨릴수록 저금통이 찬다. 다 차면 둘레의 무리가 한꺼번에 터진다",
};
/** 기본값(1, 쿨다운은 0)과 다른 능력치 (선택 화면의 둘째 능력치 줄) */
const STAT_NAME: [keyof CharacterDef["stats"], string][] = [
  ["knock_power", "날리는 힘"],
  ["area", "무기 범위"],
  ["chain_radius", "연쇄 반경"],
  ["pickup", "줍는 거리"],
  ["direct_dmg", "직격 피해"],
];
function statExtras(s: CharacterDef["stats"]): string {
  const parts = STAT_NAME.filter(([k]) => s[k] !== 1).map(([k, n]) => `${n} ${Math.round(s[k] * 100)}%`);
  if (s.cooldown !== 0) parts.push(`쿨다운 ${s.cooldown > 0 ? "−" : "+"}${Math.round(Math.abs(s.cooldown) * 100)}%`);
  return parts.join(" · ");
}

function el(tag: string, cls = "", text = ""): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

function button(label: string, onClick: () => void, cls = "btn"): HTMLButtonElement {
  const b = el("button", cls, label) as HTMLButtonElement;
  b.type = "button";
  b.addEventListener("click", onClick);
  return b;
}

/** 마지막으로 그린 메뉴 화면 (같은 화면을 다시 그리면 스크롤 위치를 지킨다) */
let shownScreen = "";

/**
 * 메뉴 화면을 그린다. 메뉴는 문서 전체가 스크롤된다 (body.menu): 폰에서 오버레이 안쪽 스크롤 상자를 쓰면
 * 다시 그릴 때마다 맨 위로 튀고(첫 버튼 포커스), 호스트 페이지 안에서 스크롤이 겹치던 문제가 있었다.
 * 같은 화면을 다시 그릴 때(영구 강화 구매, 상점 구매·새로고침, 캐릭터 탭)는 보던 자리를 지킨다.
 */
function show(nodes: HTMLElement[], cls = "panel"): void {
  const keep = shownScreen === screen && !overlay.hidden;
  const y = keep ? window.scrollY : 0;
  // 다시 그리기 전 포커스가 있던 버튼 (같은 글자의 버튼에 포커스를 돌려준다: 키보드로 연달아 살 때)
  const focused = keep && document.activeElement instanceof HTMLButtonElement ? koText(document.activeElement) : null;
  // 글자가 바뀌는 버튼(영구 강화를 사면 단계와 값이 바뀐다)은 자리로 찾는다
  const before = [...overlay.querySelectorAll("button")] as Element[];
  const focusedAt = focused !== null ? before.indexOf(document.activeElement as Element) : -1;
  overlay.replaceChildren();
  const p = el("div", cls);
  for (const n of nodes) p.append(n);
  overlay.append(p);
  overlay.hidden = false;
  document.body.classList.add("menu");
  shownScreen = screen;
  const buttons = [...p.querySelectorAll("button")] as HTMLButtonElement[];
  const sameText = focused !== null ? buttons.find((b) => koText(b) === focused && !b.disabled) : undefined;
  // 같은 자리 버튼이 꺼졌으면(다 샀으면) 그 뒤의 첫 켜진 버튼으로
  const samePlace = focusedAt >= 0 ? (buttons.slice(focusedAt).find((b) => !b.disabled) ?? undefined) : undefined;
  // 단추 수가 그대로면 자리가 먼저다: 설정의 −/+처럼 글자가 같은 단추가 여럿이라 글자로 찾으면 윗줄로 튀었다
  const inPlace = focusedAt >= 0 && buttons.length === before.length ? (buttons[focusedAt]!.disabled ? samePlace : buttons[focusedAt]) : undefined;
  const target = inPlace ?? sameText ?? samePlace ?? buttons.find((b) => !b.disabled);
  target?.focus({ preventScroll: true });
  window.scrollTo(0, y);
}

function hideOverlay(): void {
  overlay.hidden = true;
  overlay.replaceChildren();
  document.body.classList.remove("menu");
  shownScreen = "";
  window.scrollTo(0, 0);
}

/* ───────────────────────── 카드 설명 ───────────────────────── */

/** 상자 보상 라벨(cardLabel) → 화면 이름 */
function rewardName(label: string): string {
  if (label === "heal") return "체력 회복";
  if (label === "gold") return `골드 +${RULES.drops.chestGold}`;
  const [kind, id] = label.split(":");
  if (!id) return label;
  if (kind === "weaponUp" || kind === "newWeapon") return `${weaponName(id)} 강화`;
  if (kind === "passiveUp" || kind === "newPassive") return `${PASSIVES[id]?.name ?? id} 강화`;
  return label;
}

/** 단어 뒤에 "으로"가 붙는지 (받침이 없거나 ㄹ이면 "로") */
function euro(word: string): boolean {
  const c = word.charCodeAt(word.length - 1) - 0xac00;
  return c >= 0 && c <= 11171 && c % 28 !== 0 && c % 28 !== 8;
}
function weaponName(id: string): string {
  return WEAPONS[id]?.name ?? id;
}

/** 카드에 붙는 아이콘 */
function cardIcon(c: Card): HTMLElement | null {
  if (c.kind === "surge" || c.kind === "boon" || c.kind === "heal" || c.kind === "gold" || c.kind === "vigor") return icon(c.kind);
  if (c.kind === "burst") return icon(`burst_${c.id}`);
  return icon(c.id, c.kind === "evolve");
}
/** 카드 윗줄: 아이콘 + 종류 글 */
function cardHead(ic: HTMLElement | null, tag: string): HTMLElement {
  const h = el("div", "head");
  if (ic) h.append(ic);
  h.append(el("span", "tag", tag));
  return h;
}
/** 영구 강화 항목 중 다른 그림을 같이 쓰는 것 (나머지는 항목 id 그대로) */
const NODE_ICON: Record<string, string> = { sturdy: "vigor", purse: "gold" };
/** 상자 보상 라벨("weaponUp:kick", "heal" …)의 아이콘 */
function rewardIcon(label: string): HTMLElement | null {
  return icon(label.split(":")[1] ?? label);
}
/** 일시정지 화면의 묶음 하나: 그림 붙은 제목 아래에 칸을 늘어놓는다 */
function group(ic: HTMLElement | null, title: string, items: HTMLElement[], cls = ""): HTMLElement {
  const box = el("section", `pgroup ${cls}`.trim());
  const h = el("h3", "", title);
  if (ic) h.prepend(ic);
  box.append(h, row(items, "chips"));
  return box;
}
/** 묶음 안의 칸: 그림 · 이름 · 덧붙는 글 */
function chip(ic: HTMLElement | null, name: string, note = "", cls = ""): HTMLElement {
  const c = el("div", `chip ${cls}`.trim());
  if (ic) c.append(ic);
  c.append(el("strong", "", name));
  if (note) c.append(el("span", "", note));
  return c;
}
/** 짝 효과의 두 무기를 비스듬히 겹친 그림 */
function pairIcon(ids: readonly string[]): HTMLElement {
  const p = el("i", "ico-pair");
  for (const id of ids) p.append(icon(id) ?? "");
  return p;
}
/** 끝없는 밤 결과: 처음 넘은 20·30·40·50 축하, 지난 최고와의 차이, 이번에 든 무기 */
function endlessNight(id: string, prev: number, reached: number): HTMLElement[] {
  const m = newMilestone(prev, reached);
  const next = nextNight(reached);
  // 순위 줄: 앞의 셋, 이번 캐릭터가 그 밖이면 뒤에 붙인다
  const ranks = nightRanks(save);
  const mine = ranks.findIndex((x) => x.id === id);
  const shown = ranks.map((x, i) => ({ ...x, i })).filter((x) => x.i < 3 || x.i === mine);
  return [
    ...(m === null ? [] : [el("p", "unlock-new", `${m}스테이지 첫 돌파!`)]),
    el("p", "night-line", `이번 밤 · ${reached}스테이지, ${nightStory(reached)}`),
    ...(next ? [el("p", "small", `${next.name}까지 ${next.left}스테이지`)] : []),
    el("p", "small", `끝없는 밤 최고 · ${CHAR_NAME[id] ?? id} ${save.characters[id]?.endlessBest ?? 0}스테이지 · ${bestGap(prev, reached)} · 전체 ${save.endlessBest}스테이지`),
    ...(ranks.length > 1 ? [row(shown.map((x) => el("span", x.i === mine ? "night-rank me" : "night-rank", `${x.i + 1}위 ${CHAR_NAME[x.id] ?? x.id} ${x.best}`)), "night-ranks")] : []),
    ...(g ? [row(g.weapons.map((w) => chip(icon(w.def.id, w.level.lv === "evo"), weaponName(w.def.id), lvText(w.level.lv), w.level.lv === "evo" ? "evo" : "")), "chips endless-build")] : []),
  ];
}

/** 숫자 칸 (일시정지·결과) */
function stat(ic: UiIcon, label: string, value: string | number): HTMLElement {
  const c = el("div", "stat-tile");
  c.append(uiIcon(ic), el("span", "", label), el("strong", "", String(value)));
  return c;
}
/** 테두리 있는 초상 (새 옷을 입혔으면 새 옷으로). 새 옷의 색 필터가 금테까지 물들이지 않게 테두리는 바깥 상자에 둔다 */
function faceImg(id: string, cls: string): HTMLElement | null {
  const img = face(id);
  if (!img) return null;
  const box = el("span", `face-box ${cls}`);
  box.append(img);
  return box;
}

/** 갈래 이름 (Lv4 효과 설명의 앞부분: "껌딱지: 끌어온 방울끼리 …" → "껌딱지") */
function branchName(id: string, branch: string): string {
  const def = WEAPONS[id];
  return def ? (weaponLevel(def, BRANCH_LEVEL, branch).note.split(":")[0] ?? branch) : branch;
}

/** 가진 무기의 이름: 갈래를 골랐으면 갈래 이름을 붙인다 ("풍선껌 채찍 · 껌딱지") */
function ownedName(w: { def: { id: string }; level: { branch: string | null } }): string {
  return w.level.branch ? `${weaponName(w.def.id)} · ${branchName(w.def.id, w.level.branch)}` : weaponName(w.def.id);
}

function lvText(lv: number | "evo"): string {
  return lv === "evo" ? "진화" : `Lv${lv}`;
}

/** 새 무기 카드를 고르면 짝이 완성될 때: 카드 테두리와 줄로 눈에 띄게 (상점·레벨업 공용) */
function duoMark(g: Game, c: Card, b: HTMLElement): void {
  if (c.kind !== "newWeapon") return;
  for (const p of combosWith(g.weapons.map((w) => w.def.id), c.id)) {
    b.classList.add("card-duo");
    const partner = p.weapons.find((w) => w !== c.id)!;
    const line = el("span", "duo", `짝 완성! ${p.name}: ${p.desc}`);
    const ic = icon(partner);
    if (ic) line.prepend(ic);
    b.append(line);
  }
}

/** 첫 판에는 패시브 설명에서 진화 짝을 뺀다: 진화가 무엇인지 아직 본 적이 없다 (정비 화면의 상자에서 처음 만난다) */
function plainNote(note: string): string {
  if (save.runs > 0) return note;
  return currentLang() === "en" ? translate(note).replace(/ \(evolves [^)]*\)/, "") : note.replace(/ \(진화: [^)]*\)/, "");
}

/** 카드 제목: 길어서 꺾일 때 "Lv5 → Lv6"이 갈라지지 않게 한 덩이로 둔다 */
function cardTitle(title: string): HTMLElement {
  const m = /^(.+) (Lv\S+ → \S+)$/.exec(title);
  if (!m) return el("strong", "", title);
  const e = el("strong", "", `${m[1]} `);
  e.append(el("b", "", m[2]!));
  return e;
}

function cardInfo(g: Game, c: Card): { title: string; body: string; tag: string } {
  switch (c.kind) {
    case "weaponUp": {
      const w = g.weapons.find((x) => x.def.id === c.id)!;
      const lv = w.level.lv as number;
      // Lv4부터는 갈래마다 효과가 다르다: 이미 고른 갈래가 있으면 그 갈래의 다음 효과, Lv3→4는 두 갈래를 모두 보여 준다
      const branch = w.level.branch ?? c.branch ?? null;
      const next = lv + 1 >= BRANCH_LEVEL ? (branch ? weaponLevel(w.def, lv + 1, branch) : null) : weaponLevel(w.def, lv + 1);
      const body = next
        ? next.note
        : (["A", "B"] as const).map((b) => `갈래 ${b} · ${weaponLevel(w.def, BRANCH_LEVEL, b).note}`).join("\n");
      return { title: `${ownedName(w)} ${lvText(lv)} → ${lvText(lv + 1)}`, body, tag: next ? "무기 강화" : "무기 강화 · 갈래 선택" };
    }
    case "newWeapon": {
      const def = WEAPONS[c.id]!;
      return { title: def.name, body: def.levels[0]!.note, tag: def.chars ? "새 무기 · 전용" : "새 무기" };
    }
    case "passiveUp": {
      const def = PASSIVES[c.id]!;
      return { title: `${def.name} Lv${g.player.passives[c.id]} → Lv${(g.player.passives[c.id] ?? 0) + 1}`, body: plainNote(def.note), tag: "패시브 강화" };
    }
    case "newPassive": {
      const def = PASSIVES[c.id]!;
      return { title: def.name, body: plainNote(def.note), tag: "새 패시브" };
    }
    case "heal":
      return { title: "소다 한 모금", body: `체력 ${Math.round(RULES.cards.fillerHealFrac * 100)}% 회복`, tag: "채움" };
    case "gold":
      return { title: "골드 주머니", body: `골드 +${SHOP.fillerGold}`, tag: "채움" };
    case "surge": {
      const n = g.player.surge[c.stat] ?? 0;
      const inc = Math.round(RULES.cards.surge[c.stat] * 100);
      const names = { knock_power: ["더 세게", "미는 힘"], area: ["더 넓게", "무기 범위"], chain_radius: ["더 멀리 번지게", "연쇄 범위"], move_speed: ["더 빠르게", "이동 속도"] } as const;
      return { title: names[c.stat][0], body: `${names[c.stat][1]} +${inc}% (지금까지 ${n}번, ${surgeMax(g)}번까지)`, tag: "한계 돌파" };
    }
    case "burst": {
      const R = RULES.cards.burst;
      const T = {
        paint: ["물감 벼락", `가까운 방울 ${R.paint.count}마리가 지금 공 색이 된다`],
        bombs: ["폭탄 선물", `둘레에 색 폭탄 ${R.bombs.count}개가 떨어진다`],
        push: ["큰 입바람", "둘레의 방울을 크게 밀어낸다"],
      } as const;
      return { title: T[c.id][0], body: T[c.id][1], tag: "바로 팡" };
    }
    case "boon": {
      const B: Record<string, [string, string]> = {
        rainbow: ["무지개 소나기", "무지개 방울이 훨씬 자주 섞여 나온다"],
        echo: ["큰 메아리", "연쇄 범위 +30%"],
        bombs: ["폭탄 축제", "색 폭탄이 세 배로 자주 나온다"],
        gale: ["질풍", "이동 속도 +20%"],
        wide: ["큰 손", "무기 범위 +20%"],
        heavy: ["센 바람", "미는 힘 +25%"],
        quick: ["재빠른 손", "무기 쿨다운 -12%"],
        cushion: ["쿠션 달인", "쿠션 보너스 두 배"],
      };
      const [title, body] = B[c.id] ?? [c.id, ""];
      return { title, body: `${body} · 이번 스테이지 끝까지만`, tag: "반짝" };
    }
    case "vigor":
      return { title: "방울막 덧대기", body: `최대 체력 +${SHOP.vigorHp} (지금 ${g.player.maxHp}). 살 때마다 값이 오른다`, tag: "몸 만들기" };
    case "evolve":
      return { title: `${ownedName(g.weapons.find((x) => x.def.id === c.id)!)} 진화`, body: WEAPONS[c.id]!.levels.find((l) => l.lv === "evo")!.note, tag: "진화" };
  }
}

/* ───────────────────────── 런 상태 ───────────────────────── */

type Screen = "title" | "select" | "play" | "shop" | "result" | "meta" | "testsave" | "dex";
let screen: Screen = "title";

interface Run {
  character: string;
  stageIndex: number;
  carry: Carry | null;
  meta: { character: CharacterDef; specials: MetaSpecials };
  popped: number;
  /** 런 전체: 가장 긴 연쇄, 쿠션 팝, 3쿠션 이상 팝 (결과 화면) */
  bestChain: number;
  cushionPops: number;
  threeCushions: number;
  /** 해금 과제용 기록 (스테이지마다 더한다) */
  extras: ReturnType<typeof stageExtras>;
  seed: number;
  /** 시험 진입로(#stageN)로 시작한 판: 기록·코인에 넣지 않는다 */
  dev?: boolean;
  /** 하드 모드로 시작한 판, 시작할 때 잠겨 있던 무기 (런 도중에는 바뀌지 않는다) */
  hard?: boolean;
  /** 끝없는 밤 */
  endless?: boolean;
  /** 오늘의 도전 (일반 기록·해금에는 넣지 않는다) */
  daily?: DailyChallenge;
  /** 도전 중에 조준 도움을 켰다 */
  assisted?: boolean;
  /** 갈림길에서 고른 길 (다음 다섯 스테이지), 이미 지나온 갈림길 */
  fork?: ForkState;
  forked?: number[];
  /** 켠 오늘의 장난 */
  pranks?: PrankId[];
  /** 판 끝의 '이번 판 한마디'에 쓰는 기록 (없으면 아직 빈 것), 지금 스테이지에서 체력이 바닥이었던 시간 */
  story?: RunStory;
  lowTime?: number;
  /** 이 판에서 던진 색 공 (첫 판들의 도움말) */
  thrown?: number;
  locked?: string[];
  /** 업적용: 끝난 스테이지까지의 엘리트 처치, 성공한 도전 수, 무피해·보스·진화 */
  elites: number;
  missions: number;
  noHit: boolean;
  boss: boolean;
  evolved: string[];
  /** 도감: 이번 판에 본 것 */
  dex: Dex;
}
let run: Run | null = null;
let g: Game | null = null;
let paused = false;
/** 점검용(__pop.chainScene): 시뮬을 멈추고 __pop.tick으로만 한 틱씩 진행한다 */
let freeze = false;
let fx: Fx[] = [];
let banner: { text: string; sub: string; t: number; mood?: "boss" | "evolve" } | null = null;
/** 클리어 뒤 상점으로 넘어가기 전 잠깐 (s): 마무리 시간이 없어져 0:00에서 곧바로 상점이 덮이던 것을 클리어 배너·흩어지는 연출로 받친다 */
const CLEAR_HOLD = 1.3;
let clearHold = 0;
/** 마지막 틱 전의 적 목록 (클리어하면 g.enemies가 비므로, 사라지는 자리를 그리려고) */
let prevEnemies: Game["enemies"] = [];
let shop: ShopState | null = null;
let choiceShown = false;
/** 보스를 쓰러뜨린 순간을 보여 주는 시간: 이 동안은 레벨업 카드를 띄우지 않는다 (처치와 카드가 같은 틱에 겹쳐 "카드를 고르니 갑자기 클리어"처럼 보이던 것) */
let choiceHold = 0;
/** 이어지는 중인 연쇄 (끊기면 총합을 띄운다)와, 띄워 둔 총합 글자 */
let chainRun: { depth: number; pops: number; t: number } | null = null;
let chainSummary: { text: string; t: number; big: boolean } | null = null;
const CHAIN_SUMMARY_FROM = 6;
/** 느린 화면: 남은 시간(초) 동안 게임이 0.3배속으로 흐른다 (보스 처치, 쓰러짐) */
let slowMo = 0;
/** 쓰러진 뒤 결과 창까지 기다리는 시간 */
let deathHold = 0;
let bossDown = "";
let hitFlash = 0;
let shake = 0;
/** 마지막 팝 자리와 시각 (연쇄 선: 앞 팝에서 새 팝으로 잇는다) */
let lastPop: { x: number; y: number; t: number } | null = null;
/** 히트스톱: 큰 팝·연쇄 때 아주 잠깐 시뮬을 멈춘다 (화면은 계속 그린다) */
let hitStop = 0;
let aimCache: Aim | null = null;
let aimTick = 0;
const AIM_GUIDE_SECONDS = 25;

/** 이번 런에서 무기 이름 글자를 띄운 횟수 */
let weaponNameShown: Record<string, number> = {};
let guardSaid = 0;
/** 첫 판 1스테이지의 첫 연쇄를 칭찬했는가 */
let praisedChain = false;

/** 스테이지 번호(0부터)의 캠페인 id */
const stageId = (i: number): string => `stage${String(i + 1).padStart(2, "0")}`;
/** i번째 스테이지의 정의 (끝없는 밤이면 판 시드로 만든다) */
const stageDef = (i: number): StageDef => (run?.endless ? endlessStage(i + 1, run.seed) : stage(stageId(i)));
/** 이 스테이지를 깨면 판이 끝나는가 (끝없는 밤은 끝이 없다) */
const isLastStage = (): boolean => !!run && !run.endless && run.stageIndex >= CAMPAIGN.length - 1;

function startRun(characterId: string, dev = false, force: { hard?: boolean; lock?: boolean; endless?: boolean; pranks?: PrankId[]; daily?: DailyChallenge } = {}): void {
  // 영구 강화는 캐릭터별 트리: 이 캐릭터가 산 노드만 적용. 오늘의 도전은 모두 같은 표준 강화
  const meta = force.daily ? dailyMeta(force.daily) : applyMeta(CHARACTERS[characterId]!, profileOf(save, characterId));
  run = { character: characterId, stageIndex: 0, carry: null, meta, popped: 0, bestChain: 0, cushionPops: 0, threeCushions: 0, extras: { bombPops: 0, bigPops: 0, longChains: 0, cherries: 0, cleanStages: 0 }, elites: 0, missions: 0, noHit: false, boss: false, evolved: [], dex: emptyDex(), seed: Math.floor(Math.random() * 1_000_000), endless: force.endless === true, hard: !force.endless && (force.hard ?? (!dev && hardMode && isHardUnlocked(save))), locked: dev && !force.lock ? [] : lockedWeapons(save), pranks: force.endless ? [] : (force.pranks ?? (!dev && isPranksUnlocked(save) ? chosenPranks() : [])) };
  if (force.daily) Object.assign(run, { daily: force.daily, seed: force.daily.seed, hard: false, locked: [], pranks: force.daily.pranks });
  weaponNameShown = {};
  guardSaid = -10;
  praisedChain = false;
  resetQuality();
  // 시험 판은 하드·무기 잠금 없이 (기록에 남지 않는 연습). 자동 플레이 점검은 #auto-...-hard / -lock 으로 켠다
  beginStage();
}

/** 처음 하는 사람을 위한 안내 (스테이지 1, 처음 세 판). 시각(초)에 맞춰 하나씩 띄운다 */
/** 터치 화면인지 (안내 문구를 손가락 조작으로) */
const COARSE = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
/** 줄인 움직임 설정 (매 프레임 matchMedia를 새로 만들지 않게 한 번만) */
const REDUCED_MOTION = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;

/** 안내를 띄우는 순간 게임패드가 꽂혀 있으면 패드 조작으로, 아니면 (바꾼) 키로 설명한다 */
const byPad = (pad: string, other: () => string): (() => string) => () => (readPad() ? pad : other());
const HINTS_BALL: [number, () => string][] = [
  // 시작 배너(3초)가 걷힌 뒤에: 둘이 함께 뜨면 어느 쪽도 안 읽힌다
  [3, byPad("왼쪽 스틱으로 움직인다. 오른쪽 스틱으로 겨눠 RT나 A로 색 공을 던진다 (무기는 저절로 나간다)", () =>
    COARSE ? "화면을 누르고 끌면 움직인다. 톡 치면 그곳으로 색 공을 던진다 (무기는 저절로 나간다)" : `${[binds.up, binds.left, binds.down, binds.right].map(keyLabel).join("")}나 방향키로 움직인다. 마우스로 겨눠 클릭하면 색 공을 던진다 (무기는 저절로 나간다)`)],
  [9, () => "같은 색 무리에 맞혀 공까지 3마리가 되면 터진다. 바닥이 빛나는 무리가 지금 공으로 터뜨릴 수 있는 곳"],
  [16, () => "같은 색이 하나뿐이면 공이 그 옆에 붙는다. 다음 공으로 터뜨리면 된다"],
  [24, byPad("LB나 X로 지금 공과 다음 공을 바꾼다", () => (COARSE ? "오른쪽 아래 '바꾸기'로 지금 공과 다음 공을 바꾼다" : `오른쪽 클릭이나 ${keyLabel(binds.swap)}로 지금 공과 다음 공을 바꾼다`))],
  [32, () => "공은 당구공처럼 굴러가다 멈춘다. 벽·블록·반사벽(쿠션)에서 튕기고, 다른 색에 맞으면 맞고 튕긴다"],
  [40, () => "쿠션을 거쳐 터뜨리면 보너스: 1쿠션 +30%, 2쿠션 +60%, 3쿠션 이상 +120%. 조준선이 꺾이는 길을 보여 준다"],
  [48, byPad("터질 때의 충격파가 옆 무리를 날려 연쇄가 된다. RB나 B는 입바람 (주변 방울을 밀어낸다)", () => `터질 때의 충격파가 옆 무리를 날려 연쇄가 된다. ${COARSE ? "입바람 버튼" : keyLabel(binds.whistle)}은 주변 방울을 밀어낸다`)],
];
const HINT_KEY = "pop-shepherd-hints-seen";
function hintsLeft(): number {
  try {
    return 3 - Number(localStorage.getItem(HINT_KEY) ?? "0");
  } catch {
    return 3;
  }
}
let hintQueue: [number, () => string][] = [];
let hint: Notice | null = null;
/** 업적 알림 대기: 판 화면이 보이고 다른 안내가 없을 때 하나씩 띄운다 (상점·카드 창에 가려 사라지지 않게) */
let toasts: string[] = [];

/** 버틸 시간 글: 90초 → "1분 30초 버텨라" (예전에는 분을 반올림해 "2분 30초"로 나왔다) */
function goalTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m > 0 ? `${m}분 ` : ""}${s ? `${s}초 ` : ""}버텨라`;
}

/** 방울 나라 소식의 화면 이름 (효과는 RULES.news, 뽑기는 sim/campaign.ts의 startStage) */
const STAGE_NEWS: Record<string, { name: string; text: string }> = {
  rainbow: { name: "무지개 비", text: "무지개 방울이 자주 섞여 나온다" },
  gold: { name: "골드 바람", text: "골드가 1.5배로 떨어진다" },
  lucky: { name: "행운의 날", text: "색 폭탄이 두 배로 자주 나온다" },
  light: { name: "가벼운 발", text: "이동 속도 +12%" },
  echo: { name: "큰 울림", text: "연쇄가 더 멀리 번진다" },
};
let stageNews: { name: string; text: string } | null = null;
// 연쇄 도전: 스테이지 6~10(보스 제외)에서 큰 연쇄를 몇 번 내면 골드를 준다. 실패해도 벌은 없다.
// (강화 세이브는 이 구간이 조용했다. 위험을 올리면 새 세이브가 죽어서, 하고 싶은 목표를 준다)
// 통통(cue)은 큰 연쇄가 드물어 거의 못 받았다 → 통통은 쿠션 팝 횟수로 센다 (강화 세이브 기준 스테이지당 40~72번).
const MISSION = { from: 5, to: 9, depth: 6, need: [1, 2, 2, 3, 3], cushionNeed: [15, 20, 25, 28, 30], gold: 60 };
let mission: { need: number; got: number; done: boolean; cushion: boolean } | null = null;
let missionEl: HTMLElement | null = null;
const missionGoal = (): string => (mission?.cushion ? `쿠션 팝 ${mission.need}번` : `×${MISSION.depth} 이상 연쇄 ${mission?.need ?? 0}번`);
const missionText = (): string => (mission ? (mission.done ? " · 도전 성공!" : mission.cushion ? ` · 도전: 쿠션 팝 ${mission.got}/${mission.need}` : ` · 도전: ×${MISSION.depth} 연쇄 ${mission.got}/${mission.need}`) : "");
function missionWin(game: Game): void {
  if (!mission) return;
  mission.done = true;
  if (run) run.missions++;
  checkAchievements();
  game.player.gold += MISSION.gold;
  banner = { text: "도전 성공!", sub: `${missionGoal()} · 골드 +${MISSION.gold}`, t: 2.2 };
  sfx.chest();
  if (auto) dbg.log.push(`도전 성공 s${(run?.stageIndex ?? 0) + 1} ${Math.round(game.time)}초`);
}

// 도전 카드: 상점에서 다음 스테이지에 거는 위험과 보상. 안 고르면 그대로다 (새 세이브는 안 고르면 된다)
type Dare = "tough" | "spicy";
const DARES: Record<Dare, { name: string; risk: string; reward: string }> = {
  tough: { name: "거센 방울", risk: `방울 체력 +${Math.round((RULES.dare.tough.hpMul - 1) * 100)}%`, reward: "클리어하면 엘리트 상자 +1" },
  spicy: { name: "매운 방울", risk: `받는 피해 +${Math.round((RULES.dare.spicy.contactMul - 1) * 100)}%`, reward: `클리어하면 골드 +${RULES.dare.spicyGold}` },
};
/** 상점에서 고른 것(다음 스테이지용)과 지금 스테이지에 걸린 것 */
let darePick: Dare | null = null;
let stageDare: Dare | null = null;

function beginStage(): void {
  if (!run) return;
  setHeroStars(starCount(save, run.character));
  setHeroSkin(wearsSkin(run.character));
  const id = stageId(run.stageIndex);
  g = startStage(run.seed + run.stageIndex * 7919, run.character, id, run.carry, run.meta, true, ballMode, { lockedWeapons: run.locked, hard: run.hard, news: !auto?.nonews, endless: run.endless ? { seed: run.seed } : undefined, pranks: run.pranks, prankScale: run.daily ? RULES.pranks.dailyPower : 1, dare: darePick ? RULES.dare[darePick] : undefined, fork: run.fork });
  stageDare = darePick;
  darePick = null;
  if (stageDare && auto) dbg.log.push(`도전 카드 s${run.stageIndex + 1} ${DARES[stageDare].name}`);
  missAt.clear();
  levelWait = null;
  lastPopAt = -9;
  stageClosed = false;
  clearHold = 0;
  chestAck = false;
  chestSettled = false;
  chestLog = [];
  chestIcons = [];
  chestFresh = -1;
  afterChoice = null;
  fx = [];
  lastPop = null;
  paused = false;
  slowMo = 0;
  deathHold = 0;
  chainRun = null;
  chainSummary = null;
  choiceShown = false;
  screen = "play";
  hideOverlay();
  const st = g.stage!;
  const goal = st.clear === "boss" ? "보스를 쓰러뜨려라" : st.clear === "elites" ? `엘리트 ${st.elites?.length ?? 0}마리를 쓰러뜨려라` : goalTime(st.duration);
  stageNews = g.news ? (STAGE_NEWS[g.news] ?? null) : null;
  if (stageNews && auto) dbg.log.push(`소식 s${run.stageIndex + 1} ${stageNews.name}`);
  mission = run.stageIndex >= MISSION.from && run.stageIndex <= MISSION.to && st.clear !== "boss" ? (run.character === "cue" && ballMode ? { need: MISSION.cushionNeed[run.stageIndex - MISSION.from] ?? 30, got: 0, done: false, cushion: true } : { need: MISSION.need[run.stageIndex - MISSION.from] ?? 2, got: 0, done: false, cushion: false }) : null;
  banner = { text: `${run.daily ? `${challengeName(run.daily)} · ` : ""}${run.hard ? "HARD · " : ""}${run.endless ? "끝없는 밤 · " : ""}STAGE ${run.stageIndex + 1} · START!`, sub: `${st.name} · ${goal}${st.note ? ` · ${st.note}` : ""}${stageNews ? ` · 소식: ${stageNews.name} (${stageNews.text})` : ""}${mission ? ` · 도전: ${missionGoal()} (골드 +${MISSION.gold})` : ""}${stageDare ? ` · 도전 카드: ${DARES[stageDare].name} (${DARES[stageDare].risk})` : ""}${forkNow() ? ` · 갈림길: ${FORK_NAME[forkNow()!]}` : ""}`, t: stageNews || mission || stageDare || st.note ? 4.5 : 3 };
  // 클리어 순간에 뜬 업적 알림은 상점에 가려 다 못 봤을 수 있다: 다음 스테이지에서 다시
  const unread = interruptedToast(hint);
  if (unread) toasts.unshift(unread);
  hint = null;
  hintQueue = run.stageIndex === 0 && hintsLeft() > 0 ? [...HINTS_BALL] : [];
  const basics = hintQueue.length > 0;
  // 첫 판 길잡이: 조작 안내가 나가는 판이면 그 뒤에. 띄우는 순간에 본 것으로 적는다
  const who = run.character;
  if (run.stageIndex === 0 && !run.daily && wantsGuide(save, who) && CHAR_GUIDE[who]) {
    save = { ...save, guides: guidesSeen(save) };
    hintQueue.push([basics ? 56 : 3, () => {
      save = markGuide(save, who);
      writeSave(store, save);
      return CHAR_GUIDE[who]!;
    }]);
  }
  if (basics) {
    try {
      localStorage.setItem(HINT_KEY, String(4 - hintsLeft()));
    } catch {
      // 기억하지 못하면 다음에도 보인다
    }
  }
}

/** 스테이지 하나의 기록을 런 기록에 더한다 */
function addRunStats(): void {
  if (!run || !g) return;
  run.story = addStage(run.story ?? emptyStory(), run.stageIndex + 1, g.weapons, g.stats.maxChain, run.lowTime ?? 0);
  run.lowTime = 0;
  run.thrown = (run.thrown ?? 0) + g.stats.ballsThrown;
  run.bestChain = Math.max(run.bestChain, g.stats.maxChain);
  run.cushionPops += g.stats.cushionPops;
  run.threeCushions += g.stats.threeCushions;
  for (const [k, v] of Object.entries(stageExtras(g.stats, g.phase === "cleared"))) run.extras[k as keyof typeof run.extras] += v;
  run.elites += g.stats.elitesKilled;
  run.dex = mergeDex(run.dex, { defeated: g.stats.defeated, playSeconds: g.time });
  noteDex();
}

/** 지금 들고 있는 무기·갈래와 화면의 적을 도감 기록에 더한다 (여러 번 불러도 같다) */
function noteDex(): void {
  if (!run || !g) return;
  run.dex = mergeDex(run.dex, {
    used: g.weapons.map((w) => w.def.id),
    branches: g.weapons.filter((w) => w.level.branch && (w.level.lv === "evo" || w.level.lv === MAX_LEVEL)).map((w) => `${w.def.id}:${w.level.branch}`),
    seen: [...g.enemies.map((e) => e.kind), ...Object.keys(g.stats.defeated)],
  });
}

/** 지금 판에서 세이브에 아직 안 적힌 업적용 기록 (스테이지 기록을 런에 더한 뒤면 counted) */
function liveFeats(counted: boolean): Live {
  if (!run || !g) return {};
  for (const w of g.weapons) if (w.level.lv === "evo" && !run.evolved.includes(w.def.id)) run.evolved.push(w.def.id);
  if (g.stats.bossKilled > 0) run.boss = true;
  return {
    popped: run.popped + (counted ? 0 : g.stats.poppedEnemies),
    elites: run.elites + (counted ? 0 : g.stats.elitesKilled),
    maxChain: Math.max(run.bestChain, g.stats.maxChain),
    level: g.player.level,
    missions: run.missions,
    noHit: run.noHit,
    boss: run.boss,
    evolved: run.evolved,
    evoBranches: g.weapons.filter((w) => w.level.lv === "evo" && w.level.branch).map((w) => `${w.def.id}:${w.level.branch}`),
    endlessReached: run.endless ? run.stageIndex + (stageClosed || g.phase === "cleared" ? 1 : 0) : 0,
  };
}

/** 기록에 남는 판인가: 시험 판과 자동 플레이는 업적이 없다 */
const counts = (): boolean => !!run && !run.dev && !run.daily && !botOnly();

/** 업적을 확인한다. 새로 달성하면 저장하고 스팀에 알리고, 판 안에서는 한 줄로 알린다 */
function checkAchievements(): void {
  if (!counts()) return;
  const r = grant(save, liveFeats(stageClosed));
  if (r.fresh.length === 0) return;
  save = r.save;
  writeSave(store, save);
  if (desktop) {
    for (const id of r.fresh) desktop.achieve(id);
    sfx.achieve();
    toasts.push(`업적 달성: ${r.fresh.map(achievementName).join(", ")}`);
  }
}

/** 스테이지가 끝난 뒤 모은 상자를 여는 화면의 상태 (스테이지마다 새로) */
let stageClosed = false;
let chestAck = false;
let chestSettled = false;
let chestLog: string[] = [];
/** chestLog와 같은 차례의 아이콘 (진화한 무기는 "evo:무기", 나머지는 보상 라벨) */
let chestIcons: string[][] = [];
/** 방금 연 상자의 보상 줄 (튀어나오는 연출을 한 번만) */
let chestFresh = -1;
/** 선택 창(레벨업·갈래)을 다 고른 뒤 돌아갈 곳 (상자 화면). 없으면 오버레이를 닫는다 */
let afterChoice: (() => void) | null = null;

function endStage(): void {
  if (!run || !g) return;
  if (!stageClosed) {
    stageClosed = true;
    run.popped += g.stats.poppedEnemies;
    addRunStats();
  }
  const last = isLastStage();
  // 모아 둔 상자를 다 열면 정비 상점의 진화 상자를 한 번 받는다 (마지막 스테이지는 상점이 없다)
  if (g.held.length === 0 && !chestSettled) {
    chestSettled = true;
    if (!last) {
      const ev = grantEvolutionChest(g);
      if (ev) {
        chestLog.push(`정비 상점의 진화 상자: ${ownedName(g.weapons.find((w) => w.def.id === ev)!)} 진화!`);
        chestIcons.push([`evo:${ev}`]);
        chestFresh = chestLog.length - 1;
        sfx.evolve();
      }
    }
  }
  checkAchievements();
  if (!chestAck && (g.held.length > 0 || chestLog.length > 0)) return renderChestScreen();
  if (last) {
    finishRun(true);
    return;
  }
  if (forkAfter(run.stageIndex) && !run.forked?.includes(run.stageIndex) && forkOpen(save.runs, run)) return renderFork();
  shop = openShop(g, { extraSlots: run.meta.specials.shopSlots, freeRerolls: run.meta.specials.freeRerolls });
  screen = "shop";
  renderShop();
}

/** 갈림길 이름 */
const FORK_NAME: Record<ForkId, string> = { crowd: "붐비는 길", pact: "대가를 치르는 길", pass: "곧장 가기" };

/** 지금 스테이지에 걸려 있는 갈림길 */
const forkNow = (): ForkId | null => (run?.fork && run.stageIndex < run.fork.until ? run.fork.id : null);

/** 대장을 쓰러뜨린 뒤의 갈림길: 셋 중 하나를 고르고 정비 상점으로 */
function renderFork(): void {
  if (!run || !g) return;
  screen = "shop";
  const gg = g;
  const up = pactWeapon(gg);
  const stages = RULES.fork.stages;
  const card = (id: ForkId, i: number, ic: HTMLElement | null, body: string, gain: string): HTMLButtonElement => {
    const b = button("", () => {
      const got = takeFork(gg, id);
      run!.forked = [...(run!.forked ?? []), run!.stageIndex];
      run!.fork = id === "pass" ? undefined : { id, until: run!.stageIndex + 1 + stages };
      sfx.forkPick(i);
      if (got.weapon) checkAchievements();
      if (auto) dbg.log.push(`갈림길 s${run!.stageIndex + 1} ${FORK_NAME[id]}`);
      endStage();
    }, "card");
    b.dataset.key = String(i + 1);
    b.dataset.fork = id;
    b.dataset.kind = `fork-${id}`;
    b.append(cardHead(ic, FORK_NAME[id]), el("strong", "", gain), el("span", "", body));
    return b;
  };
  const weapon = up ? gg.weapons.find((w) => w.def.id === up)! : null;
  show([
    el("p", "eyebrow", `STAGE ${run.stageIndex + 1} CLEAR!`),
    el("h2", "", "갈림길"),
    el("p", "lede", `고른 길은 다음 ${stages}스테이지 동안 이어진다`),
    row([
      card("crowd", 0, icon("fork_crowd"), `방울이 ${Math.round((1 / RULES.fork.crowd.intervalMul - 1) * 100)}% 더 자주 몰려오고, 받는 피해 +${Math.round((RULES.fork.crowd.contactMul - 1) * 100)}%`, `골드 +${Math.round((RULES.fork.crowd.goldMul - 1) * 100)}%`),
      card("pact", 1, icon("fork_pact"), `최대 체력이 ${Math.round((1 - RULES.fork.pact.hpMul) * 100)}% 준다`, weapon ? `${weaponName(weapon.def.id)} +1단계` : `골드 +${RULES.fork.pact.gold}`),
      card("pass", 2, icon("fork_pass"), "아무것도 바뀌지 않는다", "지금 그대로"),
    ], "cards fork-cards"),
  ], "panel shop fork");
  // 대가를 치르는 길이 올려 줄 무기를 그림으로도 알려 준다
  const boost = weapon ? icon(weapon.def.id) : null;
  if (boost) document.querySelector('button[data-fork="pact"] strong')?.prepend(boost);
  sfx.forkOpen();
  // 실수로 고르지 않게 처음 초점은 '곧장 가기'
  document.querySelector<HTMLElement>('button[data-fork="pass"]')?.focus({ preventScroll: true });
}

/** 정비 상점 앞: 스테이지에서 주운 상자를 하나씩 연다 */
function renderChestScreen(): void {
  if (!run || !g) return;
  screen = "shop";
  const gg = g;
  const last = isLastStage();
  const n = gg.held.length;
  const icons = row(gg.held.map((k, i) => el("span", `${k === "boss" ? "chest boss" : "chest"}${i === 0 ? " next" : ""}`, `${k === "boss" ? "보스" : "엘리트"} 상자${i === 0 && n > 1 ? " ◀" : ""}`)));
  const open = (): void => {
    const r = openHeldChest(gg);
    if (!r) return;
    checkAchievements();
    if (r.evolved.length > 0) sfx.evolve();
    else sfx.chest();
    const parts = [...r.evolved.map((id) => `${ownedName(gg.weapons.find((w) => w.def.id === id)!)} 진화!`), ...r.picked.map(rewardName)];
    chestLog.push(`${r.kind === "boss" ? "보스" : "엘리트"} 상자: ${parts.join(", ") || "체력 회복"}`);
    const labels = [...r.evolved.map((id) => `evo:${id}`), ...r.picked];
    chestIcons.push(labels.length > 0 ? labels : ["heal"]);
    chestFresh = chestLog.length - 1;
    if (auto) dbg.log.push(`상자 s${run!.stageIndex + 1} ${r.kind}: ${[...r.evolved.map((x) => `진화 ${x}`), ...r.picked].join(", ") || "heal"}`);
    // 갈래가 필요한 Lv4 강화는 상자가 창을 남긴다: 다 고른 뒤 이 화면으로 돌아온다
    if (gg.choices.length > 0) {
      afterChoice = renderChestScreen;
      choiceHold = 0;
      renderChoice();
    } else renderChestScreen();
  };
  show([
    el("p", "eyebrow", `STAGE ${run.stageIndex + 1} CLEAR!`),
    el("h2", "", n > 0 ? `모은 상자 ${n}개` : "받은 보상"),
    ...(n > 0 ? [icons] : []),
    ...chestLog.map((t, i) => {
      // 방금 연 상자의 보상은 튀어나오며 방울이 솟는다 (진화는 금색)
      const p = el("p", `lede reward${i === chestFresh ? " reward-new" : ""}${t.includes("진화!") ? " reward-evo" : ""}`, t);
      // 방금 진화한 무기는 글 위에 크게 세우고 뒤에서 빛살이 돈다. 나머지는 글 앞의 작은 그림
      const got = chestIcons[i] ?? [];
      const stage = i === chestFresh ? el("span", "evo-row") : null;
      for (const x of got) {
        const ic = x.startsWith("evo:") ? icon(x.slice(4), true) : null;
        if (!stage || !ic) continue;
        const pic = el("span", "evo-pic");
        pic.append(ic);
        stage.append(pic);
      }
      p.prepend(...got.filter((x) => !stage || !x.startsWith("evo:")).map((x) => (x.startsWith("evo:") ? icon(x.slice(4), true) : rewardIcon(x))).filter((x) => x !== null));
      if (stage && stage.childElementCount > 0) p.prepend(stage);
      if (i === chestFresh) {
        const burst = el("span", "reward-burst");
        for (let k = 0; k < 12; k++) {
          const b = el("i", "");
          b.style.setProperty("--dx", `${Math.round((Math.random() - 0.5) * 320)}px`);
          b.style.setProperty("--dy", `${Math.round(-40 - Math.random() * 110)}px`);
          b.style.setProperty("--d", `${(Math.random() * 0.15).toFixed(2)}s`);
          b.style.setProperty("--s", `${Math.round(8 + Math.random() * 12)}px`);
          burst.append(b);
        }
        p.append(burst);
      }
      return p;
    }),
    row([n > 0 ? button(`상자 열기 (남은 ${n})`, open) : button(last ? "결과로" : "정비 상점으로", () => {
      chestAck = true;
      chestFresh = -1;
      endStage();
    })]),
  ]);
}

/** 상점의 도전 카드 줄: 다음 스테이지가 보스가 아니고 스테이지 4 이후일 때만 */
function dareRow(): HTMLElement[] {
  if (!run) return [];
  const next = run.stageIndex + 1;
  if ((!run.endless && next >= CAMPAIGN.length) || next < RULES.dare.fromStage || stageDef(next).clear === "boss") return [];
  const btn = (d: Dare): HTMLButtonElement => {
    const b = button("", () => {
      darePick = darePick === d ? null : d;
      renderShop();
    }, `card dare-card${darePick === d ? " picked" : ""}`);
    b.append(cardHead(icon(d), darePick === d ? "도전 카드 · 골랐음" : "도전 카드"), el("strong", "", DARES[d].name), el("span", "", DARES[d].risk), el("span", "price", DARES[d].reward));
    b.setAttribute("aria-pressed", String(darePick === d));
    return b;
  };
  return [el("p", "small", "다음 스테이지에 도전 카드를 걸 수 있다 (하나만, 안 골라도 된다. 다시 누르면 취소)"), row([btn("tough"), btn("spicy")], "cards dare-cards")];
}

function leaveShop(): void {
  if (!run || !g) return;
  run.carry = carryOf(g);
  run.stageIndex++;
  shop = null;
  beginStage();
}

/** 도감에 새로 들어간 것의 이름 (무기, 진화, 방울) */
function newlyFound(before: SaveData, after: SaveData): string[] {
  const a = knownDex(before);
  const b = knownDex(after);
  return [
    ...b.used.filter((id) => !a.used.includes(id) && WEAPONS[id]).map((id) => weaponName(id)),
    ...after.feats.evolved.filter((id) => !before.feats.evolved.includes(id) && WEAPONS[id]).map((id) => `${weaponName(id)} 진화`),
    ...b.seen.filter((id) => !a.seen.includes(id) && ENEMIES[id]).map((id) => ENEMIES[id]!.name),
  ];
}

/** 판이 도전이면 그 이름 */
const challengeName = (c: DailyChallenge): string => (c.week ? "주간 도전" : "오늘의 도전");
const challengeNow = (week: boolean): DailyChallenge => (week ? weeklyChallenge(weekKey(new Date())) : dailyChallenge(dailyKey(new Date())));

/** 도전 시작: 날짜(주)가 바뀌었으면 새 조건으로 */
function startDaily(week = false): void {
  const c = challengeNow(week);
  startRun(c.character, false, { daily: c });
  sfx.dailyStart();
}

const clockText = (sec: number): string => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
const dailyRow = (r: DailyRecord, title = r.date.slice(5).replace("-", "/")): HTMLElement => {
  const line = el("div", "daily-row");
  const pic = faceImg(r.character, "cface");
  if (pic) line.append(pic);
  const cell = (ic: UiIcon, text: string): HTMLElement => {
    const s = el("span", "", text);
    s.prepend(uiIcon(ic));
    return s;
  };
  if (r.assist) line.title = "조준 도움 사용";
  line.append(el("strong", "", r.assist ? `${title} · 도움` : title), cell(r.won ? "trophy" : "flag", `클리어 ${r.reached}`), cell("clock", clockText(r.time)), cell("bubble", String(r.pops)));
  return line;
};

/** 주간 도장 [동, 은, 금]의 그림 */
const STAMP_ICON: readonly UiIcon[] = ["bronze", "silver", "gold"];

function renderDaily(week = false): void {
  screen = "select";
  const c = challengeNow(week);
  const pic = faceImg(c.character, "daily-pic");
  const log = (week ? save.weekly : save.daily).history;
  const today = log.find((r) => r.date === c.date);
  const past = log.filter((r) => r.date !== c.date);
  const who = CHAR_NAME[c.character] ?? c.character;
  show([
    el("p", "eyebrow", `${challengeName(c)} · ${c.date}`),
    el("h2", "", week ? `이번 주는 ${who}` : `오늘은 ${who}`),
    row([
      ...(pic ? [pic] : []),
      row([
        el("p", "lede", `시작 덤 · ${BOONS[c.boon].name}: ${BOONS[c.boon].desc}`),
        ...c.pranks.map((id) => el("p", "lede", `장난 · ${PRANK_TEXT[id].name}: ${PRANK_TEXT[id].desc}`)),
      ], "daily-rules"),
    ], "daily-top"),
    // 도전은 날짜가 캐릭터를 정하니, 아직 열지 않은 친구도 써 볼 수 있다
    ...(save.unlocked.includes(c.character) ? [] : [el("p", "small locked-note", "아직 열지 않은 친구지만 도전에서는 써 볼 수 있다.")]),
    el("p", "small", week
      ? "한 주 동안 같은 판이다. 영구 강화는 표준 상태이고, 도장은 주마다 새로 받는다."
      : "영구 강화는 모두 같은 표준 상태다. 내 기록에는 들어가지 않고, 하루 첫 완료에 코인 덤이 있다."),
    ...(week ? [row(STAMPS.map((s, i) => {
      const got = stampsOf(today) > i;
      const card = el("div", got ? "stamp got" : "stamp");
      const coins = el("span", "stamp-coin", got ? "받음" : `+${s.coins}`);
      if (!got) coins.prepend(uiIcon("coin"));
      card.append(uiIcon(STAMP_ICON[i]!), el("strong", "", s.name), el("span", "", i === 2 ? "15스테이지 완주" : `${s.stage}스테이지 클리어`), coins);
      return card;
    }), "stamp-row")] : []),
    row([
      ...(today ? [dailyRow(today, week ? "이번 주 최고" : "오늘 최고")] : [el("p", "small", week ? "이번 주는 아직 기록이 없다" : "오늘은 아직 기록이 없다")]),
      ...past.map((r) => dailyRow(r)),
    ], `daily-log${today ? " has-today" : ""}`),
    row([button("도전 시작", () => startDaily(week)), button("처음으로", () => renderTitle(), "btn ghost")]),
  ], `panel title daily${week ? " weekly" : ""}`);
}

/** 방금 끝난 판의 결과 (자동 플레이 점검이 읽는다. 화면 글자에서 뽑으면 결과 화면을 바꿀 때 어긋난다) */
let lastOutcome = { won: false, reached: 0, level: 0 };

/** 오늘의 도전이 끝난 뒤: 그날의 최고 기록과 코인 덤만 남긴다 */
function finishDaily(won: boolean): null {
  if (!run || !g || !run.daily) return null;
  if (!stageClosed) {
    run.popped += g.stats.poppedEnemies;
    addRunStats();
  }
  const out = runOutcome(run.stageIndex, CAMPAIGN.length, won, g.phase === "cleared");
  lastOutcome = { ...out, level: g.player.level };
  const rec: DailyRecord = { date: run.daily.date, reached: out.reached, won: out.won, time: Math.round(run.dex.playSeconds), pops: run.popped, character: run.character, ...(run.assisted ? { assist: true } : {}) };
  const before = save;
  const week = run.daily.week === true;
  const name = challengeName(run.daily);
  const res = botOnly() ? { save, bonus: 0, best: false, gained: [] as number[] } : week ? recordWeekly(save, rec) : { ...recordDaily(save, rec), gained: [] as number[] };
  save = res.save;
  const got = botOnly() ? { save, fresh: [] } : grant(save);
  save = got.save;
  if (!botOnly()) writeSave(store, save);
  if (desktop) for (const id of got.fresh) desktop.achieve(id);
  screen = "result";
  show([
    resultHead(rec.character, `${name} · ${rec.date}`, rec.won ? "방울 나라를 지켰다!" : "GAME OVER", rec.won),
    row([
      stat("level", "레벨", g.player.level),
      stat("flag", "클리어", `${rec.reached}/${CAMPAIGN.length}`),
      stat("clock", "걸린 시간", clockText(rec.time)),
      stat("bubble", "터뜨린 방울", rec.pops),
    ], "stat-row"),
    ...(res.best && rec.reached > 0 ? [el("p", "unlock-new", week ? "이번 주 최고 기록!" : "오늘의 최고 기록!")] : []),
    ...(rec.assist ? [el("p", "small", "조준 도움을 켠 기록")] : []),
    ...storyNodes(run.story ?? emptyStory(), []),
    ...(res.gained.length > 0
      ? [row(res.gained.map((i) => {
          const p = el("p", "unlock-new stamp-new", `${STAMPS[i]!.name}을 받았다!`);
          p.prepend(uiIcon(STAMP_ICON[i]!));
          return p;
        }), "row stamp-gain")]
      : []),
    ...(res.bonus > 0 ? [el("p", "coins coins-count", `코인 +${res.bonus}`), ...(week ? [] : [el("p", "small", `오늘 첫 완료 덤 ${DAILY_BONUS.base} + 스테이지당 ${DAILY_BONUS.perStage}`)])] : []),
    ...(desktop && got.fresh.length > 0 ? [el("p", "unlock-new", `업적 달성: ${got.fresh.map(achievementName).join(", ")}`)] : []),
    ...(newlyUnlocked(before, save).length > 0 ? [row(newlyUnlocked(before, save).map(unlockedCard), "row unlock-row")] : []),
    row([button("다시 도전", () => startDaily(week)), button("처음으로", () => renderTitle(), "btn ghost")]),
  ], botOnly() ? "panel" : "panel result-in");
  if (!botOnly()) {
    if (rec.won) sfx.win();
    else sfx.dailyDone();
    if (res.gained.length > 0) sfx.stamp(Math.max(...res.gained));
    if (newlyUnlocked(before, save).length > 0) sfx.card();
  }
  run = null;
  return null;
}

/** 결과 화면의 머리: 초상과 큰 글자 */
function resultHead(id: string, eyebrow: string, title: string, won: boolean): HTMLElement {
  const h = el("div", `result-head${won ? " won" : " lost"}`);
  const pic = faceImg(id, "result-face");
  const words = el("div", "");
  words.append(el("p", "eyebrow", eyebrow), el("h1", "", title), el("p", "who", CHAR_NAME[id] ?? id));
  if (pic) h.append(pic);
  h.append(words);
  return h;
}

/** 결과 화면의 '이번 판 한마디'와 접어 둔 무기별 기여 막대 */
function storyNodes(story: RunStory, firsts: string[]): HTMLElement[] {
  const lines = storyLines(story, firsts);
  const list = contributions(story);
  const out: HTMLElement[] = [];
  if (lines.length > 0) {
    const box = el("div", "story");
    box.append(el("strong", "", "이번 판 한마디"), ...lines.map((t) => el("span", "", t)));
    out.push(box);
  }
  if (list.length > 0) {
    const d = el("details", "contrib");
    d.append(el("summary", "", "무기마다 맞힌 방울"));
    const max = list[0]!.hits;
    for (const c of list) {
      const bar = el("span", "tbar");
      bar.style.setProperty("--p", `${Math.round((100 * c.hits) / max)}%`);
      d.append(row([el("span", "", c.name), bar, el("span", "n", String(c.hits))], "contrib-row"));
    }
    out.push(d);
  }
  return out;
}

/** 첫 판들의 도움말 상자 */
function tipBox(text: string): HTMLElement {
  const box = el("div", "story");
  box.append(el("strong", "", "다음엔 이렇게"), el("span", "", text));
  return box;
}

function finishRun(won: boolean): RunNews | null {
  if (!run || !g) return null;
  if (run.daily) return finishDaily(won);
  // 스테이지 기록은 한 번만 더한다 (클리어 뒤에는 endStage가 이미 더했을 수 있다)
  if (!stageClosed) {
    run.popped += g.stats.poppedEnemies;
    addRunStats();
  }
  noteDex();
  // 클리어 연출 중에 판을 접어도 방금 깬 스테이지는 센다
  const endless = run.endless === true;
  const out = runOutcome(run.stageIndex, endless ? Infinity : CAMPAIGN.length, won, g.phase === "cleared");
  lastOutcome = { ...out, level: g.player.level };
  const reached = out.reached;
  won = out.won;
  // 남은 인게임 골드도 코인으로 바뀐다 (완주·실패 모두)
  const goldLeft = g.player.gold;
  const beforeRun = save;
  const rc = runCoins(Math.min(reached, CAMPAIGN.length), run.popped, goldLeft);
  const ec = endless ? endlessCoins(reached, run.popped, goldLeft) : null;
  const coins0 = ec ? ec.total : rc.total;
  const coins = Math.round((run.hard ? hardCoins(coins0) : coins0) * prankCoinMul(run.pranks ?? []));
  let fresh: string[] = [];
  let achievedNow: string[] = [];
  let gift = 0;
  let extras = { weapons: [] as string[], hard: false, endless: false };
  // 이번 판에 도감에 새로 들어간 것
  let found: string[] = [];
  // 이번 판에 깬 내 기록 (한 판 더 하고 싶게: 결과 화면에 무엇을 넘었는지 보여 준다)
  const records: string[] = [];
  if (!run.dev) {
    const before = save;
    if (before.runs > 0) {
      const prevBest = before.characters[run.character]?.bestStage ?? 0;
      const prevEndless = before.characters[run.character]?.endlessBest ?? 0;
      if (endless && reached > prevEndless) records.push(`${CHAR_NAME[run.character] ?? run.character} 끝없는 밤 ${prevEndless} → ${reached}`);
      if (!endless && reached > prevBest) records.push(`${CHAR_NAME[run.character] ?? run.character} 최고 스테이지 ${prevBest} → ${reached}`);
      if (run.bestChain > (before.bests.maxChain ?? 0)) records.push(`가장 긴 연쇄 ${before.bests.maxChain ?? 0} → ${run.bestChain}`);
      if (run.popped > (before.bests.poppedEnemies ?? 0)) records.push(`터뜨린 방울 ${before.bests.poppedEnemies ?? 0} → ${run.popped}`);
      if (run.threeCushions > (before.bests.threeCushions ?? 0)) records.push(`3쿠션 이상 ${before.bests.threeCushions ?? 0} → ${run.threeCushions}`);
    }
    gift = botOnly() ? 0 : firstRunGift(save, run.character, coins);
    save = recordRun(save, {
      character: run.character,
      reached,
      won,
      coins,
      poppedEnemies: run.popped,
      cushionPops: run.cushionPops,
      threeCushions: run.threeCushions,
      build: g.weapons.map((w) => `${w.def.id}:${w.level.lv}:${w.level.branch ?? ""}`),
      maxChain: run.bestChain,
      ...run.extras,
      hard: run.hard,
      endless,
      pranks: run.pranks?.length ?? 0,
      prankIds: run.pranks ?? [],
      firstGift: !botOnly(),
      ...(botOnly() ? {} : { dex: run.dex }),
      ...(botOnly() ? {} : (({ elites, level, missions, noHit, boss, evolved, evoBranches }) => ({ elites, level, missions, noHit, boss, evolved, evoBranches }))(liveFeats(true))),
    });
    const got = botOnly() ? { save, fresh: [] } : grant(save);
    save = got.save;
    achievedNow = got.fresh;
    writeSave(store, save);
    fresh = newlyUnlocked(before, save);
    if (!botOnly()) found = newlyFound(before, save);
    // 스팀 업적 (데스크톱판만). 완주·해금도 업적 목록(achievements.ts)에서 함께 판정한다
    if (desktop) for (const id of achievedNow) desktop.achieve(id);
    extras = newlyUnlockedExtras(before, save);
  }
  screen = "result";
  const rookie = !run.dev && beforeRun.runs < 3 && reached < 2;
  // 이 판에서 처음 해낸 것 (세이브에 적기 전과 견준다)
  const firsts = run.dev ? [] : [...(won && beforeRun.wins === 0 ? ["15스테이지를 완주했다"] : []), ...(reached >= 5 && beforeRun.bestStage < 5 ? ["솜사탕 거인을 쓰러뜨렸다"] : []), ...(reached >= 10 && beforeRun.bestStage < 10 ? ["보름달 방울을 쓰러뜨렸다"] : [])];
  // 코인은 0에서 세어 올라간다 (결과 창이 멈춘 그림 같았다). 자동 판은 바로 최종 값.
  const coinLine = el("p", "coins coins-count", run.dev ? "시험 판이라 기록과 코인에 넣지 않았다" : `코인 +${botOnly() ? coins : 0}`);
  if (!run.dev && !botOnly() && coins > 0) {
    const t0 = performance.now();
    const span = Math.min(1400, 500 + coins * 4);
    const tick = (now: number): void => {
      if (!coinLine.isConnected && now - t0 > 100) return;
      const k = Math.min(1, (now - t0 - 350) / span);
      coinLine.textContent = `코인 +${Math.round(coins * Math.max(0, 1 - (1 - k) ** 3))}`;
      if (k < 1) requestAnimationFrame(tick);
      else coinLine.classList.add("coins-done");
    };
    requestAnimationFrame(tick);
  }
  const played = run.character;
  const hard = run.hard === true;
  const pranks = run.pranks ?? [];
  show([
    resultHead(played, `${run.hard ? "HARD · " : ""}${endless ? "끝없는 밤 · " : ""}${won ? "ALL CLEAR · 15스테이지 완주" : `STAGE ${run.stageIndex + 1}에서 쓰러짐`}`, won ? "방울 나라를 지켰다!" : endless ? `STAGE ${reached} 돌파` : "GAME OVER", won),
    row([
      stat("level", "레벨", g.player.level),
      stat("flag", "클리어", `${reached}${endless ? "" : `/${CAMPAIGN.length}`}`),
      stat("bubble", "터뜨린 방울", run.popped),
      ...(run.bestChain > 0 ? [stat("chain", "가장 긴 연쇄", run.bestChain), ...(g.ball ? [stat("bank", "쿠션 팝", run.cushionPops), stat("bank", "3쿠션 이상", run.threeCushions)] : [])] : []),
    ], "stat-row"),
    // 새 친구가 가장 큰 소식이라 숫자 바로 아래. 여럿이 한꺼번에 열리면 옆으로 놓는다
    ...(fresh.length > 0 ? [row(fresh.map(unlockedCard), "row unlock-row")] : []),
    // 처음 몇 판에 일찍 쓰러지면 숫자 이야기 대신 다음에 해 볼 것 하나
    ...(rookie ? [tipBox(rookieTip(run.thrown ?? 0, run.popped))] : storyNodes(run.story ?? emptyStory(), firsts)),
    ...(endless && !run.dev ? endlessNight(played, beforeRun.characters[played]?.endlessBest ?? 0, reached) : []),
    ...(found.length > 0 ? [el("p", "unlock-new", `도감에 새로: ${found.slice(0, 6).join(", ")}${found.length > 6 ? ` 외 ${found.length - 6}개` : ""}`)] : []),
    // 코인 줄은 짧게, 내역은 따로 (폰에서 "보유"가 두 줄로 갈라지던 것)
    // 선물만 받은 첫 판에 '코인 +0'을 먼저 보여 주지 않는다
    ...(coins === 0 && gift > 0 ? [] : [coinLine]),
    ...(pranks.length > 0 ? [el("p", "small", `장난 ${pranks.length}개 · 코인 ×${prankCoinMul(pranks)}`)] : []),
    ...(gift > 0 ? [el("p", "unlock-new", `첫 판 선물 +${gift} 코인 · 영구 강화 하나를 바로 살 수 있다`)] : []),
    // 코인 내역: 스테이지 보상(뒤 스테이지일수록 큼) · 완주 보너스 · 남은 골드(깊이 간 만큼 비율이 오름)
    ...(run.dev || coins === 0 ? [] : [el("p", "small", ec ? [`코인 내역: 15스테이지까지 ${ec.fromStages}`, ...(ec.fromExtra > 0 ? [`그 뒤 ${ec.fromExtra} (상한 ${ENDLESS.extraCap})`] : [])].join(" · ") : [`코인 내역: 스테이지 보상 ${rc.fromStages}`, ...(rc.fromWin > 0 ? [`완주 덤 ${rc.fromWin}`] : []), ...(rc.fromPops > 0 ? [`터뜨린 방울 ${rc.fromPops}`] : []), ...(rc.fromGold > 0 ? [`남은 골드 ${Math.floor(goldLeft)} → ${rc.fromGold}`] : []), ...(run.hard ? [`하드 ×${RULES.hard.coinMul}`] : [])].join(" · "))]),
    ...(records.length > 0 ? [el("p", "unlock-new", `신기록! ${records.join(" · ")}`)] : []),
    ...(run.dev ? [] : [el("p", "small", nextUpgradeText(played))]),
    ...(run.dev ? [] : nextUnlockLine()),
    ...(desktop && achievedNow.length > 0 ? [el("p", "unlock-new", `업적 달성: ${achievedNow.map(achievementName).join(", ")}`)] : []),
    ...extras.weapons.map((id) => el("p", "unlock-new", `새 무기: ${weaponName(id)}`)),
    ...(extras.hard ? [el("p", "unlock-new", "HARD MODE 열림 · 제목 화면에서 켠다")] : []),
    ...(extras.endless ? [el("p", "unlock-new", "끝없는 밤 열림 · 제목 화면에서 시작한다")] : []),
    resultButtons(played, hard, run.dev === true, fresh.length > 0, endless, pranks),
  ], botOnly() ? "panel" : `panel result-in${won ? " result-won" : ""}`);
  if (!botOnly()) {
    if (won) sfx.win();
    else if (fresh.length > 0 || extras.weapons.length > 0 || extras.hard) sfx.unlock();
    // 솜씨 별을 새로 채웠으면 반짝, 아니면 도감 새 항목에 조용한 두 방울 (둘 다 조금 늦게 난다)
    if (!run.dev && (starCount(save, played) > starCount(beforeRun, played) || (endless && newMilestone(beforeRun.characters[played]?.endlessBest ?? 0, reached) !== null))) sfx.star();
    else if (found.length > 0) sfx.found();
    if (fresh.length > 0) sfx.card();
  }
  // 완주하면 패널 위로 색 방울이 솟는다 (결과 창이 멈춘 그림 같았다)
  if (won && !botOnly()) {
    const panel = overlay.querySelector(".panel");
    const burst = el("div", "result-burst");
    const cols = ["#ff7ac3", "#ffe14d", "#7ee8ff", "#3ddc84", "#ff8f5a"];
    for (let k = 0; k < 26; k++) {
      const b = el("i", "");
      b.style.setProperty("--x", `${Math.round(Math.random() * 100)}%`);
      b.style.setProperty("--s", `${Math.round(10 + Math.random() * 22)}px`);
      b.style.setProperty("--d", `${(Math.random() * 1.6).toFixed(2)}s`);
      b.style.setProperty("--t", `${(2.2 + Math.random() * 1.8).toFixed(2)}s`);
      b.style.setProperty("--c", cols[k % cols.length]!);
      burst.append(b);
    }
    panel?.prepend(burst);
  }
  run = null;
  return { gift, unlocked: fresh.map((id) => CHAR_NAME[id] ?? id), weapons: extras.weapons.map(weaponName), achieved: desktop ? achievedNow.map(achievementName) : [] };
}

/** 새로 열린 캐릭터: 초상이 튀어나오는 카드 (글 한 줄로만 지나가지 않게) */
function unlockedCard(id: string): HTMLElement {
  const c = el("div", "unlock-card");
  const pic = faceImg(id, "unlock-face");
  if (pic) c.append(row([pic], "unlock-pic"));
  c.append(el("p", "unlock-new", `새로 열림: ${CHAR_NAME[id] ?? id}`));
  return c;
}

function row(children: HTMLElement[], cls = "row"): HTMLElement {
  const r = el("div", cls);
  for (const c of children) r.append(c);
  return r;
}

/** 게임 제목 (제목 화면·탭 이름). 12/4 "팝 셰퍼드" → "팡클럽". 바꿀 때는 여기와 web/index.html의 <title>·aria-label을 함께 바꾼다 */
const GAME_TITLE = "팡클럽";

/** 제목 글자: 글자마다 사탕색을 돌려 칠하고 조금씩 기울인다 (방울 아케이드 간판) */
function logoEl(text: string): HTMLElement {
  const h = el("h1", "logo");
  h.setAttribute("aria-label", text);
  const cols = ["#ff7ac3", "#ffe14d", "#7ee8ff", "#3ddc84", "#ff8f5a"];
  let k = 0;
  for (const ch of text) {
    const s = el("span", "", ch);
    if (ch.trim()) {
      s.style.color = cols[k % cols.length]!;
      s.style.setProperty("--tilt", `${k % 2 ? 4 : -4}deg`);
      s.style.setProperty("--d", `${k * 0.12}s`);
      k++;
    } else s.style.width = "0.3em";
    h.append(s);
  }
  return h;
}

/* ───────────────────────── 화면들 ───────────────────────── */

const dexUi: DexUi = {
  el,
  button,
  row,
  show,
  charName: (id) => CHAR_NAME[id] ?? CHARACTERS[id]?.name ?? id,
  starRow,
  charTitle: (text, crowned) => {
    const e = el("strong", "", text);
    if (crowned) e.append(crown());
    return e;
  },
  lockText: (id) => {
    const rule = UNLOCKS.characters[id];
    if (!rule) return "";
    const sorted = [...rule.any].sort((x, y) => conditionProgress(save, y) - conditionProgress(save, x));
    // 괄호로 감싸지 않는다: 영어로 옮길 때 " · "로 나눠 조각마다 옮긴다
    return [rule.text, ...sorted.map(conditionText)].join(" · ");
  },
  back: () => renderTitle(),
};
function openDex(): void {
  screen = "dex";
  if (dexHasNews(save)) {
    save = markDexViewed(save);
    writeSave(store, save);
  }
  renderDex(dexUi, save);
}

// 끝없는 밤의 캐릭터 선택 화면에서는 메뉴 배경을 밤 그림으로 바꾼다
let nightMenu = false;
/**
 * 개발용 단추(스테이지 시험·테스트 설정)를 보일지: 주소에 ?dev, 또는 설정 맨 아래의 '개발자 도구'를 켠 경우.
 * 데스크톱판은 --dev 인자나 POP_DEV 환경 변수로 켠다 (desktop/main.cjs가 ?dev로 넘긴다).
 */
const DEV_KEY = "pop-shepherd-dev";
const devByUrl = typeof location !== "undefined" && new URLSearchParams(location.search).has("dev");
let devTools = ((): boolean => {
  try {
    return devByUrl || localStorage.getItem(DEV_KEY) === "on";
  } catch {
    return devByUrl;
  }
})();
function setDevTools(on: boolean): void {
  devTools = on;
  try {
    localStorage.setItem(DEV_KEY, on ? "on" : "off");
  } catch {
    // 기억하지 못해도 지금은 적용된다
  }
}

/**
 * 제목 화면: 위에서부터 시작(가장 크게) → 다른 판 방식(끝없는 밤·하드) → 둘러보기(영구 강화·도감·설정).
 * 글은 지금 알아야 하는 한두 줄만. 조작은 설정 화면과 첫 판 안내, 기록은 도감의 기록 탭에 있다.
 */
function renderTitle(): void {
  nightMenu = false;
  screen = "title";
  g = null;
  const endlessOpen = isEndlessUnlocked(save);
  const hardOpen = isHardUnlocked(save);
  const locked = (label: string): HTMLButtonElement => {
    const b = button(`🔒 ${label}`, () => {}, "btn ghost");
    b.disabled = true;
    return b;
  };
  // 첫 판 전에는 시작과 설정만: 잠긴 단추 셋과 여는 조건, 빈 도감·강화는 한 판 뒤부터 보인다
  const fresh = save.runs === 0;
  const note = hardOpen && hardMode
    ? `HARD MODE · 방울 체력 ×${RULES.hard.enemyHpMul}, 받는 피해 ×${RULES.hard.contactMul}, 방울 속도 ×${RULES.hard.speedMul}, 코인 ×${RULES.hard.coinMul}`
    : !endlessOpen
      ? "🔒 끝없는 밤·오늘의 도전 · 15스테이지를 한 번 완주하면 열린다"
      : !hardOpen
        ? `🔒 하드 모드 · ${UNLOCKS.hard?.text ?? ""}하면 열린다`
        : isPranksUnlocked(save)
          ? "오늘의 장난은 캐릭터를 고를 때 켠다"
          : "";
  show(
    [
      el("p", "eyebrow", "색깔 방울 서바이벌"),
      logoEl(currentLang() === "en" ? translate(GAME_TITLE) : GAME_TITLE),
      el("p", "lede", "같은 색 방울 셋이 모이면 팡! 날리고, 모으고, 연쇄로 방울 나라의 밤을 버텨라."),
      ...goalLine(),
      row([button("시작", () => renderSelect(), "btn start")]),
      ...(fresh ? [] : [row([
        endlessOpen ? button("끝없는 밤", () => renderSelect(true), "btn ghost night") : locked("끝없는 밤"),
        hardOpen
          ? button(`하드 모드: ${hardMode ? "켜짐" : "꺼짐"}`, () => {
              setHardMode(!hardMode);
              renderTitle();
            }, "btn ghost hardmode")
          : locked("하드 모드"),
        isDailyUnlocked(save) ? button("오늘의 도전", () => renderDaily(), "btn ghost daily") : locked("오늘의 도전"),
        ...(isDailyUnlocked(save) ? [button("주간 도전", () => renderDaily(true), "btn ghost weekly")] : []),
      ], "row title-modes")]),
      ...(note && !fresh ? [el("p", "small", note)] : []),
      row([
        ...(fresh ? [] : [button("영구 강화", () => renderMeta(), "btn ghost toggle")]),
        // 꾸미기: 한 판이라도 한 뒤에 (첫 화면은 단순하게)
        // 처음 몇 판에는 잠긴 단추가 늘 뿐이라, 강화를 절반쯤 찍은 뒤부터 보인다
        ...(decorOpen(save) || upgradeCount(save) >= DECOR_UNLOCK / 2 ? [button("꾸미기", () => renderDecor(), "btn ghost toggle deco")] : []),
        ...(fresh ? [] : [button(`도감 ${percent(save)}%${dexHasNews(save) ? " · 새 항목" : ""}`, openDex, dexHasNews(save) ? "btn ghost toggle has-news" : "btn ghost toggle")]),
        button("설정", () => renderSettings(() => renderTitle()), "btn ghost toggle"),
        ...(desktop ? [button("종료", () => desktop.quit(), "btn ghost toggle")] : []),
      ]),
      ...(devTools ? [row([button("스테이지 시험", () => renderDevPick(), "btn ghost toggle"), button("테스트 설정", () => renderTestSave(), "btn ghost toggle")])] : []),
      ...refundNotice(),
      ...(saveBroken ? [el("p", "notice", "저장된 기록을 읽지 못해 새로 시작했거나 이전 저장을 썼다. 읽지 못한 원본은 따로 남겨 두었다.")] : []),
    ],
    "panel title",
  );
}

/** 방울 나라 꾸미기: 코인으로 메뉴 배경의 장식을 사고, 산 것은 켜고 끈다 */
function renderDecor(): void {
  screen = "meta";
  const open = decorOpen(save);
  const cards = DECOR.map((d) => {
    const owned = save.decor.owned.includes(d.id);
    const off = save.decor.off.includes(d.id);
    const short = !owned && (!open || save.coins < d.price);
    const b = button("", () => {
      const before = save;
      save = owned ? toggleDecor(save, d.id) : buyDecor(save, d.id);
      if (owned) sfx.toggle(off ? 1 : 0);
      else if (save !== before) sfx.buy();
      // 마지막 장식을 사는 순간의 업적
      const got = grant(save);
      save = got.save;
      if (desktop) for (const id of got.fresh) desktop.achieve(id);
      writeSave(store, save);
      renderDecor();
    }, owned ? (off ? "node decor" : "node decor done") : short ? "node decor short" : "node decor");
    // 못 사는 것도 꺼 두지 않는다: 패드·키보드로 둘러볼 수 있게 (눌러도 코인이 모자라면 그대로)
    if (short) b.setAttribute("aria-disabled", "true");
    b.dataset.decor = d.id;
    b.append(el("strong", "", d.name), el("span", "", d.desc), el("span", "price", owned ? (off ? "숨김 · 눌러서 보이기" : "놓는 중 · 눌러서 숨기기") : !open ? `${d.price} 코인 · 잠김` : short ? `${d.price} 코인 · ${d.price - save.coins} 모자람` : `${d.price} 코인`));
    return b;
  });
  show([
    el("p", "eyebrow sticky-coins", `코인 ${save.coins} · 장식 ${save.decor.owned.length}/${DECOR.length}`),
    el("h2", "", "방울 나라 꾸미기"),
    el("p", "small", "산 장식은 메뉴 배경에 놓인다. 게임의 힘은 달라지지 않는다."),
    ...(open ? [] : [el("p", "small", `강해지는 게 먼저: 영구 강화를 ${DECOR_UNLOCK}번 찍으면 살 수 있다 (지금 ${upgradeCount(save)}번)`)]),
    row(cards, "decor-grid"),
    row([button("처음으로", () => renderTitle(), "btn ghost")]),
  ], "panel meta decor-panel");
}

/** 해금 조건 하나의 진행 글: "최고 스테이지 3/5", "쿠션 팝 23/60" */
const STAT_LABEL: Record<string, string> = {
  reached: "클리어 스테이지",
  cushionPops: "쿠션 팝",
  threeCushions: "3쿠션 팝",
  bombPops: "터뜨린 색 폭탄",
  bigPops: "큰 팝",
  longChains: "긴 연쇄",
  cherries: "주운 체리",
  cleanStages: "안 맞고 넘긴 스테이지",
  poppedEnemies: "터뜨린 방울",
  maxChain: "연쇄",
  runs: "판",
  wins: "완주",
  evolved: "진화해 본 무기",
  winChars: "완주한 캐릭터",
  hardWins: "하드 완주",
  endlessBest: "끝없는 밤 스테이지",
  prankKinds: "해 본 장난",
  elites: "쓰러뜨린 엘리트",
  evolutions: "진화 횟수",
};
function conditionText(c: UnlockCondition): string {
  const v = Math.min(c.n, statValue(save, c.kind, c.stat, c.char));
  return `${c.char ? `${CHAR_NAME[c.char] ?? c.char} ` : ""}${c.kind === "best" && c.stat !== "runs" ? "최고 " : ""}${STAT_LABEL[c.stat] ?? c.stat} ${v}/${c.n}`;
}

const PRANK_KEY = "pop-shepherd-pranks";
/** 고른 장난 (다음에도 그대로) */
function chosenPranks(): PrankId[] {
  try {
    return validPranks(JSON.parse(localStorage.getItem(PRANK_KEY) ?? "[]") as unknown[]);
  } catch {
    return [];
  }
}
let prankOpen = false;

/** 선택 화면의 접힌 한 줄: 펼치면 규칙마다 켜고 끈다 */
function prankPicker(): HTMLElement {
  const box = el("div", "pranks");
  const draw = (focus = ""): void => {
    const on = chosenPranks();
    // 조각을 " · "로 잇고 여닫는 표시는 따로 붙인다 (영어는 조각마다 옮긴다)
    const head = button(["오늘의 장난", ...(on.length > 0 ? [`${on.length}개`, `코인 ×${prankCoinMul(on)}`] : ["없음"])].join(" · "), () => {
      prankOpen = !prankOpen;
      draw("head");
    }, "btn ghost toggle");
    head.setAttribute("aria-expanded", String(prankOpen));
    head.append(el("span", "", prankOpen ? " −" : " +"));
    const list = PRANK_IDS.map((id) => {
      const picked = on.includes(id);
      const b = button("", () => {
        const next = picked ? on.filter((x) => x !== id) : validPranks([...on, id]);
        try {
          localStorage.setItem(PRANK_KEY, JSON.stringify(next));
        } catch {
          // 기억하지 못하면 이번 화면에서만 바뀌지 않는다
        }
        sfx.toggle(picked ? 0 : 1);
        draw(id);
      }, picked ? "prank on" : "prank");
      b.setAttribute("aria-pressed", String(picked));
      b.dataset.prank = id;
      b.append(el("strong", "", `${picked ? "✔ " : ""}${PRANK_TEXT[id].name}`), el("span", "", PRANK_TEXT[id].desc), el("span", "bonus", `코인 +${Math.round(RULES.pranks.list[id].bonus * 100)}%`));
      return b;
    });
    box.replaceChildren(head, ...(prankOpen ? [row(list, "row prank-list")] : []));
    if (focus) (focus === "head" ? head : list.find((b) => b.dataset.prank === focus))?.focus();
  };
  draw();
  return box;
}

/** 솜씨 별 다섯 (채운 것은 밝게). 글꼴에 빈 별이 없어 같은 별을 흐리게 그린다 */
/** 새 옷은 솜씨 별 셋부터 */
function wearsSkin(id: string): boolean {
  return (save.skins?.includes(id) ?? false) && starCount(save, id) >= SHINE_STARS;
}
/** 캐릭터 그림 (새 옷이면 색을 돌려서) */
function face(id: string): HTMLImageElement | null {
  const p = portrait(id);
  if (!p) return null;
  const img = document.createElement("img");
  img.src = p.src;
  img.alt = "";
  img.style.filter = [p.filter, wearsSkin(id) ? skinFilter(id) : ""].filter(Boolean).join(" ");
  return img;
}
/** 이름 옆 왕관: 솜씨 별 다섯 (글꼴에 없는 글자라 모양으로 그린다) */
function crown(): HTMLElement {
  const c = el("i", "crown");
  c.setAttribute("aria-label", "별 다섯");
  return c;
}
/** 선택 카드 모서리의 옷 갈아입기 단추 (카드 단추와 겹치지 않게 옆에 둔다) */
function skinButton(id: string): HTMLElement {
  const on = wearsSkin(id);
  const b = button(on ? "기본 옷" : "새 옷", () => {
    const rest = (save.skins ?? []).filter((x) => x !== id);
    save = { ...save, skins: on ? rest : [...rest, id] };
    writeSave(store, save);
    renderSelect(selectEndless);
    // 다시 그려도 패드·키보드 초점은 같은 단추에 남는다
    overlay.querySelector<HTMLElement>(`[data-skin="${id}"]`)?.focus();
  }, "skin-btn");
  b.dataset.skin = id;
  return b;
}
/** 지금 선택 화면이 끝없는 밤용인가 (옷을 갈아입고 다시 그릴 때) */
let selectEndless = false;

function starRow(n: number): HTMLElement {
  const e = el("span", "stars");
  e.setAttribute("aria-label", `솜씨 별 ${n}/${FULL_STARS}`);
  for (let k = 0; k < FULL_STARS; k++) e.append(el("i", k < n ? "on" : "", "★"));
  return e;
}

/** 별마다 할 일 한 줄: 채운 것은 ✔, 여러 번 해야 하는 것은 진행도 */
/** 처음 세 판(완주 전)에는 선택 화면에 별 목표·잠긴 무기 줄을 빼서 글을 줄인다 */
const rookieSelect = (): boolean => save.runs < 3 && save.wins === 0;

function starLines(id: string): HTMLElement {
  const box = el("div", "star-list");
  for (const s of starsOf(save, id)) box.append(el("span", s.done ? "done" : "", `${s.done ? "✔" : "★"} ${s.text}${!s.done && s.goal !== undefined ? ` ${s.value}/${s.goal}` : ""}`));
  return box;
}

function renderSelect(endless = false): void {
  nightMenu = endless;
  screen = "select";
  selectEndless = endless;
  // 카드에는 이름·한 줄 성격·시작 무기만. 자세한 것은 초점(마우스)이 간 캐릭터 하나만 아래에 펼친다
  const detail = el("div", "char-detail");
  // 고를 캐릭터가 하나뿐이면 견줄 것이 없으니 수치와 무기 목록은 뺀다
  const firstPick = rookieSelect() && CHAR_ORDER.filter((id) => CHARACTERS[id] && isCharacterUnlocked(save, id)).length === 1;
  const showDetail = (id: string): void => {
    const ch = CHARACTERS[id]!;
    const s = ch.stats;
    const extra = statExtras(s);
    const rec = save.characters[id];
    const tp = treeProgress(save, id);
    const record = [...(rec ? [`${rec.runs}판 · 완주 ${rec.wins} · 최고 ${rec.bestStage}`] : []), ...(tp > 0 ? [`영구 강화 ${Math.round(tp * 100)}%`] : [])].join(" · ");
    detail.replaceChildren(
      el("p", "", `${CHAR_NAME[id] ?? id} · ${CHAR_BLURB[id] ?? ""}`),
      // 얻을 수 있는 무기 풀: 슬롯 4칸에 이 6종 중에서 고른다
      ...(ch.weaponPool && !firstPick ? [el("p", "pool", `무기 풀 · ${ch.weaponPool.filter((w) => w !== ch.startWeapon).map((w) => `${isWeaponUnlocked(save, w) ? "" : "🔒"}${weaponName(w)}`).join(" · ")}`)] : []),
      ...(firstPick ? [] : [el("p", "stats", [`체력 ${s.max_hp} · 방어 ${s.armor} · 속도 ${Math.round(s.move_speed * 100)}%`, ...(extra ? [extra] : [])].join(" · "))]),
      ...(record ? [el("p", "rec", record)] : []),
      ...(endless ? [el("p", "rec", `끝없는 밤 최고 ${rec?.endlessBest ?? 0}스테이지`)] : []),
      // 첫 판 전에는 별 목표를 접어 둔다 (처음 보는 화면에 글이 너무 많다)
      ...(rookieSelect() ? [] : [starLines(id)]),
    );
  };
  const all = CHAR_ORDER.filter((id) => CHARACTERS[id]);
  const makeCard = (id: string): HTMLElement => {
      const ch = CHARACTERS[id]!;
      const open = isCharacterUnlocked(save, id);
      const stars = open ? starCount(save, id) : 0;
      const b = button("", () => startRun(id, false, { endless }), open ? (stars >= FULL_STARS ? "char mastered" : "char") : "char locked");
      const pic = face(id);
      if (pic) {
        pic.className = "portrait";
        b.append(pic);
      }
      const own = el("span", "weapon", weaponName(ch.startWeapon));
      own.title = "시작 무기";
      const ownIcon = icon(ch.startWeapon);
      if (ownIcon) own.prepend(ownIcon);
      const name = el("strong", "", `${open ? "" : "🔒 "}${CHAR_NAME[id] ?? id}`);
      if (stars >= FULL_STARS) name.append(crown());
      b.append(name, own, el("span", "trait", CHAR_LINE[id] ?? ""));
      if (open) b.append(starRow(stars));
      if (open) {
        b.addEventListener("focus", () => showDetail(id));
        b.addEventListener("mouseenter", () => showDetail(id));
      } else {
        const rule = UNLOCKS.characters[id];
        b.disabled = true;
        b.setAttribute("aria-label", `${CHAR_NAME[id] ?? id}: 잠김. ${rule?.text ?? ""}`);
        if (rule) {
          b.append(el("span", "cond", `열리는 조건 · ${rule.text}`));
          // 가장 많이 채운 조건부터 보여 준다
          const sorted = [...rule.any].sort((x, y) => conditionProgress(save, y) - conditionProgress(save, x));
          b.append(el("span", "cond-progress", sorted.map(conditionText).join(" · ")));
        }
      }
      if (stars < SHINE_STARS) return b;
      const slot = el("div", "char-slot");
      slot.append(b, skinButton(id));
      return slot;
  };
  // 처음 세 판: 고를 수 있는 캐릭터를 크게 앞에, 잠긴 캐릭터는 그림자와 이름만 작게 (조건은 가장 가까운 하나만 아래 한 줄로)
  const cards = rookieSelect()
    ? [
        row(all.filter((id) => isCharacterUnlocked(save, id)).map(makeCard), "chars"),
        row(all.filter((id) => !isCharacterUnlocked(save, id)).map(makeCard), "chars hush"),
      ]
    : [row(all.map(makeCard), "chars")];
  const locked = CHAR_ORDER.filter((id) => CHARACTERS[id] && !isCharacterUnlocked(save, id)).length;
  // 잠긴 무기와 열리는 조건 (진행이 많은 조건부터)
  const lockedW = lockedWeapons(save).map((id) => {
    const rule = UNLOCKS.weapons![id]!;
    const sorted = [...rule.any].sort((x, y) => conditionProgress(save, y) - conditionProgress(save, x));
    return el("span", "small locked-weapon", `🔒 ${weaponName(id)} · ${rule.text} · ${sorted.map(conditionText).join(" · ")}`);
  });
  show([
    el("p", "eyebrow", endless ? "캐릭터 · 끝없는 밤" : hardMode && isHardUnlocked(save) ? "캐릭터 · HARD MODE" : "캐릭터"),
    el("h2", "", "누구로 터뜨릴까"),
    ...(rookieSelect() ? [] : goalLine()),
    ...(endless ? [el("p", "small", `스테이지가 짧게 지나가고 15스테이지 뒤에도 밤이 이어진다. ${ENDLESS.bossEvery}스테이지마다 대장이 더 세져 돌아온다. 쓰러질 때까지의 스테이지가 기록이다.`)] : []),
    ...(!endless && isPranksUnlocked(save) ? [prankPicker()] : []),
    ...cards,
    detail,
    ...(lockedW.length > 0 && !rookieSelect() ? [row(lockedW)] : []),
    ...(rookieSelect() ? nextUnlockLine() : []),
    ...(locked > 0 && !(rookieSelect() && nextUnlock(save)) ? [el("p", "small lock-note", !devTools ? "잠긴 캐릭터는 판 기록으로 열린다." : "잠긴 캐릭터는 판 기록으로 열린다. 스테이지 시험에서는 모든 캐릭터를 써 볼 수 있다 (기록에 남지 않음).")] : []),
    row([button("뒤로", () => renderTitle(), "btn ghost")]),
  ], rookieSelect() ? "panel select rookie" : "panel select");
  // 처음 초점은 장난 단추 같은 카드 밖에 갈 수 있다: 설명 줄이 비지 않게 첫 열린 캐릭터를 펼쳐 둔다
  const first = all.find((id) => isCharacterUnlocked(save, id));
  if (first && !detail.hasChildNodes()) showDetail(first);
}

/** 상점에서 산 품목의 글 (살 때의 이름·설명) */
const soldInfo = new WeakMap<ShopItem, { title: string; body: string; tag: string }>();

function renderShop(): void {
  if (!g || !shop || !run) return;
  const st = shop;
  refreshShop(g, st); // 상자·선택으로 무기 레벨이 바뀌었으면 옛 품목을 바꾼다
  const items = row(
    st.items.map((it, i) => {
      // 산 품목은 살 때의 글을 그대로 보여 준다. 산 뒤의 레벨로 다시 만들면 Lv6 → Lv7을 산 품목이 없는 Lv8을 찾다 오류가 나서 화면이 갱신되지 않았다
      const info = soldInfo.get(it) ?? (it.card.kind === "heal" ? { title: "체력 회복", body: `최대 체력의 ${Math.round(SHOP.healFrac * 100)}%`, tag: "회복" } : cardInfo(g!, it.card));
      const b = button("", () => {
        // Lv3 → Lv4 무기 강화는 갈래 선택 창을 거쳐 산다 (자동으로 정하지 않는다)
        if (needsBranch(g!, it.card)) return renderShopBranch(st, i);
        if (it.card.kind !== "vigor") soldInfo.set(it, info);
        buy(g!, st, i);
        sfx.buy();
        checkAchievements();
        renderShop();
      }, "card");
      b.disabled = it.sold || g!.player.gold < it.price;
      if (!it.sold && b.disabled) b.classList.add("short"); // 산 것과 달리 글은 읽히고 값만 붉게
      b.dataset.key = String(i + 1); // 숫자 키로 산다
      b.dataset.kind = it.card.kind;
      b.append(cardHead(cardIcon(it.card), info.tag), cardTitle(info.title), el("span", "", info.body), el("span", "price", it.sold ? "샀음" : `${it.price} 골드`));
      if (!it.sold) duoMark(g!, it.card, b);
      return b;
    }),
    "cards",
  );
  const rr = button(st.freeRerolls > 0 ? `새로고침 (무료 ${st.freeRerolls})` : `새로고침 ${SHOP.rerollCost} 골드`, () => {
    reroll(g!, st, SHOP.slots + run!.meta.specials.shopSlots);
    renderShop();
  }, "btn ghost");
  rr.disabled = st.freeRerolls <= 0 && g.player.gold < SHOP.rerollCost;
  const next = button(`스테이지 ${run.stageIndex + 2}로`, () => leaveShop());
  show([
    el("p", "eyebrow", `STAGE ${run.stageIndex + 1} CLEAR!`),
    el("h2", "", "정비 상점"),
    el("p", "lede", `골드 ${Math.floor(g.player.gold)} · 체력 ${Math.ceil(g.player.hp)}/${Math.round(g.player.maxHp)}`),
    // 첫 판에는 코인 셈 대신 골드가 무엇인지부터
    save.runs === 0 ? el("p", "small", "방울을 터뜨려 모은 골드로 산다. 남은 골드는 다음 정비로 이어진다") : el("p", "small", `남은 골드는 판이 끝나면 영구 강화 코인이 된다. 멀리 갈수록 비율이 오른다 (지금 끝나면 코인 +${runCoins(Math.min(run.stageIndex + 1, CAMPAIGN.length), 0, g.player.gold).fromGold})`),
    items,
    ...dareRow(),
    row([rr, next]),
  ], "panel shop");
  // 살 수 있는 것이 없으면 초점을 다음 단추로: 새로고침에 가 있어 모은 골드를 엉겁결에 썼다
  if (st.items.every((it) => it.sold || g!.player.gold < it.price)) next.focus({ preventScroll: true });
}

/**
 * 영구 강화가 캐릭터별로 바뀌며 돌려받은 코인 안내 (예전 세이브에서 한 번).
 * 보여 주면 세이브에서 지운다 (제목 화면이나 영구 강화 화면 중 먼저 뜬 곳에 한 번).
 */
function refundNotice(): HTMLElement[] {
  if (save.metaRefund <= 0) return [];
  const n = save.metaRefund;
  save = acknowledgeRefund(save);
  writeSave(store, save);
  return [el("p", "notice", `영구 강화가 캐릭터별 트리로 바뀌어, 쓴 코인 ${n}을 모두 돌려받았다. 캐릭터마다 다시 골라 보자.`)];
}

/** 지금 코인으로 바로 살 수 있는 노드 수 (결과 화면 버튼에 알려 준다) */
/** 결과 화면 한 줄: 가진 코인과, 지금 못 사는 강화 중 가장 싼 것까지 남은 코인 */
function nextUpgradeText(ch: string): string {
  const profile = profileOf(save, ch);
  const costs = nodesFor(ch)
    .filter((n) => isUnlocked(profile, n.id))
    .map((n) => costFor(save.meta, ch, n.id)?.cost ?? null)
    .filter((c): c is number => c !== null);
  const can = costs.filter((c) => c <= save.coins).length;
  const next = costs.filter((c) => c > save.coins).sort((a, b) => a - b)[0];
  if (can > 0) return `가진 코인 ${save.coins} · 지금 살 수 있는 강화 ${can}개`;
  return next !== undefined ? `가진 코인 ${save.coins} · 다음 강화까지 ${next - save.coins}코인` : `가진 코인 ${save.coins}`;
}

/**
 * 결과 화면 단추. 첫 단추에 초점이 간다: 살 수 있는 강화가 있으면 영구 강화, 없으면 같은 캐릭터로 바로 다시.
 * 새 캐릭터가 열렸으면 고르기를 다시보다 앞에 둔다. 시험 판은 다시 하기가 없다.
 */
function resultButtons(played: string, hard: boolean, dev: boolean, unlockedNew: boolean, endless = false, pranks: PrankId[] = []): HTMLElement {
  const can = affordable(played);
  const name = CHAR_NAME[played] ?? played;
  const meta = button(`${name} 영구 강화${can > 0 ? ` · ${can}개 살 수 있음` : ""}`, () => renderMeta(played));
  const again = button("같은 캐릭터로 바로 다시", () => startRun(played, false, { hard, endless, pranks }));
  const pick = button("캐릭터 고르기", () => renderSelect(endless));
  const rest = dev ? [pick] : unlockedNew ? [pick, again] : [again, pick];
  const order = can > 0 ? [meta, ...rest] : [rest[0]!, meta, ...rest.slice(1)];
  order.forEach((b, i) => (b.className = i === 0 ? "btn" : "btn ghost"));
  return row(order);
}

/** 판을 접고(지금까지의 코인·기록은 남는다) 같은 캐릭터·같은 난이도로 처음부터 */
function restartRun(): void {
  if (!run) return;
  if (run.daily) {
    const week = run.daily.week === true;
    finishRun(false);
    return startDaily(week);
  }
  const { character } = run;
  const hard = run.hard === true;
  const endless = run.endless === true;
  const pranks = run.pranks ?? [];
  const news = finishRun(false);
  startRun(character, false, { hard, endless, pranks });
  // 결과 화면을 건너뛰니 선물·새로 열림·업적은 다음 판에서 알린다
  if (news) toasts.push(...restartNotices(news));
}

/** 아직 잠긴 캐릭터 중 가장 가까이 온 것 한 줄 */
/** 제목·선택 화면의 '다음 목표' 한 줄 (goal.ts) */
function goalLine(): HTMLElement[] {
  const goal = nextGoal(save);
  if (!goal) return [];
  const name = goal.kind === "weekly" ? "" : (CHAR_NAME[goal.char] ?? goal.char);
  const text = goal.kind === "weekly" ? "다음 목표 · 이번 주 도전 도장" : goal.kind === "unlock" ? `다음 목표 · ${name} 열기: ${conditionText(goal.cond)}` : `다음 목표 · ${name} 별: ${goal.text}${goal.goal !== undefined ? ` ${goal.value}/${goal.goal}` : ""}`;
  return [el("p", "small goal-line", text)];
}

function nextUnlockLine(): HTMLElement[] {
  const near = nextUnlock(save);
  return near ? [el("p", "small", `다음에 열리는 캐릭터 · ${CHAR_NAME[near.id] ?? near.id}: ${conditionText(near.cond)}`)] : [];
}

function affordable(ch: string): number {
  const profile = profileOf(save, ch);
  return nodesFor(ch).filter((n) => {
    const c = costFor(save.meta, ch, n.id);
    return c !== null && isUnlocked(profile, n.id) && c.cost <= save.coins;
  }).length;
}

/** 영구 강화 화면에서 보고 있는 캐릭터 */
let metaChar = "";

/** 가진 코인 */
function coinPill(): HTMLElement {
  const c = el("strong", "coin-pill", `코인 ${save.coins}`);
  c.prepend(uiIcon("coin"));
  return c;
}

/** 지금까지 산 만큼의 효과: 설명의 수를 단계만큼 곱한다 ("+8%"를 3단계 사면 "+24%"). 수가 하나가 아니면 비운다 */
function boughtTotal(note: string, lv: number): string {
  const nums = note.replace(/\([^)]*\)/g, "").match(/[+−±-]\d+(?:\.\d+)?[%°]?/g) ?? [];
  if (lv < 1 || nums.length !== 1) return "";
  const m = /^(.)([\d.]+)(.*)$/.exec(nums[0]!)!;
  return `${m[1]}${Math.round(Number(m[2]) * lv * 100) / 100}${m[3]}`;
}

function renderMeta(characterId?: string): void {
  screen = "meta";
  const open = CHAR_ORDER.filter((id) => CHARACTERS[id] && isCharacterUnlocked(save, id));
  if (characterId && open.includes(characterId)) metaChar = characterId;
  if (!open.includes(metaChar)) metaChar = open[0] ?? "shepherd";
  const ch = metaChar;
  const profile = profileOf(save, ch);
  const chName = CHAR_NAME[ch] ?? ch;
  // 캐릭터 탭: 열린 캐릭터만 고를 수 있고, 탭마다 트리 진행률
  const tabs = row(
    CHAR_ORDER.filter((id) => CHARACTERS[id]).map((id) => {
      const isOpen = open.includes(id);
      const b = button("", () => renderMeta(id), id === ch ? "ctab on" : "ctab");
      b.setAttribute("aria-pressed", String(id === ch));
      b.disabled = !isOpen;
      const pic = faceImg(id, "cface");
      if (pic) b.append(pic);
      b.append(el("strong", "", CHAR_NAME[id] ?? id), el("span", "", isOpen ? `${Math.round(treeProgress(save, id) * 100)}%` : "잠김"));
      const bar = el("span", "tbar");
      bar.style.setProperty("--p", `${Math.round(treeProgress(save, id) * 100)}%`);
      b.append(bar);
      return b;
    }),
    "ctabs",
  );
  const branches: [string, string][] = [["own", `${chName} 전용`], ["survival", "생존"], ["power", "화력"], ["cue", "솜씨"], ["economy", "경제"]];
  const nodes = nodesFor(ch);
  const canBuy = (id: string): boolean => {
    const c = costFor(save.meta, ch, id);
    return c !== null && isUnlocked(profile, id) && c.cost <= save.coins;
  };
  const total = nodes.filter((n: MetaNode) => canBuy(n.id)).length;
  const openCosts = nodes.filter((n: MetaNode) => isUnlocked(profile, n.id)).map((n: MetaNode) => costFor(save.meta, ch, n.id)?.cost).filter((c): c is number => c !== undefined);
  const cheapest = openCosts.length > 0 ? Math.min(...openCosts) : null;
  const cols = row(
    branches.map(([key, label]) => {
      const col = el("div", key === "own" ? "branch own" : "branch");
      col.dataset.branch = key;
      const h3 = el("h3", "", label);
      const branchIcon = icon({ own: "own", survival: "vigor", power: "power", cue: "aim", economy: "gold" }[key] ?? "");
      if (branchIcon) h3.prepend(branchIcon);
      col.append(h3);
      // 이 가지에서 지금 살 수 있는 수: 칸이 늘어도 어느 줄을 볼지 바로 안다
      const buyable = nodes.filter((x: MetaNode) => x.branch === key && canBuy(x.id)).length;
      if (buyable > 0) {
        const pill = el("span", "can", String(buyable));
        pill.title = `지금 살 수 있는 강화 ${buyable}개`;
        h3.append(pill);
      }
      for (const n of nodes.filter((x: MetaNode) => x.branch === key)) {
        const lv = profile[n.id] ?? 0;
        const c = costFor(save.meta, ch, n.id);
        const unlocked = isUnlocked(profile, n.id);
        const b = button("", () => {
          save = spendOnMeta(save, ch, n.id);
          sfx.buy();
          writeSave(store, save);
          renderMeta(ch);
        }, "node");
        b.disabled = c === null || !unlocked || save.coins < c.cost;
        const head = el("div", "nhead");
        const ic = icon(NODE_ICON[n.id] ?? n.id);
        if (ic) head.append(ic);
        head.append(el("strong", "", n.name), el("span", "lv", `${lv}/${n.maxLevel}`));
        const pips = el("span", "pips");
        pips.style.setProperty("--n", String(n.maxLevel));
        for (let i = 0; i < n.maxLevel; i++) pips.append(el("i", i < lv ? "on" : ""));
        const note = el("span", "note", n.note);
        const total = boughtTotal(n.note, lv);
        b.append(head, pips, note);
        if (total && n.maxLevel > 1) note.append(el("b", "sum", `지금 ${total}`));
        // 잠긴 노드는 무엇을 사야 열리는지 보여 준다
        const need = Object.entries(n.requires ?? {})
          .filter(([r, rl]) => (profile[r] ?? 0) < rl)
          .map(([r, rl]) => `${META.nodes.find((x: MetaNode) => x.id === r)?.name ?? r} ${rl}`)
          .join(", ");
        const short = c !== null && unlocked && save.coins < c.cost;
        const foot = el("div", "nfoot");
        foot.append(el("span", "price", c === null ? "완료" : !unlocked ? `${need} 필요` : `${c.cost} 코인`));
        // 깎인 까닭(익힌 기술)은 위의 한 줄이 말한다. 모자랄 때는 얼마나 모자란지가 먼저다
        if (c !== null && unlocked && (short || c.shared)) foot.append(el("span", "off", short ? `${c.cost - save.coins} 모자람` : `−${Math.round((META.shareDiscount ?? 0) * 100)}%`));
        b.append(foot);
        if (c !== null && !unlocked) b.classList.add("shut");
        // 코인만 모자란 노드는 잠긴 노드와 다르게 보인다 (다음 판 목표)
        if (short) b.classList.add("short");
        if (canBuy(n.id)) b.classList.add("buy");
        if (c === null) b.classList.add("done");
        col.append(b);
      }
      return col;
    }),
    "tree",
  );
  show([
    row([el("h2", "", "영구 강화"), coinPill(), el("span", "small", "모든 캐릭터 공용"), el("strong", total > 0 ? "can-line" : "can-line none", total > 0 ? `지금 살 수 있는 강화 ${total}개` : cheapest !== null ? `다음 강화까지 ${cheapest - save.coins}코인` : "모두 익혔다")], "meta-head sticky-coins"),
    ...(save.runs > 0 && save.runs <= 3 ? [el("p", "notice", "노란 값이 지금 살 수 있는 강화다. 산 강화는 다음 판부터 붙는다.")] : []),
    ...refundNotice(),
    tabs,
    el("p", "small", `${chName} 트리 ${Math.round(treeProgress(save, ch) * 100)}% · 산 강화는 ${chName}에게만 붙는다. 다른 캐릭터가 이미 익힌 공통 강화는 ${Math.round((META.shareDiscount ?? 0) * 100)}% 싸다.`),
    cols,
    row([button(`${chName}로 시작`, () => startRun(ch)), button("캐릭터 고르기", () => renderSelect(), "btn ghost"), button("처음으로", () => renderTitle(), "btn ghost")]),
  ], "panel meta");
}

/**
 * 레벨업 창은 연쇄가 끝난 뒤에 띄운다 (11/26: 터지는 중에 갑자기 창이 떠서 놀랐다). 경험치가 차는 순간 "LEVEL UP!"과 바 반짝임은 바로 보이고,
 * 연쇄 인정 시간 중인 발사 적이 없고 마지막 팝 뒤 0.7초가 지나면 창을 띄운다. 길어져도 2초를 넘기지 않는다. 화면 전용 (시뮬은 그대로).
 * 보스 상자·클리어 뒤 선택지는 기다리지 않는다.
 */
const LEVEL_WAIT_MAX = 2;
const LEVEL_WAIT_QUIET = 0.7;
let levelWait: number | null = null;
let lastPopAt = -9;
function waitingForChain(game: Game): boolean {
  const ch = game.choices[0];
  if (!ch || ch.kind !== "levelup" || game.phase !== "play") return false;
  if (levelWait === null) {
    levelWait = game.time;
    fx.push({ kind: "text", x: game.player.x, y: game.player.y - 60, t: 0, life: 1.6, color: "#7ee8ff", text: "LEVEL UP!", size: 1.5 });
    // 레벨업 별: 머리 위로 별 여덟 개가 퍼진다
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      fx.push({ kind: "star", x: game.player.x, y: game.player.y, t: 0, life: 0.8, color: k % 2 ? "#ffe14d" : "#7ee8ff", radius: 9, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130 - 30 });
    }
    sfx.levelUp();
    if (hudRefs) {
      hudRefs.lv.root.classList.remove("flash");
      void hudRefs.lv.root.offsetWidth;
      hudRefs.lv.root.classList.add("flash");
    }
  }
  if (game.time - levelWait >= LEVEL_WAIT_MAX) return false;
  const chaining = game.enemies.some((e) => !e.dead && e.state === "launched" && e.chainT > 0);
  return chaining || game.time - lastPopAt < LEVEL_WAIT_QUIET;
}

/** 생존형 스테이지 끝 카운트다운 (남은 5초부터 큰 숫자 5·4·3·2·1, 보스·엘리트형은 해당 없음) */
const COUNTDOWN_FROM = 5;
let lastCount = 0;
/** 배너 부제의 줄 수 (그릴 때 정해진다) */
let bannerLines = 1;
/**
 * 화면 위쪽에 함께 뜨는 글의 자리를 위에서 아래로 나눈다: HUD(스테이지·시계·보스 체력) → 연쇄 총합 → 배너.
 * 세로 화면처럼 HUD와 배너 사이가 좁으면 연쇄 총합은 배너 아래로 간다. 판 위의 글(CHAIN 등)은 이 띠들을 비켜 뜬다.
 */
function topZones(scale: number): { bannerY: number; summaryY: number; all: [number, number][] } {
  const hudEnd = hudTop * (canvas.width / innerWidth) + 6 * scale;
  const tall = canvas.height > canvas.width;
  // 끝 카운트다운 숫자(위쪽)가 떠 있으면 배너는 그 아래로
  const bannerY = Math.max(hudEnd + 54 * scale, canvas.height * (tall ? 0.16 : lastCount > 0 ? 0.42 : 0.3));
  const band: [number, number] | null = banner && screen === "play" ? [bannerY - 50 * scale, bannerY + (16 + bannerLines * 30) * scale] : null;
  const half = (chainSummary?.big ? 26 : 21) * scale;
  let summaryY = Math.max(hudEnd + half, canvas.height * 0.14);
  if (band && summaryY + half > band[0]) summaryY = band[1] + half + 4 * scale;
  const all: [number, number][] = [[-1e9, hudEnd]];
  if (chainSummary) all.push([summaryY - half, summaryY + half]);
  if (band) all.push(band);
  return { bannerY, summaryY, all: all.sort((a, b) => a[0] - b[0]) };
}

function drawCountdown(game: Game, scale: number): void {
  const st = game.stage;
  const left = st ? st.duration - game.time : Infinity;
  if (!st || (st.clear ?? "survive") !== "survive" || game.phase !== "play" || screen !== "play" || left <= 0 || left > COUNTDOWN_FROM) {
    lastCount = 0;
    return;
  }
  const n = Math.ceil(left);
  // 그 숫자가 나온 지 얼마나 됐나 (0 → 1): 처음에 크게 떠서 작아진다
  const p = 1 - (left - (n - 1));
  if (n !== lastCount) {
    lastCount = n;
    sfx.tick(n === 1);
  }
  const k = 1 + 0.55 * (1 - p) * (1 - p);
  // 가운데가 아니라 위쪽에: 플레이어와 첫 공격 예고를 가리지 않게
  const cy = canvas.height * (canvas.height > canvas.width ? 0.2 : 0.24);
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.globalAlpha = 0.55 + 0.4 * (1 - p);
  ctx.font = `${Math.round(120 * scale * k)}px Jua, "Gowun Dodum", sans-serif`;
  ctx.lineWidth = 8 * scale;
  ctx.lineWidth = 14 * scale;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(23,15,58,0.9)";
  ctx.strokeText(String(n), canvas.width / 2, cy);
  ctx.fillStyle = n <= 2 ? "#ff7ac3" : "#ffe14d";
  ctx.fillText(String(n), canvas.width / 2, cy);
  ctx.restore();
}

function renderChoice(): void {
  if (!g) return;
  validateFrontChoice(g);
  const ch = g.choices[0];
  if (!ch) return;
  choiceShown = true;
  sfx.levelUp();
  const pick = (i: number): void => {
    const c = ch.cards[i]!;
    if (needsBranch(g!, c)) return renderBranch(i);
    resolveChoice(g!, i);
    choiceFx();
    choiceShown = false;
    finishChoice();
  };
  const cards = row(
    ch.cards.map((c, i) => {
      const info = cardInfo(g!, c);
      // 반짝 카드는 금색 테, 한계 돌파는 하늘색 테로 구별한다 (보통 카드와 똑같이 보였다)
      const b = button("", () => pick(i), c.kind === "boon" || c.kind === "burst" ? "card card-boon" : c.kind === "surge" ? "card card-surge" : "card");
      b.dataset.key = String(i + 1);
      b.dataset.kind = c.kind;
      b.append(cardHead(cardIcon(c), `${i + 1} · ${info.tag}`), cardTitle(info.title), el("span", "", info.body));
      duoMark(g!, c, b);
      return b;
    }),
    "cards",
  );
  // 한꺼번에 오른 레벨업이 몇 번 더 남았는지 (보스 경험치 등)
  let more = 0;
  while (ch.kind === "levelup" && g.stats.xp >= xpTotalFor(g.player.level + 1 + more)) more++;
  show([el("p", "eyebrow", ch.kind === "chest" ? "보물 상자" : `LEVEL UP · Lv${ch.level}${more > 0 ? ` · 레벨업 ${more}번 더` : ""}`), el("h2", "", ch.kind === "chest" ? "상자에서 하나" : "하나를 고른다"), cards]);
}

/** 상점에서 Lv4가 되는 무기를 살 때의 갈래 선택 */
function renderShopBranch(st: ShopState, i: number): void {
  const c = st.items[i]!.card;
  branchScreen(c, (b) => {
    st.items[i]!.card = { ...c, branch: b } as Card;
    soldInfo.set(st.items[i]!, cardInfo(g!, st.items[i]!.card));
    buy(g!, st, i);
    checkAchievements();
    renderShop();
  }, () => renderShop());
}

/** 선택을 하나 고른 뒤: 상자에서 남은 창이 더 있으면 이어서, 없으면 상자 화면으로 돌아가거나 오버레이를 닫는다 */
function finishChoice(): void {
  if (afterChoice) {
    if (g && g.choices.length > 0) return renderChoice();
    const back = afterChoice;
    afterChoice = null;
    return back();
  }
  hideOverlay();
}

function renderBranch(i: number): void {
  if (!g) return;
  const c = g.choices[0]!.cards[i]!;
  branchScreen(c, (b) => {
    resolveChoice(g!, i, b);
    choiceFx();
    choiceShown = false;
    finishChoice();
  });
}

function branchScreen(c: Card, onPick: (b: "A" | "B") => void, onBack?: () => void): void {
  if (!g) return;
  if (c.kind !== "weaponUp") return;
  const w = g.weapons.find((x) => x.def.id === c.id)!;
  const opts = (["A", "B"] as const).map((b, k) => {
    const lv4 = weaponLevel(w.def, 4, b);
    const lv7 = weaponLevel(w.def, MAX_LEVEL, b);
    const btn = button("", () => onPick(b), "card");
    btn.dataset.key = String(k + 1);
    btn.append(cardHead(icon(w.def.id), `${k + 1} · 갈래 ${b}`), el("strong", "", lv4.note.split(":")[0] ?? b), el("span", "", lv4.note), el("span", "small", `Lv7 ${lv7.note}`));
    return btn;
  });
  show([el("p", "eyebrow", `${weaponName(w.def.id)} Lv4`), el("h2", "", "갈래를 고른다"), row(opts, "cards"), el("p", "small", "진화해도 고른 갈래의 Lv7 효과는 남는다."), ...(onBack ? [row([button("취소", onBack, "btn ghost")])] : [])]);
}

const SURGE_NAMES = { knock_power: "미는 힘", area: "무기 범위", chain_radius: "연쇄 범위", move_speed: "이동 속도" } as const;

/** 방금 고른 레벨업 카드의 연출 (이벤트는 다음 틱 시작에 지워지므로 여기서 바로 읽는다) */
function choiceFx(): void {
  if (!g) return;
  // 카드를 고르면 레벨이 오른 것과 진화를 여기서 확인한다 (그 사건은 다음 틱에 지워진다)
  checkAchievements();
  const e = g.events[g.events.length - 1];
  if (e?.type === "level-up") levelUpFx(g, e.level);
}

function renderPause(): void {
  paused = true;
  // 지금 빌드: 폰에서는 HUD의 무기 목록을 짧게 줄였으므로 갈래와 패시브는 여기서 본다
  const build: HTMLElement[] = [];
  if (g) {
    const game = g;
    const combos = activeCombos(game.weapons.map((w) => w.def.id));
    const surges = (Object.entries(game.player.surge) as [keyof typeof SURGE_NAMES, number][]).filter(([, n]) => (n ?? 0) > 0);
    const extra: HTMLElement[] = [
      ...combos.map((c) => chip(pairIcon(c.weapons), c.name, c.desc, "duo")),
      ...(forkNow() ? [chip(icon(`fork_${forkNow()!}`), FORK_NAME[forkNow()!], `${forkNow() === "crowd" ? "방울이 더 자주 몰려오고 골드를 더 번다" : "최대 체력이 줄었다"} · ${run!.fork!.until - run!.stageIndex}스테이지 남음`, `fork ${forkNow()!}`)] : []),
      ...(game.player.boons ?? []).map((id) => chip(icon("boon"), cardInfo(game, { kind: "boon", id }).title, "이번 스테이지", "boon")),
      ...surges.map(([k, n]) => chip(icon("surge"), SURGE_NAMES[k], `×${n}`, "surge")),
      ...(run?.pranks ?? []).map((id) => chip(icon("prank"), PRANK_TEXT[id].name, "장난", "prank-on")),
      ...(stageNews ? [chip(uiIcon("lang"), stageNews.name, stageNews.text, "news")] : []),
    ];
    const left = [
      group(icon("power"), "무기", game.weapons.map((w) => chip(icon(w.def.id, w.level.lv === "evo"), weaponName(w.def.id), [w.level.branch ? branchName(w.def.id, w.level.branch) : "", lvText(w.level.lv)].filter(Boolean).join(" · "), w.level.lv === "evo" ? "evo" : "")), "weapons-now"),
      ...(Object.keys(game.player.passives).length > 0 ? [group(icon("vigor"), "패시브", Object.entries(game.player.passives).map(([id, lv]) => chip(icon(id), PASSIVES[id]?.name ?? id, `Lv${lv}`)))] : []),
      ...(extra.length > 0 ? [group(icon("boon"), "덤", extra, "extras")] : []),
    ];
    build.push(
      ...left,
      keyTable(),
    );
  }
  const title = el("div", "pause-head");
  const pic = run ? faceImg(run.character, "pause-face") : null;
  const words = el("div", "");
  words.append(
    el("p", "eyebrow", run ? `일시정지 · ${run.daily ? `${challengeName(run.daily)} · ` : ""}${run.hard ? "HARD · " : ""}${run.endless ? "끝없는 밤 · " : ""}${run.pranks?.length ? `장난 ${run.pranks.length}개 · ` : ""}STAGE ${run.stageIndex + 1}` : "일시정지"),
    el("h2", "", "PAUSE"),
    ...(run ? [el("p", "small", `${CHAR_NAME[run.character] ?? run.character} · ${CHAR_LINE[run.character] ?? ""}`)] : []),
  );
  if (pic) title.append(pic);
  title.append(words);
  // 이번 판 기록: 지금 스테이지 몫까지 (스테이지를 넘긴 것은 run에 더해져 있다)
  if (run && g) {
    const now = stageClosed ? 0 : 1;
    title.append(row([
      stat("bubble", "터뜨린 방울", run.popped + now * g.stats.poppedEnemies),
      stat("chain", "가장 긴 연쇄", Math.max(run.bestChain, g.stats.maxChain)),
      stat("bank", "쿠션 팝", run.cushionPops + now * g.stats.cushionPops),
    ], "stat-row"));
  }
  show([
    title,
    ...build,
    row([button("계속", () => resume()), button("설정", () => renderSettings(() => renderPause()), "btn ghost"), ...(run && !run.dev ? [button("접고 다시 하기", () => restartRun(), "btn ghost")] : []), button("포기하고 결과로", () => finishRun(false), "btn ghost")]),
  ], "panel pause");
}

/* ───────── 설정: 볼륨·UI 크기·전체 화면 ───────── */
const UI_KEY = "pop-shepherd-ui-scale";
/** 0이면 화면 높이에 맞춰 자동 */
let uiPref = (() => {
  try {
    return Number(localStorage.getItem(UI_KEY) ?? "0") || 0;
  } catch {
    return 0;
  }
})();
const UI_STEPS = [0, 1, 1.25, 1.5, 1.75, 2];
const SHAKE_KEY = "pop-shepherd-shake";
let shakeOn = (() => {
  try {
    return localStorage.getItem(SHAKE_KEY) !== "off";
  } catch {
    return true;
  }
})();
const AIM_KEY = "pop-shepherd-aim";
const AIM_LABEL: Record<AimMode, string> = { off: "꺼짐", soft: "약하게", auto: "자동" };
let aimMode: AimMode = (() => {
  try {
    const v = localStorage.getItem(AIM_KEY) as AimMode;
    return AIM_MODES.includes(v) ? v : "off";
  } catch {
    return "off";
  }
})();
const CVD_KEY = "pop-shepherd-color-assist";
let colorAssist = (() => {
  try {
    return localStorage.getItem(CVD_KEY) === "on";
  } catch {
    return false;
  }
})();
setColorAssist(colorAssist);
installUiIcons();
function applyUiScale(): void {
  const auto0 = Math.max(1, Math.min(2.2, innerHeight / 900));
  document.documentElement.style.setProperty("--ui", (uiPref > 0 ? uiPref : auto0).toFixed(3));
}
// 데스크톱판은 창 전체 화면 하나만 쓴다 (F11·Alt+Enter·설정 버튼이 같은 상태를 본다)
function fullscreenOn(): boolean {
  return desktop ? desktop.isFullscreen() : !!document.fullscreenElement;
}
function toggleFullscreen(): void {
  if (desktop) desktop.toggleFullscreen();
  else if (document.fullscreenElement) void document.exitFullscreen();
  else void document.documentElement.requestFullscreen().catch(() => {});
}
function renderKeys(back: () => void): void {
  const again = (): void => renderKeys(back);
  show([
    el("p", "eyebrow", "KEYS"),
    el("h2", "", "키 설정"),
    el("p", "small", rebinding ? "바꿀 키를 누른다 (Esc: 그만두기). 다른 동작이 쓰는 키면 서로 맞바뀐다." : "바꿀 동작을 고른 뒤 새 키를 누른다. 방향키 이동, 마우스 조준·던지기, Esc 일시정지, 숫자 키 카드 고르기는 그대로다."),
    row(ACTIONS.map((a) => {
      const waiting = rebinding?.action === a.id;
      const b = button(waiting ? "키를 누르세요…" : keyLabel(binds[a.id]), () => {
        rebinding = { action: a.id, done: again };
        again();
      }, `btn ghost toggle${waiting ? " waiting" : ""}`);
      b.setAttribute("aria-label", `${a.name}: ${keyLabel(binds[a.id])}. 눌러서 바꾸기`);
      return row([el("span", "set-label", a.name), row([b], "set-ctl")], "row set-row");
    }), "set-grid"),
    row([
      button("기본값으로", () => {
        for (const a of ACTIONS) binds[a.id] = a.def;
        saveBinds();
        again();
      }, "btn ghost"),
      button("뒤로", () => {
        rebinding = null;
        back();
      }),
    ]),
  ], "panel settings");
}

/** 설정 화면을 다시 그리는 함수 (창 전체 화면이 F11로 바뀌면 글자를 맞춘다) */
let settingsAgain: (() => void) | null = null;
/** 언어 줄의 이름은 어느 언어에서나 알아보게 둘 다 적고 옮기지 않는다 */
function languageLabel(): HTMLElement {
  const s = el("span", "set-label", "언어 · Language");
  s.dataset.noTranslate = "";
  return s;
}

/** 가져오기 전의 세이브 (되돌리기용) */
const BEFORE_KEY = `${SAVE_KEY}-before-import`;
function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** 세이브를 바꾼다. 다시 켜지 않고 그 자리에서 (다시 켜면 방금 쓴 저장이 빠지는 때가 있었다) */
function replaceSave(next: SaveData): void {
  try {
    localStorage.setItem(BEFORE_KEY, serializeSave(save));
  } catch {
    // 남길 수 없어도 바꾸기는 한다
  }
  save = next;
  writeSave(store, save);
  setLang(save.lang ?? defaultLang(navigator.language));
  renderTitle();
}

/** 세이브 내보내기·가져오기 (설정). 패드는 단추로, 글 붙여넣기는 마우스·키보드로 */
function renderSaveData(back: () => void, note = "", text = serializeSave(save), pending: SaveData | null = null): void {
  screen = "meta";
  const again = (n: string, t = area.value, p: SaveData | null = null): void => renderSaveData(back, n, t, p);
  const area = document.createElement("textarea");
  area.className = "field";
  area.rows = 4;
  area.value = text;
  area.setAttribute("aria-label", "세이브 글");
  area.addEventListener("keydown", (e) => e.stopPropagation());
  const read = (): void => {
    const r = parseSave(area.value);
    if (!r.ok) again("읽을 수 없는 세이브다. 지금 세이브는 그대로다.");
    else again("", area.value, r.save);
  };
  const file = document.createElement("input");
  file.type = "file";
  file.accept = ".json,application/json";
  file.hidden = true;
  file.addEventListener("change", () => {
    void file.files?.[0]?.text().then((t) => {
      area.value = t;
      read();
    });
  });
  const before = stored(BEFORE_KEY);
  const broken = stored(BROKEN_KEY);
  const summary = (title: string, s: SaveData, cls = ""): HTMLElement => {
    const c = el("div", `save-card ${cls}`.trim());
    c.append(el("strong", "", title), row([stat("flag", "판", s.runs), stat("trophy", "완주", s.wins), stat("coin", "코인", s.coins)], "stat-row"));
    return c;
  };
  show([
    el("p", "eyebrow", "설정"),
    el("h2", "", "세이브"),
    el("p", "small", "다른 기기로 옮기거나 따로 남겨 둘 때. 아래 글이 지금 세이브다."),
    ...(note ? [el("p", "notice", note)] : []),
    area,
    row([
      button("복사", () => {
        area.select();
        void navigator.clipboard?.writeText(area.value).catch(() => {});
        again("복사했다 (안 되면 글 상자를 길게 눌러 복사)");
      }, "btn ghost"),
      button("파일로 저장", () => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([serializeSave(save)], { type: "application/json" }));
        a.download = "pangclub-save.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        // 막힌 곳(웹 미리보기 등)에서는 아무 일도 안 일어날 수 있어 복사 길을 함께 알린다
        again("파일 저장을 시작했다. 안 되면 '복사'로 글을 남기자");
      }, "btn ghost"),
      button("파일 불러오기", () => file.click(), "btn ghost"),
      button("붙여넣은 글 읽기", read, "btn ghost"),
    ]),
    file,
    ...(pending
      ? [
          row([summary("지금", save), summary("가져올 것", pending, "next")], "save-pair"),
          row([button("이 세이브로 바꾸기", () => replaceSave(pending)), button("그만두기", () => renderSaveData(back), "btn ghost")]),
        ]
      : []),
    ...(before || broken
      ? [row([
          ...(before ? [button("가져오기 전 세이브 보기", () => again("가져오기 전 세이브다. 되돌리려면 '붙여넣은 글 읽기'", before), "btn ghost")] : []),
          ...(broken ? [button("읽지 못한 원본 보기", () => again("읽지 못했던 원본이다. 따로 저장해 두자", broken), "btn ghost")] : []),
        ])]
      : []),
    row([button("뒤로", back, pending ? "btn ghost" : "btn")]),
  ], "panel savedata");
}

/** 조작 안내 (설정·일시정지). 키를 바꿨으면 바꾼 키로 */
function keyHint(): string {
  return COARSE
    ? "이동 누르고 끌기 · 던지기 톡 · 공 바꾸기 '바꾸기' 버튼 · 입바람 '후!' 버튼"
    : `이동 ${keyLabel(binds.up)}${keyLabel(binds.left)}${keyLabel(binds.down)}${keyLabel(binds.right)}/방향키 · 조준 마우스 · 던지기 클릭/${keyLabel(binds.throw)} · 공 바꾸기 오른쪽 클릭/${keyLabel(binds.swap)} · 입바람 ${keyLabel(binds.whistle)} · 일시정지 Esc · 카드 1/2/3`;
}
/** 조작표 (설정·일시정지): 동작마다 키보드와 게임패드를 위아래로. 손가락으로 할 때는 글 한 줄이 더 짧다 */
function keyTable(): HTMLElement {
  if (COARSE) {
    const box = el("div", "");
    box.append(el("p", "small keys", keyHint()));
    return box;
  }
  const k = (a: Action): string => keyLabel(binds[a]);
  const cols: [string, string, string][] = [
    ["이동", `${k("up")}${k("left")}${k("down")}${k("right")} · 방향키`, "왼쪽 스틱"],
    ["조준", "마우스", "오른쪽 스틱"],
    ["던지기", `클릭 · ${k("throw")}`, "RT · A"],
    ["공 바꾸기", `오른쪽 클릭 · ${k("swap")}`, "LB · X"],
    ["입바람", k("whistle"), "RB · B"],
    ["일시정지", "Esc", "Start"],
    ["카드 고르기", "1 · 2 · 3", "방향 패드 · A"],
  ];
  const box = el("div", "keytable");
  const col = (head: HTMLElement, a: HTMLElement, b: HTMLElement): void => {
    const c = el("div", "keycol");
    c.append(head, a, b);
    box.append(c);
  };
  col(el("span", ""), uiIcon("key"), uiIcon("pad"));
  for (const [name, key, pad] of cols) col(el("span", "", name), el("kbd", "", key), el("kbd", "pad", pad));
  return box;
}

function renderSettings(back: () => void): void {
  const again = (): void => renderSettings(back);
  settingsAgain = again;
  /** 설정 한 줄: 그림 · 이름 · 단추 */
  const line = (ic: UiIcon, label: string | HTMLElement, ...controls: HTMLElement[]): HTMLElement =>
    row([uiIcon(ic), typeof label === "string" ? el("span", "set-label", label) : label, row(controls, "set-ctl")], "row set-row");
  const volRow = (label: string, kind: "sfx" | "music"): HTMLElement => {
    const v = Math.round(getVolume(kind) * 10);
    const minus = button("−", () => {
      setVolume(kind, (v - 1) / 10);
      if (kind === "sfx") sfx.stick();
      again();
    }, "btn ghost toggle");
    const plus = button("+", () => {
      setVolume(kind, (v + 1) / 10);
      if (kind === "sfx") sfx.stick();
      again();
    }, "btn ghost toggle");
    minus.setAttribute("aria-label", `${label} 줄이기`);
    plus.setAttribute("aria-label", `${label} 키우기`);
    minus.disabled = v <= 0;
    plus.disabled = v >= 10;
    const gauge = el("span", "set-value");
    gauge.setAttribute("role", "img");
    gauge.setAttribute("aria-label", `${v}/10`);
    for (let i = 0; i < 10; i++) gauge.append(el("i", i < v ? "on" : ""));
    return line(kind, label, minus, gauge, plus);
  };
  show([
    el("p", "eyebrow", "SETTINGS"),
    el("h2", "", "설정"),
    row([
    line("lang", languageLabel(),
      button(LANG_LABEL[currentLang()], () => {
        const next = LANGS[(LANGS.indexOf(currentLang()) + 1) % LANGS.length]!;
        save = { ...save, lang: next };
        writeSave(store, save);
        setLang(next);
        again();
      }, "btn ghost toggle"),
    ),
    volRow("효과음", "sfx"),
    volRow("음악", "music"),
    line("sound", "소리",
      button(`${isMuted() ? "꺼짐" : "켜짐"} (${keyLabel(binds.mute)})`, () => {
        setMuted(!isMuted());
        again();
      }, "btn ghost toggle"),
    ),
    line("size", "글자·메뉴 크기",
      button(uiPref > 0 ? `${Math.round(uiPref * 100)}%` : "자동", () => {
        uiPref = UI_STEPS[(UI_STEPS.indexOf(uiPref) + 1) % UI_STEPS.length] ?? 0;
        try {
          localStorage.setItem(UI_KEY, String(uiPref));
        } catch {
          // 기억하지 못해도 지금은 적용된다
        }
        applyUiScale();
        again();
      }, "btn ghost toggle"),
    ),
    line("color", "색약 보조 색",
      button(colorAssist ? "켜짐" : "꺼짐", () => {
        colorAssist = !colorAssist;
        try {
          localStorage.setItem(CVD_KEY, colorAssist ? "on" : "off");
        } catch {
          // 기억하지 못해도 지금은 적용된다
        }
        setColorAssist(colorAssist);
        again();
      }, "btn ghost toggle"),
    ),
    line("full", el("span", "set-label fullscreen-label", "전체 화면"),
      button(fullscreenOn() ? "켜짐 (Alt+Enter)" : "꺼짐 (Alt+Enter)", () => {
        toggleFullscreen();
        // 데스크톱판은 창이 바뀐 뒤 onFullscreen이 다시 그린다
        if (!desktop) setTimeout(again, 150);
      }, "btn ghost toggle"),
    ),
    line("fx", "효과 줄이기",
      button(`${FX_LABEL[fxMode]}${fxMode === "auto" && quality.autoLow ? " (지금 줄임)" : ""}`, () => {
        setFxMode(FX_MODES[(FX_MODES.indexOf(fxMode) + 1) % FX_MODES.length]!);
        again();
      }, "btn ghost toggle"),
    ),
    line("shake", "화면 흔들림",
      button(shakeOn ? "켜짐" : "꺼짐", () => {
        shakeOn = !shakeOn;
        try {
          localStorage.setItem(SHAKE_KEY, shakeOn ? "on" : "off");
        } catch {
          // 기억하지 못해도 지금은 적용된다
        }
        again();
      }, "btn ghost toggle"),
    ),
    line("guide", "조작 안내",
      button(hintsLeft() >= 3 && save.guides?.length === 0 ? "다음 판에 나온다" : "다시 보기", () => {
        // 캐릭터별 첫 판 길잡이도 함께 다시 나온다
        save = { ...save, guides: [] };
        writeSave(store, save);
        try {
          localStorage.removeItem(HINT_KEY);
        } catch {
          // 저장소를 못 쓰면 안내는 늘 나온다
        }
        again();
      }, "btn ghost toggle"),
    ),
    line("aim", "조준 도움",
      button(AIM_LABEL[aimMode], () => {
        aimMode = AIM_MODES[(AIM_MODES.indexOf(aimMode) + 1) % AIM_MODES.length]!;
        try {
          localStorage.setItem(AIM_KEY, aimMode);
        } catch {
          // 기억하지 못해도 지금은 적용된다
        }
        again();
      }, "btn ghost toggle aim-mode"),
    ),
    line("key", "키보드", button("키 설정", () => renderKeys(again), "btn ghost toggle")),
    // 판 중(일시정지)에는 세이브를 바꾸지 않는다
    ...(paused ? [] : [line("save", "세이브", button("내보내기 · 가져오기", () => renderSaveData(again), "btn ghost toggle"))]),
    ], "set-grid"),
    keyTable(),
    row([button("뒤로", back)]),
    // 개발용 (세이브를 바꾸는 화면이 있다): 웹판에서만, 맨 아래 작게
    ...(desktop ? [] : [row([button(`개발자 도구: ${devTools ? "켜짐" : "꺼짐"}`, () => {
      setDevTools(!devTools);
      again();
    }, "btn ghost mini dev-toggle")])]),
  ], "panel settings");
}

function resume(): void {
  paused = false;
  hideOverlay();
  if (g && g.choices.length > 0) renderChoice();
}

/* ───────────────────────── 입력 ───────────────────────── */

const keys = new Set<string>();
/* ───────── 키 설정: 동작마다 키 하나 (방향키는 늘 이동으로도 쓴다) ───────── */
type Action = "up" | "down" | "left" | "right" | "throw" | "swap" | "whistle" | "mute";
const ACTIONS: { id: Action; name: string; def: string }[] = [
  { id: "up", name: "위로", def: "KeyW" },
  { id: "down", name: "아래로", def: "KeyS" },
  { id: "left", name: "왼쪽", def: "KeyA" },
  { id: "right", name: "오른쪽", def: "KeyD" },
  { id: "throw", name: "던지기", def: "KeyF" },
  { id: "swap", name: "공 바꾸기", def: "KeyQ" },
  { id: "whistle", name: "입바람", def: "Space" },
  { id: "mute", name: "소리 끄기", def: "KeyM" },
];
const BIND_KEY = "pop-shepherd-keys";
/** 바꿀 수 없는 키: 일시정지·카드 고르기·확인에 쓴다 */
const RESERVED = /^(Escape|Enter|Tab|F\d+|Digit\d|Numpad\d|NumpadEnter|Arrow.*|Meta.*|Alt.*|Control.*)$/;
const binds: Record<Action, string> = (() => {
  const out = Object.fromEntries(ACTIONS.map((a) => [a.id, a.def])) as Record<Action, string>;
  try {
    const saved = JSON.parse(localStorage.getItem(BIND_KEY) ?? "{}") as Partial<Record<Action, string>>;
    for (const a of ACTIONS) if (typeof saved[a.id] === "string" && !RESERVED.test(saved[a.id]!)) out[a.id] = saved[a.id]!;
  } catch {
    // 못 읽으면 기본 키
  }
  return out;
})();
const saveBinds = (): void => {
  try {
    localStorage.setItem(BIND_KEY, JSON.stringify(binds));
  } catch {
    // 기억하지 못해도 지금은 적용된다
  }
};
/** 키 이름 (KeyW → W, Space → Space, ShiftLeft → 왼쪽 Shift) */
const keyLabel = (code: string): string => code.replace(/^Key/, "").replace(/^Shift(Left|Right)$/, (_m, s: string) => `${s === "Left" ? "왼쪽" : "오른쪽"} Shift`).replace(/^Digit/, "");
/** 키 설정 화면에서 다음에 누르는 키를 받는 중인 동작 */
let rebinding: { action: Action; done: () => void } | null = null;
addEventListener("pointerdown", () => unlock(), { capture: true });
addEventListener("keydown", (e) => {
  unlock();
  if (rebinding) {
    e.preventDefault();
    const r = rebinding;
    rebinding = null;
    if (e.code !== "Escape" && !RESERVED.test(e.code)) {
      // 다른 동작이 쓰던 키면 서로 맞바꾼다
      const other = ACTIONS.find((a) => a.id !== r.action && binds[a.id] === e.code);
      if (other) binds[other.id] = binds[r.action];
      binds[r.action] = e.code;
      saveBinds();
    }
    r.done();
    return;
  }
  keys.add(e.code);
  // 누름과 뗌이 한 프레임 안에 끝나도 한 번은 먹게 눌린 순간을 적어 둔다 (판 중에만: 메뉴에서 누른 것이 판에 튀지 않게)
  if (!e.repeat && screen === "play" && overlay.hidden) {
    if (e.code === binds.swap) swapTap = true;
    if (e.code === binds.throw) mouseTap = true;
    if (e.code === binds.whistle) whistleTap = true;
  }
  if (e.code === binds.mute) {
    setMuted(!isMuted());
    if (screen === "title") renderTitle();
  }
  // 누르고 있던 Space·Enter의 반복 입력이 새로 뜬 창의 단추를 누르지 않게 한다
  if (e.repeat && (e.code === "Space" || e.code === "Enter") && !overlay.hidden) e.preventDefault();
  if (e.code === "Escape" && screen === "play") {
    // 일시정지 위의 설정·키 설정에서는 Esc가 한 단계 뒤로 간다 (바로 판이 이어지지 않게)
    const back = paused ? [...overlay.querySelectorAll<HTMLButtonElement>("button")].find((x) => koText(x) === "뒤로") : undefined;
    if (back) back.click();
    else if (paused) resume();
    else if (!choiceShown) renderPause();
  }
  // 숫자 키(키패드 포함)로 카드·상점 품목을 고른다
  if (/^(Digit|Numpad)[1-9]$/.test(e.code) && !overlay.hidden) {
    const b = overlay.querySelector<HTMLButtonElement>(`button[data-key="${e.code.slice(-1)}"]`);
    b?.click();
  }
  // 메뉴에서 Esc: 뒤로 가기 버튼이 있으면 누른다
  if (e.code === "Escape" && screen !== "play" && !overlay.hidden) {
    const back = [...overlay.querySelectorAll<HTMLButtonElement>("button")].find((x) => koText(x) === "뒤로" || koText(x) === "돌아가기" || koText(x) === "처음으로" || koText(x) === "취소");
    back?.click();
  }
  // 전체 화면: F11은 브라우저가 하고, Alt+Enter도 받는다
  if (e.code === "Enter" && e.altKey && !e.repeat) {
    e.preventDefault();
    toggleFullscreen();
  }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", binds.whistle].includes(e.code) && screen === "play") e.preventDefault();
});
addEventListener("keyup", (e) => keys.delete(e.code));
function onFocusBack(): void {
  appFocused = true;
  returnedAt = performance.now();
  setAsleep(false);
}
function onBlur(): void {
  appFocused = false;
  // 떼는 입력을 못 받으므로 눌린 것으로 남지 않게 모두 푼다
  keys.clear();
  mouseDown = false;
  touch = null;
  // 다른 창으로 넘어가면 멈춘다 (최소화하지 않고 넘어가면 visibilitychange가 오지 않는다)
  if (screen === "play" && !paused && !choiceShown && !auto) renderPause();
  // 데스크톱 창은 최소화해도 '숨김'이 되지 않아서 포커스로 소리를 재운다
  if (desktop) setAsleep(true);
}
addEventListener("blur", onBlur);
addEventListener("focus", onFocusBack);
desktop?.onFocus((on) => (on ? onFocusBack() : onBlur()));
desktop?.onFullscreen(() => {
  if (overlay.querySelector(".fullscreen-label") && !overlay.hidden) settingsAgain?.();
});

// 마우스: 조준과 던지기 (누르고 있으면 쿨다운마다 계속 던진다)
let mouse: { x: number; y: number } | null = null;
let mouseDown = false;
let mouseTap = false;
let tapThrow: { x: number; y: number } | null = null;
/** 지금 공과 다음 공 바꾸기: 오른쪽 클릭 또는 Q */
let swapTap = false;
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "mouse") mouse = { x: e.clientX, y: e.clientY };
});
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") {
    mouse = { x: e.clientX, y: e.clientY };
    if (e.button === 0) mouseDown = mouseTap = true;
    if (e.button === 2) swapTap = true;
  }
});
addEventListener("pointerup", (e) => {
  if (e.pointerType === "mouse" && e.button === 0) mouseDown = false;
});

// 터치: 누르고 끌면 그 방향으로 이동, 짧게 톡 치면 그곳으로 던지기, 입바람 버튼
let touch: { id: number; x0: number; y0: number; x: number; y: number; t0: number } | null = null;
canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "mouse") return;
  touch = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now() };
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (touch && e.pointerId === touch.id) {
    touch.x = e.clientX;
    touch.y = e.clientY;
  }
});
const endTouch = (e: PointerEvent): void => {
  if (touch && e.pointerId === touch.id) {
    if (Math.hypot(touch.x - touch.x0, touch.y - touch.y0) < 12 && performance.now() - touch.t0 < 250) tapThrow = { x: touch.x, y: touch.y };
    touch = null;
  }
};
canvas.addEventListener("pointerup", endTouch);
canvas.addEventListener("pointercancel", endTouch);
let whistleTap = false;
$("swap").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  swapTap = true;
});
$("pausebtn").addEventListener("click", () => {
  if (screen === "play" && !paused && !choiceShown) renderPause();
});
// 다른 앱으로 넘어가면 멈춘다 (돌아왔을 때 바로 맞지 않게)
document.addEventListener("visibilitychange", () => {
  setAsleep(document.hidden);
  if (!document.hidden) returnedAt = performance.now();
  if (document.hidden && screen === "play" && !paused && !choiceShown && !auto) renderPause();
});
$("whistle").addEventListener("pointerdown", (e) => {
  e.preventDefault();
  whistleTap = true;
});

/** 화면 좌표(CSS px) → 월드 좌표 */
function screenToWorld(v: View, sx: number, sy: number): { x: number; y: number } {
  const r = canvas.getBoundingClientRect();
  const dpr = canvas.width / Math.max(1, r.width);
  return { x: v.camX + ((sx - r.left) * dpr - v.ox) / v.scale, y: v.camY + ((sy - r.top) * dpr - v.oy) / v.scale };
}

let view: View | null = null;

function aimPoint(): { x: number; y: number } | null {
  if (!g || !view) return null;
  if (mouse) return screenToWorld(view, mouse.x, mouse.y);
  if (padAim) return { x: g.player.x + padAim.x * 260, y: g.player.y + padAim.y * 260 };
  return { x: g.player.x + g.player.faceX * 200, y: g.player.y + g.player.faceY * 200 };
}

/* ───────── 게임패드 ───────── */
type Pad = { lx: number; ly: number; rx: number; ry: number; b: boolean[] };
/** 메뉴와 판 조작은 '직전에 눌려 있었는지'를 따로 기억한다 (함께 쓰면 메뉴를 닫은 단추가 판에서 다시 눌렸다) */
let padPrevMenu: boolean[] = [];
let padPrev: boolean[] = [];
/** 메뉴에서 A를 누른 채로 판에 돌아오면, 떼기 전에는 던지지 않는다 */
let padThrowHeld = false;
let padAim: { x: number; y: number } | null = null;
let padMenuAt = 0;
function readPad(): Pad | null {
  const gp = (navigator.getGamepads?.() ?? []).find((p) => p && p.connected && p.mapping === "standard") ?? null;
  if (!gp) return null;
  const dz = (v: number): number => (Math.abs(v) < 0.22 ? 0 : v);
  return { lx: dz(gp.axes[0] ?? 0), ly: dz(gp.axes[1] ?? 0), rx: dz(gp.axes[2] ?? 0), ry: dz(gp.axes[3] ?? 0), b: gp.buttons.map((x) => x.pressed || x.value > 0.4) };
}
/** 메뉴에서 게임패드: 방향 패드·왼쪽 스틱으로 버튼 포커스 이동, A로 누르기, B로 뒤로. 플레이 중 Start는 일시정지 */
function padMenu(now: number): void {
  const pad = readPad();
  if (!pad) return;
  const prev = padPrevMenu;
  padPrevMenu = pad.b;
  const pressed = (i: number): boolean => !!pad.b[i] && !prev[i];
  const menuOpen = !overlay.hidden;
  if (pressed(9) && screen === "play") {
    if (paused) resume();
    else if (!choiceShown) renderPause();
  }
  if (menuOpen || !overlay.hidden) {
    padPrev = pad.b;
    padThrowHeld = !!pad.b[0];
  }
  if (!overlay.hidden) {
    // 펼침 줄(summary: 결과 화면의 무기 막대)도 단추처럼 고르고 누른다
    const btns = [...overlay.querySelectorAll<HTMLElement>("button:not(:disabled), summary")];
    const dir = pad.b[13] || pad.b[15] || pad.ly > 0.5 || pad.lx > 0.5 ? 1 : pad.b[12] || pad.b[14] || pad.ly < -0.5 || pad.lx < -0.5 ? -1 : 0;
    if (dir !== 0 && now - padMenuAt > 180 && btns.length > 0) {
      padMenuAt = now;
      const i = btns.indexOf(document.activeElement as HTMLElement);
      // 마우스를 쓰다가 패드를 잡아도 포커스 테두리가 보이게 한다
      btns[(i + dir + btns.length) % btns.length]?.focus({ focusVisible: true } as FocusOptions);
    }
    // 오른쪽 스틱: 긴 화면(도감·영구 강화) 스크롤
    if (Math.abs(pad.ry) > 0.3) window.scrollBy(0, pad.ry * 16);
    if (screen === "dex" && (pressed(4) || pressed(5))) stepDexTab(dexUi, save, pressed(4) ? -1 : 1);
    if (pressed(0)) (btns.includes(document.activeElement as HTMLElement) ? (document.activeElement as HTMLElement) : btns[0])?.click();
    if (pressed(1)) btns.find((x) => koText(x) === "뒤로" || koText(x) === "돌아가기" || koText(x) === "처음으로" || koText(x) === "계속" || koText(x) === "취소")?.click();
  }
}

function readInput(): Input {
  if (auto && g) return botInput(g);
  let x = 0;
  let y = 0;
  const pad = readPad();
  if (pad && g) {
    x += pad.lx;
    y += pad.ly;
    // 오른쪽 스틱을 기울인 방향으로 조준 (놓으면 마지막 방향을 유지)
    if (Math.hypot(pad.rx, pad.ry) > 0.3) {
      const m = Math.hypot(pad.rx, pad.ry);
      padAim = { x: pad.rx / m, y: pad.ry / m };
      mouse = null; // 패드를 쓰는 동안은 마우스 조준을 끈다 (마우스를 움직이면 다시 켜진다)
    }
    if (!pad.b[0]) padThrowHeld = false;
    if (pad.b[7] || (pad.b[0] && !padThrowHeld)) keys.add("PadThrow");
    else keys.delete("PadThrow");
    if ((pad.b[4] && !padPrev[4]) || (pad.b[2] && !padPrev[2])) swapTap = true;
    if ((pad.b[5] && !padPrev[5]) || (pad.b[1] && !padPrev[1])) whistleTap = true;
    padPrev = pad.b;
  }
  if (keys.has(binds.left) || keys.has("ArrowLeft")) x -= 1;
  if (keys.has(binds.right) || keys.has("ArrowRight")) x += 1;
  if (keys.has(binds.up) || keys.has("ArrowUp")) y -= 1;
  if (keys.has(binds.down) || keys.has("ArrowDown")) y += 1;
  if (touch) {
    const dx = touch.x - touch.x0;
    const dy = touch.y - touch.y0;
    if (Math.hypot(dx, dy) > 12) {
      x = dx;
      y = dy;
    }
  }
  const whistle = keys.has(binds.whistle) || whistleTap;
  whistleTap = false;
  let aim = aimPoint();
  // 누름과 뗌이 한 프레임 안에 끝나는 클릭(터치패드 톡 치기)도 한 번은 던진다
  let throwBall = mouseDown || mouseTap || keys.has(binds.throw) || keys.has("PadThrow"); // 키보드 던지기 (조준은 마우스)
  mouseTap = false;
  if (tapThrow && view) {
    aim = screenToWorld(view, tapThrow.x, tapThrow.y);
    throwBall = true;
    tapThrow = null;
  }
  const swapBall = swapTap;
  swapTap = false;
  if (g && aimMode !== "off") {
    aim = assistAim(g, aim, aimMode);
    if (run?.daily) run.assisted = true;
  }
  return { moveX: x, moveY: y, whistle, aimX: aim?.x, aimY: aim?.y, throwBall, swapBall };
}

/* ───────────────────────── 효과 ───────────────────────── */

/** 저금통·갑옷의 직전 충전량 (오르면 소리) */
const lastCharge = new WeakMap<object, number>();
function chargeSounds(game: Game): void {
  for (const w of game.weapons) {
    const { bankpop, armor, need } = w.level.params;
    if (!bankpop && !armor) continue;
    const now = w.charge ?? 0;
    const was = lastCharge.get(w) ?? now;
    lastCharge.set(w, now);
    if (now <= was) continue;
    if (armor) sfx.armorUp();
    else if (need !== undefined && now >= need) sfx.bankFull();
    else sfx.coin(now / (need ?? 1));
  }
}

/** 자동 플레이 점검용 기록: 보스·엘리트 등장과 처치, 스테이지 끝 (tools/realtime.mjs가 읽는다) */
function autoLog(game: Game): void {
  const st = run ? run.stageIndex + 1 : 0;
  for (const e of game.events) {
    if (e.type === "stage-clear" && run) dbg.log.push(`연쇄 s${st} 지금까지 가장 긴 연쇄 ${run.bestChain}`);
    if (e.type === "boss-spawn") dbg.log.push(`보스 등장 s${st} ${game.time.toFixed(1)}`);
    else if (e.type === "special-killed") dbg.log.push(`${e.rank === "boss" ? "보스" : "엘리트"} 처치 s${st} ${game.time.toFixed(1)} ${e.kind}`);
    else if (e.type === "stage-clear") dbg.log.push(`클리어 s${st} ${game.time.toFixed(1)} 체력 ${Math.round(game.player.hp)}/${Math.round(game.player.maxHp)} 쿠션 ${game.stats.cushionPops}`);
    else if (e.type === "player-dead") dbg.log.push(`사망 s${st} ${game.time.toFixed(1)} 공격피해 ${Math.round(game.stats.damageFromAttacks)}/${Math.round(game.stats.damageTaken)}`);
    else if (e.type === "groggy") dbg.log.push(`그로기 s${st} ${game.time.toFixed(1)} ${e.why}`);
  }
}

/** "2/3" 표기를 마지막으로 띄운 때 (적 id → 게임 시간) */
const missAt = new Map<number, number>();
/** 이 단계부터 큰 연쇄 연출 (빛살·무지개 글자) */
const BIG_CHAIN = 6;

/** 레벨업 카드를 고른 직후: 플레이어 둘레에 고리 두 겹과 별, LEVEL 글자 */
function levelUpFx(game: Game, level: number): void {
  const p = game.player;
  fx.push({ kind: "ring", x: p.x, y: p.y, t: 0, life: 0.6, color: "#ffe14d", radius: 150 });
  fx.push({ kind: "ring", x: p.x, y: p.y, t: -0.12, life: 0.6, color: "#fff8e7", radius: 210 });
  fx.push({ kind: "flash", x: p.x, y: p.y, t: 0, life: 0.25, color: "#ffe14d", radius: 70 });
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2;
    fx.push({ kind: "star", x: p.x, y: p.y, t: 0, life: 0.7, color: k % 2 ? "#ffe14d" : "#fff8e7", radius: 9, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190 });
  }
  fx.push({ kind: "text", x: p.x, y: p.y - 34, t: 0, life: 1.1, color: "#ffe14d", text: `LEVEL ${level}!`, size: 1.7 });
}

function handleEvents(game: Game): void {
  if (auto) autoLog(game);
  for (const e of game.events) {
    switch (e.type) {
      case "pop": {
        lastPopAt = game.time;
        if (!praisedChain && run && !run.dev && save.runs === 0 && run.stageIndex === 0 && e.chainDepth >= 1) {
          praisedChain = true;
          hint = { text: "첫 연쇄! 터지는 충격파로 옆 무리까지 이어 터뜨릴수록 경험치가 커진다", t: 5 };
        }
        const color = PALETTE[e.color === "rainbow" ? "yellow" : e.color];
        const prevPop = lastPop;
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.45, color, radius: 60 + e.size * 12 });
        // 번쩍: 채운 색 원 (얇은 고리만으로는 후반의 어수선한 화면에서 팝이 안 보였다. 12/5)
        fx.push({ kind: "flash", x: e.x, y: e.y, t: 0, life: 0.2, color, radius: 34 + e.size * 9 });
        for (let k = 0; k < Math.min(24, e.size * 5); k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 120 + Math.random() * 260;
          fx.push({ kind: "spark", x: e.x, y: e.y, t: 0, life: 0.5 + Math.random() * 0.3, color, radius: 3 + Math.random() * 3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
        }
        // 반짝 별: 방울이 터지는 느낌 (큰 팝일수록 많이)
        for (let k = 0; k < Math.min(4, 1 + Math.floor(e.size / 3)); k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 50 + Math.random() * 110;
          fx.push({ kind: "star", x: e.x, y: e.y, t: 0, life: 0.55 + Math.random() * 0.25, color: k % 2 ? "#ffe14d" : "#fff8e7", radius: 7 + Math.random() * 5, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 40 });
        }
        // 무기가 날려서 터진 팝은 어떤 무기인지 알린다 (공·폭탄·원인 없음 제외)
        if (e.by && e.by !== "ball" && e.by !== "bomb" && e.by !== "none") {
          fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.6, color: "#ffffff", radius: 40 + e.size * 8 });
          // 글자는 무기마다 처음 다섯 번만 (고리 효과는 계속 보인다. 후반에는 같은 글자가 네댓 곳에 동시에 떴다)
          const key = `pop:${e.by}`;
          // 저금통은 무리마다 같은 글이 겹쳐 뜬다: 주인공 위의 "저금 팡!" 하나로 알린다
          if (e.by !== "piggy_bank" && (weaponNameShown[key] = (weaponNameShown[key] ?? 0) + 1) <= 5) fx.push({ kind: "text", x: e.x, y: e.y + 26, t: 0, life: 1.2, color: "#fff3c4", text: euro(weaponName(e.by)) ? `${weaponName(e.by)}으로 터짐` : `${weaponName(e.by)}로 터짐` });
        }
        shake = Math.min(14, shake + 3 + e.size * 1.5 + e.chainDepth * 2);
        lastPop = { x: e.x, y: e.y, t: game.time };
        sfx.pop(e.size, e.chainDepth);
        if (e.chainDepth >= 1 || e.size >= 5) hitStop = Math.max(hitStop, Math.min(0.09, 0.04 + e.chainDepth * 0.015 + Math.max(0, e.size - 4) * 0.01));
        // 연쇄 총합: 이어지는 동안 단계와 터뜨린 수를 모아, 끊기면 화면 위쪽에 한 번 크게 보여 준다
        if (e.chainDepth >= 1) {
          if (!chainRun || game.time - chainRun.t > RULES.chain.window + 0.6) chainRun = { depth: 0, pops: 0, t: game.time };
          chainRun.depth = Math.max(chainRun.depth, e.chainDepth + 1);
          chainRun.pops += e.size;
          chainRun.t = game.time;
        }
        if (e.chainDepth >= 1) {
          // 연쇄: 앞 팝에서 이 팝으로 빛줄기를 잇고, 단계가 오를수록 글자가 커지고 더 흔들린다
          if (prevPop && game.time - prevPop.t < RULES.chain.window + 0.6) fx.push({ kind: "line", x: prevPop.x, y: prevPop.y, x2: e.x, y2: e.y, t: 0, life: 0.45, color, radius: 6 + Math.min(6, e.chainDepth * 2) });
          // 연쇄 글자는 최근 둘만 남긴다 (연쇄가 많으면 예닐곱 개가 겹쳤다)
          {
            const chains = fx.filter((f) => f.kind === "text" && f.text?.startsWith("CHAIN"));
            for (const old of chains.slice(0, Math.max(0, chains.length - 1))) fx.splice(fx.indexOf(old), 1);
          }
          // 여섯 단계부터는 다른 급: 빛살 위에 무지개 글자가 더 크게 뜬다
          const big = e.chainDepth + 1 >= BIG_CHAIN;
          if (big) {
            for (const old of fx) if (old.kind === "rays" && old.gala) old.life = Math.min(old.life, old.t + 0.12);
            fx.push({ kind: "rays", x: e.x, y: e.y - 8, t: 0, life: 0.7, color: "#ffd84a", radius: 150 + Math.min(6, e.chainDepth - 5) * 16, gala: true });
            for (let k = 0; k < 8; k++) {
              const a = (k / 8) * Math.PI * 2 + e.x;
              fx.push({ kind: "star", x: e.x, y: e.y, t: 0, life: 0.6, color: ["#ff8fcf", "#ffe14d", "#7ee8ff", "#8dffb0"][k % 4]!, radius: 12, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260 });
            }
          }
          fx.push({ kind: "text", x: e.x, y: e.y, t: 0, life: big ? 1.25 : 1.0, color: "#fff3c4", text: `CHAIN ×${e.chainDepth + 1}!`, size: big ? Math.min(2.6, 1.95 + (e.chainDepth - 5) * 0.12) : Math.min(1.9, 1.15 + e.chainDepth * 0.2), gala: big });
          shake = Math.min(18, shake + 2 + e.chainDepth);
        }
        else if (e.cushions >= 3) {
          // 쓰리쿠션: 가장 큰 보너스. 크게 알리고 화면을 더 흔든다
          fx.push({ kind: "rays", x: e.x, y: e.y, t: 0, life: 0.6, color: "#7ee8ff", radius: 130 });
          for (let k = 0; k < 3; k++) fx.push({ kind: "ring", x: e.x, y: e.y, t: -0.1 * k, life: 0.5, color: k % 2 ? "#ffffff" : "#9fe3ff", radius: 90 + k * 34 });
          fx.push({ kind: "text", x: e.x, y: e.y, t: 0, life: 1.4, size: 1.45, color: "#ffcf5a", text: `${e.cushions}쿠션! +${Math.round((RULES.ball.cushionBonus[3] ?? 0) * 100)}%` });
          shake = Math.min(18, shake + 6);
          hitStop = Math.max(hitStop, 0.08);
        } else if (e.cushions >= 1) {
          fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.45, color: "#9fe3ff", radius: 70 + e.cushions * 25 });
          fx.push({ kind: "text", x: e.x, y: e.y, t: 0, life: 1, color: "#9fe3ff", text: `${e.cushions}쿠션 +${Math.round((RULES.ball.cushionBonus[e.cushions] ?? 0) * 100)}%` });
        } else if (e.cushion) fx.push({ kind: "text", x: e.x, y: e.y, t: 0, life: 0.9, color: "#9fe3ff", text: "쿠션!" });
        break;
      }
      case "chain-miss": {
        // 같은 색에 맞았지만 무리가 모자라 붙기만 함: 왜 안 터졌는지 "2/3"으로 보여 준다
        const col = PALETTE[e.color];
        // 꽃 범퍼 등에 튕겨 같은 적이 연달아 닿으면 같은 표기가 겹겹이 쌓인다: 같은 적은 1.2초에 한 번, 같은 자리의 같은 글자는 하나로 합친다
        const last = missAt.get(e.id);
        if (last !== undefined && game.time - last < 1.2) break;
        missAt.set(e.id, game.time);
        if (missAt.size > 300) for (const [k, t] of missAt) if (game.time - t > 1.2) missAt.delete(k);
        const label = `${e.size}/${e.need}`;
        if (fx.some((f) => f.kind === "text" && f.text === label && f.t < 0.8 && Math.hypot(f.x - e.x, f.y - (e.y - 8)) < 36)) break;
        fx.push({ kind: "text", x: e.x, y: e.y - 8, t: 0, life: 1.1, color: col, text: label, size: 0.85 });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.35, color: col, radius: 30 });
        break;
      }
      case "chain-bounce":
        // 연쇄가 다른 색·회색에 막혀 튕김: 작은 불꽃
        for (let k = 0; k < 5; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 90 + Math.random() * 120;
          fx.push({ kind: "spark", x: e.x, y: e.y, t: 0, life: 0.35, color: "#ffe9a8", radius: 2 + Math.random() * 2, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
        }
        break;
      case "whistle": {
        dbg.whistles = (dbg.whistles ?? 0) + 1;
        // 입바람(코드 이름 whistle)은 밀기 전용: 하늘색 고리와 퍼지는 물방울, "후-" 소리 (팝 충격파와 구별). 날아간 적은 회색 꼬리.
        // 12/4: 아래쪽에 같은 case가 하나 더 있어 소리와 물방울이 한 번도 나오지 않던 것을 합쳤다
        const p = game.player;
        const rad = RULES.whistle.radius * p.stats.area;
        sfx.whistle();
        fx.push({ kind: "ring", x: p.x, y: p.y, t: 0, life: 0.5, color: "#bfefff", radius: rad });
        fx.push({ kind: "ring", x: p.x, y: p.y, t: 0, life: 0.35, color: "#e4f7ff", radius: rad * 0.6 });
        // 입바람: 후 불어 낸 작은 방울들이 사방으로 퍼진다
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI * 2 + Math.random() * 0.3;
          const sp = RULES.whistle.radius * (1.0 + Math.random() * 0.7);
          fx.push({ kind: "bubble", x: game.player.x, y: game.player.y, t: 0, life: 0.5 + Math.random() * 0.25, color: "#ffffff", radius: 5 + Math.random() * 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
        }
        break;
      }
      case "blast":
        sfx.boom();
        shake = Math.min(14, shake + 4);
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.4, color: "#ffd43b", radius: e.radius });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.3, color: "#ff5d8f", radius: e.radius * 0.6 });
        for (let k = 0; k < 14; k++) {
          const a = (k / 14) * Math.PI * 2;
          fx.push({ kind: "spark", x: e.x, y: e.y, t: 0, life: 0.5, color: k % 2 ? "#ffd43b" : "#7ee8ff", radius: 3, vx: Math.cos(a) * e.radius * 2.2, vy: Math.sin(a) * e.radius * 2.2 });
        }
        break;
      case "gust": {
        sfx.gust();
        const mid = Math.atan2(e.dy, e.dx);
        const half = (e.coneDeg * Math.PI) / 180;
        fx.push({ kind: "gust", x: e.x, y: e.y, t: 0, life: 0.42, color: "#e2d4ff", radius: e.range, ang: mid, half });
        // 바람에 실려 가는 잎과 반짝이
        for (let k = 0; k < 7; k++) {
          const a = mid - half * 0.8 + (half * 1.6 * k) / 6;
          const sp = e.range * (1.4 + (k % 3) * 0.35);
          fx.push({ kind: k % 2 ? "star" : "spark", x: e.x + Math.cos(a) * 26, y: e.y + Math.sin(a) * 26, t: 0, life: 0.5, color: k % 2 ? "#e2d4ff" : "#d2f060", radius: k % 2 ? 6 : 4, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
        }
        break;
      }
      case "player-hit":
        // 범퍼 방패를 든 동안에는 닿는 피해가 줄어든다: 배우는 동안 몇 번 알린다
        if (!game.player.dead && game.walls.some((w) => w.carried) && game.time - guardSaid > 3 && (weaponNameShown["guard"] = (weaponNameShown["guard"] ?? 0) + 1) <= 5) {
          guardSaid = game.time;
          fx.push({ kind: "text", x: game.player.x, y: game.player.y - 40, t: 0, life: 1, color: "#ffe14d", text: "방패로 덜 아프다" });
        }
        hitFlash = 0.25;
        shake = Math.min(14, shake + 6);
        if (!game.player.dead) sfx.hit();
        break;
      case "fire": {
        if (e.weapon === "frost_breath" && e.hits > 0) sfx.frost();
        // 무기 발사선: 올가미는 줄, 킥·페인트는 짧은 선, 충격파는 고리
        const p = game.player;
        const look: Record<string, { color: string; w: number }> = {
          lasso: { color: "#ff8fd8", w: 5 },
          kick: { color: "#fff8e7", w: 6 },
          paint_gun: { color: "#c9b6ff", w: 3 },
        };
        // 무기 이름은 무기마다 처음 다섯 번만 띄운다 (배우는 동안만. 무기가 여럿이면 글자가 겹쳐 화면을 가렸다)
        if (e.hits > 0 && e.weapon !== "shockwave" && e.weapon !== "piggy_bank" && (weaponNameShown[e.weapon] = (weaponNameShown[e.weapon] ?? 0) + 1) <= 5) fx.push({ kind: "text", x: p.x, y: p.y + 48, t: 0, life: 0.5, color: "#d9e4ea", text: weaponName(e.weapon) });
        const st = look[e.weapon];
        if (st) {
          for (const id of e.ids) {
            const t = game.enemies.find((x) => x.id === id);
            if (t) {
              fx.push({ kind: "line", x: p.x, y: p.y, x2: t.x, y2: t.y, t: 0, life: e.weapon === "lasso" ? 0.35 : 0.18, color: st.color, radius: st.w });
              // 맞은 자리에 임팩트 고리 (무기가 적을 날렸다는 표시)
              fx.push({ kind: "ring", x: t.x, y: t.y, t: 0, life: 0.3, color: st.color, radius: t.radius + 16 });
            }
          }
        }
        if (e.weapon === "shockwave") {
          const w = game.weapons.find((x) => x.def.id === "shockwave");
          fx.push({ kind: "ring", x: p.x, y: p.y, t: 0, life: 0.3, color: "#9fe3ff", radius: (w?.level.params.radius ?? 130) * p.stats.area * 1.4 });
        }
        break;
      }
      case "star-land": {
        sfx.starfall();
        fx.push({ kind: "flash", x: e.x, y: e.y, t: 0, life: 0.25, color: "#fff4aa", radius: 46 });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.35, color: "#ffe27a", radius: 34 });
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + 0.3;
          fx.push({ kind: "star", x: e.x, y: e.y, t: 0, life: 0.45, color: ["#ffe14d", "#ff86c8", "#7ee8ff"][k % 3]!, radius: 7, vx: Math.cos(a) * 110, vy: Math.sin(a) * 110 });
        }
        if ((weaponNameShown["star-land"] = (weaponNameShown["star-land"] ?? 0) + 1) <= 5) fx.push({ kind: "text", x: e.x, y: e.y - 26, t: 0, life: 1, color: "#fff4aa", text: "무지개!" });
        break;
      }
      case "swap": {
        // 바꿔치기: 두 자리를 잇는 휜 줄 (방울이 순간이동한 것처럼 보이지 않게)
        sfx.swap();
        dbg.swaps = (dbg.swaps ?? 0) + 1;
        fx.push({ kind: "swap", x: e.ax, y: e.ay, x2: e.bx, y2: e.by, t: 0, life: 0.6, color: "#c89bff" });
        fx.push({ kind: "ring", x: e.ax, y: e.ay, t: 0, life: 0.45, color: "#ff8fd8", radius: 34 });
        fx.push({ kind: "ring", x: e.bx, y: e.by, t: 0, life: 0.45, color: "#8ff0d0", radius: 34 });
        if ((weaponNameShown["swap"] = (weaponNameShown["swap"] ?? 0) + 1) <= 5) fx.push({ kind: "text", x: e.ax, y: e.ay - 26, t: 0, life: 1, color: "#ff8fd8", text: "바꿔!" });
        break;
      }
      case "gulp": {
        // 볼주머니: 삼킨 자리에서 입으로, 입에서 겨눈 무리로
        sfx.gulp();
        const p = game.player;
        // 삼킨 방울의 색: 겨눈 무리와 같은 색이다
        let near: (typeof game.enemies)[number] | null = null;
        for (const o of game.enemies) if (!near || Math.hypot(o.x - e.x, o.y - e.y) < Math.hypot(near.x - e.x, near.y - e.y)) near = o;
        const col = near ? PALETTE[near.color] : "#ffb08a";
        for (const f of e.from) fx.push({ kind: "slurp", x: f.x, y: f.y, x2: p.x, y2: p.y, t: 0, life: 0.38, color: col, radius: 13 });
        fx.push({ kind: "wave", x: p.x, y: p.y, t: -0.1, life: 0.34, color: "#ffcfa8", radius: 92, half: 0.42, ang: Math.atan2(e.y - p.y, e.x - p.x) });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: -0.16, life: 0.42, color: col, radius: 46 });
        // 대장은 한 입 문다: 물린 자리에서 부스러기가 볼로 빨려 든다
        if (e.boss) {
          fx.push({ kind: "slurp", x: e.boss.x, y: e.boss.y, x2: p.x, y2: p.y, t: 0, life: 0.4, color: "#ffd43b", radius: 9 });
          fx.push({ kind: "ring", x: e.boss.x, y: e.boss.y, t: 0, life: 0.3, color: "#ffd43b", radius: 40 });
        }
        if ((weaponNameShown["gulp"] = (weaponNameShown["gulp"] ?? 0) + 1) <= 5) fx.push({ kind: "text", x: p.x, y: p.y - 44, t: 0, life: 1, color: "#ffb08a", text: "후룩!" });
        break;
      }
      case "echo": {
        sfx.echo();
        // 나팔 소리: 메아리 공이 나간 쪽으로 퍼지는 물결
        const b = game.balls.filter((o) => o.by === "echo_horn").at(-1);
        if (b) fx.push({ kind: "wave", x: e.x, y: e.y, t: 0, life: 0.5, color: "#8fe8ff", radius: 130, half: 0.62, ang: Math.atan2(b.vy, b.vx) });
        else fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.4, color: "#8fe8ff", radius: 50 });
        // 메아리가 잇따를 때(돌림노래·진화) 글이 쌓여 주인공을 가리지 않게 하나만
        if (!fx.some((f) => f.text === "야호!") && (weaponNameShown["echo"] = (weaponNameShown["echo"] ?? 0) + 1) <= 5) fx.push({ kind: "text", x: e.x, y: e.y - 44, t: 0, life: 0.9, color: "#6ef0dc", text: "야호!" });
        break;
      }
      case "armor-break": {
        sfx.armorBreak();
        shake = Math.min(14, shake + 4);
        fx.push({ kind: "flash", x: e.x, y: e.y, t: 0, life: 0.22, color: "#9fe3ff", radius: 62 });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.45, color: "#9fe3ff", radius: e.radius });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: -0.06, life: 0.4, color: "#ffffff", radius: e.radius * 0.6 });
        for (let k = 0; k < 10; k++) {
          const a = (k / 10) * Math.PI * 2;
          fx.push({ kind: "bubble", x: e.x, y: e.y, t: 0, life: 0.45, color: "#ffffff", radius: 7, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190 });
        }
        fx.push({ kind: "text", x: e.x, y: e.y - 66, t: 0, life: 0.9, color: "#9fe3ff", text: "막았다!", size: 1.2 });
        break;
      }
      case "bank": {
        sfx.bank();
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.55, color: "#ffd43b", radius: e.radius });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: -0.1, life: 0.5, color: "#fff3c4", radius: e.radius * 0.7 });
        // 머리 위 저금통에서 동전이 솟구쳐 흩어진다
        for (let k = 0; k < 12; k++) {
          const a = (k / 11) * 2 - 1;
          fx.push({ kind: "coin", x: e.x + a * 10, y: e.y - 26, t: -(k % 3) * 0.05, life: 0.95, color: "#ffd43b", radius: 9 + (k % 3) * 2, vx: a * 190, vy: -250 - (1 - a * a) * 130 });
        }
        fx.push({ kind: "text", x: e.x, y: e.y - 74, t: 0, life: 1.1, color: "#ffd43b", text: "저금 팡!", size: 1.3 });
        break;
      }
      case "zap": {
        sfx.zap();
        // 번개 줄을 타고 따라 터짐: 터진 자리를 굵은 번개 모양으로 잇는다 (색이 아니라 꺾인 모양으로 알아본다)
        for (let k = 1; k < e.pts.length; k++) {
          const a = e.pts[k - 1]!;
          const b = e.pts[k]!;
          const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.18;
          const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.18;
          for (const [c, w] of [["#ffe14d", 7], ["#ffffff", 3]] as const) {
            fx.push({ kind: "line", x: a.x, y: a.y, x2: mx, y2: my, t: 0, life: 0.4, color: c, radius: w });
            fx.push({ kind: "line", x: mx, y: my, x2: b.x, y2: b.y, t: 0, life: 0.4, color: c, radius: w });
          }
        }
        break;
      }
      case "ball-throw":
        dbg.throws = (dbg.throws ?? 0) + 1;
        sfx.throwBall();
        break;
      case "chest-pickup": {
        // 상자는 모아 둔다: 머리 위 알림 + 위쪽 상자 개수가 튄다
        sfx.chest();
        fx.push({ kind: "text", x: e.x, y: e.y + 20, t: 0, life: 1.6, color: e.kind === "boss" ? "#ffcf5a" : "#fff3c4", text: `${e.kind === "boss" ? "보스" : "엘리트"} 상자 획득 (정비 때 연다)` });
        for (let k = 0; k < 10; k++) {
          const a = Math.random() * Math.PI * 2;
          fx.push({ kind: "spark", x: e.x, y: e.y, t: 0, life: 0.5, color: e.kind === "boss" ? "#ffcf5a" : "#fff3c4", radius: 3, vx: Math.cos(a) * 120, vy: Math.sin(a) * 120 - 60 });
        }
        if (hudRefs) {
          hudRefs.chests.classList.remove("bump");
          void hudRefs.chests.offsetWidth;
          hudRefs.chests.classList.add("bump");
        }
        break;
      }
      case "chest-open": {
        // 11/25: 상자는 창 없이 바로 열린다. 받은 보상을 플레이어 머리 위에 줄줄이 띄운다
        sfx.chest();
        const p = game.player;
        const lines = [...e.evolved.map((id) => `${weaponName(id)} 진화!`), ...e.picked.map(rewardName)];
        lines.forEach((text, k) => fx.push({ kind: "text", x: p.x, y: p.y + 70 + k * 28, t: 0, life: 2.8, color: k < e.evolved.length ? "#ffcf5a" : "#fff3c4", text: `상자: ${text}` }));
        break;
      }
      case "stage-clear": {
        if (run && run.stageIndex + 1 >= THRESHOLD.noHitFromStage && game.stats.damageTaken === 0) run.noHit = true;
        sfx.clear();
        clearHold = CLEAR_HOLD;
        // 도전 카드 보상
        if (stageDare === "tough") game.held.push("elite");
        if (stageDare === "spicy") game.player.gold += RULES.dare.spicyGold;
        if (stageDare) fx.push({ kind: "text", x: game.player.x, y: game.player.y - 60, t: 0, life: 2, color: "#ff9d5c", text: `도전 카드 성공! ${stageDare === "tough" ? "엘리트 상자 +1" : `골드 +${RULES.dare.spicyGold}`}`, size: 1.2 });
        stageDare = null;
        const clearKind = game.stage?.clear ?? "survive";
        banner = { text: clearKind === "boss" ? "BOSS CLEAR!" : clearKind === "elites" ? "ELITE CLEAR!" : "STAGE CLEAR!", sub: e.vanished > 0 ? `남은 방울 ${e.vanished}마리가 둥실 흩어진다` : "", t: CLEAR_HOLD + 0.2 };
        // 끝없는 밤의 20·30·40·50: 작은 축하
        if (run?.endless && (MILESTONES as readonly number[]).includes(run.stageIndex + 1)) {
          banner = { text: `끝없는 밤 ${run.stageIndex + 1}스테이지!`, sub: "밤이 더 깊어진다", t: CLEAR_HOLD + 0.6 };
          sfx.milestone(run.stageIndex + 1);
        }
        // 남은 방울은 작은 빈 방울이 되어 둥실 떠오르며 흩어진다 (터지는 팝과 구별, 많으면 일부만)
        const left = prevEnemies.filter((x) => !x.dead);
        const stride = Math.max(1, Math.ceil(left.length / 120));
        for (let k = 0; k < left.length; k += stride) {
          const x = left[k]!;
          fx.push({ kind: "ring", x: x.x, y: x.y, t: 0, life: 0.5 + Math.random() * 0.4, color: "rgba(235,240,245,0.75)", radius: x.radius + 10 });
          const a = Math.random() * Math.PI * 2;
          fx.push({ kind: "bubble", x: x.x, y: x.y, t: 0, life: 0.9 + Math.random() * 0.4, color: x.color === "rainbow" ? "#ffffff" : PALETTE[x.color], radius: x.radius * 0.7, vx: Math.cos(a) * 30, vy: -50 - Math.random() * 40 });
        }
        break;
      }
      case "stage-event":
        banner = { text: e.name, sub: e.sub, t: 2.4 };
        sfx.warn();
        break;
      case "incident": {
        const T = {
          "altar-open": ["위험 제단", "원 안에 서면 가시 떼가 온다. 깨면 상자 하나 더"],
          "altar-taken": ["도전 시작!", "가시 떼를 버티고 상자를 챙기자"],
          "altar-gone": ["제단이 사라졌다", ""],
          parade: ["무지개 소풍", "어느 색과도 이어지는 방울이 지나간다"],
        } as const;
        const [text, sub] = T[e.what];
        banner = { text, sub, t: e.what === "altar-gone" ? 1.2 : 2.6 };
        if (e.what === "altar-open") sfx.altar();
        else if (e.what === "parade") sfx.parade();
        else if (e.what === "altar-taken") sfx.warn();
        break;
      }
      case "burst":
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.55, color: "#ffcf5a", radius: e.radius });
        fx.push({ kind: "flash", x: e.x, y: e.y, t: 0, life: 0.25, color: "#fff6b0", radius: e.radius * 0.5 });
        if (e.id === "push") {
          // 사방으로 밀려 나가는 바람 물결 셋
          for (let k = 0; k < 3; k++) fx.push({ kind: "gust", x: e.x, y: e.y, t: 0, life: 0.6, color: "#e2f4ff", radius: e.radius, ang: (k * Math.PI * 2) / 3 - Math.PI / 2, half: Math.PI / 3 });
          sfx.whistle();
        } else if (e.id === "bombs") sfx.chest();
        else {
          // 물든 방울마다 위에서 물감이 벼락처럼 꽂히고 튄다
          // 손의 공은 그사이 던져서 바뀌었을 수 있다: 가까운 방울 사이에 가장 많은 색이 물든 색이다
          const far = (o: { x: number; y: number }): number => Math.hypot(o.x - e.x, o.y - e.y);
          const near = game.enemies.filter((o) => !o.dead && o.rank === "normal" && far(o) <= e.radius).sort((a, b) => far(a) - far(b)).slice(0, RULES.cards.burst.paint.count);
          const many = (c: string): number => near.filter((o) => o.color === c).length;
          const hit = near.filter((o) => near.every((q) => many(o.color) >= many(q.color)));
          for (const [k, o] of hit.entries()) {
            const t = -k * 0.025;
            const color = PALETTE[o.color];
            fx.push({ kind: "bolt", x: o.x, y: o.y, t, life: 0.4, color });
            fx.push({ kind: "ring", x: o.x, y: o.y, t: t - 0.08, life: 0.35, color, radius: 34 });
            for (let q = 0; q < 4; q++) fx.push({ kind: "spark", x: o.x, y: o.y, t: t - 0.08, life: 0.4, color, radius: 4, vx: Math.cos(q * 1.57 + k) * 110, vy: Math.sin(q * 1.57 + k) * 110 });
          }
          sfx.bomb();
        }
        break;
      case "guard-break":
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.5, color: "#fff8e7", radius: RULES.traits.guardRadius });
        fx.push({ kind: "text", x: e.x, y: e.y - 30, t: 0, life: 1, color: "#fff8e7", text: "우산 접힘!" });
        sfx.stick();
        break;
      case "split":
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.35, color: PALETTE[e.color === "rainbow" ? "yellow" : e.color], radius: 40 });
        break;
      case "squirt":
        break;
      case "wind-start": {
        const dir = Math.abs(e.dx) > Math.abs(e.dy) ? (e.dx > 0 ? "→" : "←") : e.dy > 0 ? "↓" : "↑";
        banner = { text: `돌풍 ${dir}`, sub: "날아가는 공과 방울이 바람에 휜다", t: 1.6 };
        break;
      }
      case "ball-swap":
        dbg.ballSwaps = (dbg.ballSwaps ?? 0) + 1;
        sfx.stick();
        aimCache = null;
        break;
      case "ball-cushion": {
        // 쿠션: 튕긴 자리에 번쩍·불꽃, 쿠션 수가 늘수록 크고 음이 올라간다 (전에는 작은 고리와 숫자뿐이었다)
        sfx.cushion(e.n);
        const hot = e.n >= 3 ? "#ffcf5a" : "#9fe3ff";
        fx.push({ kind: "flash", x: e.x, y: e.y, t: 0, life: 0.18, color: hot, radius: 34 + e.n * 10 });
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.3, color: hot, radius: 26 + e.n * 12 });
        for (let k = 0; k < 3 + Math.min(4, e.n) * 2; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 90 + Math.random() * 160;
          fx.push({ kind: "star", x: e.x, y: e.y, t: 0, life: 0.3 + Math.random() * 0.2, color: k % 2 ? hot : "#fff8e7", radius: 3 + Math.random() * 3, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp });
        }
        fx.push({ kind: "text", x: e.x, y: e.y - 18, t: 0, life: 0.6, color: hot, text: String(e.n), size: Math.min(1.5, 0.9 + e.n * 0.15) });
        break;
      }
      case "ball-miss":
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.25, color: "rgba(244,239,225,0.6)", radius: 20 });
        break;
      case "ball-stick":
        sfx.stick();
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.3, color: "#fff3c4", radius: 30 });
        break;
      case "boss-spawn": {
        sfx.boss();
        shake = Math.min(18, shake + 10);
        const bossKind = game.enemies.find((x) => x.id === e.id)?.kind ?? "";
        if (bossKind === "moon_bubble") sfx.moon();
        const bossName = game.enemyDefs[bossKind]?.name ?? "보스";
        banner = bossKind === "wool_giant"
          ? { text: `BOSS · ${bossName}`, sub: "빨간 바닥을 피하고, 머리 위 색 공을 맞혀라 · 돌진은 블록으로 유인", t: 3.5, mood: "boss" }
          : bossKind === "moon_bubble"
          ? { text: `BOSS · ${bossName}`, sub: "연쇄로 터뜨려야 크게 아프다 · 원의 틈으로, 달빛 줄 사이로 비켜라", t: 3.5, mood: "boss" }
          : { text: `BOSS · ${bossName}`, sub: "머리 위 색 공을 맞혀라 · 보호막은 쿠션 공으로 깬다", t: 3.5, mood: "boss" };
        break;
      }
      case "elite-spawn": {
        sfx.warn();
        const sub: Record<string, string> = {
          chief_jelly: "내려찍기를 피하고, 몸 색 공을 맞혀라",
          chameleon: "물줄기를 피하고, 몸 색 공을 맞혀라 (색이 바뀐다)",
          armored: "돌진을 블록으로 유인해 기절시켜라",
        };
        banner = { text: `ELITE · ${game.enemyDefs[e.kind]?.name ?? "엘리트"}`, sub: sub[e.kind] ?? "곁에서 터뜨리면 보물 상자", t: 2.5 };
        break;
      }
      case "eclipse":
        banner = { text: "월식!", sub: "잠깐 피해를 받지 않는다. 공격을 피해라", t: 2.4 };
        sfx.eclipse();
        dbg.eclipses = (dbg.eclipses ?? 0) + 1;
        break;
      case "eclipse-end":
        banner = { text: "월식 끝", sub: "다시 때릴 수 있다", t: 1.4 };
        sfx.eclipseEnd();
        break;
      case "boss-phase":
        banner = { text: "PHASE 2", sub: "공격이 빨라진다", t: 2 };
        break;
      case "weak-hit":
        fx.push({ kind: "ring", x: e.x, y: e.y, t: 0, life: 0.45, color: "#ffcf5a", radius: 70 });
        fx.push({ kind: "text", x: e.x, y: e.y - 30, t: 0, life: 1.1, color: "#ffcf5a", text: e.cushions > 0 ? `약점! ${e.cushions}쿠션` : "약점!" });
        shake = Math.min(16, shake + 6);
        hitStop = Math.max(hitStop, 0.06);
        sfx.pop(4, 1);
        break;
      case "groggy": {
        const t = game.enemies.find((x) => x.id === e.id);
        if (t) fx.push({ kind: "text", x: t.x, y: t.y - t.radius - 30, t: 0, life: 1.6, color: "#fff6b0", text: e.why === "crash" ? "쾅! 그로기" : "보호막 깨짐! 그로기" });
        shake = Math.min(18, shake + 8);
        hitStop = Math.max(hitStop, 0.1);
        sfx.chest();
        break;
      }
      case "shield-chip": {
        const t = game.enemies.find((x) => x.id === e.id);
        // 연달아 깎이면 앞 글자를 지운다 (두 글자가 겹쳐 "보보호막"으로 읽혔다)
        fx = fx.filter((f) => !(f.kind === "text" && f.text?.startsWith("보호막 ")));
        if (t) fx.push({ kind: "text", x: t.x, y: t.y + t.radius + 30, t: 0, life: 0.9, color: "#9fe3ff", text: e.left > 0 ? `보호막 ${e.left}` : "" });
        sfx.stick();
        break;
      }
      case "telegraph":
        if (e.act === "spotlight") sfx.beam();
        else sfx.warn();
        break;
      case "special-killed":
        if (e.rank === "boss") {
          bossDown = game.enemyDefs[e.kind]?.name ?? "보스";
          // 죽은 보스는 이 틱 끝에 목록에서 빠지므로 자리는 같은 틱의 보물 상자(보스 자리)로 찾는다
          const c = game.events.find((x) => x.type === "chest-drop" && x.kind === "boss");
          if (c && c.type === "chest-drop") {
            fx.push({ kind: "ring", x: c.x, y: c.y, t: 0, life: 0.9, color: "#ffcf5a", radius: 260 });
            fx.push({ kind: "ring", x: c.x, y: c.y, t: 0, life: 0.6, color: "#fff6b0", radius: 150 });
          }
          if (c && c.type === "chest-drop") {
            // 절정: 번쩍 → 겹겹이 늦게 터지는 고리 → 사방으로 쏟아지는 별
            fx.push({ kind: "flash", x: c.x, y: c.y, t: 0, life: 0.45, color: "#fff6b0", radius: 300 });
            fx.push({ kind: "rays", x: c.x, y: c.y, t: 0, life: 1.1, color: "#ffd84a", radius: 330 });
            // 몸이 깨지는 껍질 조각: 네 방울 색이 쏟아진다
            for (let k = 0; k < 20; k++) {
              const a = (k / 20) * Math.PI * 2 + Math.random() * 0.3;
              const sp = 220 + Math.random() * 260;
              fx.push({ kind: "shard", x: c.x + Math.cos(a) * 36, y: c.y + Math.sin(a) * 36, t: -Math.random() * 0.06, life: 1.1 + Math.random() * 0.4, color: PALETTE[(["red", "blue", "yellow", "green"] as const)[k % 4]!], radius: 16 + Math.random() * 18, ang: a, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 170 });
            }
            for (let k = 1; k <= 4; k++) fx.push({ kind: "ring", x: c.x, y: c.y, t: -0.18 * k, life: 0.8, color: k % 2 ? "#ff7ac3" : "#7fe7ff", radius: 200 + k * 110 });
            for (let k = 0; k < 36; k++) {
              const a = Math.random() * Math.PI * 2;
              const sp = 140 + Math.random() * 420;
              fx.push({ kind: "star", x: c.x, y: c.y, t: -Math.random() * 0.5, life: 0.9 + Math.random() * 0.5, color: k % 3 === 0 ? "#fff8e7" : "#ffe14d", radius: 8 + Math.random() * 8, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 80 });
            }
          }
          shake = Math.min(22, shake + 14);
          hitStop = Math.max(hitStop, 0.25);
          // 히트스톱 뒤 잠깐 느리게 (자동 점검에서는 건너뛴다)
          if (!botOnly()) slowMo = 0.9;
          choiceHold = 1.4;
          sfx.clear();
        } else {
          // 엘리트 처치: 상자가 떨어진 자리에 번쩍·고리·별 (전에는 일반 팝과 구별이 안 됐다)
          const c = game.events.find((x) => x.type === "chest-drop" && x.kind === "elite");
          if (c && c.type === "chest-drop") {
            fx.push({ kind: "flash", x: c.x, y: c.y, t: 0, life: 0.3, color: "#c9b6ff", radius: 150 });
            fx.push({ kind: "ring", x: c.x, y: c.y, t: 0, life: 0.6, color: "#c9b6ff", radius: 170 });
            fx.push({ kind: "ring", x: c.x, y: c.y, t: -0.12, life: 0.6, color: "#fff8e7", radius: 240 });
            for (let k = 0; k < 14; k++) {
              const a = Math.random() * Math.PI * 2;
              const sp = 120 + Math.random() * 260;
              fx.push({ kind: "star", x: c.x, y: c.y, t: 0, life: 0.7 + Math.random() * 0.3, color: k % 2 ? "#ffe14d" : "#fff8e7", radius: 7 + Math.random() * 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60 });
            }
            fx.push({ kind: "text", x: c.x, y: c.y - 80, t: 0, life: 1.2, color: "#ffe14d", text: "엘리트 처치!", size: 1.3 });
          }
          shake = Math.min(18, shake + 8);
          hitStop = Math.max(hitStop, 0.12);
        }
        break;
      case "wrapup-start":
        banner = bossDown
          ? { text: `${bossDown} 쓰러뜨림!`, sub: `마무리 ${RULES.stage.wrapUpSeconds}초 · 경험치 +${Math.round(RULES.stage.wrapUpXpBonus * 100)}%`, t: 3 }
          : { text: "마무리", sub: `${RULES.stage.wrapUpSeconds}초 동안 경험치 +${Math.round(RULES.stage.wrapUpXpBonus * 100)}%`, t: 2.5 };
        bossDown = "";
        break;
      case "bomb-pickup":
        sfx.bomb();
        break;
      case "milk-pickup":
        sfx.heal();
        break;
      case "shield-up":
        sfx.warn();
        banner = { text: "무지개 보호막", sub: `벽에 튕긴 공으로 쿠션 ${e.need}개를 채워 깨라`, t: 2.5, mood: "boss" };
        break;
      case "evolve":
        sfx.evolve();
        fx.push({ kind: "flash", x: game.player.x, y: game.player.y, t: 0, life: 0.5, color: "#ffe14d", radius: 220 });
        for (let k = 0; k < 3; k++) fx.push({ kind: "ring", x: game.player.x, y: game.player.y, t: -0.14 * k, life: 0.7, color: k === 1 ? "#ff7ac3" : "#ffe14d", radius: 120 + k * 80 });
        for (let k = 0; k < 24; k++) {
          const a = (k / 24) * Math.PI * 2;
          fx.push({ kind: "star", x: game.player.x, y: game.player.y, t: 0, life: 0.9, color: k % 2 ? "#ffe14d" : "#fff8e7", radius: 9, vx: Math.cos(a) * 240, vy: Math.sin(a) * 240 });
        }
        banner = { text: "EVOLVE!", sub: `${weaponName(e.weapon)} 진화`, t: 2.5, mood: "evolve" };
        break;
      case "level-up":
        levelUpFx(game, e.level);
        break;
      case "player-dead": {
        sfx.death();
        // 쓰러짐: 방울이 터지듯 번쩍·고리·빈 방울이 퍼지고, 잠깐 느려진 뒤에 결과 창
        const p = game.player;
        fx.push({ kind: "flash", x: p.x, y: p.y, t: 0, life: 0.35, color: "#ffffff", radius: 120 });
        for (let k = 0; k < 3; k++) fx.push({ kind: "ring", x: p.x, y: p.y, t: -0.15 * k, life: 0.8, color: k === 1 ? "#ff7ac3" : "#fff8e7", radius: 160 + k * 90 });
        for (let k = 0; k < 14; k++) {
          const a = Math.random() * Math.PI * 2;
          const sp = 80 + Math.random() * 200;
          fx.push({ kind: "bubble", x: p.x, y: p.y, t: 0, life: 0.9 + Math.random() * 0.4, color: "#fff8e7", radius: 8 + Math.random() * 10, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60 });
        }
        shake = Math.min(22, shake + 12);
        hitStop = Math.max(hitStop, 0.18);
        deathHold = botOnly() ? 0.3 : 1.3;
        // 쓰러지는 순간에는 떠 있던 배너를 지운다 (연출 위에 엘리트 배너가 겹쳤다)
        banner = null;
        slowMo = deathHold;
        break;
      }
      case "player-revive":
        sfx.revive();
        banner = { text: "ONE MORE!", sub: "두 번째 기회", t: 2 };
        break;
    }
  }
  // 업적: 연쇄·레벨·보스·진화·클리어가 있었을 때만 확인한다
  if (game.events.some((e) => e.type === "level-up" || e.type === "special-killed" || e.type === "evolve" || e.type === "stage-clear" || (e.type === "pop" && e.chainDepth + 1 >= THRESHOLD.chainEasy))) checkAchievements();
}

/* ───────────────────────── HUD ───────────────────────── */

interface BarRefs {
  root: HTMLElement;
  fill: HTMLElement;
  label: HTMLElement;
}
function bar(label: string, frac: number, color: string, text: string): BarRefs {
  const b = el("div", "bar");
  const fill = el("div", "fill");
  fill.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
  fill.style.background = color;
  const lab = el("span", "label", `${label} ${text}`);
  b.append(fill, lab);
  return { root: b, fill, label: lab };
}

/** 바뀔 때만 DOM을 건드린다 (같은 값을 다시 넣어도 스타일 계산이 다시 돈다) */
function setText(e: HTMLElement, t: string): void {
  // 영어 화면은 글이 옮겨져 있으니 원문(koText)과 견준다. textContent와 견주면 매 프레임 다시 썼다
  if (koText(e) !== t) e.textContent = t;
}
function setBar(b: BarRefs, frac: number, text: string, color?: string): void {
  const w = `${Math.max(0, Math.min(1, frac)) * 100}%`;
  if (b.fill.style.width !== w) b.fill.style.width = w;
  // style.background는 rgb()로 바뀌어 읽히므로 넣은 값을 따로 기억해 비교한다
  if (color && b.fill.dataset.c !== color) {
    b.fill.dataset.c = color;
    b.fill.style.background = color;
  }
  setText(b.label, text);
}

/**
 * HUD는 구조(무기 목록, 보스 막대, 색 공 칸)가 바뀔 때만 새로 만들고, 그 밖에는 글자·막대 길이만 바꾼다.
 * 예전에는 10Hz마다 통째로 다시 만들어 폰에서 스타일·배치 계산이 프레임을 가끔 늦췄다 (docs/2026-11-24-성능.md). 보이는 것은 같다.
 */
interface HudRefs {
  sig: string;
  hp: BarRefs;
  goal: HTMLElement;
  gold: HTMLElement;
  chests: HTMLElement;
  boss: BarRefs | null;
  lv: BarRefs;
  whistle: HTMLElement;
  cur: HTMLElement | null;
  next: HTMLElement | null;
}
let hudRefs: HudRefs | null = null;
/** 위쪽 HUD의 아래 끝 (CSS 픽셀). 판 위의 글이 이 아래에서 뜬다 */
let hudTop = 0;
let hudTick = 0;
function renderHud(game: Game): void {
  hudTick++;
  if (hudTick % 6 !== 0) return; // 10Hz면 충분하다
  const p = game.player;
  const st = game.stage!;
  const lvFrom = xpTotalFor(p.level);
  const lvTo = xpTotalFor(p.level + 1);
  let goal: string;
  // 쓰러진 뒤에는 위쪽 안내를 지운다 (쓰러지는 연출 위에 "BOSS 등장까지"가 남았다)
  if (game.player.hp <= 0) goal = "";
  else if (game.phase === "wrapup") goal = `마무리 ${Math.max(0, Math.ceil(game.wrapUpAt + RULES.stage.wrapUpSeconds - game.time))}초`;
  else if (st.clear === "boss") {
    const boss = game.enemies.find((e) => e.rank === "boss");
    goal = boss
      ? `BOSS ${Math.ceil(Math.max(0, boss.hp))}/${Math.round(boss.maxHp)}`
      : game.stats.bossKilled > 0
        ? "BOSS CLEAR!"
        : `BOSS 등장까지 ${Math.max(0, Math.ceil((st.boss?.at ?? 0) - game.time))}초`;
  } else if (st.clear === "elites") goal = `ELITE ${game.stats.elitesKilled}/${st.elites?.length ?? 0}`;
  else goal = `${Math.floor(Math.max(0, st.duration - game.time) / 60)}:${String(Math.floor(Math.max(0, st.duration - game.time) % 60)).padStart(2, "0")}`;
  const boss = game.enemies.find((e) => e.rank === "boss");
  // 좁은 화면(폰)에서는 갈래 이름을 빼고 짧게: 무기 6개면 목록이 네 줄이 되어 화면 아래를 많이 가렸다 (갈래는 일시정지 화면에서 본다)
  const narrow = innerWidth <= 520;
  const weaponTexts = game.weapons.map((w) => (narrow ? `${weaponName(w.def.id)} ${w.level.lv === "evo" ? "★" : w.level.lv}` : `${ownedName(w)} ${w.level.lv === "evo" ? "진화" : `Lv${w.level.lv}`}`));
  const sig = `${boss ? "B" : ""}|${game.ball ? "ball" : ""}|${run?.stageIndex ?? 0}|${forkNow() ?? ""}|${weaponTexts.join(",")}`;
  const hpText = `${Math.ceil(Math.max(0, p.hp))}/${Math.round(p.maxHp)}`;
  const lvFrac = (game.stats.xp - lvFrom) / Math.max(1, lvTo - lvFrom);
  const bossColor = boss ? PALETTE[boss.color === "rainbow" ? "yellow" : boss.color] : "";
  const whistleText = p.whistleCd > 0 ? `입바람 ${Math.ceil(p.whistleCd)}초` : "입바람 준비";
  const goldText = `골드 ${Math.floor(p.gold)}`;
  if (!hudRefs || hudRefs.sig !== sig || !hud.firstChild) {
    const top = el("div", "top");
    const hp = bar("HP", p.hp / p.maxHp, "#ff5470", hpText);
    const goalEl = el("div", "goal", goal);
    const goldEl = el("span", "", goldText);
    const chestsEl = el("span", "chests-hud", "");
    const right = el("div", "gold");
    right.append(chestsEl, goldEl);
    // 지금 몇 스테이지인지 (하드 모드면 HARD도) 목표 위에 작게 보여 준다
    const mid = el("div", "mid");
    const tag = el("div", run?.hard ? "stage-tag hard" : "stage-tag", `${run?.daily ? `${challengeName(run.daily)} · ` : ""}${run?.hard ? "HARD · " : ""}${run?.endless ? "끝없는 밤 · " : ""}STAGE ${(run?.stageIndex ?? 0) + 1}`);
    if (stageNews) tag.append(el("span", "news", ` · ${stageNews.name}`));
    if (stageDare) tag.append(el("span", "dare", ` · ${DARES[stageDare].name}`));
    const way = forkNow();
    if (way) {
      const chip = el("span", `way ${way}`, FORK_NAME[way]);
      chip.title = FORK_NAME[way];
      const ic = icon(`fork_${way}`);
      if (ic) chip.prepend(ic);
      tag.append(chip);
    }
    missionEl = el("span", "news", missionText());
    tag.append(missionEl);
    mid.append(tag, goalEl);
    top.append(hp.root, mid, right);
    const bottom = el("div", "bottom");
    const bossBar = boss ? bar("BOSS", boss.hp / boss.maxHp, bossColor, "") : null;
    if (bossBar) bottom.append(bossBar.root);
    const lv = bar(`Lv${p.level}`, lvFrac, "#7ee8ff", "");
    bottom.append(lv.root);
    const ws = el("div", "weapons");
    game.weapons.forEach((w, k) => {
      const chip = el("span", "w", weaponTexts[k]);
      const ic = icon(w.def.id, w.level.lv === "evo");
      if (ic) chip.prepend(ic);
      ws.append(chip);
    });
    const whistle = el("span", "w whistle-cd", whistleText);
    ws.append(whistle);
    let cur: HTMLElement | null = null;
    let next: HTMLElement | null = null;
    if (game.ball) {
      const ball = el("span", "w balls");
      cur = el("span", "dot", "");
      next = el("span", "dot", "");
      ball.append(el("span", "", "공"), cur, el("span", "", "다음"), next);
      ws.append(ball);
    }
    bottom.append(ws);
    hud.replaceChildren(top, bottom);
    hudRefs = { sig, hp, goal: goalEl, gold: goldEl, chests: chestsEl, boss: bossBar, lv, whistle, cur, next };
    hudTop = top.getBoundingClientRect().bottom;
    // 터치 버튼(입바람·바꾸기)은 아래 HUD 위에 놓는다 (보스 막대·무기 두 줄이면 입바람 버튼이 보스 막대를 가리던 것)
    document.documentElement.style.setProperty("--hud-bottom", `${Math.ceil(innerHeight - bottom.getBoundingClientRect().top)}px`);
  }
  const r = hudRefs;
  setBar(r.hp, p.hp / p.maxHp, `HP ${hpText}`);
  setText(r.goal, goal);
  setText(r.gold, goldText);
  const heldBoss = game.held.filter((k) => k === "boss").length;
  const heldElite = game.held.length - heldBoss;
  setText(r.chests, game.held.length > 0 ? `🎁${heldElite > 0 ? `×${heldElite}` : ""}${heldBoss > 0 ? ` ★보스×${heldBoss}` : ""}  ` : "");
  r.chests.classList.toggle("has-boss", heldBoss > 0);
  if (r.boss && boss) setBar(r.boss, boss.hp / boss.maxHp, "BOSS ", bossColor);
  setBar(r.lv, lvFrac, `Lv${p.level} `);
  setText(r.whistle, whistleText);
  if (game.ball && r.cur && r.next) {
    // 색만으로 알리지 않게 점 안에 모양 표식 (● ■ ▲ ◆, web/index.html)
    if (r.cur.dataset.c !== game.ball.current) r.cur.dataset.c = game.ball.current;
    if (r.next.dataset.c !== game.ball.next) r.next.dataset.c = game.ball.next;
    const c = PALETTE[game.ball.current as keyof typeof PALETTE];
    const n = PALETTE[game.ball.next as keyof typeof PALETTE];
    if (r.cur.style.getPropertyValue("--c") !== c) r.cur.style.setProperty("--c", c);
    if (r.next.style.getPropertyValue("--c") !== n) r.next.style.setProperty("--c", n);
  }
}

/* ───────────────────────── 루프 ───────────────────────── */

/**
 * 그리기 해상도 (캔버스 픽셀 / CSS 픽셀). 처음에는 기기 배율(최대 2)이고, 느린 기기에서만 낮춘다 (web/quality.ts).
 * 성능 점검(tools/perf.ts, CPU 감속)에서 병목은 시뮬·그리기 코드가 아니라 칠하는 픽셀 수였다.
 * 빠른 기기에서는 해상도가 그대로라 화면이 전과 같다. 시뮬(결정론)에는 영향이 없다.
 */
const MAX_RENDER_SCALE = Math.min(2, window.devicePixelRatio || 1);
const FX_KEY = "pop-shepherd-effects";
let fxMode: FxMode = (() => {
  try {
    const v = localStorage.getItem(FX_KEY) as FxMode | null;
    return v && FX_MODES.includes(v) ? v : "auto";
  } catch {
    return "auto";
  }
})();
const quality = newQuality(MAX_RENDER_SCALE);
/** 창에 초점이 있는가, 마지막으로 돌아온 시각 (화질 판정에서 뺄 프레임) */
let appFocused = true;
let returnedAt = -Infinity;
/** 처음 단계부터 다시 잰다 (새 판, 설정 바꿈) */
function resetQuality(): void {
  Object.assign(quality, newQuality(MAX_RENDER_SCALE));
  applyEffects();
  resize();
}
function applyEffects(): void {
  setLowEffects(lowEffects(quality, fxMode));
  // 메뉴의 움직임(해금·진화 연출)도 효과 줄이기를 따른다
  document.body.classList.toggle("low-fx", lowEffects(quality, fxMode));
}
function setFxMode(mode: FxMode): void {
  fxMode = mode;
  try {
    localStorage.setItem(FX_KEY, mode);
  } catch {
    // 기억하지 못해도 지금은 적용된다
  }
  // 설정을 바꾸면 처음부터 다시 맞춘다
  resetQuality();
}

function adaptResolution(gap: number): void {
  if (adapt(quality, gap, fxMode, MAX_RENDER_SCALE)) {
    resize();
    applyEffects();
  }
}

function resize(): void {
  const dpr = quality.scale;
  canvas.width = Math.round(canvas.clientWidth * dpr);
  canvas.height = Math.round(canvas.clientHeight * dpr);
}
addEventListener("resize", resize);
// 창 크기 이벤트 없이 캔버스 폭이 바뀔 때도 있다 (메뉴의 세로 스크롤 막대가 생기고 없어질 때)
new ResizeObserver(() => resize()).observe(canvas);
// 창 크기가 바뀌면 아래 HUD 높이(--hud-bottom)를 다시 잰다
addEventListener("resize", () => (hudRefs = null));
// 게임패드가 빠지면(배터리·케이블) 판을 멈추고 눌린 것으로 남은 던지기를 푼다
addEventListener("gamepaddisconnected", () => {
  keys.delete("PadThrow");
  if (screen === "play" && !paused && !choiceShown && !auto) renderPause();
});
// 큰 모니터에서 메뉴·HUD가 작아 보이지 않게 화면 높이에 맞춰 키운다 (900px 아래는 그대로)
addEventListener("resize", applyUiScale);
applyUiScale();
applyEffects();
resize();

let last = performance.now();
let acc = 0;
let clock = 0;
const DT = 1 / RULES.tickHz;

/**
 * 프레임 시간 측정 (성능 점검용, window.__pop.perf). sim = 시뮬 틱(step+이벤트), draw = 월드 그리기,
 * hud = HUD DOM, gap = 앞 프레임과의 간격(브라우저 그리기 포함). __pop.perfReset()으로 0부터.
 */
const perf = { frames: 0, steps: 0, sim: 0, draw: 0, hud: 0, total: 0, maxTotal: 0, gaps: [] as number[] };
function perfReset(): void {
  Object.assign(perf, { frames: 0, steps: 0, sim: 0, draw: 0, hud: 0, total: 0, maxTotal: 0, gaps: [] });
}

function frame(now: number): void {
  padMenu(now);
  setMusicMood(screen === "play" && !paused ? "play" : "menu");
  const t0 = performance.now();
  if (g && screen === "play" && !paused) {
    perf.gaps.push(now - last);
    if (measurable({ gap: now - last, playing: overlay.hidden, focused: appFocused && document.hasFocus(), sinceReturn: now - returnedAt })) adaptResolution(now - last);
  }
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  let tSim = 0;
  let tDraw = 0;
  let tHud = 0;
  clock += dt;
  if (g && screen === "play") {
    if (hitStop > 0) hitStop = Math.max(0, hitStop - dt);
    else if (!paused && !freeze && (g.choices.length === 0 || (g.choiceWait = waitingForChain(g)))) {
      acc += dt * (auto?.speed ?? 1) * (slowMo > 0 ? 0.3 : 1);
      if (slowMo > 0) slowMo = Math.max(0, slowMo - dt);
      let n = 0;
      const maxSteps = 5 * (auto?.speed ?? 1);
      const s0 = performance.now();
      while (acc >= DT && n < maxSteps) {
        prevEnemies = g.enemies;
        step(g, readInput());
        if (run && !g.player.dead && g.player.hp < g.player.maxHp * LOW_HP) run.lowTime = (run.lowTime ?? 0) + DT;
        handleEvents(g);
        chargeSounds(g);
        acc -= DT;
        n++;
        if (g.choices.length > 0) {
          g.choiceWait = waitingForChain(g);
          if (!g.choiceWait) break;
        }
        if (g.phase === "cleared" || g.phase === "failed") break;
      }
      tSim = performance.now() - s0;
      perf.steps += n;
      if (n >= maxSteps) acc = 0;
    }
    // 클리어(보스 처치 포함) 연출이 끝난 뒤에 레벨업 창을 띄운다: 보스 바가 남아 보이는데 창부터 뜨고 고르면 갑자기 클리어되던 문제 (11/25)
    if (g.phase === "cleared" && clearHold > 0 && !paused) clearHold -= dt;
    const holding = g.phase === "cleared" && clearHold > 0;
    if (choiceHold > 0) choiceHold = Math.max(0, choiceHold - dt);
    if (g.choices.length === 0) levelWait = null;
    else g.choiceWait = waitingForChain(g);
    if (g.choices.length > 0 && !choiceShown && !paused && !holding && choiceHold <= 0 && !g.choiceWait) renderChoice();
    if (g.choices.length === 0 && !paused) {
      if (g.phase === "cleared") {
        if (!holding) endStage();
      }
      else if (g.phase === "failed" || g.player.dead) {
        if (deathHold > 0) deathHold -= dt;
        else finishRun(false);
      }
    }
  }
  if (screen !== "play") {
    // 메뉴가 떠 있는 동안 다음 바닥을 조금씩 칠해 둔다
    const next = screen === "shop" && run ? run.stageIndex + 1 : 0;
    prepareFloor(next + 1, run && screen === "shop" && !isLastStage() ? (stageDef(next).night ?? 0) : 0, canvas.width, canvas.height);
  }
  if (auto) autoTick(dt);
  for (const f of fx) f.t += dt;
  // 상자·갈림길·정비 창이 뜨면 판의 글은 지운다 ("LEVEL 21!"이 창 뒤로 비쳤다)
  if (screen === "shop") fx = fx.filter((f) => f.kind !== "text");
  fx = fx.filter((f) => f.t < f.life);
  if (banner) banner.t -= dt;
  if (g && screen === "play" && tutorialMayShow(hint) && hintQueue.length > 0 && g.time >= hintQueue[0]![0]) hint = { text: hintQueue.shift()![1](), t: 7 };
  const playShown = screen === "play" && overlay.hidden;
  if (playShown && !hint && toasts.length > 0) hint = { text: toasts.shift()!, t: 4, toast: true };
  if (hint && playShown) {
    hint.t -= dt;
    if (hint.t <= 0) hint = null;
  }
  const hintEl = $("hint");
  hintEl.hidden = !(hint && playShown); // 카드·일시정지 창 뒤에 비치지 않게
  hintEl.classList.toggle("award", hint?.text.startsWith("업적 달성") === true);
  if (hint && koText(hintEl) !== hint.text) hintEl.textContent = hint.text;
  if (banner && banner.t <= 0) banner = null;
  hitFlash = Math.max(0, hitFlash - dt);
  shake = Math.max(0, shake - dt * 40);

  if (g) {
    const v = computeView(g, canvas.width, canvas.height);
    view = v;
    // 보이는 월드 크기를 시뮬에 알려 준다: 적이 화면 밖에서 나타나고, 폭탄은 보이는 범위를 지운다
    g.view = { w: Math.max(RULES.view.w * 0.5, canvas.width / v.scale), h: Math.max(RULES.view.h * 0.5, canvas.height / v.scale) };
    // 화면 흔들림: 팝·피격 때 잠깐 (줄인 움직임 설정이면 끈다)
    const calm = (REDUCED_MOTION?.matches ?? false) || lowEffects(quality, fxMode);
    const sv = calm || !shakeOn || shake <= 0 ? v : { ...v, ox: v.ox + (Math.random() - 0.5) * shake * v.scale, oy: v.oy + (Math.random() - 0.5) * shake * v.scale };
    if (g.ball && screen === "play") {
      aimTick++;
      if (!aimCache || aimTick % 6 === 0) {
        const ready = new Set<number>();
        for (const c of readyClusters(g, g.ball.current, 2)) for (const id of c.ids) ready.add(id);
        aimCache = { x: 0, y: 0, ready, line: true, cushions: 1 };
      }
      const a = aimPoint();
      if (a && aimCache) {
        aimCache.x = a.x;
        aimCache.y = a.y;
        // 조준 가이드: 스테이지 1은 끝까지, 2~3은 처음 25초만, 그 뒤로는 손에 든 공만 보인다.
        // 큐(당구사)는 늘 보이고 쿠션 3번까지 꺾인 길을 보여 준다
        const si = run?.stageIndex ?? 0;
        const cue = g.player.trait === "three_cushion";
        aimCache.line = cue || si === 0 || (si <= 2 && g.time < AIM_GUIDE_SECONDS);
        aimCache.cushions = cue ? 3 : 1;
      }
    } else aimCache = null;
    const zones = topZones(v.scale);
    setTextZones(zones.all);
    const d0 = performance.now();
    drawWorld(ctx, g, sv, fx, clock, aimCache);
    tDraw = performance.now() - d0;
    // 효과를 줄였으면 화면 전체를 덮는 번쩍임은 건너뛴다
    if (hitFlash > 0 && !lowEffects(quality, fxMode)) {
      ctx.fillStyle = `rgba(255,60,60,${hitFlash})`;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (g && screen === "play" && !g.player.dead && g.player.hp < g.player.maxHp * 0.3) {
      // 체력 30% 아래: 화면 가장자리가 붉게 맥박친다 (낮을수록 진하게)
      const low = 1 - g.player.hp / (g.player.maxHp * 0.3);
      // 가운데는 맑게, 가장자리만 (처음에는 화면 전체가 어두워져 가장자리의 방울과 예고가 안 보였다)
      const a = (0.16 + 0.2 * low) * (0.6 + 0.4 * Math.sin(clock * (5 + 4 * low)));
      if (lowEffects(quality, fxMode)) {
        // 효과를 줄였으면 그러데이션 대신 가장자리 띠만 (체력 경고는 남긴다)
        const t = Math.round(Math.min(canvas.width, canvas.height) * 0.025);
        ctx.fillStyle = `rgba(255,40,80,${(a + 0.2).toFixed(3)})`;
        ctx.fillRect(0, 0, canvas.width, t);
        ctx.fillRect(0, canvas.height - t, canvas.width, t);
        ctx.fillRect(0, t, t, canvas.height - t * 2);
        ctx.fillRect(canvas.width - t, t, t, canvas.height - t * 2);
      } else {
      const grd = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, Math.min(canvas.width, canvas.height) * 0.62, canvas.width / 2, canvas.height / 2, Math.hypot(canvas.width, canvas.height) / 2);
      grd.addColorStop(0, "rgba(255,40,80,0)");
      grd.addColorStop(1, `rgba(255,40,80,${a.toFixed(3)})`);
      ctx.fillStyle = grd;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
    if (banner && screen === "play") {
      // 바쁜 화면 위에서도 읽히게: 어두운 띠를 깔고, 부제가 화면보다 넓으면 " · "에서 줄을 나눈다 (휴대폰 세로)
      ctx.textAlign = "center";
      ctx.globalAlpha = Math.min(1, banner.t * 2);
      // 세로 화면(휴대폰)은 플레이어가 화면 가운데라 배너를 더 위로 (첫 공격 예고를 가리지 않게)
      // 끝 카운트다운 숫자(위쪽)가 떠 있으면 그 아래로 내린다 (돌풍 배너가 숫자에 가렸다)
      const cy = zones.bannerY;
      const subFont = `${Math.round(22 * v.scale)}px "Gowun Dodum", sans-serif`;
      ctx.font = subFont;
      // 영어는 통째로 옮긴 뒤에 나눈다 (한국어를 먼저 나누면 " · "이 든 문구가 표와 안 맞았다)
      const sub = currentLang() === "en" ? translate(banner.sub) : banner.sub;
      let lines = sub ? [sub] : [];
      if (sub && ctx.measureText(sub).width > canvas.width * 0.9) {
        // 넘치면 " · "에서 나누되 한 줄에 들어가는 만큼 묶는다 (하나씩 쌓으니 다섯 줄이 주인공을 덮었다)
        lines = [];
        for (const part of sub.split(" · ")) {
          const joined = lines.length > 0 ? `${lines[lines.length - 1]} · ${part}` : part;
          if (lines.length > 0 && ctx.measureText(joined).width <= canvas.width * 0.86) lines[lines.length - 1] = joined;
          else lines.push(part);
        }
      }
      bannerLines = lines.length;
      const lh = 30 * v.scale;
      const top = cy - 50 * v.scale;
      const h = 66 * v.scale + lines.length * lh;
      ctx.fillStyle = "rgba(16,12,48,0.72)";
      ctx.fillRect(0, top, canvas.width, h);
      // 띠 위아래 줄: 보통은 분홍, 보스는 붉은 굵은 줄, 진화는 금색
      ctx.fillStyle = banner.mood === "boss" ? "#ff4d6d" : banner.mood === "evolve" ? "#ffe14d" : "#ff7ac3";
      const edge = (banner.mood ? 7 : 3) * v.scale;
      ctx.fillRect(0, top, canvas.width, edge);
      ctx.fillRect(0, top + h - edge, canvas.width, edge);
      ctx.font = `${Math.round(48 * v.scale)}px Jua, "Gowun Dodum", sans-serif`;
      ctx.lineJoin = "round";
      ctx.lineWidth = 8 * v.scale;
      ctx.strokeStyle = "#170f3a";
      ctx.strokeText(banner.text, canvas.width / 2, cy);
      ctx.fillStyle = banner.mood === "boss" ? "#ff8fa3" : "#ffe14d";
      ctx.fillText(banner.text, canvas.width / 2, cy);
      ctx.lineJoin = "miter";
      ctx.font = subFont;
      ctx.fillStyle = "#fff8e7";
      lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, cy + 38 * v.scale + i * lh));
      ctx.globalAlpha = 1;
    }
    drawCountdown(g, v.scale);
    // 연쇄가 끊겼으면 총합을 띄운다
    if (chainRun && g.time - chainRun.t > RULES.chain.window + 0.6) {
      if (chainRun.depth >= CHAIN_SUMMARY_FROM) chainSummary = { text: `연쇄 ×${chainRun.depth} · 방울 ${chainRun.pops}`, t: 1.8, big: chainRun.depth >= 8 };
      if (auto && chainRun.depth >= CHAIN_SUMMARY_FROM) dbg.log.push(`연쇄 총합 s${(run?.stageIndex ?? 0) + 1} ×${chainRun.depth} 방울 ${chainRun.pops}`);
      // 연쇄 도전 집계
      if (mission && !mission.done && !mission.cushion && chainRun.depth >= MISSION.depth) {
        mission.got++;
        if (mission.got >= mission.need) missionWin(g);
        if (missionEl) missionEl.textContent = missionText();
      }
      chainRun = null;
    }
    // 통통의 도전: 쿠션 팝 횟수
    if (mission && mission.cushion && !mission.done && g.stats.cushionPops !== mission.got) {
      mission.got = g.stats.cushionPops;
      if (mission.got >= mission.need) missionWin(g);
      if (missionEl) missionEl.textContent = missionText();
    }
    if (chainSummary) {
      chainSummary.t -= dt;
      if (chainSummary.t <= 0) chainSummary = null;
      else {
        // 화면 위쪽 고정 자리 (시계 아래): 처음에 크게 떴다가 자리 잡고, 끝에 옅어진다
        const age = 1.8 - chainSummary.t;
        const k = 1 + 0.5 * Math.max(0, 1 - age / 0.18);
        ctx.save();
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.globalAlpha = Math.min(1, chainSummary.t / 0.4);
        ctx.font = `${Math.round((chainSummary.big ? 40 : 30) * v.scale * k)}px Jua, "Gowun Dodum", sans-serif`;
        ctx.lineJoin = "round";
        ctx.lineWidth = 8 * v.scale;
        ctx.strokeStyle = "rgba(23,15,58,0.95)";
        const cy = zones.summaryY;
        ctx.strokeText(chainSummary.text, canvas.width / 2, cy);
        ctx.fillStyle = chainSummary.big ? "#ff7ac3" : "#ffe14d";
        ctx.fillText(chainSummary.text, canvas.width / 2, cy);
        ctx.restore();
      }
    }
    const h0 = performance.now();
    if (screen === "play") renderHud(g);
    tHud = performance.now() - h0;
  } else {
    // 메뉴 배경: 방울 나라의 밤(달 방울·별·언덕) 위로 천천히 떠오르는 방울 떼
    drawMenuBackdrop(ctx, clock, nightMenu);
    drawDecor(ctx, shownDecor(save), clock);
    const colors = ["red", "blue", "yellow", "green"] as const;
    const ms = Math.max(1, Math.min(canvas.width, canvas.height) / 720);
    ctx.globalAlpha = 0.6;
    for (let i = 0; i < 28; i++) {
      const r = (18 + (i % 3) * 7) * ms;
      const span = canvas.height + r * 4;
      const y = canvas.height + r * 2 - ((i * 97 * ms + clock * (22 + (i % 5) * 8) * ms) % span);
      const x = ((i * 173 * ms) % canvas.width) + Math.sin(clock * 0.8 + i) * 14 * ms;
      if (!drawBubble(ctx, colors[i % 4]!, x, y, r, true)) {
        ctx.fillStyle = PALETTE[colors[i % 4]!];
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  hud.hidden = screen !== "play";
  // 메뉴에서는 뒤 배경 그림이 보이게 덮개를 옅게 한다 (판 안에서는 방울이 가려지게 짙게)
  overlay.classList.toggle("over-menu", screen !== "play");
  $("whistle").hidden = screen !== "play";
  $("swap").hidden = screen !== "play" || !g?.ball;
  $("pausebtn").hidden = screen !== "play" || paused || choiceShown;
  if (g && screen === "play" && !paused) {
    const total = performance.now() - t0;
    perf.frames++;
    perf.sim += tSim;
    perf.draw += tDraw;
    perf.hud += tHud;
    perf.total += total;
    perf.maxTotal = Math.max(perf.maxTotal, total);
  }
  requestAnimationFrame(frame);
}

/* ───────────────────────── 자동 플레이 (점검용) ───────────────────────── */

/**
 * 자동 플레이: 주소가 #auto 로 시작하면 봇이 실제 화면에서 런을 한다 (조작·카드·갈래·상점 버튼까지 실제 UI로).
 * #auto-cue-s15-x4 처럼 캐릭터, 시작 스테이지(s), 속도 배율(x)을 붙일 수 있다. -coh0 / -flock 은 응집 시험안(11/25). 시험 판이라 기록에 남지 않는다.
 * #auto-rec-x8 은 메타 흐름 점검용: 바로 시작하지 않고 제목 화면에서 기다린다. 메뉴(시작·캐릭터·영구 강화)는
 * 점검 도구(tools/metaflow.ts)가 실제 버튼으로 누르고, 판 안(카드·갈래·상점)만 봇이 한다. 이 판은 기록·코인에 남는다.
 * 점검 도구(Playwright)는 window.__pop 으로 상태를 읽는다.
 */
interface AutoState {
  character: string;
  stage: number;
  speed: number;
  hard?: boolean;
  lock?: boolean;
  /** 점검용: 방울 나라 소식을 끈다 (-nonews) */
  nonews?: boolean;
  /** 점검용: 끝없는 밤 (-endless). -s16 이상은 15스테이지 빌드로 시작한다 */
  endless?: boolean;
  /** 점검용: 봇이 상점에서 늘 도전 카드를 건다 (-tough, -spicy) */
  dare?: Dare;
  /** 점검용: 체력을 계속 채워 쓰러지지 않는다 (-god, 긴 판의 메모리·프레임 점검) */
  god?: boolean;
  /** 다음 UI 동작까지 남은 시간 (사람처럼 조금 기다렸다 누른다) */
  wait: number;
  runs: number;
  /** 기록에 남는 판 (메타 흐름 점검) */
  rec: boolean;
  /** 업적·도감·선물·연출까지 사람처럼 */
  human?: boolean;
}
let auto: AutoState | null = null;
/** 점검 봇인가: 업적·도감·첫 판 선물·연출을 뺀다. -human을 붙이면 사람처럼 모두 센다 (흐름 점검용) */
const botOnly = (): boolean => !!auto && !auto.human;

interface PopDebug {
  screen: string;
  stage: number;
  time: number;
  hp: number;
  maxHp: number;
  level: number;
  enemies: number;
  balls: number;
  fps: number;
  result: { won: boolean; reached: number; level: number } | null;
  runs: number;
  log: string[];
  /** 보스·엘리트 공격 예고 수, 보스 상태 (스크린샷 시점 고르기용): "" | "walk" | "groggy" | "shield" */
  hazards: number;
  boss: string;
  /** 그리기 해상도 (느린 기기에서 낮아진다) */
  renderScale: number;
  /** 지금 판의 캐릭터와 능력치 (영구 강화가 실제로 붙었는지 확인용) */
  player: { character: string; maxHp: number; revives: number; gold: number; stats: Record<string, number> } | null;
  /** 반사벽 중 가장 빨리 사라지는 벽의 남은 시간 (없으면 −1), 게임 단계 (스크린샷 시점 고르기용) */
  wallT: number;
  phase: string;
  /** 점검용(스크린샷 시점): 짝꿍 방울 수, 들고 다니는 범퍼 방패 수, 보조 공 수, 색 웅덩이 수 */
  dogs?: number;
  carried?: number;
  aux?: number;
  puddle?: number;
  /** 점검용: 바닥의 색 폭탄 수 */
  bombs?: number;
  /** 점검용(스크린샷 시점): 바꿔치기가 일어난 횟수 */
  swaps?: number;
  /** 점검용(tools/input-check.mjs): 받아들여진 던지기·공 바꾸기·입바람 횟수 */
  throws?: number;
  ballSwaps?: number;
  whistles?: number;
  /** 점검용(영상 시점): 월식이 시작된 횟수 */
  eclipses?: number;
  /** 점검용: 언 방울 수, 도화선이 타는 폭죽 통 수, 부채 바람을 부친 횟수 */
  frozen?: number;
  kegs?: number;
  wired?: number;
  flowers?: number;
  yoyos?: number;
  fans?: number;
  /** 점검용: 지금 판에 무기를 준다 (스크린샷용, 예: give("whirlwind", 6, "A")) */
  give: (id: string, lv: number | "evo", branch?: string | null) => void;
  /** 점검용: 플레이어 무기 범위(area) 배율을 바꾼다 (범위 상한 확인용) */
  setArea: (a: number) => void;
  /** 점검용: 경험치를 더해 레벨업 창을 띄운다 */
  xp: (n: number) => void;
  /** 점검용: 지금 자리에서 보스 상자를 연다 */
  chest: () => void;
  /** 점검용: 스테이지 시계를 t초로 옮긴다 (카운트다운 확인용) */
  seek: (t: number) => void;
  /** 점검용(화면 확인): 지금 스테이지의 목표를 바로 채운다. 체력도 크게 */
  win: () => void;
  /** 점검용: 모아 둔 상자를 늘린다 / 패시브를 준다 */
  hold: (kind: "elite" | "boss") => void;
  passive: (id: string) => void;
  /** 점검용: 정비 상점을 연다 */
  shop: () => void;
  /** 점검용: 캐릭터로 새 판을 시작한다 */
  start: (character: string) => void;
  /** 점검용: 연쇄 표시 장면을 놓고 시뮬을 멈춘다. "chain" 빨강 팝 → 파랑 연쇄, "miss" 같은 색 하나에 맞음, "bounce" 다른 색에 맞음 */
  chainScene: (kind: "chain" | "miss" | "bounce") => void;
  /** 점검용: 멈춘 시뮬을 n틱 진행 (이벤트 연출 포함). 인자 없이 풀면 계속 진행 */
  tick: (n: number) => void;
  freeze: () => void;
  thaw: () => void;
}
const dbg: PopDebug = {
  screen: "", stage: 0, time: 0, hp: 0, maxHp: 0, level: 0, enemies: 0, balls: 0, fps: 0, result: null, runs: 0, log: [], hazards: 0, boss: "", player: null, renderScale: 0, wallT: -1, phase: "",
  give: (id, lv, branch = null) => {
    const def = WEAPONS[id];
    if (!g || !def) return;
    g.weapons = g.weapons.filter((w) => w.def.id !== id);
    g.weapons.push(makeWeapon(def, lv, branch));
  },
  setArea: (a) => {
    if (g) g.player.stats.area = a;
  },
  xp: (n) => {
    if (g) g.stats.xp += n;
  },
  chest: () => {
    if (g) openChest(g, { x: g.player.x, y: g.player.y, kind: "boss" } as never);
  },
  hold: (kind) => {
    if (g) g.held.push(kind);
  },
  passive: (id) => {
    if (g) addPassive(g, id);
  },
  win: () => {
    if (!g?.stage) return;
    g.player.maxHp = g.player.hp = 1e9;
    g.stats.bossKilled = 2;
    g.stats.elitesKilled = g.stage.elites?.length ?? 0;
    if ((g.stage.clear ?? "survive") === "survive") dbg.seek(-0.2);
  },
  seek: (t) => {
    if (g) {
      if (t < 0 && g.stage) t = g.stage.duration + t; // 음수면 끝에서부터 (seek(-5) = 남은 5초)
      g.tick = Math.floor(t * RULES.tickHz);
      g.time = g.tick / RULES.tickHz;
    }
  },
  shop: () => {
    if (!g || !run) return;
    g.player.gold = 99999;
    shop = openShop(g, { extraSlots: run.meta.specials.shopSlots, freeRerolls: run.meta.specials.freeRerolls });
    screen = "shop";
    renderShop();
  },
  start: (character) => startRun(character),
  chainScene: (kind) => {
    if (!g) return;
    const p = g.player;
    const ox = p.x - 330;
    const oy = p.y - 90;
    g.enemies = [];
    fx = [];
    banner = null;
    hint = null;
    lastPop = null;
    const at = (color: "red" | "blue" | "green" | "yellow", x: number, y: number) => {
      const e = spawnEnemy(g!, "jelly", color, ox + x, oy + y);
      e.speed = 0;
      return e;
    };
    const fire = (e: ReturnType<typeof at>, knock: number, src: Parameters<typeof launch>[4]) => launch(e, 1, 0, knock, src);
    if (kind === "chain") {
      // 빨강 3마리 팝 → 파란 하나가 연쇄로 날아가 파란 둘에 부딪친다. 아래 두 줄: 입바람·무기로 날린(연쇄 불가) 적
      const r0 = at("red", 0, 0);
      at("red", 45, 0);
      at("red", 72, 0);
      at("blue", 140, 0);
      at("blue", 340, 0);
      at("blue", 368, 0);
      fire(r0, 700, { chainDepth: 0, chainT: 0, by: "ball" });
      fire(at("blue", 120, -70), 600, { chainDepth: 0, chainT: 0, by: "whistle" });
      fire(at("green", 120, -115), 600, { chainDepth: 0, chainT: 0, weapon: true, by: "kick" });
    } else if (kind === "miss") {
      at("red", 140, 0);
      fire(at("red", 0, 0), 600, { chainDepth: 1, chainT: 1, by: "ball" });
    } else {
      at("blue", 140, 0);
      at("blue", 168, 0);
      fire(at("red", 0, 0), 600, { chainDepth: 1, chainT: 1, by: "ball" });
    }
    rebuildGrid(g);
    freeze = true;
  },
  tick: (n) => {
    if (!g) return;
    for (let i = 0; i < n; i++) {
      prevEnemies = g.enemies;
      step(g, { moveX: 0, moveY: 0, whistle: false });
      handleEvents(g);
    }
  },
  freeze: () => {
    freeze = true;
  },
  thaw: () => {
    freeze = false;
  },
};
(globalThis as { __pop?: PopDebug }).__pop = dbg;
// 점검용: 조작이 시뮬에 닿았는지 본다 (게임패드·키보드 점검)
Object.assign(dbg, {
  peek: () => ({ screen, paused, choice: choiceShown, x: g?.player.x, y: g?.player.y, aim: g?.player.aim, balls: g?.balls.length ?? 0, ball: g?.ball?.current, next: g?.ball?.next, whistleCd: g?.player.whistleCd, time: g?.time, gold: g?.player.gold }),
});
Object.assign(dbg, { perf, perfReset });
let fpsAcc = 0;
let fpsN = 0;

function parseAuto(): AutoState | null {
  const m = /^#auto(.*)$/.exec(location.hash);
  if (!m) return null;
  const st: AutoState = { character: "olly", stage: 1, speed: 1, wait: 0.5, runs: 0, rec: false };
  for (const t of (m[1] ?? "").split("-").filter(Boolean)) {
    if (CHARACTERS[t]) st.character = t;
    else if (/^s\d+$/.test(t)) st.stage = Number(t.slice(1));
    else if (t === "rec") st.rec = true;
    else if (t === "human") st.human = true;
    // 점검용: 시험 판에도 하드 모드 / 세이브의 무기 잠금을 건다
    else if (t === "hard") st.hard = true;
    else if (t === "lock") st.lock = true;
    else if (t === "endless") st.endless = true;
    else if (t === "nonews") st.nonews = true;
    else if (t === "god") st.god = true;
    else if (t === "tough" || t === "spicy") st.dare = t;
    else if (/^x\d+$/.test(t)) st.speed = Math.max(1, Math.min(8, Number(t.slice(1))));
    // 11/25 응집 시험안 화면 비교용: coh0 = 응집 없앰, flock = 짝이 무리로 함께 걷기
    else if (t === "coh0") (RULES.cohesion as { speed: number }).speed = 0;
    else if (t === "flock") (RULES.cohesion as { mode: string }).mode = "flock";
    // 11/25 응집 가다듬기 전 동작 (전후 화면 비교용)
    else if (t === "cohold") (RULES.cohesion as { smooth: boolean }).smooth = false;
  }
  return st;
}

/** 오버레이에서 글자가 맞는 버튼 (없으면 null) */
function overlayButton(pred: (b: HTMLButtonElement) => boolean): HTMLButtonElement | null {
  return ([...overlay.querySelectorAll("button")] as HTMLButtonElement[]).find((b) => !b.disabled && pred(b)) ?? null;
}

function autoTick(dt: number): void {
  const a = auto!;
  if (a.god && g && !g.player.dead) g.player.hp = g.player.maxHp;
  fpsAcc += dt;
  fpsN++;
  if (fpsAcc >= 1) {
    dbg.fps = Math.round(fpsN / fpsAcc);
    fpsAcc = 0;
    fpsN = 0;
  }
  dbg.screen = screen;
  dbg.runs = a.runs;
  if (g) {
    dbg.stage = run ? run.stageIndex + 1 : dbg.stage;
    dbg.time = g.time;
    dbg.hp = g.player.hp;
    dbg.maxHp = g.player.maxHp;
    dbg.renderScale = quality.scale;
    dbg.level = g.player.level;
    dbg.player = { character: run?.character ?? "", maxHp: g.player.maxHp, revives: g.player.revives, gold: g.player.gold, stats: { ...g.player.stats } };
    dbg.enemies = g.enemies.filter((e) => !e.dead).length;
    dbg.balls = g.balls.length;
    dbg.hazards = g.hazards.length;
    dbg.wallT = g.walls.length ? Math.min(...g.walls.map((w) => w.t)) : -1;
    dbg.dogs = g.weapons.reduce((a, w) => a + (w.dogs?.length ?? 0), 0);
    dbg.carried = g.walls.filter((w) => w.carried).length;
    dbg.aux = g.balls.filter((b) => b.by).length;
    dbg.puddle = g.totems.filter((t) => t.paintRate).length;
    dbg.bombs = g.bombs.length;
    dbg.frozen = g.enemies.filter((e) => (e.frozenT ?? 0) > 0).length;
    dbg.kegs = g.effects.filter((f) => f.kind === "cracker").length;
    dbg.wired = g.enemies.filter((e) => e.link).length;
    dbg.flowers = g.flowers.length;
    dbg.yoyos = g.weapons.reduce((a, w) => a + (w.yoyos?.length ?? 0), 0);
    dbg.fans = g.weapons.reduce((a, w) => a + (w.def.id === "fan_wind" ? w.fires : 0), 0);
    dbg.phase = g.phase;
    const bs = g.enemies.find((e) => e.rank === "boss" && !e.dead)?.boss;
    dbg.boss = !bs ? "" : bs.groggy > 0 ? "groggy" : bs.shield > 0 ? "shield" : "walk";
  }
  a.wait -= dt;
  if (a.wait > 0) return;
  a.wait = 0.4 / a.speed;
  // 상자 화면(screen "shop")에서 연 카드·갈래 창도 같은 방식으로 고른다
  if ((screen === "play" || screen === "shop") && g && choiceShown && g.choices[0]) {
    // 카드 고르기 또는 갈래 고르기: 봇이 고른 번호의 실제 버튼을 누른다
    // 갈래 화면은 제목(h2)으로 가린다 (카드 설명 "갈래를 고른다: A 또는 B"와 헷갈려 멈춘 적이 있다)
    const branchScreen = koText(overlay.querySelector("h2")) === "갈래를 고른다";
    let idx: number;
    if (branchScreen) {
      const c = g.choices[0].cards.find((x) => x.kind === "weaponUp" && needsBranch(g!, x));
      const w = c && c.kind === "weaponUp" ? g.weapons.find((x) => x.def.id === c.id) : undefined;
      idx = w && botChooseBranch(w, g) === "B" ? 1 : 0;
    } else idx = botChooseCard(g.choices[0].cards, g);
    const btn = overlay.querySelector(`button[data-key="${idx + 1}"]`) as HTMLButtonElement | null;
    if (btn) {
      dbg.log.push(`${dbg.stage}스테이지 ${g.time.toFixed(0)}초 Lv${g.player.level}: ${koText(btn.querySelector("strong")) || "?"}`);
      btn.click();
    } else dbg.log.push(`오류: 카드 버튼 ${idx + 1}이 없음`);
    return;
  }
  if (screen === "shop") {
    // 상점 앞 상자 화면: 상자를 다 열고 정비 상점(마지막이면 결과)으로 넘어간다
    const chestBtn = overlayButton((b) => /^(상자 열기|정비 상점으로|결과로)/.test(koText(b)));
    if (chestBtn) {
      chestBtn.click();
      return;
    }
    // 상점에서 Lv3 → Lv4를 사며 뜬 갈래 창: 봇이 고른 갈래를 누른다 (품목 번호로 누르다 버튼이 없어 멈춘 적이 있다)
    if (g && koText(overlay.querySelector("h2")) === "갈래를 고른다") {
      const name = koText(overlay.querySelector(".eyebrow"));
      const w = g.weapons.find((x) => name.startsWith(weaponName(x.def.id)));
      const pick = w && botChooseBranch(w, g) === "B" ? 2 : 1;
      (overlay.querySelector(`button[data-key="${pick}"]`) as HTMLButtonElement | null)?.click();
      return;
    }
    // 갈림길: 자동 플레이는 곧장 간다
    const forkBtn = overlay.querySelector<HTMLButtonElement>('button[data-fork="pass"]');
    if (forkBtn) {
      forkBtn.click();
      return;
    }
    // 시뮬의 봇 상점과 같은 점수로 고른다 (체력이 60% 아래면 회복부터). 살 것이 없으면 다음 스테이지로
    if (g && shop) {
      if (auto?.dare && !darePick && overlay.querySelector(".dare-card")) darePick = auto.dare;
      const sc = (i: number): number => {
        const it = shop!.items[i]!;
        if (it.sold || it.price > g!.player.gold) return 0;
        if (it.card.kind === "heal") return g!.player.hp < g!.player.maxHp * 0.6 ? 200 : g!.player.hp < g!.player.maxHp * 0.85 ? 30 : 0;
        return botCardScore(it.card, g!);
      };
      let best = -1;
      for (let i = 0; i < shop.items.length; i++) if (sc(i) > 0 && (best < 0 || sc(i) > sc(best))) best = i;
      const cards = [...overlay.querySelectorAll("button.card")] as HTMLButtonElement[];
      const card = best >= 0 ? cards[best] : undefined;
      if (card && !card.disabled) {
        dbg.log.push(`상점: ${koText(card.querySelector("strong")) || "?"}`);
        card.click();
        return;
      }
    }
    overlayButton((b) => /^스테이지 \d+로$/.test(koText(b)))?.click();
    return;
  }
  if (screen === "result") {
    if (!dbg.result) {
      const lede = koText(overlay.querySelector(".lede"));
      const { won, reached, level } = lastOutcome;
      dbg.result = { won, reached, level };
      dbg.log.push(`결과: ${won ? "완주" : "실패"} · ${lede}`);
      a.runs++;
    }
  }
}

/** 시험 판에서 고를 캐릭터 (스테이지 시험 화면) */
let devChar = "shepherd";

/**
 * 스테이지 시험: 캐릭터와 스테이지를 골라 바로 시작한다. 기록·코인에는 넣지 않는다.
 * 스테이지 2 이후는 봇 런에서 그 스테이지 시작 때 실제로 가진 레벨·무기·패시브로 시작한다 (체력은 가득).
 */
function renderDevPick(): void {
  screen = "select";
  const chars = row(
    CHAR_ORDER.map((id) => button(`${devChar === id ? "● " : ""}${CHAR_NAME[id] ?? id}`, () => {
      devChar = id;
      renderDevPick();
    }, devChar === id ? "btn" : "btn ghost")),
  );
  const stages = row(
    CAMPAIGN.map((id, i) => {
      const st = stage(id);
      const boss = st.clear === "boss" ? " (보스)" : st.clear === "elites" ? " (엘리트)" : "";
      return button(`${i + 1}${boss}`, () => devBegin(devChar, i + 1), i === CAMPAIGN.length - 1 ? "btn" : "btn ghost");
    }),
  );
  const b = DEV_BUILDS[devChar]?.[String(CAMPAIGN.length)];
  show([
    el("p", "eyebrow", "시험 판 · 기록에 남지 않음"),
    el("h2", "", "스테이지 시험"),
    el("p", "lede", "캐릭터를 고르고 스테이지를 누르면 바로 시작한다. 뒤 스테이지는 봇이 실제로 거기까지 가며 만든 빌드로 시작한다 (체력은 가득)."),
    chars,
    stages,
    el("p", "small", b ? `스테이지 ${CAMPAIGN.length} 빌드: Lv${b.level} · ${b.weapons.map((w) => `${weaponName(w.id)} ${lvText(w.lv)}`).join(", ")}` : ""),
    el("p", "small", "주소 끝에 #stage15 나 #stage15-cue 를 붙여도 바로 시작한다."),
    row([button("돌아가기", () => renderTitle(), "btn ghost")]),
  ]);
}

/** 테스트 설정 화면의 보던 캐릭터 */
let testChar = "olly";
/** 테스트 설정 화면의 안내 글 (바로 전 동작의 결과) */
let testNote = "";

function setSave(next: SaveData, note = ""): void {
  save = next;
  writeSave(store, save);
  testNote = note;
  renderTestSave();
}

/**
 * 테스트 설정 (11/26): 세이브를 초기화하거나 해금·코인·영구 강화를 직접 정한다. 바꾸면 바로 저장된다.
 * 규칙: 노드 레벨은 최대까지, 선행 조건이 모자란 노드는 읽을 때처럼 버려진다.
 * 잠근 캐릭터도 기록이 해금 조건을 채우면 다시 열린다.
 */
function renderTestSave(): void {
  screen = "testsave";
  const ch = testChar;
  const profile = profileOf(save, ch);
  const chars = row(CHAR_ORDER.filter((id) => CHARACTERS[id]).map((id) => {
    const open = isCharacterUnlocked(save, id);
    return button(`${open ? "🔓" : "🔒"} ${CHAR_NAME[id] ?? id}`, () => setSave(TS.setCharacterUnlocked(save, id, !open)), open ? "btn" : "btn ghost");
  }));
  const coinInput = document.createElement("input");
  coinInput.type = "number";
  coinInput.inputMode = "numeric";
  coinInput.min = "0";
  coinInput.value = String(save.coins);
  coinInput.className = "field";
  const apply = (): void => setSave(TS.setCoins(save, Number(coinInput.value)), `코인 ${Math.floor(Number(coinInput.value)) || 0}`);
  coinInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") apply();
    e.stopPropagation();
  });
  const picks = row(CHAR_ORDER.filter((id) => CHARACTERS[id]).map((id) => button(`${ch === id ? "● " : ""}${CHAR_NAME[id] ?? id}`, () => {
    testChar = id;
    renderTestSave();
  }, ch === id ? "btn" : "btn ghost")));
  const nodes = el("div", "testnodes");
  for (const n of nodesFor(ch)) {
    const lv = profile[n.id] ?? 0;
    const locked = lv === 0 && !isUnlocked(profile, n.id);
    const line = el("div", "testnode");
    const label = el("span", "", `${n.name}  ${lv}/${n.maxLevel}${locked ? " · 선행 필요" : ""}`);
    const minus = button("−", () => setSave(TS.setNodeLevel(save, ch, n.id, lv - 1)), "btn ghost mini");
    minus.disabled = lv <= 0;
    const plus = button("+", () => setSave(TS.setNodeLevel(save, ch, n.id, lv + 1)), "btn ghost mini");
    plus.disabled = lv >= n.maxLevel || locked;
    line.append(label, minus, plus);
    nodes.append(line);
  }
  const area = document.createElement("textarea");
  area.className = "field";
  area.rows = 3;
  area.placeholder = "세이브 JSON (가져오기: 붙여넣고 가져오기)";
  area.value = serializeSave(save);
  area.addEventListener("keydown", (e) => e.stopPropagation());
  show([
    el("p", "eyebrow", "테스트 설정 · 바꾸면 바로 저장된다"),
    el("h2", "", "테스트 설정"),
    ...(testNote ? [el("p", "lede", testNote)] : []),
    el("p", "small", `코인 ${save.coins} · 열린 캐릭터 ${save.unlocked.length}/${Object.keys(CHARACTERS).length} · 기록 ${save.runs}판`),
    row([
      button("세이브 초기화", () => {
        if (confirm("세이브를 처음 상태로 되돌릴까? (몽글만 열림, 코인 0, 트리·기록 비움)")) {
          testChar = "olly";
          setSave(TS.resetSave(), "초기화했다");
        }
      }, "btn ghost"),
      button("캐릭터 모두 열기", () => setSave(TS.unlockAll(save), "모두 열었다")),
    ]),
    el("p", "small", "캐릭터 해금 (누르면 열기/잠그기, 몽글은 늘 열림. 잠가도 기록이 조건을 채우면 다시 열린다)"),
    chars,
    el("p", "small", "코인"),
    row([coinInput, button("지정", apply, "btn ghost"), button("+500", () => setSave(TS.addCoins(save, 500)), "btn ghost"), button("+5000", () => setSave(TS.addCoins(save, 5000)), "btn ghost")]),
    el("p", "small", `영구 강화 · ${CHAR_NAME[ch] ?? ch} 트리 ${Math.round(treeProgress(save, ch) * 100)}% (선행 조건이 모자란 노드는 읽을 때 버려진다)`),
    picks,
    row([button("모두 채우기", () => setSave(TS.fillTree(save, ch), `${CHAR_NAME[ch] ?? ch} 트리를 채웠다`)), button("비우기", () => setSave(TS.clearTree(save, ch), `${CHAR_NAME[ch] ?? ch} 트리를 비웠다`), "btn ghost")]),
    nodes,
    el("p", "small", "세이브 내보내기 / 가져오기"),
    area,
    row([
      button("가져오기", () => {
        const r = parseSave(area.value);
        if (!r.ok) {
          testNote = `가져오기 실패: ${r.error}`;
          renderTestSave();
          return;
        }
        setSave(r.save, `가져왔다${r.dropped.length > 0 ? ` (버려진 노드 ${r.dropped.length}개)` : ""}`);
      }, "btn ghost"),
      button("복사", () => {
        area.select();
        void navigator.clipboard?.writeText(area.value).catch(() => {});
        testNote = "복사했다 (안 되면 글 상자를 길게 눌러 복사)";
      }, "btn ghost"),
    ]),
    row([button("영구 강화 보기", () => renderMeta(ch), "btn ghost"), button("캐릭터 고르기", () => renderSelect(), "btn ghost"), button("돌아가기", () => renderTitle(), "btn ghost")]),
  ]);
}

/** 시험 판 시작: n번째 스테이지부터 */
function devBegin(characterId: string, n: number): void {
  const endless = auto?.endless === true;
  n = Math.min(endless ? 99 : CAMPAIGN.length, Math.max(1, n));
  startRun(characterId, true, { hard: auto?.hard || undefined, lock: auto?.lock, endless });
  if (!run) return;
  run.dev = true;
  if (n === 1) return;
  const carry = DEV_BUILDS[characterId]?.[String(Math.min(n, CAMPAIGN.length))];
  if (!carry) return;
  run.stageIndex = n - 1;
  run.carry = structuredClone(carry);
  beginStage();
  if (g) g.player.hp = g.player.maxHp;
}

/** 시험 진입로: 주소 끝이 #stage1 ~ #stage15 (또는 #stage15-cue처럼 캐릭터까지)이면 바로 시작한다 */
function devStart(): boolean {
  const m = /^#stage(\d{1,2})(?:-(\w+))?$/.exec(location.hash);
  if (!m) return false;
  const ch = m[2] && CHARACTERS[m[2]] ? m[2] : "olly";
  devBegin(ch, Number(m[1]));
  return true;
}
addEventListener("hashchange", () => {
  if (devStart()) return;
});

auto = parseAuto();
// 옛 세이브가 이미 채운 업적을 소급한다. 저장해 둔 것도 다시 알려, 스팀 없이 달성한 것이 다음에 올라가게 한다
if (!auto) {
  const r = grant(save);
  if (r.fresh.length > 0) {
    save = r.save;
    writeSave(store, save);
  }
  if (desktop) for (const id of save.achieved) desktop.achieve(id);
}
if (auto && !auto.rec) devBegin(auto.character, auto.stage);
else if (auto) renderTitle();
else if (!devStart()) renderTitle();
requestAnimationFrame(frame);
