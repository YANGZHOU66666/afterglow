// @ts-check
/**
 * release 的提交说明：和 sync 结尾那句汇总说法一致（新增、更新、删除几张，文字或排序有没有改动）。
 *
 * 比的是上一次提交里的 catalog.json 和这次的，用 diffCatalog 算，不数 git 里的文件变化：
 * 母版图的文件名带指纹，换了一张照片的图，git 看到的是加了一个文件、删了一个文件（M5 质检 D 轮问题 2）。
 */
import { diffCatalog } from './catalog/diff.js';

/** @typedef {import('../../src/model/catalog-schema.js').Catalog} Catalog */

/**
 * @param {Catalog | undefined} prev 上一次提交里的发布数据（第一次发布、读不出来时没有：全部算新增）
 * @param {Catalog} next 这次的
 * @returns {string}
 */
export function commitMessage(prev, next) {
  const d = diffCatalog(prev, next);
  // 「更新」和 sync 数的一样：原图换了（指纹变了），或者处理参数变了、母版图重新生成了
  const before = new Map((prev?.photos ?? []).map((p) => [p.id, p]));
  const updated = next.photos.filter((p) => {
    const old = before.get(p.id);
    return old && (old.sourceHash !== p.sourceHash || old.pipeline !== p.pipeline || old.file !== p.file);
  });
  const photos = [
    d.added.length && `新增 ${d.added.length} 张`,
    updated.length && `更新 ${updated.length} 张`,
    d.removed.length && `删除 ${d.removed.length} 张`,
  ].filter(Boolean);
  const parts = [photos.length && `${photos.join('、')}照片`, d.textChanged && '文字或排序有改动'].filter(Boolean);
  // 什么都没数到（例如只是 catalog.json 里字段的先后变了）：release 这时一般没有东西可提交，有的话只写「内容更新」
  return parts.length ? `内容更新：${parts.join('，')}` : '内容更新';
}
