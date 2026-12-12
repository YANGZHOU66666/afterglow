// @ts-check
/** 界面文字表（ARCHITECTURE.md 12「语言」）：两种语言的键完全一样、没有空字符串。只在这里查，CI 构建前跑。 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { LOCALE_CODES } from '../../src/i18n/locales.js';
import { UI } from '../../src/i18n/ui.js';

/** 每个键在这种语言下的样子：函数用几组参数各调一次 @param {any} v @returns {string[]} */
const samples = (v) => (typeof v === 'function' ? [v(1, 3), v(2, 3), v(17, 20)].map(String) : [v]);
const ARGS = {
  formatDate: [[{ year: 2025 }], [{ year: 2025, month: 8 }], [{ year: 2025, month: 8, day: 12 }]],
  allSeriesDescription: [[['A']], [['A', 'B', 'C']]],
};

describe('界面文字表', () => {
  it('每种语言的键完全一样', () => {
    const zh = Object.keys(UI.zh).sort();
    for (const l of LOCALE_CODES) assert.deepEqual(Object.keys(UI[l]).sort(), zh, l);
  });

  it('没有空字符串；同一个键在两种语言里类型一样', () => {
    for (const l of LOCALE_CODES) {
      for (const [k, v] of Object.entries(UI[l])) {
        assert.equal(typeof v, typeof /** @type {any} */ (UI.zh)[k], `${l}.${k}`);
        /** @type {any} */ const fn = v;
        const outs = k in ARGS ? /** @type {any[][]} */ (/** @type {any} */ (ARGS)[k]).map((a) => fn(...a)) : samples(v);
        for (const s of outs) assert.ok(typeof s === 'string' && s.trim(), `${l}.${k} 是空的`);
      }
    }
  });

  it('英文的界面文字里没有中文；中文的标点用全角', () => {
    for (const [k, v] of Object.entries(UI.en)) for (const s of k in ARGS ? [] : samples(v)) assert.doesNotMatch(s, /\p{Script=Han}/u, `en.${k}`);
    assert.doesNotMatch(Object.values(UI.zh).filter((v) => typeof v === 'string').join(''), /[,;:!?](?!\d)/, '中文里有半角标点');
  });

  it('首图播报（DESIGN 3.3）：系列名、标题是空的就不念那一段，两个都空时连冒号也不写（第 8 节第 7 条，M5 质检 F 轮）', () => {
    assert.equal(UI.en.slideLive(3, 6, 'Shanghai · Summer Nights', 'Lujiazui'), '3 of 6: Shanghai · Summer Nights, Lujiazui');
    assert.equal(UI.en.slideLive(3, 6, 'Shanghai · Summer Nights', ''), '3 of 6: Shanghai · Summer Nights');
    assert.equal(UI.en.slideLive(3, 6, '', 'Lujiazui'), '3 of 6: Lujiazui');
    assert.equal(UI.en.slideLive(3, 6, '', ''), '3 of 6');
    assert.equal(UI.zh.slideLive(3, 6, '上海 · 夏夜', '陆家嘴，雨后'), '第 3 张，共 6 张：上海 · 夏夜，陆家嘴，雨后');
    assert.equal(UI.zh.slideLive(3, 6, '', ''), '第 3 张，共 6 张');
    assert.equal(UI.en.photoInList(UI.en.thisSeries, 7), 'Photo 7 in this series');
  });

  it('英文的单复数、日期', () => {
    assert.equal(UI.en.photoCount(1), '1 photo');
    assert.equal(UI.en.photoCount(17), '17 photos');
    assert.equal(UI.zh.photoCount(17), '17 张');
    assert.equal(UI.zh.formatDate({ year: 2025, month: 8 }), '2025 年 8 月');
    assert.equal(UI.en.formatDate({ year: 2025, month: 8 }), 'August 2025');
    assert.equal(UI.en.formatDate({ year: 2025, month: 8, day: 12 }), 'August 12, 2025');
    assert.equal(UI.zh.backTo(UI.zh.home), '返回首页');
    assert.equal(UI.en.backTo(UI.en.home), 'Back to Home');
  });

  // DESIGN 3.18「图片描述当描述用时，什么时候补句号」（组长 2026-12-11）
  it('补句号（中文）：结尾是 。！？… 时不补；右引号、右括号、英文字母结尾都补「。」', () => {
    for (const t of ['天黑了。', '天黑了！', '天黑了吗？', '天黑了……']) assert.equal(UI.zh.sentence(t), t, t);
    const add = ['招牌上写着『卖诗』', '他说「走吧」', '外滩（局部）', '……箱子上写着 POEMS', '箱子上写着“卖诗”', '外滩 (detail)', '一张照片'];
    for (const t of add) assert.equal(UI.zh.sentence(t), `${t}。`, t);
  });

  it('补句号（英文）：结尾是 . ! ? … 时不补，后面还可以跟一个右引号或右括号；直引号、弯引号一样', () => {
    const keep = ['It got dark.', 'Dark!', 'Dark?', 'And then…', 'Ends with dots...', 'A sign reading "Poems."', 'A sign reading “Poems.”', "A sign reading 'Poems.'", 'A sign reading ‘Poems.’', 'The Bund (detail.)', 'The Bund [sic.]', 'He asked "why?"', 'She said “wow!”'];
    for (const t of keep) assert.equal(UI.en.sentence(t), t, t);
    const add = ['At dusk', 'The Bund (detail)', 'The Bund [detail]', "Outside the Smiths'", 'Outside the Smiths’', 'A sign reading "Poems"', 'A sign reading “Poems”', 'Two closings.")', 'Photo 7'];
    for (const t of add) assert.equal(UI.en.sentence(t), `${t}.`, t);
  });
});
