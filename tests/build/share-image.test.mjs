// @ts-check
/**
 * 分享卡片的图（DESIGN 3.18，F8，M5）：怎么裁、文件名、出图、缓存。
 * 用 sharp 现做的小图，不用构建。
 */
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, it, after } from 'node:test';
import sharp from 'sharp';
import { SHARE_IMAGE } from '../../src/model/image-presets.js';
import { renderShareImage, SHARE_NAME, shareImageName, shareLayout, shareRecipeHash } from '../../src/build/share-image.js';
import { writeShareImages } from '../../src/build/share-images.js';
import { cssVar } from '../../src/styles/token-value.js';
import { MASTER_DIR } from '../../src/model/catalog-schema.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BG = cssVar(await readFile(path.join(ROOT, 'src/styles/tokens.css'), 'utf8'), '--bg');
const BG_RGB = [1, 3, 5].map((i) => parseInt(BG.slice(i, i + 2), 16));

/** 一张渐变的测试图（不是纯色，JPEG 才有正常的体积） @param {number} width @param {number} height @param {object} [exif] */
async function testImage(width, height, exif) {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) raw.set([(x * 255) / width, (y * 255) / height, 160], (y * width + x) * 3);
  const img = sharp(raw, { raw: { width, height, channels: 3 } });
  return (exif ? img.withExif(exif) : img).jpeg({ quality: 90 }).toBuffer();
}

/** 一个像素的颜色 @param {Buffer} jpeg @param {number} x @param {number} y */
async function pixel(jpeg, x, y) {
  const { data, info } = await sharp(jpeg).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [data[i], data[i + 1], data[i + 2]];
}

/** @param {number[]} a @param {number[]} b */
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);

describe('分享图：裁满还是放进底色（DESIGN 3.18）', () => {
  it('1.4 到 2.4 之间的横图裁满；竖图、方图、全景图放进底色', () => {
    assert.equal(shareLayout(3, 2), 'cover');
    assert.equal(shareLayout(16, 9), 'cover');
    assert.equal(shareLayout(1.4, 1), 'cover');
    assert.equal(shareLayout(2.4, 1), 'cover');
    assert.equal(shareLayout(1.39, 1), 'contain');
    assert.equal(shareLayout(2.41, 1), 'contain');
    assert.equal(shareLayout(2400, 887), 'contain', '示例里的全景图');
    assert.equal(shareLayout(1334, 2000), 'contain');
    assert.equal(shareLayout(1, 1), 'contain');
  });
});

describe('分享图：文件名和做法的指纹', () => {
  it('「母版图名.share-指纹.jpg」，verify 认得出', () => {
    const name = shareImageName('01-sf-golden-gate-pink-dusk.a5b48345.jpg', '1a2b3c4d');
    assert.equal(name, '01-sf-golden-gate-pink-dusk.a5b48345.share-1a2b3c4d.jpg');
    assert.match(name, SHARE_NAME);
    assert.doesNotMatch('01-sf-golden-gate-pink-dusk.a5b48345_Z1abc.avif', SHARE_NAME);
  });

  it('做法的源码、底色变了，指纹就变', () => {
    const h = shareRecipeHash('a', BG);
    assert.match(h, /^[0-9a-f]{8}$/);
    assert.equal(shareRecipeHash('a', BG), h);
    assert.notEqual(shareRecipeHash('b', BG), h);
    assert.notEqual(shareRecipeHash('a', '#000000'), h);
  });
});

