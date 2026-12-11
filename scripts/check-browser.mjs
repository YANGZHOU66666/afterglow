// @ts-check
/**
 * 在真浏览器里点一遍、量一遍。npm run build 之后运行：npm run check:browser
 * 用这台电脑上的 Chrome（无界面），自己起一个只读的本地服务器放 dist/（网址前缀和线上一样）。找不到 Chrome 时跳过（退出码 0），
 * 可以用环境变量 AFTERGLOW_CHROME 指定。
 *
 * 一、控制台不能有错误（组长 2026-12-10：切换语言后报 Uncaught (in promise) InvalidStateError）：
 * - 照片淡入的脚本在运行：加载完的照片都有 .on（质检 M1 问题 4）；
 * - 语言按钮来回切换：全部系列、关于、首页、系列页；鼠标点和键盘按都有；
 * - 普通链接：目录 → 全部照片、页尾的「返回」；
 * - 404：打开不存在的网址，语言按钮原地换块，来回两次；
 * - 「浏览器放弃的过渡」那种拒绝不进控制台，别的拒绝照常报（守卫只认过渡的）；
 * - 慢网、不用缓存、CPU 慢 4 倍时切换语言，每次都要有淡入（质检 M1 问题 1：开关在外部样式里时，这样每次都没有淡入）。
 * 跑两遍：正常显示；不给画帧（像应用内浏览器面板藏起来时，pagereveal 不触发）。
 * 收集每一页的未处理异常、console.error、浏览器报的错误；只放过故意打开的 404 网址的「404」。
 * 浏览器要了 /photos/ 以外的地址（例如根目录的 /favicon.ico，那是根站的）也算错（DESIGN 3.17）。
 *
 * 二、等高行（ARCHITECTURE 8.3「M2 必测」，DESIGN 第 4 节；判断在 lib/verify/rows-layout.js）：
 * - 320、390、1280、2560 宽：每个系列页（中文）、最长的系列页（英文），再在页面里复制出一个 60 张的长等高行：
 *   每行铺满（包括最后一行）、同一行等高；电脑上每行张数和算法一样，行高在 0.7–1.45 H（怎么分都超出的只记下来）；
 *   手机上脚本不接手；
 * - 窗口从 1280 变到 900、600 再变回来：跟着重排；
 * - 排好以前不闪：每一帧画之前看一眼，没排好的容器不能是显示着的（打开、慢网、刷新、后退回来都看）；
 * - 出错的路径：排版函数抛错、删掉容器后面的调用（本地服务器故意改坏网页），照片照样显示；
 * - 在照片中间切换语言：同一张离顶端的距离差不超过 1px（1280、390 宽）；
 * - 这一段也查控制台：除了故意让排版出错的那一次，不能有错误。
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_PATH } from '../site.config.mjs';
import { describeFailure } from './lib/crash.js';
import { findChrome, openBrowser, serveDist, sleep } from './lib/browser/chrome.js';
import { checkRowsLayout } from './lib/verify/rows-layout.js';
import { CATALOG_FILE } from '../src/model/catalog-schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MISSING = `${BASE_PATH}/en/no-such-page/`;
/** 故意让排版出错时抛的错误里有这个，不算控制台错误 */
const PLANTED = 'afterglow-check';

/**
 * 接上一个标签页：收集控制台错误，给出打开、点击、执行脚本这些小工具
 * @param {import('./lib/browser/chrome.js').Browser} b @param {string} base @param {{ noFrames: boolean }} o
 */
