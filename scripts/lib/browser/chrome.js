// @ts-check
/**
 * npm run check:browser 用的：这台电脑上的 Chrome（无界面，用 DevTools 协议驱动）和一个只读的本地服务器。
 * 只用 Node 自带的东西（WebSocket、http），不加依赖。
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, rmdirSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { BASE_PATH } from '../../../site.config.mjs';

const TYPES = /** @type {Record<string, string>} */ ({
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml',
  '.woff2': 'font/woff2', '.avif': 'image/avif', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain',
});

/** 等高行容器后面那一行调用（JustifiedRows.astro） */
const ROWS_CALL = '<script>self.__agRows&&__agRows(document.currentScript.previousElementSibling)</script>';

export const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** 发给 Chrome 的一条命令最多等多久（M2 质检问题 5：曾经卡住 39 分钟，说不出卡在哪） */
export const SEND_TIMEOUT_MS = 30_000;

/**
 * 开着的 Chrome 和它的临时资料夹（每个 50–130MB）。正常结束、出错、超时退出都要关掉 Chrome、删掉资料夹（M2 质检问题 7）。
 * singleton：Chrome 自己在系统临时目录里建的单例目录（下面 singletonDir），关掉以后也删（r2 质检）
 * @type {Map<import('node:child_process').ChildProcess, { profile: string, singleton?: string | null, closing?: Promise<void> }>}
 */
const running = new Map();
/** 关一个 Chrome 最多等多久，过了就强行结束 */
const KILL_WAIT_MS = 3000;
/** Chrome 单例目录里只会有这几样；有别的就不是它，不删 */
const SINGLETON_FILES = new Set(['SingletonSocket', 'SingletonCookie', 'SingletonLock']);

/**
 * Chrome 的单例目录（r2 质检：每次启动在系统临时目录留一个 com.google.Chrome.*）：
 * Chrome 启动时在系统临时目录建一个自己的目录（macOS 上是 com.google.Chrome.XXXXXX，Linux 上是 .org.chromium.Chromium.XXXXXX），
 * 里面放 SingletonSocket、SingletonCookie，资料夹里的 SingletonSocket 是指过去的链接。正常退出时 Chrome 自己删，被结束进程（kill）时留下。
 * 从我们自己的资料夹里的链接找到它，所以不会认错别人的 Chrome 的。没有链接就是 null
 * @param {string} profile
 */
export function singletonDir(profile) {
  try {
    const target = readlinkSync(path.join(profile, 'SingletonSocket'));
    return path.basename(target) === 'SingletonSocket' && path.isAbsolute(target) ? path.dirname(target) : null;
  } catch {
    return null;
  }
}

/** 删掉 Chrome 的单例目录：只在里面只有单例那几样时删，有别的东西就不动 @param {string} dir */
export function removeSingleton(dir) {
  try {
    const names = readdirSync(dir);
    if (!names.every((n) => SINGLETON_FILES.has(n))) return;
    for (const n of names) rmSync(path.join(dir, n), { force: true });
    rmdirSync(dir);
  } catch {
    // 已经没有了（Chrome 正常退出时自己删了），或者删不掉：都不影响检查
  }
}

/**
 * 关掉一个 Chrome，等它真的退出了再删它的临时资料夹（还没退出就删，它会接着往里写）。关过的再关不重复做
 * @param {import('node:child_process').ChildProcess} proc
 * @returns {Promise<void>}
 */
