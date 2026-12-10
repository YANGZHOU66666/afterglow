// @ts-check
/** 拍摄时间（M0 问题 18 的用例搬过来，加上只写年、年月的写法）。 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parsePhotoDate } from '../../src/core/dates.js';

const err = (/** @type {string} */ s) => {
  const r = parsePhotoDate(s);
  assert.ok('error' in r, `${s} 应该报错`);
  return r.error;
};
const val = (/** @type {string} */ s) => {
  const r = parsePhotoDate(s);
  assert.ok(!('error' in r), `${s}：${'error' in r ? r.error : ''}`);
  return r;
};

describe('parsePhotoDate', () => {
  it('四种精度', () => {
    assert.deepEqual(val('2025'), { value: '2025', year: 2025 });
    assert.deepEqual(val('2025-08'), { value: '2025-08', year: 2025, month: 8 });
    assert.deepEqual(val('2025-8-12'), { value: '2025-08-12', year: 2025, month: 8, day: 12 });
    assert.deepEqual(val('2025-08-12 18:30'), { value: '2025-08-12T18:30', year: 2025, month: 8, day: 12 });
  });

  it('别的写法：斜杠、点、T、年月日、全角数字、带秒', () => {
    assert.equal(val('2025/1/1 0:00').value, '2025-01-01T00:00');
    assert.equal(val('2025.10.12').value, '2025-10-12');
    assert.equal(val('2025-10-12T18:30:45').value, '2025-10-12T18:30');
    assert.equal(val('2025年10月12日').value, '2025-10-12');
    assert.equal(val('2025年10月').value, '2025-10');
    assert.equal(val('２０２５-１０-１２').value, '2025-10-12');
    assert.equal(val(' 2025-10-12 ').value, '2025-10-12');
  });

  it('不存在的日期、时间：中文原因（问题 18）', () => {
    assert.equal(err('2025-13-45'), '没有 13 月');
    assert.equal(err('2025-00-10'), '没有 0 月');
    assert.equal(err('2025-02-29'), '2025 年 2 月没有 29 日（这个月只有 28 天）');
    assert.equal(err('2023-02-30'), '2023 年 2 月没有 30 日（这个月只有 28 天）');
    assert.match(err('2025-04-31'), /2025 年 4 月没有 31 日（这个月只有 30 天）/);
    assert.match(err('2025-04-00'), /2025 年 4 月没有 0 日/);
    assert.match(err('2025年10月32日'), /2025 年 10 月没有 32 日/);
    assert.match(err('2025-10-12 24:00'), /没有 24 点（小时写 0–23）/);
    assert.match(err('2025-10-12 18:60'), /分钟写错了/);
    assert.match(err('2025-10-12 18:30:61'), /秒写错了/);
  });

  it('真实存在的：闰年 2 月 29 日、月底、午夜', () => {
    assert.equal(val('2024-02-29').value, '2024-02-29');
    assert.equal(val('2000-2-29').value, '2000-02-29');
    assert.match(err('1900-02-29'), /1900 年 2 月没有 29 日/);
    assert.equal(val('2025-12-31 23:59:59').value, '2025-12-31T23:59');
  });

  it('看不懂的写法', () => {
    for (const s of ['去年秋天', '', '25-10-12', '2025-10-12 18', '2025 18:30', '2025-08 18:30']) assert.ok('error' in parsePhotoDate(s), s);
  });
});
