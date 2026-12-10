// @ts-check
/**
 * 切换语言时记「看到哪里」（src/client/lib/anchor.js，ARCHITECTURE.md 6.5）。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pickAnchor } from '../../src/client/lib/anchor.js';

const VIEW = { scrollY: 800, barBottom: 64, width: 1280, height: 800 };
/** @param {string} key @param {number} top @param {number} bottom @param {Partial<import('../../src/client/lib/anchor.js').Block>} [more] */
const b = (key, top, bottom, more = {}) => ({ key, top, bottom, left: 0, right: 1280, ...more });

describe('pickAnchor：屏幕上最上面那一块', () => {
  it('在最顶上时记「在最顶上」', () => {
    assert.deepEqual(pickAnchor([b('head', 100, 200)], { ...VIEW, scrollY: 0 }), { top: true });
    assert.deepEqual(pickAnchor([b('head', 100, 200)], { ...VIEW, scrollY: 1.5 }), { top: true });
  });

  it('取顶栏下面第一个上边露出来的块，不管文档顺序', () => {
    const blocks = [b('foot', 600, 700), b('s:a', 120, 400), b('s:b', 90, 380)];
    assert.deepEqual(pickAnchor(blocks, VIEW), { key: 's:b', y: 90 });
  });

  it('上边刚好在顶栏下沿（差 1px 以内）也算露出来', () => {
    assert.deepEqual(pickAnchor([b('lede', 63.2, 300)], VIEW), { key: 'lede', y: 63.2 });
  });

  it('没有露出上边的块时，取盖住顶栏下沿的那一块（最靠下开始的那个，也就是最里面的）', () => {
    const blocks = [b('about', -900, 2000), b('about:2', -40, 900, { parent: 'about' })];
    assert.deepEqual(pickAnchor(blocks, VIEW), { key: 'about:2', y: -40, parent: 'about', py: -900 });
  });

  it('一样高时取文档里靠前的（外面的大块）；记下它所在大块的位置', () => {
    const blocks = [b('about', 200, 900), b('about:1', 200, 400, { parent: 'about' })];
    assert.deepEqual(pickAnchor(blocks, VIEW), { key: 'about', y: 200 });
    const inner = [b('about', 150, 900), b('about:1', 200, 400, { parent: 'about' })];
    assert.deepEqual(pickAnchor(inner, { ...VIEW, barBottom: 180 }), { key: 'about:1', y: 200, parent: 'about', py: 150 });
  });

  it('跳过没有高度、在屏幕左右外面的块（例如横向滚出去的卡片）；屏幕下面的不算', () => {
    const blocks = [b('s:gone', 100, 300, { left: 1300, right: 1600 }), b('s:left', 100, 300, { left: -400, right: -10 }), b('empty', 90, 90), b('far', 900, 1000)];
    assert.deepEqual(pickAnchor(blocks, VIEW), { top: true });
  });
});