async function page(b, base, { noFrames }) {
  /** @type {string[]} */
  const errors = [];
  const state = { step: '' };
  const allowed = (/** @type {string} */ url) => url.endsWith(MISSING);
  b.on((d) => {
    const at = state.step;
    if (d.method === 'Runtime.exceptionThrown') {
      const x = d.params.exceptionDetails;
      errors.push(`${at}：${x.exception?.description?.split('\n')[0] ?? x.text}${x.url ? `（${x.url}:${x.lineNumber + 1}）` : ''}`);
    }
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') {
      errors.push(`${at}：console.error ${d.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(' ')}`);
    }
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !allowed(d.params.entry.url ?? '')) {
      errors.push(`${at}：${d.params.entry.text}${d.params.entry.url ? `（${d.params.entry.url}）` : ''}`);
    }
  });
  await b.send('Runtime.enable');
  await b.send('Log.enable');
  await b.send('Page.enable');
  /** @param {number} width @param {number} [height] */
  const viewport = (width, height = width <= 720 ? 844 : Math.round(width * 0.625)) =>
    b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width <= 720 });
  await viewport(1280, 800);

  /** @param {string} expression */
  const ev = async (expression) => {
    const r = await b.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.result?.exceptionDetails) throw new Error(`页面里执行出错：${r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text}`);
    return r.result?.result?.value;
  };
  const where = () => ev('location.pathname');
  /** 等网址变成别的（跳转完成），再等过渡、字体、图片 @param {string} from */
  const settle = async (from) => {
    for (let i = 0; i < 50 && (await where()) === from; i++) await sleep(100);
    await sleep(1500);
  };
  /** 点一下：正常显示时用鼠标点在元素中间，不画帧时（点不到）用 click() @param {string} selector */
  const click = async (selector) => {
    const sel = JSON.stringify(selector);
    if (!(await ev(`[...document.querySelectorAll(${sel})].some((e) => e.getClientRects().length)`))) {
      errors.push(`${state.step}：页面上找不到 ${selector}`);
      return;
    }
    if (noFrames) {
      await ev(`[...document.querySelectorAll(${sel})].find((e) => e.getClientRects().length).click()`);
      return;
    }
    const [x, y] = await ev(`(() => { const e = [...document.querySelectorAll(${sel})].find((e) => e.getClientRects().length); e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  /** @param {string} label @param {() => Promise<void>} fn */
  const doStep = async (label, fn) => {
    state.step = label;
    const from = await where();
    await fn();
    await settle(from);
  };
  /** 打开一个网址：等 load，再等字体、图片 @param {string} p @param {number} [wait] */
  const open = async (p, wait = 800) => {
    state.step = `打开 ${p}`;
    const loaded = new Promise((resolve) => b.on((d) => d.method === 'Page.loadEventFired' && resolve(undefined)));
    await b.send('Page.navigate', { url: base + p });
    await Promise.race([loaded, sleep(5000)]);
    await sleep(wait);
  };
  return { errors, state, ev, click, doStep, open, viewport };
}

/** 一、控制台：跑一遍，返回发现的错误 @param {string} chrome @param {string} base @param {{ noFrames: boolean }} o */
async function runConsole(chrome, base, { noFrames }) {
  const b = await openBrowser(chrome, { noFrames });
  const { errors, state, ev, click, doStep, open } = await page(b, base, { noFrames });
  const switchLang = (/** @type {string} */ label) => doStep(label, () => click('a.lang'));
  try {
    await open(`${BASE_PATH}/en/series/`);
    // 照片淡入的脚本从布局引入（质检 M1 问题 4）：加载完的图片都淡入了（有 .on）
    state.step = '全部系列：照片淡入';
    const fade = await ev(`(() => { const done = [...document.querySelectorAll('img[data-fade]')].filter((i) => i.complete && i.naturalWidth); return [done.length, done.filter((i) => !i.classList.contains('on')).length]; })()`);
    if (!fade[0]) errors.push(`${state.step}：页面上没有加载完的照片，没法查`);
    else if (fade[1]) errors.push(`${state.step}：${fade[1]} 张加载完的照片没有淡入（淡入脚本没运行？）`);
    for (let i = 1; i <= 3; i++) await switchLang(`全部系列：切换语言第 ${i} 次`);
    await ev('scrollTo(0, 400)');
    await switchLang('全部系列：滚到中间再切换');
    await open(`${BASE_PATH}/about/`);
    for (let i = 1; i <= 2; i++) await switchLang(`关于：切换语言第 ${i} 次`);
    await open(`${BASE_PATH}/`);
    for (let i = 1; i <= 2; i++) await switchLang(`首页：切换语言第 ${i} 次`);
    await open(`${BASE_PATH}/bay-area-dusk/`);
    await switchLang('系列页：切换语言');
    // 键盘：焦点放在语言按钮上按回车
    await doStep('系列页：用键盘切换语言', async () => {
      await ev(`document.querySelector('a.lang').focus()`);
      for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    });
    // 普通链接：不做跨页过渡（脚本跳过），也不能报错
    await doStep('普通链接：目录 → 全部照片', async () => {
      await click('.menu-btn');
      await sleep(600);
      await click(`.drawer a[href$="/all/"]`);
    });
    await doStep('普通链接：页尾的「返回」', () => click('.page-end a'));
    // 404：语言按钮原地换块
    await open(MISSING);
    for (let i = 1; i <= 2; i++) {
      state.step = `404：原地换块第 ${i} 次`;
      await click('a[data-nf-swap]');
      await sleep(1200);
    }
    // 守卫只认浏览器放弃的过渡：这种拒绝不进控制台，普通的拒绝照常报
    state.step = '守卫自查';
    await open(`${BASE_PATH}/`);
    const before = errors.length;
    await ev(`Promise.reject(new DOMException('Transition was aborted because of invalid state. Page already revealed', 'InvalidStateError')); 1`);
    await ev(`Promise.reject(new Error('${PLANTED}: 普通的拒绝')); 1`);
    await sleep(500);
    const caught = errors.splice(before);
    if (caught.some((e) => e.includes('Transition was aborted'))) errors.push('守卫自查：过渡被放弃的拒绝进了控制台');
    if (!caught.some((e) => e.includes(PLANTED))) errors.push('守卫自查：普通的拒绝没报出来（守卫拦得太宽）');

    // 慢网切换语言也要有淡入：每个新页面打开前装一个 pagereveal 监听，看新页面拿没拿到过渡（不画帧时本来就没有过渡）
    if (!noFrames) {
      await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('pagereveal', (e) => { window.__agVT = !!e.viewTransition; }, { once: true });` });
      await b.send('Network.enable');
      await b.send('Network.setCacheDisabled', { cacheDisabled: true });
      await b.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: -1, uploadThroughput: -1 });
      await b.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await open(`${BASE_PATH}/all/`);
      for (let i = 1; i <= 4; i++) {
        await switchLang(`慢网：切换语言第 ${i} 次`);
        if ((await ev('window.__agVT')) !== true) errors.push(`慢网：切换语言第 ${i} 次没有淡入（新页面的 pagereveal 里没有过渡）`);
      }
      await b.send('Emulation.setCPUThrottlingRate', { rate: 1 });
      await b.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await b.send('Network.setCacheDisabled', { cacheDisabled: false });
    }
  } finally {
    b.close();
  }
  return errors;
}

