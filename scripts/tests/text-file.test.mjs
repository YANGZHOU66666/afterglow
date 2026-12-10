// @ts-check
/** 文字文件解析的测试：npm test */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { parseTextFile, summarize } from '../lib/text-file.mjs';
import { photoIdFromFilename, titleFromFolder } from '../lib/scan.mjs';

describe('parseTextFile', () => {
  it('没有头部字段时，整个文件都是正文', () => {
    const r = parseTextFile('只有一段说明。\n', 'photo');
    assert.deepEqual(r, { fields: {}, body: '只有一段说明。', errors: [] });
  });

  it('空文件、空头部都可以', () => {
    assert.deepEqual(parseTextFile('', 'photo'), { fields: {}, body: '', errors: [] });
    assert.deepEqual(parseTextFile('---\n---\n', 'series'), { fields: {}, body: '', errors: [] });
    assert.deepEqual(parseTextFile('---\n# 只有注释\n---\n正文', 'series'), { fields: {}, body: '正文', errors: [] });
  });

  it('中文字段名，宽松的写法', () => {
    const r = parseTextFile(
      [
        '﻿---',
        '标题: 金门大桥',
        '精选: 是',
        '排序: 2',
        '替代文字: 粉色天空下的金门大桥',
        '相机: FUJIFILM X-T5',
        '焦距: 23mm',
        '光圈: f/1.4',
        '快门: 1/250 秒',
        'ISO: 400',
        '拍摄日期: 2025/10/12 18:30',
        '---',
        '',
        '第一段。',
        '',
        '第二段。',
      ].join('\r\n'),
      'photo',
    );
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.fields, {
      title: '金门大桥',
      featured: true,
      order: 2,
      alt: '粉色天空下的金门大桥',
      camera: 'FUJIFILM X-T5',
      focalLength: 23,
      aperture: 1.4,
      shutter: '1/250',
      iso: 400,
      takenAt: '2025-10-12T18:30:00',
    });
    assert.equal(r.body, '第一段。\n\n第二段。');
  });

  it('全角冒号、冒号后不空格也认', () => {
    const r = parseTextFile('---\n标题：金门大桥\n精选:是\n拍摄日期： 2025-10-12 18:30\n---\n', 'photo');
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.fields, { title: '金门大桥', featured: true, takenAt: '2025-10-12T18:30:00' });
  });

  it('正文里的 --- 不会被当成头部的结尾', () => {
    const r = parseTextFile('---\n# 上下两条 --- 之间是头部\n标题: A\n---\n正文\n\n---\n\n分隔线后', 'photo');
    assert.deepEqual(r.fields, { title: 'A' });
    assert.equal(r.body, '正文\n\n---\n\n分隔线后');
  });

  it('英文字段名也认', () => {
    const r = parseTextFile('---\ntitle: Golden Gate\nfeatured: true\n---\n', 'photo');
    assert.deepEqual(r.fields, { title: 'Golden Gate', featured: true });
  });

  it('精选：否 / false / 留空', () => {
    assert.equal(parseTextFile('---\n精选: 否\n---', 'photo').fields.featured, false);
    assert.equal(parseTextFile('---\n精选: false\n---', 'photo').fields.featured, false);
    assert.equal(parseTextFile('---\n精选:\n---', 'photo').fields.featured, undefined);
  });

  it('写错字段名时报错，并列出能写的字段', () => {
    const r = parseTextFile('---\n标提: 错别字\n---\n', 'series');
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^第 2 行：不认识的字段「标提」.*标题、排序、封面/);
  });

  it('同类文件才有的字段：系列文件里不能写「精选」', () => {
    const r = parseTextFile('---\n精选: 是\n---\n', 'series');
    assert.match(r.errors[0], /不认识的字段「精选」/);
  });

  it('值看不懂时报错', () => {
    const r = parseTextFile('---\n精选: 也许\n排序: 第一\n快门: 很快\n拍摄日期: 去年秋天\n---\n', 'photo');
    assert.equal(r.errors.length, 4);
    assert.match(r.errors[0], /^第 2 行：「精选」写「是」或「否」，现在写的是「也许」/);
    assert.match(r.errors[3], /^第 5 行：「拍摄日期」/);
  });

  it('同一个字段写两次报错，说明是哪两行', () => {
    const r = parseTextFile('---\nISO: 100\n感光度: 200\n标题: A\n标题: B\n---\n', 'photo');
    assert.deepEqual(r.errors, [
      '第 3 行：「感光度」和第 2 行的「ISO」是同一个字段，只能写一次',
      '第 5 行：「标题」在第 4 行已经写过了，只能写一次',
    ]);
  });
});