function shut(proc) {
  const entry = running.get(proc);
  if (!entry) return Promise.resolve();
  entry.closing ??= new Promise((resolve) => {
    /** @type {NodeJS.Timeout | undefined} */
    let force;
    const done = () => {
      clearTimeout(force);
      const singleton = entry.singleton ?? singletonDir(entry.profile);
      rmSync(entry.profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      if (singleton) removeSingleton(singleton);
      running.delete(proc);
      resolve();
    };
    if (proc.exitCode !== null || proc.signalCode !== null) return done();
    proc.once('exit', done);
    force = setTimeout(() => proc.kill('SIGKILL'), KILL_WAIT_MS);
    proc.kill();
  });
  return entry.closing;
}

/** 关掉所有还开着的 Chrome，删掉它们的临时资料夹。出错、超时退出前调用，等它完成再退出 */
export function closeAllBrowsers() {
  return Promise.all([...running.keys()].map(shut)).then(() => undefined);
}

/** 这台电脑上的 Chrome；环境变量 AFTERGLOW_CHROME 优先 */
export function findChrome() {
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
 * 故意弄坏网页，测出错的路径（ARCHITECTURE 8.3「M2 必测」）：网址带 ?break=…
 * - throw：排版函数一调用就抛错；
 * - nocall：删掉等高行容器后面的那一行调用。
 * @param {string} html @param {string | null} mode
 */
export function breakPage(html, mode) {
  if (mode === 'throw') return html.replace('function justifyRows(', 'function justifyRows(){throw new Error("afterglow-check: 故意让排版出错")}function unused(');
  if (mode === 'nocall') return html.split(ROWS_CALL).join('');
  return html;
}

/**
 * 读屏名字的测试数据（DESIGN 3.4）：网址带 ?cells=noalt 时，照片格子里的图片都是 alt=""，
 * 和照片没写替代文字时构建出来的一样（cellAlt）。真实照片都写了替代文字，「只有标题」「两样都没有」只能这样测。
 * @param {string} html @param {string | null} mode
 */
export function cellsVariant(html, mode) {
  if (mode !== 'noalt') return html;
  return html.replace(/<a class="cell"[\s\S]*?<\/a>/g, (cell) => cell.replace(/(<img\b[^>]*?\salt=)"[^"]*"/, '$1""'));
}

/**
 * 只读的本地服务器：网址前缀和线上一样，找不到的返回 404.html。记下浏览器要过的 /afterglow/ 以外的地址
 * @param {string} dist
 * @returns {Promise<{ url: string, outside: Set<string>, close: () => void }>}
 */
export function serveDist(dist) {
  /** @type {Set<string>} */
  const outside = new Set();
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const pathname = decodeURIComponent(url.pathname);
    if (!pathname.startsWith(`${BASE_PATH}/`)) outside.add(pathname);
    let file = pathname.startsWith(`${BASE_PATH}/`) ? path.join(dist, pathname.slice(BASE_PATH.length)) : '';
    if (file && !file.startsWith(dist)) file = '';
    if (file && existsSync(file) && statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (file && existsSync(file)) {
      const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
      res.writeHead(200, { 'content-type': type });
      res.end(type.startsWith('text/html') ? cellsVariant(breakPage(readFileSync(file, 'utf8'), url.searchParams.get('break')), url.searchParams.get('cells')) : readFileSync(file));
      return;
    }
    res.writeHead(404, { 'content-type': TYPES['.html'] });
    res.end(readFileSync(path.join(dist, '404.html')));
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = /** @type {import('node:net').AddressInfo} */ (server.address());
      resolve({ url: `http://127.0.0.1:${address.port}`, outside, close: () => server.close() });
    });
  });
}

/**
 * 起一个无界面 Chrome，接上一个新标签页
 * @param {string} chrome
 * @param {{ noFrames: boolean }} o noFrames：不给画帧（像应用内浏览器面板藏起来时）：再开一个空白标签页盖在前面，这个标签页就看不见了，一帧都不画。
 *   以前用的 --enable-begin-frame-control 在 Chrome 159 里不起作用，照样画帧（2026-12-21 查出来）；用到的地方要自己数一遍帧
 */
