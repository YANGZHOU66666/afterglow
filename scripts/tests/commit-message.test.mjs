// @ts-check
/**
 * release 的提交说明和 sync 的汇总说法一致（M5 质检 D 轮问题 2）：npm test
 * 换了一张照片的图，以前提交说明写成「新增 1 张、删除 1 张照片」（数的是 git 里的文件），sync 说的是「更新 1 张」。
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commitMessage } from '../lib/commit-message.js';

/** @param {string} id @param {object} [extra] */
const photo = (id, extra = {}) => ({
  id,
  file: `${id}.00000000.jpg`,
  width: 3,
  height: 2,
  placeholder: 'data:image/webp;base64,AA',
  color: '#808080',
  possiblyDamaged: false,
  sourceHash: `sha256:${id}`,
  pipeline: 'v1',
  mainSeries: 's',
  title: { zh: `标题 ${id}` },
  ...extra,
});
/** @param {any[]} photos @param {object} [series] @returns {any} */
const catalog = (photos, series = {}) => ({
  format: 1,
  site: { title: { zh: 'A' }, languages: ['zh'] },
  settings: { heroCount: 6, featuredPerPage: 24, allPhotosPerPage: 24, drawerSeries: 8 },
  home: { hero: [], featured: [], series: ['s'] },
  series: [{ id: 's', title: { zh: 'S' }, cover: photos[0]?.id, photos: photos.map((p) => p.id), ...series }],
  photos,
  about: { contacts: [] },
  links: [],
});

describe('release 的提交说明（commitMessage）', () => {
  const base = catalog([photo('a'), photo('b'), photo('c')]);
  /** 换了图：原图指纹、母版图文件名、自带的拍摄参数和拍摄时间都跟着变 @param {string} id */
  const replaced = (id) => photo(id, { sourceHash: 'sha256:new', file: `${id}.11111111.jpg`, color: '#102030', exif: { iso: 100 }, date: '2026-07' });

  it('不改：不报新增、更新、删除，也不说文字有改动（release 这时一般没有东西可提交）', () => {
    assert.equal(commitMessage(base, structuredClone(base)), '内容更新');
  });

  it('改字：文字或排序有改动', () => {
    const next = catalog([photo('a', { title: { zh: '新标题' } }), photo('b'), photo('c')]);
    assert.equal(commitMessage(base, next), '内容更新：文字或排序有改动');
  });

  it('改顺序：文字或排序有改动', () => {
    const next = catalog([photo('a'), photo('b'), photo('c')], { photos: ['a', 'c', 'b'] });
    assert.equal(commitMessage(base, next), '内容更新：文字或排序有改动');
  });

  it('加照片：新增 1 张，新照片自己的文字、位置不算文字改动', () => {
    const next = catalog([photo('a'), photo('b'), photo('c'), photo('d')]);
    assert.equal(commitMessage(base, next), '内容更新：新增 1 张照片');
  });

  it('删照片：删除 1 张', () => {
    assert.equal(commitMessage(base, catalog([photo('a'), photo('b')])), '内容更新：删除 1 张照片');
  });

  it('换图（文件名不变、母版图换了指纹）：更新 1 张，不是「新增 1 张、删除 1 张」', () => {
    const next = catalog([replaced('a'), photo('b'), photo('c')]);
    assert.equal(commitMessage(base, next), '内容更新：更新 1 张照片');
  });

  it('处理参数变了、母版图全部重新生成：更新 3 张（sync 也这样数）', () => {
    const next = catalog(['a', 'b', 'c'].map((id) => photo(id, { pipeline: 'v2', file: `${id}.22222222.jpg` })));
    assert.equal(commitMessage(base, next), '内容更新：更新 3 张照片');
  });

  it('几样一起：先后和 sync 的汇总一样（新增、更新、删除，再说文字）', () => {
    const next = catalog([replaced('a'), photo('c', { title: { zh: '新标题' } }), photo('d')]);
    assert.equal(commitMessage(base, next), '内容更新：新增 1 张、更新 1 张、删除 1 张照片，文字或排序有改动');
  });

  it('第一次发布（上一次提交里没有发布数据）：全部算新增', () => {
    assert.equal(commitMessage(undefined, base), '内容更新：新增 3 张照片');
  });
});
