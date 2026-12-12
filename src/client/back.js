// @ts-check
/**
 * 「返回」（丁）（ARCHITECTURE.md 8.4，DESIGN 3.8）。每页都带这段脚本：
 * - 打开时把这一页的名字（<html data-page-name>）记进 sessionStorage，下一页的「返回」用它写「返回 + 名字」；
 * - 这一页有「返回」（左下角的胶囊，BackPill）时：从本站点进来的，文字换成「返回 + 上一页的名字」（认不出名字只写「返回」），
 *   写进链接里的 span.t（直接写链接会把这层冲掉，省略号就没了），点了 history.back()；
 *   其他情况保留构建时写好的「返回首页」链接。按着 Ctrl、Cmd 等点的照常打开首页。
 * 界面文字都在链接上：data-back 是只写「返回」时的字，data-back-template 是「返回{name}」。
 * 名字退回了另一种语言时（<html data-page-name-lang>；英文页上没有英文的系列名、照片标题），名字的 lang 和页面的 lang 分开记：
 * 写「返回」时名字那段包一层带名字 lang 的 span（DESIGN 第 8 节第 7 条）；认来源页是不是另一种语言照旧看页面的 lang。
 * 来源页用 page-memory 的 pageReferrer：网站自己重载这一页时（来源页变成了自己）用这一页正常打开时记下的那个。
 */
import { backTarget } from './lib/back-target.js';
import { pageReferrer, recallPage, rememberPage } from './lib/page-memory.js';

export const selector = 'a[data-back]';

const root = document.documentElement;
const pageName = root.dataset.pageName;
if (pageName) rememberPage(location.pathname, pageName, root.lang, root.dataset.pageNameLang);

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();
/** @param {HTMLElement} a */
export function mount(a) {
  if (!(a instanceof HTMLAnchorElement) || mounted.has(a)) return;
  mounted.add(a);
  const alternates = [...document.querySelectorAll('link[rel="alternate"][hreflang]')]
    .filter((l) => l instanceof HTMLLinkElement && l.hreflang !== root.lang && l.hreflang !== 'x-default')
    .map((l) => /** @type {HTMLLinkElement} */ (l).href);
  const target = backTarget({
    // 每页只有一个「返回」，只算一次来源页（有「返回」的页面才算）
    referrer: pageReferrer(location.href, document.referrer),
    here: location.href,
    historyLength: history.length,
    home: a.href,
    alternates,
    lang: root.lang,
    recall: recallPage,
  });
  if (!target.back) return;
  const template = a.dataset.backTemplate;
  const bare = a.dataset.back;
  // 写进第一个子节点（span.t），不写整个链接：那样会把这层 span 冲掉，省略号就没了（首页也带这段脚本，不多加字节）
  const t = /** @type {Element} */ (a.firstChild);
  if (target.name && template) {
    const [before, after = ''] = template.split('{name}');
    t.replaceChildren(before, target.nameLang ? Object.assign(document.createElement('span'), { lang: target.nameLang, textContent: target.name }) : target.name, after);
  } else if (bare) t.textContent = bare;
  a.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.back();
  });
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
