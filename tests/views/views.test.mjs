// @ts-check
/**
 * 视图（ARCHITECTURE.md 12「视图」）：示例数据做夹具，两种语言各测。不用构建，也不用 Astro。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { EAGER_COUNT } from '../../src/model/image-presets.js';
import { lastGrapheme, pickParagraphs, pickText } from '../../src/views/text.js';
import { contextList, heroAlt, listPosition, photoCell, photoContext, photoShot, photoText, shareImage } from '../../src/views/cells.js';
import { photoDescription, photoPage } from '../../src/views/photo.js';
import { cellName } from '../../scripts/lib/verify/cell-name.js';
import { views } from '../../src/views/index.js';
import { allPhotosOrder, contactName, handleView } from '../../src/views/pages.js';
import { PAGER_FULL, pageNumbers, pagerView } from '../../src/views/pager.js';
import { UI } from '../../src/i18n/ui.js';

const UI_EN = UI.en;
import { createSite } from '../../src/views/site.js';
import { FEATURED_ONLY, MISSING_EN_ALT, exampleCatalog, exampleSite } from './fixture.mjs';

const site = exampleSite();
/** @type {('zh' | 'en')[]} */
const BOTH = ['zh', 'en'];

describe('text：取当前语言的文字', () => {
  it('有就用；没有退回中文并标出实际语言；中文页不标', () => {
    assert.deepEqual(pickText({ zh: '外滩', en: 'The Bund' }, 'en'), { text: 'The Bund' });
    assert.deepEqual(pickText({ zh: '外滩' }, 'en'), { text: '外滩', lang: 'zh-CN' });
    assert.deepEqual(pickText({ zh: '外滩' }, 'zh'), { text: '外滩' });
    assert.deepEqual(pickParagraphs({ zh: ['一', '二'] }, 'en'), { paragraphs: ['一', '二'], lang: 'zh-CN' });
  });
});

describe('chrome：顶栏、目录、页脚', () => {
  for (const locale of BOTH) {
    it(`${locale}：目录列前 drawerSeries 个系列，多了才有「查看全部」；正在看；缩略图替代文字为空`, () => {
      const c = views.chrome(site, locale, { series: 'new-york-autumn' });
      assert.deepEqual(c.drawer.series.map((s) => s.id), ['bay-area-dusk', 'new-york-autumn', 'shanghai-summer', 'blue-hour']);
      assert.equal(c.drawer.allSeries, undefined);
      assert.deepEqual(c.drawer.series.map((s) => s.current), [false, true, false, false]);
      for (const s of c.drawer.series) assert.deepEqual(s.thumb.alt, { text: '' });
      assert.equal(c.homeHref, locale === 'zh' ? '/afterglow/' : '/afterglow/en/');
      assert.equal(c.drawer.allPhotosHref, locale === 'zh' ? '/afterglow/all/' : '/afterglow/en/all/');

      const few = views.chrome(exampleSite((cfg) => (cfg.settings.drawerSeries = 2)), locale);
      assert.equal(few.drawer.series.length, 2);
      assert.deepEqual(few.drawer.allSeries, { href: locale === 'zh' ? '/afterglow/series/' : '/afterglow/en/series/', total: 4 });
    });

    it(`${locale}：当前系列排在前 X 个之外时，在前 X 个下面多列一行当前系列（DESIGN 3.2，M1 质检问题 8）`, () => {
      const two = exampleSite((cfg) => (cfg.settings.drawerSeries = 2));
      for (const id of ['shanghai-summer', 'blue-hour']) {
        const c = views.chrome(two, locale, { series: id });
        assert.deepEqual(c.drawer.series.map((s) => s.id), ['bay-area-dusk', 'new-york-autumn', id], '前 X 个照配置的顺序，不挪动、不替换；当前的在最后');
        assert.deepEqual(c.drawer.series.map((s) => s.current), [false, false, true]);
        assert.equal(c.drawer.allSeries?.total, 4, '「查看全部」照样在');
      }
      const inside = views.chrome(two, locale, { series: 'bay-area-dusk' });
      assert.deepEqual(inside.drawer.series.map((s) => s.id), ['bay-area-dusk', 'new-york-autumn'], '当前的就在前 X 个里：还是 X 行');
      assert.deepEqual(inside.drawer.series.map((s) => s.current), [true, false]);
      assert.equal(views.chrome(two, locale, { page: 'all-series' }).drawer.series.length, 2, '不是系列页：还是 X 行');
    });
  }

  it('文字槽：所有语言的「目录」「关闭」都在，带各自的 lang；只开中文时只有中文', () => {
    const c = views.chrome(site, 'en');
    assert.deepEqual(c.slots.menu, [
      { text: '目录', lang: 'zh-CN' },
      { text: '关闭', lang: 'zh-CN' },
      { text: 'Contents', lang: 'en' },
      { text: 'Close', lang: 'en' },
    ]);
    assert.deepEqual(c.slots.close.map((w) => w.text), ['关闭', 'Close']);
    const zhOnly = exampleSite((cfg) => (cfg.site.languages = ['zh']));
    assert.deepEqual(views.chrome(zhOnly, 'zh').slots.menu.map((w) => w.text), ['目录', '关闭']);
  });
});

