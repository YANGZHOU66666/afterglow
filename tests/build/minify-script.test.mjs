// @ts-check
/**
 * 内联脚本构建时压缩（src/build/minify-script.js，ARCHITECTURE.md 8.6，M5）：
 * 压缩后能运行、调用里的名字不改、真正内联的四段压缩前后算出来的一样。
 * 页面上的行为（排版、轮播、切换语言、404）由 check:browser 在构建结果上测。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, it } from 'node:test';
import { minifyScript, namesIn } from '../../src/build/minify-script.js';
import { inlineScript } from '../../src/core/inline-script.js';
import { justifyRows } from '../../src/core/justify.js';
import { rowFlex, rowWidths } from '../../src/client/rows-runtime.js';
import { carryFits, isAbandonedTransition } from '../../src/client/carry-runtime.js';
import { nfLangOf } from '../../src/client/not-found-runtime.js';

const read = (/** @type {string} */ f) => readFileSync(f, 'utf8');
const bytes = (/** @type {string} */ s) => Buffer.byteLength(s);

/** 和 src/components/*Runtime.astro 一样的四段：源文件、调用 */
const INLINE = [
  { name: '等高行', source: `${read('src/core/justify.js')}\n${read('src/client/rows-runtime.js')}`, call: 'installRows(justifyRows,window);' },
  { name: '首页', source: read('src/client/carousel-dom.js'), call: 'installHome(window);' },
  { name: '切换语言到达', source: read('src/client/carry-runtime.js'), call: 'carryHead(window,{"key":"ag:carry","end":"ag-end"});' },
  { name: '404', source: read('src/client/not-found-runtime.js'), call: 'nfHead(window,[{"home":"/afterglow/","lang":"zh-CN"}]);' },
];

/**
 * 把内联脚本压缩后放进一个假的 window 里运行，交出 expose 里列的函数（调用换成 window.__t = {…}）
 * @param {string} source @param {string[]} expose
 */
function minified(source, expose) {
  const call = `window.__t={${expose.join(',')}};`;
  const code = minifyScript(inlineScript(source, call), namesIn(call));
  /** @type {any} */
  const w = {};
  new Function('window', code)(w);
  return w.__t;
}

/** 可重复的伪随机数 */
function random(seed = 1) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
}

describe('namesIn：调用里写到的名字', () => {
  it('取标识符，不取字符串里的字', () => {
    assert.deepEqual(namesIn('installRows(justifyRows,window);'), ['installRows', 'justifyRows', 'window']);
    assert.deepEqual(namesIn('carryHead(window,{"key":"ag:carry","end":"ag-end"});'), ['carryHead', 'window']);
    assert.deepEqual(namesIn('nfHead(window,[{"home":"/afterglow/en/","lang":"en","x":true,"y":null}]);'), ['nfHead', 'window']);
    assert.deepEqual(namesIn("f('a\\'b',\"c\\\"d\")"), ['f']);
  });
});

describe('minifyScript：压缩一段内联脚本', () => {
  it('压缩后照样运行，比原来小，没有换行', () => {
    const code = inlineScript("// @ts-check\n/** 说明 */\nexport function addOne(value) {\n  // 行注释\n  const result = value + 1;\n  return result;\n}\n", 'window.__x = addOne(1);');
    const out = minifyScript(code, namesIn('window.__x = addOne(1);'));
    assert.ok(bytes(out) < bytes(code), out);
    assert.doesNotMatch(out, /\n/);
    /** @type {any} */
    const w = {};
    new Function('window', out)(w);
    assert.equal(w.__x, 2);
  });

  it('写错的脚本：用中文报错，不悄悄输出', () => {
    assert.throws(() => minifyScript('(function(){ if ( })();', []), /内联脚本压缩失败/);
  });

  for (const { name, source, call } of INLINE) {
    it(`${name}：调用里的名字还在（页面源码认得出、检查要认），压缩后能运行、小得多`, () => {
      const code = inlineScript(source, call);
      const out = minifyScript(code, namesIn(call));
      for (const n of namesIn(call).filter((n) => n !== 'window')) assert.match(out, new RegExp(`function ${n}\\(`), `${n} 改了名`);
      const entry = call.split('(')[0];
      assert.ok(out.lastIndexOf(`${entry}(`) > out.lastIndexOf(`function ${entry}(`), '最后的调用还在');
      assert.doesNotThrow(() => new Function(out));
      assert.doesNotMatch(out, /\n/);
      assert.ok(bytes(out) < bytes(code) * 0.85, `${bytes(code)} → ${bytes(out)}`);
    });
  }

  it('等高行：check:browser 改坏 function justifyRows( 的办法在压缩后照样有效（8.3 出错的路径）', () => {
    const { source, call } = INLINE[0];
    const out = minifyScript(inlineScript(source, call), namesIn(call));
    const broken = out.replace('function justifyRows(', 'function justifyRows(){throw new Error("x")}function unused(');
    assert.notEqual(broken, out);
    assert.doesNotThrow(() => new Function(broken));
  });
});

