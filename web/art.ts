// 그림 파일 불러오기. 그림은 web/art/*.webp (tools/build-art.mjs가 굽는다. 같은 이름의 다른 그림으로 바꿔 넣어도 된다).
// 빌드할 때 한 파일(html) 안에 같이 들어간다.
import block from "./art/block.webp";
import bomb from "./art/bomb.webp";
import bossMoon from "./art/boss-moon_bubble.webp";
import bossRainbow from "./art/boss-rainbow_shepherd.webp";
import bossWoolGiant from "./art/boss-wool_giant.webp";
import bumper from "./art/bumper.webp";
import cherry from "./art/cherry.webp";
import chestBoss from "./art/chest-boss.webp";
import chest from "./art/chest.webp";
import coin from "./art/coin.webp";
import eliteArmored from "./art/elite-armored.webp";
import eliteChameleon from "./art/elite-chameleon.webp";
import eliteChief from "./art/elite-chief_jelly.webp";
import floor1 from "./art/floor1.webp";
import floor2 from "./art/floor2.webp";
import floor3 from "./art/floor3.webp";
import heroShepherd from "./art/hero-shepherd.webp";
import heroCue from "./art/hero-cue.webp";
import heroOlly from "./art/hero-olly.webp";
import heroPale from "./art/hero-pale.webp";
import icons from "./art/icons.webp";
import heroFrost from "./art/hero-frost.webp";
import heroBoomer from "./art/hero-boomer.webp";
import heroBreeze from "./art/hero-breeze.webp";
import heroSpark from "./art/hero-spark.webp";
import heroSprout from "./art/hero-sprout.webp";
import heroYoyo from "./art/hero-yoyo.webp";
import ice from "./art/ice.webp";
import keg from "./art/keg.webp";
import menu from "./art/menu.webp";
import portraitShepherd from "./art/portrait-shepherd.webp";
import portraitCue from "./art/portrait-cue.webp";
import portraitOlly from "./art/portrait-olly.webp";
import portraitPale from "./art/portrait-pale.webp";
import portraitFrost from "./art/portrait-frost.webp";
import portraitBoomer from "./art/portrait-boomer.webp";
import portraitBreeze from "./art/portrait-breeze.webp";
import portraitSpark from "./art/portrait-spark.webp";
import portraitSprout from "./art/portrait-sprout.webp";
import portraitYoyo from "./art/portrait-yoyo.webp";
import heroTwinkle from "./art/hero-twinkle.webp";
import heroPrank from "./art/hero-prank.webp";
import heroGulp from "./art/hero-gulp.webp";
import heroEcho from "./art/hero-echo.webp";
import heroStack from "./art/hero-stack.webp";
import heroThump from "./art/hero-thump.webp";
import portraitThump from "./art/portrait-thump.webp";
import portraitStack from "./art/portrait-stack.webp";
import portraitGulp from "./art/portrait-gulp.webp";
import portraitEcho from "./art/portrait-echo.webp";
import portraitTwinkle from "./art/portrait-twinkle.webp";
import portraitPrank from "./art/portrait-prank.webp";
import glove from "./art/glove.webp";
import post from "./art/post.webp";
import shadow from "./art/shadow.webp";
import floor4 from "./art/floor4.webp";
import charmStone from "./art/charm-stone.webp";
import charmTwin from "./art/charm-twin.webp";
import charmBaby from "./art/charm-baby.webp";
import charmUmbrella from "./art/charm-umbrella.webp";
import charmBroken from "./art/charm-umbrella-broken.webp";
import charmSquirt from "./art/charm-squirt.webp";
import altar from "./art/altar.webp";
import blade from "./art/blade.webp";
import cotton from "./art/cotton.webp";
import drop from "./art/drop.webp";

function load(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = src;
  return img;
}

