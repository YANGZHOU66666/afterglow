#!/usr/bin/env node
// @ts-check
/**
 * 构建产物检查：npm run build && npm run verify（ARCHITECTURE.md 第 12 节「verify-dist 加的检查」）
 *
 * 1. 页面：网址表里的每一页都有，没有多出来的；每页的 lang、标题、描述、data-page-name；
 *    有照片格子的页面正好一个单张大图的外壳，格子都去单张大图页；单张大图页正好一个 <main>、一个 h1（M3）；
 *    hreflang 两边互相指向；语言按钮去的是对应的那一页、hreflang 对；两种语言的同一页 data-key 顺序一样；
 *    英文页上没有不带 lang 的中文；标不了 lang 的读屏文字（读屏播报 data-live*、替代文字、分享卡片的 image:alt、
 *    「返回」用的页名）里不夹退回中文的名字（DESIGN 第 8 节第 7 条）；每页最多一张 fetchpriority="high"；#ag-end 在最后、字体预加载。
 *    404：两种语言各一块、noindex、语言按钮原地换块、站点地图里没有它。
 * 2. 网址：所有站内链接和资源都以 /afterglow/ 开头、不用相对路径，并且指向真实存在的文件；跨站链接只允许配置里写的。
 * 3. 隐私：dist/ 和 src/assets/photos/（会进公开仓库）里的每张图片都没有任何元数据；母版图本身不在 dist/ 里（5.3，M3 起）。
 * 4. 预算：每页的脚本、样式、HTML，整站体积（8.6 节）。
 * 5. 统计：输出图片的格式、尺寸和体积。
 *
 * 有问题时退出码为 1，可以放进自动部署流程，挡住有问题的版本。
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { BASE_PATH, SITE_URL } from '../site.config.mjs';
import { CATALOG_FILE, MASTER_DIR, parseCatalog } from '../src/model/catalog-schema.js';
import { DEFAULT_LOCALE, LOCALES } from '../src/i18n/locales.js';
import { createSite, views } from '../src/views/index.js';
import { findMetadata } from './lib/photos/pipeline.js';
import { decodeEntities, isLandmark, nextSibling, scanHtml } from './lib/verify/html.js';
import { checkLanguagePairs } from './lib/verify/languages.js';
import { describeFailure } from './lib/crash.js';
import { cssVar } from '../src/styles/token-value.js';
import { SITE_LIMIT_BYTES, checkSiteSize } from './lib/verify/site-size.js';
import { checkPhotoSizes } from './lib/verify/photo-size.js';
import { checkNoShareTags, checkShareImage, checkShareTags } from './lib/verify/share-card.js';
import { SHARE_DIR, SHARE_NAME, shareImageName, shareRecipeHash } from '../src/build/share-image.js';
import { SHARE_IMAGE } from '../src/model/image-presets.js';
import { SITE_ICONS } from '../src/core/routes.js';
import { VIEW_TRANSITION_OPT_IN } from '../src/styles/view-transition.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const BASE = `${BASE_PATH}/`; // "/afterglow/"
/** 网站的完整网址 "https://yangzhou66666.github.io/afterglow/"（分享卡片的 og:image 写完整网址） */
const SITE_ROOT = new URL(BASE, SITE_URL).href;
/** 分享图做法的指纹（和 HeadMeta.astro、share-images.js 一样，按 src/build/share-image.js 的源码算） */
const SHARE_RECIPE = shareRecipeHash(
  readFileSync(path.join(ROOT, 'src/build/share-image.js'), 'utf8'),
  cssVar(readFileSync(path.join(ROOT, 'src/styles/tokens.css'), 'utf8'), '--bg'),
);
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.avif', '.gif']);
/** 预算（8.6 节）：每页合计，按 dist 里实际的字节算（脚本是构建压缩过的，不算 gzip） */
// 脚本每页 28KB（内联的、页面引用的文件和它们 import 的公共文件都算）：M3 的大图脚本跟首页一起加载，
// 首页实测 26.7KB（组长 2026-12-11 定，ARCHITECTURE 8.6）。M5 起内联脚本也在构建时压缩，首页约 24.7KB
const BUDGET = { script: 28 * 1024, style: 40 * 1024, html: 150 * 1024, site: SITE_LIMIT_BYTES };
/** 切换语言时不要求两边一样的 key：关于页的段落（两种语言段数可以不同，6.5） */
const KEY_EXEMPT = /^about:/;
const THEME_COLOR = cssVar(readFileSync(path.join(ROOT, 'src', 'styles', 'tokens.css'), 'utf8'), '--bg');
const HAN = /\p{Script=Han}/u;

const catalog = parseCatalog(JSON.parse(readFileSync(path.join(ROOT, CATALOG_FILE), 'utf8')));
/**
 * 英文页上可以整句是中文的替代文字：照片的图片描述、标题只写了中文（整句退回中文，一种语言）。
 * 带汉字、又不是这几句的，就是一句英文里夹了退回中文的名字（「Photo 2 in 上海 · 夏夜」），标不了 lang（DESIGN 第 8 节第 7 条）。
 * 直接从发布数据取，不用视图（视图错了也查得出来）
 */