describe('压缩前后算出来的一样（真正内联的那几个文件）', () => {
  it('justifyRows、rowFlex、rowWidths：2000 组随机宽高比、几种宽度', () => {
    const t = minified(`${read('src/core/justify.js')}\n${read('src/client/rows-runtime.js')}`, ['justifyRows', 'rowFlex', 'rowWidths']);
    const rnd = random(7);
    const shapes = [0.5, 0.67, 0.75, 1, 1.33, 1.5, 1.78, 2.71];
    for (let k = 0; k < 2000; k++) {
      const n = Math.floor(rnd() * 40);
      const ratios = Array.from({ length: n }, () => (rnd() < 0.5 ? shapes[Math.floor(rnd() * shapes.length)] : 0.4 + rnd() * 2.6));
      const options = { width: 300 + Math.floor(rnd() * 2200), gap: [6, 9, 12][k % 3], targetHeight: 80 + rnd() * 260 };
      const counts = justifyRows(ratios, options);
      assert.deepEqual(t.justifyRows(ratios, options), counts, JSON.stringify({ ratios, options }));
      assert.deepEqual(t.rowFlex(ratios, counts), rowFlex(ratios, counts));
      assert.deepEqual(t.rowWidths(ratios, counts, options.width, options.gap), rowWidths(ratios, counts, options.width, options.gap));
    }
  });

  it('carryFits、isAbandonedTransition', () => {
    const t = minified(read('src/client/carry-runtime.js'), ['carryFits', 'isAbandonedTransition']);
    const rec = { to: '/afterglow/en/about/', at: 1_000_000, kb: false, top: true };
    for (const [r, p, now] of /** @type {[unknown, string, number][]} */ ([
      [rec, '/afterglow/en/about/', 1_000_000],
      [rec, '/afterglow/en/about/', 1_014_999],
      [rec, '/afterglow/en/about/', 1_015_000],
      [rec, '/afterglow/about/', 1_000_100],
      [rec, '/afterglow/en/about/', 999_000],
      [null, '/afterglow/', 0],
      ['x', '/afterglow/', 0],
      [{ to: '/afterglow/' }, '/afterglow/', 0],
    ])) assert.equal(t.carryFits(r, p, now), carryFits(r, p, now));
    for (const reason of [
      { name: 'InvalidStateError', message: 'Transition was aborted because of invalid state. Page already revealed' },
      { name: 'AbortError', message: 'Transition was skipped' },
      { name: 'TypeError', message: 'Failed to fetch' },
      { name: 'InvalidStateError', message: 'Transitional state' },
      new Error('Transition was aborted'),
      undefined,
      'Transition was skipped',
    ]) assert.equal(t.isAbandonedTransition(reason), isAbandonedTransition(reason));
  });

  it('nfLangOf', () => {
    const t = minified(read('src/client/not-found-runtime.js'), ['nfLangOf']);
    const variants = [
      { home: '/afterglow/', lang: 'zh-CN' },
      { home: '/afterglow/en/', lang: 'en' },
    ];
    for (const p of ['/afterglow/en/no/such/page/', '/afterglow/en/', '/afterglow/no-such/', '/afterglow/english/', '/other/']) {
      assert.equal(t.nfLangOf(p, variants), nfLangOf(p, variants));
    }
  });
});

describe('用的是 astro 自带的 vite，没有新加依赖', () => {
  it('package.json 里没有 vite、rolldown；引用到的 vite 就是 astro 用的那一份', () => {
    const pkg = JSON.parse(read('package.json'));
    const declared = { ...pkg.dependencies, ...pkg.devDependencies };
    assert.ok(!('vite' in declared) && !('rolldown' in declared));
    const root = createRequire(new URL('../../package.json', import.meta.url));
    const fromAstro = createRequire(root.resolve('astro/package.json'));
    assert.equal(root.resolve('vite'), fromAstro.resolve('vite'));
  });
});
