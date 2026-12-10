// @ts-check
/**
 * 文件夹同步的端到端测试：npm test
 *
 * 在临时目录里搭一个假的 originals/ 和假的项目，模拟用户新增、修改、删除照片和文字，
 * 检查生成的 gallery.json 和母版图是否一一对应。不碰真实的 originals/ 和仓库。
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { GALLERY_FILE, PHOTO_ASSET_DIR } from '../../src/lib/content-model.mjs';
import { syncGallery } from '../lib/sync-core.mjs';

const SETTINGS = { maxEdge: 400, jpegQuality: 80, placeholderWidth: 16 };

/** @param {string} color @param {{ gps?: boolean }} [opts] */
async function jpeg(color, opts = {}) {
  let img = sharp({ create: { width: 600, height: 400, channels: 3, background: color } });
  if (opts.gps) {
    img = img.withExif({
      IFD0: { Make: 'FUJIFILM', Model: 'X-T5' },
      IFD2: { BodySerialNumber: 'SN-0001', FNumber: '28/10', ExposureTime: '1/125', ISOSpeedRatings: '200' },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 48/1 30/1', GPSLongitudeRef: 'W', GPSLongitude: '122/1 28/1 45/1' },
    });
  }
  return img.jpeg().toBuffer();
}

describe('npm run sync 的同步规则', () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let root;
  /** @type {string} */ let originals;

  /** @param {string} rel @param {string | Buffer} data */
  const put = async (rel, data) => {
    await mkdir(path.dirname(path.join(originals, rel)), { recursive: true });
    await writeFile(path.join(originals, rel), data);
  };
  /** @param {string} rel */
  const del = (rel) => rm(path.join(originals, rel), { recursive: true, force: true });
  /** @param {Partial<Parameters<typeof syncGallery>[0]>} [extra] */
  const sync = (extra = {}) => syncGallery({ root, originalsDir: originals, settings: SETTINGS, ...extra });
  const gallery = async () => JSON.parse(await readFile(path.join(root, GALLERY_FILE), 'utf8'));
  /** @param {string} file */
  const master = (file) => existsSync(path.join(root, PHOTO_ASSET_DIR, file));

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-sync-'));
    root = path.join(tmp, 'repo');
    originals = path.join(tmp, 'originals');
    await mkdir(root, { recursive: true });
    await put('bay-area-dusk/2-pink.jpg', await jpeg('#e07050', { gps: true }));
    await put('bay-area-dusk/10-blue.jpg', await jpeg('#4060a0'));
    await put('bay-area-dusk/.DS_Store', 'junk');
    await put('bay-area-dusk/notes.txt', '不是照片');
    await put('new-york/01-street.jpg', await jpeg('#806040'));
    await put('_模板/_series.md', '---\n标题: 模板\n---\n');
    await put('_模板/示例.jpg', await jpeg('#000000'));
  });

  after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it('一个文字文件都没有：照样生成，标题用文件夹名', async () => {
    const r = await sync();
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.changes.added.length, 3);
    const g = await gallery();
    assert.equal(g.site.title, 'Afterglow');
    assert.deepEqual(g.series.map((/** @type {any} */ s) => [s.id, s.title]), [
      ['bay-area-dusk', 'Bay Area Dusk'],
      ['new-york', 'New York'],
    ]);
    // 按文件名的自然顺序：2 在 10 前面；_模板 和非照片文件都不算
    assert.deepEqual(g.series[0].photos.map((/** @type {any} */ p) => p.id), ['2-pink', '10-blue']);
    assert.equal(g.series[0].cover, '2-pink');
    assert.ok(master('bay-area-dusk/2-pink.jpg') && master('bay-area-dusk/10-blue.jpg') && master('new-york/01-street.jpg'));
  });

  it('EXIF 只留白名单字段，GPS 和序列号不进数据', async () => {
    const g = await gallery();
    const pink = g.series[0].photos[0];
    assert.deepEqual(pink.exif, { camera: 'FUJIFILM X-T5', aperture: 2.8, shutter: '1/125', iso: 200 });
    const text = await readFile(path.join(root, GALLERY_FILE), 'utf8');
    assert.ok(!/gps|latitude|longitude|serial|SN-0001|37\.8|122\.4/i.test(text));
  });

  it('什么都没改：不重新处理，数据文件不动', async () => {
    const r = await sync();
    assert.equal(r.changes.unchanged, 3);
    assert.deepEqual([r.changes.added, r.changes.updated, r.changes.removed], [[], [], []]);
    assert.equal(r.changes.written, false);
    assert.equal(r.changes.textChanged, false);
  });

  it('新增照片和文字：标题、精选、说明、系列排序、封面都生效', async () => {
    await put('bay-area-dusk/05-gold.jpg', await jpeg('#d0a030'));
    await put('bay-area-dusk/05-gold.md', '---\n标题: 金色时刻\n精选: 是\n---\n\n一段 **说明**。');
    await put('bay-area-dusk/_series.md', '---\n标题: 湾区 · 暮色\n排序: 2\n封面: 05-gold.jpg\n---\n\n湾区的黄昏。');
    await put('new-york/_series.md', '---\n标题: 纽约\n排序: 1\n---\n');
    await put('_site.md', '---\n标题: 余光\n---\n\n首页介绍。');
    const r = await sync();
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.changes.added, ['bay-area-dusk/05-gold.jpg']);
    assert.equal(r.changes.textChanged, true);
    const g = await gallery();
    assert.equal(g.site.title, '余光');
    assert.equal(g.site.body, '首页介绍。');
    assert.deepEqual(g.series.map((/** @type {any} */ s) => s.id), ['new-york', 'bay-area-dusk']);
    const bay = g.series[1];
    assert.equal(bay.title, '湾区 · 暮色');
    assert.equal(bay.cover, '05-gold');
    assert.equal(bay.summary, '湾区的黄昏。');
    assert.deepEqual(bay.photos.map((/** @type {any} */ p) => p.id), ['2-pink', '05-gold', '10-blue']);
    const gold = bay.photos[1];
    assert.equal(gold.title, '金色时刻');
    assert.equal(gold.featured, true);
    assert.equal(gold.body, '一段 **说明**。');
    assert.equal(gold.summary, '一段 说明。');
  });

  it('修改照片内容：重新处理；修改文字：文字更新', async () => {
    await put('new-york/01-street.jpg', await jpeg('#203040'));
    await put('bay-area-dusk/05-gold.md', '---\n标题: 金色时刻（改）\n---\n');
    const r = await sync();
    assert.deepEqual(r.changes.updated, ['new-york/01-street.jpg']);
    assert.equal(r.changes.unchanged, 3);
    assert.equal(r.changes.textChanged, true);
    const g = await gallery();
    const gold = g.series[1].photos.find((/** @type {any} */ p) => p.id === '05-gold');
    assert.equal(gold.title, '金色时刻（改）');
    assert.equal(gold.featured, false, '删掉「精选」那一行后不再精选');
    assert.equal(gold.body, '');
  });

  it('手写拍摄参数覆盖 EXIF；删掉手写的又恢复 EXIF', async () => {
    await put('bay-area-dusk/2-pink.md', '---\n相机: Leica M6\n镜头: Summicron 35mm\n---\n');
    await sync();
    let pink = (await gallery()).series[1].photos[0];
    assert.equal(pink.exif.camera, 'Leica M6');
    assert.equal(pink.exif.lens, 'Summicron 35mm');
    assert.equal(pink.exif.iso, 200);
    await del('bay-area-dusk/2-pink.md');
    await sync();
    pink = (await gallery()).series[1].photos[0];
    assert.deepEqual(pink.exif, { camera: 'FUJIFILM X-T5', aperture: 2.8, shutter: '1/125', iso: 200 });
  });

  it('删除照片：数据和母版图一起删；剩下的文字文件提醒找不到照片', async () => {
    await del('bay-area-dusk/10-blue.jpg');
    await put('bay-area-dusk/10-blue.md', '---\n标题: 孤儿\n---\n');
    const r = await sync();
    assert.deepEqual(r.changes.removed, ['bay-area-dusk/10-blue.jpg']);
    assert.ok(!master('bay-area-dusk/10-blue.jpg'));
    assert.ok(r.warnings.some((w) => w.includes('10-blue.md') && w.includes('找不到同名的照片')));
    await del('bay-area-dusk/10-blue.md');
  });

  it('封面照片被删：退回第一张，并提醒', async () => {
    await del('bay-area-dusk/05-gold.jpg');
    await del('bay-area-dusk/05-gold.md');
    const r = await sync();
    assert.ok(r.warnings.some((w) => w.includes('封面「05-gold.jpg」不在这个文件夹里')));
    const bay = (await gallery()).series[1];
    assert.equal(bay.cover, '2-pink');
  });

  it('删除整个系列文件夹：系列消失，母版图目录也清掉', async () => {
    await del('new-york');
    const r = await sync();
    assert.deepEqual(r.changes.removed, ['new-york/01-street.jpg']);
    const g = await gallery();
    assert.deepEqual(g.series.map((/** @type {any} */ s) => s.id), ['bay-area-dusk']);
    assert.ok(!existsSync(path.join(root, PHOTO_ASSET_DIR, 'new-york')));
  });

  it('文件夹名不合规、字段写错：报错，而且一个文件都不改', async () => {
    const before = await readFile(path.join(root, GALLERY_FILE), 'utf8');
    await put('Kyoto 2025/a.jpg', await jpeg('#ffffff'));
    await put('bay-area-dusk/2-pink.md', '---\n精先: 是\n---\n');
    const r = await sync();
    assert.equal(r.errors.length, 2);
    assert.match(r.errors.join('\n'), /文件夹「Kyoto 2025」.*kyoto-2025/);
    assert.match(r.errors.join('\n'), /2-pink\.md 第 \d+ 行：不认识的字段「精先」/);
    assert.equal(await readFile(path.join(root, GALLERY_FILE), 'utf8'), before);
    assert.ok(!master('kyoto-2025/a.jpg'));
    await del('Kyoto 2025');
    await del('bay-area-dusk/2-pink.md');
  });

  it('坏掉的图片：报错，其他照片照常处理', async () => {
    await put('bay-area-dusk/3-broken.jpg', 'not really a jpeg');
    await put('bay-area-dusk/4-ok.jpg', await jpeg('#00aa00'));
    const r = await sync();
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /3-broken\.jpg：打不开/);
    assert.deepEqual(r.changes.added, ['bay-area-dusk/4-ok.jpg']);
    const ids = (await gallery()).series[0].photos.map((/** @type {any} */ p) => p.id);
    assert.deepEqual(ids, ['2-pink', '4-ok']);
    await del('bay-area-dusk/3-broken.jpg');
  });

  it('一次删掉大半照片：要求确认（防止原图目录没挂上时清空网站）', async () => {
    for (const n of [11, 12, 13, 14, 15]) await put(`big/${n}.jpg`, await jpeg('#123456'));
    await sync();
    await del('big');
    const blocked = await sync();
    assert.match(blocked.errors[0], /会从网站上删掉 5 张照片.*这样再运行一次：npm run sync -- --allow-delete/);
    assert.match(blocked.errors[0], /要删掉的是：整个「big」系列（5 张）。/, '问题 14：列出要删的照片');
    assert.equal((await gallery()).series.length, 2, '被拦下时什么都没删');
    const allowed = await sync({ allowMassDelete: true });
    assert.deepEqual(allowed.errors, []);
    assert.equal((await gallery()).series.length, 1);
  });

  it('问题 19：.jfif、.jpe 当成 JPEG 正常处理', async () => {
    await put('new-york/03-download.jfif', await jpeg('#704030', { gps: true }));
    await put('new-york/04-old.JPE', await jpeg('#304070'));
    const r = await sync();
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.changes.added.sort(), ['new-york/03-download.jfif', 'new-york/04-old.JPE']);
    assert.ok(!r.warnings.some((w) => w.includes('03-download') || w.includes('04-old')), '不再提示');
    const ny = (await gallery()).series.find((/** @type {any} */ s) => s.id === 'new-york');
    const files = ny.photos.map((/** @type {any} */ p) => p.file);
    assert.ok(files.includes('new-york/03-download.jpg') && files.includes('new-york/04-old.jpg'), files.join());
    assert.ok(master('new-york/03-download.jpg'));
    const text = await readFile(path.join(root, GALLERY_FILE), 'utf8');
    assert.ok(!/SN-0001|37\.8|122\.4/.test(text), '隐私：GPS、序列号同样不进数据');
    await del('new-york/03-download.jfif');
    await del('new-york/04-old.JPE');
    await sync();
  });

  it('问题 14：只删了照片，不报「文字有改动」', async () => {
    await put('new-york/02-extra.jpg', await jpeg('#405060'));
    await put('new-york/00-first.jpg', await jpeg('#506070'));
    const added = await sync();
    assert.deepEqual(added.changes.added.sort(), ['new-york/00-first.jpg', 'new-york/02-extra.jpg']);
    assert.equal(added.changes.textChanged, false, '加在最前面、默认封面跟着变，也不算文字改动');
    await del('new-york/02-extra.jpg');
    await del('new-york/00-first.jpg');
    const r = await sync();
    assert.deepEqual(r.changes.removed.sort(), ['new-york/00-first.jpg', 'new-york/02-extra.jpg']);
    assert.equal(r.changes.textChanged, false);
  });

  it('问题 9：网站原来只有几张照片，同步完一张不剩时也要求确认', async () => {
    const before = await readFile(path.join(root, GALLERY_FILE), 'utf8');
    const count = JSON.parse(before).series.reduce((/** @type {number} */ n, /** @type {any} */ s) => n + s.photos.length, 0);
    assert.ok(count > 0 && count < 5, `前提：网站上少于 5 张（现在 ${count} 张）`);
    // 模拟外接硬盘没插好、选错了目录：指向一个空文件夹
    const empty = path.join(tmp, 'empty-originals');
    await mkdir(empty, { recursive: true });
    const blocked = await syncGallery({ root, originalsDir: empty, settings: SETTINGS });
    assert.equal(blocked.errors.length, 1);
    assert.match(blocked.errors[0], new RegExp(`^这次同步完，网站上一张照片都不剩了（原来有 ${count} 张）。.*npm run sync -- --allow-delete$`));
    assert.equal(await readFile(path.join(root, GALLERY_FILE), 'utf8'), before, '被拦下时什么都没改');
    assert.ok(master(JSON.parse(before).series[0].photos[0].file), '母版图还在');
    const allowed = await syncGallery({ root, originalsDir: empty, settings: SETTINGS, allowMassDelete: true });
    assert.deepEqual(allowed.errors, []);
    assert.equal(allowed.totals.photos, 0);
  });
});
