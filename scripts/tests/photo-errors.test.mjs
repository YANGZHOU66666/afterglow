// @ts-check
/**
 * 图片处理失败时的提示（质检问题 4）：npm test
 *
 * 损坏、0 字节、不是图片、超大、坏掉的 HEIC：都要用中文说清楚原因和做法，
 * 带上是哪个文件，不出现 sharp / libvips / sips 的英文原文，终端上也不能多出英文警告。
 */
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import sharp from 'sharp';
import { hasSips } from '../lib/heic.mjs';
import { HARMLESS_WARNINGS, MAX_INPUT_PIXELS, onlyHarmlessWarnings } from '../lib/pipeline.mjs';
import { PhotoProblem, damagedReminder, explainPhotoError } from '../lib/photo-errors.mjs';
import { syncGallery } from '../lib/sync-core.mjs';

const SETTINGS = { maxEdge: 400, jpegQuality: 80, placeholderWidth: 16 };
const noSips = hasSips() ? false : '这台电脑没有 sips';
const SYNC_CORE = fileURLToPath(new URL('../lib/sync-core.mjs', import.meta.url));

/** 一张有噪点的 JPEG（数据够多，截掉末尾一段一定会截到图像数据）。 */
async function noisyJpeg() {
  const w = 800;
  const h = 600;
  const raw = Buffer.alloc(w * h * 3);
  for (let i = 0; i < raw.length; i++) raw[i] = (Math.imul(i, 2654435761) >>> 24) & 0xff;
  return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}

/** 文件头里写着 30000×9000 的 JPEG（约 2.7 亿像素，超过上限），文件本身很小。 */
async function hugeJpeg() {
  const jpg = await sharp({ create: { width: 64, height: 64, channels: 3, background: '#336699' } }).jpeg().toBuffer();
  for (let i = 0; i < jpg.length - 9; i++) {
    if (jpg[i] === 0xff && (jpg[i + 1] === 0xc0 || jpg[i + 1] === 0xc2)) {
      jpg.writeUInt16BE(9000, i + 5);
      jpg.writeUInt16BE(30000, i + 7);
      return jpg;
    }
  }
  throw new Error('找不到 SOF');
}

/** 提示里除了文件名和格式名（JPEG、HEIC）、「照片」App，不该有英文单词。 @param {string} message */
function assertChinese(message) {
  const withoutFile = message.replace(/^[^：]*：/, '').replace(/JPEG|HEIC|App/g, '');
  assert.doesNotMatch(withoutFile, /[A-Za-z]{3,}/, `提示里有英文：${message}`);
}

describe('explainPhotoError：英文原文 → 中文说明', () => {
  it('实测过的 sharp / libvips 报错都能认出来', () => {
    const cases = [
      ['VipsJpeg: premature end of JPEG image', /可能没拷完整或者已经损坏/],
      ['Input buffer has corrupt header: VipsJpeg: premature end of JPEG image', /可能没拷完整或者已经损坏/],
      ['Input Buffer is empty', /空文件/],
      ['Input buffer contains unsupported image format', /不是能识别的图片/],
      ['VipsPng: libpng read error', /可能没拷完整或者已经损坏/],
      ['tiff2vips: TIFFReadDirectory: Invalid TIFF directory', /可能没拷完整或者已经损坏/],
    ];
    for (const [raw, expected] of cases) {
      const text = explainPhotoError(new Error(String(raw)));
      assert.match(text, /** @type {RegExp} */ (expected), String(raw));
      assert.match(text, /移出这个文件夹/);
      assertChinese(`x：${text}`);
    }
  });

  it('中文说明原样保留；认不出来的错误也给出做法，原文放在「技术信息」里', () => {
    assert.equal(explainPhotoError(new PhotoProblem('自己的说明')), '自己的说明');
    const other = explainPhotoError(new Error('something odd'));
    assert.match(other, /^处理失败，原因不明。请重新导出.*技术信息：something odd/);
  });

  it('文件读不到、没权限', () => {
    assert.match(explainPhotoError(Object.assign(new Error('x'), { code: 'ENOENT' })), /不见了/);
    assert.match(explainPhotoError(Object.assign(new Error('x'), { code: 'EACCES' })), /没有权限/);
  });
});