/** 只取标题，并确认没有报错 @param {string} line */
function titleOf(line) {
  const r = parseTextFile(`---\n${line}\n---\n正文`, 'photo');
  assert.deepEqual(r.errors, [], line);
  return r.fields.title;
}

describe('问题 1：头部写坏了不能当正文发布', () => {
  it('少了结尾的 ---：报错，不发布任何正文', () => {
    const r = parseTextFile('---\n标题: 金门大桥\n精选: 是\n\n这是说明。\n', 'photo');
    assert.equal(r.body, '');
    assert.deepEqual(r.fields, {});
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^第 1 行：头部开头有 ---，但下面少了结尾的 ---.*第 4 行上面加一行 ---/);
  });

  it('少了结尾的 ---，正文里恰好有分隔线：说明文字被当成字段时报错', () => {
    const r = parseTextFile('---\n标题: A\n\n这是说明\n\n---\n后面', 'photo');
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^第 4 行：「这是说明」不是「字段名: 值」的写法.*挪到第二行 --- 的下面/);
  });

  it('开头多了空行：照常解析，行号按原文件算', () => {
    const r = parseTextFile('\n\n  \n---\n标题: 金门大桥\n精选: 也许\n---\n正文', 'photo');
    assert.equal(r.fields.title, '金门大桥');
    assert.equal(r.body, '正文');
    assert.deepEqual(r.errors, ['第 6 行：「精选」写「是」或「否」，现在写的是「也许」']);
  });

  it('BOM 和 Windows 换行不影响行号', () => {
    const r = parseTextFile('﻿\r\n---\r\n标提: x\r\n---\r\n', 'photo');
    assert.match(r.errors[0], /^第 3 行：不认识的字段「标提」/);
  });

  it('忘了写开头的 ---：第一行是字段时报错', () => {
    const r = parseTextFile('\n标题: 金门大桥\n精选: 是\n\n这是说明。', 'photo');
    assert.equal(r.body, '');
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], /^第 2 行：「标题: 金门大桥」看起来是头部字段，但上面少了一行 ---/);
  });

  it('普通的说明文字（第一行有冒号但不是字段名）照常当正文', () => {
    const r = parseTextFile('地点：旧金山\n\n傍晚。', 'photo');
    assert.deepEqual(r, { fields: {}, body: '地点：旧金山\n\n傍晚。', errors: [] });
  });

  it('问题 20：「———」「- - -」：报错，只说清楚正确写法', () => {
    const a = parseTextFile('———\n标题: A\n———\n', 'photo');
    assert.deepEqual(a.errors, ['第 1 行：头部的分隔线要单独一行写三个英文减号 ---，中间不要有空格，现在写的是「———」']);
    const b = parseTextFile('---\n标题: A\n——\n正文', 'photo');
    assert.deepEqual(b.errors, ['第 3 行：头部结尾的分隔线要单独一行写三个英文减号 ---，中间不要有空格，现在写的是「——」']);
    const c = parseTextFile('- - -\n标题: A\n- - -\n', 'photo');
    assert.deepEqual(c.errors, ['第 1 行：头部的分隔线要单独一行写三个英文减号 ---，中间不要有空格，现在写的是「- - -」']);
    const d = parseTextFile('---\n标题: A\n- - -\n正文', 'photo');
    assert.match(d.errors[0], /^第 3 行：头部结尾的分隔线.*现在写的是「- - -」$/);
    for (const e of [...a.errors, ...b.errors, ...c.errors, ...d.errors]) assert.doesNotMatch(e, /输入法/);
  });

  it('多于三个减号也算分隔线', () => {
    assert.deepEqual(parseTextFile('----\n标题: A\n-----\n正文', 'photo'), { fields: { title: 'A' }, body: '正文', errors: [] });
  });
});

