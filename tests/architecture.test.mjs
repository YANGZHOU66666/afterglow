// @ts-check
/**
 * 架构规则的自动检查（ARCHITECTURE.md 0.3）：依赖方向、单一来源、要内联的文件、data- 属性两边一致。
 * 规则只看文件里真正的 import（去掉注释后），JSDoc 里的 import('…') 类型引用不算。
 */
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ASSET_DIRS, SITE_ICONS } from '../src/core/routes.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const rel = (/** @type {string} */ p) => path.relative(ROOT, p).split(path.sep).join('/');

/** @param {string} dir @returns {string[]} 相对仓库根目录的路径 */
function walk(dir) {
  const abs = path.join(ROOT, dir);
  if (!existsSync(abs)) return [];
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(abs)) {
    const p = path.join(abs, name);
    if (statSync(p).isDirectory()) out.push(...walk(rel(p)));
    else out.push(rel(p));
  }
  return out;
}

/** 去掉注释（块注释、行注释），保留字符串里的 // */
function stripComments(/** @type {string} */ text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
}

/** 文件里真正 import 的东西 */
function importsOf(/** @type {string} */ file) {
  return [...new Set(importsWithKind(file).map((i) => i.spec))];
}

/**
 * 文件里的 import，标出哪些只引用类型（import type …：编译后整句删掉，运行时不依赖）。
 * @param {string} file
 * @returns {{ spec: string, typeOnly: boolean }[]}
 */
function importsWithKind(file) {
  const text = stripComments(readFileSync(path.join(ROOT, file), 'utf8'));
  /** @type {{ spec: string, typeOnly: boolean }[]} */
  const out = [];
  for (const m of text.matchAll(/(?:^|[\s;{}])import\s+(type\s+)?(?:[\w*{}\s,$]+?\s+from\s+)?['"]([^'"]+)['"]/g)) out.push({ spec: m[2], typeOnly: Boolean(m[1]) });
  for (const re of [/(?:^|[\s;{}])export\s+[\w*{}\s,$]*?\s+from\s+['"]([^'"]+)['"]/g, /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g]) {
    for (const m of text.matchAll(re)) out.push({ spec: m[1], typeOnly: false });
  }
  return out;
}

