// @ts-check
/** check-browser 判断等高行排得对不对（scripts/lib/verify/rows-layout.js）：用造出来的测量数据测 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { justifyRows } from '../../src/core/justify.js';
import { canStayInRange, checkRowsLayout, groupRows } from '../lib/verify/rows-layout.js';

/** 按算法排一个容器，量出每格的位置（和浏览器排出来的一样） */
function laidOut(/** @type {number[]} */ ratios, { width = 1152, gap = 9, H = 243, left = 64 } = {}) {
  const counts = justifyRows(ratios, { width, gap, targetHeight: H });
  const cells = [];
  let i = 0;
  let top = 0;
  for (const k of counts) {
    const row = ratios.slice(i, i + k);
    const h = (width - (k - 1) * gap) / row.reduce((a, b) => a + b, 0);
    let x = left;
    for (const r of row) {
      cells.push({ ratio: r, left: x, top, width: r * h, height: h });
      x += r * h + gap;
    }
    top += h + gap;
    i += k;
  }
  return { label: '测试', left, width, gap, targetHeight: H, scripted: true, laid: true, justified: true, visible: true, cells };
}

describe('checkRowsLayout', () => {
  it('按算法排好、每行铺满：没有问题', () => {
    const m = laidOut(Array.from({ length: 40 }, (_, i) => [1.5, 0.67, 1.78, 1.33][i % 4]));
    assert.deepEqual(checkRowsLayout(m).problems, []);
  });

  it('最后一行没铺满、不等高、没排、还隐藏着：都报', () => {
    const m = laidOut([1.5, 1.5, 0.67, 1.78, 1.5, 1.33, 0.8]);
    m.cells[m.cells.length - 1].width -= 30;
    m.cells[0].height += 3;
    m.laid = false;
    m.visible = false;
    const { problems } = checkRowsLayout(m);
    assert.ok(problems.some((p) => p.includes('最后一行') && p.includes('没有铺满')), problems.join('\n'));
    assert.ok(problems.some((p) => p.includes('第 1 行不等高')));
    assert.ok(problems.some((p) => p.includes('data-laid')));
    assert.ok(problems.some((p) => p.includes('隐藏')));
  });

  it('每行张数和算法不一样：报', () => {
    const m = laidOut([1.5, 1.5, 1.5, 1.5, 1.5, 1.5]);
    // 假装浏览器把 6 张排成了一行
    let x = m.left;
    const h = (m.width - 5 * m.gap) / 9;
    m.cells = m.cells.map((c) => {
      const cell = { ...c, left: x, top: 0, width: 1.5 * h, height: h };
      x += 1.5 * h + m.gap;
      return cell;
    });
    assert.ok(checkRowsLayout(m).problems.some((p) => p.includes('按算法应该是')));
  });

  it('5 张一样的横图在 1280 宽：怎么分都超出范围，只记下来，不算错（原型也是这样）', () => {
    const m = laidOut([1.5, 1.5, 1.5, 1.5, 1.5]);
    const r = checkRowsLayout(m);
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.rows, [3, 2]);
    assert.equal(r.notes.length, 1);
    assert.match(r.notes[0], /第 2 行 1\.57 H/);
  });

  it('手机上脚本不接手：只查铺满、等高，有 .jr 就报', () => {
    const m = { ...laidOut([1.5, 0.67, 0.67], { width: 350, gap: 6, H: 194 }), scripted: false, justified: true, targetHeight: null };
    assert.ok(checkRowsLayout(m).problems.some((p) => p.includes('不该有 .jr')));
  });
});

describe('canStayInRange', () => {
  it('能分成每行都在 0.7–1.45 H 的才算', () => {
    assert.equal(canStayInRange([1.5, 1.5, 1.5, 1.5, 1.5], 1152, 9, 243), false);
    assert.equal(canStayInRange([1.5, 1.5, 1.5, 1.5, 1.5, 1.5], 1152, 9, 243), true);
    assert.equal(canStayInRange([], 1152, 9, 243), true);
  });
});

describe('groupRows', () => {
  it('上边差 1px 以内算同一行', () => {
    const c = (/** @type {number} */ top) => ({ ratio: 1, left: 0, top, width: 1, height: 1 });
    assert.deepEqual(groupRows([c(0), c(0.6), c(100), c(100.9), c(200)]).map((r) => r.length), [2, 2, 1]);
  });
});
