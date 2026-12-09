/**
 * 作品数据的 Astro 加载器：读 src/content/gallery.json（由 npm run sync 生成），
 * 拆成 site / series / photos 三个 content collection，Markdown 正文在这里渲染好。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Loader, LoaderContext } from 'astro/loaders';
import { SITE_NAME } from '../../site.config.mjs';
import { GALLERY_FILE, PHOTO_ASSET_DIR, readGallery, type Gallery } from './content-model.mjs';

type Entry = { id: string; data: Record<string, unknown>; body: string };

/** 把 gallery.json 转成某个 collection 的条目。imagePath 把母版图路径转成相对 gallery.json 的路径。 */
type Pick = (gallery: Gallery, imagePath: (file: string) => string) => Entry[];

function galleryLoader(name: string, pick: Pick): Loader {
  return {
    name: `afterglow-${name}`,
    load: async (context: LoaderContext) => {
      const root = fileURLToPath(context.config.root);
      const galleryPath = path.join(root, GALLERY_FILE);
      const relPath = GALLERY_FILE;

      const sync = async () => {
        const gallery = (await readGallery(root)) ?? { site: { title: SITE_NAME, body: '', summary: '' }, series: [] };
        context.store.clear();
        const imagePath = (file: string) =>
          `./${path.relative(path.dirname(galleryPath), path.join(root, PHOTO_ASSET_DIR, file)).split(path.sep).join('/')}`;
        for (const entry of pick(gallery, imagePath)) {
          const data = await context.parseData({ id: entry.id, data: entry.data, filePath: galleryPath });
          context.store.set({
            id: entry.id,
            data,
            body: entry.body,
            rendered: entry.body ? await context.renderMarkdown(entry.body) : undefined,
            filePath: relPath,
            digest: context.generateDigest({ data, body: entry.body }),
          });
        }
      };

      await sync();
      context.watcher?.add(galleryPath);
      context.watcher?.on('change', async (changed) => {
        if (changed !== galleryPath) return;
        try {
          await sync();
          context.logger.info('作品数据已重新加载');
        } catch (error) {
          context.logger.error(error instanceof Error ? error.message : String(error));
        }
      });
    },
  };
}

export const siteLoader = () =>
  galleryLoader('site', (g) => [
    { id: 'site', data: { title: g.site.title, summary: g.site.summary }, body: g.site.body },
  ]);

export const seriesLoader = () =>
  galleryLoader('series', (g) =>
    g.series.map((s, i) => ({
      id: s.id,
      data: { title: s.title, summary: s.summary, cover: `${s.id}/${s.cover}`, order: i + 1 },
      body: s.body,
    })),
  );

export const photosLoader = () =>
  galleryLoader('photos', (g, imagePath) =>
    g.series.flatMap((s) =>
      s.photos.map((p, i) => {
        return {
          id: `${s.id}/${p.id}`,
          data: {
            series: s.id,
            slug: p.id,
            order: i + 1,
            // 交给 Astro 的 image() 解析成可优化的图片
            image: imagePath(p.file),
            title: p.title,
            alt: p.alt,
            featured: p.featured,
            width: p.width,
            height: p.height,
            placeholder: p.placeholder,
            exif: p.exif,
            summary: p.summary,
          },
          body: p.body,
        };
      }),
    ),
  );
