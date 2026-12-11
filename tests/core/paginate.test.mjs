// @ts-check
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { pageSizes, mergeShortTail, paginateByYear } from '../../src/core/paginate.js';

/** 可重复的随机数（性质测试用） */
/** @param {number} seed */
function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}
const sum = (/** @type {number[]} */ a) => a.reduce((x, y) => x + y, 0);

describe('pageSizes', () => {
  it('例子', () => {
    assert.deepEqual(pageSizes(17, 8), [8, 9]);
    assert.deepEqual(pageSizes(17, 24), [17]);
    assert.deepEqual(pageSizes(48, 24), [24, 24]);
    assert.deepEqual(pageSizes(55, 24), [24, 31], '最后 7 张不到三分之一，并入前一页');
    assert.deepEqual(pageSizes(56, 24), [24, 24, 8], '正好三分之一，不并');
    assert.deepEqual(pageSizes(57, 24), [24, 24, 9]);
    assert.deepEqual(pageSizes(0, 24), [0]);
  });

  it('性质：总数不变；除最后一页外每页正好 N 张；最后一页 ≥ N/3', () => {
    const r = rng(1);
    for (let k = 0; k < 2000; k++) {
      const per = 1 + Math.floor(r() * 60);
      const total = Math.floor(r() * 600);
      const sizes = pageSizes(total, per);
      assert.equal(sum(sizes), total);
      if (sizes.length > 1) {
        sizes.slice(0, -2).forEach((s) => assert.equal(s, per));
        assert.ok(sizes[sizes.length - 1] >= per / 3, `${total}/${per}: ${sizes}`);
      }
    }
  });
});

describe('mergeShortTail', () => {
  it('只合并最后一页', () => {
    assert.deepEqual(mergeShortTail([24, 24, 7], 24), [24, 31]);
    assert.deepEqual(mergeShortTail([24, 8], 24), [24, 8]);
    assert.deepEqual(mergeShortTail([3], 24), [3]);
  });
});

describe('paginateByYear', () => {
  const items = (/** @type {[string | undefined, number][]} */ spec) =>
    spec.flatMap(([year, n]) => Array.from({ length: n }, () => ({ year, ratio: 1.5 })));

  it('一年被切出一小截时，整段留在一边', () => {
    // 2025 有 23 张，2024 有 10 张。每页 24：第一页末尾只放得下 2024 的 1 张（宽高比 1.5 < 3.3），挪到下一页
    assert.deepEqual(paginateByYear(items([['2025', 23], ['2024', 10]]), 24), [23, 10]);
    // 2025 有 25 张：留到下一页的只有 1 张，整段留在这一页
    assert.deepEqual(paginateByYear(items([['2025', 25], ['2024', 20]]), 24), [25, 20]);
  });

  it('没有时间的照片也算一组', () => {
    assert.deepEqual(paginateByYear(items([['2025', 10], [undefined, 3]]), 24), [13]);
  });

  it('性质：总数不变、每页非空、最后一页 ≥ N/3、分界不切出一小截', () => {
    const r = rng(7);
    for (let k = 0; k < 1500; k++) {
      const per = 6 + Math.floor(r() * 30);
      const list = [];
      let year = 2026;
      const groups = 1 + Math.floor(r() * 8);
      for (let gi = 0; gi < groups; gi++) {
        year -= 1 + Math.floor(r() * 2);
        const n = 1 + Math.floor(r() * 40);
        for (let i = 0; i < n; i++) list.push({ year: r() < 0.05 && gi === groups - 1 ? undefined : String(year), ratio: 0.5 + r() * 2.5 });
      }
      const sizes = paginateByYear(list, per);
      assert.equal(sum(sizes), list.length);
      assert.ok(sizes.every((s) => s > 0));
      if (sizes.length > 1) assert.ok(sizes[sizes.length - 1] >= per / 3);
      let at = 0;
      for (const s of sizes.slice(0, -1)) {
        at += s;
        if (list[at - 1].year !== list[at].year) continue;
        const y = list[at].year;
        let before = 0;
        for (let i = at - 1; i >= 0 && list[i].year === y; i--) before += list[i].ratio;
        let after = 0;
        for (let i = at; i < list.length && list[i].year === y; i++) after += list[i].ratio;
        assert.ok(before >= 3.3 || after >= 3.3, `切出一小截：${before} / ${after}`);
      }
    }
  });
});
