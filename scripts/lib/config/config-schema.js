// @ts-check
/**
 * 配置文件 originals/afterglow.json 的每个字段（ARCHITECTURE.md 4.2）。全站只在这里声明一次：
 * 类型、默认值、范围、中文名、说明。校验、补默认值、JSON Schema（编辑器提示）、中文报错里的字段名都从这里来。
 * 显示设置在 src/model/settings.js，文字的写法在 src/model/localized.js，照片的文字字段在 src/model/photo-text.js。
 *
 * 注意：zod 4 的嵌套对象要用 .prefault({}) 才会补上里面的默认值，.default({}) 不会（附录 B 第 3 项）。
 */
import { z } from 'astro/zod';
import { SLUG_RE } from '../../../src/core/ids.js';
import { parsePhotoDate } from '../../../src/core/dates.js';
import { LOCALE_CODES, DEFAULT_LOCALE } from '../../../src/i18n/locales.js';
import { ConfigLine, ConfigText } from '../../../src/model/localized.js';
import { DisplaySettingsSchema } from '../../../src/model/settings.js';
import { PhotoTextFields } from '../../../src/model/photo-text.js';
import { RESERVED_SERIES_IDS } from '../../../src/model/reserved.js';

/** 配置格式的版本。不是这个就报错，不做自动升级（4.5） */
export const CONFIG_VERSION = 1;

/** @param {string} title @param {string} [description] */
const label = (title, description) => (description ? { title, description } : { title });

const PhotoRef = z.string().min(1).meta(label('照片', '照片的文件名，可以带也可以不带扩展名，比如 01-sf-golden-gate-pink-dusk'));
const SeriesRef = z.string().min(1).meta(label('系列', '系列的 id，比如 bay-area-dusk'));

const SeriesId = z
  .string()
  .regex(SLUG_RE, { message: '只能用英文小写字母、数字和连字符，比如 bay-area-dusk' })
  .refine((v) => !RESERVED_SERIES_IDS.includes(v), { message: '这个名字已经给网站自己的页面用了', params: { reserved: true } })
  .meta(label('系列 id', '用在网址里，两种语言共用：英文小写字母、数字和连字符，比如 bay-area-dusk'));

const PhotoDate = z
  .string()
  .superRefine((v, ctx) => {
    const r = parsePhotoDate(v);
    if ('error' in r) ctx.addIssue({ code: 'custom', message: r.error });
  })
  .meta(label('拍摄时间', '写成 2025、2025-08、2025-08-12 或 2025-08-12 18:30。不写就用照片里记的拍摄时间'));

const Url = z
  .string()
  .regex(/^(?:https?:\/\/|mailto:|\/)\S*$/, { message: '要以 https://、mailto: 或 / 开头，中间不能有空格' })
  .meta(label('链接', '网址写完整，比如 https://www.instagram.com/your-name/；邮箱写成 mailto:you@example.com；本站的另外两个站写 / 或 /blog/'));

const Link = z.strictObject({
  label: ConfigLine.meta(label('名称', '链接上显示的文字')),
  url: Url,
});

/** 关于页的一项联系方式（DESIGN 3.10）：名称、账号（不翻译，只写一份，可以不写）、链接 */
const Contact = z.strictObject({
  label: ConfigLine.meta(label('名称', '比如 { "zh": "邮箱", "en": "Email" }；Instagram 这种不用翻译的只写一份')),
  handle: z
    .string()
    .trim()
    .min(1)
    .optional()
    .meta(label('账号', '显示在名称右边，比如 you@example.com、@your-name。不翻译，中英文页一样；不写就不显示')),
  url: Url,
});

/** 手写的拍摄参数，优先于照片里记的（决定 2）。拍摄时间用 date 写 */
const ExifOverride = z
  .strictObject({
    camera: z.string().min(1).optional().meta(label('相机', '比如 Sony A7C')),
    lens: z.string().min(1).optional().meta(label('镜头', '比如 FE 35mm F1.8')),
    focalLength: z.number().positive().optional().meta(label('焦距', '毫米，写数字，比如 35')),
    aperture: z.number().positive().optional().meta(label('光圈', 'f 后面的数字，比如 1.8')),
    shutter: z.string().regex(/^(?:1\/\d+|\d+(?:\.\d+)?)$/, { message: '写成 1/250 或 2 这样（秒）' }).optional().meta(label('快门', '写成 "1/250"，长曝光写秒数 "2"')),
    iso: z.number().int().positive().optional().meta(label('ISO', '写数字，比如 400')),
  })
  .meta(label('拍摄参数', '手写的拍摄参数，会替换照片里记的。只写要改的那几项'));

