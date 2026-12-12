// @ts-check
/** verify-dist 对分享卡片的检查（scripts/lib/verify/share-card.js；DESIGN 3.18，M5） */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkNoShareTags, checkShareImage, checkShareTags, expectedShareTags } from '../lib/verify/share-card.js';
import { SHARE_IMAGE } from '../../src/model/image-presets.js';

const ROOT = 'https://yangzhou66666.github.io/afterglow/';
const WANT = {
  title: '外滩 · Afterglow',
  description: '十点以后，江边的人还是很多。',
  siteName: 'Afterglow',
  image: `${ROOT}_astro/16-shanghai-bund-night-panorama.95544132.share-1a2b3c4d.jpg`,
  alt: '外滩',
};
/** 照 HeadMeta 写好的一整页标签 */
const good = () => expectedShareTags(WANT).map(([attr, name, content]) => ({ attrs: { [attr]: name, content } }));

describe('分享卡片：每页的标签', () => {
  it('齐全、对得上：没有问题', () => {
    assert.deepEqual(checkShareTags(good(), WANT, ROOT), []);
    assert.equal(good().length, 15, 'DESIGN 3.18 的 12 条加上 og:title、og:description、description');
  });

  it('少了、多了、内容不对，都说清是哪一条', () => {
    const metas = good().filter((m) => m.attrs.name !== 'twitter:card');
    metas.push({ attrs: { property: 'og:image', content: WANT.image } });
    const alt = metas.find((m) => m.attrs.property === 'og:image:alt');
    if (alt) alt.attrs.content = '别的';
    assert.deepEqual(checkShareTags(metas, WANT, ROOT), [
      '<meta property="og:image"> 有 2 个，应该只有一个',
      '<meta property="og:image:alt"> 是「别的」，应该是「外滩」',
      '没有 <meta name="twitter:card">',
    ]);
  });

  it('分享图要写完整的网址；替代文字、描述不能是空的', () => {
    const want = { ...WANT, image: '/afterglow/_astro/x.share-1a2b3c4d.jpg', alt: ' ', description: '' };
    const problems = checkShareTags([], want, ROOT);
    assert.ok(problems.includes('描述是空的'));
    assert.ok(problems.includes('分享图的替代文字是空的'));
    assert.ok(problems.some((p) => p.startsWith('分享图的网址 /afterglow/_astro/x.share-1a2b3c4d.jpg 要写完整的网址')));
  });

  it('404 不能有 og:、twitter:、itemprop 标签；别的 meta 不管', () => {
    assert.deepEqual(checkNoShareTags([{ attrs: { name: 'robots', content: 'noindex' } }, { attrs: { name: 'theme-color', content: 'x' } }]), []);
    assert.deepEqual(checkNoShareTags(good().filter((m) => ['og:image', 'twitter:card', 'name'].includes(m.attrs.property ?? m.attrs.name ?? m.attrs.itemprop))), [
      '不该有分享卡片的标签 <meta property="og:image">',
      '不该有分享卡片的标签 <meta name="twitter:card">',
      '不该有分享卡片的标签 <meta itemprop="name">',
    ]);
  });
});

describe('分享卡片：每张图', () => {
  const ok = { name: 'a.share-1a2b3c4d.jpg', bytes: 100 * 1024, width: SHARE_IMAGE.width, height: SHARE_IMAGE.height, format: 'jpeg' };

  it('1200×630 的 JPEG、300KB 以内：没有问题；正好 300KB 也行', () => {
    assert.deepEqual(checkShareImage(ok), []);
    assert.deepEqual(checkShareImage({ ...ok, bytes: SHARE_IMAGE.maxBytes }), []);
  });

  it('超过 300KB、尺寸不对、不是 JPEG：都报，超过的说怎么减', () => {
    const [big] = checkShareImage({ ...ok, bytes: SHARE_IMAGE.maxBytes + 2048 });
    assert.match(big, /^分享图 a\.share-1a2b3c4d\.jpg 有 302\.0 KB，超过 300 KB/);
    assert.match(big, /降噪/);
    assert.deepEqual(checkShareImage({ ...ok, width: 1200, height: 800, format: 'webp' }), ['分享图 a.share-1a2b3c4d.jpg 是 webp，应该是 JPEG', '分享图 a.share-1a2b3c4d.jpg 是 1200×800，应该是 1200×630']);
  });
});
