// @ts-check
/**
 * 在真浏览器里点一遍、量一遍。npm run build 之后运行：npm run check:browser
 * 用这台电脑上的 Chrome（无界面），自己起一个只读的本地服务器放 dist/（网址前缀和线上一样）。找不到 Chrome 时跳过（退出码 0），
 * 可以用环境变量 AFTERGLOW_CHROME 指定。
 *
 * 一、控制台不能有错误（组长 2026-12-10：切换语言后报 Uncaught (in promise) InvalidStateError）：
 * - 照片淡入的脚本在运行：加载完的照片都有 .on（质检 M1 问题 4）；
 * - 语言按钮来回切换：全部系列、关于、首页、系列页；鼠标点和键盘按都有；
 * - 普通链接：目录 → 全部照片、左下角的「返回」；
 * - 404：打开不存在的网址，语言按钮原地换块，来回两次；
 * - 「浏览器放弃的过渡」那种拒绝不进控制台，别的拒绝照常报（守卫只认过渡的）；
 * - 慢网、不用缓存、CPU 慢 4 倍时切换语言，每次都要有淡入（质检 M1 问题 1：开关在外部样式里时，这样每次都没有淡入）。
 * - 每次换页都核对到了该到的网址，404 换块核对语言真的变了、网址没变：点了没反应也要报出来（质检 2026-12-21）。
 * 跑两遍：正常显示；不给画帧（像应用内浏览器面板藏起来时，pagereveal 不触发）。不给画帧那一遍开头、结尾各数一次帧，不是 0 就报错：
 * 停画帧的办法可能悄悄失效（原来用的那个就是），失效了这一遍就等于没测（组长 2026-12-21）。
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
 *   减少动态效果时：自己点了播放的接着放、点了暂停的保持暂停；新页面露出来那一刻，屏幕里的照片都加载好了（首图、精选中间、系列页中间）；
 * - 没有脚本：只显示第一张，圆点、暂停按钮、箭头都没有，顶栏是玻璃；
 * - 翻页（有第 2 页时；正式内容只有 1 页，用每页 6 张的测试构建跑）：打开 /page/2/#featured、/all/2/#by-date
 *   停在标题处（离顶栏 16px；页面不够长时停在最底下），焦点在标题上，顶栏不变色；上一页、下一页、当前页；手机上只有「n / M」。
 *
 * 七、单张大图（M3：ARCHITECTURE 6.2、8.2「大图和后退」，DESIGN 3.11），详见 runLightbox：
 * - 从系列页、首页精选、全部照片打开，中英文：地址、历史、范围名、位置、标题行（标题和拍摄年月）、说明、「来自」、播报、焦点、锁定；
 * - 切换（← →、按钮、手机滑动）、关闭（Esc、「关闭」、点任意处）、前进又打开、Tab 只在大图里转；
 * - 后退的 5 个用例，大图开着时刷新；单张大图页（键盘、语言按钮、Esc、「关闭」去哪、到头的按钮、320 宽时顶部一行）；
 *   没有脚本时都是普通链接，手机上上一张、下一张在底部；
 * - 标题行：有标题有年月、没标题有年月、有标题没年月、两样都没有、英文长标题 × 1280、390、320 × 中英文；
 * - 拍摄参数：全有、部分、全缺、超长镜头名 × 1280、390、320 × 中英文 × 竖图横图，不超出、不压到底部提示；
 * - 真数据：每一张照片的单张大图页（中英文）和视图一样；
 * - 大图下载的那一档够清楚。
 *
 * 八、首页第 2 轮（r2：DESIGN 3.5、3.6、3.8，用户 2026-12-11），详见 runR2：
 * - 「精选」「系列」标题的大小、字重、颜色、行高、和张数基线对齐、箭头居中，跳到精选时离顶栏 16px；全部照片的「按拍摄时间」不变；
 * - 「查看全部」卡片：不放图，和别的卡片一样高、上边对齐，圆圈右上、字左下，悬停、键盘焦点、读屏，1280、390、320 宽 × 中英文；
 * - 「返回」（r3 第二步，DESIGN 3.8 第二次改：只留左下角一个，一直显示）：4 种页面 × 2 种宽度，整页只有一个、在 <main> 最前面、不带 data-key，
 *   顶上、中间、滚到底都贴着左下角、点得到，滚到底离页脚那一行 20px，标题上面的留白；Tab 顺序（字标 → 语言 → 目录 → 返回 → 内容）、
 *   Tab 到它页面不动、Tab 到的照片不被挡住；目录、大图打开时点不到、Tab 不到；名字太长时省略号（back.js 写进 span.t）；
 *   来源页是这一页自己时写「返回首页」（中英文）、单张大图页的「关闭」去所在列表；568×320 切换语言时屏幕上的照片不动；
 *   没有脚本时一样显示；首页、404、单张大图页没有，404 的页头不变。
 *
 * 九、单张大图第 2 轮（r2：M3 质检问题 1–4 的改法，DESIGN 3.11、2.8，组长 2026-12-11），详见 runM3q：
 * - 手机横屏 4 种尺寸 × 最宽的全景、最接近 16:9 的照片：照片尺寸、顶上一行、按钮、--capH 不量、照片区上下滚和淡出、换张滚回顶上、
 *   sizes、上下滑不换张；单张大图页有没有脚本都整页往下滚；
 * - 手机竖着：上一张下一张在底部、提示夹在中间、两段各自不折行，说明不压到按钮，打开时只念前一句；单张大图页有脚本时也一样；
 * - 顶上一行：范围名折成两行不截断，360 宽以下「关闭」只留 ✕；「来自」折成两行时箭头跟着最后一个字。
 *
 * 十、r2 质检的 3 条小调整（r3 第一步，DESIGN 3.11、2.8、第 5 节，组长 2026-12-11），详见 runR3q：
 * - 横屏顶上一行放不下时范围名让位、提示不缩：手机横屏 7 种、电脑矮窗口 3 种尺寸 × 单张大图页、大图 × 中英文 × 真系列名、加长的名字；
 * - 横屏排法下 ↑ ↓ Page Up / Page Down Home End 滚照片区（焦点在照片区外时），正常排法下什么也不发生；
 * - 提示用哪句：触屏用手机那句，电脑用电脑那句（分两段），打开时的读屏播报跟着走。
 *
 * 按了键、点了、跳了页以后读网页的样子：反复读，读到满足条件为止，最多 4 秒（WAIT_MS），到时候还不对才报错。
 * 原来是固定等几百毫秒就读，机器忙时偶发报错（组长 2026-12-17）。测「过一会儿」「到点」本身的（轮播 7 秒自动换、淡入的 4 秒保险、
 * 刚滑过的点击）和「什么也不该发生」的（短的、偏竖的滑动，点变灰的按钮）照旧到点就读：那里时间本身就是要测的，或者没有可等的结果。
 * 其中轮播 7 秒自动换、保险后的「出现了」各只多给 1 秒（质检 2026-12-18：给满 4 秒时，换张间隔改成 10 秒、保险改成 8 秒也查不出来）。
 * 关大图时网站哪里坏了（没关上、地址没回到列表），不在每次关的时候白等到上限，见 lbCloser。
 * 大图没打开时，报错后面带上页面当时的样子（时间、等了多久、可见性、焦点、画了几帧、大图的层），分清是网站还是 Chrome 的问题，见 lbWhy；
 * 最后（提前退出时也一样）打出每一段开始的时间，和 pmset -g log 里的屏幕开关、睡眠对照（组长 2026-12-21）。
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
import { UI } from '../src/i18n/ui.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const MISSING = `${BASE_PATH}/en/no-such-page/`;
/** 故意让排版出错时抛的错误里有这个，不算控制台错误 */
const PLANTED = 'afterglow-check';

/** 每一步、整个检查最多多久（M2 质检问题 5：曾经卡住 39 分钟，说不出卡在哪）。超时就报出卡在哪一步，退出码 1 */
const STEP_LIMIT_MS = 90_000;
/** 大图上手指滑动的一条触摸事件最多等多久，过了就取消、重滑一次（runLightbox 的 swipe，M5 质检 D 轮问题 3） */
const TOUCH_WAIT_MS = 10_000;
const TOTAL_LIMIT_MS = 15 * 60_000;
/**
 * 按了键、点了、跳了页以后读网页的样子：反复读，读到满足条件为止，最多等这么久。
 * 原来是固定等几百毫秒就读，机器忙的时候网页还没反应过来，偶发报错（组长 2026-12-17）
 */
const WAIT_MS = 4000;

/**
 * 反复读（每 50 毫秒一次），读到 ok 为止；到 ms 还不满足，返回最后一次读到的，由调用的地方照常报错。
 * 读的时候出错（例如页面正在跳走）当作还没读到，接着读
 * @template T @param {() => Promise<T>} read @param {(v: T) => unknown} ok @param {number} [ms]
 * @returns {Promise<T | undefined>}
 */
async function until(read, ok, ms = WAIT_MS) {
  const end = Date.now() + ms;
  /** @type {T | undefined} */
  let v;
  for (;;) {
    try {
      v = await read();
      if (ok(v)) return v;
    } catch {
      // 页面正在跳走、还没读完：接着读
    }
    if (Date.now() >= end) return v;
    await sleep(50);
  }
}

/** 现在在哪一步：page() 的 state.step、begin() 一改就记下来，看门的计时器和出错时读它 */
const progress = { step: '启动', at: Date.now() };
/** 这台电脑的时间，和 pmset -g log（屏幕开关、睡眠的记录）里的写法一样 @param {number} [at] */
const clock = (at = Date.now()) => new Date(at).toTimeString().slice(0, 8);
/** 每一段什么时候开始的，begin() 记：每段一开始就打开自己的 Chrome，所以也是那个 Chrome 打开的时间 @type {{ section: string, at: number }[]} */
const sections = [];
/** 打出每一段开始的时间：出了说不清的错时，和系统记录里的屏幕开关、睡眠对得上（组长 2026-12-21） */
function printSections() {
  if (sections.length) console.log(`\n每一段开始（打开 Chrome）的时间：${sections.map((x) => `${x.section} ${clock(x.at)}`).join('、')}，结束 ${clock()}`);
}
/** 已经在退出了（超时、Ctrl+C、结束信号）：之后那一步再冒出来的错误、再来的信号都不再处理 */
let exiting = false;
/**
 * 各段查出的错误，一产生就看得到：每段一开头把自己的错误列表、控制台错误列表登记在这里，前缀和 main 最后合起来时一样。
 * 超时、中途停下、出错退出时，main 等不到这一段做完，就从这里把已经攒下的打出来
 * @type {{ label: string, list: string[] }[]}
 */
const found = [];
/** 登记一段的错误列表，返回这个列表 @param {string} label @param {string[]} [list] */
function track(label, list = []) {
  found.push({ label, list });
  return list;
}
/** 提前退出时打出每一段开始的时间、已经攒下的错误（同一条只打一次：做完的那几段已经把控制台错误合进了自己的列表） */
function printFound() {
  const all = [...new Set(found.flatMap(({ label, list }) => list.map((p) => (label ? `${label} · ${p}` : p))))];
  printSections();
  console.error(all.length ? `\n到这时已经查出 ${all.length} 个错误（还没查到的不算）：\n${all.map((p) => `  - ${p}`).join('\n')}` : '\n到这时还没查出错误（还没查到的不算）');
}

/**
 * 提前退出：等 Chrome 都退出、临时资料夹都删掉（M2 质检问题 7），再用这个退出码退出。只做一次
 * @param {string} message @param {number} code
 */
function quit(message, code) {
  if (exiting) return;
  exiting = true;
  console.error(message);
  printFound();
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
  sections.push({ section, at: progress.at });
}

/** 英文页的网址前缀；中文页没有前缀 */
const EN_PATH = `${BASE_PATH}/en`;
/** 同一页的另一种语言 @param {string} p */
const otherLang = (p) => (p.startsWith(`${EN_PATH}/`) ? `${BASE_PATH}${p.slice(EN_PATH.length)}` : `${EN_PATH}${p.slice(BASE_PATH.length)}`);
/** 404 页现在是哪种语言：<html lang>、露出来的块是哪种语言的（同一种只记一次）、网址 */
const NF_NOW = `({ lang: document.documentElement.lang, shown: [...new Set([...document.querySelectorAll('[data-nf-block]')].filter((e) => e.getClientRects().length).map((e) => e.lang))].join('、'), path: location.pathname })`;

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
  /**
   * 核对到了该到的网址，等到了为止（最多 WAIT_MS）；没到就记一条错误
   * @param {string} label 哪一步 @param {string} to 该到哪里 @param {string} [from] 从哪里出发的
   */
  const arrived = async (label, to, from) => {
    const at = await until(where, (p) => p === to);
    if (at !== to) errors.push(`${label}：应该到 ${to}，实际${at === undefined ? '读不到网址' : `${at === from ? '还' : ''}在 ${at}`}`);
  };
  /**
   * 做一步，等跳转完成。给了 to 就核对到了该到的网址：点了没反应、去错地方，页面上不会有控制台错误，不核对就看不出来
   * @param {string} label @param {() => Promise<void>} fn @param {(from: string) => string} [to] 从 from 出发该到哪里
   */
  const doStep = async (label, fn, to) => {
    state.step = label;
    const from = await where();
    await fn();
    await settle(from);
    if (!to) return;
    // 出发时就在要去的地方（前一步没到）：点了没反应也会像是到了，所以算错
    if (to(from) === from) errors.push(`${label}：出发时已经在 ${from}，没法核对换没换页（前一步没到该到的地方？）`);
    else await arrived(label, to(from), from);
  };
  /**
   * 打开一个网址：等 load，再等字体、图片。
   * 打开的时候步名是「打开 …」，打开完换回原来那一步：后面的点击、滑动卡住时，报的是真正在做的那一步，
   * 不是「打开 …」（M5 质检 D 轮问题 3）。原来是准备（begin）或者另一次打开时不换回：打开就是这时候要做的事
   * @param {string} p @param {number} [wait]
   */
  const open = async (p, wait = 800) => {
    const doing = state.step;
    state.step = `${section}：打开 ${p}`;
    const loaded = new Promise((resolve) => b.on((d) => d.method === 'Page.loadEventFired' && resolve(undefined)));
    await b.send('Page.navigate', { url: base + p });
    await Promise.race([loaded, sleep(5000)]);
    await sleep(wait);
    if (!/：(准备（|打开 )/.test(doing)) state.step = doing;
  };
  return { errors, state, ev, click, doStep, arrived, open, viewport };
}

/** 数 FRAMES_MS 里画了几帧 */
const COUNT_FRAMES = () => `new Promise((done) => {
  let frames = 0;
  let counting = true;
  const tick = () => { if (!counting) return; frames++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  setTimeout(() => { counting = false; done(frames); }, ${FRAMES_MS});
})`;

