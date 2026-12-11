// @ts-check
/**
 * 组装（ARCHITECTURE.md 1.1、3、12「组装」）：配置 + 照片文件 → 要发布什么。纯函数，不碰文件。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseConfig } from '../lib/config/read-config.js';
import { completeCatalog, planCatalog } from '../lib/catalog/plan-catalog.js';
import { CatalogSchema, catalogInconsistencies } from '../../src/model/catalog-schema.js';

/** @typedef {import('../lib/photos/scan.js').PhotoFile} PhotoFile */

/** 配置：对象 → 带行号的已加载配置（格式化成每个值一行，行号好对） @param {unknown} value */
function load(value) {
  const r = parseConfig(JSON.stringify(value, null, 2), 'afterglow.json');
  assert.ok(r.value, JSON.stringify(r.problems));
  return r.value;
}
/** 一张照片文件 @param {string} id @param {Partial<PhotoFile>} [extra] @returns {PhotoFile} */
const file = (id, extra = {}) => ({ id, source: `x/${id}.jpg`, hash: `sha256:${id}`, size: 1, mtimeMs: 1, ...extra });
/** @param {string} id @param {number} [w] @param {number} [h] */
const master = (id, w = 3, h = 2) => /** @type {[string, any]} */ ([id, { file: `${id}.0000abcd.jpg`, width: w, height: h, placeholder: 'data:image/webp;base64,AA', color: '#808080', possiblyDamaged: false, pipeline: 'v1' }]);
const codes = (/** @type {import('../lib/problems.js').Problem[]} */ ps, level = 'error') => ps.filter((p) => p.level === level).map((p) => p.code);
const messages = (/** @type {import('../lib/problems.js').Problem[]} */ ps, level = 'error') => ps.filter((p) => p.level === level).map((p) => `${p.where?.line ?? '-'} ${p.message}`);

const FILES = ['a1', 'a2', 'a3', 'b1', 'b2', 'f1', 'draft'].map((id) => file(id));
const BASE = {
  version: 1,
  site: { title: { zh: '测试站', en: 'Test' }, languages: ['zh', 'en'] },
  home: { featured: ['a2', 'f1.jpg', 'b1'] },
  series: [
    { id: 'aa', title: { zh: '甲', en: 'A' }, photos: ['a1', 'a2', 'a3', 'b1'] },
    { id: 'bb', title: { zh: '乙', en: 'B' }, cover: 'b2', photos: ['b1', 'b2'] },
  ],
  photos: {
    a1: { title: { zh: '标题', en: 'Title' }, alt: { zh: '描述', en: 'Alt' }, date: '2025-08' },
    'b1.jpg': { mainSeries: 'bb', title: { zh: '乙一', en: 'B one' } },
  },
};

describe('planCatalog：正常的配置', () => {
  const r = planCatalog(load(BASE), FILES);
  const draft = /** @type {NonNullable<typeof r.value>} */ (r.value);

  it('没有错误；没用上的照片提醒一次，不发布', () => {
    assert.deepEqual(codes(r.problems), []);
    assert.deepEqual(codes(r.problems, 'warning').sort(), ['plan.undated', 'plan.unused']);
    assert.match(messages(r.problems, 'warning').join('\n'), /这 1 张照片没写进任何系列、也不在精选里，先不发布：x\/draft\.jpg/);
    assert.deepEqual(draft.photos.map((p) => p.id), ['a1', 'a2', 'a3', 'b1', 'b2', 'f1']);
  });

  it('照片可以写文件名（带扩展名），都换成 id', () => {
    assert.deepEqual(draft.catalog.home.featured, ['a2', 'f1', 'b1']);
  });

  it('主系列：默认是排在最前面的系列，配置可以改；只在精选里的照片没有主系列', () => {
    const main = Object.fromEntries(draft.photos.map((p) => [p.id, p.mainSeries]));
    assert.deepEqual(main, { a1: 'aa', a2: 'aa', a3: 'aa', b1: 'bb', b2: 'bb', f1: undefined });
  });

  it('封面不写用第一张；首页系列不写就是全部系列', () => {
    assert.deepEqual(draft.catalog.series.map((s) => [s.id, s.cover]), [['aa', 'a1'], ['bb', 'b2']]);
    assert.deepEqual(draft.catalog.home.series, ['aa', 'bb']);
    assert.equal(draft.hero, undefined, '没写轮播：处理完图片后再补');
  });

  it('文字统一成 { zh, en? }；长文字是段落数组', () => {
    const a1 = draft.photos.find((p) => p.id === 'a1');
    assert.deepEqual(a1?.title, { zh: '标题', en: 'Title' });
    assert.equal(a1?.date, '2025-08');
    assert.deepEqual(draft.catalog.site.title, { zh: '测试站', en: 'Test' });
  });

  it('联系方式：账号原样进发布数据（去掉首尾空格），没写就没有这个字段', () => {
    const r = planCatalog(load({ ...BASE, about: { contacts: [
      { label: { zh: '邮箱', en: 'Email' }, handle: '  you@example.com ', url: 'mailto:you@example.com' },
      { label: 'Instagram', url: 'https://example.com/x' },
    ] } }), FILES);
    assert.deepEqual(r.value?.catalog.about.contacts, [
      { label: { zh: '邮箱', en: 'Email' }, handle: 'you@example.com', url: 'mailto:you@example.com' },
      { label: { zh: 'Instagram', en: 'Instagram' }, url: 'https://example.com/x' },
    ]);
  });
});