/** import 的目标归到哪一类 */
function targetOf(/** @type {string} */ from, /** @type {string} */ spec) {
  const clean = spec.replace(/\?.*$/, '');
  if (clean.startsWith('.')) {
    const p = rel(path.resolve(path.dirname(path.join(ROOT, from)), clean));
    if (p === 'site.config.mjs') return 'site.config';
    if (p === 'src/i18n/locales.js') return 'src/i18n/locales';
    if (p === 'src/views/site.js') return 'src/views/site';
    if (p.startsWith('src/client/lib/')) return 'src/client/lib';
    const m = p.match(/^(src\/[^/]+|scripts\/lib)\//);
    return m ? m[1] : p;
  }
  if (clean.startsWith('node:')) return 'node';
  if (clean === 'astro/zod') return 'zod';
  if (clean === 'astro' || clean.startsWith('astro:') || clean.startsWith('astro/')) return 'astro';
  return `pkg:${clean.split('/')[0]}`;
}

/** 每个目录可以引用什么（0.3 节的表）。'同目录' 自动允许。 */
const ALLOWED = {
  'src/core': [],
  'src/i18n': [],
  'src/model': ['src/core', 'src/i18n/locales', 'zod'],
  'src/views': ['src/core', 'src/model', 'src/i18n', 'src/i18n/locales', 'src/views/site'],
  'src/data': ['src/model', 'src/views/site', 'site.config', 'src/content'],
  'src/pages': ['src/data', 'src/views', 'src/views/site', 'src/templates', 'src/layouts', 'astro'],
  'src/templates': ['src/model', 'src/components', 'src/layouts', 'src/styles', 'src/client', 'src/client/lib', 'astro'],
  'src/layouts': ['src/model', 'src/components', 'src/styles', 'src/client', 'src/client/lib', 'astro'],
  'src/components': ['src/model', 'src/components', 'src/styles', 'src/client', 'src/client/lib', 'src/core', 'src/build', 'astro'],
  // 构建时才运行的工具（M5）：内联脚本压缩（vite，astro 自带）；分享图（sharp，按 image-presets 的 SHARE_IMAGE、
  // 母版图文件夹、tokens.css 的底色）。组件的 frontmatter 和 astro.config 的集成用，不进浏览器
  'src/build': ['pkg:vite', 'pkg:sharp', 'node', 'src/model', 'src/styles'],
  'src/client': ['src/core', 'src/client/lib'],
  'src/client/lib': ['src/core'],
  'scripts/lib': ['src/core', 'src/model', 'src/i18n/locales', 'node', 'pkg:sharp', 'pkg:exifr', 'zod', 'site.config'],
};

function areaOf(/** @type {string} */ file) {
  if (file.startsWith('src/client/lib/')) return 'src/client/lib';
  const m = file.match(/^(src\/[^/]+|scripts\/lib)\//);
  return m ? m[1] : undefined;
}

/**
 * 布局、模板、组件可以「只引用类型」地引用视图（import type，编译后整句删掉）：
 * props 的形状由视图定义，组件拿来做类型检查，运行时仍然只接收 props。
 */
const TYPE_ONLY = { areas: new Set(['src/layouts', 'src/templates', 'src/components']), targets: new Set(['src/views', 'src/views/site']) };

const SOURCE = [...walk('src'), ...walk('scripts/lib')].filter((f) => /\.(m?js|ts|astro)$/.test(f) && !f.endsWith('.d.ts'));

describe('依赖方向（0.3 节）', () => {
  it('每个文件只引用它那一层允许的东西', () => {
    const bad = [];
    for (const file of SOURCE) {
      const area = areaOf(file);
      if (!area || !(area in ALLOWED)) continue;
      const allowed = new Set([area, ...ALLOWED[/** @type {keyof typeof ALLOWED} */ (area)]]);
      if (area === 'src/i18n') allowed.add('src/i18n/locales');
      if (area === 'src/views') allowed.add('src/views/site');
      for (const { spec, typeOnly } of importsWithKind(file)) {
        const t = targetOf(file, spec);
        if (typeOnly && TYPE_ONLY.areas.has(area) && TYPE_ONLY.targets.has(t)) continue;
        // 浏览器行为不能引用别的行为：同在 src/client 下的也不行。
        // 要内联的文件（INLINE）不是行为，可以引用：例如 carousel.js 和首页的内联调用共用 carousel-dom.js（6.5 节）
        const inline = spec.startsWith('.') && INLINE.includes(rel(path.resolve(path.dirname(path.join(ROOT, file)), spec.replace(/\?.*$/, ''))));
        if (area === 'src/client' && t === 'src/client' && !inline) { bad.push(`${file} → ${spec}（行为之间不能互相引用）`); continue; }
        if (!allowed.has(t)) bad.push(`${file} → ${spec}（${t}）`);
      }
    }
    assert.deepEqual(bad, []);
  });

  it('只有 src/data 能读 catalog.json', () => {
    const bad = SOURCE.filter((f) => !f.startsWith('src/data/') && importsOf(f).some((s) => /catalog\.json/.test(s)));
    assert.deepEqual(bad, []);
  });
});

describe('同一件事只写一次（0.2 节）', () => {
  const CODE = [...walk('src'), ...walk('scripts')].filter((f) => /\.(m?js|ts|astro|css)$/.test(f) && !f.startsWith('scripts/tests/') && !f.endsWith('.d.ts'));

  it("'/afterglow' 只出现在 site.config.mjs", () => {
    const bad = CODE.filter((f) => /(['"`])\/afterglow(?:\/[^'"`]*)?\1/.test(stripComments(readFileSync(path.join(ROOT, f), 'utf8'))));
    assert.deepEqual(bad, []);
  });

  it('颜色值只出现在 tokens.css（public/ 里设计给的图标除外，颜色由 styles/icons.test 对照 token）', () => {
    const bad = [];
    const icons = SITE_ICONS.map((i) => `public/${i.file}`);
    const publicText = walk('public').filter((f) => /\.(svg|css|m?js|html|json|webmanifest)$/.test(f) && !icons.includes(f));
    for (const f of [...CODE.filter((f) => f.startsWith('src/') && !f.endsWith('tokens.css') && !f.startsWith('src/content/')), ...publicText]) {
      const text = stripComments(readFileSync(path.join(ROOT, f), 'utf8'));
      const m = text.match(/(?<![\w&])#[0-9a-fA-F]{3,8}(?![\w-])|\b(?:rgba?|hsla?)\(/);
      if (m) bad.push(`${f}：${m[0]}`);
    }
    assert.deepEqual(bad, []);
  });
});

/** 构建时剥掉 export 内联进页面的文件（8.3、6.5 节） */
const INLINE = ['src/core/justify.js', 'src/client/rows-runtime.js', 'src/client/carry-runtime.js', 'src/client/not-found-runtime.js', 'src/client/carousel-dom.js'];

describe('要内联的文件', () => {
  for (const file of INLINE.filter((f) => existsSync(path.join(ROOT, f)))) {
    it(`${file}：没有 import，顶层只有 export function，剥掉 export 能直接运行`, () => {
      const raw = readFileSync(path.join(ROOT, file), 'utf8');
      const code = stripComments(raw);
      assert.deepEqual(importsOf(file), [], '不能有 import');
      const top = code.split('\n').filter((l) => l.trim() && !/^\s/.test(l));
      const bad = top.filter((l) => !/^export function \w+\(/.test(l) && !/^}\s*$/.test(l));
      assert.deepEqual(bad, [], '顶层只能有 export function');
      const stripped = raw.replace(/^export /gm, '');
      assert.doesNotThrow(() => new Function(stripped));
    });
  }
});

describe('data- 属性两边一致（8.2 节）', () => {
  /** 只给 CSS 用、没有脚本读的属性 */
  const CSS_ONLY = new Set(['current']);
  const kebab = (/** @type {string} */ s) => s.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  const markup = [...walk('src/components'), ...walk('src/layouts'), ...walk('src/templates')].filter((f) => f.endsWith('.astro'));
  const scripts = walk('src/client').filter((f) => /\.m?js$/.test(f));

  /** 组件写出来的 data- 属性 */
  const written = new Set();
  for (const f of markup) {
    const text = stripComments(readFileSync(path.join(ROOT, f), 'utf8'));
    // 只看标签里的属性，不看 <script> 里的
    const html = text.replace(/<script[\s\S]*?<\/script>/g, '');
    for (const m of html.matchAll(/\sdata-([a-z][a-z0-9-]*)(?=[\s=>/])/g)) written.add(m[1]);
  }
  /** 脚本读的、脚本自己写的 */
  const read = new Set();
  const selfWritten = new Set();
  for (const f of scripts) {
    const text = stripComments(readFileSync(path.join(ROOT, f), 'utf8'));
    for (const m of text.matchAll(/\[data-([a-z][a-z0-9-]*)/g)) read.add(m[1]);
    for (const m of text.matchAll(/(?:get|has|remove)Attribute\(\s*['"]data-([a-z][a-z0-9-]*)['"]/g)) read.add(m[1]);
    for (const m of text.matchAll(/\.dataset\.([a-zA-Z][a-zA-Z0-9]*)(?!\s*=[^=])/g)) read.add(kebab(m[1]));
    for (const m of text.matchAll(/setAttribute\(\s*['"]data-([a-z][a-z0-9-]*)['"]/g)) selfWritten.add(m[1]);
    for (const m of text.matchAll(/\.dataset\.([a-zA-Z][a-zA-Z0-9]*)\s*=[^=]/g)) selfWritten.add(kebab(m[1]));
  }

  it('脚本读的每个名字，组件都写了（或者脚本自己写）', () => {
    const missing = [...read].filter((n) => !written.has(n) && !selfWritten.has(n));
    assert.deepEqual(missing, []);
  });

  it('组件写的每个名字，都有脚本读（或者在只给 CSS 用的名单里）', () => {
    const unused = [...written].filter((n) => !read.has(n) && !CSS_ONLY.has(n));
    assert.deepEqual(unused, []);
  });
});

describe('静态文件夹（3.2 节）', () => {
  it('public/ 的顶层文件夹都在 ASSET_DIRS 里', () => {
    const dir = path.join(ROOT, 'public');
    const dirs = existsSync(dir) ? readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isDirectory()) : [];
    assert.deepEqual(dirs.filter((d) => !ASSET_DIRS.includes(d)), []);
  });

  it('public/ 顶层的文件只有网站图标（SITE_ICONS，设计给的成品，原样复制，DESIGN 3.17），一个不少', () => {
    const dir = path.join(ROOT, 'public');
    const files = readdirSync(dir).filter((n) => statSync(path.join(dir, n)).isFile() && n !== '.DS_Store');
    assert.deepEqual(files.sort(), SITE_ICONS.map((i) => i.file).sort());
  });

  it('Astro 的 build.assets 没有改（默认 _astro，在 ASSET_DIRS 里）', () => {
    const text = readFileSync(path.join(ROOT, 'astro.config.mjs'), 'utf8');
    const m = text.match(/assets\s*:\s*['"]([^'"]+)['"]/);
    assert.ok(ASSET_DIRS.includes(m ? m[1] : '_astro'));
  });
});