/** 一、控制台：跑一遍，返回发现的错误 @param {string} chrome @param {string} base @param {{ noFrames: boolean }} o */
async function runConsole(chrome, base, { noFrames }) {
  const section = `控制台${noFrames ? '（不画帧）' : ''}`;
  begin(section, '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames });
  const { errors, state, ev, click, doStep, arrived, open } = await page(b, base, { noFrames, section });
  track(noFrames ? '不画帧（像浏览器面板藏起来时）' : '正常显示', errors);
  const switchLang = (/** @type {string} */ label) => doStep(label, () => click('a.lang'), otherLang);
  /** 打开一个网址，核对真的到了 @param {string} p */
  const go = async (p) => {
    await open(p);
    await arrived(`打开 ${p}`, p);
  };
  /** 不画帧那一遍：真的一帧都没画才算测到了 @param {string} when */
  const still = async (when) => {
    if (!noFrames) return;
    state.step = `数画帧（${when}）`;
    const n = await ev(COUNT_FRAMES());
    if (n !== 0) errors.push(`${state.step}：这一遍应该一帧都不画，${FRAMES_MS} 毫秒里却画了 ${n} 帧。停画帧的办法失效了，这一遍没有测到「不画帧」（见 scripts/lib/browser/chrome.js 的 openBrowser）`);
  };
  try {
    await go(`${BASE_PATH}/en/series/`);
    await still('开头');
    // 照片淡入的脚本从布局引入（质检 M1 问题 4）：加载完的图片都淡入了（有 .on）
    state.step = '全部系列：照片淡入';
    const fade = await ev(`(() => { const done = [...document.querySelectorAll('img[data-fade]')].filter((i) => i.complete && i.naturalWidth); return [done.length, done.filter((i) => !i.classList.contains('on')).length]; })()`);
    if (!fade[0]) errors.push(`${state.step}：页面上没有加载完的照片，没法查`);
    else if (fade[1]) errors.push(`${state.step}：${fade[1]} 张加载完的照片没有淡入（淡入脚本没运行？）`);
    for (let i = 1; i <= 3; i++) await switchLang(`全部系列：切换语言第 ${i} 次`);
    await ev('scrollTo(0, 400)');
    await switchLang('全部系列：滚到中间再切换');
    await go(`${BASE_PATH}/about/`);
    for (let i = 1; i <= 2; i++) await switchLang(`关于：切换语言第 ${i} 次`);
    await go(`${BASE_PATH}/`);
    for (let i = 1; i <= 2; i++) await switchLang(`首页：切换语言第 ${i} 次`);
    await go(`${BASE_PATH}/bay-area-dusk/`);
    await switchLang('系列页：切换语言');
    // 键盘：焦点放在语言按钮上按回车
    await doStep('系列页：用键盘切换语言', async () => {
      await ev(`document.querySelector('a.lang').focus()`);
      for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' });
    }, otherLang);
    // 普通链接：不做跨页过渡（脚本跳过），也不能报错
    /** 去全部照片以前在哪一页：「返回」要回到这里 */
    let came = '';
    await doStep('普通链接：目录 → 全部照片', async () => {
      came = await ev('location.pathname');
      await click('.menu-btn');
      // 等目录滑出来、停稳了再点里面的链接（不画帧时动画不往前走，点的是 click()，不用等位置，最多等原来的 600 毫秒）
      await until(() => ev(DRAWER_IDLE), Boolean, noFrames ? 600 : WAIT_MS);
      await click(`.drawer a[href$="/all/"]`);
    }, (from) => `${from.startsWith(`${EN_PATH}/`) ? EN_PATH : BASE_PATH}/all/`);
    // 「返回」一直浮在左下角（DESIGN 3.8）：直接点
    await doStep('普通链接：左下角的「返回」', () => click('.back-pill a'), () => came);
    // 404：语言按钮原地换块
    await go(MISSING);
    for (let i = 1; i <= 2; i++) {
      state.step = `404：原地换块第 ${i} 次`;
      const want = (await ev(NF_NOW)).lang === 'en' ? 'zh-CN' : 'en';
      await click('a[data-nf-swap]');
      await sleep(1200);
      const now = await until(() => ev(NF_NOW), (v) => v?.lang === want && v.shown === want && v.path === MISSING);
      if (now?.lang !== want || now.shown !== want || now.path !== MISSING) {
        errors.push(`${state.step}：应该在 ${MISSING} 原地换成 ${want}，实际${now ? `在 ${now.path}，<html lang> 是 ${now.lang}，${now.shown ? `露出来的是 ${now.shown} 的内容` : '两种语言的内容都没有'}` : '读不到页面'}`);
      }
    }
    // 守卫只认浏览器放弃的过渡：这种拒绝不进控制台，普通的拒绝照常报
    state.step = '守卫自查';
    await go(`${BASE_PATH}/`);
    const before = errors.length;
    await ev(`Promise.reject(new DOMException('Transition was aborted because of invalid state. Page already revealed', 'InvalidStateError')); 1`);
    await ev(`Promise.reject(new Error('${PLANTED}: 普通的拒绝')); 1`);
    await sleep(500);
    const caught = errors.splice(before);
    if (caught.some((e) => e.includes('Transition was aborted'))) errors.push('守卫自查：过渡被放弃的拒绝进了控制台');
    if (!caught.some((e) => e.includes(PLANTED))) errors.push('守卫自查：普通的拒绝没报出来（守卫拦得太宽）');

    await still('结尾');

    // 慢网切换语言也要有淡入：每个新页面打开前装一个 pagereveal 监听，看新页面拿没拿到过渡（不画帧时本来就没有过渡）
    if (!noFrames) {
      await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('pagereveal', (e) => { window.__agVT = !!e.viewTransition; }, { once: true });` });
      await b.send('Network.enable');
      await b.send('Network.setCacheDisabled', { cacheDisabled: true });
      await b.send('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: -1, uploadThroughput: -1 });
      await b.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await go(`${BASE_PATH}/all/`);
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
  // M4 质检问题 1：减少动态效果时切换语言，新页面要等屏幕里的照片解码好了才露出来，不能先露出模糊的占位图。
  // 照片多半在缓存里，解码只要几十毫秒，直接看不出来；测的时候（sessionStorage 里有 ag-test-slow-decode）把每张照片的解码拖慢 300ms，
  // 记下露出来之前开始解码的照片，看过渡结束（新页面露出来）时它们是不是都解码好了、过渡是不是真的等了。
  if (sessionStorage.getItem('ag-test-slow-decode')) {
    const od = HTMLImageElement.prototype.decode;
    /** @type {{ done: boolean }[]} */
    const jobs = [];
    let revealed = false;
    HTMLImageElement.prototype.decode = function () {
      const job = { done: false };
      if (!revealed) jobs.push(job);
      return od.call(this).then(() => new Promise((r) => setTimeout(r, 300))).then(() => { job.done = true; });
    };
    addEventListener('pagereveal', (e) => {
      revealed = true;
      const v = e.viewTransition;
      if (!v) { window.__agCut = { vt: false }; return; }
      let t0 = 0;
      v.ready.then(() => { t0 = performance.now(); }, () => {});
      v.finished.then(() => { window.__agCut = { vt: true, n: jobs.length, done: jobs.filter((j) => j.done).length, waited: Math.round(performance.now() - t0) }; }, () => {});
    });
  }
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
  track('等高行 · 控制台', errors);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: FLASH_WATCH });
  /** @type {string[]} */
  const problems = track('等高行');
  /** @type {string[]} */
  const notes = [];
  let checked = 0;
  /** 量当前页面上的等高行（或者一个指定的容器），交给 checkRowsLayout @param {string} label @param {string} [selector] */
  const measure = async (label, selector = '[data-rows]') => {
    // 刚打开、刚改了窗口宽度、刚后退回来时，脚本可能还没排完（机器忙时更慢）：读到都排对了为止（最多 WAIT_MS），按最后一次读到的报
    const rows = (/** @type {any[]} */ a) => a.map((m) => checkRowsLayout({ ...m, label }));
    const all = /** @type {any[]} */ ((await until(() => ev(MEASURE(selector)), (a) => Array.isArray(a) && a.length > 0 && rows(a).every((r) => !r.problems.length))) ?? []);
    if (!all.length) problems.push(`${label}：页面上没有等高行`);
    for (const r of rows(all)) {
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
  const problems = track('');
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
    // 第 5 秒：机器忙时淡入脚本可能还没跑完，读到它跑了为止（照片一直扣着没放，4 秒的保险该不该起作用照样看得出）
    const before = await until(() => ev(`(() => { const img = ${FIRST}; return { on: document.documentElement.classList.contains('fade-on'), complete: img.complete, opacity: getComputedStyle(img).opacity }; })()`), (v) => v?.on);
    if (!held.length || before?.complete) problems.push('淡入：没扣住第一张照片的下载，测不了慢图');
    else if (!before?.on) problems.push('淡入：淡入脚本没运行（<html> 上没有 fade-on）');
    else if (before.opacity !== '0') problems.push(`淡入：第 5 秒照片还没下载完，透明度却已经是 ${before.opacity}（4 秒的保险不该起作用）`);
    // 记下放行以后的透明度：第一个数在 load 里当场读（网站的 load 先加上 .on，这时过渡刚开始，应该还是 0），
    // 以后每一帧读一次，读到 1 为止。原来只看 load 以后 400 毫秒里的几帧，机器忙时第一帧晚到，淡入已经做完了
    await ev(`(() => { const img = ${FIRST}; window.__agFade = null; img.addEventListener('load', () => { const seen = [+getComputedStyle(img).opacity]; window.__agFade = seen; const f = () => { const o = +getComputedStyle(img).opacity; seen.push(o); if (o < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); }, { once: true }); return 1; })()`);
    for (const requestId of held.splice(0)) await b.send('Fetch.continueRequest', { requestId });
    /** @type {number[] | undefined} */
    const samples = await until(() => ev('window.__agFade'), (v) => Array.isArray(v) && v[v.length - 1] >= 1);
    await b.send('Fetch.disable');
    if (!samples?.length) problems.push('淡入：放行以后第一张照片没有加载完');
    else if (!(samples[0] < 0.5 && samples[samples.length - 1] >= 1)) {
      problems.push(`淡入：6 秒才下载完的照片没有从透明淡入到不透明，到了以后的透明度是 ${samples.slice(0, 4).map((x) => x.toFixed(2)).join('、')}……${samples.length > 4 ? `最后 ${samples[samples.length - 1].toFixed(2)}` : ''}`);
    }

    state.step = '淡入：淡入脚本下载失败';
    paused = (p) => b.send('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Failed' });
    await b.send('Fetch.enable', { patterns: [{ urlPattern: '*/_astro/Document.astro_astro_type_script*' }] });
    await b.send('Page.navigate', { url });
    const OPACITY = `(() => ({ on: document.documentElement.classList.contains('fade-on'), shown: [...document.querySelectorAll('a.cell img')].filter((i) => i.complete).map((i) => getComputedStyle(i).opacity) }))()`;
    // 保险的时间本身是要测的：第 3 秒还透明（4 秒后才起作用），照旧到点读一次；第 5 秒查都出现了，只多给 1 秒
    // （机器忙时动画晚一点做完也能过，保险的时间改长了照样报错）
    await sleep(3000);
    const early = await ev(OPACITY);
    await sleep(2000);
    const late = await until(() => ev(OPACITY), (v) => v?.shown.length > 0 && v.shown.every((/** @type {string} */ o) => o === '1'), 1000);
    await b.send('Fetch.disable');
    if (early.on || late?.on) problems.push('淡入：拦下了淡入脚本，<html> 上却有 fade-on（拦错了脚本？）');
    else if (!early.shown.length || early.shown.some((/** @type {string} */ o) => o !== '0')) problems.push(`淡入：脚本下载失败时，第 3 秒的透明度应该还是 0（保险 4 秒后才起作用），实际 ${early.shown.join('、') || '没有加载完的照片'}`);
    else if (!late?.shown.length || late.shown.some((/** @type {string} */ o) => o !== '1')) problems.push(`淡入：脚本下载失败时，第 5 秒（最晚第 6 秒）照片应该都出现了，实际透明度 ${late?.shown.join('、')}`);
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
  const problems = track('读屏名字');
  const make = (/** @type {any} */ c) => createSite(parseCatalog(c), { basePath: BASE_PATH, resolveImage: () => ({}) });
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
  track('读屏名字 · 控制台', errors);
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
  const problems = track('清晰度');
  begin('清晰度', '打开 Chrome、开启网络功能');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, open } = await page(b, base, { noFrames: false, section: '清晰度' });
  track('清晰度 · 控制台', errors);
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
  const problems = track('首页');
  const site = createSite(parseCatalog(raw), { basePath: BASE_PATH, resolveImage: () => ({}) });
  const heroCount = views.homePages(site, 'zh')[0].hero.slides.length;
  const pages = { featured: views.homePages(site, 'zh').length, all: views.allPhotosPages(site, 'zh').length };
  begin('首页', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, click, doStep, open, viewport } = await page(b, base, { noFrames: false, section: '首页' });
  track('首页 · 控制台', errors);
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: FIRST_FRAME });
  const hero = async () => /** @type {any} */ (await ev(HERO_STATE));
  /**
   * 点了、按了、滑了、跳了页以后：读到停在这一张为止（最多 WAIT_MS），机器忙时轮播晚一点才换过去。
   * 测「到点」本身的另给 ms：轮播 7 秒自动换只多给 1 秒（换张间隔改长了照样报错），「还没换」「不算」的给 0（到点读一次）
   * @param {string} label @param {number} i @param {number} [ms]
   */
  const expectSlide = async (label, i, ms = WAIT_MS) => {
    const h = await until(hero, (x) => slideIs(x, i), ms);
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
    if ((await until(hero, (x) => x?.over === false))?.over !== false) problems.push('顶栏：滚过首图以后应该变回玻璃');
    await ev('scrollTo(0, 0)');
    if ((await until(hero, (x) => x?.over === true))?.over !== true) problems.push('顶栏：回到顶上应该又是透明的');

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
    await expectSlide('点了第 1 个圆点 6 秒后（重新计时，还没到 7 秒）', 0, 0);
    await sleep(1500);
    h = await expectSlide('点了第 1 个圆点 7.5 秒后', 1, 1000);
    if (h && h.live !== h.lives[0]) problems.push(`自动换到下一张不该播报：播报区是「${h.live}」，应该还是点圆点时的「${h.lives[0]}」`);

    // 暂停：按钮变成「开始自动播放」，7 秒后不换；再按又放
    state.step = '首页：暂停（等 7.5 秒）';
    await click('[data-carousel] [data-play]');
    await sleep(200);
    h = await hero();
    if (h?.play?.state !== 'paused' || h.play.label !== h.play.playLabel) problems.push(`按了暂停：按钮应该是 paused「${h?.play?.playLabel}」，实际 ${h?.play?.state}「${h?.play?.label}」`);
    await sleep(7500);
    await expectSlide('暂停 7.5 秒后', 1, 0);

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
    await expectSlide('切换语言 7.5 秒后', 2, 1000);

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
      const want = Math.min(d.max, Math.max(1, Math.floor((d.width - 40) / d.pitch)) * d.pitch);
      await click('[data-step="1"]');
      // 卡片是平滑滚过去的：读到滚到位为止
      const after = (await until(hero, (x) => Math.abs((x?.deck?.left ?? -99) - want) <= 2))?.deck;
      if (!after || Math.abs(after.left - want) > 2) problems.push(`卡片箭头：按「往后」应该滑到 ${want.toFixed(1)}px，实际 ${after?.left}`);
      if (after && after.left >= after.max - 2 && !after.next) problems.push('卡片箭头：到了最右边，「往后」应该变灰');
      await click('[data-step="-1"]');
      if (((await until(hero, (x) => (x?.deck?.left ?? 99) <= 2))?.deck?.left ?? -1) > 2) problems.push('卡片箭头：按「往前」应该回到最左边');
    }

    // 系统要求减少动态效果：默认暂停
    state.step = '首页：减少动态效果';
    await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await open(`${BASE_PATH}/`, 600);
    h = await hero();
    if (h?.play?.state !== 'paused' || h.play.label !== h.play.playLabel) problems.push(`减少动态效果：应该默认暂停，按钮是「${h?.play?.playLabel}」，实际 ${h?.play?.state}「${h?.play?.label}」`);
    // 自己点了播放再切换语言：接着放，不回到默认的暂停（带过来的状态优先，M4 质检问题 4）
    await click('[data-carousel] [data-play]');
    await sleep(200);
    await doStep('首页：减少动态效果时点了播放再切换语言', () => click('a.lang'));
    first = await ev('window.__agFirst');
    if (first?.play !== 'playing') problems.push(`减少动态效果、自己点了播放后切换语言：新页面应该接着放，实际 ${first?.play}`);
    await click('[data-carousel] [data-play]');
    await sleep(200);
    await doStep('首页：减少动态效果时暂停后切换语言', () => click('a.lang'));
    first = await ev('window.__agFirst');
    if (first?.play !== 'paused') problems.push(`减少动态效果、暂停着切换语言：新页面应该还是暂停，实际 ${first?.play}`);
    // 减少动态效果时切换语言：旧页面盖着，屏幕里的照片都好了才换过去（M4 质检问题 1）。首页首图、精选中间、系列页中间
    for (const [where, path, sel] of /** @type {const} */ ([['首页首图', `${BASE_PATH}/`, null], ['首页精选中间', `${BASE_PATH}/`, '#featured ~ * a[data-cell], [data-lightbox] a[data-cell]'], ['系列页中间', null, '[data-rows] a[data-cell]']])) {
      state.step = `首页：减少动态效果时切换语言（${where}）`;
      await open(path ?? views.seriesPages(createSite(parseCatalog(raw), { basePath: BASE_PATH, resolveImage: () => ({}) }), 'zh').at(-1)?.canonical ?? `${BASE_PATH}/`, 1500);
      if (sel) await ev(`(() => { const c = [...document.querySelectorAll(${JSON.stringify(sel)})]; const t = c[Math.min(5, c.length - 1)]; if (t) scrollTo(0, scrollY + t.getBoundingClientRect().top - 200); })()`);
      await sleep(1200);
      await ev(`sessionStorage.setItem('ag-test-slow-decode', '1')`);
      await doStep(`首页：减少动态效果时切换语言（${where}）`, () => click('a.lang'));
      await sleep(1200);
      const cut = await ev('window.__agCut');
      await ev(`sessionStorage.removeItem('ag-test-slow-decode')`);
      if (!cut?.vt) problems.push(`减少动态效果时切换语言（${where}）：应该有跨页过渡（旧页面盖着等照片），实际没有`);
      else if (!cut.n || cut.done !== cut.n || cut.waited < 250) problems.push(`减少动态效果时切换语言（${where}）：新页面应该等屏幕里的照片解码好了才露出来（解码拖慢 300ms），实际露出来时 ${cut.done} / ${cut.n} 张解码好了，等了 ${cut.waited}ms`);
    }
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
    await expectSlide('手机：只滑了 30px（不算）', 0, 0);
    await swipe(300, 200, -60, 60);
    await expectSlide('手机：斜着滑（横 60、竖 60，不算）', 0, 0);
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
        // 「上一页」「下一页」是什么：链接 A[href]；到头的是不带 href 的 A[role=link][aria-disabled=true]（M4 质检问题 6）
        const kind = (x) => (x ? x.tagName + (x.hasAttribute('href') ? '[href]' : '') + (x.getAttribute('role') ? '[role=' + x.getAttribute('role') + ']' : '') + (x.getAttribute('aria-disabled') ? '[aria-disabled=' + x.getAttribute('aria-disabled') + ']' : '') : null);
        const cur = nav && nav.querySelector('[aria-current="page"]');
        // 页面不够长时滚不到标题处，停在最底下也算对（只有测试构建里每页 6 张时会这样）
        const end = scrollY >= document.documentElement.scrollHeight - innerHeight - 1;
        return { gap: h2 ? h2.getBoundingClientRect().top - bar : null, end, focused: document.activeElement === h2, path: location.pathname, hash: location.hash,
          over: document.querySelector('[data-top]').classList.contains('over'), runs: window.__agBarRuns || [],
          current: cur ? cur.textContent.trim() : null, prev: kind(nav && nav.querySelector('.prev')), next: kind(nav && nav.querySelector('.next')),
          nums: nav ? getComputedStyle(nav.querySelector('.pg-nums')).display : null, of: nav ? getComputedStyle(nav.querySelector('.pg-of')).display : null };
      })()`;
      const OFF = 'A[role=link][aria-disabled=true]';
      const gapOk = (/** @type {any} */ p) => p.gap !== null && (Math.abs(p.gap - 16) <= 1 || (p.end && p.gap > 16));
      await open(`${pageUrl(2)}#${anchor}`, 1200);
      state.step = `翻页：${label}第 2 页`;
      let pg = await ev(PAGER);
      if (!gapOk(pg)) problems.push(`${label}第 2 页：标题应该离顶栏 16px，实际 ${pg.gap}`);
      if (!pg.focused) problems.push(`${label}第 2 页：焦点应该在标题 #${anchor} 上`);
      if (pg.over) problems.push(`${label}第 2 页：停在${label}时顶栏不该透明`);
      if (pg.runs.length) problems.push(`${label}第 2 页：打开时顶栏跑了变色过渡（${pg.runs.join('、')}）`);
      if (pg.current !== '2') problems.push(`${label}第 2 页：当前页应该是 2，实际 ${pg.current}`);
      if (pg.prev !== 'A[href]') problems.push(`${label}第 2 页：「上一页」应该是链接，实际 ${pg.prev}`);
      if (pg.next !== (total > 2 ? 'A[href]' : OFF)) problems.push(`${label}第 2 页：「下一页」应该是${total > 2 ? '链接' : `不能点的 ${OFF}`}，实际 ${pg.next}`);
      await doStep(`翻页：${label}第 2 页按「上一页」`, () => click('nav.pager .prev'));
      pg = await ev(PAGER);
      if (pg.path !== pageUrl(1) || pg.hash !== `#${anchor}`) problems.push(`${label}：按「上一页」应该到 ${pageUrl(1)}#${anchor}，实际 ${pg.path}${pg.hash}`);
      if (!gapOk(pg)) problems.push(`${label}第 1 页：标题应该离顶栏 16px，实际 ${pg.gap}`);
      if (pg.prev !== OFF) problems.push(`${label}第 1 页：「上一页」应该是不能点的 ${OFF}，实际 ${pg.prev}`);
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

/**
 * 七、单张大图（M3：ARCHITECTURE 6.2、8.2「大图和后退」，DESIGN 3.11）里大图开着时的样子和文字
 * 只读：开没开、地址、滚动位置、顶部、说明里看得见的每一块、拍摄参数每一行的每一项（量有没有超出）、焦点、页面锁定、照片大小
 */
const LB_STATE = `(() => {
  const lb = document.querySelector('[data-lb]');
  if (!lb) return null;
  const q = (s) => lb.querySelector(s);
  const vis = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
  const text = (s) => (vis(q(s)) ? q(s).textContent : null);
  const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, width: r.width }; };
  const img = q('[data-lb-ph] img');
  const hint = [...lb.querySelectorAll('.lb-hint > *')].find((e) => e.getClientRects().length);
  const from = q('[data-lb-from]');
  // 下载的是哪一档：在 <source>、<img> 的 srcset 里找和 currentSrc 一样的那一项（naturalWidth 是按 sizes 折算过的，不是文件宽度）
  const candidates = [...lb.querySelectorAll('[data-lb-ph] source, [data-lb-ph] img')].flatMap((el) => (el.getAttribute('srcset') ?? '').split(',').map((c) => c.trim().split(/\\s+/)).filter((c) => c[0]).map(([u, w]) => ({ url: new URL(u, location.href).href, w: parseInt(w, 10) || 0 })));
  const chosen = img ? candidates.find((c) => c.url === img.currentSrc) : undefined;
  return {
    shown: !lb.hidden, open: !lb.hidden && lb.classList.contains('is-open'),
    path: location.pathname, hist: history.length, y: Math.round(scrollY),
    scope: q('[data-lb-scope]').textContent, pos: q('[data-lb-pos]').textContent,
    title: text('[data-lb-title]'), caption: text('[data-lb-caption]'), date: text('[data-lb-date]'), head: vis(q('[data-lb-head]')),
    t: vis(q('[data-lb-title]')) ? box(q('[data-lb-title]')) : null, x: vis(q('[data-lb-date]')) ? box(q('[data-lb-date]')) : null,
    xParts: q('[data-lb-date]').getClientRects().length, c: vis(q('[data-lb-caption]')) ? box(q('[data-lb-caption]')) : null,
    capTop: q('[data-lb-cap]').getBoundingClientRect().top + parseFloat(getComputedStyle(q('[data-lb-cap]')).paddingTop),
    from: vis(from) ? { text: from.textContent, href: from.getAttribute('href') } : null,
    meta: vis(q('[data-lb-meta]')), shot: vis(q('[data-lb-shot]')),
    lines: [...lb.querySelectorAll('[data-lb-line]')].map((l) => ({
      shown: vis(l), items: [...l.children].map((s) => s.textContent),
      clipped: getComputedStyle(l).overflow === 'hidden', over: l.scrollWidth > l.clientWidth + 1,
      outside: [...l.children].filter((s) => { const r = s.getBoundingClientRect(), b = l.getBoundingClientRect(); return r.right > b.right + 1 || r.left < b.left - 1; }).length,
    })),
    live: q('[data-lb-live]').textContent,
    prev: q('[data-lb-step="-1"]').getAttribute('aria-disabled'), next: q('[data-lb-step="1"]').getAttribute('aria-disabled'),
    focusIn: lb.contains(document.activeElement), onLb: document.activeElement === lb,
    activeKey: document.activeElement?.getAttribute('data-key') ?? null,
    locked: document.documentElement.classList.contains('lock'),
    mainInert: document.querySelector('main')?.inert ?? null,
    cap: box(q('[data-lb-cap]')), ph: box(q('[data-lb-ph]')), lbWidth: lb.scrollWidth,
    hintTop: hint ? hint.getBoundingClientRect().top : null, bar: q('.lb-top').getBoundingClientRect().bottom,
    vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio,
    img: img ? { natural: chosen?.w ?? 0, shown: img.getBoundingClientRect().width, on: img.classList.contains('on'), max: Math.max(0, ...candidates.map((c) => c.w)) } : null,
  };
})()`;

/** 第 n 个看得见的格子（从 0 数）在哪个页面范围里 @param {number} n */
const CELL = (n) => `[...document.querySelectorAll('[data-lightbox] a[data-cell]')].filter((c) => c.getClientRects().length)[${n}]`;
/** 这一页的大图脚本接管了格子（格子上有 aria-haspopup）：刚读完、脚本还没跑完时点格子，会当普通链接跳走 */
const LB_READY = `document.readyState === 'complete' && [...document.querySelectorAll('[data-lightbox] a[data-cell]')].some((c) => c.getAttribute('aria-haspopup') === 'dialog')`;
/**
 * 大图开着、做完了打开的动画：is-open 已经加上，页面上没有还在跑的（有尽头的）动画、过渡。
 * 量位置、点里面的按钮以前等它：照片还在从 .985 放大、按钮还在挪时点下去，会点到空处，算成「点任意处」关上了
 */
const LB_IDLE = `(() => { const lb = document.querySelector('[data-lb]');
  return !!lb && !lb.hidden && lb.classList.contains('is-open')
    && !document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime !== Infinity); })()`;
/** 大图关好了：整层藏起来，地址也回到了列表。关闭时 history.back() 的 popstate 到之前，点格子不会打开，下一次打开以前等它 */
const LB_SHUT = `(() => { const lb = document.querySelector('[data-lb]'); return !lb || (lb.hidden && !location.pathname.includes('/p/')); })()`;
/** 大图还完全开着：没藏起来，is-open 也还在 */
const LB_FULLY_OPEN = `(() => { const lb = document.querySelector('[data-lb]'); return !!lb && !lb.hidden && lb.classList.contains('is-open'); })()`;
/** 大图的层已经藏起来了（或者没有大图） */
const LB_HIDDEN = `(() => { const lb = document.querySelector('[data-lb]'); return !lb || lb.hidden; })()`;
/** 大图的层已经藏起来了，地址却还在照片的网址上：关上了，但没回到列表 */
const LB_HIDDEN_AT_PHOTO = `(() => { const lb = document.querySelector('[data-lb]'); return !!lb && lb.hidden && location.pathname.includes('/p/'); })()`;
/** 数画了几帧时，数这么久（毫秒） */
const FRAMES_MS = 500;
/** 数 FRAMES_MS 里画了几帧，前后各看一眼大图的层（见 lbWhy） */
const LB_WHY = `new Promise((done) => {
  const look = () => { const lb = document.querySelector('[data-lb]'); return { layer: !!lb, shown: !!lb && !lb.hidden, isOpen: !!lb && lb.classList.contains('is-open'), pos: lb?.querySelector('[data-lb-pos]')?.textContent ?? '' }; };
  const before = look();
  const from = performance.now();
  let frames = 0;
  let counting = true;
  const tick = () => { if (!counting) return; frames++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  setTimeout(() => { counting = false; done({
    before, after: look(), frames, ms: Math.round(performance.now() - from), visibility: document.visibilityState, focus: document.hasFocus(),
    ready: document.readyState, taken: document.querySelectorAll('[data-lightbox] a[data-cell][aria-haspopup="dialog"]').length, path: location.pathname,
  }); }, ${FRAMES_MS});
})`;
/**
 * 大图没打开时页面是什么样子，接在「大图没有打开」后面，用来分清是网站没去开，还是 Chrome 停了画面
 * （2026-12-21 有一次从某一处开始每次都打不开，原样重跑又都对，当时的输出看不出原因）。
 * 网站点了格子当场把层露出来（去掉 hidden），画两帧以后才加 is-open（src/client/lightbox.js 的 open），所以：
 * - 层露出来了、没有 is-open、画了 0 帧：Chrome 停了画面；
 * - 层还藏着、帧数正常：网站没去开。
 * 对错在读这些以前就定了（没打开就是没打开，读的时候才打开的也算错），不重试；只有报错时才多花 FRAMES_MS
 * @param {(expr: string) => Promise<any>} ev @param {number} since 点格子（按键）的时刻
 */
async function lbWhy(ev, since) {
  const mine = sections.at(-1);
  const waited = `${clock()}${mine ? `，这一段的 Chrome 是 ${clock(mine.at)} 打开的` : ''}；等了 ${((Date.now() - since) / 1000).toFixed(1)} 秒`;
  /** @param {{ layer: boolean, shown: boolean, isOpen: boolean, pos: string }} x */
  const layer = (x) => (x.layer ? `${x.shown ? '露出来了' : '藏着'}、${x.isOpen ? '有' : '没有'} is-open${x.pos ? `、位置「${x.pos}」` : ''}` : '页面上没有');
  try {
    const x = await ev(LB_WHY);
    const [before, after] = [layer(x.before), layer(x.after)];
    return `（${waited}；页面 ${x.visibility}、${x.focus ? '有' : '没有'}焦点、${x.ready}；${x.ms} 毫秒画了 ${x.frames} 帧；大图的层：${before}${after === before ? '' : `，数完帧再看：${after}`}；脚本接管了 ${x.taken} 格；地址 ${x.path}）`;
  } catch (error) {
    return `（${waited}；页面状态读不到：${/** @type {Error} */ (error)?.message ?? error}）`;
  }
}
/**
 * 关大图（按了 Esc、点了照片）以后用：等它关好再往下走，下一次打开以前要等。网站哪里坏了也不在这里每次白等到上限
 * （不然一段里关一两百次大图，每次 4 秒，整个检查会超时，攒下的错误也打不出来）：
 * - 没起作用（命令返回以后再看 0.1 秒，is-open 还在）：网站处理按键、点击时当场去掉 is-open，按键、点击的命令要等页面处理完才返回，
 *   这时 is-open 还在，说明这一下根本没起作用，再等也没用，立刻往下走；
 * - 真正在关的：先等层藏起来，再等地址回到列表。网站在关的那一下就调 history.back()，层要 260 毫秒后才藏起来，
 *   正常时地址早就回来了。这一段里有过一次等到上限，后面藏起来只等 1 秒，地址只读一次；
 * - 往下走以前用后退把它关上、回到列表（网站在 popstate 时按地址关上）：不然大图一直开着、地址一直在照片上，
 *   后面每一次「打开第 i 张」都点不开、都要白等到上限。
 * 每种没关好的情况一段记一条错误（写一共几处）；具体是哪一种关法坏了，由各处「应该关上」「地址应该回到」的检查报
 * @param {(expr: string) => Promise<any>} ev @param {string[]} problems
 */
function lbCloser(ev, problems) {
  /** @type {Record<string, { n: number, at: number }>} */
  const seen = {};
  /** 记一条错误，同一种只记一条、更新几处 @param {string} kind @param {(n: number) => string} say */
  const note = (kind, say) => {
    const x = (seen[kind] ??= { n: 0, at: -1 });
    x.n++;
    if (x.at < 0) x.at = problems.push(say(x.n)) - 1;
    else problems[x.at] = say(x.n);
  };
  let missed = false;
  /** 读到 expr 为真为止：这一段里有过一次等到上限，后面只等 short @param {string} expr @param {number} short */
  const wait = async (expr, short) => {
    const ok = await until(() => ev(expr), Boolean, missed ? short : WAIT_MS);
    if (!ok) missed = true;
    return ok;
  };
  /** 等关好：层藏起来、地址回到列表 */
  const shut = async () => (await wait(LB_HIDDEN, 1000)) && (await wait(LB_SHUT, 0));
  return async () => {
    if ((await until(() => ev(LB_FULLY_OPEN), (v) => v === false, 100)) === true) {
      note('open', (n) => `按 Esc（或点照片）关大图没有起作用，大图还开着：有 ${n} 处（都用后退关上了，后面的检查接着做）`);
      await ev('history.back()');
      await shut();
      return;
    }
    if (await shut()) return;
    if (await until(() => ev(LB_HIDDEN_AT_PHOTO), () => true, 0)) {
      note('path', (n) => `关上大图以后地址没回到列表，还在照片的网址上：有 ${n} 处（都用后退回到了列表，后面的检查接着做）`);
      await ev('history.back()');
      await shut();
    } else note('hide', (n) => `关大图以后大图的层一直没藏起来：有 ${n} 处`);
  };
}
/** 目录开着、滑出来的动画做完了（点里面的链接以前等它） */
const DRAWER_IDLE = `!!document.querySelector('.drawer.is-open') && !document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime !== Infinity)`;

/**
 * 七、单张大图（M3）：
 * - 从系列页、首页精选、全部照片打开（中英文）：地址换成这张照片的网址、多一条历史；范围名、「n / N」、标题行（标题、拍摄年月，哪里都有）、
 *   说明、「来自」（只在精选和全部照片，单独一行）和视图一样；焦点在大图上；页面锁住、后面 inert；读屏播报；格子有 aria-haspopup。
 * - 切换：← →、左右按钮；到头不循环、按钮变灰；地址只换不加；播报。手机上左右滑动（短的、偏竖的不算），刚滑过的点击不算。
 * - 关闭：Esc、「关闭」、点照片；回到原来的滚动位置，焦点回到点开的那一格（中间翻过别的也一样）；前进键又打开。点左右按钮不关。Tab 只在大图里转。
 * - 后退（8.2 的 5 个用例）：「来自 X」→ 后退回到 A、大图关着、滚动不变；再后退离开 A；切换几张后后退直接关上；
 *   按着 Cmd（Ctrl）点「来自 X」：新标签页打开、大图不动，新标签页的「返回」写「返回首页」；X 上的「返回」写 A 的名字，点了回到 A。
 * - 大图开着时刷新：是单张大图页，Esc 回到 A。
 * - 单张大图页（DESIGN 3.11 单张大图页）：直接打开，← → 去前后一张（不加历史），语言按钮去另一种语言的同一张；
 *   「关闭」、Esc：从本站来的后退（换了几张以后也是），从别的网站来的去所在列表，刷新再切换语言以后去另一种语言的列表；
 *   到头的按钮是不带 href 的 a[role=link][aria-disabled=true]，点了不动；320 宽时顶部一行只缩范围名（大图也一样）；
 *   没有脚本时格子、上一张下一张、「关闭」都是普通链接，手机上上一张、下一张在底部（离底边 40px，左右 --pad），提示不出现。
 * - 标题行（DESIGN 3.11，用户 2026-12-11 选位置 1）：有标题有年月、没标题有年月、有标题没年月、两样都没有，英文长标题时年月整个换行，
 *   1280、390、320 × 中英文；年月和标题按基线对齐、间距 10px，说明的上边距；单张大图页上年月不在 h1 里，没有标题时 h1 只给读屏。
 * - 拍摄参数（DESIGN 3.11，用户 2026-12-11 定）：全有、部分、全缺、超长镜头名，竖图、横图，1280、390、320 宽，中英文：
 *   缺的行不出现、两行都缺整块不出现，每一项都在行里、不超出，说明不压到手机底部的提示、不超出屏幕。真数据里有参数的照片，大图和单张大图页上的两行和视图一样。
 * - 1280 宽每一张照片：开着的大图和单张大图页留给说明的高度（--capH）一样（大图打开时的缩放不算进去，质检 M3 供参考 5）。
 * - 清晰度：大图下载的那一档不小于「显示宽 × 屏幕倍数」（已经是最大一档的除外）。
 * @param {string} chrome @param {string} base @param {unknown} raw catalog.json
 */
async function runLightbox(chrome, base, raw) {
  /** @type {string[]} */
  const problems = track('单张大图');
  /** @type {string[]} */
  const notes = [];
  let checked = 0;
  const site = createSite(parseCatalog(raw), { basePath: BASE_PATH, resolveImage: () => ({}) });
  begin('单张大图', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, open, viewport } = await page(b, base, { noFrames: false, section: '单张大图' });
  track('单张大图 · 控制台', errors);
  const lb = async () => /** @type {any} */ (await ev(LB_STATE));
  /** 反复读大图，读到 ok 为止（最多 WAIT_MS），返回最后一次读到的 @param {(s: any) => unknown} ok */
  const lbUntil = (ok) => until(lb, (s) => !!s && ok(s));
  /** 等大图开着、动画做完再读（量位置、点里面的按钮以前） */
  const lbIdle = async () => {
    await until(() => ev(LB_IDLE), Boolean);
    return lb();
  };
  /** 等大图关好（整层藏起来、地址回到列表）。浏览器后退以后用：popstate 是过一会儿才到的，命令返回时大图可能还开着 */
  const lbShut = () => until(() => ev(LB_SHUT), Boolean);
  /** 按了 Esc、点了照片以后用：真正在关的才等，没起作用的立刻往下走（见 lbCloser） */
  const lbClose = lbCloser(ev, problems);
  /** 等这一页的大图脚本接管了格子 */
  const lbReady = () => until(() => ev(LB_READY), Boolean);
  /** 最近一次点格子、按键的时刻：大图没打开时报等了多久 */
  let asked = Date.now();
  /** 点开第 n 格（等脚本接管了再点），等大图开好 @param {number} n */
  const openAt = async (n) => {
    await lbReady();
    asked = Date.now();
    await tap(CELL(n));
    return lbIdle();
  };
  const mac = process.platform === 'darwin';
  /** 按完停一下再做下一个动作；要读结果的地方不靠这一下，用 lbUntil 等 @param {string} key @param {number} vk @param {number} [modifiers] */
  const press = async (key, vk, modifiers = 0) => {
    for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: vk, modifiers });
    await sleep(450);
  };
  /** 用鼠标点一个元素的中间（expr 是取元素的表达式）；modifiers：4 是 Cmd，2 是 Ctrl @param {string} expr @param {number} [modifiers] */
  const tap = async (expr, modifiers = 0) => {
    const at = await ev(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (!at) {
      problems.push(`${state.step}：页面上找不到要点的元素（${expr.slice(0, 60)}）`);
      return;
    }
    for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1, modifiers });
    await sleep(600);
  };
  /** 等跳到别的页面（地址变了、读完了） @param {string} from */
  const arrive = async (from) => {
    const now = async (/** @type {string} */ x) => String((await ev(x).catch(() => '')) ?? '');
    for (let i = 0; i < 50 && (await now('location.pathname + "|" + document.readyState')).startsWith(`${from}|`); i++) await sleep(100);
    for (let i = 0; i < 50 && (await now('document.readyState')) !== 'complete'; i++) await sleep(100);
    await sleep(700);
  };
  /** @param {string} p */
  const go = async (p) => {
    const from = await ev('location.pathname');
    await ev(`history.${p}()`);
    await arrive(from);
  };
  /** 等页面空闲：画完两帧、没有还在跑的（有尽头的）动画。最多等 3 秒：不画帧时定时器照样到点 */
  const settled = () =>
    ev(`new Promise((done) => {
      const until = Date.now() + 3000;
      const timer = setTimeout(() => done(false), 3000);
      const busy = () => document.getAnimations().some((a) => a.playState === 'running' && a.effect && a.effect.getComputedTiming().endTime !== Infinity);
      const check = () => requestAnimationFrame(() => requestAnimationFrame(() => {
        if (busy() && Date.now() < until) return check();
        clearTimeout(timer);
        done(true);
      }));
      check();
    })`);
  /** 一下滑动的触摸事件，每一条最多等 TOUCH_WAIT_MS @param {number} x @param {number} y @param {number} dx @param {number} dy */
  const touches = async (x, y, dx, dy) => {
    const o = { timeout: TOUCH_WAIT_MS };
    await b.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }, o);
    for (let k = 1; k <= 4; k++) await b.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 4, y: y + (dy * k) / 4 }] }, o);
    await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, o);
  };
  /**
   * 手指滑：先等页面空闲再滑。
   * Chrome 偶尔一直不回应某一条触摸事件（M5 质检 D 轮问题 3：测试构建上跑 3 次卡 2 次）：
   * 等 TOUCH_WAIT_MS 没回应就取消这一下（touchCancel），等页面空闲后整个重滑一次，记进备注；重滑还不回应，照旧报错退出。
   * 判断一条没变：滑完以后照样要查换没换张、点了关没关
   * @param {number} x @param {number} y @param {number} dx @param {number} dy
   */
  const swipe = async (x, y, dx, dy) => {
    await settled();
    try {
      await touches(x, y, dx, dy);
    } catch (error) {
      if (!String(/** @type {Error} */ (error)?.message).startsWith('Chrome 没有回应 Input.dispatchTouchEvent')) throw error;
      notes.push(`${state.step}：Chrome ${TOUCH_WAIT_MS / 1000} 秒没回应触摸事件，取消这一下以后重滑了一次`);
      await b.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }, { timeout: TOUCH_WAIT_MS }).catch(() => {});
      await settled();
      await touches(x, y, dx, dy);
    }
  };
  /** @param {string} label @param {boolean} ok @param {string} detail */
  const expect = (label, ok, detail) => {
    checked += 1;
    if (!ok) problems.push(`${label}：${detail}`);
  };

  /**
   * 打开以后对照视图：范围名、位置、标题、说明、「来自」、拍摄年月、拍摄参数
   * @param {string} label @param {any} s 大图的样子 @param {{ scope: string, n: number, total: number, cell: import('../src/views/cells.js').PhotoCellView, locale: 'zh' | 'en' }} want
   */
  const sameAsView = async (label, s, { scope, n, total, cell, locale }) => {
    const ui = UI[locale];
    expect(label, s?.open === true, `大图没有打开${s?.open ? '' : await lbWhy(ev, asked)}`);
    if (!s?.open) return;
    expect(label, s.path === cell.href, `地址应该是 ${cell.href}，实际 ${s.path}`);
    expect(label, s.scope === scope, `范围名应该是「${scope}」，实际「${s.scope}」`);
    expect(label, s.pos === `${n} / ${total}`, `位置应该是「${n} / ${total}」，实际「${s.pos}」`);
    expect(label, s.title === (cell.title?.text ?? null), `标题应该是「${cell.title?.text ?? '没有'}」，实际「${s.title ?? '没有'}」`);
    expect(label, s.caption === (cell.caption ? cell.caption.paragraphs.join('') : null), `说明不对：「${s.caption ?? '没有'}」`);
    const from = cell.from ? ui.fromSeries(cell.from.title.text) : null;
    expect(label, (s.from?.text ?? null) === from && (!from || s.from.href === cell.from?.href), `「来自」应该是「${from ?? '没有'}」，实际「${s.from?.text ?? '没有'}」`);
    expect(label, s.date === (cell.date ?? null), `拍摄年月应该是「${cell.date ?? '没有'}」，实际「${s.date ?? '没有'}」`);
    expect(label, s.head === Boolean(cell.title || cell.date), `标题行${cell.title || cell.date ? '应该有' : '没有标题、没有年月时不该出现'}`);
    expect(label, s.meta === Boolean(from), `「来自」那一行${from ? '应该有' : '没有「来自」时不该出现'}`);
    const want = [cell.shot?.exposure ?? [], cell.shot?.gear ?? []];
    expect(label, s.shot === Boolean(cell.shot), `拍摄参数${cell.shot ? '应该有' : '没有时整块不该出现'}`);
    s.lines.forEach((/** @type {any} */ l, /** @type {number} */ i) => {
      expect(label, l.shown === want[i].length > 0 && (!l.shown || JSON.stringify(l.items) === JSON.stringify(want[i])), `拍摄参数第 ${i + 1} 行应该是 ${want[i].length ? JSON.stringify(want[i]) : '没有'}，实际 ${l.shown ? (l.items.length ? JSON.stringify(l.items) : '一行空的') : '没有'}`);
    });
  };

  /** @param {'zh' | 'en'} locale */
  const lists = (locale) => {
    const ui = UI[locale];
    const series = views.seriesPages(site, locale)[0];
    const home = views.homePages(site, locale)[0];
    const all = views.allPhotosPages(site, locale)[0];
    return [
      { name: '系列页', path: series.canonical, scope: series.heading.text, cells: series.cells },
      { name: '首页精选', path: home.canonical, scope: ui.featured, cells: home.featured.cells },
      { name: '全部照片', path: all.canonical, scope: ui.allPhotos, cells: all.years.flatMap((y) => y.cells) },
    ].filter((l) => l.cells.length > 0);
  };
  const start = `${BASE_PATH}/about/`;

  try {
    // ── 从三种页面打开、切换、关闭（中英文，1280 宽） ──
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      for (const list of lists(locale)) {
        const label = `${list.name}（${locale}）`;
        await viewport(1280, 800);
        await open(list.path);
        state.step = `单张大图：${label} 打开`;
        const haspopup = await until(() => ev(`[...document.querySelectorAll('[data-lightbox] a[data-cell]')].every((c) => c.getAttribute('aria-haspopup') === 'dialog')`), Boolean);
        expect(label, haspopup === true, '格子上应该有 aria-haspopup="dialog"（有脚本时）');
        const k = Math.min(1, list.cells.length - 1);
        await ev(`(() => { const c = ${CELL(k)}; c.scrollIntoView({ block: 'center' }); })()`);
        await sleep(300);
        const before = await ev('({ y: Math.round(scrollY), hist: history.length })');
        const title = list.cells[k].title?.text;
        const opened = UI[locale].photoOpened(k + 1, list.cells.length, title ? UI[locale].titleSep + title : '');
        asked = Date.now();
        await tap(CELL(k));
        // 播报是打开 60 毫秒后才写进去的：读到这一句为止
        let s = await lbUntil((x) => x.open && x.live === opened);
        await sameAsView(`${label} 打开第 ${k + 1} 张`, s, { scope: list.scope, n: k + 1, total: list.cells.length, cell: list.cells[k], locale });
        expect(label, s?.hist === before.hist + 1, `打开应该多一条历史（${before.hist} → ${before.hist + 1}），实际 ${s?.hist}`);
        expect(label, s?.onLb === true, '打开后焦点应该在大图上');
        expect(label, s?.locked === true && s?.mainInert === true, '打开后页面应该锁住、后面的内容 inert');
        expect(label, s?.live === opened, `打开时应该播报「${opened}」，实际「${s?.live}」`);

        // 切换：→、按钮、←；地址只换不加
        state.step = `单张大图：${label} 切换`;
        if (list.cells.length > k + 1) {
          const t2 = list.cells[k + 1].title?.text;
          const switched = UI[locale].photoOf(k + 2, list.cells.length, t2 ? UI[locale].titleSep + t2 : '');
          asked = Date.now();
          await press('ArrowRight', 39);
          s = await lbUntil((x) => x.pos === `${k + 2} / ${list.cells.length}` && x.live === switched);
          await sameAsView(`${label} 按 →`, s, { scope: list.scope, n: k + 2, total: list.cells.length, cell: list.cells[k + 1], locale });
          expect(label, s?.hist === before.hist + 1, `切换不该加历史，实际 ${s?.hist}`);
          expect(label, s?.live === switched, `切换后应该播报「${switched}」，实际「${s?.live}」`);
          await lbIdle();
          asked = Date.now();
          await tap(`document.querySelector('[data-lb] [data-lb-step="-1"]')`);
          s = await lbUntil((x) => x.pos === `${k + 1} / ${list.cells.length}`);
          await sameAsView(`${label} 点「上一张」`, s, { scope: list.scope, n: k + 1, total: list.cells.length, cell: list.cells[k], locale });
        }
        await press('ArrowLeft', 37);
        await press('ArrowLeft', 37);
        s = await lbUntil((x) => x.pos === `1 / ${list.cells.length}` && x.prev === 'true');
        expect(label, s?.pos === `1 / ${list.cells.length}` && s?.prev === 'true' && s?.open, `到第一张不循环、「上一张」变灰：位置「${s?.pos}」、aria-disabled=${s?.prev}`);
        // Tab 只在大图里转
        for (let i = 0; i < 5; i++) await press('Tab', 9);
        expect(label, (await lb())?.focusIn === true, '按 Tab 焦点跑出了大图');

        // 关闭：Esc；回到原来的位置，焦点回到点开的那一格
        state.step = `单张大图：${label} 关闭`;
        await press('Escape', 27);
        s = await lbUntil((x) => x.shown === false && x.path === list.path);
        expect(label, s?.shown === false && s.path === list.path, `按 Esc 应该关上、回到 ${list.path}，实际 ${s?.shown ? '还开着' : '关了'}、${s?.path}`);
        expect(label, s?.y === before.y, `关上后滚动位置应该是 ${before.y}，实际 ${s?.y}`);
        expect(label, s?.activeKey === list.cells[k].key, `关上后焦点应该回到点开的那一格（${list.cells[k].key}），实际 ${s?.activeKey}`);
        expect(label, s?.locked === false && s?.mainInert === false, '关上后页面应该解锁、不再 inert');
        // 前进键：又打开那一张（关上前停在第 1 张）
        asked = Date.now();
        await go('forward');
        s = await lbUntil((x) => x.open && x.path === list.cells[0].href);
        expect(label, s?.open === true && s.path === list.cells[0].href, `关上后按前进应该又打开 ${list.cells[0].href}，实际 ${s?.open ? s.path : `没打开${await lbWhy(ev, asked)}`}`);
        await go('back');
        await lbShut();
        // 点左右按钮不关（换到第 2 张时还开着）；点照片关上；「关闭」关上
        await openAt(0);
        await tap(`document.querySelector('[data-lb] [data-lb-step="1"]')`);
        s = await lbUntil((x) => x.pos === `2 / ${list.cells.length}`);
        expect(label, s?.open === true && s.pos === `2 / ${list.cells.length}`, `点「下一张」应该换到第 2 张、不关上大图，实际「${s?.pos}」、${s?.open ? '开着' : '关了'}`);
        await lbIdle();
        await tap(`document.querySelector('[data-lb] [data-lb-ph]')`);
        expect(label, (await lbUntil((x) => x.shown === false))?.shown === false, '点照片应该关上大图');
        await lbClose();
        await openAt(0);
        await tap(`document.querySelector('[data-lb] .lb-close')`);
        s = await lbUntil((x) => x.shown === false && x.path === list.path);
        expect(label, s?.shown === false && s.path === list.path, '点「关闭」应该关上大图、回到原来的地址');
      }
    }

    // ── 后退（8.2 的 5 个用例），中文 ──
    const [seriesList, featuredList, allList] = ['系列页', '首页精选', '全部照片'].map((n) => lists('zh').find((l) => l.name === n));
    for (const [list, label] of /** @type {const} */ ([[featuredList, '首页精选'], [allList, '全部照片']])) {
      if (!list) continue;
      const k = list.cells.findIndex((c) => c.from);
      if (k < 0) continue;
      const cell = list.cells[k];
      const x = /** @type {{ href: string }} */ (cell.from).href;
      // 1、2：打开 → 「来自 X」→ 后退：回到 A、关着、滚动不变；再后退离开 A
      state.step = `单张大图：后退 1、2（${label}）`;
      await viewport(1280, 800);
      await open(start);
      await open(list.path);
      await ev(`(() => { const c = ${CELL(k)}; c.scrollIntoView({ block: 'center' }); })()`);
      await sleep(300);
      const a = await ev('({ y: Math.round(scrollY), hist: history.length, name: document.documentElement.dataset.pageName })');
      // 5：X 上的「返回」写 A 的名字
      const backText = UI.zh.backTo(a.name);
      await openAt(k);
      await tap(`document.querySelector('[data-lb] [data-lb-from]')`);
      await arrive(cell.href);
      const there = await until(() => ev(`({ path: location.pathname, hist: history.length, back: document.querySelector('a[data-back]')?.textContent?.trim() })`), (t) => t?.path === x && t.back === backText);
      expect(`后退 1（${label}）`, there?.path === x && there.hist === a.hist + 1, `点「来自」应该到 ${x}，历史是 [A, X]（${a.hist + 1} 条），实际 ${there?.path}、${there?.hist} 条`);
      expect(`后退 5（${label}）`, there?.back === backText, `X 上的「返回」应该是「${backText}」，实际「${there?.back}」`);
      await go('back');
      let s = await lbUntil((t) => t.path === list.path && t.shown === false && t.y === a.y);
      expect(`后退 1（${label}）`, s?.path === list.path && s?.shown === false && s?.y === a.y, `后退应该回到 ${list.path}、大图关着、滚动 ${a.y}，实际 ${s?.path}、${s?.shown ? '开着' : '关着'}、${s?.y}`);
      await go('back');
      const left = await until(() => ev('location.pathname'), (p) => p === start);
      expect(`后退 2（${label}）`, left === start, `再后退应该离开 A 回到 ${start}，实际 ${left}（在 A 停了两次？）`);
      // 5（接着）：打开 → 「来自 X」→ 在 X 上点「返回」：回到 A
      state.step = `单张大图：后退 5（${label}）`;
      await go('forward');
      await openAt(k);
      await tap(`document.querySelector('[data-lb] [data-lb-from]')`);
      await arrive(cell.href);
      await tap(`document.querySelector('a[data-back]')`);
      await arrive(x);
      s = await lbUntil((t) => t.path === list.path && t.shown === false);
      expect(`后退 5（${label}）`, s?.path === list.path && s?.shown === false, `在 X 上点「返回」应该回到 ${list.path}、大图关着，实际 ${s?.path}、${s?.shown ? '开着' : '关着'}`);
    }

    // 4：按着 Cmd（Ctrl）点「来自 X」：新标签页打开，原来的大图不动；新标签页的「返回」写「返回首页」
    if (featuredList) {
      const k = featuredList.cells.findIndex((c) => c.from);
      if (k >= 0) {
        state.step = '单张大图：后退 4（按着 Cmd 点「来自」）';
        const x = /** @type {{ href: string }} */ (featuredList.cells[k].from).href;
        await b.sendTo('Target.setDiscoverTargets', { discover: true });
        /** @type {string[]} */
        const created = [];
        b.on((d) => {
          if (d.method === 'Target.targetCreated' && d.params.targetInfo.type === 'page' && d.params.targetInfo.url.includes(x)) created.push(d.params.targetInfo.targetId);
        });
        await open(featuredList.path);
        // 等大图开好再点「来自」：还在放大时「来自」还在挪，点下去会点到空处，大图被当成「点任意处」关上
        const before = await openAt(k);
        await tap(`document.querySelector('[data-lb] [data-lb-from]')`, mac ? 4 : 2);
        await until(async () => created.length, Boolean);
        expect('后退 4', created.length === 1, `按着 ${mac ? 'Cmd' : 'Ctrl'} 点「来自」应该在新标签页打开 ${x}，实际开了 ${created.length} 个`);
        if (created.length) {
          const att = await b.sendTo('Target.attachToTarget', { targetId: created[0], flatten: true });
          const sid = att.result?.sessionId;
          let text;
          for (let i = 0; i < 50 && !text; i++) {
            await sleep(100);
            const r = await b.sendTo('Runtime.evaluate', { expression: `document.readyState === 'complete' ? document.querySelector('a[data-back]')?.textContent?.trim() : undefined`, returnByValue: true }, sid);
            text = r.result?.result?.value;
          }
          const want = UI.zh.backTo(UI.zh.home);
          expect('后退 4', text === want, `新标签页的「返回」应该是「${want}」，实际「${text}」`);
          await b.sendTo('Target.closeTarget', { targetId: created[0] });
        }
        // 新标签页读完了再看原来的大图：要是错把这一下也当成普通点击，这时候早已关上、跳走了
        const after = await lb();
        expect('后退 4', after?.open === true && after.path === before?.path, `原来的大图应该还开着、地址不变，实际 ${after?.open ? '开着' : '关了'}、${after?.path}`);
        await b.sendTo('Target.setDiscoverTargets', { discover: false });
        await press('Escape', 27);
        await lbClose();
      }
    }

    // 3：打开 → 切换几张 → 后退：直接关上，不会一张一张退
    if (seriesList && seriesList.cells.length > 3) {
      state.step = '单张大图：后退 3（切换几张后后退）';
      await open(start);
      await open(seriesList.path);
      await openAt(0);
      for (let i = 0; i < 3; i++) await press('ArrowRight', 39);
      await lbUntil((x) => x.pos === `4 / ${seriesList.cells.length}`);
      await go('back');
      const s = await lbUntil((x) => x.path === seriesList.path && x.shown === false);
      expect('后退 3', s?.path === seriesList.path && s?.shown === false, `切换几张后后退应该直接关上、回到 ${seriesList.path}，实际 ${s?.path}、${s?.shown ? '开着' : '关着'}`);
      await go('back');
      expect('后退 3', (await until(() => ev('location.pathname'), (p) => p === start)) === start, '再后退应该离开 A');

      // 大图开着时刷新：是单张大图页；Esc 回到 A
      state.step = '单张大图：开着时刷新';
      await go('forward');
      await lbReady();
      await tap(CELL(1));
      await lbUntil((x) => x.open && x.path === seriesList.cells[1].href);
      await b.send('Page.reload');
      await arrive('');
      const r = await until(() => ev(`({ path: location.pathname, page: !!document.querySelector('main[data-photo-page]') })`), (v) => v?.page === true && v.path === seriesList.cells[1].href);
      expect('刷新', r?.page === true && r.path === seriesList.cells[1].href, `大图开着时刷新应该是单张大图页 ${seriesList.cells[1].href}，实际 ${r?.path}（${r?.page ? '是' : '不是'}单张大图页）`);
      await press('Escape', 27);
      await arrive(r?.path ?? '');
      // 后退到 A 是同一个文档里的后退（只换地址），单张大图页接着重新读 A：等 A 读出来、大图关着
      const back = await lbUntil((x) => x.path === seriesList.path && x.shown === false);
      expect('刷新', back?.path === seriesList.path && back?.shown === false, `刷新后按 Esc 应该后退回 ${seriesList.path}，实际 ${back?.path}`);
    }

    // ── 单张大图页：直接打开 ──
    if (seriesList && seriesList.cells.length > 1) {
      state.step = '单张大图页：直接打开';
      const first = seriesList.cells[0];
      await open(start);
      await open(first.href);
      const h0 = await ev('history.length');
      await press('ArrowRight', 39);
      await arrive(first.href);
      const p1 = await until(() => ev('({ path: location.pathname, hist: history.length })'), (v) => v?.path === seriesList.cells[1].href);
      expect('单张大图页', p1?.path === seriesList.cells[1].href && p1.hist === h0, `按 → 应该换到 ${seriesList.cells[1].href}、不加历史，实际 ${p1?.path}、${h0} → ${p1?.hist}`);
      await tap(`document.querySelector('a[data-lang-switch]')`);
      await arrive(p1?.path ?? '');
      const enHref = views.photoPages(site, 'en').find((v) => v.id === seriesList.cells[1].id)?.canonical;
      const en = await until(() => ev('location.pathname'), (v) => v === enHref);
      expect('单张大图页', en === enHref, `语言按钮应该去 ${enHref}，实际 ${en}`);
      await press('Escape', 27);
      await arrive(en);
      const listEn = lists('en').find((l) => l.name === '系列页')?.path;
      expect('单张大图页', (await until(() => ev('location.pathname'), (v) => v === listEn)) === listEn, `直接打开时按 Esc 应该去所在列表 ${listEn}`);
    }

    // ── 单张大图页的「关闭」（DESIGN 3.11、3.8）：从本站来的后退，从外面来的去所在列表；换到前后一张以后照旧 ──
    if (seriesList && seriesList.cells.length > 2) {
      const [c0, c1] = seriesList.cells;
      state.step = '单张大图页：从本站来的「关闭」';
      await viewport(1280, 800);
      await open(start);
      await open(seriesList.path);
      await ev(`location.href = ${JSON.stringify(c0.href)}`);
      await arrive(seriesList.path);
      await press('ArrowRight', 39);
      await arrive(c0.href);
      await press('Escape', 27);
      await arrive(c1.href);
      let at = await until(() => ev('location.pathname'), (v) => v === seriesList.path);
      expect('单张大图页「关闭」', at === seriesList.path, `从系列页过来、换到下一张以后按 Esc，应该后退回 ${seriesList.path}，实际 ${at}`);
      await go('back');
      at = await until(() => ev('location.pathname'), (v) => v === start);
      expect('单张大图页「关闭」', at === start, `是后退回去的，再后退应该到 ${start}，实际 ${at}（「关闭」加了一条历史？）`);

      state.step = '单张大图页：从外面来的「关闭」';
      await open(start);
      await b.send('Page.navigate', { url: base + c0.href, referrer: 'https://example.com/' });
      await arrive(start);
      await press('ArrowRight', 39);
      await arrive(c0.href);
      await tap(`document.querySelector('a[data-photo-close]')`);
      await arrive(c1.href);
      at = await until(() => ev('({ path: location.pathname, ref: document.referrer })'), (v) => v?.path === seriesList.path && v.ref.endsWith(c1.href));
      expect('单张大图页「关闭」', at?.path === seriesList.path && at.ref.endsWith(c1.href), `从别的网站过来、换到下一张以后点「关闭」，应该去所在列表 ${seriesList.path}（不后退），实际 ${at?.path}`);

      state.step = '单张大图页：到头的那一个';
      await open(c0.href);
      const off = await ev(`(() => { const a = document.querySelector('[data-photo-step="-1"]'); return a && { tag: a.tagName, href: a.hasAttribute('href'), role: a.getAttribute('role'), dis: a.getAttribute('aria-disabled'), label: a.getAttribute('aria-label'), o: getComputedStyle(a).opacity }; })()`);
      expect('单张大图页到头', off?.tag === 'A' && !off.href && off.role === 'link' && off.dis === 'true' && !!off.label && off.o === '0.25', `第一张的「上一张」应该是不带 href 的 a，role="link" aria-disabled="true"，留着 aria-label，透明度 .25，实际 ${JSON.stringify(off)}`);
      // 这一下什么也不该发生：没有可等的结果，照旧点完停一下再看
      await tap(`document.querySelector('[data-photo-step="-1"]')`);
      expect('单张大图页到头', (await ev('location.pathname')) === c0.href, '点变灰的「上一张」不该跳走，也不算「点任意处关闭」');

      // 大图开着时刷新 → 切换语言 → 「关闭」：去另一种语言的所在列表（刚切换了语言的不算从本站来的）
      state.step = '单张大图页：刷新、切换语言后「关闭」';
      await open(seriesList.path);
      await lbReady();
      await tap(CELL(1));
      await lbUntil((x) => x.open && x.path === c1.href);
      await b.send('Page.reload');
      await arrive('');
      await until(() => ev(`document.readyState === 'complete' && !!document.querySelector('main[data-photo-page]')`), Boolean);
      await tap(`document.querySelector('a[data-lang-switch]')`);
      await arrive(c1.href);
      await press('Escape', 27);
      const enPhoto = views.photoPages(site, 'en').find((v) => v.id === c1.id)?.canonical ?? '';
      await arrive(enPhoto);
      const listEn = lists('en').find((l) => l.name === '系列页')?.path;
      at = await until(() => ev('location.pathname'), (v) => v === listEn);
      expect('单张大图页「关闭」', at === listEn, `从大图刷新、切换语言以后按 Esc，应该去英文的所在列表 ${listEn}，实际 ${at}`);

      // 顶部一行放不下时只动范围名（单张大图页、开着的大图都是）：手机上折成两行，还放不下才在第二行末尾加省略号（M3 质检问题 3）
      for (const where of ['单张大图页', '大图']) {
        state.step = `${where}：顶部一行放不下`;
        await viewport(320, 568);
        const long = 'A Very Long Series Name That Cannot Fit · Shanghai Summer Nights';
        if (where === '单张大图页') {
          await open(c1.href);
          await ev(`document.querySelector('.lb-scope > span').textContent = ${JSON.stringify(long)}`);
        } else {
          await open(seriesList.path);
          await ev(`document.querySelector('[data-lightbox]').dataset.lightbox = ${JSON.stringify(long)}`);
          await openAt(1);
        }
        const top = await ev(`(() => {
          const root = document.querySelector('[data-photo-page], [data-lb]:not([hidden])');
          const q = (s) => root.querySelector(s);
          const r = (e) => e.getBoundingClientRect();
          const sc = q('.lb-scope > span'), i = q('.lb-i'), cl = q('.lb-close'), lang = q('.lb-top .lang');
          const next = lang ?? cl;
          const lines = Math.round(r(sc).height / parseFloat(getComputedStyle(sc).lineHeight));
          return { cut: lines === 2 && sc.scrollHeight > sc.clientHeight + 1 && getComputedStyle(sc).webkitLineClamp === '2', i: i.scrollWidth <= i.clientWidth + 1 && r(i).right <= r(next).left,
            close: r(cl).right <= innerWidth + 0.5 && r(cl).height <= 45, lang: !lang || (lang.scrollWidth <= lang.clientWidth + 1 && r(lang).height <= 45), over: document.documentElement.scrollWidth <= innerWidth };
        })()`);
        expect(`${where}顶部一行`, top.cut && top.i && top.close && top.lang && top.over, `320 宽、范围名很长时，应该只有范围名折成两行、第二行末尾加省略号，「n / N」、语言按钮、「关闭」完整不折行、不超出屏幕：${JSON.stringify(top)}`);
        if (where === '大图') {
          await press('Escape', 27);
          await lbClose();
        }
      }
      await viewport(1280, 800);
    }

    // ── 没有脚本：格子、上一张下一张、「关闭」都是普通链接 ──
    if (seriesList && seriesList.cells.length > 1) {
      state.step = '单张大图：没有脚本';
      await b.send('Emulation.setScriptExecutionDisabled', { value: true });
      try {
        await open(seriesList.path);
        const clickNoJs = async (/** @type {string} */ sel) => {
          const at = (await b.send('Runtime.evaluate', { expression: `(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`, returnByValue: true })).result?.result?.value;
          const from = (await b.send('Runtime.evaluate', { expression: 'location.pathname', returnByValue: true })).result?.result?.value;
          for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: 1 });
          for (let i = 0; i < 50; i++) {
            await sleep(100);
            const now = (await b.send('Runtime.evaluate', { expression: 'location.pathname + "|" + document.readyState', returnByValue: true })).result?.result?.value;
            if (now && !now.startsWith(`${from}|`) && now.endsWith('|complete')) break;
          }
          // 刚读完的页面，Chrome 画出第一帧以前不接收点击
          await sleep(600);
          return (await b.send('Runtime.evaluate', { expression: `({ path: location.pathname, h1: document.querySelector('h1')?.textContent })`, returnByValue: true })).result?.result?.value;
        };
        let r = await clickNoJs('[data-lightbox] a[data-cell]');
        expect('没有脚本', r?.path === seriesList.cells[0].href, `点格子应该去 ${seriesList.cells[0].href}，实际 ${r?.path}`);
        const h1 = views.photoPages(site, 'zh').find((v) => v.id === seriesList.cells[0].id)?.pageName;
        expect('没有脚本', r?.h1 === h1, `单张大图页的 h1 应该是「${h1}」，实际「${r?.h1}」`);
        r = await clickNoJs('a[data-photo-step="1"]');
        expect('没有脚本', r?.path === seriesList.cells[1].href, `点「下一张」应该去 ${seriesList.cells[1].href}，实际 ${r?.path}`);
        r = await clickNoJs('a[data-photo-close]');
        expect('没有脚本', r?.path === seriesList.path, `点「关闭」应该去 ${seriesList.path}，实际 ${r?.path}`);
        // 手机上没有脚本：上一张、下一张在底部（离底边 40px，左右各离边 --pad），不压在照片上；提示不显示
        for (const width of [390, 320]) {
          await viewport(width, width === 320 ? 568 : 844);
          await open(seriesList.cells[1].href);
          const m = (await b.send('Runtime.evaluate', { returnByValue: true, expression: `(() => {
            const r = (s) => document.querySelector(s).getBoundingClientRect();
            const p = r('.lb-prev'), n = r('.lb-next'), ph = r('.lb-ph'), page = r('main[data-photo-page]');
            const probe = document.querySelector('main[data-photo-page]').appendChild(document.createElement('i'));
            probe.style.cssText = 'position:absolute;width:var(--pad)';
            const pad = probe.getBoundingClientRect().width;
            probe.remove();
            return { shown: p.width === 48 && n.width === 48, bottom: [page.bottom - p.bottom, page.bottom - n.bottom], left: p.left, right: innerWidth - n.right, pad,
              clear: ph.bottom <= Math.min(p.top, n.top), hint: getComputedStyle(document.querySelector('.lb-hint')).visibility, over: document.documentElement.scrollWidth <= innerWidth };
          })()` })).result?.result?.value;
          expect(`没有脚本 ${width} 宽`, m?.shown && m.bottom.every((/** @type {number} */ x) => Math.abs(x - 40) < 1) && Math.abs(m.left - m.pad) < 1 && Math.abs(m.right - m.pad) < 1 && m.clear && m.hint === 'hidden' && m.over,
            `上一张、下一张应该在底部离底边 40px、左右离边 --pad，不压在照片上，提示不显示：${JSON.stringify(m)}`);
        }
        await viewport(1280, 800);
      } finally {
        await b.send('Emulation.setScriptExecutionDisabled', { value: false });
      }
    }

    // ── 手机：左右滑动、刚滑过的点击不算 ──
    if (seriesList && seriesList.cells.length > 2) {
      state.step = '单张大图：手机滑动（打开系列页、点第一张）';
      await viewport(390, 844);
      await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      try {
        await open(seriesList.path);
        await openAt(0);
        const mid = await ev(`(() => { const r = document.querySelector('[data-lb] [data-lb-ph]').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
        state.step = '单张大图：手机滑动（第 1 下：往左滑）';
        await swipe(mid[0], mid[1], -120, 10);
        expect('手机滑动', (await lbUntil((x) => x.pos === `2 / ${seriesList.cells.length}`))?.pos === `2 / ${seriesList.cells.length}`, '往左滑应该换到下一张');
        // 下面两下不该换张：没有可等的结果，照旧滑完停一下再看
        state.step = '单张大图：手机滑动（第 2 下：短的）';
        await swipe(mid[0], mid[1], -30, 0);
        await sleep(500);
        state.step = '单张大图：手机滑动（第 3 下：偏竖的）';
        await swipe(mid[0], mid[1], -60, 80);
        await sleep(500);
        expect('手机滑动', (await lb())?.pos === `2 / ${seriesList.cells.length}`, '短的、偏竖的滑动不该切换');
        state.step = '单张大图：手机滑动（第 4 下：往右滑，紧接着点照片）';
        await swipe(mid[0], mid[1], 120, 0);
        for (const type of ['mousePressed', 'mouseReleased']) await b.send('Input.dispatchMouseEvent', { type, x: mid[0], y: mid[1], button: 'left', clickCount: 1 });
        const s = await lbUntil((x) => x.pos === `1 / ${seriesList.cells.length}`);
        expect('手机滑动', s?.pos === `1 / ${seriesList.cells.length}` && s?.open === true, '往右滑回到第一张；刚滑过的点击不该关上大图');
        // 「过一会儿」本身就是要测的：滑过以后隔一会儿的点击才算
        await sleep(800);
        state.step = '单张大图：手机滑动（过一会儿再点照片）';
        await tap(`document.querySelector('[data-lb] [data-lb-ph]')`);
        expect('手机滑动', (await lbUntil((x) => x.shown === false))?.shown === false, '过一会儿再点应该关上');
      } finally {
        await b.send('Emulation.setTouchEmulationEnabled', { enabled: false, maxTouchPoints: 1 });
      }
    }

    // ── 拍摄参数的几种情况 × 宽度 × 语言（在全部照片上：「来自」、拍摄年月都在，最高） ──
    const VARIANTS = {
      全有: (/** @type {string} */ s) => ({ exposure: ['50mm', 'f/5.6', `1/30${s}`, 'ISO 640'], gear: ['Sony α7 IV', 'FE 24-70mm F2.8 GM II'] }),
      部分: (/** @type {string} */ s) => ({ exposure: ['f/5.6', `1/30${s}`] }),
      全缺: () => ({}),
      超长镜头名: (/** @type {string} */ s) => ({ exposure: ['6.8mm', 'f/1.8', `1/120${s}`, 'ISO 64'], gear: ['Apple iPhone 15 Pro', 'iPhone 15 Pro back triple camera 6.765mm f/1.78'] }),
    };
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      const list = lists(locale).find((l) => l.name === '全部照片');
      if (!list) continue;
      // 最窄的竖图、最宽的横图
      const byRatio = list.cells.map((c, i) => ({ i, r: c.ratio })).sort((p, q) => p.r - q.r);
      const picks = [...new Set([byRatio[0].i, byRatio[byRatio.length - 1].i])];
      for (const width of [1280, 390, 320]) {
        state.step = `单张大图：拍摄参数（${locale}，${width} 宽）`;
        await viewport(width, width === 320 ? 568 : width <= 720 ? 844 : 800);
        await open(list.path);
        await lbReady();
        for (const i of picks) {
          for (const [name, make] of Object.entries(VARIANTS)) {
            const label = `拍摄参数「${name}」（${locale}，${width} 宽，第 ${i + 1} 张${list.cells[i].ratio < 1 ? '竖图' : '横图'}）`;
            const shot = make(UI[locale].shutterUnit);
            await ev(`(() => { const c = ${CELL(i)}; const s = ${JSON.stringify(shot)}; for (const k of ['exposure', 'gear']) { if (s[k]) c.dataset[k] = JSON.stringify(s[k]); else delete c.dataset[k]; } })()`);
            asked = Date.now();
            await ev(`${CELL(i)}.click()`);
            await lbUntil((x) => x.open && x.pos === `${i + 1} / ${list.cells.length}`);
            const s = await lbIdle();
            const cell = { ...list.cells[i], shot: Object.keys(shot).length ? shot : undefined };
            await sameAsView(label, s, { scope: list.scope, n: i + 1, total: list.cells.length, cell, locale });
            if (s?.open) {
              for (const [j, l] of s.lines.entries()) if (l.shown) expect(label, l.clipped && !l.over && l.outside === 0, `第 ${j + 1} 行有项超出了这一行（或者没有裁掉行首的「·」）`);
              expect(label, s.cap.left >= -0.5 && s.cap.right <= s.vw + 0.5 && s.lbWidth <= s.vw, `说明超出了屏幕（${Math.round(s.cap.left)}–${Math.round(s.cap.right)}，屏幕宽 ${s.vw}）`);
              const floor = width <= 720 ? (s.hintTop ?? s.vh) : s.vh;
              expect(label, s.cap.bottom <= floor + 0.5, `说明压到了${width <= 720 ? '底部的提示' : '屏幕底边'}（说明底 ${Math.round(s.cap.bottom)}，${width <= 720 ? '提示顶' : '屏幕高'} ${Math.round(floor)}）`);
              expect(label, s.ph.top >= s.bar - 0.5 && s.ph.bottom <= s.cap.top + 0.5 && s.ph.left >= -0.5 && s.ph.right <= s.vw + 0.5, '照片超出了照片区（盖到顶部一行、说明，或者超出屏幕）');
            }
            await press('Escape', 27);
            await lbClose();
          }
        }
      }
    }

    // ── 标题行（DESIGN 3.11，用户 2026-12-11 选了位置 1）：有标题有年月、没标题有年月、有标题没年月、两样都没有、英文长标题 ──
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      const list = lists(locale).find((l) => l.name === '系列页');
      if (!list) continue;
      const date = UI[locale].formatDate({ year: 2026, month: 7 });
      const HEADS = {
        有标题有年月: { title: locale === 'zh' ? '南京路，蓝调时刻' : 'Nanjing Road at Blue Hour', date },
        没标题有年月: { date },
        有标题没年月: { title: locale === 'zh' ? '南京路，蓝调时刻' : 'Nanjing Road at Blue Hour' },
        两样都没有: {},
        ...(locale === 'en' ? { 长标题: { title: 'The Last Light over the Bund, Seen from the Old Customs House Steps', date } } : {}),
      };
      for (const width of [1280, 390, 320]) {
        state.step = `单张大图：标题行（${locale}，${width} 宽）`;
        await viewport(width, width === 320 ? 568 : width <= 720 ? 844 : 800);
        await open(list.path);
        await lbReady();
        for (const [name, head] of Object.entries(HEADS)) {
          const label = `标题行「${name}」（${locale}，${width} 宽）`;
          await ev(`(() => { const c = ${CELL(0)}; const h = ${JSON.stringify(head)}; for (const k of ['title', 'date']) { if (h[k]) c.dataset[k] = h[k]; else delete c.dataset[k]; } delete c.dataset.titleLang; })()`);
          asked = Date.now();
          await ev(`${CELL(0)}.click()`);
          await lbUntil((x) => x.open);
          const s = await lbIdle();
          expect(label, s?.open === true, `大图没有打开${s?.open ? '' : await lbWhy(ev, asked)}`);
          if (!s?.open) continue;
          const t = /** @type {{ title?: string, date?: string }} */ (head);
          expect(label, s.title === (t.title ?? null) && s.date === (t.date ?? null) && s.head === Boolean(t.title || t.date), `标题「${s.title}」、年月「${s.date}」、标题行${s.head ? '有' : '没有'}，应该是「${t.title ?? '没有'}」「${t.date ?? '没有'}」`);
          if (s.x) expect(label, s.xParts === 1, `年月被拆成了 ${s.xParts} 段（应该整个换行，不拆开）`);
          if (s.t && s.x) {
            const oneLine = s.t.bottom - s.t.top < 30;
            if (name === '长标题' && width <= 390) expect(label, s.x.top >= s.t.bottom - 2, '英文长标题在手机上，年月应该整个换到下一行');
            if (oneLine && s.x.top < s.t.bottom - 2) expect(label, s.x.left >= s.t.right + 9 && Math.abs(s.x.bottom - s.t.bottom) <= 4, `年月和标题同一行时应该跟在后面（间隔 10px，按基线对齐）：标题 ${JSON.stringify(s.t)}，年月 ${JSON.stringify(s.x)}`);
          }
          if (s.c) {
            const want = s.head ? 2 : 0;
            const above = s.head ? s.c.top - Math.max(s.t?.bottom ?? 0, s.x?.bottom ?? 0) : s.c.top - s.capTop;
            expect(label, Math.abs(above - want) <= 1.5, `说明的上边距应该是 ${want}px，实际 ${above.toFixed(1)}px`);
          }
          expect(label, s.cap.right <= s.vw + 0.5 && s.lbWidth <= s.vw, '说明超出了屏幕');
          await press('Escape', 27);
          await lbClose();
        }
      }
    }

    // ── 真数据：每一张照片的单张大图页（中英文）和视图一样：h1、标签页标题、标题行、说明、拍摄参数，没有「来自」 ──
    await viewport(1280, 800);
    /** 单张大图页留给说明的高度（--capH，没设就是默认的）：下面和开着的大图比 @type {Map<string, string>} */
    const pageCapH = new Map();
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      for (const v of views.photoPages(site, locale)) {
        state.step = `单张大图页：真数据 ${v.canonical}`;
        await open(v.canonical, 300);
        pageCapH.set(v.canonical, await ev(`document.querySelector('[data-photo-page]')?.style.getPropertyValue('--capH') ?? ''`));
        const got = await ev(`(() => {
          const q = (s) => document.querySelector(s);
          return { h1: q('h1')?.textContent, h1Visible: !q('h1')?.classList.contains('vh'), title: document.title, date: q('.lb-head .lb-x')?.textContent ?? null, head: !!q('.lb-head'),
            dateInH1: !!q('h1 .lb-x'), caption: [...document.querySelectorAll('.lb-c > span')].map((s) => s.textContent), meta: !!q('.lb-meta, [data-lb-from]'),
            shot: [...document.querySelectorAll('.lb-ex1, .lb-ex2')].map((l) => [l.className.split(' ')[0], [...l.children].map((s) => s.textContent)]), dialog: !!q('[role="dialog"]'), main: !!q('main[data-photo-page]') };
        })()`);
        const want = {
          h1: v.pageName, h1Visible: Boolean(v.text.title), title: v.title, date: v.text.date ?? null, head: Boolean(v.text.title || v.text.date), dateInH1: false,
          caption: v.text.caption?.paragraphs ?? [], meta: false,
          shot: [['lb-ex1', v.text.shot?.exposure], ['lb-ex2', v.text.shot?.gear]].filter(([, x]) => x), dialog: false, main: true,
        };
        expect(`单张大图页 ${v.canonical}`, JSON.stringify(got) === JSON.stringify(want), `和视图不一样：\n      实际 ${JSON.stringify(got)}\n      应该 ${JSON.stringify(want)}`);
      }
    }
    if (!views.photoPages(site, 'zh').some((v) => v.text.shot)) notes.push('目录里还没有照片带拍摄参数：参数行只量了注入的几种情况');

    // ── 开着的大图和单张大图页留给说明的高度一样（质检 M3 供参考 5）：大图刚打开时照片和说明还在从 .985 放大，
    //    量说明时要除掉这一层缩放，不然量小了 1.5%，照片比单张大图页宽几 px。
    //    在照片自己的系列页上打开（全部照片、精选里的大图多一行「来自」，本来就比单张大图页高） ──
    let tallCaptions = 0;
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      for (const list of views.seriesPages(site, locale)) {
        state.step = `单张大图：说明的高度（${list.canonical}，1280 宽）`;
        await open(list.canonical);
        await lbReady();
        for (let i = 0; i < list.cells.length; i++) {
          const want = pageCapH.get(list.cells[i].href);
          if (want === undefined) continue;
          await ev(`${CELL(i)}.click()`);
          // --capH 是打开时量完说明写进去的：等大图开好再读
          await lbUntil((x) => x.open && x.pos === `${i + 1} / ${list.cells.length}`);
          await lbIdle();
          const got = await ev(`document.querySelector('[data-lb]').style.getPropertyValue('--capH')`);
          if (want) tallCaptions++;
          expect(`说明的高度 ${list.cells[i].href}`, got === want, `系列页上开着的大图留给说明 ${got || '默认的'}，单张大图页 ${want || '默认的'}，应该一样`);
          await press('Escape', 27);
          await lbClose();
        }
      }
    }
    if (!tallCaptions) notes.push('说明的高度：1280 宽时没有照片的说明比预留的高，大图和单张大图页只比了默认值');

    // ── 清晰度：大图下载的那一档够不够 ──
    for (const [width, dpr] of /** @type {const} */ ([[1280, 1], [1440, 2], [390, 3], [320, 2]])) {
      const list = lists('zh').find((l) => l.name === '全部照片');
      if (!list) break;
      state.step = `单张大图：清晰度（${width} 宽 ×${dpr}）`;
      await b.send('Emulation.setDeviceMetricsOverride', { width, height: width <= 720 ? 844 : 900, deviceScaleFactor: dpr, mobile: width <= 720 });
      await open(list.path);
      await lbReady();
      for (let i = 0; i < Math.min(list.cells.length, 6); i++) {
        await ev(`${CELL(i)}.click()`);
        let s;
        for (let t = 0; t < 40; t++) {
          await sleep(150);
          s = await lb();
          if (s?.img?.natural) break;
        }
        const need = Math.round((s?.img?.shown ?? 0) * dpr);
        expect(`清晰度 ${width} 宽 ×${dpr} 第 ${i + 1} 张`, !!s?.img && (s.img.natural >= need * 0.98 || s.img.natural >= s.img.max), `下载了 ${s?.img?.natural} 宽的一档，显示 ${Math.round(s?.img?.shown ?? 0)} × ${dpr} = ${need}（最大一档 ${s?.img?.max}）`);
        await press('Escape', 27);
        await lbClose();
      }
    }
  } finally {
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, notes, checked };
}

/** clamp(min, vw 的百分之几, max) 在这个宽度下是多少 @param {number} min @param {number} vw @param {number} max @param {number} width */
const clampAt = (min, vw, max, width) => Math.min(max, Math.max(min, (vw / 100) * width));
/** 首页的区块标题、「查看全部」卡片现在的样子（八） */
const R2_HOME = `(() => {
  const cs = (e) => getComputedStyle(e);
  const r1 = (n) => Math.round(n * 10) / 10;
  // 基线：在元素最后放一个 0 大小、按基线对齐的小块，它的底边就是最后一行的基线
  const base = (el) => { const m = document.createElement('span'); m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline'; el.append(m); const y = m.getBoundingClientRect().bottom; m.remove(); return y; };
  const heads = ['#featured', '#h-series'].map((s) => {
    const h = document.querySelector(s);
    if (!h) return { s, missing: true };
    const row = h.parentElement, r = row.getBoundingClientRect(), cnt = row.querySelector('.cnt'), ar = row.querySelector('.arrows');
    const arrows = ar && cs(ar).display !== 'none' && !ar.hidden ? ar.getBoundingClientRect() : null;
    return { s, fs: parseFloat(cs(h).fontSize), fw: cs(h).fontWeight, color: cs(h).color, lh: parseFloat(cs(h).lineHeight), spacing: cs(h).letterSpacing,
      rowH: r1(r.height), headTop: r1(h.getBoundingClientRect().top - r.top), baseDiff: cnt ? r1(base(h) - base(cnt)) : null,
      arrowsMid: arrows ? r1((arrows.top + arrows.bottom) / 2 - (r.top + r.bottom) / 2) : null };
  });
  const by = document.querySelector('#by-date');
  const cards = [...document.querySelectorAll('.cards > li')].map((li) => { const r = li.getBoundingClientRect(); return { top: r1(r.top), h: r1(r.height) }; });
  const a = document.querySelector('.all-card > a');
  let all = null;
  if (a) {
    a.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    const ar = a.getBoundingClientRect(), li = a.parentElement.getBoundingClientRect(), arr = a.querySelector('.arr'), nm = a.querySelector('.name'), meta = a.querySelector('.meta');
    const rr = arr?.getBoundingClientRect(), nr = nm?.getBoundingClientRect(), mr = meta?.getBoundingClientRect(), pad = parseFloat(cs(a).paddingTop);
    all = { w: r1(ar.width), h: r1(ar.height), liH: r1(li.height), pad, bg: cs(a).backgroundColor, imgs: a.querySelectorAll('img, picture, .cov').length,
      arr: rr && { w: r1(rr.width), h: r1(rr.height), right: r1(ar.right - rr.right), top: r1(rr.top - ar.top), hidden: arr.getAttribute('aria-hidden'), border: cs(arr).borderTopColor, radius: cs(arr).borderTopLeftRadius },
      name: nr && { left: r1(nr.left - ar.left), right: r1(ar.right - nr.right), gap: rr ? r1(nr.top - rr.bottom) : null, fs: parseFloat(cs(nm).fontSize), fw: cs(nm).fontWeight, lines: Math.round(nr.height / parseFloat(cs(nm).lineHeight)), text: nm.textContent },
      meta: mr && { left: r1(mr.left - ar.left), bottom: r1(ar.bottom - mr.bottom), text: meta.textContent },
    };
  }
  return { heads, byDate: by && { fs: cs(by).fontSize, fw: cs(by).fontWeight, color: cs(by).color }, cards, all, sw: document.documentElement.scrollWidth, iw: innerWidth };
})()`;
/** 左下角的「返回」现在怎样（八；r3 第二步，DESIGN 3.8 第二次改）。没有这个胶囊时是 null */
const PILL_STATE = `(() => {
  const q = (s) => document.querySelector(s), r1 = (n) => Math.round(n * 10) / 10;
  const box = q('.back-pill'), a = box?.querySelector('a'), t = a?.querySelector('.t');
  if (!box || !a) return null;
  const main = q('main'), cb = getComputedStyle(box), cs = getComputedStyle(a), r = a.getBoundingClientRect(), head = q('main .head'), foot = q('footer');
  const hit = document.elementFromPoint(Math.max(1, r.left + r.width / 2), Math.min(innerHeight - 1, r.top + r.height / 2));
  // 页脚那一行的下边：页脚里每一项（点击区 44px 高）最靠下的那个
  const row = Math.max(...[...foot.children].filter((e) => e.getClientRects().length).map((e) => e.getBoundingClientRect().bottom));
  return { n: document.querySelectorAll('a[data-back]').length, backTop: !!q('.back-top'), first: main.firstElementChild === box,
    keys: box.matches('[data-key]') || !!box.querySelector('[data-key]'), js: document.documentElement.classList.contains('js'),
    pos: cb.position, vis: cb.visibility + ' ' + cs.visibility, op: parseFloat(cb.opacity), durations: cb.transitionDuration + ', ' + cs.transitionDuration,
    hit: !!hit && a.contains(hit), hitWhat: hit ? hit.tagName.toLowerCase() + (hit.className && typeof hit.className === 'string' ? '.' + hit.className.split(' ')[0] : '') : null,
    inert: main.inert, left: r1(r.left), toBottom: r1(innerHeight - r.bottom), top: r1(r.top), w: r1(r.width), h: r1(r.height),
    radius: cs.borderTopLeftRadius, border: cs.borderTopWidth + ' ' + cs.borderTopColor, bg: cs.backgroundColor, blur: cs.backdropFilter, fs: cs.fontSize, color: cs.color,
    text: (t ?? a).textContent, shape: a.childNodes.length === 1 && a.firstChild === t && t.matches('span.t'),
    clipped: t ? t.scrollWidth > t.clientWidth + 0.5 : null, ell: t ? getComputedStyle(t).textOverflow : null, href: new URL(a.href).pathname,
    footGap: r1(r.top - row), footMargin: parseFloat(getComputedStyle(foot).marginTop), footPad: getComputedStyle(foot).paddingBottom,
    headPad: head ? parseFloat(getComputedStyle(head).paddingTop) : null, max: document.documentElement.scrollHeight - innerHeight, docH: document.documentElement.scrollHeight,
    y: scrollY, sp: getComputedStyle(document.documentElement).scrollPaddingBottom, active: document.activeElement === a,
    ring: cs.outlineStyle + ' ' + cs.outlineWidth + ' ' + cs.outlineOffset };
})()`;

/**
 * 八、首页第 2 轮（r2：DESIGN 3.5、3.6、3.8，用户 2026-12-11）：
 * - 「精选」「系列」标题：26–34px、字重 300、ink，行高沿用正文，和张数基线对齐，箭头上下居中；翻页的锚点离顶栏还是 16px；
 *   全部照片的「按拍摄时间」不变；
 * - 「查看全部」卡片：不放图，深灰整块，和别的卡片一样高、上边对齐，圆圈在右上、字在左下（离边都是内边距），悬停变亮，读屏不念圆圈；
 *   1280、390、320 宽，中英文，没有横向滚动；
 * - 「返回」（r3 第二步，DESIGN 3.8 第二次改：只留左下角一个，一直显示）：全部照片、最长的系列页、全部系列、关于 × 1280、390 宽：
 *   整页只有一个，页头没有；在 <main> 最前面，不带 data-key；构建时写「返回首页」，字在 span.t 里；
 *   样子（44px 胶囊、圆角 22px、顶栏的玻璃、16px --sub-on），没有透明度、过渡；顶上、中间、滚到底都是 position: fixed、左边 --pad、离底 20px、点得到，
 *   页面高度不变；滚到底时页脚那一行的下边到胶囊 20px（页脚下内边距 84px、上边距 --gap）；scroll-padding-bottom 84px；
 *   标题上面的留白 clamp(72px, 9vw, 136px)；
 * - Tab 顺序：字标 → 语言 → 目录 → 返回 → 内容，Tab 到它时页面不动、焦点框看得见；在长页中间 Shift+Tab 回到它，页面也不动；
 *   最后一个链接的下一个是页脚；被 Tab 到的照片不让胶囊挡住（scroll-padding-bottom）；
 * - 目录、大图打开时：<main> 是 inert，胶囊中间点到的不是它，连按 Tab 焦点一直在大图里；
 * - 名字太长（英文最长的系列名，320、390 宽）：back.js 写进 span.t（结构不被冲掉），放不下时最宽是屏幕减两边 --pad、省略号；
 * - 来源页就是这一页自己（DESIGN 3.8、3.11）：「返回」写「返回首页」/ Back to Home、去这种语言的首页；单张大图页的「关闭」去所在列表、不后退；
 * - 网站自己重载以后（大图开着时刷新、再点「关闭」，系列页是 location.reload() 出来的）：从首页、从全部系列进来各一次，
 *   「返回」写的是真正的上一页，点了回到那里；
 * - 568×320 全部照片在中间切换语言：屏幕上的照片位置不变（胶囊不带 data-key，不会被挑成参照），胶囊一到就在；
 * - 没有脚本：一样显示在左下角、写「返回首页」，滚到底不盖页脚；首页、单张大图页没有胶囊，页脚下内边距还是 40px；404 页头上内边距不变。
 * @param {string} chrome @param {string} base @param {string} longest 照片最多的系列 id
 */
async function runR2(chrome, base, longest) {
  /** @type {string[]} */
  const problems = track('首页第 2 轮');
  /** @type {string[]} */
  const notes = [];
  let checked = 0;
  /** @param {string} label @param {boolean} ok @param {string} detail */
  const expect = (label, ok, detail) => {
    checked += 1;
    if (!ok) problems.push(`${label}：${detail}`);
  };
  const near = (/** @type {number} */ a, /** @type {number} */ b, tol = 0.6) => Math.abs(a - b) <= tol;
  begin('首页第 2 轮', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, click, doStep, open, viewport } = await page(b, base, { noFrames: false, section: '首页第 2 轮' });
  track('首页第 2 轮 · 控制台', errors);
  // 胶囊有没有跑过渡（它没有过渡，切换语言到达时也应该一到就在）
  await b.send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('transitionrun', (e) => { if (e.target instanceof Element && e.target.closest('.back-pill')) (window.__agPillRuns ||= []).push(e.propertyName); }, true);` });
  /** @param {string} key @param {number} vk @param {number} [modifiers] */
  const press = async (key, vk, modifiers = 0) => {
    for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: vk, modifiers });
    await sleep(250);
  };
  // 页面上没有胶囊时是 { missing: true }：下面的检查照常报错，不中断
  const pill = async () => /** @type {any} */ ((await ev(PILL_STATE)) ?? { missing: true });
  /** 反复读胶囊，读到 ok 为止（最多 WAIT_MS） @param {(s: any) => unknown} ok */
  const pillUntil = async (ok) => /** @type {any} */ ((await until(pill, ok)) ?? { missing: true });
  const INK = 'rgb(237, 237, 235)';
  try {
    // ── 首页：区块标题、「查看全部」卡片 ──
    for (const width of [1280, 390, 320]) {
      for (const locale of /** @type {const} */ (['zh', 'en'])) {
        const ui = UI[locale];
        const at = `首页 ${locale} ${width} 宽`;
        await viewport(width, width === 320 ? 568 : undefined);
        await open(`${BASE_PATH}/${locale === 'en' ? 'en/' : ''}`, 900);
        state.step = `首页第 2 轮：${at}`;
        const m = /** @type {any} */ (await ev(R2_HOME));
        const fs = clampAt(26, 2.6, 34, width);
        const lh = locale === 'zh' ? 1.75 : 1.6;
        for (const h of m.heads) {
          const what = `${at} ${h.s === '#featured' ? '「精选」' : '「系列」'}`;
          if (h.missing) {
            problems.push(`${what}：页面上没有`);
            continue;
          }
          expect(what, near(h.fs, fs, 0.1) && h.fw === '300' && h.color === INK && h.spacing === 'normal', `应该是 ${fs}px、字重 300、ink、字距 0，实际 ${h.fs}px、${h.fw}、${h.color}、${h.spacing}`);
          expect(`${what}行高`, near(h.lh, fs * lh, 0.1), `应该沿用正文 ${lh}（${Math.round(fs * lh * 10) / 10}px），实际 ${h.lh}px`);
          expect(`${what}标题行`, near(h.rowH, Math.max(44, fs * lh), 0.6) && near(h.headTop, 0, 0.6), `高应该是 ${Math.round(Math.max(44, fs * lh) * 10) / 10}px、标题在最上面，实际高 ${h.rowH}px、标题离上边 ${h.headTop}px`);
          expect(`${what}和张数基线对齐`, h.baseDiff !== null && near(h.baseDiff, 0, 0.6), `两条基线差 ${h.baseDiff}px`);
          if (h.arrowsMid !== null) expect(`${what}的箭头`, near(h.arrowsMid, 0, 0.6), `应该在标题行里上下居中，实际偏 ${h.arrowsMid}px`);
        }
        // 翻页后停的位置不变：精选的标题离顶栏 16px
        const gap = await ev(`(() => { const h = document.querySelector('#featured'); h.scrollIntoView({ block: 'start', behavior: 'instant' }); return Math.round((h.getBoundingClientRect().top - document.querySelector('.top').getBoundingClientRect().height) * 10) / 10; })()`);
        expect(`${at} 跳到「精选」`, near(gap, 16, 1), `标题应该离顶栏 16px，实际 ${gap}px`);
        // 卡片：一样高、上边对齐
        const tops = new Set(m.cards.map((/** @type {any} */ c) => Math.round(c.top)));
        const hs = m.cards.map((/** @type {any} */ c) => c.h);
        expect(`${at} 系列卡片`, tops.size === 1 && Math.max(...hs) - Math.min(...hs) <= 0.6, `应该一样高、上边对齐，实际上边 ${[...tops].join('/')}，高 ${hs.join('/')}`);
        expect(`${at} 横向滚动`, m.sw <= m.iw, `页面宽 ${m.sw}px，比屏幕 ${m.iw}px 宽`);
        if (!m.all) {
          notes.push(`${at}：首页列出了全部系列，没有「查看全部」卡片，没有查它`);
          continue;
        }
        const a = m.all;
        const pad = clampAt(22, 2.2, 32, width);
        expect(`${at}「查看全部」不放图`, a.imgs === 0 && a.bg === 'rgb(20, 20, 22)', `应该没有图、底色 #141416，实际 ${a.imgs} 个图、${a.bg}`);
        expect(`${at}「查看全部」撑满卡片`, near(a.h, a.liH, 0.6) && near(a.pad, pad, 0.1), `链接高 ${a.h}px、卡片高 ${a.liH}px，内边距 ${a.pad}px（应该 ${pad}px）`);
        expect(`${at}「查看全部」的圆圈`, a.arr && a.arr.w === 48 && a.arr.h === 48 && near(a.arr.right, pad) && near(a.arr.top, pad) && a.arr.hidden === 'true' && a.arr.radius === '50%' && a.arr.border === 'rgba(255, 255, 255, 0.2)',
          `应该 48px 正圆、描边 .2、在右上（离边 ${pad}px）、读屏不念，实际 ${JSON.stringify(a.arr)}`);
        expect(`${at}「查看全部」的字`, a.name && near(a.name.left, pad) && a.name.right >= pad - 0.6 && a.name.gap !== null && a.name.gap >= 24 - 0.6 && near(a.name.fs, clampAt(28, 2.6, 34, width), 0.1) && a.name.fw === '300' && a.name.text === ui.seeAllSeries(Number(a.name.text.match(/\d+/)?.[0])),
          `大字应该在左下（离左 ${pad}px、不出右边）、离圆圈至少 24px、${clampAt(28, 2.6, 34, width)}px 字重 300，实际 ${JSON.stringify(a.name)}`);
        expect(`${at}「查看全部」的小字`, a.meta && near(a.meta.left, pad) && near(a.meta.bottom, pad), `应该在左下、离底 ${pad}px，实际 ${JSON.stringify(a.meta)}`);
        notes.push(`${at}：「查看全部」卡片 ${a.w}×${a.h}，大字 ${a.name?.lines} 行`);
        // 读屏：「查看全部 N 个系列 还有 K 个系列没放在这里」，圆圈不念
        await b.send('DOM.enable');
        await b.send('Accessibility.enable');
        const { result: doc } = await b.send('DOM.getDocument', { depth: -1 });
        const { result: found } = await b.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '.all-card > a' });
        const { result: ax } = await b.send('Accessibility.getPartialAXTree', { nodeId: found.nodeId, fetchRelatives: false });
        const name = squashName(ax.nodes.find((/** @type {any} */ n) => n.role?.value === 'link')?.name?.value ?? '');
        expect(`${at}「查看全部」读屏`, name === squashName(`${a.name?.text} ${a.meta?.text}`), `念「${name}」，应该是「${a.name?.text} ${a.meta?.text}」`);
        if (width === 1280) {
          // 悬停：底色变亮，圆圈描边 .5
          const [x, y] = await ev(`(() => { const a = document.querySelector('.all-card > a'); a.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); const r = a.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
          await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
          // 变色有过渡：读到变好为止
          const hover = (await until(() => ev(`(() => { const a = document.querySelector('.all-card > a'); const arr = a.querySelector('.arr'); return [getComputedStyle(a).backgroundColor, arr ? getComputedStyle(arr).borderTopColor : '没有圆圈', a.matches(':hover')]; })()`),
            (v) => v?.[0] === 'rgb(27, 27, 30)' && v[1] === 'rgba(255, 255, 255, 0.5)')) ?? [];
          expect(`${at}「查看全部」悬停`, hover[0] === 'rgb(27, 27, 30)' && hover[1] === 'rgba(255, 255, 255, 0.5)', `应该底色 #1B1B1E、圆圈描边 .5，实际 ${hover.join('、')}`);
          await b.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5, y: 5 });
          // 键盘焦点：框向里 2px（卡片列表横向滚动，框在外面会被裁掉）
          await ev(`document.querySelector('.cards > li:nth-last-child(2) a').focus()`);
          await press('Tab', 9);
          const focus = await ev(`(() => { const a = document.querySelector('.all-card > a'); return [document.activeElement === a, a.matches(':focus-visible'), getComputedStyle(a).outlineOffset, getComputedStyle(a).outlineStyle]; })()`);
          expect(`${at}「查看全部」键盘焦点`, focus[0] && focus[1] && focus[2] === '-2px' && focus[3] === 'solid', `Tab 到它时应该有向里 2px 的框，实际 ${focus.join('、')}`);
        }
      }
    }
    // 全部照片的「按拍摄时间」不跟着放大
    await viewport(1280, 800);
    await open(`${BASE_PATH}/all/`, 600);
    state.step = '首页第 2 轮：全部照片的「按拍摄时间」';
    const by = (await ev(R2_HOME)).byDate;
    expect('全部照片「按拍摄时间」', by && by.fs === '13px' && by.fw === '400' && by.color === 'rgb(142, 143, 146)', `应该还是 13px、400、--sub，实际 ${JSON.stringify(by)}`);

    // ── 左下角的「返回」（r3 第二步，DESIGN 3.8 第二次改：只留左下角一个，一直显示）──
    const pages = [`${BASE_PATH}/all/`, `${BASE_PATH}/${longest}/`, `${BASE_PATH}/series/`, `${BASE_PATH}/about/`];
    const HOME_ZH = UI.zh.backTo(UI.zh.home);
    /** @type {any} */
    let s = null;
    for (const width of [1280, 390]) {
      const pad = clampAt(20, 5, 72, width);
      const gap = width <= 720 ? 72 : clampAt(80, 11, 168, width);
      const headPad = clampAt(72, 9, 136, width);
      for (const p of pages) {
        const at = `「返回」${p} ${width} 宽`;
        await viewport(width);
        await open(p, 700);
        state.step = `首页第 2 轮：${at}`;
        s = await pill();
        if (s.missing) {
          problems.push(`${at}：页面上没有左下角的「返回」（.back-pill）`);
          continue;
        }
        expect(`${at} 只有一个`, s.n === 1 && !s.backTop, `整页应该只有一个「返回」、页头没有，实际 ${s.n} 个，页头的 .back-top ${s.backTop ? '还在' : '没有'}`);
        expect(`${at} 在 <main> 最前面`, s.first, '应该是 <main> 的第一个子元素（Tab、读屏一进内容就碰到它）');
        expect(`${at} 不带 data-key`, !s.keys, '胶囊和它里面都不该有 data-key（切换语言时会被挑成参照，DESIGN 3.8）');
        expect(`${at} 文字`, s.text === HOME_ZH && s.href === `${BASE_PATH}/` && s.shape,
          `直接打开时应该写「${HOME_ZH}」、去 ${BASE_PATH}/、字在 span.t 里，实际「${s.text}」${s.href}、结构${s.shape ? '对' : '不对'}`);
        expect(`${at} 样子`, s.pos === 'fixed' && s.h === 44 && s.radius === '22px' && s.border === '1px rgba(255, 255, 255, 0.12)' && s.bg === 'rgba(11, 11, 12, 0.7)' && /blur\(20px\)/.test(s.blur) && s.fs === '16px' && s.color === 'rgb(205, 206, 208)',
          `应该 position: fixed、44px 胶囊、圆角 22px、1px .12 描边、顶栏的玻璃、16px --sub-on，实际 ${s.pos}、${s.h}px、${s.radius}、${s.border}、${s.bg}、${s.blur}、${s.fs}、${s.color}`);
        expect(`${at} 一直显示`, s.vis === 'visible visible' && s.op === 1 && s.durations.split(',').every((/** @type {string} */ d) => parseFloat(d) === 0),
          `应该看得见、没有透明度和过渡，实际 ${s.vis}、透明度 ${s.op}、过渡 ${s.durations}`);
        expect(`${at} 标题上面的留白`, near(s.headPad, headPad), `页头上内边距应该 ${headPad}px（clamp(72px, 9vw, 136px)），实际 ${s.headPad}px`);
        expect(`${at} 页脚和 scroll-padding`, near(s.footMargin, gap) && s.footPad === '84px' && s.sp === '84px',
          `页脚上边距应该 ${gap}px（--gap）、下内边距 84px，scroll-padding-bottom 84px，实际 ${s.footMargin}px、${s.footPad}、${s.sp}`);
        // 顶上、中间、滚到底：一直贴着左下角、点得到；不停靠，页面高度不变
        const docH = s.docH;
        /** @type {[string, number][]} */
        const stops = [['顶上', 0], ['中间', Math.round(s.max / 2)], ['滚到底', s.max]];
        for (const [where, y] of stops) {
          await ev(`scrollTo(0, ${y})`);
          await sleep(250);
          const t = await pill();
          expect(`${at} ${where}`, t.pos === 'fixed' && near(t.left, pad) && near(t.toBottom, 20) && t.hit && t.docH === docH,
            `应该左边 ${pad}px、离底 20px、点得到，页面高 ${docH}px；实际左边 ${t.left}px、离底 ${t.toBottom}px、中间点到的是 ${t.hitWhat}、页面高 ${t.docH}px`);
          if (where === '滚到底') expect(`${at} 滚到底不盖页脚`, near(t.footGap, 20), `页脚那一行的下边到胶囊上边应该 20px，实际 ${t.footGap}px`);
        }
        if (s.max < 100) notes.push(`${at}：页面只能滚 ${s.max}px，胶囊一样一直在`);
      }
    }

    // ── Tab 顺序：字标 → 语言 → 目录 → 返回 → 内容；Tab 到它时页面不动，焦点框看得见（DESIGN 3.8「键盘和读屏」）──
    const FOCUS = `(() => { const e = document.activeElement; if (!e || e === document.body) return 'body'; if (e.closest('.back-pill')) return 'back';
      if (e.closest('header.top')) return e.matches('a.mark') ? 'mark' : e.matches('a.lang') ? 'lang' : e.matches('.menu-btn') ? 'menu' : 'top';
      return e.closest('main') ? 'main' : e.closest('footer') ? 'footer' : e.tagName.toLowerCase(); })()`;
    for (const p of [`${BASE_PATH}/about/`, `${BASE_PATH}/all/`]) {
      await viewport(1280, 800);
      await open(p, 700);
      state.step = `首页第 2 轮：Tab 顺序（${p}）`;
      /** @type {string[]} */
      const order = [];
      for (let i = 0; i < 5; i++) {
        await press('Tab', 9);
        order.push(await ev(FOCUS));
        if (i === 3) {
          s = await pill();
          expect(`Tab 第 4 下（${p}）`, s.active && s.y === 0 && s.ring === 'solid 1px 3px',
            `应该到「返回」、页面不动、焦点框 1px 实线离 3px，实际焦点 ${order[3]}、页面滚到 ${s.y}px、焦点框 ${s.ring}`);
        }
      }
      expect(`Tab 顺序（${p}）`, order.join(' → ') === 'mark → lang → menu → back → main', `应该 字标 → 语言 → 目录 → 返回 → 内容，实际 ${order.join(' → ')}`);
      await press('Tab', 9, 8);
      expect(`Shift+Tab 回到「返回」（${p}）`, (await pill()).active, `实际焦点在 ${await ev(FOCUS)}`);
    }
    // 长页中间：从内容 Shift+Tab 回到「返回」，页面不动（它一直在屏幕上）
    await open(`${BASE_PATH}/all/`, 700);
    state.step = '首页第 2 轮：长页中间 Shift+Tab 到「返回」';
    s = await pill();
    const mid = Math.round(s.max / 2);
    await ev(`scrollTo(0, ${mid})`);
    await sleep(250);
    await ev(`[...document.querySelectorAll('main a, main button')].find((e) => !e.closest('.back-pill') && e.getClientRects().length).focus({ preventScroll: true })`);
    await press('Tab', 9, 8);
    s = await pill();
    expect('长页中间 Shift+Tab', s.active && Math.abs(s.y - mid) <= 1, `焦点应该到「返回」、页面还在 ${mid}px，实际焦点 ${await ev(FOCUS)}、页面在 ${s.y}px`);
    // 最后一个链接的下一个是页脚（胶囊不在页尾了）；被 Tab 到的照片不让胶囊挡住
    const LAST = `[...document.querySelectorAll('main a, main button')].filter((e) => !e.closest('.back-pill') && e.getClientRects().length).at(-1)`;
    await ev('scrollTo(0, document.documentElement.scrollHeight)');
    await sleep(400);
    await ev(`${LAST}.focus({ preventScroll: true })`);
    await sleep(200);
    await press('Tab', 9);
    expect('Tab：最后一个链接的下一个', await ev(`!!document.activeElement?.closest('footer')`), `应该到页脚，实际焦点在 ${await ev('document.activeElement?.outerHTML.slice(0, 80)')}`);
    await ev('scrollTo(0, 0)');
    await sleep(300);
    // 从顶上一张张往下 Tab：被聚焦的照片底下留出胶囊的位置（84px）
    const covered = await ev(`(async () => {
      const cells = [...document.querySelectorAll('main a[data-cell]')];
      const i = cells.findIndex((c) => c.getBoundingClientRect().top > innerHeight);
      if (i < 1) return null;
      cells[i - 1].focus({ preventScroll: true });
      return i;
    })()`);
    if (covered === null) notes.push('Tab 和 scroll-padding：全部照片第一屏就放下了所有照片，没法查');
    else {
      await press('Tab', 9);
      const r = await ev(`(() => { const r = document.activeElement.getBoundingClientRect(); return [Math.round(r.bottom), innerHeight, Math.round(r.height), document.activeElement.matches('a[data-cell]')]; })()`);
      expect('Tab 到屏幕外的照片', r[3] && (r[0] <= r[1] - 84 + 1 || r[2] > r[1] - 64 - 84), `照片下边应该离屏幕底至少 84px（留给胶囊），实际照片下边 ${r[0]}px、屏幕 ${r[1]}px`);
    }

    // ── 目录、大图打开时：<main> 是 inert，胶囊点不到、Tab 不到（DESIGN 3.8「打开目录或大图时」）──
    await viewport(390);
    await open(`${BASE_PATH}/all/`, 700);
    state.step = '首页第 2 轮：打开大图时的「返回」';
    await until(() => ev(LB_READY), Boolean);
    await ev(`${CELL(0)}.click()`);
    await until(() => ev(LB_IDLE), Boolean);
    s = await pill();
    /** @type {boolean[]} */
    const inLb = [];
    for (let i = 0; i < 5; i++) {
      await press('Tab', 9);
      inLb.push(await ev(`!!document.activeElement?.closest('.lb')`));
    }
    expect('打开大图时', s.inert && !s.hit && inLb.every(Boolean),
      `<main> 应该 inert、胶囊中间点到的是大图、连按 5 下 Tab 焦点都在大图里，实际 inert=${s.inert}、点到 ${s.hitWhat}、Tab ${inLb.map((x) => (x ? '大图' : '外面')).join(' ')}`);
    await press('Escape', 27);
    await lbCloser(ev, problems)();
    state.step = '首页第 2 轮：打开目录时的「返回」';
    await click('.menu-btn');
    s = await pillUntil((x) => x.inert && !x.hit);
    expect('打开目录时', s.inert && !s.hit, `<main> 应该 inert、胶囊中间点到的是遮罩，实际 inert=${s.inert}、点到 ${s.hitWhat}`);
    await press('Escape', 27);
    s = await pillUntil((x) => !x.inert && x.hit);
    expect('关上目录以后', !s.inert && s.hit, `应该又点得到，实际 inert=${s.inert}、点到 ${s.hitWhat}`);

    // ── 名字太长（DESIGN 3.8「名字太长」）：英文最长的系列名；back.js 写进 span.t，放不下时最宽是屏幕减两边 --pad、省略号 ──
    await viewport(1280, 800);
    await open(`${BASE_PATH}/en/all/`, 600);
    const longName = /** @type {[string, string] | undefined} */ (await ev(`(() => { const m = new Map(); for (const a of document.querySelectorAll('a[data-cell][data-from-href]')) m.set(a.dataset.fromHref, a.dataset.fromTitle ?? ''); return [...m].sort((x, y) => y[1].length - x[1].length)[0]; })()`));
    if (!longName) problems.push('名字太长：英文全部照片上找不到系列');
    else {
      for (const width of [320, 390]) {
        const pad = clampAt(20, 5, 72, width), room = width - 2 * pad;
        const at = `名字太长 ${width} 宽`;
        await viewport(width, width === 320 ? 568 : undefined);
        await open(longName[0], 600);
        const name = await ev('document.documentElement.dataset.pageName');
        await doStep(`首页第 2 轮：${at}，从 ${name} 去全部照片`, async () => {
          await click('.menu-btn');
          // 等目录滑出来、停稳了再点里面的链接
          await until(() => ev(DRAWER_IDLE), Boolean);
          await click('.drawer a[href$="/en/all/"]');
        });
        const want = UI.en.backTo(name);
        s = await pillUntil((x) => x.text === want);
        expect(`${at}：back.js 换的字`, s?.text === want && s.shape, `应该写「${want}」、字还在 span.t 里，实际「${s?.text}」、结构${s?.shape ? '对' : '不对（span.t 被冲掉了）'}`);
        expect(`${at}：宽度`, s.clipped ? near(s.w, room, 1) && s.ell === 'ellipsis' : s.w <= room + 0.5,
          `${s.clipped ? `放不下时应该 ${room}px 宽、省略号` : `应该不超过 ${room}px`}，实际 ${s.w}px、${s.ell}`);
        notes.push(`「返回」${width} 宽「${want}」：${s.w}px${s.clipped ? '，省略号' : ''}`);
        // 再加长：一定放不下
        await ev(`(() => { const t = document.querySelector('.back-pill .t'); if (t) t.textContent = ${JSON.stringify(`${want} and Some Longer Words Than That`)}; })()`);
        s = await pill();
        expect(`${at}：加长以后`, s.clipped && near(s.w, room, 1) && near(s.h, 44) && s.ell === 'ellipsis',
          `应该 ${room}px 宽、44px 高、省略号，实际 ${s.w}×${s.h}px、${s.clipped ? '截断' : '没截断'}、${s.ell}`);
      }
    }

    // ── 来源页就是这一页自己：写「返回首页」 ──
    await viewport(1280, 800);
    await open(`${BASE_PATH}/series/`, 500);
    await doStep('首页第 2 轮：从全部系列点进系列页', () => click(`.grid a[href$="/${longest}/"]`));
    s = await pillUntil((x) => x.text === UI.zh.backTo(UI.zh.allSeries));
    expect('从全部系列进来', s?.text === UI.zh.backTo(UI.zh.allSeries) && s?.shape, `应该写「${UI.zh.backTo(UI.zh.allSeries)}」、字在 span.t 里，实际「${s?.text}」、结构${s?.shape ? '对' : '不对'}`);
    // 来源页和这一页的完整路径相同（在这一页上又打开了这一页）：按从外面打开处理，写「返回首页」、去这种语言的首页（DESIGN 3.8，2026-12-11）
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      const home = `${BASE_PATH}/${locale === 'en' ? 'en/' : ''}`;
      await open(`${home}all/`, 500);
      state.step = `首页第 2 轮：在全部照片上再打开全部照片（${locale}）`;
      await ev(`setTimeout(() => { location.href = location.href; }, 50); 1`);
      const want = UI[locale].backTo(UI[locale].home);
      // 读到重新打开的这一页（来源页变成了它自己）、「返回」的字写好为止
      const got = await until(async () => ({ pill: await pill(), referrer: /** @type {string} */ (await ev('document.referrer')) }), (v) => v.referrer.endsWith(`${home}all/`) && v.pill.text === want);
      s = got?.pill ?? { missing: true };
      const referrer = got?.referrer ?? '';
      expect(`来源页就是这一页自己（${locale}）`, referrer.endsWith(`${home}all/`) && s?.text === want && s?.href === home,
        `来源页 ${referrer}，应该写「${want}」、去 ${home}，实际「${s?.text}」${s?.href}`);
    }
    // 单张大图页的「关闭」也一样（DESIGN 3.11）：来源页就是这一页自己时不算从本站来，直接去所在列表，不后退
    await open(`${BASE_PATH}/${longest}/`, 500);
    const photoPage = await ev(`document.querySelector('[data-lightbox] a[data-cell]')?.getAttribute('href')`);
    if (!photoPage) problems.push(`单张大图页的「关闭」：${longest} 上没有照片`);
    else {
      await open(`${BASE_PATH}/about/`, 400);   // 要是后退，会回到这里
      await open(photoPage, 600);
      state.step = '首页第 2 轮：在单张大图页上再打开这一页';
      await ev(`setTimeout(() => { location.href = location.href; }, 50); 1`);
      // 读到重新打开的这一页（来源页变成了它自己）为止
      const before = (await until(() => ev(`({ referrer: document.referrer, close: document.querySelector('a[data-photo-close]')?.href ?? '' })`), (v) => v?.referrer.endsWith(photoPage) && !!v.close)) ?? { referrer: '', close: '' };
      await doStep('首页第 2 轮：单张大图页点「关闭」', () => click('a[data-photo-close]'));
      const path = (/** @type {string} */ u) => (u ? new URL(u).pathname : '');
      const now = await until(() => ev('location.href'), (u) => !!before.close && path(u) === path(before.close));
      expect('单张大图页：来源页就是这一页自己时点「关闭」', before.referrer.endsWith(photoPage) && !!before.close && path(now) === path(before.close),
        `来源页 ${before.referrer}，应该去所在列表 ${path(before.close)}，实际到了 ${path(now)}`);
    }

    // ── 网站自己重载以后认得出真正的上一页（质检 M3「补充」，组长 2026-12-11）：A → 系列页 → 打开第 4 张 → 刷新（变成单张大图页）
    //    → 点「关闭」：后退回系列页时 photo-page.js 调了 location.reload()，系列页的来源页是它自己。「返回」要写 A 的名字、点了回到 A ──
    for (const entry of [`${BASE_PATH}/`, `${BASE_PATH}/series/`]) {
      const label = `重载后的「返回」（从 ${entry} 进来）`;
      await open(entry, 600);
      const entryName = await ev('document.documentElement.dataset.pageName');
      await doStep(`首页第 2 轮：${label}，点进系列页`, () => click(`main a[href$="/${longest}/"]`));
      const seriesPath = await ev('location.pathname');
      await until(() => ev(LB_READY), Boolean);
      await ev(`${CELL(3)}.click()`);
      const photoPath = await until(() => ev('location.pathname'), (p) => p !== seriesPath && String(p).includes('/p/'));
      state.step = `首页第 2 轮：${label}，大图开着时刷新`;
      const loaded = new Promise((r) => b.on((d) => d.method === 'Page.loadEventFired' && r(undefined)));
      await b.send('Page.reload', {});
      await Promise.race([loaded, sleep(5000)]);
      const isPage = await until(() => ev(`!!document.querySelector('[data-photo-page]') && location.pathname`), (v) => v === photoPath);
      if (isPage !== photoPath) {
        problems.push(`${label}：刷新以后应该是单张大图页 ${photoPath}，实际 ${isPage || '不是单张大图页'}`);
        continue;
      }
      await doStep(`首页第 2 轮：${label}，点「关闭」`, () => click('a[data-photo-close]'));
      const want = UI.zh.backTo(entryName);
      // 系列页是 location.reload() 重新读出来的：读到重载出来的那一页（不是重载以前那一页）、「返回」的字写好为止
      const back = (await until(() => ev(`({ path: location.pathname, referrer: document.referrer, type: performance.getEntriesByType('navigation')[0]?.type, texts: [...document.querySelectorAll('a[data-back]')].map((a) => a.textContent) })`),
        (v) => v?.type === 'reload' && v.path === seriesPath && v.texts.length === 1 && v.texts[0] === want)) ?? { path: '', referrer: '', type: '', texts: [] };
      expect(`${label}：回到系列页`, back.path === seriesPath, `应该回到 ${seriesPath}，实际 ${back.path}`);
      expect(`${label}：「返回」的字`, back.texts.length === 1 && back.texts[0] === want,
        `系列页是重载出来的（${back.type}，来源页 ${back.referrer}），应该只有一个「返回」、写「${want}」，实际 ${back.texts.map((/** @type {string} */ t) => `「${t}」`).join('、')}`);
      await doStep(`首页第 2 轮：${label}，点「返回」`, () => click('.back-pill a'));
      const at = await until(() => ev('location.pathname'), (p) => p === entry);
      expect(`${label}：点「返回」`, at === entry, `应该回到 ${entry}，实际 ${at}`);
    }

    // ── 568×320 全部照片在中间切换语言：屏幕上（露出一部分也算）的照片不动（胶囊不带 data-key，不会被挑成参照；DESIGN 3.8），胶囊一到就在 ──
    await viewport(568, 320);
    for (const want of [1306, 700, 2000]) {
      await open(`${BASE_PATH}/all/`, 700);
      const before = await ev(`(() => {
        scrollTo(0, Math.min(${want}, document.documentElement.scrollHeight - innerHeight));
        return new Promise((ok) => setTimeout(() => {
          const bar = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--bar'));
          const on = [...document.querySelectorAll('[data-key^="p:"]')].map((e) => [e.getAttribute('data-key'), e.getBoundingClientRect()]).filter(([, r]) => r.bottom > bar && r.top < innerHeight);
          ok({ y: Math.round(scrollY), keys: on.map(([k]) => k), tops: on.map(([, r]) => r.top) });
        }, 300));
      })()`);
      const at = `568×320 在 ${before.y}px 切换语言`;
      await doStep(`首页第 2 轮：${at}`, () => click('a.lang'));
      if (!before.keys.length) {
        // 页面不够长（每页 6 张的测试构建：最多滚到 1833px），滚到底时屏幕上只有翻页条和页脚，没有照片可量。正式内容不会这样（M5 质检 C 轮）
        notes.push(`${at}：屏幕上没有照片（想滚到 ${want}px，页面只能滚到这里），没法查照片动不动`);
      } else {
        const after = /** @type {(number | null)[]} */ (await ev(`${JSON.stringify(before.keys)}.map((k) => { const e = document.querySelector('[data-key="' + k + '"]'); return e ? e.getBoundingClientRect().top : null; })`));
        const off = after.map((t, i) => (t === null ? null : Math.round((t - before.tops[i]) * 10) / 10));
        expect(at, off.every((d) => d !== null && Math.abs(d) <= 1), `屏幕上的 ${off.length} 张照片应该不动，实际偏了 ${off.join('、')}px`);
      }
      s = await pill();
      const runs = await ev('window.__agPillRuns || []');
      expect(`${at}：胶囊`, s?.vis === 'visible visible' && s.hit && near(s.toBottom, 20) && !runs.length,
        `应该一到就在左下角、点得到、不跑过渡，实际 ${s?.vis}、点到 ${s?.hitWhat}、离底 ${s?.toBottom}px、过渡 ${runs.join('、') || '无'}`);
    }

    // ── 首页、单张大图页、404 没有胶囊（首页页脚下内边距还是 40px）；404 的页头上内边距不变（DESIGN 3.8「标题离顶栏」）──
    for (const width of [1280, 390]) {
      await viewport(width);
      /** @type {[string, string][]} */
      const others = [['首页', `${BASE_PATH}/`], ['单张大图页', photoPage], ['404', MISSING]];
      for (const [what, p] of others) {
        if (!p) continue;
        await open(p, 500);
        state.step = `首页第 2 轮：${what} ${width} 宽`;
        const o = await ev(`(() => { const h = document.querySelector('main .head'), f = document.querySelector('footer');
          return { pill: document.querySelectorAll('.back-pill, a[data-back]').length, foot: f ? getComputedStyle(f).paddingBottom : null,
            head: h ? parseFloat(getComputedStyle(h).paddingTop) : null, sp: getComputedStyle(document.documentElement).scrollPaddingBottom }; })()`);
        const nf = clampAt(48, 8, 120, width);
        expect(`${what} ${width} 宽`, o.pill === 0 && o.sp !== '84px' && (what !== '首页' || o.foot === '40px') && (what !== '404' || near(o.head, nf)),
          `不该有「返回」${what === '首页' ? '、页脚下内边距 40px' : ''}${what === '404' ? `、页头上内边距 ${nf}px` : ''}，实际 ${JSON.stringify(o)}`);
      }
    }

    // ── 没有脚本：一样显示在左下角、写「返回首页」，滚到底不盖页脚 ──
    await b.send('Emulation.setScriptExecutionDisabled', { value: true });
    for (const width of [1280, 390]) {
      const pad = clampAt(20, 5, 72, width);
      const gap = width <= 720 ? 72 : clampAt(80, 11, 168, width);
      for (const p of [`${BASE_PATH}/all/`, `${BASE_PATH}/about/`]) {
        const at = `没有脚本 ${p} ${width} 宽`;
        await viewport(width);
        await open(p, 600);
        state.step = `首页第 2 轮：${at}`;
        s = await pill();
        if (s.missing) {
          problems.push(`${at}：页面上没有左下角的「返回」`);
          continue;
        }
        expect(at, !s.js && s.n === 1 && s.pos === 'fixed' && near(s.left, pad) && near(s.toBottom, 20) && s.hit && s.vis === 'visible visible' && s.text === HOME_ZH && s.href === `${BASE_PATH}/`
          && s.sp === '84px' && near(s.footMargin, gap, 0.2) && s.footPad === '84px' && near(s.headPad, clampAt(72, 9, 136, width)),
          `应该和有脚本时一样在左下角、写「${HOME_ZH}」，页脚上边距 ${gap}px、下内边距 84px，scroll-padding-bottom 84px；实际 ${JSON.stringify({ js: s.js, n: s.n, pos: s.pos, left: s.left, toBottom: s.toBottom, hit: s.hitWhat, vis: s.vis, text: s.text, sp: s.sp, foot: [s.footMargin, s.footPad], headPad: s.headPad })}`);
        await ev('scrollTo(0, document.documentElement.scrollHeight)');
        await sleep(300);
        s = await pill();
        expect(`${at} 滚到底`, near(s.toBottom, 20) && near(s.footGap, 20), `应该还离底 20px、页脚那一行到胶囊 20px，实际 ${s.toBottom}px、${s.footGap}px`);
      }
    }
    await b.send('Emulation.setScriptExecutionDisabled', { value: false });
  } finally {
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, notes, checked };
}

