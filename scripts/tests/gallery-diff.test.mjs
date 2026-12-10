// @ts-check
/** 「文字有改动」的判断（质检问题 14）：npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { textChangedBetween } from '../lib/gallery-diff.mjs';
import { describeRemoved } from '../lib/sync-core.mjs';

/** @param {string} id @param {object} [extra] */
const photo = (id, extra = {}) => ({
  id,
  source: `s/${id}.jpg`,
  sourceHash: 'h',
  settings: 'k',
  file: `s/${id}.jpg`,
  width: 1,
  height: 1,
  placeholder: 'data:',
  featured: false,
  body: '',
  summary: '',
  ...extra,
});
/** @param {any[]} photos @param {object} [extra] @returns {any} */
const gallery = (photos, extra = {}) => ({
  site: { title: 'A', body: '', summary: '' },
  series: [{ id: 's', title: 'S', cover: photos[0]?.id, body: '', summary: '', photos, ...extra }],
});

describe('textChangedBetween', () => {
  const base = gallery([photo('a'), photo('b'), photo('c')]);

  it('只加、删照片：不算', () => {
    assert.equal(textChangedBetween(base, gallery([photo('a'), photo('c')])), false);
    assert.equal(textChangedBetween(base, gallery([photo('0'), photo('a'), photo('b'), photo('c')])), false, '默认封面跟着变');
    assert.equal(textChangedBetween(base, gallery([photo('b'), photo('c')])), false, '原来的封面被删了');
  });

  it('换了照片文件，自带的拍摄参数跟着变：不算；没换文件、参数变了（手写的）：算', () => {
    const next = gallery([photo('a', { exif: { iso: 100 } }), photo('b'), photo('c')]);
    assert.equal(textChangedBetween(base, next, new Set(['s/a.jpg'])), false);
    assert.equal(textChangedBetween(base, next), true);
  });

  it('标题、说明、精选、顺序、封面、系列标题、站名：算', () => {
    assert.equal(textChangedBetween(base, gallery([photo('a', { title: 'x' }), photo('b'), photo('c')])), true);
    assert.equal(textChangedBetween(base, gallery([photo('a', { body: 'x' }), photo('b'), photo('c')])), true);
    assert.equal(textChangedBetween(base, gallery([photo('a', { featured: true }), photo('b'), photo('c')])), true);
    assert.equal(textChangedBetween(base, gallery([photo('b'), photo('a'), photo('c')], { cover: 'a' })), true, '排序');
    assert.equal(textChangedBetween(base, gallery([photo('a'), photo('b'), photo('c')], { cover: 'c' })), true, '封面');
    assert.equal(textChangedBetween(base, gallery([photo('a'), photo('b'), photo('c')], { title: 'T' })), true);
    assert.equal(textChangedBetween(base, { ...base, site: { ...base.site, title: 'B' } }), true);
  });

  it('系列之间的先后变了：算', () => {
    const two = { ...base, series: [base.series[0], { ...base.series[0], id: 't' }] };
    const swapped = { ...base, series: [two.series[1], two.series[0]] };
    assert.equal(textChangedBetween(two, swapped), true);
  });
});

describe('describeRemoved：删除保险里列出要删的照片', () => {
  it('整个系列没了说系列；太多时只列前面几项', () => {
    assert.equal(describeRemoved(['big/1.jpg', 'big/2.jpg', 's/a.jpg'], [{ id: 's' }]), '整个「big」系列（2 张）、s/a.jpg');
    const many = Array.from({ length: 12 }, (_, i) => `s/${i}.jpg`);
    assert.equal(describeRemoved(many, [{ id: 's' }]), `${many.slice(0, 8).join('、')}……等 12 张`);
  });
});
