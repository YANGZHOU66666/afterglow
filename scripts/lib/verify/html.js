// @ts-check
/**
 * 读构建出来的 HTML（verify-dist 用）：不引入解析库，只认 Astro 输出的这类规整的 HTML。
 * 给出每个元素（标签、属性、继承下来的 lang）和每段文字（以及它所在的 lang），script、style 的内容单独给。
 */

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style']);
/** 地标：读屏可以直接跳过去的区域（axe 的 region 规则：页面上的内容都要在某个地标里） */
const LANDMARK_TAGS = new Set(['header', 'main', 'footer', 'nav', 'aside']);
const LANDMARK_ROLES = new Set(['banner', 'main', 'contentinfo', 'navigation', 'complementary', 'region', 'search', 'form', 'dialog', 'alertdialog']);
/** @param {string} tag @param {Record<string, string>} attrs */
export const isLandmark = (tag, attrs) => (attrs.role ? LANDMARK_ROLES.has(attrs.role) : LANDMARK_TAGS.has(tag));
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
 * @typedef {{ tag: string, attrs: Record<string, string>, lang: string, hidden: boolean, link: boolean, region: boolean }} HtmlElement
 * lang：自己或最近的祖先写的 lang；hidden：自己或祖先有 aria-hidden="true"；link：在某个 <a> 里面（不算自己）；
 * region：自己或祖先是地标（header、main、footer、nav、aside，或者带地标、对话框的 role）
 * @typedef {{ text: string, lang: string, hidden: boolean, parent: string, region: boolean }} HtmlText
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
  /** @type {{ tag: string, lang: string, hidden: boolean, link: boolean, region: boolean }[]} */
  const stack = [{ tag: '#root', lang: '', hidden: false, link: false, region: false }];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(html); m; m = TOKEN.exec(html)) {
    const [, close, rawTag, rawAttrs, selfClose, text] = m;
    const top = stack[stack.length - 1];
    if (text !== undefined) {
      const t = decodeEntities(text);
      if (t.trim()) texts.push({ text: t, lang: top.lang, hidden: top.hidden, parent: top.tag, region: top.region });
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
    const region = top.region || isLandmark(tag, attrs);
    elements.push({ tag, attrs, lang, hidden, link: top.link, region });
    if (RAW.has(tag)) {
      const end = html.toLowerCase().indexOf(`</${tag}`, TOKEN.lastIndex);
      const stop = end < 0 ? html.length : end;
      raws.push({ tag: /** @type {'script' | 'style'} */ (tag), attrs, content: html.slice(TOKEN.lastIndex, stop) });
      TOKEN.lastIndex = end < 0 ? html.length : html.indexOf('>', end) + 1;
      continue;
    }
    if (!VOID.has(tag) && !selfClose) stack.push({ tag, lang, hidden, link: top.link || tag === 'a', region });
  }
  return { elements, texts, raws };
}