describe('每页都有的：标题、返回、语言按钮、hreflang', () => {
  it('系列页：标签页标题「名字 · 站名」，返回首页，语言按钮去另一种语言的同一页', () => {
    const zh = views.seriesPages(site, 'zh')[0];
    assert.equal(zh.title, '湾区 · 暮色 · Afterglow');
    assert.equal(zh.htmlLang, 'zh-CN');
    assert.equal(zh.pageName, '湾区 · 暮色');
    assert.deepEqual(zh.back, { href: '/afterglow/', label: '返回首页' });
    assert.deepEqual(zh.langSwitch, {
      href: '/afterglow/en/bay-area-dusk/',
      hreflang: 'en',
      items: [
        { label: '中', lang: 'zh-CN', current: true },
        { label: 'EN', lang: 'en', current: false },
      ],
      srText: '，切换到英文',
    });
    assert.deepEqual(zh.alternates.map((a) => a.href), ['/afterglow/bay-area-dusk/', '/afterglow/en/bay-area-dusk/']);
    const en = views.seriesPages(site, 'en')[0];
    assert.equal(en.title, 'Bay Area · Dusk · Afterglow');
    assert.deepEqual(en.back, { href: '/afterglow/en/', label: 'Back to Home' });
    assert.equal(en.langSwitch?.href, '/afterglow/bay-area-dusk/');
    assert.equal(en.langSwitch?.srText, ', switch to Chinese');
  });

  it('主屏幕上的名字（DESIGN 3.17）：每一页、404 的每一块都是这种语言的站名，不是这一页的标题', () => {
    for (const p of views.allPages(site)) assert.equal(p.view.appName, 'Afterglow', p.view.canonical);
    assert.deepEqual(views.notFound(site).variants.map((v) => v.appName), ['Afterglow', 'Afterglow']);
    const named = exampleSite((cfg) => (cfg.site.title = { zh: '余晖', en: 'Afterglow' }));
    assert.equal(views.seriesPages(named, 'zh')[0].appName, '余晖');
    assert.equal(views.seriesPages(named, 'en')[0].appName, 'Afterglow');
  });

  it('每一页（每种页面、每种语言）：hreflang 和语言按钮都按网址规则去另一种语言的同一页，对方也指回来', () => {
    const pages = views.allPages(site);
    const byHref = new Map(pages.map((p) => [p.view.canonical, p.view]));
    const kinds = new Set();
    const zhOf = (/** @type {string} */ href) => href.replace(/^\/afterglow\/en\//, '/afterglow/');
    const enOf = (/** @type {string} */ href) => href.replace(/^\/afterglow\//, '/afterglow/en/');
    for (const { view } of pages) {
      kinds.add(view.kind);
      const zh = zhOf(view.canonical);
      assert.deepEqual(
        view.alternates.map((a) => [a.hreflang, a.href]),
        [['zh-CN', zh], ['en', enOf(zh)]],
        view.canonical,
      );
      const other = view.locale === 'zh' ? enOf(zh) : zh;
      assert.deepEqual([view.langSwitch?.href, view.langSwitch?.hreflang], [other, view.locale === 'zh' ? 'en' : 'zh-CN'], view.canonical);
      const there = byHref.get(other);
      assert.ok(there, `${other} 是一页`);
      assert.equal(there?.alternates.find((a) => a.locale === view.locale)?.href, view.canonical, `${other} 指回 ${view.canonical}`);
    }
    assert.deepEqual([...kinds].sort(), ['about', 'all-photos', 'all-series', 'home', 'photo', 'series'], '每种页面都查到了');
  });

  it('只开中文：没有语言按钮，只有一种语言的 hreflang', () => {
    const zhOnly = exampleSite((cfg) => (cfg.site.languages = ['zh']));
    const v = views.about(zhOnly, 'zh');
    assert.equal(v.langSwitch, undefined);
    assert.equal(v.alternates.length, 1);
    assert.equal(views.allPages(zhOnly).length, views.allPages(site).length / 2);
  });

  it('首页：标签页标题只写站名，没有返回；精选第 2 页起标题带页数', () => {
    const pages = views.homePages(exampleSite((cfg) => (cfg.settings.featuredPerPage = 6)), 'zh');
    assert.equal(pages[0].title, 'Afterglow');
    assert.equal(pages[0].back, undefined);
    assert.equal(pages[0].pageName, '首页');
    assert.equal(pages[1].title, '精选 · 第 2 页，共 2 页 · Afterglow');
    assert.equal(pages[1].pageName, '首页', '精选第 N 页也叫「首页」');
  });

  it('第 2 页起的标签页标题（DESIGN 第 5 节总表）：精选、全部照片，两种语言；第 1 页照旧', () => {
    const s = exampleSite((cfg) => {
      cfg.settings.featuredPerPage = 6;
      cfg.settings.allPhotosPerPage = 6;
    });
    /** @param {'zh' | 'en'} locale */
    const titles = (locale) => ({
      home: views.homePages(s, locale).map((p) => p.title),
      all: views.allPhotosPages(s, locale).map((p) => p.title),
    });
    const zh = titles('zh');
    const en = titles('en');
    assert.deepEqual(zh.home, ['Afterglow', '精选 · 第 2 页，共 2 页 · Afterglow']);
    assert.deepEqual(en.home, ['Afterglow', 'Selected · Page 2 of 2 · Afterglow']);
    const m = zh.all.length;
    assert.ok(m >= 3);
    assert.deepEqual(zh.all, ['全部照片 · Afterglow', ...Array.from({ length: m - 1 }, (_, i) => `全部照片 · 第 ${i + 2} 页，共 ${m} 页 · Afterglow`)]);
    assert.deepEqual(en.all, ['All Photos · Afterglow', ...Array.from({ length: m - 1 }, (_, i) => `All Photos · Page ${i + 2} of ${m} · Afterglow`)]);
  });
});

describe('首页（精选的每一页）', () => {
  const small = exampleSite((cfg) => (cfg.settings.featuredPerPage = 6));
  for (const locale of BOTH) {
    it(`${locale}：按 featuredPerPage 分页，翻页链接带 #featured，每页都有首图`, () => {
      const pages = views.homePages(small, locale);
      const prefix = locale === 'zh' ? '/afterglow/' : '/afterglow/en/';
      assert.deepEqual(pages.map((p) => p.featured.cells.length), [6, 7], '13 张：最后一页只有 1 张，并入前一页');
      assert.deepEqual(pages[0].featured.pager.hrefs, [`${prefix}#featured`, `${prefix}page/2/#featured`]);
      assert.deepEqual(pages.map((p) => p.canonical), [prefix, `${prefix}page/2/`]);
      for (const p of pages) assert.equal(p.hero.slides.length, 6);
    });
  }

  it('懒加载：第 1 页首图第一张优先；第 2 页精选前几张不懒加载、第一张优先，首图第一张不懒加载但不优先', () => {
    const [p1, p2] = views.homePages(small, 'zh');
    const priorities = (/** @type {typeof p1} */ p) => [...p.hero.slides.map((h) => h.photo), ...p.featured.cells].filter((c) => c.priority).length;
    assert.equal(p1.hero.slides[0].photo.priority, true);
    assert.equal(p1.hero.slides[0].photo.loading, 'eager');
    assert.ok(p1.featured.cells.every((c) => c.loading === 'lazy'));
    assert.equal(priorities(p1), 1);
    assert.equal(p2.hero.slides[0].photo.loading, 'eager');
    assert.equal(p2.hero.slides[0].photo.priority, undefined);
    assert.deepEqual(p2.featured.cells.map((c) => c.loading), [...Array(EAGER_COUNT).fill('eager'), 'lazy']);
    assert.equal(p2.featured.cells[0].priority, true);
    assert.equal(priorities(p2), 1);
  });

  it('系列卡片：首页只放 home.series，总数更多时有「查看全部」（不放图）；封面替代文字为空', () => {
    const p = views.homePages(site, 'zh')[0];
    assert.deepEqual(p.series.cards.map((c) => c.key), ['s:bay-area-dusk', 's:new-york-autumn', 's:shanghai-summer']);
    assert.equal(p.series.count, '4 个', '「N 个」是全站系列的个数');
    const all = p.series.allSeries;
    assert.ok(all);
    // 「查看全部」不放图（DESIGN 3.6，用户 2026-12-11）：原来的 2×2 拼图和挑选规则作废
    assert.deepEqual(all, { href: '/afterglow/series/', total: 4, more: 1 });
    for (const c of p.series.cards.map((c) => c.cover)) assert.deepEqual(c.alt, { text: '' });
    // 首页列出了全部系列：没有这张卡片
    const every = exampleSite((cfg) => (cfg.home.series = cfg.series.map((/** @type {any} */ x) => x.id)));
    assert.equal(views.homePages(every, 'en')[0].series.allSeries, undefined);
  });

  it('首图轮播：标语、副标题来自配置；没写标语时用站名；每一张的读屏文字按这一页的语言拼好', () => {
    const [zh] = views.homePages(site, 'zh');
    assert.deepEqual(zh.hero.heading, pickText(site.catalog.site.tagline ?? site.catalog.site.title, 'zh'));
    assert.equal(zh.hero.sub?.text, site.catalog.site.intro?.zh[0]);
    const m = zh.hero.slides.length;
    const first = zh.hero.slides[0];
    const s = first.series.text;
    assert.equal(first.label, `第 1 张，共 ${m} 张：${s}`);
    assert.equal(first.dot, `第 1 张，共 ${m} 张`);
    assert.equal(first.enter, `进入系列：${s}`);
    assert.equal(first.live, `第 1 张，共 ${m} 张：${s}，${first.title?.text}`);
    assert.equal(first.href, '/afterglow/bay-area-dusk/');
    const [en] = views.homePages(site, 'en');
    assert.equal(en.hero.slides[1].label, `2 of ${m}: ${en.hero.slides[1].series.text}`);
    assert.equal(en.hero.slides[1].enter, `Open series: ${en.hero.slides[1].series.text}`);
    // 照片没有标题：播报不写逗号和标题；没写标语、介绍：标题用站名，没有副标题
    const bare = exampleSite((cfg) => {
      delete cfg.site.tagline;
      delete cfg.site.intro;
      delete cfg.photos[cfg.home.hero[0].photo].title;
    });
    const [b] = views.homePages(bare, 'en');
    assert.equal(b.hero.heading.text, pickText(bare.catalog.site.title, 'en').text);
    assert.equal(b.hero.sub, undefined);
    assert.equal(b.hero.slides[0].title, undefined);
    assert.equal(b.hero.slides[0].live, `1 of ${m}: ${b.hero.slides[0].series.text}`);
  });

  it('精选的张数：一页时只写张数；分了页时加「第 n 页，共 M 页」', () => {
    assert.equal(views.homePages(site, 'zh')[0].featured.count, `${site.catalog.home.featured.length} 张`);
    const small = exampleSite((cfg) => (cfg.settings.featuredPerPage = 6));
    const total = small.catalog.home.featured.length;
    assert.deepEqual(views.homePages(small, 'zh').map((p) => p.featured.count), [`${total} 张 · 第 1 页，共 2 页`, `${total} 张 · 第 2 页，共 2 页`]);
    assert.equal(views.homePages(small, 'en')[1].featured.count, `${total} photos · Page 2 of 2`);
  });

  it('首图轮播：写了就按配置', () => {
    assert.deepEqual(
      views.homePages(site, 'en')[0].hero.slides.map((h) => h.photo.id),
      site.catalog.home.hero.map((h) => h.photo),
    );
  });
});

describe('系列页', () => {
  it('前 EAGER_COUNT 张不懒加载，第一张优先；格子 key 是 p:<id>，没有「来自」', () => {
    const v = views.seriesPages(site, 'zh').find((s) => s.id === 'shanghai-summer');
    assert.ok(v);
    assert.deepEqual(v.cells.map((c) => c.loading), [...Array(EAGER_COUNT).fill('eager'), 'lazy']);
    assert.deepEqual(v.cells.map((c) => Boolean(c.priority)), [true, false, false, false, false, false, false]);
    assert.ok(v.cells.every((c) => c.key === `p:${c.id}` && c.from === undefined));
  });

  it('点照片去单张大图页（M3，决定 1）；悬停说明第二行是「01 / 07」', () => {
    const v = views.seriesPages(site, 'zh').find((s) => s.id === 'shanghai-summer');
    assert.ok(v);
    assert.equal(v.cells[0].href, `/afterglow/p/${v.cells[0].id}/`);
    const line = (/** @type {typeof v} */ page) => page?.cells.map((c) => c.cap.line.map((t) => t.text).join(' · '));
    assert.deepEqual(line(v), ['01 / 07', '02 / 07', '03 / 07', '04 / 07', '05 / 07', '06 / 07', '07 / 07']);
    assert.ok(v.cells.every((c) => c.cap.sr === undefined), '系列页不补只给读屏的字');
    const en = views.seriesPages(site, 'en').find((s) => s.id === 'shanghai-summer');
    assert.deepEqual(en?.cells.map((c) => c.href), v.cells.map((c) => c.href.replace('/afterglow/', '/afterglow/en/')), '英文页去英文的单张大图页');
    assert.deepEqual(line(en), line(v));
  });

  it('listPosition：至少两位，超过 99 张照常写', () => {
    assert.equal(listPosition(1, 5), '01 / 05');
    assert.equal(listPosition(12, 120), '12 / 120');
    assert.equal(listPosition(100, 120), '100 / 120');
  });

  it('缺英文：英文页退回中文并带 lang（夹具里 blue-hour 的介绍去掉了英文）', () => {
    const v = views.seriesPages(site, 'en').find((s) => s.id === 'blue-hour');
    assert.equal(v?.intro?.lang, 'zh-CN');
    assert.equal(v?.heading.lang, undefined);
  });
});

describe('照片的格子', () => {
  for (const locale of BOTH) {
    it(`${locale}：只在精选里的照片——所在列表是精选、没有「来自」`, () => {
      assert.deepEqual(photoContext(site, FEATURED_ONLY), { kind: 'featured' });
      const cell = photoCell(site, locale, FEATURED_ONLY, { place: 'featured' });
      assert.equal(cell.from, undefined);
      assert.equal(contextList(site, locale, FEATURED_ONLY).href, `${locale === 'zh' ? '/afterglow/' : '/afterglow/en/'}#featured`);
    });
  }

  it('alt 只放替代文字：没写、或者和标题一字不差时是空的（DESIGN 3.4，组长 2026-12-10）；「来自」写主系列', () => {
    const cell = photoCell(site, 'en', '06-nyc-f-train-skyline', { place: 'featured' });
    assert.equal(cell.alt.lang, 'zh-CN', '夹具里这张的描述去掉了英文：退回中文');
    assert.deepEqual(cell.from, { title: { text: 'New York · Late Autumn' }, href: '/afterglow/en/new-york-autumn/', last: 'n' });
    const noText = exampleSite((cfg) => delete cfg.photos['09-nyc-seagull']);
    assert.deepEqual(photoCell(noText, 'zh', '09-nyc-seagull').alt, { text: '' }, '不再退回「纽约 · 深秋 第 4 张」');
    const titleOnly = exampleSite((cfg) => delete cfg.photos['11-shanghai-suzhou-creek-overcast'].alt);
    assert.deepEqual(photoCell(titleOnly, 'zh', '11-shanghai-suzhou-creek-overcast').alt, { text: '' }, '不再退回标题');
    const same = exampleSite((cfg) => {
      cfg.photos['11-shanghai-suzhou-creek-overcast'].alt = { zh: '苏州河，阴天', en: 'Creek' };
    });
    assert.deepEqual(photoCell(same, 'zh', '11-shanghai-suzhou-creek-overcast').alt, { text: '' }, '和标题一字不差：当没写');
    assert.equal(photoCell(same, 'en', '11-shanghai-suzhou-creek-overcast').alt.text, 'Creek', '只比这一种语言的');
  });

  it('「来自」的最后一个字（构建时算好，大图里和箭头包在一起，DESIGN 3.11，M3 质检问题 4）：一个字形算一个，末尾空白不算', () => {
    assert.equal(lastGrapheme('上海 · 夏夜'), '夜');
    assert.equal(lastGrapheme('Shanghai · Summer Nights'), 's');
    assert.equal(lastGrapheme('Café '), 'é');
    assert.equal(lastGrapheme('Cafe\u0301'), 'e\u0301', '带组合变音符的字母算一个');
    assert.equal(lastGrapheme('夜里 👨‍👩‍👧'), '👨‍👩‍👧', '组合表情算一个');
    assert.equal(lastGrapheme(''), '');
  });

  it('首图的 alt 还是原来的「描述 → 标题 → 所在列表名 第 N 张」（新规则只管格子，首图 M4 再定）；最后一档和没有标题时的页面标题同一句（DESIGN 3.18）', () => {
    const noText = exampleSite((cfg) => delete cfg.photos['09-nyc-seagull']);
    assert.equal(heroAlt(noText, 'zh', '09-nyc-seagull').text, '纽约 · 深秋 第 4 张');
    assert.equal(heroAlt(noText, 'en', '09-nyc-seagull').text, 'Photo 4 in New York · Late Autumn');
    for (const l of BOTH) assert.equal(heroAlt(noText, l, '09-nyc-seagull').text, photoPage(noText, l, '09-nyc-seagull').pageName, `${l}：和页面标题一样`);
    assert.equal(heroAlt(site, 'en', FEATURED_ONLY).text, `Photo ${site.catalog.home.featured.indexOf(FEATURED_ONLY) + 1} in Selected`);
    const page = views.homePages(site, 'zh')[0];
    assert.deepEqual(page.hero.slides[0].photo.alt, heroAlt(site, 'zh', page.hero.slides[0].photo.id));
  });

  // DESIGN 3.4「念出来的例子」：上海 · 夏夜第 1 张（共 7 张），标题「苏州河，阴天」，2025 年 8 月。替代文字用夹具里的
  describe('读屏念的名字：DESIGN 3.4 的两张例子表', () => {
    const ID = '11-shanghai-suzhou-creek-overcast';
    const ALT = { zh: '阴天的苏州河，左边是一栋老公寓大楼，远处是东方明珠和陆家嘴的高楼', en: 'Suzhou Creek on an overcast day, an old apartment block on the left and the Oriental Pearl Tower and Lujiazui towers in the distance' };
    /** 四种情况：有替代文字、只有标题、两样都没有；最后是表下面那句「有替代文字、没有标题：把标题去掉，别的照旧」（M2 质检问题 8） */
    const cases = {
      alt: site,
      titleOnly: exampleSite((cfg) => delete cfg.photos[ID].alt),
      neither: exampleSite((cfg) => {
        delete cfg.photos[ID].alt;
        delete cfg.photos[ID].title;
      }),
      altOnly: exampleSite((cfg) => delete cfg.photos[ID].title),
    };
    /** @param {import('../../src/views/site.js').Site} s @param {'zh' | 'en'} l @param {any} place */
    const name = (s, l, place, id = ID) => cellName(photoCell(s, l, id, { place }));
    const table = {
      zh: {
        featured: [`${ALT.zh} 苏州河，阴天 上海 · 夏夜，系列第 1 张`, '苏州河，阴天 上海 · 夏夜，系列第 1 张', '上海 · 夏夜，系列第 1 张', `${ALT.zh} 上海 · 夏夜，系列第 1 张`],
        series: [`${ALT.zh} 苏州河，阴天 01 / 07`, '苏州河，阴天 01 / 07', '01 / 07', `${ALT.zh} 01 / 07`],
        all: [`${ALT.zh} 苏州河，阴天 上海 · 夏夜 · 2025 年 8 月，系列第 1 张`, '苏州河，阴天 上海 · 夏夜 · 2025 年 8 月，系列第 1 张', '上海 · 夏夜 · 2025 年 8 月，系列第 1 张', `${ALT.zh} 上海 · 夏夜 · 2025 年 8 月，系列第 1 张`],
      },
      en: {
        featured: [`${ALT.en} Suzhou Creek, Overcast Shanghai · Summer Nights, photo 1 in the series`, 'Suzhou Creek, Overcast Shanghai · Summer Nights, photo 1 in the series', 'Shanghai · Summer Nights, photo 1 in the series', `${ALT.en} Shanghai · Summer Nights, photo 1 in the series`],
        series: [`${ALT.en} Suzhou Creek, Overcast 01 / 07`, 'Suzhou Creek, Overcast 01 / 07', '01 / 07', `${ALT.en} 01 / 07`],
        all: [`${ALT.en} Suzhou Creek, Overcast Shanghai · Summer Nights · August 2025, photo 1 in the series`, 'Suzhou Creek, Overcast Shanghai · Summer Nights · August 2025, photo 1 in the series', 'Shanghai · Summer Nights · August 2025, photo 1 in the series', `${ALT.en} Shanghai · Summer Nights · August 2025, photo 1 in the series`],
      },
    };
    for (const l of BOTH) {
      it(`${l}：照片在系列里（精选、系列页、全部照片 × 四种情况）`, () => {
        const sites = Object.values(cases);
        assert.deepEqual(sites.map((s) => name(s, l, 'featured')), table[l].featured);
        assert.deepEqual(sites.map((s) => name(s, l, { series: 'shanghai-summer' })), table[l].series);
        assert.deepEqual(sites.map((s) => name(s, l, 'all-photos')), table[l].all);
      });
    }

    it('照片不在任何系列里（只在精选里）：补「，精选第 N 张」，N 是整个精选里的第几张；一个看得到的字都没有时不加逗号、英文首字母大写', () => {
      // 夹具里那张只在精选里的照片什么文字都没有：给它加上标题、替代文字、时间，三种情况都测
      const n = site.catalog.home.featured.indexOf(FEATURED_ONLY) + 1;
      const withText = (/** @type {boolean} */ alt, /** @type {boolean} */ title) =>
        exampleSite((cfg) => {
          cfg.photos[FEATURED_ONLY] = { date: '2025-08', ...(alt ? { alt: { zh: '替代', en: 'Alt' } } : {}), ...(title ? { title: { zh: '苏州河，阴天', en: 'Suzhou Creek, Overcast' } } : {}) };
        });
      const [a, t, none] = [withText(true, true), withText(false, true), withText(false, false)];
      assert.deepEqual([a, t, none].map((s) => name(s, 'zh', 'featured', FEATURED_ONLY)), [`替代 苏州河，阴天，精选第 ${n} 张`, `苏州河，阴天，精选第 ${n} 张`, `精选第 ${n} 张`]);
      assert.deepEqual([a, t, none].map((s) => name(s, 'en', 'featured', FEATURED_ONLY)), [`Alt Suzhou Creek, Overcast, photo ${n} in Selected`, `Suzhou Creek, Overcast, photo ${n} in Selected`, `Photo ${n} in Selected`]);
      assert.deepEqual([a, t, none].map((s) => name(s, 'zh', 'all-photos', FEATURED_ONLY)), [`替代 苏州河，阴天 2025 年 8 月，精选第 ${n} 张`, `苏州河，阴天 2025 年 8 月，精选第 ${n} 张`, `2025 年 8 月，精选第 ${n} 张`]);
      assert.deepEqual([a, t, none].map((s) => name(s, 'en', 'all-photos', FEATURED_ONLY)), [`Alt Suzhou Creek, Overcast August 2025, photo ${n} in Selected`, `Suzhou Creek, Overcast August 2025, photo ${n} in Selected`, `August 2025, photo ${n} in Selected`]);
      const altOnly = exampleSite((cfg) => {
        cfg.photos[FEATURED_ONLY] = { alt: { zh: '替代', en: 'Alt' } };
      });
      assert.equal(name(altOnly, 'zh', 'featured', FEATURED_ONLY), `替代 精选第 ${n} 张`);
      assert.equal(name(altOnly, 'en', 'featured', FEATURED_ONLY), `Alt Photo ${n} in Selected`);
      assert.deepEqual(photoCell(none, 'zh', FEATURED_ONLY, { place: 'featured' }).cap, { line: [], sr: `精选第 ${n} 张` }, '没有看得到的字：模板不放 .cap');
    });

    it('照片在几个系列里：说明写主系列，N 是在主系列里第几张；英文页系列名缺英文时那一段带 lang', () => {
      const s = exampleSite((cfg) => {
        cfg.series.find((/** @type {any} */ x) => x.id === 'blue-hour').photos.unshift(ID);
        cfg.series.find((/** @type {any} */ x) => x.id === 'shanghai-summer').title = { zh: '上海 · 夏夜' };
      });
      const cell = photoCell(s, 'en', ID, { place: 'featured' });
      assert.deepEqual(cell.cap.line, [{ text: '上海 · 夏夜', lang: 'zh-CN' }]);
      assert.equal(cell.cap.sr, ', photo 1 in the series');
      assert.deepEqual(photoCell(s, 'zh', ID, { place: { series: 'blue-hour' } }).cap.line, [{ text: '01 / 04' }], '系列页上按这一页的顺序');
    });
  });

  it('拍摄年月：从哪里打开大图都有，单张大图页也有（DESIGN 3.11 标题行，用户 2026-12-11 选了位置 1）', () => {
    const ID = '01-sf-golden-gate-pink-dusk';
    for (const place of /** @type {const} */ (['all-photos', 'featured', { series: 'bay-area-dusk' }])) {
      assert.equal(photoCell(site, 'zh', ID, { place }).date, '2024 年 1 月', JSON.stringify(place));
      assert.equal(photoCell(site, 'en', ID, { place }).date, 'January 2024', JSON.stringify(place));
    }
    assert.equal(photoPage(site, 'zh', ID).text.date, '2024 年 1 月');
    assert.equal(photoText(site, 'en', ID).date, 'January 2024');
    const s = exampleSite((cfg) => {
      cfg.photos[ID].date = '2023';
      delete cfg.photos['02-sf-skyline-lavender-dusk'].date;
    });
    assert.equal(photoText(s, 'zh', ID).date, '2023 年', '只写了年份');
    assert.equal('date' in photoText(s, 'zh', '02-sf-skyline-lavender-dusk'), false, '没写时没有');
  });

  describe('拍摄参数两行（用户 2026-12-11 定）：缺哪项不写哪项，不留多余的「·」；一行全缺时这一行没有', () => {
    const ID = '01-sf-golden-gate-pink-dusk';
    /** 给这张照片手写拍摄参数（配置里的覆盖）再组装 @param {object} exif */
    const withExif = (exif) => exampleSite((cfg) => (cfg.photos[ID] = { ...cfg.photos[ID], exif }));
    const FULL = { focalLength: 50, aperture: 5.6, shutter: '1/30', iso: 640, camera: 'Sony α7 IV', lens: 'FE 24-70mm F2.8 GM II' };

    it('全有：一行焦距 · 光圈 · 快门 · ISO，一行相机 · 镜头；快门的单位按语言', () => {
      const s = withExif(FULL);
      assert.deepEqual(photoShot(s, 'zh', ID), { exposure: ['50mm', 'f/5.6', '1/30 秒', 'ISO 640'], gear: ['Sony α7 IV', 'FE 24-70mm F2.8 GM II'] });
      assert.deepEqual(photoShot(s, 'en', ID), { exposure: ['50mm', 'f/5.6', '1/30 s', 'ISO 640'], gear: ['Sony α7 IV', 'FE 24-70mm F2.8 GM II'] });
      assert.deepEqual(photoText(s, 'zh', ID).shot, photoShot(s, 'zh', ID));
      assert.deepEqual(photoCell(s, 'zh', ID).shot, photoShot(s, 'zh', ID), '格子上也有，给大图用');
    });

    it('只有部分：缺的那项不写，一行全缺时这一行没有', () => {
      const cases = /** @type {const} */ ([
        [{ focalLength: 35, iso: 100 }, { exposure: ['35mm', 'ISO 100'] }],
        [{ aperture: 5.6, shutter: '1/30' }, { exposure: ['f/5.6', '1/30 秒'] }],
        [{ shutter: '2', camera: 'Ricoh GR III' }, { exposure: ['2 秒'], gear: ['Ricoh GR III'] }],
        [{ lens: 'FE 35mm F1.8' }, { gear: ['FE 35mm F1.8'] }],
        [{ camera: 'Sony α7 IV', focalLength: 24.5 }, { exposure: ['24.5mm'], gear: ['Sony α7 IV'] }],
        [{ camera: '  SONY\n ILCE-7M4 ', lens: ' ' }, { gear: ['SONY ILCE-7M4'] }],
      ]);
      for (const [exif, want] of cases) assert.deepEqual(photoShot(withExif(exif), 'zh', ID), want, JSON.stringify(exif));
    });

    it('全缺：没有参数（和以前没有参数时一样）；照片说明、年月照常', () => {
      assert.equal(photoShot(site, 'zh', ID), undefined);
      assert.equal('shot' in photoText(site, 'zh', ID), false);
      assert.equal('shot' in photoCell(site, 'en', ID), false);
      assert.equal(photoText(site, 'zh', ID).title?.text, site.photo(ID).title?.zh);
    });

    it('超长的镜头名原样保留（排版在页面上换行，check:browser 量 320 宽）', () => {
      const lens = 'iPhone 15 Pro Max back triple camera 6.765mm f/1.78 with a very long description';
      assert.deepEqual(photoShot(withExif({ lens, camera: 'Apple iPhone 15 Pro Max' }), 'en', ID)?.gear, ['Apple iPhone 15 Pro Max', lens]);
    });
  });

  describe('单张大图页（决定 1，ARCHITECTURE 3.4、3.6、6.2）', () => {
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      const home = locale === 'zh' ? '/afterglow/' : '/afterglow/en/';
      it(`每张要发布的照片一页，网址只用文件名；格子链接到它（${locale}）`, () => {
        const pages = views.photoPages(site, locale);
        assert.equal(pages.length, site.catalog.photos.length);
        for (const v of pages) {
          assert.equal(v.kind, 'photo');
          assert.equal(v.canonical, `${home}p/${v.id}/`);
          assert.deepEqual(v.alternates.map((a) => a.href), [`/afterglow/p/${v.id}/`, `/afterglow/en/p/${v.id}/`]);
          assert.equal(v.key, `p:${v.id}`);
          assert.equal(v.picture.loading, 'eager');
          assert.equal(v.picture.priority, true);
        }
        assert.equal(photoCell(site, locale, '01-sf-golden-gate-pink-dusk').href, `${home}p/01-sf-golden-gate-pink-dusk/`);
        const paths = views.allPages(site).map((e) => e.view.canonical);
        for (const v of pages) assert.ok(paths.includes(v.canonical), `网址表里有 ${v.canonical}`);
      });

      it(`在主系列里切换：位置、上一张、下一张，到头没有（${locale}）`, () => {
        const ids = site.series('bay-area-dusk').photos;
        const first = photoPage(site, locale, ids[0]);
        assert.equal(first.position, `1 / ${ids.length}`);
        assert.equal(first.prev, undefined);
        assert.equal(first.next, `${home}p/${ids[1]}/`);
        assert.deepEqual(first.scope, { title: pickText(site.series('bay-area-dusk').title, locale), href: `${home}bay-area-dusk/` });
        const last = photoPage(site, locale, ids[ids.length - 1]);
        assert.equal(last.position, `${ids.length} / ${ids.length}`);
        assert.equal(last.next, undefined);
        assert.equal(last.prev, `${home}p/${ids[ids.length - 2]}/`);
      });

      it(`只在精选里的照片：在整个精选里切换，范围名「精选」，去它所在的那一页（${locale}）`, () => {
        const ids = site.catalog.home.featured;
        const v = photoPage(site, locale, FEATURED_ONLY);
        const i = ids.indexOf(FEATURED_ONLY);
        assert.equal(v.position, `${i + 1} / ${ids.length}`);
        assert.equal(v.scope.title.text, locale === 'zh' ? '精选' : 'Selected');
        assert.equal(v.scope.href, `${home}#featured`);
        assert.equal(v.prev, i > 0 ? `${home}p/${ids[i - 1]}/` : undefined);
        assert.equal(v.next, i < ids.length - 1 ? `${home}p/${ids[i + 1]}/` : undefined);
      });
    }

    it('页面名是照片标题，没有标题时是「范围名 第 n 张」；描述是说明第一段，其次标题', () => {
      const v = photoPage(site, 'zh', '01-sf-golden-gate-pink-dusk');
      assert.equal(v.pageName, v.text.title?.text);
      assert.equal(v.title, `${v.text.title?.text} · Afterglow`);
      assert.equal(v.description, v.text.caption?.paragraphs[0] ?? v.text.title?.text);
      const bare = exampleSite((cfg) => {
        delete cfg.photos['01-sf-golden-gate-pink-dusk'].title;
        delete cfg.photos['01-sf-golden-gate-pink-dusk'].caption;
      });
      const u = photoPage(bare, 'en', '01-sf-golden-gate-pink-dusk');
      assert.equal(u.pageName, 'Photo 1 in Bay Area · Dusk');
      assert.equal(u.title, 'Photo 1 in Bay Area · Dusk · Afterglow');
      assert.equal(photoPage(bare, 'zh', '01-sf-golden-gate-pink-dusk').pageName, '湾区 · 暮色 第 1 张');
      const featuredOnly = photoPage(site, 'zh', FEATURED_ONLY);
      if (!featuredOnly.text.title) assert.match(featuredOnly.pageName, /^精选 第 \d+ 张$/);
      assert.equal(u.text.title, undefined);
      assert.ok(u.description.length > 0, '退回网站介绍');
    });
  });

  it('精选第 2 页上的照片：所在列表的网址是第 2 页', () => {
    const s = exampleSite((cfg) => {
      cfg.settings.featuredPerPage = 6;
    });
    const last = s.catalog.home.featured.at(-1);
    assert.equal(last, FEATURED_ONLY);
    assert.equal(contextList(s, 'zh', FEATURED_ONLY).href, '/afterglow/page/2/#featured');
  });
});

describe('翻页条', () => {
  it(`不超过 ${PAGER_FULL} 页时列全部页码；更多时只列第一页、最后一页、当前页和前后各一页，断开处是「…」（0）`, () => {
    assert.deepEqual(pageNumbers(1, 1), [1]);
    assert.deepEqual(pageNumbers(4, 7), [1, 2, 3, 4, 5, 6, 7]);
    assert.deepEqual(pageNumbers(1, 10), [1, 2, 0, 10]);
    assert.deepEqual(pageNumbers(2, 10), [1, 2, 3, 0, 10]);
    assert.deepEqual(pageNumbers(3, 10), [1, 2, 3, 4, 0, 10]);
    assert.deepEqual(pageNumbers(5, 10), [1, 0, 4, 5, 6, 0, 10]);
    assert.deepEqual(pageNumbers(9, 10), [1, 0, 8, 9, 10]);
    assert.deepEqual(pageNumbers(10, 10), [1, 0, 9, 10]);
  });

  it('上一页、下一页、页码都带锚点；第一页没有上一页，最后一页没有下一页', () => {
    const hrefs = ['/a/', '/a/page/2/', '/a/page/3/'];
    const first = pagerView(hrefs, 1, 'featured');
    assert.equal(first.prev, undefined);
    assert.equal(first.next, '/a/page/2/#featured');
    const mid = pagerView(hrefs, 2, 'featured');
    assert.equal(mid.prev, '/a/#featured');
    assert.equal(mid.next, '/a/page/3/#featured');
    assert.deepEqual(mid.items, [
      { n: 1, href: '/a/#featured', current: false },
      { n: 2, href: '/a/page/2/#featured', current: true },
      { n: 3, href: '/a/page/3/#featured', current: false },
    ]);
    assert.equal(pagerView(hrefs, 3, 'featured').next, undefined);
    assert.deepEqual(pagerView(Array.from({ length: 9 }, (_, i) => `/p/${i + 1}/`), 5, 'by-date').items[1], { gap: true });
  });
});

describe('全部照片', () => {
  it('按拍摄时间从新到旧；同一时间按系列顺序；没有时间的在最后', () => {
    const order = allPhotosOrder(site);
    const dates = order.map((id) => site.photo(id).date);
    const dated = dates.filter(Boolean);
    assert.deepEqual(dated, [...dated].sort().reverse());
    assert.equal(order.at(-1), FEATURED_ONLY, '没有时间的放最后');
    assert.equal(order.length, site.catalog.photos.length);
  });

  describe('严格按拍摄时间，精确到秒（用户 2026-12-26 定）', () => {
    /**
     * 只给写到的照片时间，其他照片都没有时间。照片用编号写（"01"、"99"）：
     * 01–05 湾区、06–10 纽约、11–17 上海，按这个系列顺序；99 只在精选里。
     * @param {Record<string, { date?: string, takenAt?: string }>} times
     */
    const timed = (times) => {
      const catalog = exampleCatalog();
      for (const p of catalog.photos) {
        const t = times[p.id.slice(0, 2)];
        delete p.date;
        delete p.exif;
        if (t?.date) p.date = t.date;
        if (t?.takenAt) p.exif = { takenAt: t.takenAt };
      }
      return createSite(catalog, { basePath: '/afterglow', resolveImage: (file) => ({ placeholder: file }) });
    };
    /** 全部照片的顺序（编号） @param {Record<string, { date?: string, takenAt?: string }>} times */
    const all = (times) => allPhotosOrder(timed(times)).map((id) => id.slice(0, 2));
    /** 只看写到的那几张 @param {Record<string, { date?: string, takenAt?: string }>} times */
    const order = (times) => all(times).slice(0, Object.keys(times).length);

    it('同一个月、同一天里也从新到旧，不同系列的穿插着排', () => {
      assert.deepEqual(
        order({
          '01': { date: '2025-01', takenAt: '2025-01-16T10:59:07' },
          '02': { date: '2025-01', takenAt: '2025-01-20T09:24:20' },
          '06': { date: '2025-01', takenAt: '2025-01-16T14:08:25' },
          '07': { date: '2025-01', takenAt: '2025-01-21T05:39:52' },
          11: { date: '2025-01', takenAt: '2025-01-16T14:08:26' },
          12: { date: '2025-02', takenAt: '2025-02-01T00:00:00' },
        }),
        ['12', '07', '02', '11', '06', '01'],
      );
    });

    it('只有月份的排在同一个月有准确时间的后面，前一个月的前面；只有月份的之间按系列顺序', () => {
      assert.deepEqual(
        order({
          '01': { date: '2025-01' },
          '06': { date: '2025-01' },
          '07': { date: '2025-01', takenAt: '2025-01-01T00:00:01' },
          11: { date: '2024-12', takenAt: '2024-12-31T23:59:59' },
          12: { date: '2025-01', takenAt: '2025-01-31T08:00:00' },
        }),
        ['12', '07', '01', '06', '11'],
      );
    });

    it('配置里写到日、写到分的，和照片自带时间的一起比', () => {
      assert.deepEqual(
        order({
          '01': { date: '2025-01-16T14:30' },
          '02': { date: '2025-01-16' },
          '06': { date: '2025-01', takenAt: '2025-01-16T14:29:59' },
          '07': { date: '2025-01', takenAt: '2025-01-16T14:30:01' },
          11: { date: '2025-01', takenAt: '2025-01-15T20:00:00' },
        }),
        ['07', '01', '06', '02', '11'],
      );
    });

    it('date 和照片自带的时间对不上：按 date 排', () => {
      assert.deepEqual(
        order({
          '01': { date: '2024-11', takenAt: '2026-06-01T12:00:00' },
          '06': { date: '2025-01', takenAt: '2025-01-16T14:08:25' },
          '07': { date: '2025-03', takenAt: '2023-01-01T00:00:00' },
        }),
        ['07', '06', '01'],
      );
    });

    it('时间完全一样：按系列顺序，只在精选里的排在后面', () => {
      const same = { date: '2025-01', takenAt: '2025-01-16T14:08:25' };
      assert.deepEqual(order({ 99: same, 11: same, '06': same, '02': same, '01': same }), ['01', '02', '06', '11', '99']);
    });

    it('没有时间的在最后，按系列顺序；没有 date 就算没有时间', () => {
      const got = all({ '05': { takenAt: '2026-01-01T00:00:00' }, 17: { date: '2020' } });
      assert.equal(got[0], '17');
      assert.deepEqual(got.slice(1), ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15', '16', '99']);
    });

    it('同一年的照片总是连在一起：每一年只出现一段', () => {
      const pages = views.allPhotosPages(
        timed({
          '01': { date: '2025' },
          '02': { date: '2024-11', takenAt: '2026-06-01T12:00:00' },
          '06': { date: '2025-12', takenAt: '2025-12-31T23:59:59' },
          '07': { date: '2024-12', takenAt: '2024-12-31T23:59:59' },
          11: { date: '2025-01', takenAt: '2025-01-01T00:00:00' },
        }),
        'zh',
      );
      const years = pages.flatMap((p) => p.years.filter((y) => !y.continued).map((y) => y.key));
      assert.deepEqual(years, ['y:2025', 'y:2024', 'y:unknown']);
    });
  });

  for (const locale of BOTH) {
    it(`${locale}：按年份分段、分页，翻页链接带 #by-date；年份 key 两种语言一样`, () => {
      const s = exampleSite((cfg) => (cfg.settings.allPhotosPerPage = 6));
      const pages = views.allPhotosPages(s, locale);
      assert.ok(pages.length >= 2);
      assert.equal(pages.reduce((n, p) => n + p.years.reduce((m, y) => m + y.cells.length, 0), 0), 18);
      assert.ok(pages[0].pager.hrefs.every((h) => h.endsWith('#by-date')));
      assert.equal(pages[0].count, locale === 'zh' ? `${pages[0].total} 张 · 第 1 页，共 ${pages.length} 页` : `${pages[0].total} photos · Page 1 of ${pages.length}`);
      const last = pages.at(-1)?.years.at(-1);
      assert.equal(last?.key, 'y:unknown');
      assert.equal(last?.label, locale === 'zh' ? '时间未知' : 'Date unknown');
      for (const p of pages.slice(1)) {
        const first = p.years[0];
        const prev = pages[p.page - 2].years.at(-1);
        assert.equal(first.continued, prev?.key === first.key, '接上一页：只在同一年被分到两页时');
      }
      assert.deepEqual(
        pages.map((p) => p.years.map((y) => y.key)),
        views.allPhotosPages(s, locale === 'zh' ? 'en' : 'zh').map((p) => p.years.map((y) => y.key)),
      );
    });
  }
});

describe('全部系列、关于、404', () => {
  it('全部系列：所有系列，第一张封面优先', () => {
    const v = views.allSeries(site, 'en');
    assert.equal(v.cards.length, 4);
    assert.equal(v.cards[0].cover.priority, true);
    // 描述按系列的个数和名字生成（DESIGN 3.18，M5）；页头说明照旧
    assert.equal(v.description, '4 series: Bay Area · Dusk, New York · Late Autumn, Shanghai · Summer Nights, Blue Hour.');
    assert.equal(views.allSeries(site, 'zh').description, '4 个系列：湾区 · 暮色、纽约 · 深秋、上海 · 夏夜、蓝调时刻。');
  });

  it('关于：正文、联系方式原样输出网址（mailto、外站）', () => {
    const v = views.about(site, 'en');
    assert.deepEqual(v.contacts.map((c) => c.href), ['mailto:you@example.com', 'https://example.com/your-instagram']);
    assert.deepEqual(v.contacts.map((c) => c.label), [{ text: 'Email' }, { text: 'Instagram' }]);
    assert.deepEqual(v.contacts.map((c) => c.key), ['contact:1', 'contact:2']);
    assert.deepEqual(v.text?.keys, ['about:1', 'about:2'], '每一段的 key（切换语言时认同一段，6.5）');
  });

  it('联系方式的账号（DESIGN 3.10）：不翻译，两种语言一样；「@」「.」前面分段（组件在段之间插 <wbr>）；没写就没有', () => {
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      const v = views.about(site, locale);
      assert.deepEqual(v.contacts.map((c) => c.handle), [{ pieces: ['you', '@example', '.com'] }, { pieces: ['@your-name'] }], locale);
    }
    const none = exampleSite((c) => { delete c.about.contacts[1].handle; });
    assert.equal(views.about(none, 'en').contacts[1].handle, undefined);
    assert.ok(!('handle' in views.about(none, 'en').contacts[1]));
  });

  it('联系方式链接的读屏名字（质检 M1 问题 5）：「名称 账号」，账号完整、不被 <wbr> 拆开；没写账号的没有', () => {
    assert.deepEqual(views.about(site, 'zh').contacts.map((c) => c.name), [{ text: '邮箱 you@example.com' }, { text: 'Instagram @your-name' }]);
    assert.deepEqual(views.about(site, 'en').contacts.map((c) => c.name), [{ text: 'Email you@example.com' }, { text: 'Instagram @your-name' }]);
    const none = exampleSite((c) => { delete c.about.contacts[1].handle; });
    assert.ok(!('name' in views.about(none, 'zh').contacts[1]));
    // 可见文字都在名字里（WCAG 2.5.3）
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      for (const c of views.about(site, locale).contacts) {
        assert.ok(c.name?.text.includes(c.label.text) && c.name.text.includes(c.handle?.pieces.join('') ?? '?'), `${locale} ${c.key}`);
      }
    }
  });

  it('联系方式链接的读屏名字：名称退回中文时名字也标中文；名称和账号语言不同时不加（一个 aria-label 只能标一种语言）', () => {
    assert.deepEqual(contactName({ text: '邮箱', lang: 'zh-CN' }, 'you@example.com', handleView('you@example.com', 'en')), { text: '邮箱 you@example.com', lang: 'zh-CN' });
    assert.deepEqual(contactName({ text: '微信', lang: 'zh-CN' }, '光影', handleView('光影', 'en')), { text: '微信 光影', lang: 'zh-CN' });
    assert.equal(contactName({ text: 'WeChat' }, '光影', handleView('光影', 'en')), undefined);
    assert.deepEqual(contactName({ text: '微信' }, '光影', handleView('光影', 'zh')), { text: '微信 光影' });
  });

  it('联系方式的账号：没有汉字就是语言中立，不带 lang；中文昵称在英文页上带 lang="zh-CN"', () => {
    assert.deepEqual(handleView('first.last@mail.example.com', 'en'), { pieces: ['first', '.last', '@mail', '.example', '.com'] });
    assert.deepEqual(handleView('@光影', 'en'), { pieces: ['@光影'], lang: 'zh-CN' });
    assert.deepEqual(handleView('@光影', 'zh'), { pieces: ['@光影'] });
    assert.deepEqual(handleView('小红书号.光影', 'en'), { pieces: ['小红书号', '.光影'], lang: 'zh-CN' });
    assert.equal(handleView('a@b.c', 'en').pieces.join(''), 'a@b.c', '拼起来就是原来的账号');
  });

  it('404：每种语言一块，id 后缀不重名，语言按钮去另一种语言的首页', () => {
    const v = views.notFound(site);
    assert.deepEqual(v.variants.map((x) => [x.locale, x.htmlLang, x.idSuffix]), [['zh', 'zh-CN', ''], ['en', 'en', '-en']]);
    assert.deepEqual(v.variants.map((x) => x.langSwitch?.href), ['/afterglow/en/', '/afterglow/']);
    assert.deepEqual(v.variants.map((x) => x.documentTitle), ['找不到这一页 · Afterglow', 'Page not found · Afterglow']);
    assert.deepEqual(v.variants.map((x) => x.home), [
      { href: '/afterglow/', label: '回到首页' },
      { href: '/afterglow/en/', label: 'Go to the home page' },
    ], 'DESIGN 第 5 节总表');
    assert.ok(v.variants.every((x) => x.chrome.drawer.series.every((s) => !s.current)), '没有当前项');
  });

  it('404：两块的顶栏、页脚名字不同（质检 M1 问题 6：同样的地标要分得开），用这种语言自己的名字', () => {
    assert.deepEqual(views.notFound(site).variants.map((x) => x.regionLabel), ['中文', 'English']);
  });
});

