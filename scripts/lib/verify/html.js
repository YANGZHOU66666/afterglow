// @ts-check
/**
 * 读构建出来的 HTML（verify-dist 用）：不引入解析库，只认 Astro 输出的这类规整的 HTML。
 * 给出每个元素（标签、属性、继承下来的 lang）和每段文字（以及它所在的 lang），script、style 的内容单独给。
 */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
const TOKEN = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-zA-Z][\w-]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+)/gi;
const ATTR = /([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;

/** @type {Record<string, string>} */
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
/** @param {string} s */
export const decodeEntities = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (m, /** @type {string} */ e) => {
    const k = e.toLowerCase();
    if (k.startsWith('#x')) return String.fromCodePoint(parseInt(k.slice(2), 16));
    if (k.startsWith('#')) return String.fromCodePoint(Number(k.slice(1)));
    return NAMED[k] ?? m;
  });

/**
 * @typedef {{ tag: string, attrs: Record<string, string>, lang: string, hidden: boolean, parent: number, content?: string }} HtmlElement
 *   parent：父元素在 elements 里的位置（-1 是最外层）；content：<script>、<style> 里的原文
 * lang：自己或最近的祖先写的 lang；hidden：自己或祖先有 aria-hidden="true"
 * @typedef {{ text: string, lang: string, hidden: boolean, parent: string }} HtmlText
 * @typedef {{ tag: 'script' | 'style', attrs: Record<string, string>, content: string }} HtmlRaw
 */

/**
 * @param {string} html
 * @returns {{ elements: HtmlElement[], texts: HtmlText[], raws: HtmlRaw[] }}
 */
export function scanHtml(html) {
  /** @type {HtmlElement[]} */
  const elements = [];
  /** @type {HtmlText[]} */
  const texts = [];
  /** @type {HtmlRaw[]} */
  const raws = [];
  /** @type {{ tag: string, lang: string, hidden: boolean, index: number }[]} */
  const stack = [{ tag: '#root', lang: '', hidden: false, index: -1 }];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    const [, close, rawTag, rawAttrs, selfClose, text] = m;
    const top = stack[stack.length - 1];
    if (text !== undefined) {
      const t = decodeEntities(text);
      if (t.trim()) texts.push({ text: t, lang: top.lang, hidden: top.hidden, parent: top.tag });
      continue;
    }
    if (!rawTag) continue; // 注释、doctype
    const tag = rawTag.toLowerCase();
    if (close) {
      const i = stack.map((e) => e.tag).lastIndexOf(tag);
      if (i > 0) stack.length = i;
      continue;
    }
    /** @type {Record<string, string>} */
    const attrs = {};
    ATTR.lastIndex = 0;
    for (let a = ATTR.exec(rawAttrs ?? ''); a; a = ATTR.exec(rawAttrs ?? '')) attrs[a[1].toLowerCase()] = decodeEntities(a[2] ?? a[3] ?? a[4] ?? '');
    const lang = attrs.lang ?? top.lang;
    const hidden = top.hidden || attrs['aria-hidden'] === 'true';
    /** @type {HtmlElement} */
    const element = { tag, attrs, lang, hidden, parent: top.index };
    elements.push(element);
    if (RAW.has(tag)) {
      const end = html.toLowerCase().indexOf(`</${tag}`, TOKEN.lastIndex);
      const stop = end < 0 ? html.length : end;
      element.content = html.slice(TOKEN.lastIndex, stop);
      raws.push({ tag: /** @type {'script' | 'style'} */ (tag), attrs, content: element.content });
      TOKEN.lastIndex = end < 0 ? html.length : html.indexOf('>', end) + 1;
      continue;
    }
    if (!VOID.has(tag) && !selfClose) stack.push({ tag, lang, hidden, index: elements.length - 1 });
  }
  return { elements, texts, raws };
}

/**
 * 紧跟在第 i 个元素后面的那个兄弟元素（同一个父元素，跳过第 i 个元素里面的东西）；它是父元素里最后一个时没有
 * @param {HtmlElement[]} elements @param {number} i
 * @returns {HtmlElement | undefined}
 */
export function nextSibling(elements, i) {
  for (let j = i + 1; j < elements.length; j++) {
    if (isInside(elements, j, i)) continue;
    return elements[j].parent === elements[i].parent ? elements[j] : undefined;
  }
  return undefined;
}

/** 第 a 个元素在不在第 b 个元素里面 @param {HtmlElement[]} elements @param {number} a @param {number} b */
function isInside(elements, a, b) {
  for (let p = elements[a].parent; p >= 0; p = elements[p].parent) if (p === b) return true;
  return false;
}
