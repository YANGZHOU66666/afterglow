// @ts-check
/** 和上次发布的比（ARCHITECTURE.md 2.3）：新增、删除、换图，「文字有改动」的判断（质检问题 14）：npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { diffCatalog } from '../lib/catalog/diff.js';

/** @param {string} id @param {object} [extra] */
const photo = (id, extra = {}) => ({
  id,
  file: `${id}.00000000.jpg`,
  width: 3,
  height: 2,
  placeholder: 'data:image/webp;base64,AA',
  color: '#808080',
  possiblyDamaged: false,
  sourceHash: `sha256:${id}`,
  pipeline: 'v1',
  mainSeries: 's',
  ...extra,
});
/** @param {any[]} photos @param {object} [series] @param {object} [extra] @returns {any} */
const catalog = (photos, series = {}, extra = {}) => ({
  format: 1,
  site: { title: { zh: 'A' }, languages: ['zh'] },
  settings: { heroCount: 6, featuredPerPage: 24, allPhotosPerPage: 24, drawerSeries: 8 },
  home: { hero: [], featured: [], series: ['s'] },
  series: [{ id: 's', title: { zh: 'S' }, cover: photos[0]?.id, photos: photos.map((p) => p.id), ...series }],
  photos,
  about: { contacts: [] },
  links: [],
  ...extra,
});

describe('diffCatalog', () => {
  const base = catalog([photo('a'), photo('b'), photo('c')]);

  it('新增、删除、换了图（原图指纹变了）', () => {
    const next = catalog([photo('a', { sourceHash: 'sha256:new' }), photo('c'), photo('d')]);
    const d = diffCatalog(base, next);
    assert.deepEqual([d.added, d.removed, d.updated], [['d'], ['b'], ['a']]);
  });

  it('第一次同步：全部是新增，不算文字改动', () => {
    assert.deepEqual(diffCatalog(undefined, base), { added: ['a', 'b', 'c'], removed: [], updated: [], textChanged: false });
  });

  it('只加、删照片：不算文字改动', () => {
    assert.equal(diffCatalog(base, catalog([photo('a'), photo('c')])).textChanged, false);
    assert.equal(diffCatalog(base, catalog([photo('0'), photo('a'), photo('b'), photo('c')])).textChanged, false, '默认封面跟着变');
    assert.equal(diffCatalog(base, catalog([photo('b'), photo('c')])).textChanged, false, '原来的封面被删了');
  });

  it('换了图，自带的拍摄参数、拍摄时间跟着变：不算；没换图、参数变了（手写的）：算', () => {
    const next = catalog([photo('a', { sourceHash: 'sha256:new', exif: { iso: 100 }, date: '2025' }), photo('b'), photo('c')]);
    assert.equal(diffCatalog(base, next).textChanged, false);
    assert.equal(diffCatalog(base, catalog([photo('a', { exif: { iso: 100 } }), photo('b'), photo('c')])).textChanged, true);
  });

  it('处理参数变了、母版图换了文件名：不算', () => {
    const next = catalog([photo('a', { pipeline: 'v2', file: 'a.11111111.jpg', color: '#000000' }), photo('b'), photo('c')]);
    assert.equal(diffCatalog(base, next).textChanged, false);
  });

  it('标题、说明、精选、顺序、封面、系列名、站名、设置、关于：算', () => {
    const changed = [
      catalog([photo('a', { title: { zh: 'x' } }), photo('b'), photo('c')]),
      catalog([photo('a', { caption: { zh: ['x'] } }), photo('b'), photo('c')]),
      catalog([photo('a'), photo('b'), photo('c')], {}, { home: { hero: [], featured: ['a'], series: ['s'] } }),
      catalog([photo('b'), photo('a'), photo('c')], { cover: 'a' }),
      catalog([photo('a'), photo('b'), photo('c')], { cover: 'c' }),
      catalog([photo('a'), photo('b'), photo('c')], { title: { zh: 'T' } }),
      { ...base, site: { ...base.site, title: { zh: 'B' } } },
      { ...base, settings: { ...base.settings, heroCount: 3 } },
      { ...base, about: { text: { zh: ['你好'] }, contacts: [] } },
    ];
    for (const [i, next] of changed.entries()) assert.equal(diffCatalog(base, next).textChanged, true, `第 ${i + 1} 种`);
  });

  it('系列之间的先后变了：算', () => {
    const two = { ...base, series: [base.series[0], { ...base.series[0], id: 't' }] };
    const swapped = { ...base, series: [two.series[1], two.series[0]] };
    assert.equal(diffCatalog(two, swapped).textChanged, true);
  });
});
