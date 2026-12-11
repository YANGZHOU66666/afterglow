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
 * 浏览器要了 /afterglow/ 以外的地址（例如根目录的 /favicon.ico，那是根站的）也算错（DESIGN 3.17）。
 *
 * 二、等高行（ARCHITECTURE 8.3「M2 必测」，DESIGN 第 4 节；判断在 lib/verify/rows-layout.js）：
 * - 320、390、1280、2560 宽：每个系列页（中文）、最长的系列页（英文）、首页的精选、全部照片（每一年一组），
 *   再在页面里复制出一个 60 张的长等高行：
 *   每行铺满（包括最后一行）、同一行等高；电脑上每行张数和算法一样，行高在 0.7–1.45 H（怎么分都超出的只记下来）；
 *   手机上脚本不接手；
 * - 窗口从 1280 变到 900、600 再变回来：跟着重排；
 * - 排好以前不闪：每一帧画之前看一眼，没排好的容器不能是显示着的（打开、慢网、刷新、后退回来都看）；
 * - 出错的路径：排版函数抛错、删掉容器后面的调用（本地服务器故意改坏网页），照片照样显示；
 * - 在照片中间切换语言：同一张离顶端的距离差不超过 1px（1280、390 宽）；
 * - 这一段也查控制台：除了故意让排版出错的那一次，不能有错误。
 *
 * 三、淡入（DESIGN 3.15，M2 质检问题 3）：
 * - 一张照片 6 秒才下载完：到之前是透明的（4 秒的保险不起作用），到了照样淡入；
 * - 淡入脚本下载失败：照片 4 秒后照样出现（保险是 4 秒后用 .6 秒淡入，第 5 秒查不透明）。
 *
 * 四、照片格子的读屏名字（DESIGN 3.4「无障碍」，M2 质检问题 2）：用 Chrome 的无障碍树读出每格算好的名字，
 * 和视图按 DESIGN 3.4 的规则拼出来的（lib/verify/cell-name.js）逐格对照。每个系列页、精选的每一页、全部照片的每一页，中英文，电脑和模拟触屏；
 * 再把格子里的 alt 都去掉测一遍（?cells=noalt），覆盖「只有标题」「两样都没有」。触屏上说明看不见。
 *
 * 五、图片够不够清楚（M2 质检问题 1）：320×2、390×3、720×1、1024、1440、2560 宽，每个系列页、首页、全部照片的每一格：
 * 下载的那一档的宽度不小于「显示宽 × 屏幕倍数」（已经是最大一档的除外）。
 *
 * 六、首页（M4：ARCHITECTURE 6.5、8.2、8.5，DESIGN 3.1、3.3、3.6、3.12）：
 * - 顶栏：在首图上透明，滚过首图变回玻璃，打开页面时不变色（没有过渡）；
 * - 轮播：圆点、← → Home End、7 秒自动换（用户切换后重新计时，自动换不播报）、暂停 / 播放、减少动态效果时默认暂停、
 *   手机上横向滑动（短的、偏竖的不算）；
 * - 系列卡片：放不下时有箭头，两头变灰，一次翻放得下的整卡；手机上没有箭头；
 * - 切换语言：轮播停在同一张、暂停的保持暂停，卡片横向位置不变，都在第一次画之前就设好；到了以后接着放；
 * - 没有脚本：只显示第一张，圆点、暂停按钮、箭头都没有，顶栏是玻璃；
 * - 翻页（有第 2 页时；正式内容只有 1 页，用每页 6 张的测试构建跑）：打开 /page/2/#featured、/all/2/#by-date
 *   停在标题处（离顶栏 16px；页面不够长时停在最底下），焦点在标题上，顶栏不变色；上一页、下一页、当前页；手机上只有「n / M」。
 *
 * 每一步最多 90 秒、整个检查最多 15 分钟，发给 Chrome 的每条命令最多 30 秒；超时就报出卡在哪一步，退出码 1（M2 质检问题 5）。
 * 每一段一开始就换上这一段的步名，打开 Chrome 这些准备工作卡住时也报得对（问题 6）。
 * 正常结束、出错、超时三种退出，都关掉 Chrome、删掉它的临时资料夹（系统临时目录里的 afterglow-chrome-*，问题 7）。
 * 中途按 Ctrl+C 或者被结束（SIGINT、SIGTERM）也一样收尾，退出码 130、143。
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_PATH } from '../site.config.mjs';
import { describeFailure } from './lib/crash.js';
import { closeAllBrowsers, findChrome, openBrowser, serveDist, sleep } from './lib/browser/chrome.js';
import { cellName } from './lib/verify/cell-name.js';
import { checkRowsLayout } from './lib/verify/rows-layout.js';
import { CATALOG_FILE, parseCatalog } from '../src/model/catalog-schema.js';
import { createSite, views } from '../src/views/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MISSING = `${BASE_PATH}/en/no-such-page/`;
/** 故意让排版出错时抛的错误里有这个，不算控制台错误 */
const PLANTED = 'afterglow-check';

/** 每一步、整个检查最多多久（M2 质检问题 5：曾经卡住 39 分钟，说不出卡在哪）。超时就报出卡在哪一步，退出码 1 */
const STEP_LIMIT_MS = 90_000;
const TOTAL_LIMIT_MS = 15 * 60_000;
/** 现在在哪一步：page() 的 state.step、begin() 一改就记下来，看门的计时器和出错时读它 */
const progress = { step: '启动', at: Date.now() };
/** 已经在退出了（超时、Ctrl+C、结束信号）：之后那一步再冒出来的错误、再来的信号都不再处理 */
let exiting = false;

/**
 * 提前退出：等 Chrome 都退出、临时资料夹都删掉（M2 质检问题 7），再用这个退出码退出。只做一次
 * @param {string} message @param {number} code
 */
