// 그림 파일 불러오기. 그림은 web/art/*.webp (tools/build-art.mjs가 굽는다. 같은 이름의 다른 그림으로 바꿔 넣어도 된다).
// 빌드할 때 한 파일(html) 안에 같이 들어간다.
import block from "./art/block.webp";
import bomb from "./art/bomb.webp";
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
import menu from "./art/menu.webp";
import portraitShepherd from "./art/portrait-shepherd.webp";
import portraitCue from "./art/portrait-cue.webp";
import portraitOlly from "./art/portrait-olly.webp";
import portraitPale from "./art/portrait-pale.webp";
import post from "./art/post.webp";
import shadow from "./art/shadow.webp";

function load(src: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const img = new Image();
  img.src = src;
  return img;
}

export const ART = {
  floors: [load(floor1), load(floor2), load(floor3)],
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
  heroes: { shepherd: load(heroShepherd), cue: load(heroCue), olly: load(heroOlly), pale: load(heroPale) } as Record<string, HTMLImageElement | null>,
  shadow: load(shadow),
  /** 보스·엘리트의 장식과 얼굴 (몸 색은 없다: render.ts가 PALETTE로 칠한 몸 위에 얹는다) */
  foes: { wool_giant: load(bossWoolGiant), rainbow_shepherd: load(bossRainbow), chief_jelly: load(eliteChief), chameleon: load(eliteChameleon), armored: load(eliteArmored) } as Record<string, HTMLImageElement | null>,
};

/** 캐릭터 선택 화면 초상 (주소: <img>에 바로 쓴다) */
export const PORTRAITS: Record<string, string> = { shepherd: portraitShepherd, cue: portraitCue, olly: portraitOlly, pale: portraitPale };

/** 그림이 다 읽혔는가 (읽히기 전 한두 프레임은 그리지 않는다) */
export function ready(img: HTMLImageElement | null | undefined): img is HTMLImageElement {
  return !!img && img.complete && img.naturalWidth > 0;
}
