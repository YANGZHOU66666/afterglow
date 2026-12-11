// @ts-check
/**
 * 显示设置（ARCHITECTURE.md 4.2、4.3）：配置文件和发布数据共用这一份。
 * 加一个参数（例如「系列页每页几张」）只在这里加一行，校验、默认值、JSON Schema、中文报错里的字段名都自动跟上。
 */
import { z } from 'astro/zod';

export const DisplaySettingsSchema = z
  .strictObject({
    heroCount: z.number().int().min(1).max(12).default(6).meta({ title: '首图轮播张数', description: '首页最上面的轮播放几张，1–12，默认 6' }),
    featuredPerPage: z.number().int().min(6).max(200).default(24).meta({ title: '精选每页几张', description: '首页精选每页放几张，6–200，默认 24。最后一页不到三分之一时并入前一页' }),
    allPhotosPerPage: z.number().int().min(6).max(200).default(24).meta({ title: '全部照片每页几张', description: '6–200，默认 24' }),
    drawerSeries: z.number().int().min(1).max(50).default(8).meta({ title: '目录里列几个系列', description: '目录里列出前几个系列，1–50，默认 8；更多的在「全部系列」页' }),
  })
  .meta({ title: '显示设置', description: '每页放几张、目录列几个系列。都可以不写，用默认值' });

/** @typedef {z.output<typeof DisplaySettingsSchema>} DisplaySettings */
