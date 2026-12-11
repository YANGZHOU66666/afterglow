// @ts-check
/**
 * verify-dist 的两种语言对照（scripts/lib/verify/languages.js）：只看 HTML 本身和网址规则。
 * 独立审查发现：原来拿生成页面的同一份视图去对，两种语言互相指错也查不出来。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkLanguagePairs, counterpart, splitLocale } from '../lib/verify/languages.js';

const SITE = 'https://example.github.io';
const RULES = {
  base: '/photos/',
  siteUrl: SITE,
  locales: [
    { code: 'zh', tag: 'zh-CN', pathPrefix: '' },
    { code: 'en', tag: 'en', pathPrefix: 'en' },
  ],
};
/** 按网址规则写对的一页 @param {string} rest @param {'zh' | 'en'} lang */
const page = (rest, lang) => {
  const zh = `/photos/${rest}`;
  const en = `/photos/en/${rest}`;
  return {
    where: `dist/${lang === 'en' ? 'en/' : ''}${rest}index.html`,
    pathname: lang === 'zh' ? zh : en,
    htmlLang: lang === 'zh' ? 'zh-CN' : 'en',
    /** @type {[string, string][]} */
    alternates: [
      ['zh-CN', SITE + zh],
      ['en', SITE + en],
      ['x-default', SITE + zh],
    ],
    switches: [{ href: lang === 'zh' ? en : zh, hreflang: lang === 'zh' ? 'en' : 'zh-CN' }],
  };
};
const site = () => ['', 'about/', 'series/'].flatMap((rest) => [page(rest, 'zh'), page(rest, 'en')]);

describe('网址规则', () => {
  it('splitLocale、counterpart：/en/ 前缀；/photos/english/ 不是英文页', () => {
    assert.equal(splitLocale('/photos/en/about/', RULES)?.locale.code, 'en');
    assert.equal(splitLocale('/photos/en/about/', RULES)?.rest, 'about/');
    assert.equal(splitLocale('/photos/en/', RULES)?.rest, '');
    assert.equal(splitLocale('/photos/english/', RULES)?.locale.code, 'zh');
    assert.equal(splitLocale('/other/', RULES), undefined);
    assert.equal(counterpart('about/', RULES.locales[1], '/photos/'), '/photos/en/about/');
    assert.equal(counterpart('', RULES.locales[0], '/photos/'), '/photos/');
  });
});

describe('checkLanguagePairs', () => {
  it('写对的网站：没有问题；列出中文页和英文页的对应', () => {
    const r = checkLanguagePairs(site(), RULES);
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.pairs, [
      ['/photos/', '/photos/en/'],
      ['/photos/about/', '/photos/en/about/'],
      ['/photos/series/', '/photos/en/series/'],
    ]);
  });

  it('审查员的例子：关于页的 alternate 和语言按钮都指向另一种语言的首页（两边一致地错）', () => {
    const pages = site();
    for (const p of pages.filter((x) => x.pathname.endsWith('about/'))) {
      const otherHome = p.htmlLang === 'zh-CN' ? '/photos/en/' : '/photos/';
      p.alternates = p.alternates.map(([l, h]) => [l, l === p.htmlLang ? h : SITE + otherHome]);
      p.switches = [{ ...p.switches[0], href: otherHome }];
    }
    const { problems } = checkLanguagePairs(pages, RULES);
    assert.ok(problems.includes('dist/about/index.html：hreflang="en" 应该指向 https://example.github.io/photos/en/about/，实际是 https://example.github.io/photos/en/'));
    assert.ok(problems.includes('dist/about/index.html：语言按钮去的是 /photos/en/，应该是 /photos/en/about/'));
    assert.ok(problems.includes('dist/en/about/index.html：语言按钮去的是 /photos/，应该是 /photos/about/'));
    assert.ok(problems.some((m) => m.startsWith('dist/about/index.html：hreflang="en" 指向 https://example.github.io/photos/en/，但那一页的 hreflang="zh-CN" 没有指回来')));
  });

  it('少了一种语言的页面、多出 hreflang、lang 和网址不符、语言按钮的 hreflang 不对', () => {
    const pages = site().filter((p) => p.pathname !== '/photos/en/series/');
    pages[0].alternates.push(['fr', `${SITE}/photos/fr/`]);
    pages[1].htmlLang = 'zh-CN';
    pages[2].switches = [{ href: '/photos/en/about/', hreflang: 'zh-CN' }];
    const { problems } = checkLanguagePairs(pages, RULES);
    assert.ok(problems.includes('dist/series/index.html：没有对应的 en 页面 /photos/en/series/'));
    assert.ok(problems.includes('dist/index.html：多出来的 hreflang="fr"'));
    assert.ok(problems.includes('dist/en/index.html：<html lang="zh-CN">，按网址应该是 en'));
    assert.ok(problems.includes('dist/about/index.html：语言按钮的 hreflang 是 zh-CN，应该是 en'));
  });

  it('只开一种语言：只有自己和 x-default，不能有语言按钮', () => {
    const zhOnly = { ...RULES, locales: [RULES.locales[0]] };
    const p = page('about/', 'zh');
    p.alternates = p.alternates.filter(([l]) => l !== 'en');
    assert.deepEqual(checkLanguagePairs([{ ...p, switches: [] }], zhOnly).problems, []);
    assert.deepEqual(checkLanguagePairs([p], zhOnly).problems, ['dist/about/index.html：网站只开了一种语言，不应该有语言按钮']);
  });
});
