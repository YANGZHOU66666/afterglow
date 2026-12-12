// @ts-check
/**
 * 系列名、照片标题只写中文时照样能发布（M5 质检 F 轮问题 1；DESIGN 第 8 节第 7 条，组长 2026-12-12）：npm test
 *
 * 以前英文页的 aria-label、alt 里会嵌进退回中文的系列名，verify 拦下，「更新网站」不发布。
 * 用一份自己准备的样例内容（不用用户的照片）在临时目录里 sync（同步 → 构建 → verify）：
 * - 能发布，verify 全部通过；
 * - 英文页上只给读屏、又标不了 lang 的地方（alt、aria-label、title、读屏播报 data-live*、分享卡片的 image:alt）一个汉字都没有
 *  （样例里没有整句只写中文的图片描述，所以这些地方应该全是英文）；
 * - 退回中文的名字在看得见的地方照旧显示，带 lang；页名（「返回」用、没有标题时的 h1）只有一种语言；
 * - 中文页和系列名写了英文时一字不差。
 * 没有 git 或 npm 的电脑上跳过。
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, it } from 'node:test';
import { copyCode, jpeg, writeConfig } from './helpers.mjs';
import { scanHtml } from '../lib/verify/html.js';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const has = (/** @type {string} */ cmd) => spawnSync(cmd, ['--version'], { encoding: 'utf8' }).status === 0;
const skip = has('git') && has('npm') ? false : '这台电脑没有 git 或 npm';
const HAN = /\p{Script=Han}/u;

/** 上海只写中文名；湾区写了英文。sh2 既没有图片描述也没有标题（退路），sh3 的标题只写中文 @param {unknown} shanghaiTitle */
const sample = (shanghaiTitle) => ({
  version: 1,
  site: { title: 'Sample', languages: ['zh', 'en'] },
  home: {
    hero: [
      { series: 'shanghai', photo: 'sh2' },
      { series: 'bay', photo: 'b1' },
      { series: 'shanghai', photo: 'sh3' },
    ],
    featured: ['b1', 'sh1', 'sh2'],
  },
  series: [
    { id: 'shanghai', title: shanghaiTitle, photos: ['sh1', 'sh2', 'sh3'] },
    { id: 'bay', title: { zh: '湾区', en: 'Bay Area' }, photos: ['b1', 'b2'] },
  ],
  photos: {
    sh1: { title: { zh: '外滩', en: 'The Bund' }, alt: { zh: '夜里的外滩', en: 'The Bund at night' } },
    sh3: { title: '南京路', alt: { zh: '傍晚的南京路', en: 'Nanjing Road at dusk' } },
    b1: { title: { zh: '金门大桥', en: 'Golden Gate' }, alt: { zh: '黄昏的金门大桥', en: 'The Golden Gate Bridge at dusk' } },
    b2: { alt: { zh: '海湾', en: 'The bay' } },
  },
});

