// @ts-check
/**
 * 「返回」（丁）（ARCHITECTURE.md 8.4，DESIGN 3.8）。每页都带这段脚本：
 * - 打开时把这一页的名字（<html data-page-name>）记进 sessionStorage，下一页的「返回」用它写「返回 + 名字」；
 * - 这一页有「返回」时：从本站点进来的，文字换成「返回 + 上一页的名字」（认不出名字只写「返回」），点了 history.back()；
 *   其他情况保留构建时写好的「返回首页」链接。按着 Ctrl、Cmd 等点的照常打开首页。
 * 界面文字都在链接上：data-back 是只写「返回」时的字，data-back-template 是「返回{name}」。
 * 来源页用 page-memory 的 pageReferrer：网站自己重载这一页时（来源页变成了自己）用这一页正常打开时记下的那个。
 */
import { backTarget } from './lib/back-target.js';
import { pageReferrer, recallPage, rememberPage } from './lib/page-memory.js';

export const selector = 'a[data-back]';

const root = document.documentElement;
const pageName = root.dataset.pageName;
if (pageName) rememberPage(location.pathname, pageName, root.lang);

/** @type {WeakSet<Element>} */
const mounted = new WeakSet();
/** 这一页真正的来源页：有「返回」的页面才算（页尾、页头两个链接只算一次） @type {string | undefined} */
let referrer;

/** @param {HTMLElement} a */
export function mount(a) {
  if (!(a instanceof HTMLAnchorElement) || mounted.has(a)) return;
  mounted.add(a);
  const alternates = [...document.querySelectorAll('link[rel="alternate"][hreflang]')]
    .filter((l) => l instanceof HTMLLinkElement && l.hreflang !== root.lang && l.hreflang !== 'x-default')
    .map((l) => /** @type {HTMLLinkElement} */ (l).href);
  const target = backTarget({
    referrer: (referrer ??= pageReferrer(location.href, document.referrer)),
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
  const text = target.name && template ? template.replace('{name}', target.name) : bare;
  if (text) a.textContent = text;
  a.addEventListener('click', (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    history.back();
  });
}

for (const el of document.querySelectorAll(selector)) if (el instanceof HTMLElement) mount(el);
