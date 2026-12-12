// @ts-check
/**
 * CI 上的图片缓存（scripts/lib/image-cache.js，ARCHITECTURE.md 5.3，M5）：
 * 键的哪一段跟着什么变；整理缓存只删这次没用到的图。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { imageCacheKey, PRESET_FILES, pruneImageCache } from '../lib/image-cache.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

/** @type {import('../lib/image-cache.js').ImageCacheInput} */
const BASE = {
  os: 'linux-x64',
  sharp: '0.35.6-vips8.18.8',
  astro: '7.4.14',
  imageConfig: undefined,
  files: [
    { name: 'src/assets/photos/01-a.jpg', content: Buffer.from([1, 2, 3]) },
    { name: 'src/assets/photos/02-b.jpg', content: Buffer.from([4, 5, 6]) },
    { name: 'src/model/image-presets.js', content: 'export const IMAGE_PRESETS = {};' },
    { name: 'src/components/Photo.astro', content: '<Picture />' },
  ],
};

/** @param {Partial<import('../lib/image-cache.js').ImageCacheInput>} change */
const keyWith = (change) => imageCacheKey({ ...BASE, ...change });
/** @param {string} name @param {Buffer | string} content */
const replaced = (name, content) => BASE.files.map((f) => (f.name === name ? { name, content } : f));

describe('imageCacheKey：缓存的键', () => {
  const base = imageCacheKey(BASE);

  it('键 = 前一段 + 母版图和档位的指纹；同样的输入同样的键，和文件的先后无关', () => {
    assert.ok(base.key.startsWith(base.prefix) && base.key.length > base.prefix.length);
    assert.match(base.prefix, /^afterglow-images-v\d+-linux-x64-sharp0\.35\.6-vips8\.18\.8-astro7\.4\.14-[0-9a-f]{12}-$/);
    assert.deepEqual(keyWith({ files: [...BASE.files].reverse() }), base);
  });

  it('母版图内容、增删照片、图片档位、Photo.astro 变了：前一段不变（取回最近的一份），后一段变（存一份新的）', () => {
    for (const files of [
      replaced('src/assets/photos/01-a.jpg', Buffer.from([1, 2, 4])),
      BASE.files.filter((f) => f.name !== 'src/assets/photos/02-b.jpg'),
      [...BASE.files, { name: 'src/assets/photos/03-c.jpg', content: Buffer.from([7]) }],
      replaced('src/model/image-presets.js', 'export const IMAGE_PRESETS = { grid: {} };'),
      replaced('src/components/Photo.astro', '<Picture quality={60} />'),
    ]) {
      const k = keyWith({ files });
      assert.equal(k.prefix, base.prefix);
      assert.notEqual(k.key, base.key);
    }
  });

  it('改名也算变了（文件名进指纹）', () => {
    const files = BASE.files.map((f) => (f.name === 'src/assets/photos/02-b.jpg' ? { ...f, name: 'src/assets/photos/02-c.jpg' } : f));
    assert.notEqual(keyWith({ files }).key, base.key);
  });

  it('sharp（含 libvips）、Astro 的版本、astro.config 的图片设置、系统变了：前一段就变，旧缓存一律不用', () => {
    for (const change of [{ sharp: '0.36.0-vips8.19.0' }, { sharp: '0.35.6-vips8.18.9' }, { astro: '7.5.0' }, { imageConfig: { service: { config: { avif: { effort: 6 } } } } }, { os: 'darwin-arm64' }]) {
      const k = keyWith(change);
      assert.notEqual(k.prefix, base.prefix, JSON.stringify(change));
      assert.ok(!k.key.startsWith(base.prefix));
    }
  });
});

describe('键的后一段算哪些文件', () => {
  it('网页图的档位、Photo.astro，还有分享图的做法和底色（M5 F8）；这些文件都在', () => {
    for (const f of ['src/model/image-presets.js', 'src/components/Photo.astro', 'src/build/share-image.js', 'src/styles/tokens.css']) assert.ok(PRESET_FILES.includes(f), f);
    for (const f of PRESET_FILES) assert.ok(existsSync(path.join(ROOT, f)), `${f} 不存在`);
  });
});

describe('pruneImageCache：整理缓存', () => {
  /** @type {string} */
  let tmp;
  after(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('只留 dist/_astro 里有同名文件的图（和它的 .json）；别的删掉', async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-image-cache-'));
    const cache = path.join(tmp, 'cache');
    const assets = path.join(tmp, '_astro');
    await mkdir(cache);
    await mkdir(assets);
    for (const n of ['a.111_x.avif', 'a.111_y.webp', 'shared.css']) await writeFile(path.join(assets, n), n);
    for (const n of ['a.111_x.avif', 'a.111_y.webp', 'a.111_y.webp.json', 'old.000_x.avif', 'old.000_x.avif.json', 'fixture-01-a.9_z.webp']) await writeFile(path.join(cache, n), n);
    const r = await pruneImageCache(cache, assets);
    assert.equal(r.kept, 3);
    assert.deepEqual(r.removed, ['fixture-01-a.9_z.webp', 'old.000_x.avif', 'old.000_x.avif.json']);
    assert.deepEqual((await readdir(cache)).sort(), ['a.111_x.avif', 'a.111_y.webp', 'a.111_y.webp.json']);
    assert.deepEqual((await readdir(assets)).sort(), ['a.111_x.avif', 'a.111_y.webp', 'shared.css'], 'dist 里的不动');
  });
});

describe('scripts/image-cache.mjs', () => {
  it('key：打印 path、prefix、key 三行（给 $GITHUB_OUTPUT），path 是 Astro 的图片缓存', () => {
    const out = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'image-cache.mjs'), 'key'], { cwd: ROOT, encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    const lines = out.stdout.trim().split('\n');
    assert.equal(lines.length, 3, out.stdout);
    const v = Object.fromEntries(lines.map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
    assert.equal(v.path, 'node_modules/.astro/assets');
    assert.ok(v.key.startsWith(v.prefix) && v.prefix.includes(`-${process.platform}-${process.arch}-sharp`), out.stdout);
  });

  it('不认识的命令：说用法，退出码 1', () => {
    for (const args of [[], ['toString']]) {
      const out = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'image-cache.mjs'), ...args], { cwd: ROOT, encoding: 'utf8' });
      assert.equal(out.status, 1);
      assert.match(out.stderr, /用法：node scripts\/image-cache\.mjs key \| prune/);
    }
  });
});