describe('分享图：出图', () => {
  it('3:2 横图：1200×630 的 JPEG，裁满，没有元数据（原图带的 EXIF、GPS 都不留）', async () => {
    const master = await testImage(900, 600, { IFD0: { Copyright: 'x' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '1/1 2/1 3/1' } });
    assert.ok((await sharp(master).metadata()).exif, '测试图本身带 EXIF');
    const { data, layout, quality } = await renderShareImage(sharp, master, BG);
    const m = await sharp(data).metadata();
    assert.deepEqual([m.format, m.width, m.height], ['jpeg', SHARE_IMAGE.width, SHARE_IMAGE.height]);
    assert.equal(layout, 'cover');
    assert.equal(quality, SHARE_IMAGE.quality.start);
    assert.equal(m.exif, undefined);
    assert.equal(m.icc, undefined);
    assert.equal(m.xmp, undefined);
    assert.ok(!near(await pixel(data, 0, 0), BG_RGB), '裁满：角上是照片，不是底色');
  });

  it('竖图：整张放进底色，两边是 --bg，中间是照片', async () => {
    const { data, layout } = await renderShareImage(sharp, await testImage(400, 600), BG);
    assert.equal(layout, 'contain');
    const m = await sharp(data).metadata();
    assert.deepEqual([m.width, m.height], [SHARE_IMAGE.width, SHARE_IMAGE.height]);
    assert.ok(near(await pixel(data, 5, 315), BG_RGB), '左边是底色');
    assert.ok(near(await pixel(data, 1194, 315), BG_RGB), '右边是底色');
    assert.ok(!near(await pixel(data, 600, 315), BG_RGB), '中间是照片');
  });

  it('全景图：上下是底色', async () => {
    const { data, layout } = await renderShareImage(sharp, await testImage(1200, 300), BG);
    assert.equal(layout, 'contain');
    assert.ok(near(await pixel(data, 600, 5), BG_RGB));
    assert.ok(near(await pixel(data, 600, 624), BG_RGB));
    assert.ok(!near(await pixel(data, 600, 315), BG_RGB));
  });

  it('照 EXIF 的方向摆正以后再决定：存成竖的、方向标 6 的横图按横图裁满', async () => {
    const raw = await sharp(await testImage(600, 900)).raw().toBuffer();
    const master = await sharp(raw, { raw: { width: 600, height: 900, channels: 3 } }).withMetadata({ orientation: 6 }).jpeg().toBuffer();
    assert.deepEqual((await sharp(master).metadata()).autoOrient, { width: 900, height: 600 }, '测试图存成竖的，摆正以后是横的');
    const { layout } = await renderShareImage(sharp, master, BG);
    assert.equal(layout, 'cover');
  });

  it('放不下 300KB 时降质量；降到最低还放不下就交出最低质量的那张（由 verify 报）', async () => {
    const noise = Buffer.alloc(1200 * 630 * 3);
    let seed = 1;
    for (let i = 0; i < noise.length; i++) noise[i] = (seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 16;
    const master = await sharp(noise, { raw: { width: 1200, height: 630, channels: 3 } }).jpeg({ quality: 95 }).toBuffer();
    const { data, quality } = await renderShareImage(sharp, master, BG);
    assert.ok(quality < SHARE_IMAGE.quality.start, `噪点图应该降了质量，实际 ${quality}`);
    assert.ok(data.length <= SHARE_IMAGE.maxBytes || quality === SHARE_IMAGE.quality.min);
  });
});

describe('分享图：构建以后出图、缓存（share-images.js）', () => {
  /** @type {string} */
  let dir;
  after(() => dir && rm(dir, { recursive: true, force: true }));

  it('第一次全部新做，第二次全部用缓存，两次的图一样；文件名和页面上算的一样', async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'afterglow-share-'));
    await mkdir(path.join(dir, MASTER_DIR), { recursive: true });
    await mkdir(path.join(dir, 'src/build'), { recursive: true });
    await mkdir(path.join(dir, 'src/styles'), { recursive: true });
    await copyFile(path.join(ROOT, 'src/build/share-image.js'), path.join(dir, 'src/build/share-image.js'));
    await copyFile(path.join(ROOT, 'src/styles/tokens.css'), path.join(dir, 'src/styles/tokens.css'));
    await writeFile(path.join(dir, MASTER_DIR, 'a.11111111.jpg'), await testImage(600, 400));
    await writeFile(path.join(dir, MASTER_DIR, 'b.22222222.jpg'), await testImage(400, 600));
    const root = pathToFileURL(`${dir}/`);
    const cache = new URL('cache/', root);
    const run = (/** @type {string} */ out) => writeShareImages({ root, cache, out: new URL(`${out}/`, root) });

    const first = await run('dist1');
    assert.equal(first.made.length, 2);
    assert.equal(first.cached.length, 0);
    const recipe = shareRecipeHash(await readFile(path.join(ROOT, 'src/build/share-image.js'), 'utf8'), BG);
    assert.deepEqual(first.made, ['a.11111111.jpg', 'b.22222222.jpg'].map((f) => shareImageName(f, recipe)), '和 HeadMeta、verify 算的同一个名字');
    assert.deepEqual((await readdir(path.join(dir, 'cache'))).sort(), first.made, '缓存里的文件名和 dist 里的一样');

    const second = await run('dist2');
    assert.equal(second.made.length, 0);
    assert.deepEqual(second.cached, first.made);
    for (const name of first.made) assert.ok((await readFile(path.join(dir, 'dist1', name))).equals(await readFile(path.join(dir, 'dist2', name))));
  });
});