/**
 * 九、单张大图第 2 轮（r2：M3 质检问题 1–4 的改法；DESIGN 3.11「手机横屏」「顶部一行」「左右按钮」「来自」、2.8，组长 2026-12-11）：
 * - 手机横屏（932×430、844×390、667×375、568×320）× 全部照片里最宽的全景、最接近 16:9 的一张：
 *   照片宽 = min(屏宽 - 144, (屏高 - 108) × 宽高比)（和 DESIGN 3.11 的表一样），顶上一行 48px、提示在里面（手机的文字），
 *   按钮上下居中、离边 12px，--capH 固定 36px（不量），照片区上下滚、最下面淡出，滚到底说明最后一行在淡出区上面，
 *   标题那一行一打开就看得见，sizes 按新宽度，上下滑不换张、左右滑换张、换张滚回顶上，没有横向滚动；
 *   单张大图页（667×375）有没有脚本：照片一样大，整页往下滚，照片区不滚、不淡出，按钮在两边；
 * - 手机竖着（390×844、320×568 × 中英文，全部照片里最窄的竖图，说明连「来自」最高）：上一张下一张在底部离底边 40px、左右 --pad；
 *   提示夹在中间，左右 --pad + 56px，中线离底 64px，两段各自不折行（中文一行、英文两行），说明不压到按钮和提示，
 *   打开时只念「第 n 张，共 M 张：标题。」；单张大图页有脚本时按钮也在底部；
 * - 顶上一行（单张大图页、开着的大图 × 390、320 宽 × 英文的每个系列）：范围名最多两行、不截断、和顶栏上下居中，「n / N」跟在右边不折行；
 *   360 宽以下「关闭」只留 ✕（44×44，字视觉隐藏，✕ 离右边还是 --pad），390 宽照常有字；
 * - 「来自」（全部照片，320 宽 × 中英文）：真名字一行，高 32px；故意加长的名字折成两行，箭头（6px，左 8px、右 3px）跟着最后一个字，
 *   最后一行不只剩一个字。
 * @param {string} chrome @param {string} base
 */