const WHOLE_ZH = new Set(catalog.photos.flatMap((p) => [p.alt, p.title]).flatMap((t) => (t && t.en === undefined ? [t.zh] : [])));
/** 英文页上可以是中文的页名（「返回」用）：只写了中文的系列名、照片标题，整个名字一种语言（任务书第四批「8 的补充」） */
const WHOLE_ZH_NAMES = new Set([...catalog.series.map((s) => s.title), ...catalog.photos.map((p) => p.title)].flatMap((t) => (t && t.en === undefined ? [t.zh] : [])));
const site = createSite(catalog, { basePath: BASE_PATH, resolveImage: () => ({}) });
/** 允许出现的跨站链接：配置里写的 /、/blog/ 这类（docs/INTEGRATION.md 第 4 节），不再写死 */
const CROSS_SITE = new Set(
  [...catalog.links, ...catalog.about.contacts].map((l) => l.url).filter((u) => u.startsWith('/') && !u.startsWith(BASE)).map((u) => u.split(/[?#]/)[0]),
);

/** @type {string[]} */
const problems = [];
/** 不算失败、但要提醒的 @type {string[]} */
const warnings = [];
/** 页面用到的分享图（文件名），查图片时对照：没有页面用的、页面用了却没有的 @type {Map<string, string>} 文件名 → 第一个用它的页面 */
const sharedImages = new Map();

/** @param {string} dir @returns {Promise<string[]>} */
async function walk(dir) {
  if (!existsSync(dir)) return [];
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)).sort();
}

/** @param {number} bytes */
const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;
/** @param {number} bytes */
const mb = (bytes) => `${(bytes / 1024 / 1024).toFixed(2)} MB`;

/** 从 HTML / XML / CSS 里取出所有网址。 @param {string} text @param {string} ext */
function extractUrls(text, ext) {
  /** @type {string[]} */
  const urls = [];
  if (ext === '.html') {
    for (const m of text.matchAll(/\s(?:href|src|poster|action|data-src)\s*=\s*"([^"]*)"/g)) urls.push(m[1]);
    for (const m of text.matchAll(/\ssrcset\s*=\s*"([^"]*)"/g)) {
      for (const part of m[1].split(',')) urls.push(part.trim().split(/\s+/)[0]);
    }
    for (const m of text.matchAll(/<meta[^>]+content\s*=\s*"((?:https?:\/\/|\/)[^"]*)"/g)) urls.push(m[1]);
  }
  if (ext === '.xml') for (const m of text.matchAll(/<loc>([^<]+)<\/loc>/g)) urls.push(m[1]);
  if (ext === '.css' || ext === '.html') {
    // HTML 的 style 属性里引号写成 &quot;：先还原再去掉引号
    for (const m of text.matchAll(/url\(\s*([^)]+?)\s*\)/g)) urls.push(decodeEntities(m[1]).replace(/^['"]|['"]$/g, ''));
  }
  return urls.filter(Boolean);
}

/** 站内网址 → dist 里的文件。 @param {string} pathname */
function distFileFor(pathname) {
  const rel = decodeURIComponent(pathname.slice(BASE.length));
  return path.join(DIST, rel.endsWith('/') || rel === '' ? `${rel}index.html` : rel);
}

/** 页面的 [...path] 参数 → dist 里的文件（相对 dist） @param {string | undefined} p */
const pageFile = (p) => (p ? `${p}/index.html` : 'index.html');

/**
 * 每页的脚本和样式：内联的加上引用的文件。
 * 脚本文件再 import 的公共文件（构建拆出来的 page-memory、modal、swipe……）也要下载，一起算，每个文件只算一次
 * （M3 以前只算了页面上直接写的那几个，首页少算了约 3.5KB）。
 * @param {ReturnType<typeof scanHtml>} doc
 */
function assetBytes(doc) {
  const size = (/** @type {string} */ href) => {
    const file = distFileFor(href.split(/[?#]/)[0]);
    return existsSync(file) ? readFileSync(file).length : 0;
  };
  /** @type {Set<string>} 这一页已经算过的脚本文件（dist 里的路径） */
  const seen = new Set();
  /** 脚本文件和它 import 的文件（相对路径，构建出来的都是 "./xxx.js"）合计多大 @param {string} file */
  const moduleBytes = (file) => {
    if (seen.has(file) || !existsSync(file)) return 0;
    seen.add(file);
    const code = readFileSync(file, 'utf8');
    let n = Buffer.byteLength(code);
    for (const m of code.matchAll(/(?:\bfrom|\bimport)\s*["'](\.{1,2}\/[^"']+\.js)["']/g)) n += moduleBytes(path.resolve(path.dirname(file), m[1]));
    return n;
  };
  let script = 0;
  let style = 0;
  for (const r of doc.raws) {
    if (r.tag === 'script') script += r.attrs.src ? moduleBytes(distFileFor(r.attrs.src.split(/[?#]/)[0])) : Buffer.byteLength(r.content);
    else style += Buffer.byteLength(r.content);
  }
  for (const e of doc.elements) if (e.tag === 'link' && e.attrs.rel === 'stylesheet' && e.attrs.href) style += size(e.attrs.href);
  return { script, style };
}

async function checkPages() {
  const entries = views.allPages(site);
  const expected = new Map(entries.map((e) => [pageFile(e.path), e]));
  const built = (await walk(DIST)).filter((f) => f.endsWith('.html')).map((f) => path.relative(DIST, f).split(path.sep).join('/'));
  for (const f of built) if (!expected.has(f) && f !== '404.html') problems.push(`dist/${f}：网址表里没有这一页（多出来的页面）`);
  /** @type {Map<string, string[]>} 页面网址 → data-key 顺序 */
  const keysByHref = new Map();
  /** @type {import('./lib/verify/languages.js').BuiltPage[]} */
  const builtPages = [];
  let worst = { script: 0, style: 0, html: 0 };
  for (const [file, { view }] of expected) {
    const where = `dist/${file}`;
    const full = path.join(DIST, file);
    if (!existsSync(full)) {
      problems.push(`${where}：网址表里有这一页（${view.canonical}），但没有生成`);
      continue;
    }
    const html = await readFile(full, 'utf8');
    const doc = scanHtml(html);
    const first = (/** @type {string} */ tag) => doc.elements.find((e) => e.tag === tag);
    const htmlLang = first('html')?.attrs.lang;
    const wantLang = LOCALES[view.locale].tag;
    const title = doc.texts.find((t) => t.parent === 'title')?.text.trim();
    if (!title) problems.push(`${where}：没有 <title>`);
    else if (title !== view.title) problems.push(`${where}：<title> 是「${title}」，应该是「${view.title}」`);
    const description = doc.elements.find((e) => e.tag === 'meta' && e.attrs.name === 'description')?.attrs.content;
    if (!description?.trim()) problems.push(`${where}：没有描述（<meta name="description">）`);

    // 分享卡片（DESIGN 3.18，M5）：标签齐全，标题、描述、图、替代文字和视图一样
    const metas = doc.elements.filter((e) => e.tag === 'meta');
    if (!view.ogImage) problems.push(`${where}：没有分享图（视图里没有 ogImage）`);
    else {
      const name = shareImageName(view.ogImage.file, SHARE_RECIPE);
      if (!sharedImages.has(name)) sharedImages.set(name, where);
      const want = { title: view.title, description: view.description, siteName: view.appName, image: `${SITE_ROOT}${SHARE_DIR}/${name}`, alt: view.ogImage.alt };
      for (const p of checkShareTags(metas, want, SITE_ROOT)) problems.push(`${where}：分享卡片：${p}`);
    }
    const pageName = first('html')?.attrs['data-page-name'];
    if (!pageName?.trim()) problems.push(`${where}：<html> 上没有 data-page-name`);
    else if (pageName !== view.pageName) problems.push(`${where}：data-page-name 是「${pageName}」，应该是「${view.pageName}」`);

    // hreflang、语言按钮：先收集，全部读完后只按 HTML 本身和网址规则对照（lib/verify/languages.js）
    builtPages.push({
      where,
      pathname: BASE + file.replace(/index\.html$/, ''),
      htmlLang,
      alternates: doc.elements.filter((e) => e.tag === 'link' && e.attrs.rel === 'alternate' && e.attrs.hreflang).map((e) => [e.attrs.hreflang, e.attrs.href ?? '']),
      switches: doc.elements.filter((e) => 'data-lang-switch' in e.attrs).map((e) => ({ href: e.attrs.href, hreflang: e.attrs.hreflang })),
    });
    checkShell(doc, where, view.appName);
    checkInlineScripts(doc, where);
    checkRows(doc, where);
    checkLightbox(doc, where, view.kind);

    // 系列页：目录里一定有这个系列，带 aria-current="page"（排在前 X 个之外时多列一行，DESIGN 3.2，质检 M1 问题 8）
    if (view.kind === 'series') {
      const self = BASE + file.replace(/index\.html$/, '');
      if (!doc.elements.some((e) => e.tag === 'a' && e.attrs['aria-current'] === 'page' && e.attrs.href === self)) {
        problems.push(`${where}：目录里没有这个系列（带 aria-current="page" 的 ${self}）`);
      }
    }

    // 关于页联系方式的读屏名字（质检 M1 问题 5）：有账号的链接写 aria-label「名称 账号」（视图的 name），没账号的不写
    if (view.kind === 'about') {
      for (const c of view.contacts) {
        const a = doc.elements.find((e) => e.tag === 'a' && e.attrs.href === c.href);
        if (!a) problems.push(`${where}：联系方式「${c.label.text}」的链接 ${c.href} 不在页面上`);
        else if ((a.attrs['aria-label'] ?? '') !== (c.name?.text ?? '') || (c.name && (a.attrs.lang ?? '') !== (c.name.lang ?? ''))) {
          problems.push(`${where}：联系方式「${c.label.text}」的链接 aria-label 是「${a.attrs['aria-label'] ?? '没有'}」，应该是「${c.name?.text ?? '没有'}」${c.name?.lang ? `（lang="${c.name.lang}"）` : ''}`);
        }
      }
    }

    // 英文页上不能有不带 lang 的中文（退回显示的中文都带 lang="zh-CN"）
    if (wantLang.startsWith('en')) {
      const inEnglish = (/** @type {string} */ lang) => lang.toLowerCase().startsWith('en');
      for (const t of doc.texts) {
        if (t.parent !== 'title' && !t.hidden && inEnglish(t.lang) && HAN.test(t.text)) problems.push(`${where}：英文里出现了中文「${t.text.trim().slice(0, 20)}」，退回显示的中文要带 lang="zh-CN"`);
      }
      for (const e of doc.elements) {
        if (e.hidden || !inEnglish(e.lang)) continue;
        for (const a of ['alt', 'aria-label', 'title']) if (e.attrs[a] && HAN.test(e.attrs[a])) problems.push(`${where}：<${e.tag} ${a}="${e.attrs[a].slice(0, 20)}"> 在英文里出现了中文`);
        // 脚本整句搬进读屏播报区的文字（首图轮播的 data-live、大图的 data-live-*）：播报区标不了 lang，没有英文的那一段不念
        for (const [a, v] of Object.entries(e.attrs)) {
          if (a.startsWith('data-live') && HAN.test(v)) problems.push(`${where}：<${e.tag} ${a}="${v.slice(0, 24)}"> 读屏播报在英文里出现了中文（播报区标不了 lang，没有英文的那一段不念）`);
        }
      }
      // 替代文字、分享卡片的 image:alt：带汉字的只能是整句中文的图片描述、标题（上面已经要求 img 带 lang）
      /** @param {string} what @param {string | undefined} v */
      const mixed = (what, v) => {
        if (v && HAN.test(v) && !WHOLE_ZH.has(v)) problems.push(`${where}：${what}「${v.slice(0, 24)}」是一句英文里夹着中文，标不了 lang；没有英文的名字不放进去（DESIGN 第 8 节第 7 条）`);
      };
      for (const e of doc.elements) if (e.tag === 'img' && !e.hidden) mixed('<img alt>', e.attrs.alt);
      for (const m of metas) if (m.attrs.property === 'og:image:alt' || m.attrs.name === 'twitter:image:alt') mixed(`分享卡片的 ${m.attrs.property ?? m.attrs.name}`, m.attrs.content);
      // 「返回」用的页名（下一页的「返回」写进去，没有标题的单张大图页 h1.vh 也是它）：只有一种语言。
      // 有中文的只能是整个只写了中文的系列名、照片标题，并且标出名字的 lang；不能是英文里夹着中文（「Photo 2 in 上海 · 夏夜」）
      const root = first('html')?.attrs ?? {};
      const pageNameText = root['data-page-name'] ?? '';
      const nameLang = root['data-page-name-lang'];
      if (HAN.test(pageNameText) && !WHOLE_ZH_NAMES.has(pageNameText)) {
        problems.push(`${where}：「返回」用的页名「${pageNameText.slice(0, 24)}」是一句英文里夹着中文；没有英文的名字不放进去（DESIGN 第 8 节第 7 条）`);
      } else if (HAN.test(pageNameText) && !/^zh/i.test(nameLang ?? '')) {
        problems.push(`${where}：「返回」用的页名「${pageNameText.slice(0, 24)}」是中文，<html> 上要写 data-page-name-lang（名字自己的 lang）`);
      } else if (nameLang !== undefined && !HAN.test(pageNameText)) {
        problems.push(`${where}：「返回」用的页名「${pageNameText.slice(0, 24)}」没有中文，不该有 data-page-name-lang="${nameLang}"`);
      }
    }

    const priority = doc.elements.filter((e) => e.attrs.fetchpriority === 'high').length;
    if (priority > 1) problems.push(`${where}：有 ${priority} 张 fetchpriority="high"，每页最多一张`);

    keysByHref.set(BASE + file.replace(/index\.html$/, ''), doc.elements.filter((e) => 'data-key' in e.attrs).map((e) => e.attrs['data-key']).filter((k) => !KEY_EXEMPT.test(k)));

    const bytes = { ...assetBytes(doc), html: Buffer.byteLength(html) };
    for (const k of /** @type {const} */ (['script', 'style', 'html'])) {
      worst[k] = Math.max(worst[k], bytes[k]);
      if (bytes[k] > BUDGET[k]) problems.push(`${where}：${{ script: '脚本', style: '样式', html: 'HTML' }[k]} ${kb(bytes[k])}，超过预算 ${kb(BUDGET[k])}`);
    }
  }

  const languages = checkLanguagePairs(builtPages, {
    base: BASE,
    siteUrl: SITE_URL,
    locales: [DEFAULT_LOCALE, ...site.locales.filter((l) => l !== DEFAULT_LOCALE)].filter((l) => site.locales.includes(l)).map((code) => ({ code, ...LOCALES[code] })),
  });
  problems.push(...languages.problems);

  // 两种语言的同一页，data-key 的顺序一样（6.5）。哪两页是同一页按网址规则定，不看视图
  for (const [a, b] of languages.pairs) {
    const mine = keysByHref.get(a);
    const theirs = keysByHref.get(b);
    if (!mine || !theirs) continue;
    const i = mine.findIndex((k, j) => k !== theirs[j]);
    if (i >= 0 || mine.length !== theirs.length) {
      const at = i >= 0 ? i : Math.min(mine.length, theirs.length);
      problems.push(`${a} 和 ${b}：data-key 的顺序不一样（第 ${at + 1} 个：${mine[at] ?? '（没有）'} / ${theirs[at] ?? '（没有）'}）`);
    }
  }
  const pairs = languages.pairs.length;
  console.log(`1. 页面：${expected.size} 页（${site.locales.join('、')}），对照了 ${pairs} 对两种语言的同一页`);
  console.log(`   每页最大：脚本 ${kb(worst.script)}（≤ ${kb(BUDGET.script)}）、样式 ${kb(worst.style)}（≤ ${kb(BUDGET.style)}）、HTML ${kb(worst.html)}（≤ ${kb(BUDGET.html)}）`);
}

/**
 * 每页都要有的外壳（6.5、7.4）：<body> 最后的 #ag-end（切换语言时等它读到再第一次显示）只有一个，
 * 并且是页面里最后一个元素（后面只能有脚本）；字体预加载；theme-color；网站图标三条 link 和主屏幕上的名字（DESIGN 3.17）。
 * @param {ReturnType<typeof scanHtml>} doc @param {string} where @param {string} appName 站名
 */
function checkShell(doc, where, appName) {
  const ends = doc.elements.filter((e) => e.attrs.id === 'ag-end');
  if (ends.length !== 1) problems.push(`${where}：#ag-end 应该正好一个，实际 ${ends.length} 个`);
  else {
    const after = doc.elements.slice(doc.elements.indexOf(ends[0]) + 1).filter((e) => e.tag !== 'script');
    if (after.length) problems.push(`${where}：#ag-end 后面还有 <${after[0].tag}>，它应该在 <body> 的最后`);
  }
  // 切换语言时等整页读完再显示的 link：写在 HTML 里（不由脚本插入），指向 #ag-end
  const expects = doc.elements.filter((e) => e.tag === 'link' && e.attrs.rel === 'expect');
  if (expects.length !== 1) problems.push(`${where}：<link rel="expect"> 应该正好一个，实际 ${expects.length} 个`);
  else if (expects[0].attrs.href !== '#ag-end' || expects[0].attrs.blocking !== 'render') {
    problems.push(`${where}：<link rel="expect"> 应该是 href="#ag-end" blocking="render"，实际 href="${expects[0].attrs.href ?? ''}" blocking="${expects[0].attrs.blocking ?? ''}"`);
  }
  // 地标（质检 M1 问题 6，axe 的 region、html-validate 的 unique-landmark）：看得见的文字都在某个地标里；
  // 同一种地标有好几个时，名字（aria-label、aria-labelledby）要各不相同，读屏才分得开
  const loose = doc.texts.filter((t) => !t.hidden && !t.region && t.parent !== 'title');
  if (loose.length) problems.push(`${where}：有文字不在任何地标里（header、main、footer、nav……）：「${loose[0].text.trim().slice(0, 20)}」${loose.length > 1 ? ` 等 ${loose.length} 处` : ''}`);
  const landmarks = new Map();
  for (const e of doc.elements.filter((x) => isLandmark(x.tag, x.attrs))) {
    const id = `${e.attrs.role ?? e.tag} ${e.attrs['aria-label'] ?? e.attrs['aria-labelledby'] ?? ''}`.trim();
    landmarks.set(id, (landmarks.get(id) ?? 0) + 1);
  }
  for (const [id, n] of landmarks) if (n > 1) problems.push(`${where}：有 ${n} 个一样的地标「${id}」，要各加一个不同的名字（aria-label）`);
  // 带 aria-label 的链接：看得见的文字要包含在 aria-label 里（不分大小写，连续空白算一个），
  // 用语音控制的人说出看到的字才点得到（质检 M1 问题 9，axe 的 label-content-name-mismatch，WCAG 2.5.3）
  const squash = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
  for (const a of doc.elements.filter((e) => e.tag === 'a' && e.attrs['aria-label'] !== undefined && squash(e.text ?? ''))) {
    if (!squash(a.attrs['aria-label']).includes(squash(a.text ?? ''))) {
      problems.push(`${where}：链接看得见的文字「${squash(a.text ?? '')}」不在它的 aria-label「${a.attrs['aria-label']}」里（标签之间要写空白的地方漏了空格？）`);
    }
  }
  // 链接里不能夹着脚本：读屏、textContent 会读到代码（质检 M1 问题 4，Astro 把组件的脚本放在第一次用到组件的地方）
  const scriptInLink = doc.elements.filter((e) => e.tag === 'script' && e.link).length;
  if (scriptInLink) problems.push(`${where}：有 ${scriptInLink} 段 <script> 在 <a> 里面。组件的 <script> 会落在第一次用到它的地方，要从布局引入（见 Photo.astro）`);
  // 跨页过渡的开关（质检 M1 问题 1）：内联在 <head> 里，在任何外部样式之前；外部样式晚到时浏览器就放弃过渡
  const styleEls = doc.elements.filter((e) => e.tag === 'style');
  const optIns = doc.raws
    .filter((r) => r.tag === 'style')
    .map((r, k) => ({ content: r.content.trim(), at: doc.elements.indexOf(styleEls[k]) }))
    .filter((r) => r.content.includes('@view-transition'));
  const firstSheet = doc.elements.findIndex((e) => e.tag === 'link' && /(^|\s)stylesheet(\s|$)/.test(e.attrs.rel ?? ''));
  const body = doc.elements.findIndex((e) => e.tag === 'body');
  if (optIns.length !== 1 || optIns[0].content !== VIEW_TRANSITION_OPT_IN) {
    problems.push(`${where}：<head> 里应该正好有一段内联样式 <style>${VIEW_TRANSITION_OPT_IN}</style>（跨页过渡的开关），实际 ${optIns.length} 段${optIns.length ? `：${optIns.map((o) => o.content.slice(0, 60)).join('、')}` : ''}`);
  } else if ((body >= 0 && optIns[0].at > body) || (firstSheet >= 0 && optIns[0].at > firstSheet)) {
    problems.push(`${where}：跨页过渡的开关要在 <head> 里、所有外部样式之前，不然外部样式晚到时浏览器会放弃过渡`);
  }
  const fonts = doc.elements.filter((e) => e.tag === 'link' && e.attrs.rel === 'preload' && e.attrs.as === 'font');
  if (fonts.length === 0) problems.push(`${where}：没有预加载字体`);
  for (const f of fonts) if (!('crossorigin' in f.attrs)) problems.push(`${where}：预加载字体 ${f.attrs.href} 要带 crossorigin，不然会下载两次`);
  // 地址栏、状态栏的颜色 = 页面底色 --bg（DESIGN 2.1）
  const theme = doc.elements.filter((e) => e.tag === 'meta' && e.attrs.name === 'theme-color').map((e) => e.attrs.content);
  if (theme.length !== 1 || theme[0] !== THEME_COLOR) problems.push(`${where}：<meta name="theme-color"> 应该正好一个、写 ${THEME_COLOR}（tokens.css 的 --bg），实际是 ${theme.join('、') || '没有'}`);
  // 网站图标（DESIGN 3.17）：正好这三条、这个顺序，地址在 /afterglow/ 下面，文件在 dist 里；主屏幕上的名字是站名
  const icons = doc.elements.filter((e) => e.tag === 'link' && /(^|\s)(icon|apple-touch-icon)(\s|$)/.test(e.attrs.rel ?? ''));
  const show = (/** @type {Record<string, string | undefined>} */ a) => ['rel', 'href', 'sizes', 'type'].filter((k) => a[k] !== undefined).map((k) => `${k}="${a[k]}"`).join(' ');
  const want = SITE_ICONS.map((i) => show({ rel: i.rel, href: BASE + i.file, sizes: i.sizes, type: i.type }));
  const got = icons.map((e) => show(e.attrs));
  if (got.join('\n') !== want.join('\n')) {
    problems.push(`${where}：图标的 <link> 应该是这 ${want.length} 条、这个顺序：${want.map((w) => `<link ${w}>`).join(' ')}；实际是 ${got.map((g) => `<link ${g}>`).join(' ') || '没有'}`);
  }
  const appTitle = doc.elements.filter((e) => e.tag === 'meta' && e.attrs.name === 'apple-mobile-web-app-title').map((e) => e.attrs.content);
  if (appTitle.length !== 1 || appTitle[0] !== appName) problems.push(`${where}：<meta name="apple-mobile-web-app-title"> 应该正好一个、写站名「${appName}」，实际是 ${appTitle.join('、') || '没有'}`);
}

/**
 * 内联脚本都压缩过（8.6，M5）：等高行、首页、切换语言到达、404 这几段由 InlineScript.astro 在构建时压缩，压缩后没有换行。
 * 有换行说明有一段没经过它（例如直接写了 <script is:inline set:html>），脚本预算会白白多出注释、缩进。
 * @param {ReturnType<typeof scanHtml>} doc @param {string} where
 */
function checkInlineScripts(doc, where) {
  const raw = doc.raws.filter((r) => r.tag === 'script' && !r.attrs.src && r.content.trim().includes('\n'));
  for (const r of raw) problems.push(`${where}：有一段内联脚本没压缩过（开头是「${r.content.trim().slice(0, 40)}」）。内联脚本请用 src/components/InlineScript.astro 放进页面，构建时会压缩`);
}

/** 等高行容器后面紧跟的那一行调用（JustifiedRows.astro） */
const ROWS_CALL = 'self.__agRows&&__agRows(document.currentScript.previousElementSibling)';

/**
 * 等高行（8.3）：用到等高行的页面，<head> 里正好一段等高行脚本；没用到的页面没有。
 * 每个 [data-rows] 容器后面紧跟那一行调用，里面每一格都带 data-cell、宽高比 --r。
 * @param {ReturnType<typeof scanHtml>} doc @param {string} where
 */
function checkRows(doc, where) {
  const containers = doc.elements.flatMap((e, i) => ('data-rows' in e.attrs ? [i] : []));
  const runtimes = doc.elements.filter((e) => e.tag === 'script' && e.content?.includes('installRows('));
  const head = doc.elements.findIndex((e) => e.tag === 'head');
  if (containers.length && runtimes.length !== 1) problems.push(`${where}：有等高行，等高行脚本应该正好一段，实际 ${runtimes.length} 段`);
  if (!containers.length && runtimes.length) problems.push(`${where}：没有等高行，却放了等高行脚本`);
  if (runtimes.some((r) => r.parent !== head)) problems.push(`${where}：等高行脚本应该在 <head> 里`);
  containers.forEach((index, n) => {
    const next = nextSibling(doc.elements, index);
    if (next?.tag !== 'script' || next.content?.trim() !== ROWS_CALL) problems.push(`${where}：第 ${n + 1} 个等高行容器后面没有紧跟那一行调用（${ROWS_CALL}）`);
    const cells = doc.elements.filter((e) => e.parent === index);
    if (!cells.length) problems.push(`${where}：第 ${n + 1} 个等高行是空的`);
    const bad = cells.filter((e) => !('data-cell' in e.attrs) || !/--r:\s*[\d.]+/.test(e.attrs.style ?? ''));
    if (bad.length) problems.push(`${where}：第 ${n + 1} 个等高行里有 ${bad.length} 格没有 data-cell 或宽高比 --r`);
  });
}

/**
 * 单张大图（M3，8.2、6.2）：
 * - 有照片格子的页面（首页、系列页、全部照片），格子都在某个 [data-lightbox] 范围里，页面上正好一个外壳 [data-lb]；没有格子的页面没有外壳。
 * - 格子都链接到单张大图页 /…/p/<照片 id>/（没有脚本时点了去那里；链接本身在不在由第 2 项查）。
 * - 单张大图页：正好一个 [data-photo-page]，它就是 <main>；正好一个 h1。
 * @param {ReturnType<typeof scanHtml>} doc @param {string} where @param {string} kind 页面种类
 */
function checkLightbox(doc, where, kind) {
  const inScope = (/** @type {number} */ i) => {
    for (let p = doc.elements[i]?.parent; p !== undefined && p >= 0; p = doc.elements[p]?.parent) if ('data-lightbox' in doc.elements[p].attrs) return true;
    return false;
  };
  const cells = doc.elements.flatMap((e, i) => (e.tag === 'a' && 'data-cell' in e.attrs ? [i] : []));
  const shells = doc.elements.filter((e) => 'data-lb' in e.attrs).length;
  if (cells.length && shells !== 1) problems.push(`${where}：有照片格子，单张大图的外壳 [data-lb] 应该正好一个，实际 ${shells} 个`);
  if (!cells.length && shells) problems.push(`${where}：没有照片格子，却放了单张大图的外壳`);
  const outside = cells.filter((i) => !inScope(i)).length;
  if (outside) problems.push(`${where}：有 ${outside} 格不在任何 [data-lightbox] 范围里，点了打不开大图`);
  const notPhoto = cells.filter((i) => !/\/p\/[^/]+\/$/.test(doc.elements[i].attrs.href ?? '')).length;
  if (notPhoto) problems.push(`${where}：有 ${notPhoto} 格不是链接到单张大图页（…/p/<照片 id>/）`);
  if (kind === 'photo') {
    const pages = doc.elements.filter((e) => 'data-photo-page' in e.attrs);
    if (pages.length !== 1 || pages[0].tag !== 'main') problems.push(`${where}：单张大图页应该正好一个 <main data-photo-page>`);
    const h1 = doc.elements.filter((e) => e.tag === 'h1').length;
    if (h1 !== 1) problems.push(`${where}：单张大图页应该正好一个 h1，实际 ${h1} 个`);
  }
}

/** 跨页过渡的开关只在每页内联的那一段里：构建出来的样式文件里不能再有一份（晚到的那份不管用，还会让人以为改那里就行） */
function checkTransitionCss() {
  const dir = path.join(DIST, '_astro');
  const files = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.css')) : [];
  for (const f of files) {
    if (readFileSync(path.join(dir, f), 'utf8').includes('@view-transition')) {
      problems.push(`dist/_astro/${f}：样式文件里有 @view-transition。这个开关只写在 src/styles/view-transition.js，由每页 <head> 内联`);
    }
  }
}

/** 网站图标的文件（DESIGN 3.17）：每页都引用，dist 里要有、不能是空的 */
function checkIconFiles() {
  for (const i of SITE_ICONS) {
    const f = path.join(DIST, i.file);
    if (!existsSync(f) || statSync(f).size === 0) problems.push(`dist/${i.file}：网站图标不在（每页都引用它，public/ 里应该有）`);
  }
}

/**
 * 404（6.4，DESIGN 3.14）：一个 404.html，每种语言一块（各带 lang、标题），不收录，
 * 语言按钮原地换块（没有脚本时去另一种语言的首页），站点地图里没有它。
 */
async function checkNotFound() {
  const where = 'dist/404.html';
  const file = path.join(DIST, '404.html');
  if (!existsSync(file)) {
    problems.push(`${where}：没有生成 404 页`);
    return;
  }
  const doc = scanHtml(await readFile(file, 'utf8'));
  const view = views.notFound(site);
  const robots = doc.elements.find((e) => e.tag === 'meta' && e.attrs.name === 'robots')?.attrs.content;
  if (robots !== 'noindex') problems.push(`${where}：要有 <meta name="robots" content="noindex">`);
  const title = doc.texts.find((t) => t.parent === 'title')?.text.trim();
  if (title !== view.variants[0].documentTitle) problems.push(`${where}：<title> 是「${title}」，应该是「${view.variants[0].documentTitle}」`);
  for (const v of view.variants) {
    const head = doc.elements.find((e) => 'data-nf-title' in e.attrs && e.attrs.lang === v.htmlLang);
    if (!head) problems.push(`${where}：没有 ${v.htmlLang} 的那一块（data-nf-block、data-nf-title）`);
    else if (head.attrs['data-nf-title'] !== v.documentTitle) problems.push(`${where}：${v.htmlLang} 那一块的标题是「${head.attrs['data-nf-title']}」，应该是「${v.documentTitle}」`);
    if (v.langSwitch) {
      const sw = doc.elements.find((e) => 'data-nf-swap' in e.attrs && e.lang === v.htmlLang);
      if (!sw) problems.push(`${where}：${v.htmlLang} 那一块没有语言按钮（data-nf-swap）`);
      else if (sw.attrs.href !== v.langSwitch.href || sw.attrs.hreflang !== v.langSwitch.hreflang) {
        problems.push(`${where}：${v.htmlLang} 那一块的语言按钮应该去 ${v.langSwitch.href}（hreflang="${v.langSwitch.hreflang}"）`);
      }
    }
    const ids = doc.elements.filter((e) => e.attrs.id === `menu${v.idSuffix}`);
    if (ids.length !== 1) problems.push(`${where}：#menu${v.idSuffix} 应该正好一个，实际 ${ids.length} 个`);
  }
  if (doc.elements.some((e) => 'data-lang-switch' in e.attrs)) problems.push(`${where}：404 的语言按钮不跳转，不能带 data-lang-switch`);
  checkShell(doc, where, view.variants[0].appName);
  checkInlineScripts(doc, where);
  for (const p of checkNoShareTags(doc.elements.filter((e) => e.tag === 'meta'))) problems.push(`${where}：${p}（404 不加分享卡片，DESIGN 3.18）`);
  const sitemaps = (await walk(DIST)).filter((f) => /sitemap.*\.xml$/.test(f));
  for (const f of sitemaps) if ((await readFile(f, 'utf8')).includes('404')) problems.push(`${path.relative(ROOT, f)}：站点地图里不能有 404 页`);
  console.log(`   404：${view.variants.map((v) => v.htmlLang).join('、')} 各一块`);
}

async function checkUrls() {
  const files = (await walk(DIST)).filter((f) => ['.html', '.xml', '.css'].includes(path.extname(f)));
  const site = new URL(SITE_URL);
  let checked = 0;
  for (const file of files) {
    const where = path.relative(ROOT, file);
    const text = await readFile(file, 'utf8');
    for (const url of extractUrls(text, path.extname(file))) {
      if (/^(data:|mailto:|tel:|javascript:|#)/.test(url)) continue;
      let pathname;
      if (/^https?:\/\//.test(url)) {
        const u = new URL(url);
        if (u.origin !== site.origin) continue; // 外部网站
        pathname = u.pathname;
      } else if (url.startsWith('//')) {
        continue;
      } else if (url.startsWith('/')) {
        pathname = url.split(/[?#]/)[0];
      } else {
        problems.push(`${where}：用了相对路径 ${url}，应该用以 ${BASE} 开头的路径`);
        continue;
      }
      checked += 1;
      if (CROSS_SITE.has(pathname)) continue;
      if (!pathname.startsWith(BASE)) {
        problems.push(`${where}：${url} 没有 ${BASE} 前缀`);
        continue;
      }
      if (!existsSync(distFileFor(pathname))) problems.push(`${where}：${url} 指向的文件不存在`);
    }
  }
  console.log(`2. 网址：检查了 ${files.length} 个文件里的 ${checked} 个站内网址；允许的跨站链接：${[...CROSS_SITE].join('、') || '（没有）'}`);
}

/** @param {Buffer} buffer */
function rawMarkers(buffer) {
  /** @type {string[]} */
  const found = [];
  if (buffer.includes(Buffer.from('Exif\0\0'))) found.push('Exif 段');
  if (buffer.includes(Buffer.from('http://ns.adobe.com/xap/1.0/'))) found.push('XMP 段');
  if (buffer.includes(Buffer.from('<x:xmpmeta'))) found.push('XMP 内容');
  return found;
}

/**
 * @param {Buffer} buffer
 * @param {string} label
 */
async function checkImageMetadata(buffer, label) {
  const found = [...(await findMetadata(buffer)), ...rawMarkers(buffer)];
  try {
    const gps = await exifr.gps(buffer);
    if (gps) found.push(`GPS ${gps.latitude},${gps.longitude}`);
  } catch {
    // exifr 不认识的格式（例如 WebP），由上面的 sharp 和字节扫描负责
  }
  if (found.length) problems.push(`${label}：发现元数据 ${[...new Set(found)].join('、')}`);
  return found.length === 0;
}

async function checkImages() {
  /** @type {Map<string, { count: number, bytes: number, widths: number[] }>} */
  const stats = new Map();
  /** 按宽度合计（整站太大时说明哪几档最占地方） @type {Map<number, number>} */
  const bytesByWidth = new Map();
  /** 每个输出图片：文件名、宽度、格式、多大（按照片合计用） @type {{ name: string, width: number, format: string, bytes: number }[]} */
  const outputs = [];
  /** 分享图（DESIGN 3.18）：另外查，不算进按宽度合计和每张照片的预算 @type {{ name: string, bytes: number }[]} */
  const shares = [];
  let clean = 0;
  let total = 0;

  const distImages = (await walk(DIST)).filter((f) => IMAGE_EXT.has(path.extname(f).toLowerCase()));
  for (const file of distImages) {
    const buffer = await readFile(file);
    total += 1;
    if (await checkImageMetadata(buffer, path.relative(ROOT, file))) clean += 1;
    const meta = await sharp(buffer).metadata();
    const width = meta.width ?? 0;
    // sharp 把 AVIF 报成 heif，用编码方式区分
    const format = meta.format === 'heif' && meta.compression === 'av1' ? 'avif' : (meta.format ?? 'unknown');
    const name = path.basename(file);
    const s = stats.get(format) ?? { count: 0, bytes: 0, widths: [] };
    s.count += 1;
    s.bytes += buffer.length;
    s.widths.push(width);
    stats.set(format, s);
    if (SHARE_NAME.test(name)) {
      for (const p of checkShareImage({ name, bytes: buffer.length, width, height: meta.height ?? 0, format })) problems.push(`${path.relative(ROOT, file)}：${p}`);
      if (path.relative(DIST, file).split(path.sep).join('/') !== `${SHARE_DIR}/${name}`) problems.push(`${path.relative(ROOT, file)}：分享图应该在 dist/${SHARE_DIR}/ 里`);
      else if (!sharedImages.has(name)) problems.push(`${path.relative(ROOT, file)}：没有页面用这张分享图（多出来的；母版图文件夹里有不在网站上的照片？）`);
      shares.push({ name, bytes: buffer.length });
      continue;
    }
    bytesByWidth.set(width, (bytesByWidth.get(width) ?? 0) + buffer.length);
    outputs.push({ name, width, format, bytes: buffer.length });
  }
  for (const [name, where] of sharedImages) {
    if (!shares.some((s) => s.name === name)) problems.push(`${where}：分享图 ${SHARE_DIR}/${name} 不在 dist/ 里（构建以后由 src/build/share-images.js 出图，看构建的输出有没有「分享图」那一行）`);
  }

  // HTML 里内嵌的占位图
  let inline = 0;
  for (const file of (await walk(DIST)).filter((f) => f.endsWith('.html'))) {
    const html = await readFile(file, 'utf8');
    for (const m of html.matchAll(/data:image\/[a-z]+;base64,([A-Za-z0-9+/=]+)/g)) {
      inline += 1;
      total += 1;
      if (await checkImageMetadata(Buffer.from(m[1], 'base64'), `${path.relative(ROOT, file)} 里的内嵌图`)) clean += 1;
    }
  }

  // 母版图会进公开仓库，也必须干净
  const masters = (await walk(path.join(ROOT, MASTER_DIR))).filter((f) =>
    IMAGE_EXT.has(path.extname(f).toLowerCase()),
  );
  // 母版图本身不进 dist/（M3 起格子去单张大图页，没有地方再用它的网址，5.3）：Astro 会把它输出成「同名.hash.同扩展名」
  const distNames = distImages.map((f) => path.basename(f));
  for (const file of masters) {
    const ext = path.extname(file);
    const stem = path.basename(file, ext);
    const copy = distNames.find((n) => n.startsWith(`${stem}.`) && n.endsWith(ext) && n.split('.').length === stem.split('.').length + 2 && !SHARE_NAME.test(n));
    if (copy) problems.push(`dist/_astro/${copy}：母版图 ${path.basename(file)} 本身进了 dist/（不该再用它的网址，5.3）`);
  }
  let masterBytes = 0;
  for (const file of masters) {
    const buffer = await readFile(file);
    masterBytes += buffer.length;
    total += 1;
    if (await checkImageMetadata(buffer, path.relative(ROOT, file))) clean += 1;
  }

  console.log(
    `3. 元数据：检查了 ${total} 张图（dist ${distImages.length} 张 + 内嵌占位图 ${inline} 张 + 母版图 ${masters.length} 张），${clean} 张没有任何元数据`,
  );

  let distBytes = 0;
  for (const f of await walk(DIST)) distBytes += (await stat(f)).size;
  const size = checkSiteSize(distBytes, bytesByWidth);
  if (size.level === 'error') problems.push(size.message);
  if (size.level === 'warning') warnings.push(size.message);
  console.log(`4. 整站：dist/ 共 ${mb(distBytes)}（≤ ${mb(BUDGET.site)}）；母版图 ${masters.length} 张共 ${mb(masterBytes)}（进仓库）`);

  // 每张照片的体积预算（M5）：母版图「照片id.指纹.jpg」出的网页图都叫「照片id.指纹.…」，按它归到每张照片
  /** @type {Map<string, { width: number, format: string, bytes: number }[]>} */
  const photos = new Map();
  for (const file of masters) {
    const stem = path.basename(file, path.extname(file));
    const files = outputs.filter((o) => o.name.startsWith(`${stem}.`));
    if (files.length) photos.set(stem.split('.')[0], files);
  }
  const photoSize = checkPhotoSizes(photos, distBytes, BUDGET.site);
  problems.push(...photoSize.errors);
  warnings.push(...photoSize.warnings);
  console.log(`   每张照片（所有档位、两种格式）：${photoSize.summary}`);
  if (shares.length) {
    const largest = shares.reduce((a, b) => (b.bytes > a.bytes ? b : a));
    const sum = shares.reduce((a, b) => a + b.bytes, 0);
    console.log(
      `   分享图：${shares.length} 张，共 ${mb(sum)}，平均 ${kb(sum / shares.length)}，最大 ${kb(largest.bytes)}（${largest.name.split('.')[0]}）；` +
        `每张 ${SHARE_IMAGE.width}×${SHARE_IMAGE.height} JPEG、≤ ${kb(SHARE_IMAGE.maxBytes)}，不算进上面每张照片的预算`,
    );
  }

  console.log('5. 输出图片统计（dist）：');
  console.log('   格式   数量   总体积      平均     宽度');
  let allBytes = 0;
  let allCount = 0;
  for (const [format, s] of [...stats].sort()) {
    allBytes += s.bytes;
    allCount += s.count;
    const widths = [...new Set(s.widths)].sort((a, b) => a - b).join('/');
    console.log(
      `   ${format.padEnd(6)} ${String(s.count).padStart(4)}   ${mb(s.bytes).padStart(9)}   ${kb(s.bytes / s.count).padStart(6)}   ${widths}`,
    );
  }
  console.log(`   合计   ${String(allCount).padStart(4)}   ${mb(allBytes).padStart(9)}`);

}

async function main() {
  if (!existsSync(DIST)) {
    console.error('没有 dist/，先运行 npm run build');
    process.exit(1);
  }
  await checkPages();
  await checkNotFound();
  checkIconFiles();
  checkTransitionCss();
  await checkUrls();
  await checkImages();
  if (warnings.length) console.log(`\n${warnings.map((w) => `! ${w}`).join('\n')}`);
  if (problems.length) {
    console.error(`\n✗ 发现 ${problems.length} 个问题：\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log('\n✓ 全部通过');
  }
}

main().catch((error) => {
  console.error(`\n${describeFailure(error)}`);
  process.exitCode = 1;
});