describe('planCatalog：拍摄时间和参数', () => {
  it('配置里的时间优先，其次照片里的；手写的拍摄参数盖过照片里的；没有时间的提醒', () => {
    const files = [
      file('p1', { exif: { takenAt: '2024-05-01T10:00:00', camera: 'X-T5', iso: 200 } }),
      file('p2', { exif: { takenAt: '2024-05-01T10:00:00' } }),
      file('p3'),
    ];
    const cfg = { version: 1, series: [{ id: 's', title: 's', photos: ['p1', 'p2', 'p3'] }], photos: { p1: { date: '2023', exif: { iso: 400 } } } };
    const r = planCatalog(load(cfg), files);
    const byId = Object.fromEntries((r.value?.photos ?? []).map((p) => [p.id, p]));
    assert.equal(byId.p1.date, '2023');
    assert.deepEqual(byId.p1.exif, { takenAt: '2024-05-01T10:00:00', camera: 'X-T5', iso: 400 });
    assert.equal(byId.p2.date, '2024-05-01T10:00');
    assert.equal(byId.p3.date, undefined);
    assert.match(messages(r.problems, 'warning').join('\n'), /这 1 张照片没有拍摄时间.*x\/p3\.jpg/);
  });
});

describe('planCatalog：引用写错', () => {
  it('找不到的照片：报在那一行，猜一个最像的', () => {
    const cfg = structuredClone(BASE);
    cfg.series[0].photos[2] = 'a4';
    cfg.home.featured.push('zzz-nothing-like-it');
    const r = planCatalog(load(cfg), FILES);
    assert.equal(r.value, undefined);
    const ms = messages(r.problems);
    assert.ok(ms.some((m) => /^\d+ 系列「aa」里的「a4」找不到这张照片。是不是想写「a\d」？$/.test(m)), ms.join('\n'));
    assert.ok(ms.some((m) => /精选里的「zzz-nothing-like-it」找不到这张照片。照片要放在 originals\/ 里/.test(m)), ms.join('\n'));
  });

  it('系列不存在：列出现有的系列', () => {
    const cfg = { ...structuredClone(BASE), home: { featured: [], series: ['aa', 'cc'] } };
    const r = planCatalog(load(cfg), FILES);
    assert.deepEqual(codes(r.problems), ['plan.unknown-series']);
    assert.match(messages(r.problems)[0], /首页展示的系列「cc」不存在。现有的系列：aa、bb/);
  });

  it('重复：系列 id、同一系列里的照片、精选里的照片、同一张照片写了两份文字', () => {
    const cfg = structuredClone(BASE);
    cfg.series.push({ id: 'aa', title: { zh: '重复', en: 'Dup' }, photos: ['a1'] });
    cfg.series[1].photos.push('b2.jpg');
    cfg.home.featured.push('a2');
    /** @type {any} */ (cfg.photos)['a1.jpg'] = { title: '又一份' };
    const r = planCatalog(load(cfg), FILES);
    assert.deepEqual(codes(r.problems).sort(), ['plan.duplicate-photo', 'plan.duplicate-photo', 'plan.duplicate-photo', 'plan.duplicate-series']);
    const ms = messages(r.problems).join('\n');
    assert.match(ms, /系列 id「aa」重复了（第 \d+ 行也是它）/);
    assert.match(ms, /系列「bb」里「b2\.jpg」写了两次（第 \d+ 行也有）/);
    assert.match(ms, /精选里「a2」写了两次/);
    assert.match(ms, /「a1\.jpg」和「a1」是同一张照片（第 \d+ 行），文字只能写一份/);
  });

  it('封面、轮播的照片、主系列都要在对应的系列里', () => {
    const cfg = structuredClone(BASE);
    /** @type {any} */ (cfg.series[1]).cover = 'a1';
    /** @type {any} */ (cfg.home).hero = [{ series: 'bb', photo: 'a2' }];
    /** @type {any} */ (cfg.photos)['b1.jpg'].mainSeries = 'aa';
    cfg.photos.a1 = { ...cfg.photos.a1, ...{ mainSeries: 'bb' } };
    const r = planCatalog(load(cfg), FILES);
    assert.deepEqual(codes(r.problems).sort(), ['plan.cover-not-in-series', 'plan.hero-not-in-series', 'plan.main-series']);
  });

  it('改名：上次发布的照片不见了，但多了一张内容一样的，提示改成新名字并列出所有行号', () => {
    const previous = /** @type {any} */ ({ photos: [{ id: 'a3', sourceHash: 'sha256:same' }] });
    const files = FILES.filter((f) => f.id !== 'a3').concat(file('a3-renamed', { hash: 'sha256:same', source: 'x/a3-renamed.jpg' }));
    const cfg = structuredClone(BASE);
    cfg.home.featured.push('a3');
    const r = planCatalog(load(cfg), files, previous);
    assert.deepEqual(codes(r.problems), ['plan.renamed']);
    assert.match(messages(r.problems)[0], /照片「a3」不见了，但多了一张内容完全一样的「a3-renamed\.jpg」，像是改了名。请把配置里的「a3」改成「a3-renamed」（第 \d+、\d+ 行）/);
  });
});