describe('同步时遇到有问题的图片', () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let root;
  /** @type {string} */ let originals;

  /** @param {string} rel @param {string | Buffer} data */
  const put = async (rel, data) => {
    await mkdir(path.dirname(path.join(originals, rel)), { recursive: true });
    await writeFile(path.join(originals, rel), data);
  };
  const sync = () => syncGallery({ root, originalsDir: originals, settings: SETTINGS, heicConverter: undefined });
  /** @param {string[]} errors @param {string} file */
  const errorFor = (errors, file) => {
    const found = errors.find((e) => e.startsWith(`s/${file}：`));
    assert.ok(found, `没有 ${file} 的提示：\n${errors.join('\n')}`);
    assertChinese(found);
    return found;
  };

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-errors-'));
    root = path.join(tmp, 'repo');
    originals = path.join(tmp, 'originals');
    await mkdir(root, { recursive: true });
    const good = await noisyJpeg();
    await put('s/ok.jpg', good);
    await put('s/half.jpg', good.subarray(0, Math.floor(good.length / 2)));
    await put('s/tail.jpg', good.subarray(0, good.length - 200));
    await put('s/empty.jpg', '');
    await put('s/text.jpg', '这其实是一个文本文件');
    await put('s/pano.jpg', await hugeJpeg());
    if (!noSips) {
      await put('s/fake.heic', '不是 HEIC');
      const src = path.join(tmp, 'src.jpg');
      await writeFile(src, good);
      execFileSync('sips', ['-s', 'format', 'heic', src, '--out', path.join(tmp, 'src.heic')], { stdio: 'pipe' });
      const heic = await readFile(path.join(tmp, 'src.heic'));
      await put('s/cut.heic', heic.subarray(0, Math.floor(heic.length * 0.6)));
    }
  });

  after(async () => {
    await rm(tmp, { recursive: true, force: true });
  });

  it('每个坏文件一条中文提示：原因 + 做法，好的照片照常处理', async () => {
    const r = await sync();
    assert.deepEqual(r.changes.added, ['s/ok.jpg']);
    assert.match(errorFor(r.errors, 'half.jpg'), /打不开，可能没拷完整或者已经损坏。请重新导出一份放进来，或者先把它移出这个文件夹/);
    assert.match(errorFor(r.errors, 'tail.jpg'), /可能没拷完整或者已经损坏/);
    assert.match(errorFor(r.errors, 'empty.jpg'), /是空文件（0 字节）/);
    assert.match(errorFor(r.errors, 'text.jpg'), /不是能识别的图片/);
    const pano = errorFor(r.errors, 'pano.jpg');
    assert.match(pano, /图片太大：30000×9000，约 2\.70 亿像素，超过了能处理的上限（约 2\.68 亿像素）/);
    assert.match(pano, /先把它缩小/);
    assert.equal(MAX_INPUT_PIXELS, 268402689, '和 sharp 的默认上限一致');
    if (!noSips) {
      assert.match(errorFor(r.errors, 'fake.heic'), /^s\/fake\.heic：HEIC 转换失败：这张照片打不开/);
      assert.match(errorFor(r.errors, 'cut.heic'), /可能没拷完整或者已经损坏/);
    }
    assert.equal(r.errors.length, noSips ? 5 : 7);
  });

  it('改过的照片处理失败：提示里说明网站上先保留旧版本', async () => {
    const good = await noisyJpeg();
    await put('s/ok.jpg', good.subarray(0, 1000));
    const r = await sync();
    assert.match(errorFor(r.errors, 'ok.jpg'), /可能没拷完整或者已经损坏.*（网站上先保留旧版本）$/);
    await put('s/ok.jpg', good);
  });

  it('终端上不会多出 libvips / sips 的英文警告', () => {
    const script = `
      const { syncGallery } = await import(${JSON.stringify(SYNC_CORE)});
      const r = await syncGallery({ root: ${JSON.stringify(root)}, originalsDir: ${JSON.stringify(originals)}, settings: ${JSON.stringify(SETTINGS)}, force: true });
      console.log(r.errors.length);
    `;
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stderr, '', `stderr 应该是空的，实际：\n${out.stderr}`);
    assert.equal(out.stdout.trim(), noSips ? '5' : '7');
  });
});

