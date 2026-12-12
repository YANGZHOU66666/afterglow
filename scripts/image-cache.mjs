#!/usr/bin/env node
// @ts-check
/**
 * 部署流程里的图片缓存（ARCHITECTURE.md 5.3，M5；.github/workflows/deploy.yml 用）：
 *
 *   node scripts/image-cache.mjs key     打印 path=…、prefix=…、key=… 三行，接到 $GITHUB_OUTPUT 后面
 *   node scripts/image-cache.mjs prune   构建以后、存缓存以前：删掉缓存里这次构建没用到的图
 *
 * 键为什么这样定见 scripts/lib/image-cache.js。本机也能跑，看键是什么、缓存里有多少。
 */
import { existsSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { MASTER_DIR } from '../src/model/catalog-schema.js';
import { describeFailure, Halt } from './lib/crash.js';
import { imageCacheKey, pruneImageCache } from './lib/image-cache.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** 除了母版图，决定每张图出哪几档、怎么出的文件。改了它们，键的后一段跟着变 */
export const PRESET_FILES = ['src/model/image-presets.js', 'src/components/Photo.astro'];

/** astro.config 里和图片缓存有关的几项（没写的用 Astro 的默认值） */
async function astroSettings() {
  const { default: config } = await import(pathToFileURL(path.join(ROOT, 'astro.config.mjs')).href);
  const dir = (/** @type {string | URL | undefined} */ value, /** @type {string} */ fallback) => path.resolve(ROOT, value instanceof URL ? fileURLToPath(value) : (value ?? fallback));
  return {
    image: config.image,
    cacheDir: path.join(dir(config.cacheDir, 'node_modules/.astro'), 'assets'),
    assetsDir: path.join(dir(config.outDir, 'dist'), config.build?.assets ?? '_astro'),
  };
}

/** 相对仓库根目录、用 / 分隔的路径（GitHub Actions 里用） @param {string} p */
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');

async function key() {
  const settings = await astroSettings();
  const astro = JSON.parse(await readFile(createRequire(path.join(ROOT, 'package.json')).resolve('astro/package.json'), 'utf8')).version;
  const masters = (await readdir(path.join(ROOT, MASTER_DIR))).filter((n) => !n.startsWith('.')).map((n) => `${MASTER_DIR}/${n}`);
  const files = await Promise.all([...masters, ...PRESET_FILES].map(async (name) => ({ name, content: await readFile(path.join(ROOT, name)) })));
  const { prefix, key: full } = imageCacheKey({
    os: `${process.platform}-${process.arch}`,
    sharp: `${sharp.versions.sharp}-vips${sharp.versions.vips}`,
    astro,
    imageConfig: settings.image,
    files,
  });
  console.log(`path=${rel(settings.cacheDir)}`);
  console.log(`prefix=${prefix}`);
  console.log(`key=${full}`);
}

async function prune() {
  const { cacheDir, assetsDir } = await astroSettings();
  if (!existsSync(assetsDir)) throw new Halt(`没有 ${rel(assetsDir)}，先构建（npm run build）再整理图片缓存`);
  if (!existsSync(cacheDir)) {
    console.log(`图片缓存：${rel(cacheDir)} 不存在，不用整理`);
    return;
  }
  const { kept, removed } = await pruneImageCache(cacheDir, assetsDir);
  console.log(`图片缓存：留下这次用到的 ${kept} 个文件，删掉没用到的 ${removed.length} 个${removed.length ? `（${removed.slice(0, 5).join('、')}${removed.length > 5 ? ' 等' : ''}）` : ''}`);
}

const COMMANDS = { key, prune };
const command = process.argv[2] ?? '';
const run = Object.hasOwn(COMMANDS, command) ? COMMANDS[/** @type {keyof typeof COMMANDS} */ (command)] : undefined;
if (!run) {
  console.error('用法：node scripts/image-cache.mjs key | prune');
  process.exitCode = 1;
} else {
  run().catch((error) => {
    console.error(describeFailure(error));
    process.exitCode = 1;
  });
}