describe('系列名、照片标题只写中文：照样发布，英文页上标不了 lang 的读屏文字里没有中文', { skip, timeout: 600_000 }, () => {
  /** @type {string} */ let tmp;
  /** @type {string} */ let repo;
  /** @type {string} */ let originals;
  /** @type {{ status: number | null, output: string }} */ let synced;
  /** 系列名写了英文时构建出来的中文页：相对路径 → 内容 @type {Map<string, string>} */
  const zhPagesNamed = new Map();

  const sync = () => {
    const out = spawnSync('npm', ['run', 'sync'], {
      cwd: repo,
      encoding: 'utf8',
      env: { ...process.env, AFTERGLOW_ORIGINALS: originals, AFTERGLOW_CONFIG: '', npm_config_cache: path.join(tmp, 'npm-cache'), npm_config_update_notifier: 'false' },
    });
    return { status: out.status, output: `${out.stdout}${out.stderr}` };
  };
  /** dist 里的中文页（不在 en/ 下；404 两种语言在一页里，不算） */
  const zhPages = async () => {
    const dist = path.join(repo, 'dist');
    const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html') && !f.startsWith(`en${path.sep}`) && f !== '404.html');
    return new Map(await Promise.all(files.map(async (f) => /** @type {[string, string]} */ ([f, await readFile(path.join(dist, f), 'utf8')]))));
  };
  /** @param {string} rel dist 里的页面 */
  const page = (rel) => readFile(path.join(repo, 'dist', rel), 'utf8');

  before(async () => {
    tmp = await mkdtemp(path.join(os.tmpdir(), 'afterglow-zh-names-'));
    repo = path.join(tmp, 'photos');
    originals = path.join(tmp, 'originals');
    await copyCode(ROOT, repo);
    const colors = { sh1: '#304060', sh2: '#405070', sh3: '#506080', b1: '#a05030', b2: '#b06040' };
    for (const [id, color] of Object.entries(colors)) {
      await mkdir(path.join(originals, id.slice(0, 2)), { recursive: true });
      await writeFile(path.join(originals, id.slice(0, 2), `${id}.jpg`), await jpeg(color, { width: 300, height: 200 }));
    }
    // 先照系列名写了英文的样子发布一次，留下中文页对照；再改成只写中文
    await writeConfig(originals, sample({ zh: '上海 · 夏夜', en: 'Shanghai · Summer Nights' }));
    const named = sync();
    assert.equal(named.status, 0, named.output);
    for (const [f, html] of await zhPages()) zhPagesNamed.set(f, html);
    await writeConfig(originals, sample('上海 · 夏夜'));
    synced = sync();
  });

  after(async () => {
    if (tmp) await rm(tmp, { recursive: true, force: true });
  });

  it('能发布：配置检查只提醒缺英文，构建检查全部通过', () => {
    assert.equal(synced.status, 0, synced.output);
    assert.match(synced.output, /英文还缺 2 处/);
    assert.match(synced.output, /✓ 全部通过/);
  });

  it('英文页上 alt、aria-label、title、读屏播报、分享卡片的 image:alt 里没有一个汉字', async () => {
    const dist = path.join(repo, 'dist', 'en');
    const files = (await readdir(dist, { recursive: true })).filter((f) => f.endsWith('.html'));
    assert.ok(files.length > 10, '前提：英文页都生成了');
    /** @type {string[]} */
    const bad = [];
    for (const f of files) {
      const doc = scanHtml(await readFile(path.join(dist, f), 'utf8'));
      for (const e of doc.elements) {
        for (const [a, v] of Object.entries(e.attrs)) {
          const spoken = ['alt', 'aria-label', 'title'].includes(a) || a.startsWith('data-live');
          const card = e.tag === 'meta' && (e.attrs.property === 'og:image:alt' || e.attrs.name === 'twitter:image:alt') && a === 'content';
          if ((spoken || card) && HAN.test(v)) bad.push(`en/${f}：<${e.tag} ${a}="${v}">`);
        }
      }
    }
    assert.deepEqual(bad, []);
  });

  it('首图：上海那几张写「n of 3」，系列名链接没有 aria-label、用带 lang 的中文名；播报只念有英文的那一段；替代文字的退路是 "Photo 2 in this series"', async () => {
    const html = await page('en/index.html');
    const doc = scanHtml(html);
    const slides = doc.elements.filter((e) => 'data-slide' in e.attrs);
    assert.deepEqual(
      slides.map((e) => [e.attrs['aria-label'], e.attrs['data-live']]),
      [
        ['1 of 3', '1 of 3'],
        ['2 of 3: Bay Area', '2 of 3: Bay Area, Golden Gate'],
        ['3 of 3', '3 of 3'],
      ],
    );
    const links = doc.elements.filter((e) => e.tag === 'a' && e.attrs.class?.split(' ').includes('s'));
    assert.deepEqual(links.map((a) => a.attrs['aria-label']), [undefined, 'Open series: Bay Area', undefined]);
    assert.match(html, /<a class="s" href="\/afterglow\/en\/shanghai\/"[^>]*><span lang="zh-CN"[^>]*>上海 · 夏夜<\/span>/);
    /** 在哪一张首图里（往上找 data-slide） @param {import('../lib/verify/html.js').HtmlElement} e */
    const slideOf = (e) => {
      for (let p = e.parent; p >= 0; p = doc.elements[p].parent) if ('data-slide' in doc.elements[p].attrs) return p;
      return -1;
    };
    const heroImgs = doc.elements.filter((e) => e.tag === 'img' && slideOf(e) >= 0);
    assert.deepEqual(heroImgs.map((e) => [e.attrs.alt, e.attrs.lang]), [
      ['Photo 2 in this series', undefined],
      ['The Golden Gate Bridge at dusk', undefined],
      ['Nanjing Road at dusk', undefined],
    ]);
  });

  it('单张大图页：没有标题、系列名只有中文时 h1、页名、分享卡片的替代文字都是 "Photo 2 in this series"，标签页标题照旧；整个名字是中文的标出名字的 lang', async () => {
    const sh2 = await page('en/p/sh2/index.html');
    assert.match(sh2, /<h1 class="vh">Photo 2 in this series<\/h1>/);
    assert.match(sh2, /<meta property="og:image:alt" content="Photo 2 in this series">/);
    assert.match(sh2, /<meta name="twitter:image:alt" content="Photo 2 in this series">/);
    assert.match(sh2, /<html lang="en" data-page-name="Photo 2 in this series">/);
    assert.match(sh2, /<title>Photo 2 in 上海 · 夏夜 · Sample<\/title>/);
    assert.match(await page('en/p/sh3/index.html'), /<html lang="en" data-page-name="南京路" data-page-name-lang="zh-CN">/);
    assert.match(await page('en/shanghai/index.html'), /<html lang="en" data-page-name="上海 · 夏夜" data-page-name-lang="zh-CN">/);
    assert.match(await page('en/bay/index.html'), /<html lang="en" data-page-name="Bay Area">/);
  });

  it('中文页和系列名写了英文时一字不差', async () => {
    const now = await zhPages();
    assert.deepEqual([...now.keys()].sort(), [...zhPagesNamed.keys()].sort());
    for (const [f, html] of now) assert.ok(html === zhPagesNamed.get(f), `${f} 变了`);
  });
});