export async function openBrowser(chrome, { noFrames }) {
  const profile = mkdtempSync(path.join(os.tmpdir(), 'afterglow-chrome-'));
  // --disable-component-update：不在后台下载组件。下载器每次在系统临时目录建一个 com.google.Chrome.chrome_chrome_url_fetcher_.* 目录，
  // 下完不删，留下空目录（r2 质检）；检查用不到这些组件
  const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-component-update'];
  const proc = spawn(chrome, [...args, 'about:blank'], { stdio: 'ignore' });
  const entry = { profile, singleton: /** @type {string | null} */ (null) };
  running.set(proc, entry);
  try {
    const browser = await connect(proc, profile, noFrames);
    // 调试端口开了，单例早就建好了：现在记下它在哪，关掉时删（资料夹删掉以后就找不到了）
    entry.singleton = singletonDir(profile);
    return browser;
  } catch (error) {
    // 起了 Chrome 却没接上：关掉它、删掉资料夹，不然它会让 Node 一直不退出
    await shut(proc);
    throw error;
  }
}

/**
 * @param {import('node:child_process').ChildProcess} proc @param {string} profile @param {boolean} noFrames
 */
async function connect(proc, profile, noFrames) {
  // 端口文件写完才有两行（端口、路径）：只看文件在不在，可能读到写了一半的（M2 质检问题 5 时撞到过）
  const portFile = path.join(profile, 'DevToolsActivePort');
  const read = () => (existsSync(portFile) ? readFileSync(portFile, 'utf8') : '');
  for (let i = 0; i < 100 && !/^\d+\n\/devtools\/\S+/.test(read()); i++) await sleep(100);
  const m = read().match(/^(\d+)\n(\/devtools\/\S+)/);
  if (!m) throw new Error('Chrome 没有打开调试端口（等了 10 秒）');
  const ws = new WebSocket(`ws://127.0.0.1:${m[1]}${m[2]}`);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
    const timer = setTimeout(() => reject(new Error('连不上 Chrome 的调试端口（等了 30 秒）')), SEND_TIMEOUT_MS);
    ws.addEventListener('open', () => clearTimeout(timer), { once: true });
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
  /**
   * 超时就报出是哪条命令；命令本身没有结果的照样返回（调用方看 result）
   * @param {string | null} sessionId @param {string} method @param {object} [params] @param {number} [timeout] 最多等多久，默认 SEND_TIMEOUT_MS
   * @returns {Promise<any>}
   */
  const sendTo = (sessionId, method, params = {}, timeout = SEND_TIMEOUT_MS) =>
    new Promise((resolve, reject) => {
      const n = ++id;
      const timer = setTimeout(() => {
        pending.delete(n);
        reject(new Error(`Chrome 没有回应 ${method}（等了 ${timeout / 1000} 秒）`));
      }, timeout);
      pending.set(n, (/** @type {any} */ d) => {
        clearTimeout(timer);
        resolve(d);
      });
      ws.send(JSON.stringify({ id: n, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  const created = await sendTo(null, 'Target.createTarget', { url: 'about:blank' });
  const attached = await sendTo(null, 'Target.attachToTarget', { targetId: created.result.targetId, flatten: true });
  const sessionId = attached.result.sessionId;
  if (noFrames) {
    const cover = await sendTo(null, 'Target.createTarget', { url: 'about:blank' });
    await sendTo(null, 'Target.activateTarget', { targetId: cover.result.targetId });
  }
  return {
    /** @param {string} method @param {object} [params] @param {{ timeout?: number }} [o] timeout：这一条最多等多久（默认 30 秒） */
    send: (method, params, o) => sendTo(sessionId, method, params, o?.timeout),
    /**
     * 发给整个浏览器（不是这个标签页）或者别的标签页：例如发现新标签页（按着 Cmd 点链接打开的）、接上它（M3）
     * @param {string} method @param {object} [params] @param {string} [session] 别的标签页接上后的 sessionId；不给是整个浏览器
     */
    sendTo: (method, params, session) => sendTo(session ?? null, method, params),
    /** @param {(m: any) => void} l */
    on: (l) => listeners.push(l),
    /** 关掉 Chrome；它退出后删掉临时资料夹 */
    close: () => {
      ws.close();
      return shut(proc);
    },
  };
}

/** @typedef {Awaited<ReturnType<typeof openBrowser>>} Browser */
