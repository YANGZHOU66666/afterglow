// @ts-check
/** verify-dist 读 HTML：每个元素知道自己在不在某个 <a> 里面（质检 M1 问题 4：链接里夹着脚本） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { scanHtml } from '../lib/verify/html.js';

describe('scanHtml 的 link', () => {
  it('<a> 里面的元素（多深都算）link 为 true；<a> 自己、<a> 外面的为 false', () => {
    const { elements } = scanHtml('<nav><a href="/x"><span class="ph"><img src="a"></span><script type="module">x()</script></a><script>y()</script></nav>');
    const link = Object.fromEntries(elements.map((e) => [e.tag + (e.attrs.type ? `:${e.attrs.type}` : ''), e.link]));
    assert.deepEqual(link, { nav: false, a: false, span: true, img: true, 'script:module': true, script: false });
  });
});

describe('scanHtml 的 region（质检 M1 问题 6：内容都要在某个地标里）', () => {
  it('header、main、footer、nav、aside 和 role="dialog" 里面的算；外面的不算；role 优先于标签', () => {
    const { texts } = scanHtml('<body><header>顶</header><div role="dialog"><p>目录</p></div><main><p>正文</p></main><div class="page-end"><a>返回</a></div><footer role="presentation">脚</footer></body>');
    assert.deepEqual(Object.fromEntries(texts.map((t) => [t.text, t.region])), { 顶: true, 目录: true, 正文: true, 返回: false, 脚: false });
  });
});
