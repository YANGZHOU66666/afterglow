// @ts-check
/** 每张照片的体积预算：1.8MB 提醒、3MB 报错，说明哪张、哪一档、怎么减；平均和整站能放多少张（scripts/lib/verify/photo-size.js，M5） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { PHOTO_LIMIT_BYTES, PHOTO_TARGET_AVERAGE, PHOTO_WARN_BYTES, checkPhotoSizes } from '../lib/verify/photo-size.js';

const MB = 1024 * 1024;
const SITE = 950 * MB;
/** 一张照片：几个文件，最后一个最大 @param {number} total */
const photo = (total) => {
  const a = Math.round(total * 0.1), b = Math.round(total * 0.3);
  return [
    { width: 400, format: 'avif', bytes: a },
    { width: 1200, format: 'avif', bytes: b },
    { width: 2400, format: 'webp', bytes: total - a - b },
  ];
};

describe('checkPhotoSizes', () => {
  it('都在提醒线以内：不说话，只报平均、最大、整站能放多少张', () => {
    const photos = new Map([['01-a', photo(0.1 * MB)], ['02-b', photo(PHOTO_WARN_BYTES)], ['03-c', photo(0.1 * MB)]]);
    const r = checkPhotoSizes(photos, 3 * MB, SITE);
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.warnings, []);
    assert.equal(r.summary, '3 张，平均每张 0.67 MB（目标 ≤ 0.90 MB），最大 1.80 MB（02-b）；每张提醒线 1.80 MB、上限 3.00 MB；照现在的平均，整站 950.00 MB 约能放 950 张');
  });

  it('超过 1.8MB：提醒，说是哪张、最大的是哪一档、可以怎么减', () => {
    const photos = new Map([['07-nyc-washington-square-autumn', photo(2 * MB)], ['01-a', photo(0.2 * MB)], ['02-b', photo(0.2 * MB)]]);
    const r = checkPhotoSizes(photos, 3 * MB, SITE);
    assert.deepEqual(r.errors, []);
    assert.equal(r.warnings.length, 1);
    assert.match(r.warnings[0], /^照片「07-nyc-washington-square-autumn」的网页图（3 个文件，各档宽度、AVIF 和 WebP）一共 2\.00 MB，超过提醒线 1\.80 MB（上限 3\.00 MB）。最大的是 2400 宽的 WEBP（1229 KB）。可以减的办法：① 修图时降噪/);
    assert.match(r.warnings[0], /② 请维护网站的人整站调低图片质量，或者 1600 宽以上只出 AVIF（ARCHITECTURE 14\.3 列了每种办法省多少）$/);
  });

  it('超过 3MB：报错（不提醒），同样说明', () => {
    const photos = new Map([['13-x', photo(PHOTO_LIMIT_BYTES + 1)], ['01-a', photo(0.1 * MB)], ['02-b', photo(0.1 * MB)], ['03-c', photo(0.1 * MB)]]);
    const r = checkPhotoSizes(photos, 4 * MB, SITE);
    assert.equal(r.errors.length, 1);
    assert.deepEqual(r.warnings, []);
    assert.match(r.errors[0], /^照片「13-x」的网页图（3 个文件，各档宽度、AVIF 和 WebP）一共 3\.00 MB，超过每张的上限 3\.00 MB。最大的是 2400 宽的 WEBP/);
  });

  it('平均超过 0.9MB：提醒整站放不下 1000 张', () => {
    const photos = new Map([['01-a', photo(1.2 * MB)], ['02-b', photo(1.2 * MB)]]);
    const r = checkPhotoSizes(photos, 2.6 * MB, SITE);
    assert.equal(r.warnings.length, 1);
    assert.match(r.warnings[0], /^平均每张照片的网页图 1\.20 MB，超过目标 0\.90 MB：照这个平均，整站 950\.00 MB 只能放约 730 张（目标约 1000 张）。可以减的办法/);
    assert.ok(PHOTO_TARGET_AVERAGE < PHOTO_WARN_BYTES && PHOTO_WARN_BYTES < PHOTO_LIMIT_BYTES);
  });

  it('没有照片', () => {
    assert.deepEqual(checkPhotoSizes(new Map(), 1, SITE), { errors: [], warnings: [], summary: '没有照片' });
  });
});
