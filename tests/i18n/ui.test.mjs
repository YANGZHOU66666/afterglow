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
});
