#!/usr/bin/env node
// @ts-check
/**
 * npm run schema：由 scripts/lib/config/config-schema.js 生成 schema/afterglow.schema.json（编辑器提示用）。
 * 改了配置的字段之后运行一次，把生成的文件一起提交。忘了运行的话 npm test 会失败。
 */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildJsonSchema } from './lib/config/config-schema.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCHEMA_FILE = path.join(ROOT, 'schema', 'afterglow.schema.json');

/** 生成的文件内容（测试拿它和仓库里的比） */
export function renderSchema() {
  return `${JSON.stringify(buildJsonSchema(), null, 2)}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  writeFileSync(SCHEMA_FILE, renderSchema());
  console.log(`✓ 已生成 ${path.relative(ROOT, SCHEMA_FILE)}`);
}
