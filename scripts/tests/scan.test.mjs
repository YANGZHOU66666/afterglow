// @ts-check
/**
 * 扫描原图目录（ARCHITECTURE.md 5.1）：npm test
 * 任意层文件夹、_ 开头的文件夹不读、网址重名（质检问题 6）、不支持的格式（问题 10）、指纹缓存。
 */
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';
import { loadSourceCache } from '../lib/photos/cache.js';
import { scanOriginals } from '../lib/photos/scan.js';
import { jpeg } from './helpers.mjs';

/** @type {string} */ let tmp;
/** @type {string} */ let originals;
/** @param {string} rel @param {string | Buffer} [data] */
const put = async (rel, data = 'x') => {
  await mkdir(path.dirname(path.join(originals, rel)), { recursive: true });
  await writeFile(path.join(originals, rel), data);
};
const scan = async () => scanOriginals(originals, { cache: await loadSourceCache(tmp) });
const errors = (/** @type {Awaited<ReturnType<typeof scan>>} */ r) => r.problems.filter((p) => p.level === 'error').map((p) => p.message);
const warnings = (/** @type {Awaited<ReturnType<typeof scan>>} */ r) => r.problems.filter((p) => p.level === 'warning').map((p) => p.message);

beforeEach(async () => {
  tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-scan-'));
  originals = path.join(tmp, 'originals');
  await mkdir(originals);
});
// 每个测试一个临时文件夹，每个测试结束都删掉（原来只在最后删一次，前面的都留在系统临时目录里，质检 M3 问题 6）
afterEach(async () => {
  if (tmp) await rm(tmp, { recursive: true, force: true });
});

describe('照片放在哪里', () => {
  it('任意层文件夹都读，文件夹没有含义；_ 和 . 开头的文件夹、. 开头的文件不读；配置和其他文件不管', async () => {
    await put('01-a.jpg');
    await put('2025/湾区/02-b.jpg');
    await put('2025/湾区/深一层/03-c.png');
    await put('_模板/04-d.jpg');
    await put('2025/_草稿/06-f.jpg');
    await put('.git/05-e.jpg');
    await put('2025/.DS_Store');
    await put('2025/.隐藏.jpg');
    await put('afterglow.json', '{}');
    await put('notes.txt');
    const r = await scan();
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.files.map((f) => [f.id, f.source]), [
      ['01-a', '01-a.jpg'],
      ['02-b', '2025/湾区/02-b.jpg'],
      ['03-c', '2025/湾区/深一层/03-c.png'],
    ]);
    for (const f of r.files) assert.match(f.hash, /^sha256:[0-9a-f]{64}$/);
  });

  it('_ 开头的文件照常读（佳能、索尼 Adobe RGB 模式的文件名 _MG_1234.JPG、_DSC1234.JPG）', async () => {
    await put('canon/_MG_1234.JPG');
    await put('canon/IMG_1235.JPG');
    await put('sony/_DSC1234.JPG');
    const r = await scan();
    assert.deepEqual(r.problems, []);
    assert.deepEqual(r.files.map((f) => [f.id, f.source]), [
      ['mg-1234', 'canon/_MG_1234.JPG'],
      ['img-1235', 'canon/IMG_1235.JPG'],
      ['dsc1234', 'sony/_DSC1234.JPG'],
    ]);
  });

  it('文件名在不同文件夹里重复也算重名（网址只看文件名）', async () => {
    await put('a/01.jpg');
    await put('b/01.jpg');
    const r = await scan();
    assert.deepEqual(errors(r), ['「a/01.jpg」和「b/01.jpg」文件名一样。照片的网址只看文件名、不看文件夹，所以所有照片的文件名都要不一样。请改一下其中一个的文件名']);
    assert.deepEqual(r.files.map((f) => f.source), ['a/01.jpg'], '先出现的那张照常读');
  });
});