const Languages = z
  .array(z.enum(/** @type {[string, ...string[]]} */ (LOCALE_CODES)))
  .min(1)
  .default([...LOCALE_CODES])
  .refine((a) => a[0] === DEFAULT_LOCALE && new Set(a).size === a.length, { message: `第一种要是 "${DEFAULT_LOCALE}"，每种只写一次` })
  .meta(label('网站语言', '["zh", "en"] 是中英双语；英文还没准备好时可以先写 ["zh"]，就不生成英文页'));

export const ConfigSchema = z
  .strictObject({
    $schema: z.string().optional().meta(label('说明文件', '给编辑器找这份说明用。配置在 originals/ 时写 ../photos/schema/afterglow.schema.json')),
    version: z.literal(CONFIG_VERSION).meta(label('格式版本', `现在是 ${CONFIG_VERSION}，不用改`)),

    site: z
      .strictObject({
        title: ConfigLine.default('Afterglow').meta(label('站名')),
        languages: Languages,
        tagline: ConfigLine.optional().meta(label('首页大标题')),
        intro: ConfigText.optional().meta(label('首页介绍', '首页大标题下面的一段')),
      })
      .prefault({})
      .meta(label('网站')),

    settings: DisplaySettingsSchema.prefault({}),

    home: z
      .strictObject({
        hero: z
          .array(z.strictObject({ series: SeriesRef, photo: PhotoRef.optional() }))
          .optional()
          .meta(label('首图轮播', '每张代表一个系列；不写 photo 就用系列封面；整项不写就从首页系列里各取封面')),
        featured: z.array(PhotoRef).default([]).meta(label('精选', '首页精选的照片，按这个顺序')),
        series: z.array(SeriesRef).optional().meta(label('首页展示的系列', '不写就是全部系列')),
      })
      .prefault({})
      .meta(label('首页')),

    series: z
      .array(
        z.strictObject({
          id: SeriesId,
          title: ConfigLine.meta(label('系列名称')),
          intro: ConfigText.optional().meta(label('系列介绍')),
          cover: PhotoRef.optional().meta(label('封面', '不写就用第一张')),
          photos: z.array(PhotoRef).min(1).meta(label('照片', '这个系列里的照片，按这个顺序排列')),
        }),
      )
      .min(1)
      .meta(label('系列', '全站的系列，这个顺序就是目录和全部系列页的顺序')),

    photos: z
      .record(
        z.string(),
        z.strictObject({
          ...PhotoTextFields,
          date: PhotoDate.optional(),
          mainSeries: SeriesRef.optional().meta(label('主系列', '照片在几个系列里时，大图里「来自 X」写哪个；不写就是排在最前面的那个')),
          exif: ExifOverride.optional(),
        }),
      )
      .default({})
      .meta(label('照片的文字', '键是照片的文件名。没写到的照片就没有标题、说明')),

    about: z
      .strictObject({
        text: ConfigText.optional().meta(label('关于的正文')),
        contacts: z.array(Contact).default([]).meta(label('联系方式')),
      })
      .optional()
      .meta(label('关于')),

    links: z.array(Link).default([]).meta(label('其他网站', '另外两个站：上线了才写进来，目录和页脚就会出现入口')),
  })
  .meta(label('Afterglow 配置文件'));

/** @typedef {z.output<typeof ConfigSchema>} AfterglowConfig */

/**
 * 由 schema 生成 JSON Schema（编辑器提示用）。用 draft-07：各种编辑器都认。
 * 日期是否存在、系列 id 是否被占用这类检查写不进 JSON Schema，只在 config:check / sync 里查。
 */
export function buildJsonSchema() {
  const schema = /** @type {Record<string, unknown>} */ (z.toJSONSchema(ConfigSchema, { io: 'input', target: 'draft-7' }));
  return {
    ...schema,
    title: 'Afterglow 配置文件',
    description: 'originals/afterglow.json 的格式。由 npm run schema 生成，不要手改。',
  };
}
