// @ts-check
/**
 * 等高行内联脚本里能单独测的部分（ARCHITECTURE.md 8.3）：每一格写的 flex。
 * 量宽度、排好再显示、出错照样显示、窗口变宽变窄，由 npm run check:browser 在浏览器里测。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { justifyRows } from '../../src/core/justify.js';
import { fitSizes, rowFlex, rowWidths } from '../../src/client/rows-runtime.js';

/** "150 150 calc((100% - 2 * var(--rows-gap) - 1px) * 0.333333)" → [grow, 间距个数, 占比] */
const parse = (/** @type {string} */ s) => {
  const m = s.match(/^([\d.]+) ([\d.]+) calc\(\(100% - (\d+) \* var\(--rows-gap\) - 1px\) \* ([\d.]+)\)$/);
  assert.ok(m, s);
  assert.equal(m[1], m[2], 'flex-grow 和 flex-shrink 一样');
  return { grow: Number(m[1]), gaps: Number(m[3]), share: Number(m[4]) };
};

describe('rowFlex：每一格的 flex', () => {
  it('每一行：占比加起来是 1，间距个数是张数减一，flex-grow 是宽高比 × 100', () => {
    const ratios = [1.5, 0.67, 1.5, 2.71, 0.8, 1.78, 1];
    const counts = [3, 2, 2];
    const flex = rowFlex(ratios, counts).map(parse);
    assert.equal(flex.length, ratios.length);
    let i = 0;
    for (const k of counts) {
      const row = flex.slice(i, i + k);
      assert.ok(Math.abs(row.reduce((a, f) => a + f.share, 0) - 1) < 1e-5);
      assert.ok(row.every((f) => f.gaps === k - 1));
      row.forEach((f, j) => assert.equal(f.grow, +(ratios[i + j] * 100).toFixed(3)));
      i += k;
    }
  });

  it('同一行里宽度和宽高比成正比（等高）', () => {
    const flex = rowFlex([2, 1, 0.5], [3]).map(parse);
    assert.ok(Math.abs(flex[0].share / flex[1].share - 2) < 1e-4);
    assert.ok(Math.abs(flex[1].share / flex[2].share - 2) < 1e-4);
  });

  it('接 justifyRows 的结果：张数对得上；一张一行也行', () => {
    const ratios = Array.from({ length: 60 }, (_, i) => [1.5, 0.67, 1.78, 2.71, 1][i % 5]);
    const counts = justifyRows(ratios, { width: 1152, gap: 9, targetHeight: 243 });
    assert.equal(rowFlex(ratios, counts).length, 60);
    assert.deepEqual(rowFlex([1.5], [1]).map(parse), [{ grow: 150, gaps: 0, share: 1 }]);
    assert.deepEqual(rowFlex([], []), []);
  });
});

describe('rowWidths、fitSizes：比估的宽还宽的格子，sizes 改成实际的像素宽（M2 质检问题 1）', () => {
  it('rowWidths：每一行按宽高比分「容器宽 − 间距」', () => {
    const w = rowWidths([1.5, 0.5, 2], [2, 1], 1000, 10);
    assert.deepEqual(w.map((x) => +x.toFixed(3)), [742.5, 247.5, 1000]);
  });

  it('fitSizes：给像素宽时改 sizes、记下原来的；给 0 时改回去；没改过的不动', () => {
    const el = (/** @type {string} */ sizes) => {
      /** @type {Record<string, string>} */
      const a = { sizes };
      return {
        a,
        getAttribute: (/** @type {string} */ k) => a[k] ?? null,
        setAttribute: (/** @type {string} */ k, /** @type {string} */ v) => void (a[k] = v),
        removeAttribute: (/** @type {string} */ k) => void delete a[k],
      };
    };
    const parts = [el('(max-width: 720px) 90vw, min(100vw, 37vw, 624px)'), el('(max-width: 720px) 90vw, min(100vw, 37vw, 624px)')];
    const cell = /** @type {any} */ ({ querySelectorAll: () => parts });
    fitSizes(cell, 0);
    assert.deepEqual(parts[0].a, { sizes: '(max-width: 720px) 90vw, min(100vw, 37vw, 624px)' }, '没改过：不动');
    fitSizes(cell, 880.2);
    assert.deepEqual(parts.map((p) => p.a.sizes), ['881px', '881px']);
    fitSizes(cell, 900);
    assert.equal(/** @type {Record<string, string>} */ (parts[0].a)['data-sizes'], '(max-width: 720px) 90vw, min(100vw, 37vw, 624px)', '再改一次：记的还是构建时的');
    fitSizes(cell, 0);
    assert.deepEqual(parts[1].a, { sizes: '(max-width: 720px) 90vw, min(100vw, 37vw, 624px)' });
  });
});
