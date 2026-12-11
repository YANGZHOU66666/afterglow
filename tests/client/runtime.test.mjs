// @ts-check
/**
 * 内联脚本里能单独测的部分（ARCHITECTURE.md 6.4、6.5）和内联的做法（src/core/inline-script.js）。
 * 浏览器里的行为（滚到原处、换块）由浏览器实测。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { carryFits, isAbandonedTransition } from '../../src/client/carry-runtime.js';
import { nfLangOf } from '../../src/client/not-found-runtime.js';
import { inlineScript } from '../../src/core/inline-script.js';

describe('carryFits：切换语言的记录算不算数', () => {
  const rec = { to: '/afterglow/en/about/', at: 1_000_000, kb: false, top: true };
  it('给这一页的、15 秒以内才算', () => {
    assert.equal(carryFits(rec, '/afterglow/en/about/', 1_000_000 + 14_999), true);
    assert.equal(carryFits(rec, '/afterglow/en/about/', 1_000_000 + 15_000), false);
    assert.equal(carryFits(rec, '/afterglow/about/', 1_000_100), false);
  });
  it('没有记录、记录写坏了、时间在将来：不算', () => {
    assert.equal(carryFits(null, '/afterglow/', 0), false);
    assert.equal(carryFits('x', '/afterglow/', 0), false);
    assert.equal(carryFits({ to: '/afterglow/' }, '/afterglow/', 0), false);
    assert.equal(carryFits(rec, '/afterglow/en/about/', 999_000), false);
  });
});

describe('isAbandonedTransition：浏览器放弃的过渡留下的拒绝（页面拿不到那个过渡，只能在 unhandledrejection 里认）', () => {
  const dom = (/** @type {string} */ message, /** @type {string} */ name) => ({ name, message });
  it('认：过渡被放弃、被跳过', () => {
    assert.equal(isAbandonedTransition(dom('Transition was aborted because of invalid state. Page already revealed', 'InvalidStateError')), true);
    assert.equal(isAbandonedTransition(dom('Transition was aborted because of invalid state. Document hidden', 'InvalidStateError')), true);
    assert.equal(isAbandonedTransition(dom('Transition was skipped', 'AbortError')), true);
  });
  it('不认：别的错误照常报', () => {
    assert.equal(isAbandonedTransition(dom('Failed to fetch', 'TypeError')), false);
    assert.equal(isAbandonedTransition(dom('The operation is insecure.', 'InvalidStateError')), false);
    assert.equal(isAbandonedTransition(dom('Transitional state', 'InvalidStateError')), false);
    assert.equal(isAbandonedTransition(new Error('Transition was aborted')), false, '普通 Error 不算');
    assert.equal(isAbandonedTransition(undefined), false);
    assert.equal(isAbandonedTransition('Transition was skipped'), false);
  });
});

describe('nfLangOf：404 的网址属于哪种语言', () => {
  const variants = [
    { home: '/afterglow/', lang: 'zh-CN' },
    { home: '/afterglow/en/', lang: 'en' },
  ];
  it('取最长的首页前缀', () => {
    assert.equal(nfLangOf('/afterglow/en/no/such/page/', variants), 'en');
    assert.equal(nfLangOf('/afterglow/en/', variants), 'en');
    assert.equal(nfLangOf('/afterglow/no-such/', variants), 'zh-CN');
    assert.equal(nfLangOf('/afterglow/english/', variants), 'zh-CN', '不是 /en/ 下面');
  });
  it('都不是前缀时取第一种', () => {
    assert.equal(nfLangOf('/other/', variants), 'zh-CN');
  });
});

describe('inlineScript：内联脚本的内容', () => {
  it('剥掉 export 和注释，包进立即执行的函数，最后调用', () => {
    const out = inlineScript("// @ts-check\n/** 说明 */\nexport function f(a) {\n  // 行注释\n  return a + 1;\n}\n", 'window.__x = f(1);');
    assert.equal(out, '(function(){function f(a) {\nreturn a + 1;\n}\nwindow.__x = f(1);})();');
    /** @type {any} */
    const w = {};
    new Function('window', out)(w);
    assert.equal(w.__x, 2);
  });

  for (const file of ['src/client/carry-runtime.js', 'src/client/not-found-runtime.js']) {
    it(`${file}：内联后能直接运行，里面没有注释`, () => {
      const out = inlineScript(readFileSync(file, 'utf8'), '');
      assert.doesNotThrow(() => new Function(out.replace(/^\(function\(\)\{/, '').replace(/\}\)\(\);$/, '')));
      assert.doesNotMatch(out, /\/\*|^\s*\/\//m);
      assert.doesNotMatch(out, /[一-鿿]/, '注释里的中文不该带进页面');
    });
  }
});
