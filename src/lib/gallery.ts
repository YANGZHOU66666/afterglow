/**
 * 页面取作品数据的统一入口。系列、照片都已经按 originals/ 里的顺序排好。
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';

export type Photo = CollectionEntry<'photos'>;
export type Series = CollectionEntry<'series'> & { photos: Photo[]; coverPhoto: Photo };

export async function getSite() {
  const site = await getEntry('site', 'site');
  if (!site) throw new Error('缺少站点数据（加载器应该总会生成它）');
  return site;
}

export async function getAllSeries(): Promise<Series[]> {
  const [series, photos] = await Promise.all([getCollection('series'), getCollection('photos')]);
  return series
    .sort((a, b) => a.data.order - b.data.order)
    .map((s) => {
      const own = photos
        .filter((p) => p.data.series.id === s.id)
        .sort((a, b) => a.data.order - b.data.order);
      const coverPhoto = own.find((p) => p.id === s.data.cover.id) ?? own[0];
      return { ...s, photos: own, coverPhoto };
    });
}

/** 首页精选：按系列顺序、再按系列内顺序排列。 */
export async function getFeaturedPhotos(): Promise<Photo[]> {
  return (await getAllSeries()).flatMap((s) => s.photos.filter((p) => p.data.featured));
}

/** 图片的替代文字：优先「替代文字」，其次标题，都没有就用「系列名 第 N 张」。 */
export function altText(photo: Photo, series: Pick<Series, 'data'>): string {
  return photo.data.alt ?? photo.data.title ?? `${series.data.title} 第 ${photo.data.order} 张`;
}
