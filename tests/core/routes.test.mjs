// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createRoutes, toPathParam, localeOfPath, TOP_SEGMENTS } from '../../src/core/routes.js';
import { LOCALES, LOCALE_CODES, PATH_PREFIXES } from '../../src/i18n/locales.js';
import { BASE_PATH } from '../../site.config.mjs';
import { views } from '../../src/views/index.js';
import { exampleSite } from '../views/fixture.mjs';

const zh = createRoutes(BASE_PATH, 'zh', LOCALES.zh.pathPrefix);
const en = createRoutes(BASE_PATH, 'en', LOCALES.en.pathPrefix);
const all = (/** @type {ReturnType<typeof createRoutes>} */ r) => [
  r.home(), r.featuredPage(1), r.featuredPage(2), r.allSeries(), r.series('bay-area-dusk'),
  r.photo('01-a'), r.allPhotos(), r.allPhotos(1), r.allPhotos(3), r.about(),
];

describe('createRoutes', () => {
  it('中文网址（6.1 节的表）', () => {
    assert.equal(zh.home(), '/afterglow/');
    assert.equal(zh.featuredPage(1), '/afterglow/');
    assert.equal(zh.featuredPage(2), '/afterglow/page/2/');
    assert.equal(zh.allSeries(), '/afterglow/series/');
    assert.equal(zh.series('bay-area-dusk'), '/afterglow/bay-area-dusk/');
    assert.equal(zh.photo('01-a'), '/afterglow/p/01-a/');
    assert.equal(zh.allPhotos(), '/afterglow/all/');
    assert.equal(zh.allPhotos(2), '/afterglow/all/2/');
    assert.equal(zh.about(), '/afterglow/about/');
    assert.equal(zh.external('/blog/'), '/blog/');
  });

  it('都以前缀开头、以 / 结尾；第 1 页没有 /1/', () => {
    for (const r of [zh, en]) for (const u of all(r)) {
      assert.ok(u.startsWith(`${BASE_PATH}/`) && u.endsWith('/'), u);
      assert.ok(!u.includes('/1/'), u);
    }
  });

  it('中英一一对应：英文就是在 /afterglow/ 后面插入 en/', () => {
    const z = all(zh), e = all(en);
    z.forEach((u, i) => assert.equal(e[i], u.replace(`${BASE_PATH}/`, `${BASE_PATH}/en/`)));
  });

  it('第一段都在 TOP_SEGMENTS 里，或者是系列 id，或者是语言前缀（网址从全站网址表和 createRoutes 的每个函数生成，不手写）', () => {
    const site = exampleSite();
    const seriesIds = new Set(site.catalog.series.map((/** @type {{ id: string }} */ x) => x.id));
    const urls = views.allPages(site).map((p) => p.view.canonical);
    // 还没进网址表的（单张大图页，M3）：createRoutes 的每个函数都调用一次
    for (const r of [zh, en]) {
      for (const [name, fn] of Object.entries(r)) {
        if (typeof fn !== 'function' || name === 'external') continue;
        const call = /** @type {(arg: unknown) => string} */ (fn);
        urls.push(call(name === 'series' ? [...seriesIds][0] : name === 'photo' ? '01-a' : 2));
      }
    }
    assert.ok(urls.length > 20, `${urls.length} 个网址`);
    const kinds = new Set();
    for (const u of urls) {
      const segs = u.slice(BASE_PATH.length + 1).split('/').filter(Boolean);
      const first = Object.values(PATH_PREFIXES).includes(segs[0]) ? segs[1] : segs[0];
      if (first === undefined || seriesIds.has(first)) continue;
      assert.ok(TOP_SEGMENTS.includes(first), `${u} 的第一段 ${first}`);
      kinds.add(first);
    }
    assert.deepEqual([...kinds].sort(), [...TOP_SEGMENTS].sort(), 'TOP_SEGMENTS 里没有用不上的名字');
  });
});

describe('toPathParam、localeOfPath', () => {
  it('网址 → [...path] 参数', () => {
    assert.equal(toPathParam(BASE_PATH, '/afterglow/'), undefined);
    assert.equal(toPathParam(BASE_PATH, '/afterglow/en/'), 'en');
    assert.equal(toPathParam(BASE_PATH, '/afterglow/en/bay-area-dusk/'), 'en/bay-area-dusk');
    assert.equal(toPathParam(BASE_PATH, '/afterglow/page/2/#featured'), 'page/2');
  });

  it('从网址认出语言', () => {
    assert.equal(localeOfPath(BASE_PATH, '/afterglow/', PATH_PREFIXES), 'zh');
    assert.equal(localeOfPath(BASE_PATH, '/afterglow/en/', PATH_PREFIXES), 'en');
    assert.equal(localeOfPath(BASE_PATH, '/afterglow/en/a/b/c/', PATH_PREFIXES), 'en');
    assert.equal(localeOfPath(BASE_PATH, '/afterglow/english/', PATH_PREFIXES), 'zh');
    assert.equal(localeOfPath(BASE_PATH, '/afterglow/404.html', PATH_PREFIXES), 'zh');
    assert.deepEqual(LOCALE_CODES, ['zh', 'en']);
  });
});