/** 每一帧画之前看一眼：没排好的等高行容器不能是显示着的。打开新页面前装好（addScriptToEvaluateOnNewDocument） */
const FLASH_WATCH = `(() => {
  const seen = window.__agFlash = [];
  const t0 = performance.now();
  const tick = () => {
    for (const el of document.querySelectorAll('[data-rows]')) {
      if (!el.hasAttribute('data-laid') && getComputedStyle(el).visibility !== 'hidden') seen.push(Math.round(performance.now() - t0) + 'ms');
    }
    if (performance.now() - t0 < 12000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})();`;

/** 量等高行容器：位置、间距、基准行高、每一格 @param {string} selector */
const MEASURE = (selector) => `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => {
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const probe = el.querySelector(':scope > .probe');
  return {
    left: r.left, width: r.width, gap: parseFloat(cs.columnGap) || 0,
    targetHeight: probe ? probe.getBoundingClientRect().height : null,
    scripted: cs.getPropertyValue('--rows-js').trim() !== '0',
    laid: el.hasAttribute('data-laid'), justified: el.classList.contains('jr'), visible: cs.visibility !== 'hidden',
    cells: [...el.querySelectorAll('[data-cell]')].map((c) => {
      const b = c.getBoundingClientRect();
      return { ratio: parseFloat(c.style.getPropertyValue('--r')), left: b.left, top: b.top + scrollY, width: b.width, height: b.height };
    }),
  };
})`;

/** 在页面里复制出一个 n 张的长等高行，排一遍（真实的系列最多 7 张，长系列只能这样测） @param {number} n */
const LONG_ROWS = (n) => `(() => {
  const src = document.querySelector('[data-rows]');
  const box = src.cloneNode(false);
  box.removeAttribute('data-laid');
  box.classList.remove('jr');
  box.id = 'ag-long';
  const cells = [...src.querySelectorAll('[data-cell]')];
  for (let i = 0; i < ${n}; i++) {
    const c = cells[i % cells.length].cloneNode(true);
    c.style.flex = '';
    box.appendChild(c);
  }
  src.closest('section').appendChild(box);
  __agRows(box);
  return box.querySelectorAll('[data-cell]').length;
})()`;