describe('问题 6：网址重名的提示', () => {
  it('中文文件名：说明网址只保留英文和数字，给出改法', async () => {
    await put('s/金门-1.jpg');
    await put('s/海湾-1.jpg');
    const [message, ...rest] = errors(await scan());
    assert.deepEqual(rest, []);
    assert.match(message, /^「s\/.+-1\.jpg」和「s\/.+-1\.jpg」在网址里都会变成「1」：网址只保留文件名里的英文字母和数字（不分大小写），中文和其他符号会被去掉。/);
    assert.match(message, /比如在前面加上编号：「01-.+-1\.jpg」「02-.+-1\.jpg」/);
  });

  it('同一张照片两种格式：直接说留一个', async () => {
    await put('s/01.heic');
    await put('s/01.jpg');
    assert.deepEqual(errors(await scan()), ['「s/01.heic」和「s/01.jpg」是同一张照片的两种格式，留一个就好（另一个移出 originals/）']);
  });

  it('只差大小写或符号', async () => {
    await put('s/DSC_1.jpg');
    await put('s/dsc 1.png');
    assert.match(errors(await scan())[0], /在网址里都会变成「dsc-1」.*（不分大小写），其他符号都会变成连字符/);
  });
});

describe('问题 10：不支持的格式要提示，不能悄悄跳过', () => {
  it('GIF、BMP、PSD、RAW、视频：各一条提示；照片、隐藏文件、其他文件不提示', async () => {
    await put('s/01.jpg');
    await put('s/02.gif');
    await put('s/03.BMP');
    await put('s/04.psd');
    await put('s/05.CR3');
    await put('s/06.mov');
    await put('s/.DS_Store');
    await put('s/.草稿.gif');
    await put('s/notes.txt');
    const r = await scan();
    assert.deepEqual(warnings(r), [
      's/02.gif：不支持 GIF 格式，已跳过。请先导出成 JPEG 再放进来',
      's/03.BMP：不支持 BMP 格式，已跳过。请先导出成 JPEG 再放进来',
      's/04.psd：不支持 PSD 格式，已跳过。请先导出成 JPEG 再放进来',
      's/05.CR3：RAW 格式不能直接处理，已跳过。请先导出成 JPEG 再放进来',
      's/06.mov：这是视频，网站只放照片，已跳过',
    ]);
    assert.deepEqual(r.files.map((f) => f.source), ['s/01.jpg']);
  });
});

describe('指纹缓存', () => {
  it('大小和修改时间没变就不再读原图；内容变了重新算', async () => {
    await put('01.jpg', await jpeg('#a05030', { taken: '2025:08:12 18:30:00' }));
    const first = await scan();
    assert.equal(first.files[0].exif?.takenAt, '2025-08-12T18:30:00', '拍摄时间从照片里读出来');
    const cache = await loadSourceCache(tmp);
    await scanOriginals(originals, { cache });
    await cache.save();

    let reads = 0;
    const counting = await loadSourceCache(tmp);
    const lookup = counting.lookup;
    counting.lookup = (source, st, read) => lookup(source, st, () => ((reads += 1), read()));
    const again = await scanOriginals(originals, { cache: counting });
    assert.equal(reads, 0, '没有重新读原图');
    assert.deepEqual(again.files, first.files);

    await put('01.jpg', await jpeg('#3050a0'));
    const changed = await scanOriginals(originals, { cache: await loadSourceCache(tmp) });
    assert.notEqual(changed.files[0].hash, first.files[0].hash);
    assert.equal(changed.files[0].exif, undefined);
  });

  it('读不了的原图目录：一条错误，不抛异常', async () => {
    const r = await scanOriginals(path.join(tmp, '没有这个目录'), { cache: await loadSourceCache(tmp) });
    assert.equal(errors(r).length, 1);
    assert.match(errors(r)[0], /^读不了原图目录 .*（ENOENT）$/);
  });
});
