// @ts-check
/**
 * npm run check:browser 关掉 Chrome 以后，删掉 Chrome 自己在系统临时目录建的单例目录（scripts/lib/browser/chrome.js，r2 质检）。
 * 只认我们自己资料夹里的 SingletonSocket 链接指向的目录；里面有单例以外的东西就不删。真的起 Chrome 的那一路在 check:browser 里。
 */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, describe, it } from 'node:test';
import { removeSingleton, singletonDir } from '../lib/browser/chrome.js';

const tmp = mkdtempSync(path.join(os.tmpdir(), 'afterglow-chrome-test-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

/** 一个像 Chrome 建的单例目录，和指向它的资料夹 @param {string} name @param {string[]} [extra] 单例以外多放的文件 */
const plant = (name, extra = []) => {
  const dir = path.join(tmp, name);
  const profile = path.join(tmp, `${name}-profile`);
  mkdirSync(dir);
  mkdirSync(profile);
  for (const f of ['SingletonSocket', 'SingletonCookie', ...extra]) writeFileSync(path.join(dir, f), '');
  symlinkSync(path.join(dir, 'SingletonSocket'), path.join(profile, 'SingletonSocket'));
  symlinkSync('12345', path.join(profile, 'SingletonCookie'));
  return { dir, profile };
};

describe('Chrome 的单例目录', () => {
  it('从资料夹里的 SingletonSocket 链接找到它，删掉', () => {
    const { dir, profile } = plant('com.google.Chrome.aaaaaa');
    assert.equal(singletonDir(profile), dir);
    removeSingleton(dir);
    assert.equal(existsSync(dir), false);
  });

  it('里面有单例以外的东西：不删', () => {
    const { dir, profile } = plant('com.google.Chrome.bbbbbb', ['别的东西']);
    removeSingleton(/** @type {string} */ (singletonDir(profile)));
    assert.equal(existsSync(path.join(dir, '别的东西')), true);
    assert.equal(existsSync(path.join(dir, 'SingletonSocket')), true);
  });

  it('没有链接、链接指的不是 SingletonSocket：找不到，不删任何东西', () => {
    const empty = path.join(tmp, 'empty-profile');
    mkdirSync(empty);
    assert.equal(singletonDir(empty), null);
    assert.equal(singletonDir(path.join(tmp, 'no-such-profile')), null);
    const odd = path.join(tmp, 'odd-profile');
    mkdirSync(odd);
    symlinkSync(path.join(tmp, 'somewhere', 'else'), path.join(odd, 'SingletonSocket'));
    assert.equal(singletonDir(odd), null);
  });

  it('已经没有了（Chrome 正常退出时自己删了）：不出错', () => {
    assert.doesNotThrow(() => removeSingleton(path.join(tmp, 'com.google.Chrome.gone')));
  });
});
