// 영어 화면: 글이 화면에 나가는 곳(DOM의 글 노드, 캔버스의 fillText)에서 옮긴다. 한국어일 때는 아무것도 하지 않는다.
import { hasHangul, translate } from "../src/i18n/translate.ts";
import type { Lang } from "../src/i18n/translate.ts";

let lang: Lang = "ko";
export const currentLang = (): Lang => lang;

const ATTRS = ["aria-label", "title", "placeholder", "alt"];
/** 옮긴 글 노드·속성의 원문 (언어를 되돌리고, 코드가 버튼 글자를 비교할 때 쓴다) */
const texts = new WeakMap<Node, { ko: string; out: string }>();
const attrs = new WeakMap<Element, Record<string, { ko: string; out: string }>>();

function doText(n: Node): void {
  const data = n.nodeValue ?? "";
  if (texts.get(n)?.out === data || !hasHangul(data)) return;
  if ((n.parentNode as Element | null)?.closest?.("script,style,[data-no-translate]")) return;
  const out = translate(data);
  texts.set(n, { ko: data, out });
  if (out !== data) n.nodeValue = out;
}

function doAttr(e: Element, name: string): void {
  const v = e.getAttribute(name);
  if (v === null || !hasHangul(v) || attrs.get(e)?.[name]?.out === v) return;
  const out = translate(v);
  attrs.set(e, { ...attrs.get(e), [name]: { ko: v, out } });
  if (out !== v) e.setAttribute(name, out);
}

function each(root: Node, text: (n: Node) => void, element: (e: Element) => void): void {
  if (root.nodeType === Node.TEXT_NODE) return text(root);
  if (root.nodeType === Node.ELEMENT_NODE) element(root as Element);
  for (const c of root.childNodes) each(c, text, element);
}

const apply = (root: Node): void => each(root, doText, (e) => ATTRS.forEach((a) => doAttr(e, a)));
const restore = (root: Node): void =>
  each(
    root,
    (n) => {
      const t = texts.get(n);
      if (t && n.nodeValue === t.out) n.nodeValue = t.ko;
      texts.delete(n);
    },
    (e) => {
      for (const [name, t] of Object.entries(attrs.get(e) ?? {})) if (e.getAttribute(name) === t.out) e.setAttribute(name, t.ko);
      attrs.delete(e);
    },
  );

let observer: MutationObserver | null = null;

function patchCanvas(): void {
  const proto = CanvasRenderingContext2D.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const k of ["fillText", "strokeText", "measureText"]) {
    const orig = proto[k]!;
    proto[k] = function (this: unknown, s: unknown, ...rest: unknown[]) {
      return orig.call(this, lang === "en" ? translate(String(s)) : s, ...rest);
    };
  }
}
let patched = false;

export function setLang(next: Lang): void {
  if (!patched) {
    patchCanvas();
    patched = true;
  }
  lang = next;
  document.documentElement.lang = next;
  if (next === "en") {
    apply(document.documentElement);
    observer ??= new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") doText(m.target);
        else if (m.type === "attributes") doAttr(m.target as Element, m.attributeName!);
        else m.addedNodes.forEach(apply);
      }
    });
    observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  } else {
    observer?.disconnect();
    restore(document.documentElement);
  }
}

/** 요소의 한국어 원문 (코드가 버튼 글자로 고를 때는 textContent 대신 이것) */
export function koText(e: Node | null | undefined): string {
  if (!e) return "";
  if (e.nodeType === Node.TEXT_NODE) {
    const t = texts.get(e);
    return t && t.out === e.nodeValue ? t.ko : (e.nodeValue ?? "");
  }
  return [...e.childNodes].map(koText).join("");
}
