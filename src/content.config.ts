/**
 * 作品数据：site（站点文字）、series（系列）、photos（照片）三个 collection。
 * 数据全部来自 originals/ 文件夹，经 npm run sync 生成 src/content/gallery.json。
 * 字段说明见 README.md「作品数据」。
 */
import { defineCollection, reference } from 'astro:content';
import { z } from 'astro/zod';
import { exifSchema } from './lib/content-model.mjs';
import { photosLoader, seriesLoader, siteLoader } from './lib/loaders';

const site = defineCollection({
  loader: siteLoader(),
  schema: z.object({
    /** 站名 */
    title: z.string(),
    /** 首页介绍的纯文本摘要（给分享卡片），可能为空。正文用 render() 渲染 */
    summary: z.string(),
  }),
});

const series = defineCollection({
  loader: seriesLoader(),
  schema: z.object({
    /** 系列标题（没写时是文件夹名） */
    title: z.string(),
    /** 系列介绍的纯文本摘要，可能为空。正文用 render() 渲染 */
    summary: z.string(),
    /** 封面照片 */
    cover: reference('photos'),
    /** 系列之间的顺序，从 1 开始 */
    order: z.number().int().positive(),
  }),
});

const photos = defineCollection({
  loader: photosLoader(),
  schema: ({ image }) =>
    z.object({
      /** 所属系列 */
      series: reference('series'),
      /** 照片在系列里的名字，用于网址（collection 里的 id 是「系列/名字」） */
      slug: z.string(),
      /** 在系列里的位置，从 1 开始 */
      order: z.number().int().positive(),
      /** 网页母版图（已去掉元数据），交给 <Picture> 生成 AVIF/WebP 和多种尺寸 */
      image: image(),
      /** 用户写的标题，没写就没有 */
      title: z.string().optional(),
      /** 给读屏软件的图片描述；没写时页面用标题代替 */
      alt: z.string().optional(),
      /** 首页精选（F1） */
      featured: z.boolean(),
      /** 母版图的宽高（像素） */
      width: z.number().int().positive(),
      height: z.number().int().positive(),
      /** 模糊占位图，16px 宽的 WebP data URI */
      placeholder: z.string().startsWith('data:image/webp;base64,'),
      /** 拍摄参数，没有就不显示 */
      exif: exifSchema.optional(),
      /** 照片说明的纯文本摘要，可能为空。正文用 render() 渲染 */
      summary: z.string(),
    }),
});

export const collections = { site, series, photos };