/**
 * 二、等高行：量一遍，返回问题和备注
 * @param {string} chrome @param {string} base @param {{ id: string, count: number }[]} series 中文系列页，长的在前
 * @returns {Promise<{ problems: string[], notes: string[], checked: number }>}
 */
async function runRows(chrome, base, series) {
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, click, doStep, open, viewport } = await page(b, base, { noFrames: false });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: FLASH_WATCH });
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  const notes = [];
  let checked = 0;
  /** 量当前页面上的等高行（或者一个指定的容器），交给 checkRowsLayout @param {string} label @param {string} [selector] */
  const measure = async (label, selector = '[data-rows]') => {
    const all = await ev(MEASURE(selector));
    if (!all.length) problems.push(`${label}：页面上没有等高行`);
    for (const m of all) {
      const r = checkRowsLayout({ ...m, label });
      problems.push(...r.problems);
      notes.push(...r.notes);
      checked += 1;
    }
  };
  const flashed = async (/** @type {string} */ label) => {
    const seen = await ev('window.__agFlash || []');
    if (seen.length) problems.push(`${label}：等高行没排好就显示出来了（${seen.slice(0, 3).join('、')}）`);
  };
  const longest = series[0].id;
  try {
    for (const width of [320, 390, 1280, 2560]) {
      await viewport(width);
      for (const s of series) {
        const p = `${BASE_PATH}/${s.id}/`;
        await open(p, 300);
        await measure(`${width} 宽 ${p}`);
        await flashed(`${width} 宽 ${p}`);
      }
      const en = `${BASE_PATH}/en/${longest}/`;
      await open(en, 300);
      await measure(`${width} 宽 ${en}`);
      state.step = `${width} 宽 60 张的长等高行`;
      await ev(LONG_ROWS(60));
      await measure(`${width} 宽 60 张的长等高行`, '#ag-long');
    }

    // 窗口变宽变窄：跟着重排（ResizeObserver），跨过 720px 时脚本让出、再接回来
    await viewport(1280);
    await open(`${BASE_PATH}/${longest}/`, 300);
    for (const width of [900, 600, 1280]) {
      await viewport(width);
      await sleep(400);
      await measure(`窗口变到 ${width} 宽`);
    }

    // 慢网：网页一点一点到，浏览器边读边画。容器后面的调用要是晚到（这里删掉调用，等页面读完才补排），
    // 中间画出来的那几帧也只能是隐藏着的
    await b.send('Network.enable');
    await b.send('Network.emulateNetworkConditions', { offline: false, latency: 300, downloadThroughput: 24 * 1024, uploadThroughput: 24 * 1024 });
    for (const p of [`${BASE_PATH}/${longest}/`, `${BASE_PATH}/${longest}/?break=nocall`]) {
      await open(p, 500);
      // 删掉调用的那一页要等页面读完（模块脚本也下载完）才补排，慢网下要好几秒
      for (let i = 0; i < 100 && !(await ev(`!!document.querySelector('[data-rows][data-laid]')`)); i++) await sleep(200);
      await measure(`慢网 ${p}`);
      await flashed(`慢网 ${p}`);
    }
    await b.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

    // 刷新、后退回来：也不能闪
    state.step = '刷新';
    await b.send('Page.reload');
    await sleep(1500);
    await flashed('刷新以后');
    await open(`${BASE_PATH}/about/`, 300);
    state.step = '后退回到系列页';
    await b.send('Runtime.evaluate', { expression: 'history.back()' });
    await sleep(1500);
    await measure('后退回到系列页');
    await flashed('后退回到系列页');

    // 出错的路径：照片照样显示（排版出错时退回 CSS 的排法，不铺满最后一行也行，所以只查显示出来了）
    await open(`${BASE_PATH}/${longest}/?break=throw`, 500);
    const thrown = await ev(MEASURE('[data-rows]'));
    const t = thrown[0];
    if (!t?.laid || !t.visible || t.justified || !t.cells.every((/** @type {any} */ c) => c.width > 10 && c.height > 10)) {
      problems.push(`排版函数抛错时照片没有照样显示（laid=${t?.laid}，visible=${t?.visible}，jr=${t?.justified}）`);
    }
    const planted = errors.filter((e) => e.includes(PLANTED));
    if (!planted.length) problems.push('排版函数抛错的那一次，控制台里应该看得到那个错误（看不到说明没有真的出错）');
    errors.splice(0, errors.length, ...errors.filter((e) => !e.includes(PLANTED)));
    await open(`${BASE_PATH}/${longest}/?break=nocall`, 500);
    await measure('删掉容器后面的调用（页面读完时补排）');

    // 在照片中间切换语言：同一张离顶端的距离不变
    for (const width of [1280, 390]) {
      await viewport(width);
      await open(`${BASE_PATH}/${longest}/`, 500);
      const before = await ev(`(() => {
        const bar = document.querySelector('header.top').getBoundingClientRect().bottom;
        const cells = [...document.querySelectorAll('[data-rows] [data-cell]')];
        const c = cells[Math.floor(cells.length / 2)];
        scrollTo(0, c.getBoundingClientRect().top + scrollY - bar - 40);
        return new Promise((ok) => setTimeout(() => {
          const top = [...document.querySelectorAll('[data-key]')].find((e) => e.getBoundingClientRect().top >= bar - 1);
          ok({ key: top.getAttribute('data-key'), top: top.getBoundingClientRect().top });
        }, 300));
      })()`);
      await doStep(`${width} 宽：在照片中间切换语言`, () => click('a.lang'));
      const after = await ev(`(() => { const e = document.querySelector('[data-key="${before.key}"]'); return e ? e.getBoundingClientRect().top : null; })()`);
      if (!String(before.key).startsWith('p:')) problems.push(`${width} 宽：切换前顶栏下面第一块不是照片（${before.key}），没测到照片`);
      if (after === null || Math.abs(after - before.top) > 1) problems.push(`${width} 宽：切换语言后 ${before.key} 离顶端 ${after?.toFixed(1)}px，切换前是 ${before.top.toFixed(1)}px`);
    }
  } finally {
    b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, notes, checked };
}