function quit(message, code) {
  if (exiting) return;
  exiting = true;
  console.error(message);
  closeAllBrowsers().finally(() => process.exit(code));
}

// 中途按 Ctrl+C（SIGINT）或者被结束（SIGTERM）：和出错一样收尾，退出码按惯例是 128 + 信号编号。
// 终端里按 Ctrl+C 时 npm 也会把信号再转一次，所以用 on 不用 once，收尾期间再来的信号不理（最多 3 秒就关完）
for (const [signal, code, how] of /** @type {const} */ ([['SIGINT', 130, '按了 Ctrl+C'], ['SIGTERM', 143, '收到结束信号（SIGTERM）']])) {
  process.on(signal, () => quit(`\n✗ 停下了：${how}，当时在做「${progress.step}」。关掉 Chrome、删掉临时资料夹以后退出`, code));
}

/**
 * 一段开始：先换上这一段的步名，再打开 Chrome、开启要用的功能。不然这时候卡住，报出来的是上一段的步名（M2 质检问题 6）
 * @param {string} section 这一段叫什么，例如「读屏名字」 @param {string} what 准备做些什么
 */
function begin(section, what) {
  progress.step = `${section}：准备（${what}）`;
  progress.at = Date.now();
}

/**
 * 接上一个标签页：收集控制台错误，给出打开、点击、执行脚本这些小工具
 * @param {import('./lib/browser/chrome.js').Browser} b @param {string} base
 * @param {{ noFrames: boolean, section: string }} o section：这一段叫什么，打开网址的步名带上它
 */
async function page(b, base, { noFrames, section }) {
  /** @type {string[]} */
  const errors = [];
  const state = {
    get step() {
      return progress.step;
    },
    set step(label) {
      progress.step = label;
      progress.at = Date.now();
    },
  };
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
    state.step = `${section}：打开 ${p}`;
    const loaded = new Promise((resolve) => b.on((d) => d.method === 'Page.loadEventFired' && resolve(undefined)));
    await b.send('Page.navigate', { url: base + p });
    await Promise.race([loaded, sleep(5000)]);
    await sleep(wait);
  };
  return { errors, state, ev, click, doStep, open, viewport };
}

