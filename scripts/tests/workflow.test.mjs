// @ts-check
/**
 * 自动部署流程的权限（质检问题 11）：npm test
 * 顶层只能读代码；发布网站的权限（pages、id-token）只给 deploy 这一步，build 拿不到。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const text = readFileSync(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8');
const lines = text.split('\n').filter((l) => l.trim() && !l.trim().startsWith('#'));

/**
 * 取某一段（以 header 开头、缩进比它深的行）里 key: value 形式的内容，去掉行尾注释。
 * @param {string} header 例如 'permissions:' 或 '  deploy:'
 */
function block(header) {
  const start = lines.findIndex((l) => l.replace(/\s+#.*$/, '') === header);
  assert.ok(start >= 0, `找不到 ${header}`);
  const indent = header.length - header.trimStart().length;
  const body = [];
  for (const l of lines.slice(start + 1)) {
    if (l.length - l.trimStart().length <= indent) break;
    body.push(l.replace(/\s+#.*$/, '').trim());
  }
  return body;
}

describe('deploy.yml 的权限', () => {
  it('顶层只有 contents: read', () => {
    assert.deepEqual(block('permissions:'), ['contents: read']);
  });

  it('deploy 这一步才有 pages: write 和 id-token: write', () => {
    const deploy = block('  deploy:');
    const i = deploy.indexOf('permissions:');
    assert.ok(i >= 0, 'deploy 里要写 permissions');
    assert.deepEqual(deploy.slice(i + 1, i + 3).sort(), ['id-token: write', 'pages: write']);
  });

  it('build 这一步没有任何写权限', () => {
    const build = block('  build:');
    assert.ok(!build.some((l) => /write/.test(l)), build.join('\n'));
  });
});

describe('deploy.yml 构建前先检查（ARCHITECTURE.md 10.1）', () => {
  it('npm test 和 astro check 在构建那一步之前', () => {
    const build = block('  build:');
    const at = (/** @type {RegExp} */ re) => build.findIndex((l) => re.test(l));
    const test = at(/^run: npm test$/), check = at(/^run: npx astro check$/), astro = at(/^uses: withastro\/action@/);
    assert.ok(test >= 0 && check >= 0 && astro >= 0, build.join('\n'));
    assert.ok(test < astro && check < astro);
  });
});