describe('问题 17：中间数据损坏（花屏）的 JPEG', () => {
  /** 3000×2000、有细节的照片（数据足够多，中间损坏一段不会只落在文件头上） */
  async function photoLike() {
    const w = 3000;
    const h = 2000;
    const raw = Buffer.alloc(w * h * 3);
    let seed = 1;
    for (let i = 0; i < raw.length; i++) {
      seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
      raw[i] = ((i % (w * 3)) / 12 + (seed >>> 28)) & 0xff;
    }
    return sharp(raw, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92 }).toBuffer();
  }

  /** @type {string} */ let tmp;
  /** @type {Buffer} */ let good;
  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-damaged-'));
    good = await photoLike();
  });
  after(() => rm(tmp, { recursive: true, force: true }));

  it('照常处理和发布，但提示用户看预览；正常照片、少量多余字节的照片不提示', async () => {
    const zeroed = Buffer.from(good);
    zeroed.fill(0, Math.floor(good.length / 3), Math.floor(good.length / 3) + 20_000); // 拷贝中断后被补零
    const flipped = Buffer.from(good);
    for (let i = Math.floor(good.length / 2); i < good.length / 2 + 2000; i += 3) flipped[i] ^= 0xa5; // 磁盘坏了
    const dqt = good.indexOf(Buffer.from([0xff, 0xdb]));
    const extraBytes = Buffer.concat([good.subarray(0, dqt), Buffer.from([1, 2, 3]), good.subarray(dqt)]); // 有些相机的正常照片

    const originals = path.join(tmp, 'originals');
    await mkdir(path.join(originals, 's'), { recursive: true });
    for (const [name, data] of Object.entries({ good, zeroed, flipped, extraBytes })) {
      await writeFile(path.join(originals, 's', `${name}.jpg`), data);
    }
    const r = await syncGallery({ root: path.join(tmp, 'repo'), originalsDir: originals, settings: SETTINGS });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.changes.added.sort(), ['s/extraBytes.jpg', 's/flipped.jpg', 's/good.jpg', 's/zeroed.jpg'], '都照常处理');
    const flagged = r.warnings.filter((w) => w.includes('可能有损坏')).map((w) => w.split('：')[0]).sort();
    assert.deepEqual(flagged, ['s/flipped.jpg', 's/zeroed.jpg']);
    const w = r.warnings.find((x) => x.startsWith('s/zeroed.jpg'));
    assert.match(w ?? '', /^s\/zeroed\.jpg：这张照片可能有损坏.*请用 npm run preview 在预览里看一下显示是否正常；有花屏或者错位的话，请重新导出一份放进来$/);

    // 没改过的照片不再检查，也不再提示
    const again = await syncGallery({ root: path.join(tmp, 'repo'), originalsDir: originals, settings: SETTINGS });
    assert.equal(again.changes.unchanged, 4);
    assert.ok(!again.warnings.some((x) => x.includes('可能有损坏')));
  });
  it('问题 22：能确认无害的警告（SOS 参数写错、少量多余字节）不提醒；超过白名单的照样提醒', async () => {
    const sos = good.indexOf(Buffer.from([0xff, 0xda]));
    const ss = sos + 5 + good[sos + 4] * 2; // 扫描头里 Ss、Se、Ah/Al 的位置
    assert.deepEqual([good[ss], good[ss + 1], good[ss + 2]], [0, 63, 0], '普通 JPEG 的扫描头');
    /** @param {number} offset @param {number} value */
    const sosVariant = (offset, value) => {
      const b = Buffer.from(good);
      b[ss + offset] = value;
      return b;
    };
    const dqt = good.indexOf(Buffer.from([0xff, 0xdb]));
    /** @param {number} n 在 DQT 标记前插入 n 个多余字节 */
    const extra = (n) => Buffer.concat([good.subarray(0, dqt), Buffer.alloc(n, 7), good.subarray(dqt)]);
    const samples = {
      'sos-se0': sosVariant(1, 0), // 质检的复现：Se 从 63 改成 0
      'sos-ss1': sosVariant(0, 1),
      'sos-ahal': sosVariant(2, 0x11),
      'extra-99': extra(99),
      'extra-100': extra(100),
    };

    // 解码器确实报了这些警告，而且画面和原图逐像素相同
    const reference = await sharp(good).raw().toBuffer();
    for (const name of /** @type {const} */ (['sos-se0', 'sos-ss1', 'sos-ahal'])) {
      await assert.rejects(sharp(samples[name], { failOn: 'warning' }).stats(), /Invalid SOS parameters for sequential JPEG/, name);
      // 和正常处理一样用 failOn: 'error' 解码（sharp 默认遇到警告就停）
      assert.ok((await sharp(samples[name], { failOn: 'error' }).raw().toBuffer()).equals(reference), `${name} 画面和原图相同`);
    }

    const originals = path.join(tmp, 'originals-22');
    await mkdir(path.join(originals, 's'), { recursive: true });
    for (const [name, data] of Object.entries(samples)) await writeFile(path.join(originals, 's', `${name}.jpg`), data);
    const r = await syncGallery({ root: path.join(tmp, 'repo-22'), originalsDir: originals, settings: SETTINGS });
    assert.deepEqual(r.errors, []);
    assert.equal(r.changes.added.length, 5, '都照常处理');
    const flagged = r.warnings.filter((w) => w.includes('可能有损坏')).map((w) => w.split('：')[0]);
    assert.deepEqual(flagged, ['s/extra-100.jpg'], '只有超过白名单的 100 个多余字节被提醒');
  });

  it('问题 22：白名单只认完整的一条警告；几条警告里有一条不在白名单，照样提醒', () => {
    assert.ok(onlyHarmlessWarnings('VipsJpeg: Invalid SOS parameters for sequential JPEG'));
    assert.ok(onlyHarmlessWarnings('Input buffer has corrupt header: VipsJpeg: Corrupt JPEG data: 3 extraneous bytes before marker 0xdb'));
    assert.ok(!onlyHarmlessWarnings('VipsJpeg: Corrupt JPEG data: 64883 extraneous bytes before marker 0xda'));
    assert.ok(!onlyHarmlessWarnings('VipsJpeg: Corrupt JPEG data: premature end of data segment'));
    assert.ok(!onlyHarmlessWarnings('VipsJpeg: Invalid SOS parameters for sequential JPEG\nVipsJpeg: Corrupt JPEG data: bad Huffman code'));
    assert.ok(!onlyHarmlessWarnings('VipsJpeg: Invalid SOS parameters for sequential JPEG and more'));
    assert.ok(!onlyHarmlessWarnings('pngload: libpng read error'), '认不出来的按可能有损坏算');
    for (const { source } of HARMLESS_WARNINGS) assert.ok(source.length > 10, '每条都写了来源');
  });
});

describe('问题 23：release 结尾的「可能有损坏」提醒', () => {
  it('按有没有发布改写措辞，列出每张照片', () => {
    assert.equal(
      damagedReminder(['a/1.jpg', 'b/2.jpg'], false),
      '! 还没有发布。这 2 张照片可能有损坏，请用 npm run preview 看一下显示是否正常；有花屏或者错位的话，重新导出一份放进来再发布：\n' +
        '  ! a/1.jpg\n  ! b/2.jpg',
    );
    const published = damagedReminder(['a/1.jpg'], true);
    assert.match(published, /^! 已经发布。这 1 张照片可能有损坏，请等网站更新后打开网站看一下显示是否正常；/);
    assert.doesNotMatch(published, /preview/);
  });
});