describe('planCatalog：提醒', () => {
  it('精选是空的：提醒', () => {
    const cfg = { ...structuredClone(BASE), home: { featured: [] } };
    assert.ok(codes(planCatalog(load(cfg), FILES).problems, 'warning').includes('plan.empty-featured'));
  });

  it('缺英文：按行号列出；不含汉字的不算；只开中文时不查', () => {
    const cfg = structuredClone(BASE);
    cfg.series[1].title = /** @type {any} */ ('乙');
    /** @type {any} */ (cfg.photos).a2 = { caption: '只有中文的说明', alt: 'Latin only' };
    const r = planCatalog(load(cfg), FILES);
    assert.deepEqual(r.missingEnglish.map((m) => m.what), ['bb 的名称', 'a2 的说明']);
    for (const m of r.missingEnglish) assert.ok(typeof m.line === 'number' && m.line > 0);
    assert.match(messages(r.problems, 'warning').join('\n'), /英文还缺 2 处，英文页上会先显示中文：第 \d+ 行 bb 的名称；第 \d+ 行 a2 的说明$/m);

    const zhOnly = structuredClone(cfg);
    zhOnly.site.languages = ['zh'];
    assert.deepEqual(planCatalog(load(zhOnly), FILES).missingEnglish, []);
  });

  it('缺英文：联系方式、其他网站直接写出名字（M1 质检问题 7）', () => {
    const cfg = { ...structuredClone(BASE), about: { contacts: [{ label: '微信', url: 'https://example.com/w' }] }, links: [{ label: '博客', url: 'https://example.com/blog' }] };
    assert.deepEqual(planCatalog(load(cfg), FILES).missingEnglish.map((m) => m.what), ['联系方式「微信」的名称', '其他网站「博客」的名称']);
  });
});

describe('completeCatalog：补上图片信息、定下首图轮播', () => {
  /** @param {any} cfg @param {[string, any][]} masters */
  const complete = (cfg, masters) => {
    const r = planCatalog(load(cfg), FILES);
    assert.ok(r.value, messages(r.problems).join('\n'));
    const ids = r.value.photos.map((p) => p.id);
    const all = new Map(ids.map((id) => master(id)));
    for (const [id, m] of masters) all.set(id, m);
    return completeCatalog(r.value, all);
  };

  it('结果符合发布数据的格式，引用都对得上', () => {
    const { catalog } = complete(BASE, []);
    assert.ok(CatalogSchema.safeParse(catalog).success);
    assert.deepEqual(catalogInconsistencies(catalog), []);
    assert.equal(/** @type {any} */ (catalog.photos[0]).source, undefined, '原图路径不进发布数据');
  });

  it('没写轮播：依次取首页系列的封面，跳过全景', () => {
    assert.deepEqual(complete(BASE, []).catalog.home.hero, [{ series: 'aa', photo: 'a1' }, { series: 'bb', photo: 'b2' }]);
    assert.deepEqual(complete(BASE, [master('a1', 5, 2)]).catalog.home.hero, [{ series: 'bb', photo: 'b2' }]);
  });

  it('写了轮播：没写照片的用封面；超过 heroCount 截掉；全景给提醒', () => {
    const cfg = { ...structuredClone(BASE), settings: { heroCount: 2 } };
    /** @type {any} */ (cfg.home).hero = [{ series: 'bb' }, { series: 'aa', photo: 'a3' }, { series: 'aa' }];
    const r = complete(cfg, [master('a3', 21, 9)]);
    assert.deepEqual(r.catalog.home.hero, [{ series: 'bb', photo: 'b2' }, { series: 'aa', photo: 'a3' }]);
    assert.deepEqual(r.problems.map((p) => p.code), ['plan.hero-panorama']);
  });
});
