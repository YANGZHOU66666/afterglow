// @ts-check
/**
 * 找原图目录、给用户看的路径。sync、release、config:check 共用。
 */
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

/** @param {string} child @param {string} parent */
export function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * 原图目录：--originals > 环境变量 AFTERGLOW_ORIGINALS > 从仓库往上逐级找名叫 originals 的文件夹。
 * 往上找是因为仓库可能在 photo gallery/photos，也可能在 photo gallery/work/m1。
 * @param {{ root: string, explicit?: string, command: string }} o
 * @returns {{ dir: string } | { error: string }}
 */
export function findOriginalsDir({ root, explicit, command }) {
  let dir;
  if (explicit) {
    dir = path.resolve(explicit);
  } else {
    for (let d = path.dirname(root); ; d = path.dirname(d)) {
      const candidate = path.join(d, 'originals');
      if (existsSync(candidate) && statSync(candidate).isDirectory()) {
        dir = candidate;
        break;
      }
      if (path.dirname(d) === d) break;
    }
  }
  if (!dir || !existsSync(dir) || !statSync(dir).isDirectory()) {
    return { error: `找不到原图目录${dir ? `：${dir}` : ''}。用 npm run ${command} -- --originals <目录> 或环境变量 AFTERGLOW_ORIGINALS 指定` };
  }
  if (isInside(dir, root)) return { error: `原图目录 ${dir} 在仓库里面。原图不能进仓库，请放在仓库外。` };
  return { dir };
}

/**
 * 给用户看的路径：在仓库里写相对仓库的，在工作区里写相对工作区的（originals/afterglow.json），否则写完整路径。
 * @param {string} root 仓库根目录
 * @param {string} file
 */
export function displayPath(root, file) {
  for (const base of [root, path.dirname(root), path.dirname(path.dirname(root))]) {
    if (isInside(file, base)) return path.relative(base, file).split(path.sep).join('/');
  }
  return file;
}