/** 一、控制台：跑一遍，返回发现的错误 @param {string} chrome @param {string} base @param {{ noFrames: boolean }} o */
async function runConsole(chrome, base, { noFrames }) {
  const section = `控制台${noFrames ? '（不画帧）' : ''}`;
  begin(section, '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames });
  const { errors, state, ev, click, doStep, open } = await page(b, base, { noFrames, section });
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
    await b.close();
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

/**
 * 首页：每一页第一次画之前记下轮播第几张、暂停按钮、卡片滑到哪里、顶栏透明没有（切换语言带过来的，要在这之前设好）；
 * 顶栏有没有跑过变色过渡（打开页面时不该有）。打开新页面前装好（addScriptToEvaluateOnNewDocument）
 */
const FIRST_FRAME = `(() => {
  window.__agBarRuns = [];
  addEventListener('transitionrun', (e) => { if (e.target instanceof Element && e.target.matches('[data-top]')) window.__agBarRuns.push(e.propertyName); }, true);
  requestAnimationFrame(() => {
    const hero = document.querySelector('[data-carousel]');
    const list = document.querySelector('[data-deck-list]');
    const play = hero && hero.querySelector('[data-play]');
    window.__agFirst = {
      slide: hero ? [...hero.querySelectorAll('[data-slide]')].findIndex((s) => s.classList.contains('on')) : null,
      play: play ? play.getAttribute('data-state') : null,
      deck: list ? list.scrollLeft : null,
      over: document.querySelector('[data-top]')?.classList.contains('over') ?? null,
    };
  });
})();`;

/** 首页轮播和卡片现在的样子 */
const HERO_STATE = `(() => {
  const hero = document.querySelector('[data-carousel]');
  if (!hero) return null;
  const idx = (list, test) => list.map((e, i) => (test(e) ? i : -1)).filter((i) => i >= 0);
  const slides = [...hero.querySelectorAll('[data-slide]')];
  const dots = [...hero.querySelectorAll('[data-dot]')];
  const play = hero.querySelector('[data-play]');
  const ctrl = hero.querySelector('.ctrl');
  const list = document.querySelector('[data-deck-list]');
  const arrows = document.querySelector('[data-deck-arrows]');
  return {
    count: slides.length,
    on: idx(slides, (s) => s.classList.contains('on')),
    shown: idx(slides, (s) => getComputedStyle(s).visibility === 'visible' && getComputedStyle(s).opacity === '1'),
    current: idx(dots, (d) => d.getAttribute('aria-current') === 'true'),
    // 每一组是 display: contents（自己没有框），看里面的链接显示没有
    names: idx([...hero.querySelectorAll('[data-now]')], (n) => [...n.children].some((c) => c.getClientRects().length > 0)),
    play: play && { state: play.getAttribute('data-state'), label: play.getAttribute('aria-label'), playLabel: play.getAttribute('data-label-play'), pauseLabel: play.getAttribute('data-label-pause') },
    live: hero.querySelector('[aria-live]')?.textContent ?? '',
    lives: slides.map((s) => s.getAttribute('data-live')),
    ctrl: ctrl ? getComputedStyle(ctrl).display : 'none',
    focus: dots.indexOf(document.activeElement),
    over: document.querySelector('[data-top]')?.classList.contains('over') ?? null,
    js: document.documentElement.classList.contains('js'),
    deck: list && { left: list.scrollLeft, max: list.scrollWidth - list.clientWidth, width: list.clientWidth,
      pitch: list.children.length > 1 ? list.children[1].getBoundingClientRect().left - list.children[0].getBoundingClientRect().left : 0,
      arrows: arrows ? (arrows.hidden ? 'hidden' : getComputedStyle(arrows).display) : 'none',
      prev: !!arrows?.querySelector('[data-step="-1"]')?.disabled, next: !!arrows?.querySelector('[data-step="1"]')?.disabled },
  };
})()`;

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
  begin('等高行', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, click, doStep, open, viewport } = await page(b, base, { noFrames: false, section: '等高行' });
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
      for (const p of [`${BASE_PATH}/`, `${BASE_PATH}/all/`, `${BASE_PATH}/en/all/`]) {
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
    state.step = '等高行：开启慢网';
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
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, notes, checked };
}

/**
 * 三、淡入：慢图照样淡入；淡入脚本没运行时 4 秒后照样出现
 * @param {string} chrome @param {string} base @param {{ series: string, photo: string }} target 一个系列页和它的第一张照片
 * @returns {Promise<string[]>}
 */
async function runFade(chrome, base, target) {
  /** @type {string[]} */
  const problems = [];
  begin('淡入', '打开 Chrome、开启网络功能');
  const b = await openBrowser(chrome, { noFrames: false });
  // 这一段故意让下载失败，控制台的错误不算
  const { state, ev } = await page(b, base, { noFrames: false, section: '淡入' });
  /** @type {(p: any) => void} */
  let paused = () => {};
  b.on((d) => d.method === 'Fetch.requestPaused' && paused(d.params));
  const url = `${base}${BASE_PATH}/${target.series}/`;
  const FIRST = `document.querySelector('a.cell img')`;
  try {
    await b.send('Network.enable');
    await b.send('Network.setCacheDisabled', { cacheDisabled: true });

    state.step = '淡入：第一张照片 6 秒才下载完';
    /** @type {string[]} */
    const held = [];
    paused = (p) => held.push(p.requestId);
    await b.send('Fetch.enable', { patterns: [{ urlPattern: `*/_astro/${target.photo}.*`, resourceType: 'Image' }] });
    await b.send('Page.navigate', { url });
    await sleep(5000);
    const before = await ev(`(() => { const img = ${FIRST}; return { on: document.documentElement.classList.contains('fade-on'), complete: img.complete, opacity: getComputedStyle(img).opacity }; })()`);
    if (!held.length || before.complete) problems.push('淡入：没扣住第一张照片的下载，测不了慢图');
    else if (!before.on) problems.push('淡入：淡入脚本没运行（<html> 上没有 fade-on）');
    else if (before.opacity !== '0') problems.push(`淡入：第 5 秒照片还没下载完，透明度却已经是 ${before.opacity}（4 秒的保险不该起作用）`);
    await ev(`(() => { const img = ${FIRST}; window.__agFade = []; img.addEventListener('load', () => { const t0 = performance.now(); const f = () => { window.__agFade.push(+getComputedStyle(img).opacity); if (performance.now() - t0 < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { once: true }); return 1; })()`);
    await sleep(1000);
    for (const requestId of held.splice(0)) await b.send('Fetch.continueRequest', { requestId });
    await sleep(1500);
    await b.send('Fetch.disable');
    /** @type {number[]} */
    const samples = (await ev('window.__agFade')) ?? [];
    if (!samples.length) problems.push('淡入：放行以后第一张照片没有加载完');
    else if (!(samples[0] < 0.5 && samples[samples.length - 1] > samples[0])) {
      problems.push(`淡入：6 秒才下载完的照片没有淡入，到了以后的透明度是 ${samples.slice(0, 4).map((x) => x.toFixed(2)).join('、')}……`);
    }

    state.step = '淡入：淡入脚本下载失败';
    paused = (p) => b.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' });
    await b.send('Fetch.enable', { patterns: [{ urlPattern: '*/_astro/Document.astro_astro_type_script*' }] });
    await b.send('Page.navigate', { url });
    const OPACITY = `(() => ({ on: document.documentElement.classList.contains('fade-on'), shown: [...document.querySelectorAll('a.cell img')].filter((i) => i.complete).map((i) => getComputedStyle(i).opacity) }))()`;
    await sleep(3000);
    const early = await ev(OPACITY);
    await sleep(2000);
    const late = await ev(OPACITY);
    await b.send('Fetch.disable');
    if (early.on || late.on) problems.push('淡入：拦下了淡入脚本，<html> 上却有 fade-on（拦错了脚本？）');
    else if (!early.shown.length || early.shown.some((/** @type {string} */ o) => o !== '0')) problems.push(`淡入：脚本下载失败时，第 3 秒的透明度应该还是 0（保险 4 秒后才起作用），实际 ${early.shown.join('、') || '没有加载完的照片'}`);
    else if (!late.shown.length || late.shown.some((/** @type {string} */ o) => o !== '1')) problems.push(`淡入：脚本下载失败时，第 5 秒照片应该都出现了，实际透明度 ${late.shown.join('、')}`);
  } finally {
    await b.close();
  }
  return problems;
}

/** 读屏名字里只比字：连续空白算一个；Chrome 在只给读屏的 .vh（绝对定位）前面会加一个空格，「 ，」读出来和「，」一样 */
const squashName = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').replace(/ (?=[，,])/g, '').trim();

/**
 * 四、照片格子的读屏名字：Chrome 算出来的和视图按 DESIGN 3.4 拼出来的逐格对照
 * @param {string} chrome @param {string} base @param {any} raw catalog.json 的内容
 * @returns {Promise<{ problems: string[], checked: number, kinds: Record<string, number> }>}
 */
async function runNames(chrome, base, raw) {
  /** @type {string[]} */
  const problems = [];
  const make = (/** @type {any} */ c) => createSite(parseCatalog(c), { basePath: BASE_PATH, resolveImage: () => ({}), resolveImageUrl: () => '' });
  const variants = [
    { label: '', query: '', site: make(raw) },
    // 去掉替代文字：有标题的成了「只有标题」，没标题的成了「两样都没有」
    { label: '去掉替代文字 · ', query: '?cells=noalt', site: make({ ...raw, photos: raw.photos.map((/** @type {any} */ { alt, ...p }) => p) }) },
  ];
  /** @type {Record<string, number>} */
  const kinds = { 有替代文字: 0, 只有标题: 0, 两样都没有: 0 };
  begin('读屏名字', '打开 Chrome、开启无障碍功能');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, open } = await page(b, base, { noFrames: false, section: '读屏名字' });
  await b.send('DOM.enable');
  await b.send('Accessibility.enable');
  let checked = 0;
  try {
    for (const touch of [false, true]) {
      state.step = `读屏名字：切换到${touch ? '模拟触屏' : '电脑'}`;
      await b.send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
      await b.send('Emulation.setDeviceMetricsOverride', touch ? { width: 390, height: 844, deviceScaleFactor: 2, mobile: true } : { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      for (const v of variants) {
        for (const locale of v.site.locales) {
          const pages = [
            ...views.seriesPages(v.site, locale).map((p) => ({ canonical: p.canonical, cells: p.cells })),
            ...views.homePages(v.site, locale).map((p) => ({ canonical: p.canonical, cells: p.featured.cells })),
            ...views.allPhotosPages(v.site, locale).map((p) => ({ canonical: p.canonical, cells: p.years.flatMap((y) => y.cells) })),
          ];
          for (const pageView of pages) {
            const label = `${touch ? '触屏' : '电脑'} · ${v.label}${pageView.canonical}`;
            await open(pageView.canonical + v.query, 300);
            state.step = `读屏名字：${label}`;
            const want = new Map(pageView.cells.map((c) => [c.key, squashName(cellName(c))]));
            if (!touch) for (const c of pageView.cells) kinds[c.alt.text ? '有替代文字' : c.cap.title ? '只有标题' : '两样都没有'] += 1;
            const { result: doc } = await b.send('DOM.getDocument', { depth: -1 });
            const { result: found } = await b.send('DOM.querySelectorAll', { nodeId: doc.root.nodeId, selector: 'a.cell' });
            if (found.nodeIds.length !== want.size) problems.push(`${label}：页面上 ${found.nodeIds.length} 格，视图里 ${want.size} 格`);
            for (const nodeId of found.nodeIds) {
              const { result: at } = await b.send('DOM.getAttributes', { nodeId });
              const key = at.attributes[at.attributes.indexOf('data-key') + 1];
              const { result: ax } = await b.send('Accessibility.getPartialAXTree', { nodeId, fetchRelatives: false });
              const got = squashName(ax.nodes.find((/** @type {any} */ n) => n.role?.value === 'link')?.name?.value ?? '');
              if (got !== want.get(key)) problems.push(`${label} ${key}：读屏念「${got}」，应该是「${want.get(key)}」`);
              checked += 1;
            }
            // 说明：电脑上占着位置（悬停才淡入），触屏上看不见（只对眼睛隐藏）
            const widths = await ev(`[...document.querySelectorAll('a.cell .cap')].map((c) => c.getBoundingClientRect().width)`);
            if (touch && widths.some((/** @type {number} */ w) => w > 1)) problems.push(`${label}：触屏上说明应该看不见（宽 1px），实际有 ${Math.max(...widths)}px 宽`);
            if (!touch && widths.some((/** @type {number} */ w) => w <= 1)) problems.push(`${label}：电脑上说明被隐藏了`);
          }
        }
      }
    }
  } finally {
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, checked, kinds };
}

/**
 * 五、图片够不够清楚：下载的那一档不小于「显示宽 × 屏幕倍数」，已经是最大一档的除外
 * @param {string} chrome @param {string} base @param {string[]} paths 要量的页面
 * @returns {Promise<{ problems: string[], checked: number }>}
 */
async function runSharpness(chrome, base, paths) {
  /** @type {string[]} */
  const problems = [];
  begin('清晰度', '打开 Chrome、开启网络功能');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, open } = await page(b, base, { noFrames: false, section: '清晰度' });
  await b.send('Network.enable');
  await b.send('Network.setCacheDisabled', { cacheDisabled: true });
  let checked = 0;
  try {
    for (const [width, dpr] of [[320, 2], [390, 3], [720, 1], [1024, 1], [1440, 1], [2560, 1]]) {
      state.step = `清晰度：切换到 ${width}×${dpr}`;
      await b.send('Emulation.setDeviceMetricsOverride', { width, height: width <= 720 ? 844 : Math.round(width * 0.625), deviceScaleFactor: dpr, mobile: width <= 720 });
      for (const p of paths) {
        await open(p, 300);
        state.step = `清晰度：${width}×${dpr} ${p}`;
        // 懒加载的也马上下载（脚本已经按实际宽度改好了 sizes）
        await ev(`document.querySelectorAll('a.cell img[loading="lazy"]').forEach((i) => { i.loading = 'eager'; })`);
        for (let i = 0; i < 50 && !(await ev(`[...document.querySelectorAll('a.cell img')].every((i) => i.complete)`)); i++) await sleep(200);
        const cells = await ev(`[...document.querySelectorAll('a.cell img')].map((img) => {
          const cands = [...img.parentElement.querySelectorAll('source, img')].flatMap((s) => (s.getAttribute('srcset') || '').split(',').map((c) => c.trim().split(/\\s+/)));
          const pick = cands.find(([u]) => u && img.currentSrc.endsWith(u));
          const same = cands.filter(([u]) => pick && u.split('.').pop() === pick[0].split('.').pop()).map(([, w]) => parseInt(w));
          return { need: img.getBoundingClientRect().width * devicePixelRatio, got: pick ? parseInt(pick[1]) : 0, max: Math.max(...same, 0), sizes: img.sizes };
        })`);
        cells.forEach((/** @type {any} */ c, /** @type {number} */ i) => {
          checked += 1;
          if (!c.got) problems.push(`${width}×${dpr} ${p} 第 ${i + 1} 格：没加载出来`);
          else if (c.need > c.got * 1.01 && c.got < c.max) problems.push(`${width}×${dpr} ${p} 第 ${i + 1} 格：显示要 ${Math.round(c.need)}px，只下载了 ${c.got} 宽（放大 ${(c.need / c.got).toFixed(2)} 倍；sizes=${c.sizes}）`);
        });
      }
    }
  } finally {
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, checked };
}

/** 轮播停在第几张：.on、圆点的 aria-current、左下角的系列名三样都对得上 @param {any} h @param {number} i */
const slideIs = (h, i) => h && h.on.join() === String(i) && h.current.join() === String(i) && h.names.join() === String(i);
const slideText = (/** @type {any} */ h) => (h ? `.on=${h.on.join() || '无'}，圆点=${h.current.join() || '无'}，系列名=${h.names.join() || '无'}` : '页面上没有轮播');

/**
 * 六、首页：轮播、系列卡片、顶栏、切换语言带过去的状态、没有脚本时、翻页（有第 2 页时）
 * @param {string} chrome @param {string} base @param {any} raw catalog.json 的内容
 * @returns {Promise<{ problems: string[], pages: { featured: number, all: number } }>}
 */
async function runHome(chrome, base, raw) {
  /** @type {string[]} */
  const problems = [];
  const site = createSite(parseCatalog(raw), { basePath: BASE_PATH, resolveImage: () => ({}), resolveImageUrl: () => '' });
  const heroCount = views.homePages(site, 'zh')[0].hero.slides.length;
  const pages = { featured: views.homePages(site, 'zh').length, all: views.allPhotosPages(site, 'zh').length };
  begin('首页', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, click, doStep, open, viewport } = await page(b, base, { noFrames: false, section: '首页' });
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: FIRST_FRAME });
  const hero = async () => /** @type {any} */ (await ev(HERO_STATE));
  /** @param {string} label @param {number} i */
  const expectSlide = async (label, i) => {
    const h = await hero();
    if (!slideIs(h, i)) problems.push(`${label}：应该停在第 ${i + 1} 张，实际 ${slideText(h)}`);
    return h;
  };
  /** @param {string} key @param {string} code @param {number} vk */
  const press = async (key, code, vk) => {
    for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk });
    await sleep(150);
  };
  /** 点第 i 个圆点（从 0 数） @param {number} i */
  const dot = async (i) => {
    await click(`[data-carousel] [data-dot]:nth-of-type(${i + 1})`);
    await sleep(200);
  };
  /** 手指横着滑：从 (x, y) 滑过 dx、dy @param {number} x @param {number} y @param {number} dx @param {number} dy */
  const swipe = async (x, y, dx, dy) => {
    await b.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 4; k++) await b.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 4, y: y + (dy * k) / 4 }] });
    await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(300);
  };
  const barRuns = async () => /** @type {string[]} */ (await ev('window.__agBarRuns || []'));
  try {
    // 打开：第一张、在放、顶栏透明，打开时顶栏没有变色过渡
    await open(`${BASE_PATH}/`, 1200);
    state.step = '首页：刚打开';
    let h = await expectSlide('刚打开', 0);
    if (h?.count !== heroCount) problems.push(`刚打开：轮播应该有 ${heroCount} 张，实际 ${h?.count}`);
    if (h?.play?.state !== 'playing' || h.play.label !== h.play.pauseLabel) problems.push(`刚打开：应该在自动播放，按钮是「${h?.play?.pauseLabel}」，实际 ${h?.play?.state}「${h?.play?.label}」`);
    if (h?.over !== true) problems.push('刚打开：顶栏压在首图上应该是透明的（.over）');
    if ((await barRuns()).length) problems.push(`刚打开：顶栏跑了变色过渡（${(await barRuns()).join('、')}），打开时应该直接是透明的`);

    // 顶栏：滚过首图变回玻璃，回到顶上又透明
    state.step = '首页：顶栏';
    await ev(`scrollTo(0, document.querySelector('[data-carousel]').getBoundingClientRect().bottom + scrollY + 200)`);
    await sleep(300);
    if ((await hero())?.over !== false) problems.push('顶栏：滚过首图以后应该变回玻璃');
    await ev('scrollTo(0, 0)');
    await sleep(300);
    if ((await hero())?.over !== true) problems.push('顶栏：回到顶上应该又是透明的');

    // 圆点：点了换到那一张，播报「第 n 张，共 M 张：系列名，标题」
    state.step = '首页：点圆点';
    await dot(2);
    h = await expectSlide('点第 3 个圆点', 2);
    if (h && h.live !== h.lives[2]) problems.push(`点第 3 个圆点：应该播报「${h.lives[2]}」，实际「${h.live}」`);

    // 键盘：焦点在圆点上，← → 切换（绕回），Home、End；焦点跟着走
    state.step = '首页：键盘';
    await ev(`document.querySelectorAll('[data-carousel] [data-dot]')[2].focus()`);
    for (const [key, code, vk, want] of /** @type {const} */ ([['ArrowRight', 'ArrowRight', 39, 3], ['End', 'End', 35, heroCount - 1], ['Home', 'Home', 36, 0], ['ArrowLeft', 'ArrowLeft', 37, heroCount - 1]])) {
      await press(key, code, vk);
      h = await expectSlide(`键盘 ${key}`, want);
      if (h && h.focus !== want) problems.push(`键盘 ${key}：焦点应该跟到第 ${want + 1} 个圆点，实际在第 ${h.focus + 1} 个`);
    }
    await ev('document.activeElement.blur()');

    // 自动播放：用户切换后重新计时，满 7 秒才换下一张；自动换不播报
    state.step = '首页：自动播放（等 7.5 秒）';
    await dot(0);
    await sleep(6000);
    await expectSlide('点了第 1 个圆点 6 秒后（重新计时，还没到 7 秒）', 0);
    await sleep(1500);
    h = await expectSlide('点了第 1 个圆点 7.5 秒后', 1);
    if (h && h.live !== h.lives[0]) problems.push(`自动换到下一张不该播报：播报区是「${h.live}」，应该还是点圆点时的「${h.lives[0]}」`);

    // 暂停：按钮变成「开始自动播放」，7 秒后不换；再按又放
    state.step = '首页：暂停（等 7.5 秒）';
    await click('[data-carousel] [data-play]');
    await sleep(200);
    h = await hero();
    if (h?.play?.state !== 'paused' || h.play.label !== h.play.playLabel) problems.push(`按了暂停：按钮应该是 paused「${h?.play?.playLabel}」，实际 ${h?.play?.state}「${h?.play?.label}」`);
    await sleep(7500);
    await expectSlide('暂停 7.5 秒后', 1);

    // 切换语言：轮播第 4 张、暂停，卡片滑到最右；新页面第一次画之前就是这样
    state.step = '首页：准备切换语言';
    await dot(3);
    await ev(`(() => { const l = document.querySelector('[data-deck-list]'); l.scrollLeft = l.scrollWidth; })()`);
    await sleep(400);
    const leftBefore = (await hero())?.deck?.left ?? 0;
    if (!(leftBefore > 0)) problems.push('切换语言：卡片没法横向滑动（1280 宽应该放不下），没测到卡片的位置');
    await doStep('首页：暂停在第 4 张时切换语言', () => click('a.lang'));
    let first = await ev('window.__agFirst');
    if (first?.slide !== 3 || first.play !== 'paused') problems.push(`切换语言（暂停在第 4 张）：新页面第一次画时应该是第 4 张、暂停，实际第 ${(first?.slide ?? -2) + 1} 张、${first?.play}`);
    if (typeof first?.deck !== 'number' || Math.abs(first.deck - leftBefore) > 2) problems.push(`切换语言：卡片第一次画时应该滑在 ${leftBefore}px，实际 ${first?.deck}`);
    if (first?.over !== true) problems.push('切换语言：顶栏第一次画时应该是透明的');
    h = await expectSlide('切换语言以后', 3);
    if (h?.play?.state !== 'paused') problems.push('切换语言以后：应该保持暂停');
    // 在放的时候切换：到了接着放，重新计时
    state.step = '首页：在放的时候切换语言';
    await click('[data-carousel] [data-play]');
    await dot(1);
    await doStep('首页：在放第 2 张时切换语言', () => click('a.lang'));
    first = await ev('window.__agFirst');
    if (first?.slide !== 1 || first.play !== 'playing') problems.push(`切换语言（在放第 2 张）：新页面第一次画时应该是第 2 张、在放，实际第 ${(first?.slide ?? -2) + 1} 张、${first?.play}`);
    state.step = '首页：切换语言后接着放（等 7.5 秒）';
    await sleep(7500);
    await expectSlide('切换语言 7.5 秒后', 2);

    // 卡片的箭头：放不下时出现，两头变灰，一次翻放得下的整卡（扣掉 40px）
    state.step = '首页：卡片箭头';
    await open(`${BASE_PATH}/`, 600);
    h = await hero();
    const d = h?.deck;
    if (!d) problems.push('卡片箭头：页面上没有系列卡片');
    else if (d.max <= 2) {
      if (d.arrows !== 'hidden') problems.push('卡片箭头：卡片都放得下时箭头应该隐藏');
    } else {
      if (d.arrows === 'hidden' || d.arrows === 'none') problems.push('卡片箭头：放不下时应该有箭头');
      if (!d.prev || d.next) problems.push(`卡片箭头：在最左边时「往前」应该变灰、「往后」能按，实际 ${d.prev ? '灰' : '亮'} / ${d.next ? '灰' : '亮'}`);
      await click('[data-step="1"]');
      await sleep(1000);
      const after = (await hero())?.deck;
      const want = Math.min(d.max, Math.max(1, Math.floor((d.width - 40) / d.pitch)) * d.pitch);
      if (!after || Math.abs(after.left - want) > 2) problems.push(`卡片箭头：按「往后」应该滑到 ${want.toFixed(1)}px，实际 ${after?.left}`);
      if (after && after.left >= after.max - 2 && !after.next) problems.push('卡片箭头：到了最右边，「往后」应该变灰');
      await click('[data-step="-1"]');
      await sleep(1000);
      if (((await hero())?.deck?.left ?? -1) > 2) problems.push('卡片箭头：按「往前」应该回到最左边');
    }

    // 系统要求减少动态效果：默认暂停
    state.step = '首页：减少动态效果';
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await open(`${BASE_PATH}/`, 600);
    h = await hero();
    if (h?.play?.state !== 'paused' || h.play.label !== h.play.playLabel) problems.push(`减少动态效果：应该默认暂停，按钮是「${h?.play?.playLabel}」，实际 ${h?.play?.state}「${h?.play?.label}」`);
    await b.send('Emulation.setEmulatedMedia', { features: [] });

    // 手机：横向滑动换张，短的、偏竖的不算；没有箭头
    state.step = '首页：手机上滑动';
    await viewport(390);
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await open(`${BASE_PATH}/`, 600);
    if ((await hero())?.deck?.arrows !== 'hidden' && (await hero())?.deck?.arrows !== 'none') problems.push('手机：卡片不该有箭头');
    await swipe(300, 300, -120, 6);
    await expectSlide('手机：往左滑 120px', 1);
    await swipe(100, 300, 120, 6);
    await expectSlide('手机：往右滑 120px', 0);
    await swipe(300, 300, -30, 0);
    await expectSlide('手机：只滑了 30px（不算）', 0);
    await swipe(300, 200, -60, 60);
    await expectSlide('手机：斜着滑（横 60、竖 60，不算）', 0);
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
    await viewport(1280, 800);

    // 没有脚本：只显示第一张，没有圆点、暂停、箭头，顶栏是玻璃
    state.step = '首页：没有脚本';
    await b.send('Emulation.setScriptExecutionDisabled', { value: true });
    await open(`${BASE_PATH}/`, 1500);
    h = await hero();
    if (!h || h.js) problems.push('没有脚本：<html> 上不该有 js');
    else {
      if (h.shown.join() !== '0' || h.names.join() !== '0') problems.push(`没有脚本：应该只显示第一张，实际显示 ${h.shown.join('、') || '无'}，系列名 ${h.names.join('、') || '无'}`);
      if (h.ctrl !== 'none') problems.push('没有脚本：圆点和暂停按钮应该隐藏');
      if (h.deck?.arrows !== 'hidden') problems.push('没有脚本：卡片箭头应该隐藏');
      if (h.over !== false) problems.push('没有脚本：顶栏不该透明');
    }
    await b.send('Emulation.setScriptExecutionDisabled', { value: false });

    // 全部照片：没有首图，顶栏是玻璃；只有一页时没有翻页
    await open(`${BASE_PATH}/all/`, 600);
    state.step = '全部照片';
    const allPage = await ev(`({ over: document.querySelector('[data-top]').classList.contains('over'), pager: !!document.querySelector('nav.pager'), head: !!document.querySelector('h2#by-date') })`);
    if (allPage.over) problems.push('全部照片：顶栏不该透明');
    if (!allPage.head) problems.push('全部照片：没有 h2#by-date（翻页的锚点）');
    if (allPage.pager !== pages.all > 1) problems.push(`全部照片：${pages.all} 页，翻页条应该${pages.all > 1 ? '有' : '没有'}`);
    await open(`${BASE_PATH}/`, 300);
    if ((await ev(`!!document.querySelector('nav.pager')`)) !== pages.featured > 1) problems.push(`首页：精选 ${pages.featured} 页，翻页条应该${pages.featured > 1 ? '有' : '没有'}`);

    // 翻页（有第 2 页时）：停在标题处，焦点在标题上，顶栏不变色；上一页、下一页、当前页；手机上只有「n / M」
    for (const [label, total, prefix, anchor] of /** @type {const} */ ([['精选', pages.featured, `${BASE_PATH}/page/`, 'featured'], ['全部照片', pages.all, `${BASE_PATH}/all/`, 'by-date']])) {
      if (total < 2) continue;
      const pageUrl = (/** @type {number} */ n) => (n === 1 ? (anchor === 'featured' ? `${BASE_PATH}/` : `${BASE_PATH}/all/`) : `${prefix}${n}/`);
      const PAGER = `(() => {
        const h2 = document.getElementById(${JSON.stringify(anchor)});
        const bar = document.querySelector('[data-top]').getBoundingClientRect().bottom;
        const nav = document.querySelector('nav.pager');
        const cur = nav && nav.querySelector('[aria-current="page"]');
        // 页面不够长时滚不到标题处，停在最底下也算对（只有测试构建里每页 6 张时会这样）
        const end = scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
        return { gap: h2 ? h2.getBoundingClientRect().top - bar : null, end, focused: document.activeElement === h2, path: location.pathname, hash: location.hash,
          over: document.querySelector('[data-top]').classList.contains('over'), runs: window.__agBarRuns || [],
          current: cur ? cur.textContent.trim() : null, prev: nav && nav.querySelector('.prev') ? nav.querySelector('.prev').tagName + (nav.querySelector('.prev').getAttribute('aria-disabled') || '') : null,
          next: nav && nav.querySelector('.next') ? nav.querySelector('.next').tagName + (nav.querySelector('.next').getAttribute('aria-disabled') || '') : null,
          nums: nav ? getComputedStyle(nav.querySelector('.pg-nums')).display : null, of: nav ? getComputedStyle(nav.querySelector('.pg-of')).display : null };
      })()`;
      const gapOk = (/** @type {any} */ p) => p.gap !== null && (Math.abs(p.gap - 16) <= 1 || (p.end && p.gap > 16));
      await open(`${pageUrl(2)}#${anchor}`, 1200);
      state.step = `翻页：${label}第 2 页`;
      let pg = await ev(PAGER);
      if (!gapOk(pg)) problems.push(`${label}第 2 页：标题应该离顶栏 16px，实际 ${pg.gap}`);
      if (!pg.focused) problems.push(`${label}第 2 页：焦点应该在标题 #${anchor} 上`);
      if (pg.over) problems.push(`${label}第 2 页：停在${label}时顶栏不该透明`);
      if (pg.runs.length) problems.push(`${label}第 2 页：打开时顶栏跑了变色过渡（${pg.runs.join('、')}）`);
      if (pg.current !== '2') problems.push(`${label}第 2 页：当前页应该是 2，实际 ${pg.current}`);
      if (pg.prev !== 'A') problems.push(`${label}第 2 页：「上一页」应该是链接，实际 ${pg.prev}`);
      if (pg.next !== (total > 2 ? 'A' : 'SPANtrue')) problems.push(`${label}第 2 页：「下一页」应该是${total > 2 ? '链接' : ' aria-disabled 的 span'}，实际 ${pg.next}`);
      await doStep(`翻页：${label}第 2 页按「上一页」`, () => click('nav.pager .prev'));
      pg = await ev(PAGER);
      if (pg.path !== pageUrl(1) || pg.hash !== `#${anchor}`) problems.push(`${label}：按「上一页」应该到 ${pageUrl(1)}#${anchor}，实际 ${pg.path}${pg.hash}`);
      if (!gapOk(pg)) problems.push(`${label}第 1 页：标题应该离顶栏 16px，实际 ${pg.gap}`);
      if (pg.prev !== 'SPANtrue') problems.push(`${label}第 1 页：「上一页」应该是 aria-disabled 的 span，实际 ${pg.prev}`);
      await viewport(390);
      await open(`${pageUrl(2)}#${anchor}`, 800);
      state.step = `翻页：${label}第 2 页（390 宽）`;
      pg = await ev(PAGER);
      if (pg.nums !== 'none' || pg.of !== 'block') problems.push(`${label}（390 宽）：手机上应该只显示「n / M」，实际页码 ${pg.nums}、n / M ${pg.of}`);
      if (!gapOk(pg)) problems.push(`${label}第 2 页（390 宽）：标题应该离顶栏 16px，实际 ${pg.gap}`);
      await viewport(1280, 800);
    }
  } finally {
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, pages };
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
  // 看门：某一步太久、或者整个检查太久，就报出卡在哪一步，关掉 Chrome，退出码 1
  const started = Date.now();
  const watchdog = setInterval(() => {
    const now = Date.now();
    const why = now - started > TOTAL_LIMIT_MS ? `整个检查超过 ${TOTAL_LIMIT_MS / 60_000} 分钟` : now - progress.at > STEP_LIMIT_MS ? `这一步超过 ${STEP_LIMIT_MS / 1000} 秒没有完成` : '';
    if (!why) return;
    clearInterval(watchdog);
    server.close();
    quit(`\n✗ 超时：${why}，卡在「${progress.step}」`, 1);
  }, 1000);
  try {
    for (const [label, noFrames] of /** @type {const} */ ([['正常显示', false], ['不画帧（像浏览器面板藏起来时）', true]])) {
      const errors = await runConsole(chrome, server.url, { noFrames });
      console.log(`控制台 · ${label}：${errors.length ? `${errors.length} 个错误` : '没有错误'}`);
      problems.push(...errors.map((e) => `${label} · ${e}`));
    }
    const rows = await runRows(chrome, server.url, series);
    console.log(`等高行：量了 ${rows.checked} 个（${series.length} 个系列页、首页、全部照片、英文页、60 张的长等高行 × 4 种宽度，窗口变宽变窄，慢网、刷新、后退，出错的路径），${rows.problems.length ? `${rows.problems.length} 个问题` : '都对'}`);
    problems.push(...rows.problems.map((p) => `等高行 · ${p}`));
    notes = [...new Set(rows.notes)];
    const shanghai = catalog.series.find((/** @type {any} */ s) => s.photos.length) ?? catalog.series[0];
    const fade = await runFade(chrome, server.url, { series: shanghai.id, photo: shanghai.photos[0] });
    console.log(`淡入：6 秒才下载完的照片、淡入脚本下载失败，${fade.length ? `${fade.length} 个问题` : '都对'}`);
    problems.push(...fade);
    const names = await runNames(chrome, server.url, catalog);
    console.log(`读屏名字：对照了 ${names.checked} 格（系列页、精选、全部照片，电脑、触屏，${Object.entries(names.kinds).map(([k, n]) => `${k} ${n}`).join('、')}），${names.problems.length ? `${names.problems.length} 个问题` : '都对'}`);
    problems.push(...names.problems.map((p) => `读屏名字 · ${p}`));
    const sharp = await runSharpness(chrome, server.url, [...series.map((/** @type {any} */ s) => `${BASE_PATH}/${s.id}/`), `${BASE_PATH}/`, `${BASE_PATH}/all/`]);
    console.log(`清晰度：量了 ${sharp.checked} 格（6 种屏幕 × ${series.length} 个系列页、首页、全部照片），${sharp.problems.length ? `${sharp.problems.length} 个问题` : '都够清楚'}`);
    problems.push(...sharp.problems.map((p) => `清晰度 · ${p}`));
    const home = await runHome(chrome, server.url, catalog);
    const paged = [home.pages.featured > 1 ? `精选 ${home.pages.featured} 页` : '', home.pages.all > 1 ? `全部照片 ${home.pages.all} 页` : ''].filter(Boolean);
    console.log(`首页：轮播、系列卡片、顶栏、切换语言、没有脚本、${paged.length ? `翻页（${paged.join('、')}）` : '翻页（只有 1 页，没有翻页条）'}，${home.problems.length ? `${home.problems.length} 个问题` : '都对'}`);
    problems.push(...home.problems.map((p) => `首页 · ${p}`));
  } finally {
    clearInterval(watchdog);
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
  async (error) => {
    process.exitCode = 1;
    // 超时、Ctrl+C 退出时，被关掉的 Chrome 会让正在做的那一步出错：已经报过了，不再报
    if (exiting) return;
    console.error(`\n${describeFailure(error)}`);
    // Chrome 不回应（每条命令最多等 30 秒）这类错误也要说出卡在哪一步
    console.error(`\n出错时在做：「${progress.step}」`);
    // 出错时还开着的 Chrome 也关掉、删掉临时资料夹，不然 Node 不退出、资料夹留在临时目录里
    await closeAllBrowsers();
  },
);