export const ART = {
  floors: [load(floor1), load(floor2), load(floor3), load(floor4)],
  menu: load(menu),
  block: load(block),
  bumper: load(bumper),
  cherry: load(cherry),
  coin: load(coin),
  bomb: load(bomb),
  chest: load(chest),
  chestBoss: load(chestBoss),
  post: load(post),
  /** 판 안 주인공 (얼굴은 비어 있다: render.ts가 바라보는 쪽으로 그린다) */
  heroes: { shepherd: load(heroShepherd), cue: load(heroCue), olly: load(heroOlly), pale: load(heroPale), frost: load(heroFrost), boomer: load(heroBoomer), breeze: load(heroBreeze), spark: load(heroSpark), sprout: load(heroSprout), yoyo: load(heroYoyo), twinkle: load(heroTwinkle), prank: load(heroPrank), gulp: load(heroGulp), echo: load(heroEcho), stack: load(heroStack), thump: load(heroThump) } as Record<string, HTMLImageElement | null>,
  shadow: load(shadow),
  /** 무기 효과: 폭죽 통, 언 방울의 얼음 껍질 */
  keg: load(keg),
  ice: load(ice),
  /** 색 방울에 얹는 장식 (적 종류별). 우산은 접힌 모습이 따로 있다 */
  charms: { stone: load(charmStone), twin: load(charmTwin), baby: load(charmBaby), umbrella: load(charmUmbrella), "umbrella-broken": load(charmBroken), squirt: load(charmSquirt) } as Record<string, HTMLImageElement | null>,
  /** 위험 제단, 회오리 칼날, 보스의 솜사탕 뭉치, 물총알 */
  altar: load(altar),
  blade: load(blade),
  cotton: load(cotton),
  drop: load(drop),
  /** 바꿔치기의 마술 장갑 */
  glove: load(glove),
  /** 보스·엘리트의 장식과 얼굴 (몸 색은 없다: render.ts가 PALETTE로 칠한 몸 위에 얹는다) */
  foes: { wool_giant: load(bossWoolGiant), moon_bubble: load(bossMoon), rainbow_shepherd: load(bossRainbow), chief_jelly: load(eliteChief), chameleon: load(eliteChameleon), armored: load(eliteArmored) } as Record<string, HTMLImageElement | null>,
};

/** 캐릭터 선택 화면 초상 (주소: <img>에 바로 쓴다) */
export const PORTRAITS: Record<string, string> = { shepherd: portraitShepherd, cue: portraitCue, olly: portraitOlly, pale: portraitPale, frost: portraitFrost, boomer: portraitBoomer, breeze: portraitBreeze, spark: portraitSpark, sprout: portraitSprout, yoyo: portraitYoyo, twinkle: portraitTwinkle, prank: portraitPrank, gulp: portraitGulp, echo: portraitEcho, stack: portraitStack, thump: portraitThump };

/**
 * 아직 그림이 없는 주인공의 임시 표시: 다른 주인공 그림에 색만 돌려 쓴다.
 * 그림(web/art/hero-<id>.webp, portrait-<id>.webp)을 넣고 위 heroes·PORTRAITS에 연결하면 이 표는 쓰이지 않는다.
 */
export const PLACEHOLDER: Record<string, { base: string; filter: string }> = {
  frost: { base: "cue", filter: "hue-rotate(170deg) saturate(0.8) brightness(1.15)" },
  boomer: { base: "shepherd", filter: "hue-rotate(150deg) saturate(1.3)" },
  breeze: { base: "olly", filter: "hue-rotate(100deg)" },
  spark: { base: "cue", filter: "hue-rotate(60deg) saturate(1.6) brightness(1.2)" },
  sprout: { base: "shepherd", filter: "hue-rotate(270deg) saturate(1.1)" },
  yoyo: { base: "pale", filter: "hue-rotate(200deg) saturate(1.4)" },
  twinkle: { base: "frost", filter: "hue-rotate(70deg) saturate(1.5) brightness(0.95)" },
  prank: { base: "boomer", filter: "hue-rotate(280deg) saturate(1.2) brightness(1.1)" },
};

/**
 * 새 옷: 그림 파일 없이 색만 돌린다 (솜씨 별 셋의 장식 보상).
 * 통째로 돌리면 크림색 얼굴까지 푸르뎅뎅해지므로, 색이 진한 곳(옷·모자·소품)만 돌리는 SVG 필터를 쓴다:
 * 채널 차이(R-B, B-R, G-R, R-G)가 큰 곳을 가림막으로 삼아 돌린 그림을 원래 그림 위에 얹는다.
 */
