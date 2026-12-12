// @ts-check
/**
 * page-memory 的来源页表（pageReferrer，DESIGN 3.8、3.11；质检 M3「补充」）：npm test
 * 网站自己调 location.reload() 重载这一页时，document.referrer 是这一页自己，要换成这一页正常打开时记下的来源页。
 * 用一个假的 sessionStorage（Node 里没有），每个测试前清空。
 */
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import { FROM_KEY, pageReferrer, recallPage, rememberPage } from '../../src/client/lib/page-memory.js';
import { backTarget } from '../../src/client/lib/back-target.js';

/** @type {Map<string, string>} */
const store = new Map();
let broken = false;
Object.defineProperty(globalThis, 'sessionStorage', {
  configurable: true,
  value: {
    getItem: (/** @type {string} */ k) => {
      if (broken) throw new Error('存不了');
      return store.get(k) ?? null;
    },
    setItem: (/** @type {string} */ k, /** @type {string} */ v) => {
      if (broken) throw new Error('存不了');
      store.set(k, v);
    },
    removeItem: (/** @type {string} */ k) => store.delete(k),
  },
});

const SITE = 'https://example.github.io';
const HOME = `${SITE}/afterglow/`;
const SERIES = `${SITE}/afterglow/shanghai-summer/`;
const ALL_SERIES = `${SITE}/afterglow/series/`;

beforeEach(() => {
  store.clear();
  broken = false;
});

describe('来源页表（pageReferrer）', () => {
  it('正常打开：原样返回，按路径记下来；网站自己重载（来源页是自己）时用记下的', () => {
    assert.equal(pageReferrer(SERIES, HOME), HOME);
    assert.equal(pageReferrer(SERIES, SERIES), HOME);
    assert.equal(pageReferrer(`${SERIES}#featured`, SERIES), HOME, '网址后面的 # 不影响');
  });

  it('同一页又从别处正常打开：记最近的那一次', () => {
    pageReferrer(SERIES, HOME);
    pageReferrer(SERIES, ALL_SERIES);
    assert.equal(pageReferrer(SERIES, SERIES), ALL_SERIES);
  });

  it('直接打开（没有来源页）的也记：重载后还是没有来源页，「返回」写「返回首页」', () => {
    assert.equal(pageReferrer(SERIES, ''), '');
    assert.equal(pageReferrer(SERIES, SERIES), '');
  });

  it('没记过、存不了：来源页还是这一页自己，交给 back-target 按从外面打开处理', () => {
    assert.equal(pageReferrer(SERIES, SERIES), SERIES);
    broken = true;
    assert.equal(pageReferrer(SERIES, HOME), HOME);
    assert.equal(pageReferrer(SERIES, SERIES), SERIES);
  });

  it('别的网站上路径一样的页面不算这一页自己；记录坏了当没有', () => {
    pageReferrer(SERIES, HOME);
    assert.equal(pageReferrer(SERIES, 'https://other.example/afterglow/shanghai-summer/'), 'https://other.example/afterglow/shanghai-summer/');
    store.set(FROM_KEY, '{坏的');
    assert.equal(pageReferrer(SERIES, SERIES), SERIES);
    store.set(FROM_KEY, JSON.stringify({ '/afterglow/shanghai-summer/': 42 }));
    assert.equal(pageReferrer(SERIES, SERIES), SERIES);
  });

  it('最多记 200 页，最早的先删', () => {
    for (let i = 0; i < 205; i++) pageReferrer(`${SITE}/afterglow/p/${i}/`, HOME);
    const all = JSON.parse(store.get(FROM_KEY) ?? '{}');
    assert.equal(Object.keys(all).length, 200);
    assert.equal(all['/afterglow/p/0/'], undefined);
    assert.equal(all['/afterglow/p/204/'], HOME);
  });
});

describe('页面名字表：名字的 lang 和页面的 lang 分开记（DESIGN 第 8 节第 7 条，任务书第四批「8 的补充」）', () => {
  const EN_PHOTO = `${SITE}/afterglow/en/p/12-shanghai-storefront-dusk/`;
  /** 英文单张大图页上的「返回」 @param {string} referrer */
  const back = (referrer) =>
    backTarget({ referrer, here: EN_PHOTO, historyLength: 3, home: `${SITE}/afterglow/en/`, alternates: [`${SITE}/afterglow/p/12-shanghai-storefront-dusk/`], lang: 'en', recall: recallPage });

  it('英文系列页的名字只有中文：记下页面是英文、名字是中文；从它进下一页，「返回」照样后退，名字标中文', () => {
    rememberPage('/afterglow/en/shanghai-summer/', '上海 · 夏夜', 'en', 'zh-CN');
    assert.deepEqual(recallPage('/afterglow/en/shanghai-summer/'), { name: '上海 · 夏夜', lang: 'en', nameLang: 'zh-CN' });
    assert.deepEqual(back(`${SITE}/afterglow/en/shanghai-summer/`), { back: true, name: '上海 · 夏夜', nameLang: 'zh-CN' });
  });

  it('名字和页面同一种语言：不记名字的 lang', () => {
    rememberPage('/afterglow/en/series/', 'All Series', 'en');
    assert.deepEqual(recallPage('/afterglow/en/series/'), { name: 'All Series', lang: 'en' });
    assert.deepEqual(back(`${SITE}/afterglow/en/series/`), { back: true, name: 'All Series' });
  });

  it('切换语言照旧：中文页（名字同样是「上海 · 夏夜」）进来的英文页不后退', () => {
    rememberPage('/afterglow/shanghai-summer/', '上海 · 夏夜', 'zh-CN');
    assert.deepEqual(back(`${SITE}/afterglow/shanghai-summer/`), { back: false });
  });
});