describe('问题 2、3、7：冒号后面的内容一律当纯文本', () => {
  it('特殊符号原样保留，不报错，不崩溃', () => {
    for (const title of [
      '黄昏: 金门大桥',
      '黄昏：金门大桥',
      '[草稿] 金门大桥',
      '{夜景}',
      '@金门',
      '>_< 好冷',
      '%100 晴',
      '*星空*',
      '&金门大桥',
      '金门大桥 #1',
      '第 #1 张',
      '007',
      '1.50',
      '"金门大桥',
      '!重要',
      '| 竖线',
      'yes',
      'null',
      '~',
    ]) {
      assert.equal(titleOf(`标题: ${title}`), title);
    }
  });

  it('行首多了空格或 Tab、全角冒号、冒号后不空格都认', () => {
    assert.equal(titleOf('   标题: A'), 'A');
    assert.equal(titleOf('\t标题:\tA'), 'A');
    assert.equal(titleOf('标题：A'), 'A');
    assert.equal(titleOf('标题:A'), 'A');
    assert.equal(titleOf('标题 ： A  '), 'A');
  });

  it('整段值被一对引号包住时去掉引号，其他引号保留', () => {
    assert.equal(titleOf('标题: "黄昏: 金门大桥"'), '黄昏: 金门大桥');
    assert.equal(titleOf("标题: '金门大桥'"), '金门大桥');
    assert.equal(titleOf('标题: “金门大桥”'), '金门大桥');
    assert.equal(titleOf('标题: ‘金门大桥’'), '金门大桥', '问题 20：中文单引号');
    assert.equal(titleOf('标题: ‘ 金门 ’'), '金门');
    assert.equal(titleOf('标题: ‘金门’和‘海湾’'), '‘金门’和‘海湾’');
    assert.equal(titleOf('标题: 他说‘好’'), '他说‘好’');
    assert.equal(titleOf('标题: ’金门‘'), '’金门‘', '方向反了不算一对');
    assert.equal(titleOf('标题: 「金门大桥」'), '「金门大桥」');
    assert.equal(titleOf('标题: "金门大桥'), '"金门大桥');
    assert.equal(titleOf('标题: "金门" 和 "海湾"'), '"金门" 和 "海湾"');
    assert.equal(titleOf('标题: 他说"你好"'), '他说"你好"');
    assert.equal(titleOf('标题: ""'), undefined);
  });

  it('以 # 开头的整行是注释', () => {
    const r = parseTextFile('---\n# 标题: 不算\n  # 也是注释\n标题: 算 # 这个 # 保留\n---\n', 'photo');
    assert.deepEqual(r, { fields: { title: '算 # 这个 # 保留' }, body: '', errors: [] });
  });

  it('数字字段：全角数字也认，写错了报错并带上原文', () => {
    const r = parseTextFile('---\n排序: ０７\n感光度: ISO ４００\n---\n', 'photo');
    assert.deepEqual(r.fields, { order: 7, iso: 400 });
    const bad = parseTextFile('---\n排序: 1.5.2\n---\n', 'photo');
    assert.deepEqual(bad.errors, ['第 2 行：「排序」应该是一个数字，例如 1、2、3，现在写的是「1.5.2」']);
  });

  it('没有冒号的行、冒号前没有字段名：中文报错带行号', () => {
    const r = parseTextFile('---\n标题 金门大桥\n: 金门\n---\n', 'photo');
    assert.equal(r.errors.length, 2);
    assert.match(r.errors[0], /^第 2 行：「标题 金门大桥」不是「字段名: 值」的写法/);
    assert.match(r.errors[1], /^第 3 行：冒号前面少了字段名/);
  });

  it('所有报错都是中文，都以「第 N 行：」开头', () => {
    const samples = [
      '---\n标题: A\n',
      '---\n标题: [没闭合\n精选: 也许\n快门: 很快\n拍摄日期: 去年秋天\n光圈: 大\n焦距: 广角\n---\n',
      '---\nfoo: bar\n标题\n---\n',
      '---\n---\n<!-- 没有结尾',
      '标题: A',
    ];
    for (const s of samples) {
      const { errors } = parseTextFile(s, 'photo');
      assert.ok(errors.length > 0, s);
      for (const e of errors) {
        assert.match(e, /^第 \d+ 行：/, e);
        // 「」里是用户写的原文；ISO 是字段名本身
        assert.doesNotMatch(e.replace(/「[^」]*」|ISO/g, ''), /[A-Za-z]{3,}/, `报错里不该有英文：${e}`);
      }
    }
  });
});