async function runM3q(chrome, base) {
  /** @type {string[]} */
  const problems = track('单张大图第 2 轮');
  /** @type {string[]} */
  const notes = [];
  let checked = 0;
  /** @param {string} label @param {boolean} ok @param {string} detail */
  const expect = (label, ok, detail) => {
    checked += 1;
    if (!ok) problems.push(`${label}：${detail}`);
  };
  const near = (/** @type {number} */ a, /** @type {number} */ b, tol = 1) => Math.abs(a - b) <= tol;
  begin('单张大图第 2 轮', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, open } = await page(b, base, { noFrames: false, section: '单张大图第 2 轮' });
  track('单张大图第 2 轮 · 控制台', errors);
  /** 手机（触屏），横着还是竖着看宽高 @param {number} width @param {number} height */
  const phone = async (width, height) => {
    await b.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: width > height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  };
  /** @param {number} x @param {number} y @param {number} dx @param {number} dy */
  const swipe = async (x, y, dx, dy) => {
    await b.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    for (let k = 1; k <= 4; k++) await b.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * k) / 4, y: y + (dy * k) / 4 }] });
    await b.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await sleep(500);
  };
  const lbClose = lbCloser(ev, problems);
  /** 按 Esc 关上大图，等它关好（下一次打开以前；没起作用的立刻往下走，见 lbCloser） */
  const escape = async () => {
    for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    await lbClose();
  };
  const CELLS = `[...document.querySelectorAll('[data-lightbox] a[data-cell]')]`;
  /** 全部照片里的格子：第几个、宽高比 */
  const ratios = async () => /** @type {number[]} */ (await ev(`${CELLS}.map((a) => parseFloat(a.style.getPropertyValue('--r')))`));
  /** 最近一次点格子的时刻：大图没打开时报等了多久 */
  let asked = Date.now();
  /** 点开第 i 格（等脚本接管了格子再点），等大图开好、动画做完再量 @param {number} i */
  const openCell = async (i) => {
    await until(() => ev(LB_READY), Boolean);
    asked = Date.now();
    await ev(`${CELLS}[${i}].click()`);
    await until(() => ev(LB_IDLE), Boolean);
  };
  /** 这一页上 --pad 是多少 */
  const PAD = `(() => { const i = document.body.appendChild(document.createElement('i')); i.style.cssText = 'position:absolute;width:var(--pad)'; const w = i.getBoundingClientRect().width; i.remove(); return w; })()`;
  // 开着的大图或者单张大图页，量一遍
  const LB = `(() => {
    const root = document.querySelector('[data-photo-page], [data-lb]:not([hidden])');
    if (!root) return null;
    const q = (s) => root.querySelector(s), r = (e) => e.getBoundingClientRect();
    const ph = r(q('.lb-ph')), main = q('.lb-main'), top = r(q('.lb-top')), hint = q('.lb-hint'), hr = r(hint), p = r(q('.lb-prev')), n = r(q('.lb-next')), cap = r(q('.lb-cap'));
    const head = q('.lb-head'), img = q('.lb-ph img'), ms = getComputedStyle(main);
    const halves = [...hint.querySelectorAll('.sw > span')];
    return { w: ph.width, h: ph.height, top: top.height, hintIn: hr.top >= top.top - 0.5 && hr.bottom <= top.bottom + 0.5,
      sw: getComputedStyle(hint.querySelector('.sw')).display !== 'none' && getComputedStyle(hint.querySelector('.k')).display === 'none',
      halves: halves.map((s) => s.getClientRects().length), hintLines: Math.round(hr.height / parseFloat(getComputedStyle(hint).lineHeight)),
      hintMid: innerHeight - (hr.top + hr.height / 2), hintLR: [hr.left, innerWidth - hr.right], hintTop: hr.top, hintVis: getComputedStyle(hint).visibility,
      prev: { mid: p.top + p.height / 2, left: p.left, bottom: innerHeight - p.bottom, w: p.width, top: p.top }, next: { mid: n.top + n.height / 2, right: innerWidth - n.right, bottom: innerHeight - n.bottom, top: n.top },
      capH: getComputedStyle(root).getPropertyValue('--capH').trim(), inline: root.style.getPropertyValue('--capH'),
      overflow: ms.overflowY, mask: (ms.maskImage || ms.webkitMaskImage || 'none') !== 'none', scroll: [main.scrollHeight, main.clientHeight, main.scrollTop],
      headBottom: head && !head.hidden ? r(head).bottom : null, capBottom: cap.bottom, sizes: img?.getAttribute('sizes') ?? null,
      hscroll: document.documentElement.scrollWidth > innerWidth, pageScroll: document.documentElement.scrollHeight - innerHeight,
      vw: innerWidth, vh: innerHeight, pos: q('.lb-i')?.textContent, live: document.querySelector('[data-lb-live]')?.textContent ?? null };
  })()`;
  try {
    // ── 一、手机横屏 ──
    for (const [w, h] of [[932, 430], [844, 390], [667, 375], [568, 320]]) {
      await phone(w, h);
      await open(`${BASE_PATH}/all/`, 600);
      const rs = await ratios();
      const pano = rs.indexOf(Math.max(...rs));
      const wide = rs.map((r, i) => ({ i, d: Math.abs(r - 16 / 9) })).sort((x, y) => x.d - y.d)[0].i;
      for (const [kind, i] of /** @type {const} */ ([['全景', pano], ['16:9', wide]])) {
        const at = `横屏 ${w}×${h} ${kind}（第 ${i + 1} 张）`;
        state.step = `单张大图第 2 轮：${at}`;
        await openCell(i);
        const m = await ev(LB);
        if (!m) {
          problems.push(`${at}：大图没有打开${await lbWhy(ev, asked)}`);
          continue;
        }
        const r = rs[i];
        const wantW = Math.min(w - 144, (h - 108) * r);
        expect(`${at} 照片尺寸`, near(m.w, wantW) && near(m.h, wantW / r), `应该 ${wantW.toFixed(1)}×${(wantW / r).toFixed(1)}（min(屏宽 - 144, (屏高 - 108) × ${r})），实际 ${m.w.toFixed(1)}×${m.h.toFixed(1)}`);
        expect(`${at} 顶上一行`, near(m.top, 48, 0.5) && m.hintIn && m.sw, `应该 48px 高、提示在里面、用手机的文字，实际 ${m.top}px，提示在里面 ${m.hintIn}，手机的文字 ${m.sw}`);
        expect(`${at} 按钮`, near(m.prev.mid, h / 2) && near(m.next.mid, h / 2) && near(m.prev.left, 12) && near(m.next.right, 12),
          `应该上下居中、离边 12px，实际中线 ${m.prev.mid}/${m.next.mid}（屏高一半 ${h / 2}），离边 ${m.prev.left}/${m.next.right}`);
        expect(`${at} 不量说明`, m.capH === '36px' && m.inline === '', `--capH 应该固定 36px、脚本不设，实际 ${m.capH}（脚本设了「${m.inline}」）`);
        expect(`${at} 照片区`, m.overflow === 'auto' && m.mask, `照片区应该能上下滚、最下面淡出，实际 overflow ${m.overflow}、淡出 ${m.mask}`);
        expect(`${at} 标题那一行`, m.headBottom === null || m.headBottom <= h - 15, `一打开就要看得见（在淡出区上面），实际标题行底 ${m.headBottom?.toFixed(1)}，屏高 ${h}`);
        expect(`${at} sizes`, m.sizes === `${Math.ceil(wantW - 0.01)}px` || m.sizes === `${Math.ceil(wantW) + 1}px`, `应该按新宽度 ${Math.ceil(wantW)}px，实际 ${m.sizes}`);
        expect(`${at} 横向滚动`, !m.hscroll, '页面有横向滚动');
        // 滚到底：说明最后一行在淡出区上面
        const end = await ev(`(() => { const m = document.querySelector('[data-lb] .lb-main'); m.scrollTop = m.scrollHeight; return { cap: document.querySelector('[data-lb] .lb-cap').getBoundingClientRect().bottom, main: m.getBoundingClientRect().bottom }; })()`);
        expect(`${at} 滚到底`, end.cap <= end.main - 15, `说明最后一行应该在最下面 16px 的淡出区上面，实际说明底 ${end.cap.toFixed(1)}，照片区底 ${end.main}`);
        // 左右滑：换张，照片区滚回顶上（这时照片区停在最底下）；上下滑：不换张
        const mid = [w / 2, Math.min(h - 40, 48 + 8 + m.h / 2)];
        const pos0 = m.pos;
        await swipe(mid[0], mid[1], (i > 0 ? 1 : -1) * 140, 0);
        const after = await until(() => ev(LB), (x) => x?.pos !== pos0 && x.scroll[2] === 0);
        expect(`${at} 左右滑`, after?.pos !== pos0 && after?.scroll[2] === 0, `左右滑应该换张、照片区滚回顶上，实际「${pos0}」→「${after?.pos}」，scrollTop ${after?.scroll[2]}`);
        await swipe(mid[0], mid[1], 10, -90);
        expect(`${at} 上下滑`, (await ev(LB))?.pos === after?.pos, '上下滑不该换张');
        await escape();
      }
    }
    // 单张大图页：整页往下滚，照片区不滚、不淡出；没有脚本也一样
    for (const noJs of [false, true]) {
      const label = `横屏 667×375 单张大图页（${noJs ? '没有脚本' : '有脚本'}）`;
      await phone(667, 375);
      await open(`${BASE_PATH}/all/`, 400);
      const rs = await ratios();
      const i = rs.map((r, k) => ({ k, d: Math.abs(r - 16 / 9) })).sort((x, y) => x.d - y.d)[0].k;
      const href = await ev(`${CELLS}[${i}].getAttribute('href')`);
      await b.send('Emulation.setScriptExecutionDisabled', { value: noJs });
      try {
        await open(href, 900);
        state.step = `单张大图第 2 轮：${label}`;
        const m = await ev(LB);
        const wantW = Math.min(667 - 144, (375 - 108) * rs[i]);
        expect(label, !!m && near(m.w, wantW) && m.overflow === 'visible' && !m.mask && near(m.prev.mid, 375 / 2) && near(m.prev.left, 12) && near(m.next.right, 12) && !m.hscroll,
          `照片应该 ${wantW.toFixed(1)} 宽、照片区不滚不淡出、按钮在两边上下居中，实际 ${JSON.stringify(m && { w: m.w, overflow: m.overflow, mask: m.mask, prev: m.prev, next: m.next, hscroll: m.hscroll })}`);
        expect(label, !!m && m.pageScroll > 0, `说明放不下时整页往下滚，实际整页多出 ${m?.pageScroll}px`);
        if (noJs) expect(label, m?.hintVis === 'hidden', '没有脚本时提示不显示（位置留着）');
      } finally {
        await b.send('Emulation.setScriptExecutionDisabled', { value: false });
      }
    }

    // ── 二、手机竖着：按钮、提示、读屏 ──
    for (const [w, h] of [[390, 844], [320, 568]]) {
      for (const locale of /** @type {const} */ (['zh', 'en'])) {
        const at = `竖着 ${w}×${h} ${locale}`;
        await phone(w, h);
        await open(`${BASE_PATH}/${locale === 'en' ? 'en/' : ''}all/`, 600);
        state.step = `单张大图第 2 轮：${at}`;
        const pad = await ev(PAD);
        const rs = await ratios();
        const i = rs.indexOf(Math.min(...rs));
        await openCell(i);
        const m = await ev(LB);
        if (!m) {
          problems.push(`${at}：大图没有打开${await lbWhy(ev, asked)}`);
          continue;
        }
        expect(`${at} 按钮`, m.prev.w === 48 && near(m.prev.bottom, 40) && near(m.next.bottom, 40) && near(m.prev.left, pad) && near(m.next.right, pad),
          `应该 48px，离底边 40px、左右离边 ${pad}px，实际 ${JSON.stringify({ prev: m.prev, next: m.next })}`);
        const lines = locale === 'zh' ? 1 : 2;
        expect(`${at} 提示`, m.sw && near(m.hintMid, 64) && near(m.hintLR[0], pad + 56) && near(m.hintLR[1], pad + 56) && m.halves.every((/** @type {number} */ x) => x === 1) && m.hintLines === lines,
          `应该夹在两个按钮中间（左右 ${pad + 56}px，中线离底 64px），两段各自不折行，${lines} 行；实际左右 ${m.hintLR.map((/** @type {number} */ x) => x.toFixed(1)).join('/')}，中线离底 ${m.hintMid.toFixed(1)}，每段 ${m.halves.join('/')} 行，共 ${m.hintLines} 行`);
        expect(`${at} 说明不压到按钮`, m.capBottom <= Math.min(m.prev.top, m.next.top, m.hintTop) + 0.5, `说明底 ${m.capBottom.toFixed(1)}，按钮顶 ${Math.min(m.prev.top, m.next.top)}，提示顶 ${m.hintTop.toFixed(1)}`);
        const t = await ev(`${CELLS}[${i}].dataset.title ?? ''`);
        const want = UI[locale].photoOpenedTouch(i + 1, rs.length, t ? UI[locale].titleSep + t : '');
        // 播报是打开 60 毫秒后才写进去的：读到这一句为止
        const live = await until(() => ev(`document.querySelector('[data-lb-live]')?.textContent ?? null`), (x) => x === want);
        expect(`${at} 读屏`, live === want, `打开时应该只念「${want}」，实际「${live}」`);
        notes.push(`竖着 ${w}×${h} ${locale}：最窄的竖图（第 ${i + 1} 张）说明底离按钮 ${(Math.min(m.prev.top, m.next.top) - m.capBottom).toFixed(1)}px`);
        await escape();
      }
    }
    // 单张大图页有脚本时，竖着也在底部
    await phone(390, 844);
    await open(`${BASE_PATH}/all/`, 400);
    const firstHref = await ev(`${CELLS}[1].getAttribute('href')`);
    await open(firstHref, 700);
    state.step = '单张大图第 2 轮：竖着 390 单张大图页（有脚本）';
    const pad390 = await ev(PAD);
    const pg = await ev(LB);
    expect('竖着 390 单张大图页（有脚本）', !!pg && pg.prev.w === 48 && near(pg.prev.bottom, 40) && near(pg.prev.left, pad390) && near(pg.next.right, pad390) && pg.hintVis === 'visible' && near(pg.hintMid, 64),
      `按钮应该在底部离底边 40px、左右 ${pad390}px，提示夹在中间，实际 ${JSON.stringify(pg && { prev: pg.prev, next: pg.next, hint: pg.hintVis, mid: pg.hintMid })}`);

    // ── 三、顶上一行 ──
    await open(`${BASE_PATH}/all/`, 400);
    const seriesIds = /** @type {string[]} */ (await ev(`[...new Set(${CELLS}.map((a) => a.dataset.fromHref).filter(Boolean))]`));
    for (const where of /** @type {const} */ (['单张大图页', '大图'])) {
      for (const w of [390, 320]) {
        for (const series of seriesIds) {
          const path = series.replace(BASE_PATH, `${BASE_PATH}/en`);
          const at = `顶上一行 ${where} ${w} 宽 ${path}`;
          await phone(w, w === 320 ? 568 : 844);
          await open(path, 400);
          if (where === '单张大图页') await open(await ev(`${CELLS}[0].getAttribute('href')`), 500);
          else await openCell(0);
          state.step = `单张大图第 2 轮：${at}`;
          const pad = await ev(PAD);
          const m = await ev(`(() => {
            const root = document.querySelector('[data-photo-page], [data-lb]:not([hidden])'); const q = (s) => root.querySelector(s), r = (e) => e.getBoundingClientRect();
            const a = q('.lb-scope'), sc = a.querySelector(':scope > span') ?? a, i = q('.lb-i'), cl = q('.lb-close'), lbl = cl.querySelector('.lbl'), top = r(q('.lb-top'));
            return { text: sc.textContent, lines: Math.round(r(sc).height / parseFloat(getComputedStyle(sc).lineHeight)), cut: sc.scrollHeight > sc.clientHeight + 1 || sc.scrollWidth > sc.clientWidth + 1,
              mid: (r(sc).top + r(sc).bottom) / 2 - (top.top + top.bottom) / 2, aH: r(a).height, i: r(i).height < 25 && r(i).left >= r(sc).right - 0.5,
              close: [r(cl).width, r(cl).height], hidden: r(lbl).width <= 1, label: cl.textContent.includes(${JSON.stringify(UI.en.close)}), x: innerWidth - r(cl.querySelector('.x')).right,
              over: document.documentElement.scrollWidth > innerWidth };
          })()`);
          expect(at, m.lines <= 2 && !m.cut && near(m.mid, 0) && m.aH >= 43.5 && m.i && !m.over,
            `范围名「${m.text}」应该最多两行、不截断、上下居中，「n / N」跟在右边不折行：${m.lines} 行，截断 ${m.cut}，偏 ${m.mid.toFixed(1)}px，高 ${m.aH}，「n / N」${m.i}，横向滚动 ${m.over}`);
          const small = w <= 360;
          expect(`${at}「关闭」`, (small ? near(m.close[0], 44, 0.5) && m.hidden : !m.hidden) && near(m.close[1], 44, 0.5) && m.label && near(m.x, pad, 0.5),
            `${small ? '360 宽以下应该只留 ✕（44×44，字视觉隐藏）' : '应该有字'}，读屏念「${UI.en.close}」，✕ 离右边 ${pad}px；实际 ${m.close.map((/** @type {number} */ x) => Math.round(x)).join('×')}，字隐藏 ${m.hidden}，有字 ${m.label}，✕ 离右边 ${m.x.toFixed(1)}`);
          notes.push(`${at}：「${m.text}」${m.lines} 行`);
          if (where === '大图') await escape();
        }
      }
    }

    // ── 四、「来自」：真名字一行；加长的名字两行，箭头跟着最后一个字 ──
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      for (const long of [null, locale === 'zh' ? '纽约 · 深秋，格林威治村和华盛顿广场的下午' : 'New York · Late Autumn in the West Village']) {
        const at = `「来自」320 宽 ${locale}${long ? ' 加长的名字' : ''}`;
        await phone(320, 568);
        await open(`${BASE_PATH}/${locale === 'en' ? 'en/' : ''}all/`, 500);
        state.step = `单张大图第 2 轮：${at}`;
        if (long) await ev(`(() => { const a = ${CELLS}[0]; a.dataset.fromTitle = ${JSON.stringify(long)}; a.dataset.fromLast = ${JSON.stringify(long.at(-1))}; })()`);
        await openCell(0);
        const m = await ev(`(() => {
          const a = document.querySelector('[data-lb] [data-lb-from]'), text = a.firstElementChild, end = a.querySelector('.lb-end'), r = (e) => e.getBoundingClientRect();
          if (!end) return null;
          // 名字那一块是链接（inline-flex）里的一项，按行高数行数；左对齐，最后一行从这一块的左边开始
          const box = r(text), lh = parseFloat(getComputedStyle(text).lineHeight);
          const ends = end.getClientRects(), e = ends[ends.length - 1], after = getComputedStyle(end, '::after');
          return { lines: Math.round(box.height / lh), h: r(a).height, endRects: ends.length, endTop: e.bottom, lastTop: box.bottom, endLeft: e.left, lastLeft: box.left,
            inLink: e.right <= r(a).right + 0.5, arrow: [after.width, after.marginLeft, after.marginRight], text: a.textContent };
        })()`);
        if (!m) {
          problems.push(`${at}：「来自」里没有 .lb-end`);
          await escape();
          continue;
        }
        expect(`${at} 箭头`, m.arrow.join() === '6px,8px,3px' && m.endRects === 1 && m.inLink, `箭头应该 6px、左 8px、右 3px，跟着最后一个字不折开、不出链接：${JSON.stringify(m)}`);
        if (long) expect(`${at} 两行`, m.lines === 2 && Math.abs(m.endTop - m.lastTop) < 8 && m.endLeft - m.lastLeft > 20 && m.h <= 44,
          `「${m.text}」应该两行，箭头在第二行最后一个字后面，第二行不只剩一个字：${m.lines} 行，高 ${m.h}`);
        else expect(`${at} 一行`, m.lines === 1 && near(m.h, 32, 0.5), `「${m.text}」应该一行、高 32px，实际 ${m.lines} 行、高 ${m.h}`);
        await escape();
      }
    }
  } finally {
    await b.close();
  }
  problems.push(...errors.map((e) => `控制台 · ${e}`));
  return { problems, notes, checked };
}

