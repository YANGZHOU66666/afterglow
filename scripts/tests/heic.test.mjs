// @ts-check
/**
 * HEIC 自动转换的测试：npm test
 *
 * 用 sips 从一张「什么都有」的 JPEG（GPS、序列号、作者名、方向 6、P3、左上角红块）
 * 现做一张 HEIC，再走转换和同步流程。没有 sips 的电脑上，用到 sips 的测试会跳过；
 * 「没有 sips 时跳过并提示、已有的照片保留」这部分在任何电脑上都会测。
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, it } from 'node:test';
import exifr from 'exifr';
import sharp from 'sharp';
import { GALLERY_FILE, PHOTO_ASSET_DIR } from '../../src/lib/content-model.mjs';
import { extractExif } from '../lib/exif.mjs';
import { hasSips, sipsConverter } from '../lib/heic.mjs';
import { findMetadata, renderMaster } from '../lib/pipeline.mjs';
import { syncGallery } from '../lib/sync-core.mjs';

const SIPS = hasSips();
const noSips = SIPS ? false : '这台电脑没有 sips';
const SETTINGS = { maxEdge: 2400, jpegQuality: 85, placeholderWidth: 16 };
const SECRETS = ['SN-IPHONE-1', 'Secret Owner', '37.8', '122.4'];

/** 存储像素 600×400，左上角红块，方向 6：转正后应该是 400×600、红块在右上角。 */
async function makeJpegFixture(background = { r: 40, g: 120, b: 200 }) {
  return sharp({ create: { width: 600, height: 400, channels: 3, background } })
    .composite([
      { input: { create: { width: 100, height: 100, channels: 3, background: { r: 255, g: 0, b: 0 } } }, left: 0, top: 0 },
    ])
    .withExif({
      IFD0: { Make: 'Apple', Model: 'iPhone 15 Pro', Artist: 'Secret Owner' },
      IFD2: {
        BodySerialNumber: 'SN-IPHONE-1',
        LensModel: 'iPhone 15 Pro back camera 6.86mm f/1.78',
        FNumber: '178/100',
        ExposureTime: '1/120',
        ISOSpeedRatings: '64',
        FocalLength: '686/100',
        DateTimeOriginal: '2025:10:12 18:03:21',
      },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '37/1 48/1 30/1', GPSLongitudeRef: 'W', GPSLongitude: '122/1 28/1 45/1' },
    })
    .withMetadata({ orientation: 6 })
    .withIccProfile('p3')
    .jpeg({ quality: 95 })
    .toBuffer();
}

/**
 * 用 sips 把 JPEG 转成 HEIC。
 * @param {string} dir @param {string} name @param {{ r: number, g: number, b: number }} [background]
 */
async function makeHeic(dir, name, background) {
  const jpg = path.join(dir, `${name}.src.jpg`);
  await writeFile(jpg, await makeJpegFixture(background));
  const heic = path.join(dir, `${name}.heic`);
  execFileSync('sips', ['-s', 'format', 'heic', jpg, '--out', heic], { stdio: 'pipe' });
  await rm(jpg);
  return heic;
}

/** 目录快照：文件名、大小、修改时间。用来确认原图目录一点没变。 @param {string} dir */
async function snapshot(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  const rows = [];
  for (const e of entries) {
    const p = path.join(e.parentPath, e.name);
    const st = await stat(p);
    rows.push(`${path.relative(dir, p)}|${e.isFile() ? st.size : 'dir'}|${st.mtimeMs}`);
  }
  return rows.sort();
}