describe('全站网址表', () => {
  it('两种语言一一对应；网址不重复；中文首页的参数是 undefined', () => {
    const pages = views.allPages(site);
    const paths = pages.map((p) => p.path);
    assert.equal(new Set(paths).size, paths.length);
    assert.ok(paths.includes(undefined));
    assert.ok(paths.includes('en'));
    const zh = pages.filter((p) => p.view.locale === 'zh').map((p) => p.view.canonical);
    const en = pages.filter((p) => p.view.locale === 'en').map((p) => p.view.canonical);
    assert.deepEqual(en, zh.map((h) => h.replace(/^\/afterglow\//, '/afterglow/en/')));
  });

  it('正在看：系列页的目录标出这个系列，其他页没有', () => {
    for (const p of views.allPages(site)) {
      const current = p.chrome.drawer.series.filter((s) => s.current).map((s) => s.id);
      assert.deepEqual(current, p.view.kind === 'series' ? [p.view.id] : []);
    }
  });

  it('当前是全部照片、关于、全部系列时，目录里那一行是当前项（DESIGN 3.2）；首页、系列页没有', () => {
    for (const p of views.allPages(site)) {
      const want = { 'all-photos': 'all-photos', about: 'about', 'all-series': 'all-series' }[/** @type {string} */ (p.view.kind)];
      assert.equal(p.chrome.drawer.currentPage, want, p.view.canonical);
    }
    assert.ok(views.notFound(site).variants.every((x) => x.chrome.drawer.currentPage === undefined), '404 没有当前项');
  });
});

describe('分享卡片（DESIGN 3.18，F8，M5）', () => {
  const fileOf = (/** @type {string} */ id) => site.photo(id).file;
  const heroFile = fileOf(site.catalog.home.hero[0].photo);

  it('每种页用哪张：单张大图页用这张、系列页用封面、其他页用首屏轮播第一张；两种语言同一张', () => {
    for (const { view } of views.allPages(site)) {
      assert.ok(view.ogImage, `${view.canonical} 有分享图`);
      const want = view.kind === 'photo' ? fileOf(view.id) : view.kind === 'series' ? fileOf(site.series(view.id).cover) : heroFile;
      assert.equal(view.ogImage.file, want, view.canonical);
    }
    assert.equal(heroFile, '01-sf-golden-gate-pink-dusk.0000abcd.jpg', '示例的首屏第一张：粉色黄昏，金门大桥');
  });

  it('替代文字：这一页的语言，图片描述 → 标题 → 「所在列表 第 N 张」，和首图轮播一样', () => {
    for (const { view } of views.allPages(site)) {
      const id = view.kind === 'photo' ? view.id : view.kind === 'series' ? site.series(view.id).cover : site.catalog.home.hero[0].photo;
      assert.equal(view.ogImage?.alt, heroAlt(site, view.locale, id).text, view.canonical);
      assert.ok(view.ogImage?.alt.trim(), `${view.canonical} 替代文字不是空的`);
    }
    const bare = exampleSite((cfg) => {
      delete cfg.photos['16-shanghai-bund-night-panorama'].alt;
      delete cfg.photos['16-shanghai-bund-night-panorama'].title;
    });
    assert.equal(photoPage(bare, 'zh', '16-shanghai-bund-night-panorama').ogImage?.alt, '上海 · 夏夜 第 6 张');
    assert.equal(photoPage(bare, 'en', '16-shanghai-bund-night-panorama').ogImage?.alt, 'Photo 6 in Shanghai · Summer Nights', '英文和页面标题同一句');
    assert.equal(photoPage(bare, 'en', '16-shanghai-bund-night-panorama').pageName, 'Photo 6 in Shanghai · Summer Nights');
  });

  it('没有首屏轮播时，全站图退到精选第一张', () => {
    const s = exampleSite((cfg) => (cfg.home.hero = []));
    assert.equal(views.about(s, 'zh').ogImage?.file, s.photo(s.catalog.home.featured[0]).file);
  });

  describe('单张大图页的描述', () => {
    const id = '02-sf-skyline-lavender-dusk';
    const edit = (/** @type {(p: any, cfg: any) => void} */ f) => exampleSite((cfg) => f(cfg.photos[id], cfg));

    it('有说明：说明的第一段（不变）', () => {
      const s = edit((p) => (p.caption = { zh: ['第一段。', '第二段。'], en: ['First.', 'Second.'] }));
      assert.equal(photoDescription(s, 'zh', id), '第一段。');
      assert.equal(photoDescription(s, 'en', id), 'First.');
    });

    it('没写说明：图片描述补上句号，不再用标题；已经有句末标点的不补', () => {
      const s = edit((p) => {
        delete p.caption;
        p.title = { zh: '标题', en: 'Title' };
        p.alt = { zh: '隔着海湾看旧金山', en: 'San Francisco across the bay' };
      });
      assert.equal(photoDescription(s, 'zh', id), '隔着海湾看旧金山。');
      assert.equal(photoDescription(s, 'en', id), 'San Francisco across the bay.');
      const ended = edit((p) => {
        delete p.caption;
        p.alt = { zh: '旧金山！', en: 'San Francisco?' };
      });
      assert.equal(photoDescription(ended, 'zh', id), '旧金山！');
      assert.equal(photoDescription(ended, 'en', id), 'San Francisco?');
      const quoted = edit((p) => {
        delete p.caption;
        p.alt = { zh: '招牌上写着『卖诗』', en: 'A sign reading “Poems.”' };
      });
      assert.equal(photoDescription(quoted, 'zh', id), '招牌上写着『卖诗』。', '中文结尾是右引号：要补');
      assert.equal(photoDescription(quoted, 'en', id), 'A sign reading “Poems.”', '英文句末标点后面跟右引号：不补');
    });

    it('英文页上图片描述只有中文：用中文，补中文的句号', () => {
      const s = exampleSite((cfg) => delete cfg.photos[MISSING_EN_ALT].caption);
      const zh = s.photo(MISSING_EN_ALT).alt?.zh;
      assert.equal(photoDescription(s, 'en', MISSING_EN_ALT), `${zh}。`);
    });

    it('没有说明也没有图片描述：主系列介绍的第一段；不在任何系列里的退回网站介绍', () => {
      const s = edit((p) => {
        delete p.caption;
        delete p.alt;
      });
      assert.equal(photoDescription(s, 'en', id), s.series('bay-area-dusk').intro?.en?.[0]);
      const only = site; // 夹具里只在精选里的那张没有任何文字
      assert.equal(only.photo(FEATURED_ONLY).caption ?? only.photo(FEATURED_ONLY).alt, undefined);
      assert.equal(photoDescription(only, 'zh', FEATURED_ONLY), views.homePages(only, 'zh')[0].description);
      assert.equal(photoPage(only, 'zh', FEATURED_ONLY).description, photoDescription(only, 'zh', FEATURED_ONLY));
    });
  });

  it('系列没写介绍：「这个系列有 N 张照片。」，不再和标题重复；英文 1 张用单数', () => {
    const s = exampleSite((cfg) => delete cfg.series.find((/** @type {any} */ x) => x.id === 'bay-area-dusk').intro);
    const [zh, en] = BOTH.map((l) => views.seriesPages(s, l).find((v) => v.id === 'bay-area-dusk'));
    assert.equal(zh?.description, `这个系列有 ${s.series('bay-area-dusk').photos.length} 张照片。`);
    assert.equal(en?.description, `${s.series('bay-area-dusk').photos.length} photos in this series.`);
    assert.equal(UI_EN.seriesDescription(1), '1 photo in this series.');
  });
});

// M5 质检 F 轮问题 1：英文页上，只给读屏、又标不了 lang 的文字，遇到没有英文的名字不把中文放进去（DESIGN 第 8 节第 7 条，组长 2026-12-12）
describe('英文页上没有英文的名字：标不了 lang 的读屏文字里不放', () => {
  const SH = 'shanghai-summer';
  /** 上海 · 夏夜只写中文名（配置里写成一个字符串） @param {(cfg: any) => void} [more] */
  const zhName = (more) =>
    exampleSite((cfg) => {
      cfg.series.find((/** @type {any} */ x) => x.id === SH).title = '上海 · 夏夜';
      more?.(cfg);
    });
  const s = zhName();
  const HAN = /\p{Script=Han}/u;

  it('首图轮播：这一张的名字只写「n of M」，系列名链接不写 aria-label，播报不念系列名；有英文名的几张、中文页都和原来一样', () => {
    const [en] = views.homePages(s, 'en');
    const [before] = views.homePages(site, 'en');
    const m = en.hero.slides.length;
    const shanghai = en.hero.slides.flatMap((x, i) => (x.href === '/afterglow/en/shanghai-summer/' ? [i] : []));
    assert.equal(shanghai.length, 2, '前提：示例里首图有两张上海');
    for (const i of shanghai) {
      const x = en.hero.slides[i];
      assert.deepEqual(x.series, { text: '上海 · 夏夜', lang: 'zh-CN' }, '看得见的系列名照旧是中文，带 lang');
      assert.equal(x.label, `${i + 1} of ${m}`);
      assert.equal(x.dot, `${i + 1} of ${m}`);
      assert.equal(x.enter, undefined, '不写 aria-label：用链接里看得见、带 lang 的中文名');
      assert.equal(x.live, `${i + 1} of ${m}: ${x.title?.text}`, '只念有英文的照片标题');
    }
    en.hero.slides.forEach((x, i) => {
      if (!shanghai.includes(i)) assert.deepEqual(x, before.hero.slides[i]);
    });
    assert.deepEqual(views.homePages(s, 'zh'), views.homePages(site, 'zh'), '中文页一样');
  });

  it('首图播报：照片标题也只有中文时只念「n of M」；只有标题没有英文时念「n of M: 系列名」', () => {
    const both = zhName((cfg) => (cfg.photos['14-shanghai-pudong-skyline-night'].title = '陆家嘴，雨后'));
    const [en] = views.homePages(both, 'en');
    const i = en.hero.slides.findIndex((x) => x.photo.id === '14-shanghai-pudong-skyline-night');
    assert.equal(en.hero.slides[i].live, `${i + 1} of ${en.hero.slides.length}`);
    const titleOnly = exampleSite((cfg) => (cfg.photos['14-shanghai-pudong-skyline-night'].title = '陆家嘴，雨后'));
    const [t] = views.homePages(titleOnly, 'en');
    assert.equal(t.hero.slides[i].live, `${i + 1} of ${t.hero.slides.length}: Shanghai · Summer Nights`);
    assert.equal(t.hero.slides[i].label, `${i + 1} of ${t.hero.slides.length}: Shanghai · Summer Nights`, '名字里本来就没有标题');
    const [zh] = views.homePages(both, 'zh');
    assert.equal(zh.hero.slides[i].live, `第 ${i + 1} 张，共 ${zh.hero.slides.length} 张：上海 · 夏夜，陆家嘴，雨后`, '中文页照旧');
  });

  it('替代文字的退路（首图、分享卡片）：英文页写 "Photo N in this series"，不带 lang；有英文名时、中文页照旧', () => {
    const ID = '15-shanghai-nanjing-road-blue-hour';
    const bare = zhName((cfg) => delete cfg.photos[ID].alt);
    const n = bare.series(SH).photos.indexOf(ID) + 1;
    assert.deepEqual(heroAlt(bare, 'en', ID), { text: `Photo ${n} in this series` });
    assert.equal(shareImage(bare, 'en', ID).alt, `Photo ${n} in this series`);
    assert.deepEqual(heroAlt(bare, 'zh', ID), { text: `上海 · 夏夜 第 ${n} 张` });
    const named = exampleSite((cfg) => delete cfg.photos[ID].alt);
    assert.deepEqual(heroAlt(named, 'en', ID), { text: `Photo ${n} in Shanghai · Summer Nights` });
    // 图片描述整句只有中文：照旧整句中文、带 lang（不算这一条）
    assert.deepEqual(heroAlt(site, 'en', MISSING_EN_ALT), { text: site.photo(MISSING_EN_ALT).alt?.zh, lang: 'zh-CN' });
  });

  it('页名（「返回」、没有标题时的 h1.vh）只有一种语言：没有标题、系列名只有中文的写 "Photo N in this series"；整个名字是中文的标出名字的 lang；<title> 照旧', () => {
    const ID = '15-shanghai-nanjing-road-blue-hour';
    const n = s.series(SH).photos.indexOf(ID) + 1;
    const page = photoPage(s, 'en', ID);
    assert.equal(page.pageName, `Photo ${n} in this series`, '和替代文字的退路同一句（任务书第四批「8 的补充」）');
    assert.equal(page.pageNameLang, undefined);
    assert.equal(page.title, `Photo ${n} in 上海 · 夏夜 · Afterglow`, '标签页标题、分享卡片的标题是给人看的，照旧');
    const series = views.seriesPages(s, 'en').find((v) => v.id === SH);
    assert.equal(series?.pageName, '上海 · 夏夜');
    assert.equal(series?.pageNameLang, 'zh-CN');
    // 照片标题只有中文：名字是整个标题
    const T = '13-shanghai-nanjing-road-crossing';
    const zhTitle = exampleSite((cfg) => (cfg.photos[T].title = '南京路的路口'));
    assert.equal(photoPage(zhTitle, 'en', T).pageName, '南京路的路口');
    assert.equal(photoPage(zhTitle, 'en', T).pageNameLang, 'zh-CN');
    // 有英文的、中文页：照旧，没有名字的 lang
    assert.equal(photoPage(site, 'en', ID).pageName, `Photo ${n} in Shanghai · Summer Nights`);
    assert.equal(photoPage(s, 'zh', ID).pageName, `上海 · 夏夜 第 ${n} 张`);
    assert.equal(photoPage(s, 'zh', ID).title, photoPage(site, 'zh', ID).title);
    for (const v of views.allPages(site)) assert.equal(/** @type {any} */ (v.view).pageNameLang, undefined, v.path);
    for (const v of views.allPages(s)) if (v.view.locale === 'zh') assert.equal(/** @type {any} */ (v.view).pageNameLang, undefined, v.path);
  });

  it('所有文字都只写中文时：英文页上首图的名字、链接名字、播报，分享卡片的替代文字、页名，都没有夹在英文里的中文', () => {
    /** 配置里每处写了英文、中文里有汉字的，只留中文（照用户只写中文的样子） @param {any} o @returns {any} */
    const strip = (o) => {
      if (Array.isArray(o)) return o.map(strip);
      if (o && typeof o === 'object') {
        if ('zh' in o && 'en' in o && Object.keys(o).length === 2) return HAN.test(String(o.zh)) ? o.zh : o;
        return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, strip(v)]));
      }
      return o;
    };
    const all = exampleSite((cfg) => {
      Object.assign(cfg, strip(cfg));
      // 一张既没有图片描述也没有标题的照片放进首图：退路也要查到
      delete cfg.photos['04-pacific-sunset-purple'].alt;
      delete cfg.photos['04-pacific-sunset-purple'].title;
    });
    const wholeZh = new Set(all.catalog.photos.flatMap((p) => [p.alt?.zh, p.title?.zh]));
    const [home] = views.homePages(all, 'en');
    for (const x of home.hero.slides) {
      for (const v of [x.label, x.dot, x.enter ?? '', x.live]) assert.doesNotMatch(v, HAN, v);
      assert.ok(!HAN.test(x.photo.alt.text) || (x.photo.alt.lang === 'zh-CN' && wholeZh.has(x.photo.alt.text)), x.photo.alt.text);
    }
    assert.ok(home.hero.slides.some((x) => x.photo.alt.text === 'Photo 4 in this series'), '前提：有一张用了退路');
    for (const { view, path } of views.allPages(all)) {
      if (view.locale !== 'en' || !('ogImage' in view) || !view.ogImage) continue;
      const alt = view.ogImage.alt;
      assert.ok(!HAN.test(alt) || wholeZh.has(alt), `${path}：${alt}`);
    }
    // 页名（「返回」、没有标题时的 h1.vh）：只有一种语言，中文的是整个系列名、标题，带名字的 lang
    const wholeNames = new Set([...all.catalog.series.map((x) => x.title.zh), ...all.catalog.photos.map((p) => p.title?.zh)]);
    let zhNames = 0;
    for (const { view, path } of views.allPages(all)) {
      if (view.locale !== 'en' || !('pageName' in view)) continue;
      if (!HAN.test(view.pageName)) assert.equal(view.pageNameLang, undefined, path);
      else {
        zhNames++;
        assert.ok(wholeNames.has(view.pageName) && view.pageNameLang === 'zh-CN', `${path}：${view.pageName}`);
      }
    }
    assert.ok(zhNames > 0, '前提：有中文的页名');
    assert.match(photoPage(all, 'en', '04-pacific-sunset-purple').pageName, /^Photo \d+ in this series$/);
  });
});
