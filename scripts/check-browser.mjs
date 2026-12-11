// @ts-check
/**
 * 在真浏览器里点一遍，控制台不能有错误（组长 2026-12-10：切换语言后报 Uncaught (in promise) InvalidStateError）。
 * npm run build 之后运行：npm run check:browser
 *
 * 用这台电脑上的 Chrome（无界面），自己起一个只读的本地服务器放 dist/（网址前缀和线上一样），然后：
 * - 照片淡入的脚本在运行：加载完的照片都有 .on；
 * - 语言按钮来回切换：全部系列、关于、首页、系列页；鼠标点和键盘按都有；
 * - 普通链接：目录 → 全部照片、页尾的「返回」；
 * - 404：打开不存在的网址，语言按钮原地换块，来回两次；
 * - 「浏览器放弃的过渡」那种拒绝不进控制台，别的拒绝照常报（守卫只认过渡的）；
 * - 慢网、不用缓存、CPU 慢 4 倍时切换语言，每次都要有淡入（质检 M1 问题 1：开关在外部样式里时，这样每次都没有淡入）。
 * 跑两遍：正常显示；不给画帧（像应用内浏览器面板藏起来时，pagereveal 不触发）。
 * 收集每一页的未处理异常、console.error、浏览器报的错误；只放过故意打开的 404 网址的「404」。
 * 浏览器要了 /photos/ 以外的地址（例如根目录的 /favicon.ico，那是根站的）也算错（DESIGN 3.17）。
 * 找不到 Chrome 时跳过（退出码 0），可以用环境变量 AFTERGLOW_CHROME 指定。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE_PATH } from '../site.config.mjs';
import { describeFailure } from './lib/crash.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MISSING = `${BASE_PATH}/en/no-such-page/`;
const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml',
  '.woff2': 'font/woff2', '.avif': 'image/avif', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.txt': 'text/plain',
});

/** 这台电脑上的 Chrome */
function findChrome() {
  const candidates = [
    process.env.AFTERGLOW_CHROME,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ];
  return candidates.find((c) => c && existsSync(c));
}

/**
 * 只读的本地服务器：网址前缀和线上一样，找不到的返回 404.html。记下浏览器要过的 /photos/ 以外的地址
 * @returns {Promise<{ url: string, outside: Set<string>, close: () => void }>}
 */
function serveDist() {
  /** @type {Set<string>} */
  const outside = new Set();
  const server = createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
    if (!pathname.startsWith(`${BASE_PATH}/`)) outside.add(pathname);
    let file = pathname.startsWith(`${BASE_PATH}/`) ? path.join(DIST, pathname.slice(BASE_PATH.length)) : '';
    if (file && !file.startsWith(DIST)) file = '';
    if (file && existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (file && existsSync(file)) {
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
      res.end(readFileSync(file));
      return;
    }
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    res.end(readFileSync(path.join(DIST, '404.html')));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = /** @type {import('node:net').AddressInfo} */ (server.address());
      resolve({ url: `http://127.0.0.1:${address.port}`, outside, close: () => server.close() });
    });
  });
}

const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/**
 * 起一个无界面 Chrome，接上一个新标签页
 * @param {string} chrome
 * @param {{ noFrames: boolean }} o
 */
