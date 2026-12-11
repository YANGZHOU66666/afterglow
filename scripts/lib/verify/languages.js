// @ts-check
/**
 * 两种语言的页面是否互相对上（ARCHITECTURE.md 6.3、6.4；verify-dist 第 1 项）。
 * 只看 dist/ 里的 HTML 本身和网址规则（英文页 = 中文页网址加 /en/ 前缀），不用生成页面的视图：
 * 视图错了（两种语言互相指错）也查得出来。404 不在这里查（按 6.4 另有规则）。
 */

/**
 * @typedef {object} BuiltPage dist 里的一页
 * @property {string} where 报错时显示的文件名
 * @property {string} pathname 这一页的网址，例如 /afterglow/en/about/
 * @property {string | undefined} htmlLang <html lang>
 * @property {[string, string][]} alternates <link rel="alternate" hreflang href>：[hreflang, href]
 * @property {{ href?: string, hreflang?: string }[]} switches 语言按钮（data-lang-switch）
 */

/**
 * @typedef {object} LanguageRules
 * @property {string} base 网站的路径，例如 /afterglow/
 * @property {string} siteUrl 网站的域名，例如 https://example.github.io
 * @property {{ code: string, tag: string, pathPrefix: string }[]} locales 这次生成的语言，主语言（没有前缀）在前
 */

/**
 * 网址属于哪种语言，去掉语言前缀后剩下的部分。
 * @param {string} pathname @param {LanguageRules} rules
 * @returns {{ locale: LanguageRules['locales'][number], rest: string } | undefined} 不在网站路径下时 undefined
 */
export function splitLocale(pathname, { base, locales }) {
  if (!pathname.startsWith(base)) return undefined;
  const after = pathname.slice(base.length);
  const prefixed = locales.find((l) => l.pathPrefix && (after === `${l.pathPrefix}/` || after.startsWith(`${l.pathPrefix}/`)));
  if (prefixed) return { locale: prefixed, rest: after.slice(prefixed.pathPrefix.length + 1) };
  const main = locales.find((l) => !l.pathPrefix);
  return main ? { locale: main, rest: after } : undefined;
}

/** 同一页在某种语言下的网址 @param {string} rest @param {{ pathPrefix: string }} locale @param {string} base */
export const counterpart = (rest, locale, base) => `${base}${locale.pathPrefix ? `${locale.pathPrefix}/` : ''}${rest}`;

/**
 * @param {BuiltPage[]} pages
 * @param {LanguageRules} rules
 * @returns {{ problems: string[], pairs: [string, string][] }} pairs：主语言页和其他语言的同一页，给 data-key 对照用
 */
export function checkLanguagePairs(pages, rules) {
  const { base, siteUrl, locales } = rules;
  /** @type {string[]} */
  const problems = [];
  /** @type {[string, string][]} */
  const pairs = [];
  const byPath = new Map(pages.map((p) => [p.pathname, p]));
  const absolute = (/** @type {string} */ href) => new URL(href, siteUrl).href;
  const pathOf = (/** @type {string} */ href) => {
    try {
      return new URL(href, siteUrl).pathname;
    } catch {
      return '';
    }
  };
  const main = locales.find((l) => !l.pathPrefix) ?? locales[0];

  for (const page of pages) {
    const { where } = page;
    const own = splitLocale(page.pathname, rules);
    if (!own) {
      problems.push(`${where}：网址 ${page.pathname} 不在 ${base} 下面`);
      continue;
    }
    if (page.htmlLang !== own.locale.tag) problems.push(`${where}：<html lang="${page.htmlLang ?? ''}">，按网址应该是 ${own.locale.tag}`);

    // 每种语言都有同一页（按网址一一对应）
    /** @type {Map<string, string>} hreflang → 应该指向的绝对网址 */
    const want = new Map();
    for (const l of locales) {
      const there = counterpart(own.rest, l, base);
      want.set(l.tag, absolute(there));
      if (!byPath.has(there)) problems.push(`${where}：没有对应的 ${l.tag} 页面 ${there}`);
      else if (own.locale === main && l !== main) pairs.push([page.pathname, there]);
    }
    want.set('x-default', absolute(counterpart(own.rest, main, base)));

    // hreflang：和网址规则一致；对方也指回来
    const got = new Map(page.alternates);
    for (const [lang, href] of want) {
      if (got.get(lang) !== href) problems.push(`${where}：hreflang="${lang}" 应该指向 ${href}，实际是 ${got.get(lang) ?? '（没有）'}`);
    }
    for (const lang of got.keys()) if (!want.has(lang)) problems.push(`${where}：多出来的 hreflang="${lang}"`);
    for (const [lang, href] of page.alternates) {
      if (lang === 'x-default' || lang === own.locale.tag) continue;
      const other = byPath.get(pathOf(href));
      if (!other) {
        problems.push(`${where}：hreflang="${lang}" 指向的 ${href} 不存在`);
        continue;
      }
      const back = new Map(other.alternates).get(own.locale.tag);
      if (back !== absolute(page.pathname)) problems.push(`${where}：hreflang="${lang}" 指向 ${href}，但那一页的 hreflang="${own.locale.tag}" 没有指回来（是 ${back ?? '（没有）'}）`);
    }

    // 语言按钮：去另一种语言的同一页，hreflang 写那种语言
    const others = locales.filter((l) => l !== own.locale);
    if (others.length === 0) {
      if (page.switches.length) problems.push(`${where}：网站只开了一种语言，不应该有语言按钮`);
      continue;
    }
    if (page.switches.length === 0) problems.push(`${where}：没有语言按钮（data-lang-switch）`);
    for (const s of page.switches) {
      const target = others.find((l) => l.tag === s.hreflang);
      if (!target) {
        problems.push(`${where}：语言按钮的 hreflang 是 ${s.hreflang ?? '（没有）'}，应该是 ${others.map((l) => l.tag).join(' 或 ')}`);
        continue;
      }
      const there = counterpart(own.rest, target, base);
      if (pathOf(s.href ?? '') !== there) problems.push(`${where}：语言按钮去的是 ${s.href ?? '（没有）'}，应该是 ${there}`);
    }
  }
  return { problems, pairs };
}
