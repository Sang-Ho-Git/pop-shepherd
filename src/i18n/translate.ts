/**
 * 화면에 나가는 한국어 문구를 영어로 옮긴다. 원문이 열쇠라서 게임 코드·데이터는 그대로다.
 * 순서: 그대로 있는 문구 → 자리표시자 문구({0}) → 앞 기호 떼기 → 구분자로 나눠 조각마다. 끝내 모르면 원문.
 */
import { EN } from "./en.ts";

export type Lang = "ko" | "en";
export const LANGS: Lang[] = ["ko", "en"];
export const LANG_LABEL: Record<Lang, string> = { ko: "한국어", en: "English" };

/** 저장된 값이 없으면 기기 언어로: 한국어 기기만 한국어 */
export function defaultLang(deviceLang: string | undefined): Lang {
  return (deviceLang ?? "").toLowerCase().startsWith("ko") ? "ko" : "en";
}

const HANGUL = new RegExp("[\\uAC00-\\uD7A3]");
export const hasHangul = (s: string): boolean => HANGUL.test(s);

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

interface Pattern {
  key: string;
  re: RegExp;
  order: number[];
  out: string;
  literal: number;
}

/** 자리표시자 문구. 글자가 많은(더 구체적인) 것부터 맞춰 본다 */
const PATTERNS: Pattern[] = Object.entries(EN)
  .filter(([k]) => /\{\d\}/.test(k))
  .map(([k, out]) => {
    const parts = k.split(/\{(\d)\}/);
    const order: number[] = [];
    let re = "";
    let literal = 0;
    parts.forEach((p, i) => {
      if (i % 2) {
        order.push(Number(p));
        re += "([\\s\\S]*?)";
      } else {
        re += escape(p);
        literal += p.length;
      }
    });
    return { key: k, re: new RegExp(`^${re}$`), order, out, literal };
  })
  .sort((a, b) => b.literal - a.literal);

/** 이름 뒤에 수만 붙은 줄: "넓은 모으기 0/2", "몽글 57%" */
// 사이 공백은 줄 바꿈 없는 공백일 수도 있다 (제목의 영구 강화 줄)
const NAME_NUMBER = /^([\s\S]*\S)(\s)([+−-]?\d+(?:\/\d+)?%?)$/;
const hangulCount = (s: string): number => [...s].filter((c) => HANGUL.test(c)).length;
/** 영어에서 따로 떼어 둘 앞 기호 */
const PREFIX = /^(🔒\s*|✔\s*|·\s*|★\s*)/;
const SEPARATORS = ["\n", " · ", " / ", " + ", "  ", ", ", ": "];

const cache = new Map<string, string>();

function core(s: string, depth: number): string {
  if (!HANGUL.test(s)) return s;
  const exact = EN[s];
  if (exact !== undefined) return exact;
  // 도감은 무기 설명 앞의 "기본: "을 떼고 보여 준다
  if (EN[`기본: ${s}`] !== undefined) return EN[`기본: ${s}`]!;
  if (depth > 6) return s;
  // 카드 번호는 먼저 뗀다: "1 · 무기 강화"가 "{0} 강화"에 걸려 "Weapons upgrade"가 됐다
  const numberedCard = /^\d+ · /.exec(s);
  if (numberedCard) return numberedCard[0] + translate(s.slice(numberedCard[0].length), depth + 1);
  let partial: string | null = null;
  /** 다 못 옮겼으면 한글이 가장 적게 남는 쪽 */
  const keep = (out: string): void => {
    if (partial === null || hangulCount(out) < hangulCount(partial)) partial = out;
  };
  const pre = PREFIX.exec(s);
  /** 양 끝 자리에 " · "로 이어진 앞뒤 조각까지 딸려 온 것: 나눠 옮긴 뒤에도 안 되면 쓴다 */
  let wide: string | null = null;
  for (const p of PATTERNS) {
    // 앞 기호는 문구에 들어갈 때만 맞춘다: "★ 끝없는 밤 20스테이지"가 "{0}스테이지"에 걸려 "Stage ★ …"가 됐다
    if (pre && !p.key.startsWith(pre[0].trim())) continue;
    const m = p.re.exec(s);
    if (!m) continue;
    const got: string[] = [];
    p.order.forEach((n, i) => (got[n] = translate(m[i + 1]!, depth + 1)));
    const out = p.out.replace(/\{(\d)\}/g, (_, n) => got[Number(n)] ?? "");
    // "블록 폭풍 · 2분 10초 버텨라"가 "{0}분 {1}초 버텨라"에 통째로 걸려 "Survive Block Storm · 2m 10s"가 됐다
    if (!p.key.includes(" · ") && /^\{\d\}|\{\d\}$/.test(p.key) && m.slice(1).some((x) => x.includes(" · "))) {
      wide ??= out;
      continue;
    }
    if (!HANGUL.test(out)) return out;
    keep(out);
  }
  const numbered = NAME_NUMBER.exec(s);
  // 여러 조각이 이어진 줄은 아래에서 나눠 옮긴다 (이름이 많으면 깊이 제한에 걸려 남았다)
  if (numbered && !numbered[1]!.includes(" · ") && !numbered[1]!.includes(", ")) {
    const name = translate(numbered[1]!, depth + 1);
    if (!HANGUL.test(name)) return `${name}${numbered[2]}${numbered[3]}`;
  }
  if (pre) return pre[0] + translate(s.slice(pre[0].length), depth + 1);
  for (const sep of SEPARATORS) {
    if (!s.includes(sep)) continue;
    const out = s.split(sep).map((x) => translate(x, depth + 1)).join(sep);
    if (!HANGUL.test(out)) return out;
    keep(out);
  }
  if (wide !== null) keep(wide);
  return partial ?? s;
}

/** 앞뒤 공백은 남기고 옮긴다 */
export function translate(src: string, depth = 0): string {
  if (!HANGUL.test(src)) return src;
  const hit = cache.get(src);
  if (hit !== undefined) return hit;
  const lead = /^\s*/.exec(src)![0];
  const tail = /\s*$/.exec(src)![0];
  const body = src.slice(lead.length, src.length - tail.length);
  // 영어 쪽이 앞 공백을 갖고 시작하면(" · …") 원문 공백과 겹치지 않게 한 번만
  let out = core(body, depth);
  if (lead && out.startsWith(" ")) out = out.slice(1);
  const result = lead + out + tail;
  if (cache.size > 4000) cache.clear();
  // 깊이 제한에 걸린 반쪽 결과는 담아 두지 않는다
  if (depth === 0 || !HANGUL.test(result)) cache.set(src, result);
  return result;
}
