// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { justifyRows } from '../../src/core/justify.js';

const opts = { width: 1200, gap: 8, targetHeight: 300 };
const height = (/** @type {number[]} */ r, width = opts.width, gap = opts.gap) => (width - (r.length - 1) * gap) / r.reduce((a, b) => a + b, 0);

describe('justifyRows', () => {
  it('顺序不变、张数不变', () => {
    const ratios = [1.5, 0.67, 1.5, 1.5, 2.4, 1, 0.8, 1.5];
    const rows = justifyRows(ratios, opts);
    assert.equal(rows.reduce((a, b) => a + b, 0), ratios.length);
    assert.ok(rows.every((n) => n >= 1));
  });

  it('普通横图：每行高度在 0.7–1.45 倍之间', () => {
    const ratios = Array.from({ length: 40 }, (_, i) => [1.5, 0.67, 1.33, 1.78][i % 4]);
    const rows = justifyRows(ratios, opts);
    let i = 0;
    for (const n of rows) {
      const h = height(ratios.slice(i, i + n));
      assert.ok(h >= 300 * 0.7 && h <= 300 * 1.45, `行高 ${h}`);
      i += n;
    }
  });

  it('只有 1 张、全景、空', () => {
    assert.deepEqual(justifyRows([1.5], opts), [1]);
    assert.deepEqual(justifyRows([], opts), []);
    const rows = justifyRows([1.5, 1.5, 5, 1.5, 1.5], opts);
    assert.equal(rows.reduce((a, b) => a + b, 0), 5);
  });

  it('一行最多 maxPerRow 张', () => {
    const rows = justifyRows(Array(30).fill(0.2), { ...opts, maxPerRow: 5 });
    assert.ok(rows.every((n) => n <= 5));
  });
});
