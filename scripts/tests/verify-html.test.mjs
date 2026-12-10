// @ts-check
/** verify-dist 用的 HTML 扫描：父元素、<script> 的原文、紧跟着的兄弟元素（等高行的调用要紧跟在容器后面，8.3） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { nextSibling, scanHtml } from '../lib/verify/html.js';

describe('scanHtml：父元素和兄弟元素', () => {
  const html = '<main><div data-rows><a><img src="x"></a><a><span>t</span></a></div><script>go()</script><p>x</p></main><footer></footer>';
  const { elements } = scanHtml(html);
  const at = (/** @type {string} */ tag) => elements.findIndex((e) => e.tag === tag);

  it('记下父元素、<script> 的原文', () => {
    assert.equal(elements[at('div')].parent, at('main'));
    assert.equal(elements[at('img')].parent, at('a'));
    assert.equal(elements[at('main')].parent, -1);
    assert.equal(elements[at('script')].content, 'go()');
  });

  it('nextSibling：跳过自己里面的东西；是最后一个时没有', () => {
    assert.equal(nextSibling(elements, at('div'))?.tag, 'script');
    assert.equal(nextSibling(elements, at('script'))?.tag, 'p');
    assert.equal(nextSibling(elements, at('p')), undefined);
    assert.equal(nextSibling(elements, at('main'))?.tag, 'footer');
    assert.equal(nextSibling(elements, at('span')), undefined);
  });
});