describe('HEIC 转换（sips）', { skip: noSips }, () => {
  /** @type {string} */ let tmp;
  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-heic-'));
  });
  after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it('测试用的 HEIC 带着 GPS、序列号和方向（否则后面的测试没有意义）', async () => {
    const heic = await makeHeic(tmp, 'probe');
    const all = await exifr.parse(heic, true);
    assert.ok(all.latitude && all.longitude);
    assert.equal(all.SerialNumber ?? all.BodySerialNumber, 'SN-IPHONE-1');
    assert.equal((await sharp(heic).metadata()).format, 'heif');
    await assert.rejects(sharp(heic).toBuffer(), '免费版 sharp 本来就解不了 HEIC，所以才需要 sips');
  });

  it('拍摄参数直接从 HEIC 原图读，只有白名单字段', async () => {
    const heic = await makeHeic(tmp, 'exif');
    const exif = await extractExif(await readFile(heic));
    assert.deepEqual(exif, {
      camera: 'Apple iPhone 15 Pro',
      lens: 'iPhone 15 Pro back camera 6.86mm f/1.78',
      focalLength: 6.9,
      aperture: 1.8,
      shutter: '1/120',
      iso: 64,
      takenAt: '2025-10-12T18:03:21',
    });
    const json = JSON.stringify(exif);
    for (const s of SECRETS) assert.ok(!json.includes(s), `数据里出现了 ${s}`);
  });

  it('转换后的母版图：方向正确，没有任何元数据，临时文件删干净', async () => {
    const heic = await makeHeic(tmp, 'master');
    const tmpDir = path.join(tmp, 'cache-heic');
    const jpeg = await sipsConverter(tmpDir)(heic);
    assert.deepEqual(await readdir(tmpDir), [], '临时 JPEG 用完要删掉');

    const out = await renderMaster(jpeg, SETTINGS);
    assert.equal(out.width, 400);
    assert.equal(out.height, 600);
    const { data, info } = await sharp(out.data).raw().toBuffer({ resolveWithObject: true });
    const px = (/** @type {number} */ x, /** @type {number} */ y) => {
      const i = (y * info.width + x) * info.channels;
      return [data[i], data[i + 1], data[i + 2]];
    };
    assert.ok(px(info.width - 10, 10)[0] > 200, '红块应该在右上角（转正方向对）');
    assert.ok(px(10, 10)[0] < 100, '左上角不应该是红的');
    assert.deepEqual(await findMetadata(out.data), []);
    assert.equal(await exifr.gps(out.data), undefined);
    const bytes = out.data.toString('latin1');
    for (const s of SECRETS) assert.ok(!bytes.includes(s), `图片里出现了 ${s}`);
  });

  it('转换失败（文件坏了）时报错，临时文件也删掉', async () => {
    const bad = path.join(tmp, 'bad.heic');
    await writeFile(bad, 'not a heic');
    const tmpDir = path.join(tmp, 'cache-bad');
    await assert.rejects(sipsConverter(tmpDir)(bad), /HEIC 转换失败/);
    assert.deepEqual(await readdir(tmpDir), []);
  });
});

