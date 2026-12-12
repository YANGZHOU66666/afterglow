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
    const test = at(/^run: npm test$/), check = at(/^run: npx astro check$/), astro = at(/^run: npm run build$/);
    assert.ok(test >= 0 && check >= 0 && astro >= 0, build.join('\n'));
    assert.ok(test < astro && check < astro);
  });
});

describe('deploy.yml 缓存处理好的图片（ARCHITECTURE.md 5.3，M5）', () => {
  const build = block('  build:');
  const at = (/** @type {RegExp} */ re) => build.findIndex((l) => re.test(l));
  /** 从第 i 行往下，到下一步（下一个 "- name:"）为止 */
  const stepAt = (/** @type {number} */ i) => {
    const start = build.slice(0, i + 1).findLastIndex((l) => l.startsWith('- name:'));
    const end = build.findIndex((l, j) => j > start && l.startsWith('- name:'));
    return build.slice(start, end < 0 ? undefined : end);
  };

  it('先算键、取回，再构建；构建以后整理、存，再检查、上传', () => {
    const order = [/^run: node scripts\/image-cache\.mjs key >> "\$GITHUB_OUTPUT"$/, /^uses: actions\/cache\/restore@/, /^run: npm run build$/, /^run: node scripts\/image-cache\.mjs prune$/, /^uses: actions\/cache\/save@/, /^run: npm run verify$/, /^uses: actions\/upload-pages-artifact@/].map(at);
    assert.ok(order.every((i) => i >= 0), build.join('\n'));
    assert.deepEqual([...order].sort((a, b) => a - b), order);
  });

  it('取回和存用同一个键、同一个目录；取回时只按前一段找最近的一份', () => {
    const restore = stepAt(at(/^uses: actions\/cache\/restore@/));
    const save = stepAt(at(/^uses: actions\/cache\/save@/));
    assert.ok(restore.includes('key: ${{ steps.images.outputs.key }}') && save.includes('key: ${{ steps.images.outputs.key }}'));
    assert.ok(restore.includes('path: ${{ steps.images.outputs.path }}') && save.includes('path: ${{ steps.images.outputs.path }}'));
    assert.ok(restore.includes('restore-keys: ${{ steps.images.outputs.prefix }}'), restore.join('\n'));
    assert.ok(restore.includes('id: images-restore'));
  });

  it('键完全对上时不整理、不再存', () => {
    for (const re of [/^run: node scripts\/image-cache\.mjs prune$/, /^uses: actions\/cache\/save@/]) {
      assert.ok(stepAt(at(re)).includes("if: steps.images-restore.outputs.cache-hit != 'true'"), stepAt(at(re)).join('\n'));
    }
  });

  it('不再用 withastro/action：它自带的缓存每次部署按提交号另存一份，键里也没有 sharp 版本', () => {
    assert.ok(!build.some((l) => /withastro\/action/.test(l)));
  });
});