async function openBrowser(chrome, { noFrames }) {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'afterglow-chrome-'));
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions'];
  if (noFrames) args.push('--enable-begin-frame-control');
  const proc = spawn(chrome, [...args, 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !existsSync(portFile); i++) await sleep(100);
  if (!existsSync(portFile)) throw new Error('Chrome 没有打开调试端口');
  const [port, wsPath] = readFileSync(portFile, 'utf8').trim().split('\n');
  const ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });
  let id = 0;
  const pending = new Map();
  /** @type {((m: any) => void)[]} */
  const listeners = [];
  ws.addEventListener('message', (m) => {
    const d = JSON.parse(String(m.data));
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    }
    for (const l of listeners) l(d);
  });
  /** @param {string | null} sessionId @param {string} method @param {object} [params] @returns {Promise<any>} */
  const sendTo = (sessionId, method, params = {}) =>
    new Promise((resolve) => {
      const n = ++id;
      pending.set(n, resolve);
      ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const created = await sendTo(null, 'Target.createTarget', { url: 'about:blank', ...(noFrames ? { enableBeginFrameControl: true } : {}) });
  const attached = await sendTo(null, 'Target.attachToTarget', { targetId: created.result.targetId, flatten: true });
  const sessionId = attached.result.sessionId;
  return {
    /** @param {string} method @param {object} [params] */
    send: (method, params) => sendTo(sessionId, method, params),
    /** @param {(m: any) => void} l */
    on: (l) => listeners.push(l),
    close: () => {
      ws.close();
      proc.kill();
      // Chrome 退出后再删临时资料夹
      setTimeout(() => rmSync(profile, { recursive: true, force: true }), 500);
    },
  };
}

/**
 * 跑一遍，返回发现的错误
 * @param {string} chrome
 * @param {string} base
 * @param {{ noFrames: boolean }} o
 * @returns {Promise<string[]>}
 */
async function run(chrome, base, { noFrames }) {
  const b = await openBrowser(chrome, { noFrames });
  /** @type {string[]} */
  const errors = [];
  let step = '';
  const allowed = (/** @type {string} */ url) => url.endsWith(MISSING);
  b.on((d) => {
    if (d.method === 'Runtime.exceptionThrown') {
      const x = d.params.exceptionDetails;
      errors.push(`${step}：${x.exception?.description?.split('\n')[0] ?? x.text}${x.url ? `（${x.url}:${x.lineNumber + 1}）` : ''}`);
    }
    if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') {
      errors.push(`${step}：console.error ${d.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(' ')}`);
    }
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error' && !allowed(d.params.entry.url ?? '')) {
      errors.push(`${step}：${d.params.entry.text}${d.params.entry.url ? `（${d.params.entry.url}）` : ''}`);
    }
  });
  await b.send('Runtime.enable');
  await b.send('Log.enable');
  await b.send('Page.enable');
  await b.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  /** @param {string} expression */
  const ev = async (expression) => (await b.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result?.result?.value;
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
      errors.push(`${step}：页面上找不到 ${selector}`);
      return;
    }
    if (noFrames) {
      await ev(`[...document.querySelectorAll(${sel})].find((e) => e.getClientRects().length).click()`);
      return;
    }
    const [x, y] = await ev(`(() => { const e = [...document.querySelectorAll(${sel})].find((e) => e.getClientRects().length); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
  };
  /** @param {string} label @param {() => Promise<void>} fn */
  const doStep = async (label, fn) => {
    step = label;
    const from = await where();
    await fn();
    await settle(from);
  };
  /** 打开一个网址：等 load，再等字体、图片 @param {string} p */
  const open = async (p) => {
    step = `打开 ${p}`;
    const loaded = new Promise((resolve) => b.on((d) => d.method === 'Page.loadEventFired' && resolve(undefined)));
    await b.send('Page.navigate', { url: base + p });
    await Promise.race([loaded, sleep(5000)]);
    await sleep(800);
  };
  const switchLang = (/** @type {string} */ label) => doStep(label, () => click('a.lang'));

  try {
    await open(`${BASE_PATH}/en/series/`);
    // 照片淡入的脚本从布局引入（质检 M1 问题 4）：加载完的图片都淡入了（有 .on）
    step = '全部系列：照片淡入';
    const fade = await ev(`(() => { const done = [...document.querySelectorAll('img[data-fade]')].filter((i) => i.complete && i.naturalWidth); return [done.length, done.filter((i) => !i.classList.contains('on')).length]; })()`);
    if (!fade[0]) errors.push(`${step}：页面上没有加载完的照片，没法查`);
    else if (fade[1]) errors.push(`${step}：${fade[1]} 张加载完的照片没有淡入（淡入脚本没运行？）`);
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
      step = `404：原地换块第 ${i} 次`;
      await click('a[data-nf-swap]');
      await sleep(1200);
    }
    // 守卫只认浏览器放弃的过渡：这种拒绝不进控制台，普通的拒绝照常报
    step = '守卫自查';
    await open(`${BASE_PATH}/`);
    const before = errors.length;
    await ev(`Promise.reject(new DOMException('Transition was aborted because of invalid state. Page already revealed', 'InvalidStateError')); 1`);
    await ev(`Promise.reject(new Error('afterglow-check: 普通的拒绝')); 1`);
    await sleep(500);
    const caught = errors.splice(before);
    if (caught.some((e) => e.includes('Transition was aborted'))) errors.push('守卫自查：过渡被放弃的拒绝进了控制台');
    if (!caught.some((e) => e.includes('afterglow-check'))) errors.push('守卫自查：普通的拒绝没报出来（守卫拦得太宽）');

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

async function main() {
  console.log('── 浏览器里点一遍，查控制台 ──');
  if (!existsSync(path.join(DIST, 'index.html'))) {
    console.error('✗ 没有 dist/，先运行 npm run build');
    return 1;
  }
  const chrome = findChrome();
  if (!chrome) {
    console.log('! 跳过：这台电脑上找不到 Chrome。可以用环境变量 AFTERGLOW_CHROME 写上 Chrome 的路径');
    return 0;
  }
  const server = await serveDist();
  /** @type {string[]} */
  const problems = [];
  try {
    for (const [label, noFrames] of /** @type {const} */ ([['正常显示', false], ['不画帧（像浏览器面板藏起来时）', true]])) {
      const errors = await run(chrome, server.url, { noFrames });
      console.log(`${label}：${errors.length ? `${errors.length} 个错误` : '控制台没有错误'}`);
      problems.push(...errors.map((e) => `${label} · ${e}`));
    }
  } finally {
    server.close();
  }
  for (const p of server.outside) problems.push(`浏览器要了 ${BASE_PATH}/ 以外的地址 ${p}（图标、样式、脚本都要在 ${BASE_PATH}/ 下面）`);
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