/**
 * 十、r2 质检的 3 条小调整（DESIGN 3.11「顶部一行」「手机横屏」「键盘」、2.8、第 5 节，组长 2026-12-11），r3 第一步：
 * - 顶上一行放不下时范围名让位、提示不缩（r2 质检问题 1）：手机横屏 7 种尺寸（触屏）、电脑矮窗口 3 种尺寸 × 单张大图页、开着的大图 × 中英文，
 *   范围名换成每个真系列名和故意加长的名字：提示最窄是自己的字宽（min-content），字不出格子，离右边下一样东西（语言按钮 12px、「关闭」的字 22px）不叠；
 *   两半各自一行，提示最多两行、在顶上一行里；范围名最多两行（line-clamp 2），「n / N」跟在右边不缩不折行；间隔 12 / 10px；没有横向滚动；
 *   真系列名在 568 宽以上的手机、800 宽以上的电脑窗口不截断；
 * - 横屏排法下键盘滚照片区（r2 质检问题 2）：电脑 1280×480、手机 667×375，焦点在大图本身、「关闭」、上一张 / 下一张上时，
 *   ↓ 40px、End 到底、Home 回 0、Page Down 照片区高度的 87.5%、Page Up，按了不换张、大图不关；换张后滚回顶上，End 照样能滚；
 *   焦点在照片区里（「来自」链接）时不拦（浏览器自己滚）；电脑正常排法（1280×800）时照片区不滚、后面的页面也不动；
 * - 提示用哪句（遗留 3）：触屏用手机那句，电脑（矮窗口和正常窗口）用电脑那句，文字和 ui.js 一样、分两段；打开时电脑念整句、手机只念前一句。
 * @param {string} chrome @param {string} base
 */
