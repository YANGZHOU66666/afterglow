// @ts-check
/** 和上次发布的比（ARCHITECTURE.md 2.3）：新增、删除、换图，「文字有改动」的判断（质检问题 14）：npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { diffCatalog, sortKeys } from '../lib/catalog/diff.js';
import { CatalogSchema } from '../../src/model/catalog-schema.js';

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

  // M5 质检 C 轮问题 1：什么都没改，sync 也说「文字或排序有改动」——读出来的 exif 紧跟在 id 后面，新算出来的排在后面
  describe('对象里字段的先后不算，数组的先后照旧算', () => {
    /** 每一层对象的字段都倒过来排（数组的先后不动） @param {any} v @returns {any} */
    const reversed = (v) =>
      Array.isArray(v) ? v.map(reversed) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).reverse().map((k) => [k, reversed(v[k])])) : v;
    const exif = { camera: 'X100', focalLength: 35, aperture: 4, shutter: '1/125', iso: 320, takenAt: '2026-07-12T05:13:48' };

    it('只是字段先后不同：不算改动（exif 的位置、exif 里面、系列、站名、设置）', () => {
      const { id, ...rest } = photo('a');
      const read = catalog([{ id, exif, date: '2026-07', ...rest }, photo('b'), photo('c')]);
      const made = catalog([{ ...photo('a'), date: '2026-07', exif: reversed(exif) }, photo('b'), photo('c')]);
      assert.notEqual(JSON.stringify(read), JSON.stringify(made), '前提：转成字符串不一样');
      assert.equal(diffCatalog(read, made).textChanged, false);
      assert.equal(diffCatalog(base, reversed(base)).textChanged, false, '每一层都倒过来');
    });

    // 用固定的样例，不读仓库里的 catalog.json：npm test 不能跟着用户的照片内容变（M5 质检 D 轮问题 1）
    it('每一层、每种字段都写全的样例，和它字段倒过来的样子、按格式读进来的样子：没有改动', () => {
      const full = catalog(
        [
          {
            id: 'a',
            sourceHash: 'sha256:a',
            title: { zh: '甲', en: 'A' },
            caption: { zh: ['一', '二'], en: ['One', 'Two'] },
            alt: { zh: '图', en: 'Alt' },
            exif: { ...exif, lens: '23mm' },
            date: '2026-07-12',
            mainSeries: 's',
            file: 'a.00000000.jpg',
            width: 3,
            height: 2,
            placeholder: 'data:image/webp;base64,AA',
            color: '#808080',
            possiblyDamaged: false,
            pipeline: 'v1',
          },
          photo('b'),
          photo('c'),
        ],
        { intro: { zh: ['介绍'], en: ['Intro'] } },
        {
          site: { title: { zh: 'A', en: 'A' }, languages: ['zh', 'en'], tagline: { zh: '一句', en: 'Line' }, intro: { zh: ['开场'], en: ['Hello'] } },
          home: { featured: ['a', 'c'], series: ['s'], hero: [{ series: 's', photo: 'a' }, { series: 's', photo: 'b' }] },
          about: { text: { zh: ['关于'], en: ['About'] }, contacts: [{ label: { zh: '邮箱', en: 'Email' }, handle: 'someone', url: 'mailto:someone@example.invalid' }] },
          links: [{ label: { zh: '链接', en: 'Link' }, url: 'https://example.invalid/' }],
        },
      );
      const read = CatalogSchema.parse(reversed(full)); // sync 读上次的 catalog.json 就是这样读的
      const none = { added: [], removed: [], updated: [], textChanged: false };
      assert.deepEqual(diffCatalog(full, reversed(full)), none);
      assert.deepEqual(diffCatalog(read, full), none);
      assert.deepEqual(diffCatalog(full, read), none);
    });

    it('数组换了先后：照旧算改动（系列里的照片、精选、轮播、说明的段落、语言）', () => {
      const rich = catalog([photo('a', { caption: { zh: ['一', '二'] } }), photo('b'), photo('c')], {}, {
        home: { hero: [{ photo: 'a' }, { photo: 'b' }], featured: ['a', 'b'], series: ['s'] },
        site: { title: { zh: 'A' }, languages: ['zh', 'en'] },
      });
      const changed = [
        { ...rich, series: [{ ...rich.series[0], photos: ['b', 'a', 'c'] }] },
        { ...rich, home: { ...rich.home, featured: ['b', 'a'] } },
        { ...rich, home: { ...rich.home, hero: [{ photo: 'b' }, { photo: 'a' }] } },
        { ...rich, photos: [photo('a', { caption: { zh: ['二', '一'] } }), photo('b'), photo('c')] },
        { ...rich, site: { ...rich.site, languages: ['en', 'zh'] } },
      ];
      for (const [i, next] of changed.entries()) assert.equal(diffCatalog(rich, reversed(next)).textChanged, true, `第 ${i + 1} 种`);
    });

    it('sortKeys：字段按名字排，数组、null、字符串、数字照原样', () => {
      const v = sortKeys({ b: [3, { z: 1, a: null }, 1], a: 'x', c: { y: 2, x: 1 } });
      assert.equal(JSON.stringify(v), '{"a":"x","b":[3,{"a":null,"z":1},1],"c":{"x":1,"y":2}}');
      assert.equal(sortKeys(null), null);
      assert.equal(sortKeys('s'), 's');
    });
  });
});