async function main() {
  console.log('── 浏览器里点一遍、量一遍 ──');
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('✗ 没有 dist/，先运行 npm run build');
    return 1;
  }
  const chrome = findChrome();
  if (!chrome) {
    console.log('! 跳过：这台电脑上找不到 Chrome。可以用环境变量 AFTERGLOW_CHROME 写上 Chrome 的路径');
    return 0;
  }
  const catalog = JSON.parse(readFileSync(path.join(ROOT, CATALOG_FILE), 'utf8'));
  const series = catalog.series.map((/** @type {any} */ s) => ({ id: s.id, count: s.photos.length })).sort((/** @type {any} */ a, /** @type {any} */ b) => b.count - a.count);
  const server = await serveDist(DIST);
  /** @type {string[]} */
  const problems = [];
  /** @type {string[]} */
  let notes = [];
  try {
    for (const [label, noFrames] of /** @type {const} */ ([['正常显示', false], ['不画帧（像浏览器面板藏起来时）', true]])) {
      const errors = await runConsole(chrome, server.url, { noFrames });
      console.log(`控制台 · ${label}：${errors.length ? `${errors.length} 个错误` : '没有错误'}`);
      problems.push(...errors.map((e) => `${label} · ${e}`));
    }
    const rows = await runRows(chrome, server.url, series);
    console.log(`等高行：量了 ${rows.checked} 个（${series.length} 个系列页、英文页、60 张的长等高行 × 4 种宽度，窗口变宽变窄，慢网、刷新、后退，出错的路径），${rows.problems.length ? `${rows.problems.length} 个问题` : '都对'}`);
    problems.push(...rows.problems.map((p) => `等高行 · ${p}`));
    notes = [...new Set(rows.notes)];
  } finally {
    server.close();
  }
  for (const p of server.outside) problems.push(`浏览器要了 ${BASE_PATH}/ 以外的地址 ${p}（图标、样式、脚本都要在 ${BASE_PATH}/ 下面）`);
  if (notes.length) console.log(`\n备注（不算错）：\n${notes.map((n) => `  - ${n}`).join('\n')}`);
  if (problems.length) {
    console.error(`\n✗ 有 ${problems.length} 个错误：\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    return 1;
  }
  console.log('\n✓ 全部通过');
  return 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(`\n${describeFailure(error)}`);
    process.exitCode = 1;
  },
);