async function runR3q(chrome, base) {
  /** @type {string[]} */
  const problems = track('r2 质检的 3 条小调整');
  /** @type {string[]} */
  const notes = [];
  let checked = 0;
  /** @param {string} label @param {boolean} ok @param {string} detail */
  const expect = (label, ok, detail) => {
    checked += 1;
    if (!ok) problems.push(`${label}：${detail}`);
  };
  const near = (/** @type {number} */ a, /** @type {number} */ b, tol = 1) => Math.abs(a - b) <= tol;
  begin('r2 质检的 3 条小调整', '打开 Chrome');
  const b = await openBrowser(chrome, { noFrames: false });
  const { errors, state, ev, open } = await page(b, base, { noFrames: false, section: 'r2 质检的 3 条小调整' });
  track('r2 质检的 3 条小调整 · 控制台', errors);
  /** 屏幕：touch 是手机（触屏、hover: none），不是就是电脑窗口（hover: hover） @param {number} width @param {number} height @param {boolean} touch */
  const screen = async (width, height, touch) => {
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: touch, maxTouchPoints: touch ? 5 : 1 });
    await b.send('Emulation.setDeviceMetricsOverride', touch
      ? { width, height, deviceScaleFactor: 2, mobile: true, screenOrientation: width > height ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } }
      : { width, height, deviceScaleFactor: 1, mobile: false });
  };
  const KEYS = /** @type {Record<string, number>} */ ({ ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, PageUp: 33, PageDown: 34, Home: 36, End: 35, Escape: 27 });
  /** 按一个键，返回这一下有没有被页面拦下（defaultPrevented） @param {string} key */
  const press = async (key) => {
    await ev(`window.__agKey = null`);
    for (const type of ['keyDown', 'keyUp']) await b.send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: KEYS[key] });
    await sleep(key === 'ArrowLeft' || key === 'ArrowRight' ? 400 : 150);
    return /** @type {boolean | null} */ (await ev('window.__agKey'));
  };
  // 记下最后一次按键有没有被拦下：挂在 window 上，在大图（document 上）之后才轮到
  const WATCH_KEYS = `window.__agWatch || (window.__agWatch = addEventListener('keydown', (e) => { window.__agKey = e.defaultPrevented; }) || 1)`;
  const CELLS = `[...document.querySelectorAll('[data-lightbox] a[data-cell]')].filter((c) => c.getClientRects().length)`;
  /** 最近一次点格子的时刻：大图没打开时报等了多久 */
  let asked = Date.now();
  /** 点开第 i 格（等脚本接管了格子再点），等大图开好、动画做完再量 @param {number} i */
  const openCell = async (i) => {
    await until(() => ev(LB_READY), Boolean);
    asked = Date.now();
    await ev(`${CELLS}[${i}].click()`);
    await until(() => ev(LB_IDLE), Boolean);
  };
  const lbClose = lbCloser(ev, problems);
  /** 按 Esc 关上大图，等它关好（没起作用的立刻往下走，见 lbCloser） */
  const close = async () => {
    await press('Escape');
    await lbClose();
  };
  const LONG = {
    zh: ['纽约 · 深秋，格林威治村和华盛顿广场的下午', '纽约 · 深秋，格林威治村和华盛顿广场的下午，还有河边的长椅和满地的落叶'],
    en: ['Shanghai · Summer Nights and Some Longer Words', 'Shanghai · Summer Nights and Some Longer Words and More, Then Even More Words'],
  };
  /**
   * 顶上一行：范围名依次换成每个名字，每次量一遍（开着的大图或者单张大图页）
   * @param {string[]} names
   */
  const TOP = (names) => `(() => {
    const root = document.querySelector('[data-photo-page], [data-lb]:not([hidden])');
    if (!root) return null;
    const q = (s) => root.querySelector(s), r = (e) => e.getBoundingClientRect();
    const top = q('.lb-top'), n = q('.lb-n'), a = q('.lb-scope'), sc = a.querySelector(':scope > span') ?? a, text = q('[data-lb-scope]') ?? sc;
    const hint = q('.lb-hint'), pos = q('.lb-i'), lang = q('.lb-top > .lang'), cl = q('.lb-close'), clText = cl.querySelector('.lbl');
    const orig = text.textContent, out = [];
    for (const name of [orig, ...${JSON.stringify(names)}]) {
      text.textContent = name;
      const halves = [...hint.querySelectorAll('.k > span, .sw > span')].filter((s) => s.getClientRects().length);
      const hr = r(hint), tr = r(top), lh = parseFloat(getComputedStyle(sc).lineHeight), hlh = parseFloat(getComputedStyle(hint).lineHeight);
      const textL = Math.min(...halves.map((s) => r(s).left)), textR = Math.max(...halves.map((s) => r(s).right));
      const rightL = lang ? r(lang).left : r(clText).left;
      out.push({ name, lines: Math.round(r(sc).height / lh), cut: sc.scrollHeight > sc.clientHeight + 1 || sc.scrollWidth > sc.clientWidth + 1, clamp: getComputedStyle(sc).webkitLineClamp,
        scopeR: r(a).right, posL: r(pos).left, posH: r(pos).height, posShrunk: pos.scrollWidth > pos.clientWidth + 1,
        inHint: textL >= hr.left - 0.5 && textR <= hr.right + 0.5, gap: rightL - textR, halves: halves.map((s) => Math.round(r(s).height / hlh)),
        hintLines: Math.round(hr.height / hlh), hintIn: hr.top >= tr.top - 0.5 && hr.bottom <= tr.bottom + 0.5, minW: getComputedStyle(hint).minWidth,
        hscroll: document.documentElement.scrollWidth > innerWidth });
    }
    text.textContent = orig;
    const vis = (s) => getComputedStyle(q(s)).display !== 'none';
    return { out, gaps: [getComputedStyle(top).columnGap, getComputedStyle(n).columnGap], k: vis('.lb-hint .k'), sw: vis('.lb-hint .sw'),
      words: [...q(vis('.lb-hint .k') ? '.lb-hint .k' : '.lb-hint .sw').children].map((s) => s.textContent), lang: !!lang,
      live: document.querySelector('[data-lb-live]')?.textContent ?? null };
  })()`;
  try {
    // 真系列名（中英文）、全部照片里第一张的单张大图页、第一张的标题（读屏播报用）
    /** @type {Record<string, { names: string[], href: string, title: string, count: number }>} */
    const real = {};
    for (const locale of /** @type {const} */ (['zh', 'en'])) {
      await screen(1280, 800, false);
      await open(`${BASE_PATH}/${locale === 'en' ? 'en/' : ''}all/`, 400);
      real[locale] = await ev(`(() => { const c = ${CELLS}; return { names: [...new Set(c.map((a) => a.dataset.fromTitle).filter(Boolean))], href: c[0].getAttribute('href'), title: c[0].dataset.title ?? '', count: c.length }; })()`);
    }

    // ── 一、顶上一行：范围名让位，提示不缩；提示用哪句 ──
    const sizes = /** @type {[number, number, boolean][]} */ ([
      [480, 320, true], [568, 320, true], [640, 360, true], [667, 375, true], [740, 360, true], [844, 390, true], [932, 430, true],
      [1280, 480, false], [800, 450, false], [640, 360, false],
    ]);
    for (const [w, h, touch] of sizes) {
      for (const where of /** @type {const} */ (['单张大图页', '大图'])) {
        for (const locale of /** @type {const} */ (['zh', 'en'])) {
          const at = `${touch ? '手机横屏' : '电脑窗口'} ${w}×${h} ${where} ${locale}`;
          await screen(w, h, touch);
          if (where === '单张大图页') await open(real[locale].href, 500);
          else {
            await open(`${BASE_PATH}/${locale === 'en' ? 'en/' : ''}all/`, 400);
            await openCell(0);
          }
          state.step = `r2 质检的 3 条小调整：${at}`;
          const names = [...real[locale].names, ...LONG[locale]];
          const m = await ev(TOP(names));
          if (!m) {
            problems.push(`${at}：大图没有打开${await lbWhy(ev, asked)}`);
            continue;
          }
          const words = touch ? [UI[locale].browseHintSwipe, UI[locale].browseHintTap] : [UI[locale].browseHintKeys, UI[locale].browseHintClick];
          expect(`${at} 提示用哪句`, m.k === !touch && m.sw === touch && m.words.join('|') === words.join('|'),
            `应该用${touch ? '手机' : '电脑'}那句「${words.join(' ')}」，分两段；实际电脑那句显示 ${m.k}、手机那句显示 ${m.sw}，「${m.words.join('|')}」`);
          expect(`${at} 间隔`, m.gaps.join() === '12px,10px', `顶上一行 12px、范围名和「n / N」10px，实际 ${m.gaps.join(' / ')}`);
          if (where === '大图') {
            const t = real[locale].title;
            const want = (touch ? UI[locale].photoOpenedTouch : UI[locale].photoOpened)(1, real[locale].count, t ? UI[locale].titleSep + t : '');
            // 播报是打开 60 毫秒后才写进去的：读到这一句为止
            const live = await until(() => ev(`document.querySelector('[data-lb-live]')?.textContent ?? null`), (x) => x === want);
            expect(`${at} 读屏`, live === want, `打开时应该念「${want}」，实际「${live}」`);
          }
          const minGap = m.lang ? 12 : 22;
          /** @type {string[]} */
          const wrapped = [];
          for (const x of m.out) {
            const isReal = !LONG[locale].includes(x.name);
            const label = `${at}「${x.name}」`;
            expect(`${label} 提示`, x.minW === 'min-content' && x.inHint && x.gap >= minGap - 0.5 && x.halves.every((/** @type {number} */ k) => k === 1) && x.hintLines <= 2 && x.hintIn,
              `提示最窄是自己的字宽、字不出格子、离右边${m.lang ? '语言按钮' : '「关闭」的字'}至少 ${minGap}px、两半各自一行、最多两行、在顶上一行里；实际 min-width ${x.minW}，字在格子里 ${x.inHint}，离 ${x.gap.toFixed(1)}px，每半 ${x.halves.join('/')} 行，共 ${x.hintLines} 行，在顶上一行里 ${x.hintIn}`);
            expect(`${label} 范围名`, x.lines <= 2 && x.clamp === '2' && x.scopeR <= x.posL + 0.5 && x.posH < 25 && !x.posShrunk && !x.hscroll,
              `范围名最多两行（line-clamp 2）、「n / N」跟在右边不缩不折行、没有横向滚动；实际 ${x.lines} 行，clamp ${x.clamp}，范围名右 ${x.scopeR.toFixed(1)}、「n / N」左 ${x.posL.toFixed(1)}、高 ${x.posH}，缩了 ${x.posShrunk}，横向滚动 ${x.hscroll}`);
            if (isReal && ((touch && w >= 568) || w >= 800)) expect(`${label} 不截断`, !x.cut, '真系列名不该截断（加省略号）');
            if (isReal && (x.lines === 2 || x.cut)) wrapped.push(`「${x.name}」${x.lines} 行${x.cut ? '加省略号' : ''}`);
          }
          if (wrapped.length) notes.push(`顶上一行 ${at}：${wrapped.join('、')}`);
          if (where === '大图') await close();
        }
      }
    }

    // ── 二、横屏排法下键盘滚照片区 ──
    for (const [w, h, touch] of /** @type {[number, number, boolean][]} */ ([[1280, 480, false], [667, 375, true]])) {
      const at = `键盘 ${touch ? '手机横屏' : '电脑窗口'} ${w}×${h}`;
      await screen(w, h, touch);
      await open(`${BASE_PATH}/all/`, 400);
      state.step = `r2 质检的 3 条小调整：${at}`;
      await ev(WATCH_KEYS);
      // 找一张说明藏得够多的（照片区能滚 41px 以上，↓ 一次 40px 看得出来）
      const SCROLL = `(() => { const m = document.querySelector('[data-lb] .lb-main'); return { top: m.scrollTop, max: m.scrollHeight - m.clientHeight, ch: m.clientHeight, pos: document.querySelector('[data-lb] .lb-i').textContent, open: !document.querySelector('[data-lb]').hidden, focus: document.activeElement?.className ?? '' }; })()`;
      const count = await ev(`${CELLS}.length`);
      let i = 0;
      let s = null;
      for (; i < count; i++) {
        await openCell(i);
        s = await ev(SCROLL);
        if (s.max > 41) break;
        await close();
      }
      if (!s || s.max <= 41) {
        problems.push(`${at}：找不到说明藏起来 41px 以上的照片`);
        continue;
      }
      expect(`${at} 焦点`, s.focus.split(' ').includes('lb'), `打开后焦点应该在大图本身，实际在「${s.focus}」`);
      /** 按一个键，量滚到哪 @param {string} key */
      const step = async (key) => {
        const prevented = await press(key);
        return { prevented, ...(await ev(SCROLL)) };
      };
      const pos0 = s.pos;
      // 每个键从上一次停的位置（prev）滚到哪：↑ ↓ 40px，Page Up / Page Down 照片区高度的 87.5%，Home / End 到顶 / 到底
      const want = /** @type {[string, (x: any, prev: number) => number][]} */ ([
        ['ArrowDown', (x, p) => Math.min(x.max, p + 40)], ['End', (x) => x.max], ['Home', () => 0], ['PageDown', (x, p) => Math.min(x.max, p + 0.875 * x.ch)],
        ['ArrowUp', (_, p) => Math.max(0, p - 40)], ['End', (x) => x.max], ['PageUp', (x, p) => Math.max(0, p - 0.875 * x.ch)], ['Home', () => 0],
      ]);
      let prev = s.top;
      for (const [key, f] of want) {
        const x = await step(key);
        const goal = f(x, prev);
        expect(`${at} 焦点在大图上按 ${key}`, x.prevented === true && near(x.top, goal, 1.5) && x.pos === pos0 && x.open,
          `照片区应该从 ${prev} 滚到 ${goal.toFixed(1)}（能滚 ${x.max}px，高 ${x.ch}px），不换张、不关；实际 ${x.top}，拦下 ${x.prevented}，「${pos0}」→「${x.pos}」，开着 ${x.open}`);
        prev = x.top;
      }
      notes.push(`${at}：第 ${i + 1} 张，说明藏了 ${s.max}px`);
      // 焦点在「关闭」、上一张 / 下一张上：一样滚
      for (const sel of ['.lb-close', '.lb-prev', '.lb-next']) {
        await ev(`document.querySelector('[data-lb] ${sel}').focus()`);
        const x = await step('End');
        const y = await step('Home');
        expect(`${at} 焦点在 ${sel} 上按 End、Home`, near(x.top, x.max, 1.5) && y.top === 0 && y.pos === pos0 && y.open, `End 应该到底 ${x.max}、Home 回 0，实际 ${x.top}、${y.top}，「${y.pos}」，开着 ${y.open}`);
      }
      // 换张：照片区回到顶上，再按 End 照样能滚
      await ev(`document.querySelector('[data-lb]').focus()`);
      await step('End');
      const sw = await step(i > 0 ? 'ArrowLeft' : 'ArrowRight');
      const back = await step(i > 0 ? 'ArrowRight' : 'ArrowLeft');
      const end = await step('End');
      expect(`${at} 换张`, sw.top === 0 && back.top === 0 && back.pos === pos0 && near(end.top, end.max, 1.5) && end.max > 0,
        `换张后照片区应该回到顶上，再按 End 到底；实际换张后 ${sw.top}、换回来 ${back.top}（「${back.pos}」），End ${end.top} / ${end.max}`);
      // 焦点在照片区里（「来自」链接）：不拦，浏览器自己滚
      const hasFrom = await ev(`(() => { const a = document.querySelector('[data-lb] [data-lb-from]'); if (!a || a.closest('[hidden]')) return false; document.querySelector('[data-lb] .lb-main').scrollTop = 0; a.focus({ preventScroll: true }); return document.activeElement === a; })()`);
      if (hasFrom) {
        const x = await step('End');
        expect(`${at} 焦点在「来自」上`, x.prevented === false && x.open, `焦点在照片区里时不该拦（浏览器自己滚），实际拦下 ${x.prevented}，开着 ${x.open}`);
        // 浏览器自己滚是平滑滚动：读到滚到底为止再记（原来按完 150 毫秒就读，有时还差 1px）
        const y = (await until(() => ev(SCROLL), (v) => v.top >= v.max - 0.5)) ?? x;
        notes.push(`${at}：焦点在「来自」上按 End，浏览器自己把照片区滚到 ${y.top} / ${y.max}`);
      } else problems.push(`${at}：这张照片没有「来自」链接，测不了焦点在照片区里`);
      await close();
    }
    // 电脑正常排法：照片区不能滚，按了什么也不发生，后面的页面也不动
    {
      const at = '键盘 电脑正常排法 1280×800';
      await screen(1280, 800, false);
      await open(`${BASE_PATH}/all/`, 400);
      state.step = `r2 质检的 3 条小调整：${at}`;
      await ev(`scrollTo(0, 300)`);
      await ev(WATCH_KEYS);
      const y0 = await ev('scrollY');
      await until(() => ev(LB_READY), Boolean);
      await ev(`${CELLS}.find((c) => c.getBoundingClientRect().top > 0).click()`);
      await until(() => ev(LB_IDLE), Boolean);
      for (const key of ['ArrowDown', 'End', 'PageDown']) await press(key);
      const x = await ev(`(() => { const m = document.querySelector('[data-lb] .lb-main'); return { top: m.scrollTop, max: m.scrollHeight - m.clientHeight, open: !document.querySelector('[data-lb]').hidden }; })()`);
      expect(at, x.top === 0 && x.max <= 0 && x.open, `照片区不该能滚、不滚，大图不关；实际 scrollTop ${x.top}，能滚 ${x.max}px，开着 ${x.open}`);
      await close();
      const y1 = await ev('scrollY');
      expect(`${at} 后面的页面`, y1 === y0, `关上后页面应该还在 ${y0}，实际 ${y1}`);
      // 电脑正常窗口：电脑那句一行，两段并排
      await open(real.en.href, 500);
      const k = await ev(`(() => { const h = document.querySelector('.lb-hint'), k = h.querySelector('.k'); const rs = [...k.children].map((s) => s.getBoundingClientRect()); return { vis: getComputedStyle(k).display !== 'none', words: [...k.children].map((s) => s.textContent), oneLine: Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)) === 1 && rs.length === 2 && Math.abs(rs[0].top - rs[1].top) < 1 }; })()`);
      expect('电脑 1280×800 单张大图页 en 提示', k.vis && k.oneLine && k.words.join('|') === [UI.en.browseHintKeys, UI.en.browseHintClick].join('|'),
        `应该是电脑那句、一行（两段并排），实际显示 ${k.vis}，一行 ${k.oneLine}，「${k.words.join('|')}」`);
    }
  } finally {
    await b.close();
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
    // 淡入用第一个有照片的系列的第一张（哪个系列都行）
    const fadeSeries = catalog.series.find((/** @type {any} */ s) => s.photos.length) ?? catalog.series[0];
    const fade = await runFade(chrome, server.url, { series: fadeSeries.id, photo: fadeSeries.photos[0] });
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
    const lightbox = await runLightbox(chrome, server.url, catalog);
    console.log(`单张大图：查了 ${lightbox.checked} 项（三种页面打开、切换、关闭、后退的 5 个用例、刷新、单张大图页、没有脚本、手机滑动、拍摄参数 4 种 × 3 种宽度 × 中英文、清晰度），${lightbox.problems.length ? `${lightbox.problems.length} 个问题` : '都对'}`);
    problems.push(...lightbox.problems.map((p) => `单张大图 · ${p}`));
    notes = [...notes, ...lightbox.notes];
    const r2 = await runR2(chrome, server.url, series[0].id);
    console.log(`首页第 2 轮：查了 ${r2.checked} 项（「精选」「系列」标题、「查看全部」卡片 × 3 种宽度 × 中英文；左下角的「返回」× 4 页 × 2 种宽度、Tab、目录和大图打开时、名字太长、来源页是自己、切换语言、没有脚本），${r2.problems.length ? `${r2.problems.length} 个问题` : '都对'}`);
    problems.push(...r2.problems.map((p) => `首页第 2 轮 · ${p}`));
    notes = [...notes, ...r2.notes];
    const m3q = await runM3q(chrome, server.url);
    console.log(`单张大图第 2 轮：查了 ${m3q.checked} 项（手机横屏 4 种尺寸 × 全景、16:9，单张大图页有没有脚本；竖着的按钮、提示、读屏；顶上一行 × 2 种宽度；「来自」两行），${m3q.problems.length ? `${m3q.problems.length} 个问题` : '都对'}`);
    problems.push(...m3q.problems.map((p) => `单张大图第 2 轮 · ${p}`));
    notes = [...notes, ...m3q.notes.filter((n) => !n.startsWith('顶上一行') || /2 行/.test(n))];
    const r3q = await runR3q(chrome, server.url);
    console.log(`r2 质检的 3 条小调整：查了 ${r3q.checked} 项（顶上一行 × 手机横屏 7 种、电脑矮窗口 3 种尺寸 × 单张大图页、大图 × 中英文 × 真名字、加长的名字；键盘滚照片区；提示用哪句），${r3q.problems.length ? `${r3q.problems.length} 个问题` : '都对'}`);
    problems.push(...r3q.problems.map((p) => `r2 质检的 3 条小调整 · ${p}`));
    notes = [...notes, ...r3q.notes];
  } finally {
    clearInterval(watchdog);
    server.close();
  }
  for (const p of server.outside) problems.push(`浏览器要了 ${BASE_PATH}/ 以外的地址 ${p}（图标、样式、脚本都要在 ${BASE_PATH}/ 下面）`);
  printSections();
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
    printFound();
    // 出错时还开着的 Chrome 也关掉、删掉临时资料夹，不然 Node 不退出、资料夹留在临时目录里
    await closeAllBrowsers();
  },
);
