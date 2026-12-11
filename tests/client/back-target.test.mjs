// @ts-check
/**
 * 「返回」（丁）该不该后退、写什么（src/client/lib/back-target.js，ARCHITECTURE.md 8.4，DESIGN 3.8）。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { backTarget } from '../../src/client/lib/back-target.js';

const O = 'https://example.github.io';
/** @type {Record<string, { name: string, lang: string }>} */
const SEEN = {
  '/afterglow/': { name: '首页', lang: 'zh-CN' },
  '/afterglow/series/': { name: '全部系列', lang: 'zh-CN' },
  '/afterglow/en/series/': { name: 'All Series', lang: 'en' },
};
/** @param {Partial<Parameters<typeof backTarget>[0]>} p */
const zh = (p) =>
  backTarget({
    referrer: '',
    here: `${O}/afterglow/bay-area-dusk/`,
    historyLength: 2,
    home: `${O}/afterglow/`,
    alternates: [`${O}/afterglow/en/bay-area-dusk/`],
    lang: 'zh-CN',
    recall: (path) => SEEN[path],
    ...p,
  });

describe('backTarget', () => {
  it('从本站的页面进来：后退，写上一页的名字', () => {
    assert.deepEqual(zh({ referrer: `${O}/afterglow/series/` }), { back: true, name: '全部系列' });
  });

  it('按路径比对：锚点、查询参数不影响', () => {
    assert.deepEqual(zh({ referrer: `${O}/afterglow/?x=1#featured` }), { back: true, name: '首页' });
  });

  it('本站但没记过名字（例如 404）：后退，只写「返回」', () => {
    assert.deepEqual(zh({ referrer: `${O}/afterglow/no-such-page/` }), { back: true });
  });

  it('从外面打开、手输网址、同一个域名下的别的站：不后退，保留「返回首页」', () => {
    assert.deepEqual(zh({ referrer: '' }), { back: false });
    assert.deepEqual(zh({ referrer: 'https://www.google.com/' }), { back: false });
    assert.deepEqual(zh({ referrer: `${O}/blog/post/` }), { back: false });
    assert.deepEqual(zh({ referrer: `${O}/` }), { back: false });
  });

  it('新标签页里打开（历史只有一条）：不后退', () => {
    assert.deepEqual(zh({ referrer: `${O}/afterglow/series/`, historyLength: 1 }), { back: false });
  });

  it('刚切换了语言（来源页是这一页的另一种语言版本）：按从外面打开处理', () => {
    assert.deepEqual(zh({ referrer: `${O}/afterglow/en/bay-area-dusk/` }), { back: false });
    const en = zh({
      here: `${O}/afterglow/en/bay-area-dusk/`,
      home: `${O}/afterglow/en/`,
      alternates: [`${O}/afterglow/bay-area-dusk/`],
      lang: 'en',
      referrer: `${O}/afterglow/bay-area-dusk/`,
    });
    assert.deepEqual(en, { back: false });
  });

  it('英文页：只认英文页面；记录里是另一种语言的页面也不后退', () => {
    const en = (/** @type {string} */ referrer) =>
      zh({ here: `${O}/afterglow/en/bay-area-dusk/`, home: `${O}/afterglow/en/`, alternates: [`${O}/afterglow/bay-area-dusk/`], lang: 'en', referrer });
    assert.deepEqual(en(`${O}/afterglow/en/series/`), { back: true, name: 'All Series' });
    assert.deepEqual(en(`${O}/afterglow/series/`), { back: false });
    assert.deepEqual(zh({ referrer: `${O}/afterglow/en/series/` }), { back: false });
  });

  it('来源页就是这一页自己（例如在这一页上又打开了这一页）：按从外面打开处理，写「返回首页」（DESIGN 3.8，2026-12-11）', () => {
    assert.deepEqual(zh({ referrer: `${O}/afterglow/bay-area-dusk/` }), { back: false });
    assert.deepEqual(zh({ referrer: `${O}/afterglow/bay-area-dusk/?x=1#p3` }), { back: false }, '锚点、查询参数不影响');
    const all = zh({ here: `${O}/afterglow/all/`, alternates: [`${O}/afterglow/en/all/`], referrer: `${O}/afterglow/all/` });
    assert.deepEqual(all, { back: false }, '全部照片页不写「返回全部照片」');
  });

  it('来源地址写坏了：不后退', () => {
    assert.deepEqual(zh({ referrer: 'not a url' }), { back: false });
  });
});