const SKIN_TURN: Record<string, number> = { olly: 135, shepherd: 135, cue: 135, pale: 220, frost: 135, boomer: 220, breeze: 230, spark: 290, sprout: 200, yoyo: 135, twinkle: 75, prank: 250, gulp: 100, echo: 290, stack: 280, thump: 240 };
export const skinFilter = (id: string): string => `url(#skin-${SKIN_TURN[id] ?? 135})`;
if (typeof document !== "undefined") {
  // 채널 차이 → 불투명도: 크림색 몸(차이 0.37 이하)은 0, 진한 색은 1
  const mask = (k: number, r: number, g: number, b: number, from: number): string => `<feColorMatrix in="SourceGraphic" result="m${k}" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 ${r * 7} ${g * 7} ${b * 7} 0 ${-from * 7}"/>`;
  /** 갈색 옷(후룩의 푸딩)은 어두워서 위의 차이에 안 걸린다: 이 각도에서만 R - 1.8B로 갈색도 가린다 (크림색 몸과 볼은 0 아래) */
  const BROWN = SKIN_TURN.gulp;
  /** 연분홍 옷(차곡의 돼지 모자, 두근의 하트 모자)도 밝은 쪽이 안 걸려 반만 물들었다: 이 각도들에서만 R - G를 낮은 문턱으로 */
  const PINK = [SKIN_TURN.stack, SKIN_TURN.thump];
  const more = (deg: number): string => (deg === BROWN ? mask(6, 1, 0, -1.8, 0.1) : PINK.includes(deg) ? mask(6, 1, -1, 0, 0.17) : "");
  const box = document.createElement("div");
  box.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
  box.innerHTML = `<svg width="0" height="0" aria-hidden="true">${[...new Set(Object.values(SKIN_TURN))].map((deg) => `<filter id="skin-${deg}" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
    ${mask(1, 1, 0, -1, 0.42)}${mask(2, -1, 0, 1, 0.14)}${mask(3, -1, 1, 0, 0.1)}${mask(4, 1, -1, 0, 0.34)}${mask(5, 0, 1, -1, 0.36)}${more(deg)}
    <feMerge result="m">${(more(deg) ? [1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5]).map((k) => `<feMergeNode in="m${k}"/>`).join("")}</feMerge>
    <feColorMatrix in="SourceGraphic" type="hueRotate" values="${deg}" result="h"/><feComposite in="h" in2="m" operator="in" result="c"/><feComposite in="c" in2="SourceAlpha" operator="in" result="d"/>
    <feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="d"/></feMerge></filter>`).join("")}</svg>`;
  document.documentElement.append(box);
}

export function portrait(id: string): { src: string; filter: string } | null {
  const own = PORTRAITS[id];
  if (own) return { src: own, filter: "" };
  const ph = PLACEHOLDER[id];
  return ph ? { src: PORTRAITS[ph.base]!, filter: ph.filter } : null;
}

/**
 * 아이콘 시트(8×15칸, 끝의 두 칸은 비어 있다)의 차례. tools/build-art.mjs의 ICON_ORDER와 맞물린다.
 * 앞의 11칸은 무기, 다음 11칸은 패시브(data의 id 그대로), 그다음은 도전 카드 둘, 그다음은 회복·골드·한계 돌파 같은 그 밖의 것,
 * 그다음은 영구 강화 항목(data/meta_tree.json의 id), 끝은 나중에 더한 캐릭터 여덟의 무기와 강화, 바로 팡 카드 셋.
 */