describe('同步里的 HEIC', () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let root;
  /** @type {string} */ let originals;
  const gallery = async () => JSON.parse(await readFile(path.join(root, GALLERY_FILE), 'utf8'));

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-heic-sync-'));
    root = path.join(tmp, 'repo');
    originals = path.join(tmp, 'originals');
    await mkdir(path.join(originals, 'iphone'), { recursive: true });
    await mkdir(root, { recursive: true });
    await writeFile(
      path.join(originals, 'iphone', '01-plain.jpg'),
      await sharp({ create: { width: 300, height: 200, channels: 3, background: '#556677' } }).jpeg().toBuffer(),
    );
  });
  after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it('有 sips：HEIC 和普通照片一样进网站，原图目录一点没变', { skip: noSips }, async () => {
    await makeHeic(path.join(originals, 'iphone'), '02-from-iphone');
    const before = await snapshot(originals);
    const r = await syncGallery({ root, originalsDir: originals, settings: SETTINGS });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.changes.added.sort(), ['iphone/01-plain.jpg', 'iphone/02-from-iphone.heic']);
    assert.deepEqual(await snapshot(originals), before, '原图目录里不能多出或改动任何文件');

    const photo = (await gallery()).series[0].photos.find((/** @type {any} */ p) => p.id === '02-from-iphone');
    assert.equal(photo.file, 'iphone/02-from-iphone.jpg');
    assert.deepEqual([photo.width, photo.height], [400, 600]);
    assert.equal(photo.exif.camera, 'Apple iPhone 15 Pro');
    const master = path.join(root, PHOTO_ASSET_DIR, photo.file);
    assert.deepEqual(await findMetadata(master), []);
    const json = await readFile(path.join(root, GALLERY_FILE), 'utf8');
    for (const s of SECRETS) assert.ok(!json.includes(s), `数据里出现了 ${s}`);
    assert.ok(!existsSync(path.join(root, '.cache', 'heic')), '临时目录用完连文件夹一起删掉');

    const again = await syncGallery({ root, originalsDir: originals, settings: SETTINGS });
    assert.equal(again.changes.unchanged, 2, '没变就不再转换');
  });

  it('没有 sips：已经有的 HEIC 照片保留（改过也先留旧版），新加的跳过并提示', async () => {
    if (!SIPS) {
      // 没有 sips 的电脑：放一个假的 HEIC，只测「跳过并提示」
      await writeFile(path.join(originals, 'iphone', '02-from-iphone.heic'), 'fake heic');
    }
    await writeFile(path.join(originals, 'iphone', '03-new.heic'), 'fake heic');
    if (SIPS) await writeFile(path.join(originals, 'iphone', '02-from-iphone.heic'), await readFile(await makeHeic(tmp, 'changed', { r: 30, g: 160, b: 90 })));

    const r = await syncGallery({ root, originalsDir: originals, settings: SETTINGS, heicConverter: null });
    assert.deepEqual(r.errors, []);
    assert.ok(r.warnings.some((w) => w.includes('03-new.heic') && w.includes('已跳过')));
    const ids = (await gallery()).series[0].photos.map((/** @type {any} */ p) => p.id);
    assert.ok(!ids.includes('03-new'));
    assert.ok(existsSync(path.join(root, PHOTO_ASSET_DIR, 'iphone', '01-plain.jpg')));
    if (SIPS) {
      assert.ok(ids.includes('02-from-iphone'), '之前转换过的 HEIC 不能因为换了电脑就被删掉');
      assert.ok(existsSync(path.join(root, PHOTO_ASSET_DIR, 'iphone', '02-from-iphone.jpg')));
      assert.ok(r.warnings.some((w) => w.includes('02-from-iphone.heic') && w.includes('保留旧版本')));

      // 回到有 sips 的电脑：发现它改过，重新转换
      await rm(path.join(originals, 'iphone', '03-new.heic'));
      const back = await syncGallery({ root, originalsDir: originals, settings: SETTINGS });
      assert.deepEqual(back.changes.updated, ['iphone/02-from-iphone.heic']);

      // 问题 14：没有 sips 时加 --force，没改过的 HEIC 不能说成「改过了」
      const forced = await syncGallery({ root, originalsDir: originals, settings: SETTINGS, heicConverter: null, force: true });
      const w = forced.warnings.find((x) => x.includes('02-from-iphone.heic'));
      assert.ok(w, forced.warnings.join('\n'));
      assert.doesNotMatch(w, /改过了/);
      assert.match(w, /这次要重新生成（用了 --force，或者图片参数改了），但这台电脑上没有 sips.*网站上先保留现有版本/);
    }
  });

  it('临时目录不能在原图目录里', async () => {
    await assert.rejects(
      syncGallery({ root: path.join(originals, 'inside'), originalsDir: originals, settings: SETTINGS }),
      /在原图目录里面/,
    );
  });
});

describe('问题 12：上次同步被打断时留下的临时文件', () => {
  it('同步开始时清空 .cache/heic/，结束后连文件夹一起删掉（出错提前结束也一样）', async () => {
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-heic-left-'));
    try {
      const root = path.join(tmp, 'repo');
      const originals = path.join(tmp, 'originals');
      const leftover = path.join(root, '.cache', 'heic', 'heic-123-1.jpg');
      await mkdir(path.dirname(leftover), { recursive: true });
      await mkdir(path.join(originals, 's'), { recursive: true });
      await writeFile(
        path.join(originals, 's', '01.jpg'),
        await sharp({ create: { width: 60, height: 40, channels: 3, background: '#808080' } }).jpeg().toBuffer(),
      );

      // 模拟上次被 Ctrl+C 打断：留下一张带 GPS 的临时 JPEG
      await writeFile(leftover, await makeJpegFixture());
      const ok = await syncGallery({ root, originalsDir: originals, settings: SETTINGS, heicConverter: null });
      assert.deepEqual(ok.errors, []);
      assert.ok(!existsSync(path.join(root, '.cache', 'heic')), '正常结束：文件夹删掉了');
      assert.ok(existsSync(path.join(root, '.cache', 'originals.json')), '.cache 里的其他东西不受影响');

      // 文字写错、同步提前结束：一样清理
      await mkdir(path.dirname(leftover), { recursive: true });
      await writeFile(leftover, await makeJpegFixture());
      await writeFile(path.join(originals, 's', '01.md'), '---\n标提: x\n---\n');
      const bad = await syncGallery({ root, originalsDir: originals, settings: SETTINGS, heicConverter: null });
      assert.equal(bad.errors.length, 1);
      assert.ok(!existsSync(path.join(root, '.cache', 'heic')), '出错提前结束：也删掉了');
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
});
