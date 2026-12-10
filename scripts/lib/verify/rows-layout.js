// @ts-check
/**
 * 等高行在浏览器里排得对不对（ARCHITECTURE.md 8.3，DESIGN 第 4 节）：check-browser 在页面里量出每一格的位置，交给这里判断。
 * 纯函数，单元测试直接测（scripts/tests/rows-layout.test.mjs）。
 */
import { justifyRows } from '../../../src/core/justify.js';

/** DESIGN 4.1：行高尽量在基准行高 H 的 0.7 到 1.45 倍之间，一行最多 12 张 */
export const ROW_RANGE = Object.freeze({ lo: 0.7, hi: 1.45, maxPerRow: 12 });

/**
 * @typedef {object} RowsMeasure 页面里量出来的一个等高行容器
 * @property {string} label 哪一页、哪个宽度
 * @property {number} left 容器左边
 * @property {number} width 容器宽度
 * @property {number} gap 照片间距
 * @property {number | null} targetHeight 基准行高 H（脚本接手时由 .probe 量出；不接手时 null）
 * @property {boolean} scripted 脚本接手了（--rows-js 不是 0）
 * @property {boolean} laid 有 data-laid
 * @property {boolean} justified 有 .jr（脚本排好的）
 * @property {boolean} visible 容器 visibility 不是 hidden
 * @property {{ ratio: number, left: number, top: number, width: number, height: number }[]} cells
 */

/**
 * 有没有一种分法，让每一行都在范围里（张数不变、顺序不变、每行最多 maxPerRow 张）
 * @param {number[]} ratios @param {number} width @param {number} gap @param {number} H
 * @returns {boolean}
 */
export function canStayInRange(ratios, width, gap, H) {
  const ok = [true];
  for (let j = 1; j <= ratios.length; j++) {
    ok[j] = false;
    let sum = 0;
    for (let i = j - 1; i >= 0 && j - i <= ROW_RANGE.maxPerRow; i--) {
      sum += ratios[i];
      const h = (width - (j - i - 1) * gap) / sum;
      if (ok[i] && h >= H * ROW_RANGE.lo && h <= H * ROW_RANGE.hi) {
        ok[j] = true;
        break;
      }
    }
  }
  return ok[ratios.length];
}

/** 按上边对齐分行（差 1px 以内算同一行） @param {RowsMeasure['cells']} cells */
export function groupRows(cells) {
  /** @type {RowsMeasure['cells'][]} */
  const rows = [];
  for (const c of cells) {
    const last = rows[rows.length - 1];
    if (last && Math.abs(last[0].top - c.top) <= 1) last.push(c);
    else rows.push([c]);
  }
  return rows;
}

/**
 * @param {RowsMeasure} m
 * @returns {{ problems: string[], notes: string[], rows: number[] }} rows：每一行几张
 */
export function checkRowsLayout(m) {
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  const notes = [];
  const at = (/** @type {string} */ s) => problems.push(`${m.label}：${s}`);
  if (!m.laid) at('等高行没有 data-laid（没排）');
  if (!m.visible) at('等高行还是隐藏的');
  if (!m.cells.length) {
    at('等高行里没有照片');
    return { problems, notes, rows: [] };
  }
  const rows = groupRows(m.cells);
  const right = m.left + m.width;
  rows.forEach((row, n) => {
    const name = n === rows.length - 1 ? `最后一行（第 ${n + 1} 行）` : `第 ${n + 1} 行`;
    const first = row[0];
    const last = row[row.length - 1];
    if (Math.abs(first.left - m.left) > 1 || Math.abs(last.left + last.width - right) > 1) {
      at(`${name}没有铺满：从 ${first.left.toFixed(1)} 到 ${(last.left + last.width).toFixed(1)}，容器是 ${m.left.toFixed(1)} 到 ${right.toFixed(1)}`);
    }
    const hs = row.map((c) => c.height);
    if (Math.max(...hs) - Math.min(...hs) > 1) at(`${name}不等高：${hs.map((h) => h.toFixed(1)).join('、')}`);
  });
  if (!m.scripted) {
    if (m.justified) at('宽度 ≤720px 时脚本不该接手（不该有 .jr）');
    return { problems, notes, rows: rows.map((r) => r.length) };
  }
  if (!m.justified) at('脚本没有接手（没有 .jr）');
  const H = m.targetHeight ?? 0;
  const ratios = m.cells.map((c) => c.ratio);
  const want = justifyRows(ratios, { width: m.width, gap: m.gap, targetHeight: H, ...ROW_RANGE });
  const got = rows.map((r) => r.length);
  if (want.join(',') !== got.join(',')) at(`每行张数是 ${got.join('/')}，按算法应该是 ${want.join('/')}`);
  if (got.some((k) => k > ROW_RANGE.maxPerRow)) at(`有一行超过 ${ROW_RANGE.maxPerRow} 张`);
  const out = rows.map((r, n) => ({ n: n + 1, x: r[0].height / H })).filter((r) => r.x < ROW_RANGE.lo - 0.005 || r.x > ROW_RANGE.hi + 0.005);
  if (out.length) {
    const list = out.map((r) => `第 ${r.n} 行 ${r.x.toFixed(2)} H`).join('、');
    if (canStayInRange(ratios, m.width, m.gap, H)) at(`行高超出 ${ROW_RANGE.lo}–${ROW_RANGE.hi} H：${list}（有分法能都在范围里）`);
    else notes.push(`${m.label}：${list}。这组照片在这个宽度下怎么分都超出 ${ROW_RANGE.lo}–${ROW_RANGE.hi} H，算法取了最接近的（DESIGN 4.1：重罚，不是绝对不允许）`);
  }
  return { problems, notes, rows: got };
}