const ICONS = [
  "break_shot", "color_puddle", "herd_dog", "hurdle", "kick", "lasso", "magnet_totem", "paint_gun",
  "reflect_wall", "shockwave", "whirlwind", "chain_amp", "prism_lens", "shepherd_bell", "centrifuge", "mirror_shard",
  "thick_fleece", "elasticity", "rainbow_ink", "guiding_star", "swift_hooves", "mixing_palette", "tough", "spicy",
  "heal", "gold", "vigor", "surge", "boon", "own", "power", "aim",
  "fleece", "lick", "second_chance", "strength", "focus", "shock", "reach", "first_move",
  "chalk", "boots", "quick_rack", "keen_eye", "thrift", "crook", "clover", "haggle",
  "regular", "sh_hoof", "sh_dog", "sh_pen", "cue_rail", "cue_english", "cue_break", "olly_rope",
  "olly_boots", "olly_saddle", "pale_splash", "pale_rainbow", "pale_brush",
  "frost_breath", "firework_keg", "fan_wind",
  "frost_coat", "frost_air", "frost_core", "boom_powder", "boom_apron", "boom_finale", "breeze_fan", "breeze_step",
  "breeze_tail",
  "spark_wire", "seed_pot", "yoyo",
  "spark_boots", "spark_coil", "spark_core", "sprout_bark", "sprout_sun", "sprout_rain", "yoyo_glove", "yoyo_string",
  "yoyo_bead",
  "prank", "prank_prickly", "prank_dry",
  "star_dust", "swap_hand", "twinkle_quilt", "twinkle_lamp", "twinkle_moon", "prank_shoes", "prank_bag", "prank_grin",
  "burst_paint", "burst_bombs", "burst_push",
  "cheek_pouch", "echo_horn", "gulp_bib", "gulp_cheek", "gulp_belly", "echo_cape", "echo_voice", "echo_peak",
  "piggy_bank", "stack_book", "stack_pocket", "stack_interest",
  "bubble_armor", "thump_padding", "thump_heart", "thump_courage", "fork_crowd", "fork_pact", "fork_pass",
];
/** 오늘의 장난 카드에 붙는 아이콘 (이름 앞에 CSS로 넣는다) */
const PRANK_ICON: Record<string, string> = { swift: "swift_hooves", prickly: "prank_prickly", bare: "thick_fleece", dry: "prank_dry", pockets: "olly_saddle", bigshot: "tough" };
const cell = (k: number): string => `${((k % 8) / 7) * 100}% ${(Math.floor(k / 8) / 14) * 100}%`;
/** 시트 주소는 한 번만 넣는다 (아이콘마다 넣으면 긴 데이터 주소가 되풀이된다) */
if (typeof document !== "undefined") {
  const st = document.createElement("style");
  st.textContent = `.chest::before { background-image: url("${chest}"); } .chest.boss::before { background-image: url("${chestBoss}"); }
.ico, .prank strong::before, .pranks > button::before, .daily .lede::before { background-image: url("${icons}"); }
.pranks > button::before, .daily .lede::before { background-position: ${cell(ICONS.indexOf("prank"))}; }
.daily .daily-rules .lede:first-child::before { background-position: ${cell(ICONS.indexOf("boon"))}; }
${Object.entries(PRANK_ICON).map(([id, ic]) => `.prank[data-prank="${id}"] strong::before { background-position: ${cell(ICONS.indexOf(ic))}; }`).join("\n")}`;
  document.head.append(st);
}
/**
 * 시트에 아직 그림이 없는 id가 임시로 쓰는 칸 (무기는 '그 밖' 칸, 전용 강화는 전용 가지 표시).
 * 시트와 ICONS에 그 id가 들어가면 저절로 제 그림을 쓴다.
 */
const ICON_PLACEHOLDER: Record<string, string> = {
  frost_breath: "boon", firework_keg: "boon", fan_wind: "boon",
  frost_coat: "own", frost_air: "own", frost_core: "own",
  boom_powder: "own", boom_apron: "own", boom_finale: "own",
  breeze_fan: "own", breeze_step: "own", breeze_tail: "own",
  spark_wire: "boon", seed_pot: "boon", yoyo: "boon",
  spark_boots: "own", spark_coil: "own", spark_core: "own",
  sprout_bark: "own", sprout_sun: "own", sprout_rain: "own",
  yoyo_glove: "own", yoyo_string: "own", yoyo_bead: "own",
  star_dust: "boon", swap_hand: "boon",
  twinkle_quilt: "own", twinkle_lamp: "own", twinkle_moon: "own",
  prank_shoes: "own", prank_bag: "own", prank_grin: "own",
};
/**
 * 아이콘 하나 (장식이라 글자가 없고 화면 읽기 프로그램에는 숨긴다). 크기는 CSS의 --ico로 정한다.
 * evo면 진화 표시(금테와 별)를 더한다. 시트에 없는 id면 null.
 */
export function icon(id: string, evo = false): HTMLElement | null {
  const k = ICONS.indexOf(ICONS.includes(id) ? id : (ICON_PLACEHOLDER[id] ?? id));
  if (k < 0) return null;
  const e = document.createElement("i");
  e.className = evo ? "ico evo" : "ico";
  e.setAttribute("aria-hidden", "true");
  e.style.backgroundPosition = cell(k);
  return e;
}

/** 그림이 다 읽혔는가 (읽히기 전 한두 프레임은 그리지 않는다) */
export function ready(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return !!img && img.complete && img.naturalWidth > 0;
}