describe('问题 18：拍摄日期要真实存在', () => {
  /** @param {string} value */
  const parse = (value) => parseTextFile(`---\n拍摄日期: ${value}\n---\n`, 'photo');

  it('不存在的日期、时间：中文报错，带行号和原文', () => {
    assert.deepEqual(parse('2025-13-45').errors, ['第 2 行：「拍摄日期」没有 13 月，现在写的是「2025-13-45」']);
    assert.deepEqual(parse('2025-00-10').errors, ['第 2 行：「拍摄日期」没有 0 月，现在写的是「2025-00-10」']);
    assert.deepEqual(parse('2025-02-29').errors, ['第 2 行：「拍摄日期」2025 年 2 月没有 29 日（这个月只有 28 天），现在写的是「2025-02-29」']);
    assert.match(parse('2025-04-31').errors[0], /2025 年 4 月没有 31 日（这个月只有 30 天）/);
    assert.match(parse('2025-04-00').errors[0], /2025 年 4 月没有 0 日/);
    assert.match(parse('2025年10月32日').errors[0], /^第 2 行：「拍摄日期」2025 年 10 月没有 32 日/);
    assert.match(parse('2025-10-12 24:00').errors[0], /没有 24 点（小时写 0–23）/);
    assert.match(parse('2025-10-12 18:60').errors[0], /分钟写错了/);
    assert.match(parse('2025-10-12 18:30:61').errors[0], /秒写错了/);
  });

  it('真实存在的日期照常认：闰年 2 月 29 日、月底、午夜', () => {
    assert.equal(parse('2024-02-29').fields.takenAt, '2024-02-29');
    assert.equal(parse('2000-2-29').fields.takenAt, '2000-02-29');
    assert.match(parse('1900-02-29').errors[0] ?? '', /1900 年 2 月没有 29 日/);
    assert.equal(parse('2025-12-31 23:59:59').fields.takenAt, '2025-12-31T23:59:59');
    assert.equal(parse('2025/1/1 0:00').fields.takenAt, '2025-01-01T00:00:00');
  });
});

describe('正文里的注释', () => {
  it('<!-- … --> 不会出现在正文里', () => {
    const r = parseTextFile('---\n标题: A\n---\n<!-- 这里写说明\n可以多行 -->\n\n真正的说明。<!-- 行内注释 -->', 'photo');
    assert.equal(r.body, '真正的说明。');
    assert.equal(parseTextFile('<!-- 只有注释 -->\n', 'site').body, '');
  });

  it('<!-- 没有结尾：报错，说出在第几行', () => {
    const r = parseTextFile('---\n标题: A\n---\n第一段\n\n<!-- 好的注释 -->\n<!-- 坏的\n\n第二段', 'photo');
    assert.deepEqual(r.errors, ['第 7 行：<!-- 没有对应的 -->。注释要用 <!-- 开头、--> 结尾，中间的内容不会发布']);
    assert.equal(r.body, '');
  });

  it('文件不是 UTF-8 编码（例如 GBK）时报错', () => {
    const r = parseTextFile('��: x', 'photo');
    assert.match(r.errors[0], /UTF-8/);
  });
});

describe('summarize', () => {
  it('取第一段纯文本，去掉 Markdown 记号', () => {
    assert.equal(summarize('# 标题\n\n这是 **加粗** 和 [链接](https://example.com)。\n\n第二段'), '这是 加粗 和 链接。');
    assert.equal(summarize(''), '');
    assert.equal(summarize('<!-- 注释 -->'), '');
    assert.equal(summarize('字'.repeat(200)).length, 119);
  });
});

describe('名字', () => {
  it('照片文件名 → 网址名', () => {
    assert.equal(photoIdFromFilename('01-sf-golden-gate-pink-dusk.jpg'), '01-sf-golden-gate-pink-dusk');
    assert.equal(photoIdFromFilename('DSC_1234.JPG'), 'dsc-1234');
    assert.equal(photoIdFromFilename('Kyoto Temple (2).jpeg'), 'kyoto-temple-2');
    assert.match(photoIdFromFilename('金门大桥.jpg'), /^p-[0-9a-f]{8}$/);
    assert.equal(photoIdFromFilename('金门大桥.jpg'), photoIdFromFilename('金门大桥.png'), '同名不同格式会撞名');
  });

  it('文件夹名 → 默认标题', () => {
    assert.equal(titleFromFolder('bay-area-dusk'), 'Bay Area Dusk');
    assert.equal(titleFromFolder('kyoto-2025'), 'Kyoto 2025');
  });
});
