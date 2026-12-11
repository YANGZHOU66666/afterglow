// @ts-check
/**
 * 组装（ARCHITECTURE.md 1.1、3、4.4 第 3 关）：配置 + 照片文件 → 要发布什么。纯函数，不读文件、不处理图片。
 * - 查所有引用：照片、系列、封面、轮播、主系列；同一列表里的重复；
 * - 认出改名（上次发布的照片不见了，但多了一张内容完全一样的）；
 * - 算主系列、统一文字的形状 { zh, en? }、合并拍摄参数和拍摄时间；
 * - 列出没用上的照片（草稿，不发布）、没有拍摄时间的照片、缺英文的地方（都是提醒）。
 * 首图轮播要看照片的宽高比（跳过全景），所以在处理完图片之后由 completeCatalog 补齐。
 */
import { photoIdFromFilename } from '../../../src/core/ids.js';
import { parsePhotoDate } from '../../../src/core/dates.js';
import { CATALOG_FORMAT } from '../../../src/model/catalog-schema.js';
import { toLocalized, toLocalizedLine, isMissingEnglish } from '../../../src/model/localized.js';
import { PHOTO_TEXT_FIELDS } from '../../../src/model/photo-text.js';
import { editDistance } from '../config/explain.js';

/** @typedef {import('../problems.js').Problem} Problem */
/** @typedef {import('../config/read-config.js').LoadedConfig} LoadedConfig */
/** @typedef {import('../photos/scan.js').PhotoFile} PhotoFile */
/** @typedef {import('../../../src/model/catalog-schema.js').Catalog} Catalog */
/** @typedef {import('../../../src/model/catalog-schema.js').CatalogPhoto} CatalogPhoto */
/** @typedef {import('../../../src/model/catalog-schema.js').Exif} Exif */
/** @typedef {(string | number)[]} JsonPath */

/** 照片除了图片信息以外的部分 */
/** @typedef {Omit<CatalogPhoto, 'file' | 'width' | 'height' | 'placeholder' | 'color' | 'possiblyDamaged' | 'pipeline'> & { source: string }} DraftPhoto */
/**
 * 处理完图片才有的部分。sourceHash：沿用旧母版图、但原图已经改过时（这台电脑转换不了 HEIC），
 * 写上旧母版图对应的原图指纹，下次还能认出要重新处理
 */
/** @typedef {Pick<CatalogPhoto, 'file' | 'width' | 'height' | 'placeholder' | 'color' | 'possiblyDamaged' | 'pipeline'> & { sourceHash?: string }} MasterImage */
/**
 * @typedef {object} CatalogDraft 除了图片信息和首图轮播以外都已经定好的 catalog
 * @property {Omit<Catalog, 'home' | 'photos'> & { home: Omit<Catalog['home'], 'hero'> }} catalog
 * @property {{ series: string, photo?: string }[] | undefined} hero 配置里写的首图轮播（照片已换成 id）；不写是 undefined
 * @property {DraftPhoto[]} photos 要发布的照片
 */
/** @typedef {{ line?: number, what: string }} MissingEnglish */

const MAX_LISTED = 8;
/** 列出几项，太多时只列前面的 @param {string[]} items */
const list = (items) => (items.length > MAX_LISTED ? `${items.slice(0, MAX_LISTED).join('、')}……等 ${items.length} 个` : items.join('、'));

/**
 * @param {LoadedConfig} loaded
 * @param {PhotoFile[]} files
 * @param {Catalog} [previous] 上次发布的（认出改名用）
 * @returns {{ value?: CatalogDraft, problems: Problem[], missingEnglish: MissingEnglish[] }}
 */
export function planCatalog(loaded, files, previous) {
  const { config, positionOf } = loaded;
  /** @type {Problem[]} */
  const problems = [];
  const where = (/** @type {JsonPath} */ p) => positionOf(p);
  /** @param {string} code @param {string} message @param {JsonPath} p */
  const error = (code, message, p) => problems.push({ level: 'error', code, message, where: where(p) });
  /** @param {string} code @param {string} message @param {JsonPath} [p] 不写：这条提醒不指某一行 */
  const warning = (code, message, p) => problems.push({ level: 'warning', code, message, ...(p ? { where: where(p) } : {}) });
  const lineOf = (/** @type {JsonPath} */ p) => where(p)?.line;

  const fileById = new Map(files.map((f) => [f.id, f]));

  // ── 照片引用 ──────────────────────────────────────────────
  /** @type {Map<string, { label: string, path: JsonPath }[]>} 找不到的照片 id → 每一处引用 */
  const missing = new Map();
  /**
   * 照片引用 → 照片 id；找不到时记下来，最后统一报（同一张照片改了名，提示里列出所有行号）。
   * @param {string} ref 配置里写的
   * @param {string} label 「精选里的」这样的说明
   * @param {JsonPath} p
   * @returns {string | undefined}
   */
  const photo = (ref, label, p) => {
    const id = photoIdFromFilename(ref);
    if (fileById.has(id)) return id;
    missing.set(id, [...(missing.get(id) ?? []), { label: `${label}「${ref}」`, path: p }]);
    return undefined;
  };

  // ── 系列 ─────────────────────────────────────────────────
  /** @type {Map<string, number>} 系列 id → 下标 */
  const seriesIndex = new Map();
  config.series.forEach((s, i) => {
    const first = seriesIndex.get(s.id);
    if (first !== undefined) error('plan.duplicate-series', `系列 id「${s.id}」重复了（第 ${lineOf(['series', first, 'id'])} 行也是它），每个系列的 id 要不一样`, ['series', i, 'id']);
    else seriesIndex.set(s.id, i);
  });
  const seriesNames = config.series.map((s) => s.id).join('、');
  /** @param {string} id @param {string} label @param {JsonPath} p */
  const seriesRef = (id, label, p) => {
    if (seriesIndex.has(id)) return true;
    error('plan.unknown-series', `${label}「${id}」不存在。现有的系列：${seriesNames}`, p);
    return false;
  };

  /** @type {{ id: string, photos: string[], cover?: string }[]} */
  const seriesPhotos = config.series.map((s, i) => {
    /** @type {Map<string, number>} */
    const seen = new Map();
    /** @type {string[]} */
    const ids = [];
    s.photos.forEach((ref, j) => {
      const id = photo(ref, `系列「${s.id}」里的`, ['series', i, 'photos', j]);
      if (!id) return;
      const k = seen.get(id);
      if (k !== undefined) {
        error('plan.duplicate-photo', `系列「${s.id}」里「${ref}」写了两次（第 ${lineOf(['series', i, 'photos', k])} 行也有），一张照片在一个系列里只能出现一次`, ['series', i, 'photos', j]);
        return;
      }
      seen.set(id, j);
      ids.push(id);
    });
    /** @type {string | undefined} */
    let cover = ids[0];
    if (s.cover !== undefined) {
      const c = photo(s.cover, `系列「${s.id}」的封面`, ['series', i, 'cover']);
      if (c && !ids.includes(c)) error('plan.cover-not-in-series', `封面「${s.cover}」不在这个系列的照片里`, ['series', i, 'cover']);
      cover = c && ids.includes(c) ? c : ids[0];
    }
    return { id: s.id, photos: ids, cover };
  });

  // ── 首页 ─────────────────────────────────────────────────
  /** @type {Map<string, number>} */
  const featuredSeen = new Map();
  /** @type {string[]} */
  const featured = [];
  config.home.featured.forEach((ref, j) => {
    const id = photo(ref, '精选里的', ['home', 'featured', j]);
    if (!id) return;
    const k = featuredSeen.get(id);
    if (k !== undefined) {
      error('plan.duplicate-photo', `精选里「${ref}」写了两次（第 ${lineOf(['home', 'featured', k])} 行也有）`, ['home', 'featured', j]);
      return;
    }
    featuredSeen.set(id, j);
    featured.push(id);
  });
  if (featured.length === 0) {
    // 配置里写了空的精选才指到那一行；根本没写时不指行号（不然会指到第 1 行）
    const written = /** @type {any} */ (loaded.raw)?.home?.featured !== undefined;
    warning('plan.empty-featured', '精选是空的，首页不会显示「精选」这一块', written ? ['home', 'featured'] : undefined);
  }

  /** @type {string[]} */
  const homeSeries = [];
  if (config.home.series) {
    config.home.series.forEach((id, j) => {
      if (!seriesRef(id, '首页展示的系列', ['home', 'series', j])) return;
      if (homeSeries.includes(id)) error('plan.duplicate-series', `首页展示的系列里「${id}」写了两次`, ['home', 'series', j]);
      else homeSeries.push(id);
    });
  } else homeSeries.push(...seriesIndex.keys());

  /** @type {{ series: string, photo?: string }[] | undefined} */
  const hero = config.home.hero?.flatMap((h, j) => {
    if (!seriesRef(h.series, '首图轮播里的系列', ['home', 'hero', j, 'series'])) return [];
    if (h.photo === undefined) return [{ series: h.series }];
    const id = photo(h.photo, '首图轮播里的', ['home', 'hero', j, 'photo']);
    if (!id) return [];
    const sp = seriesPhotos[/** @type {number} */ (seriesIndex.get(h.series))];
    if (!sp.photos.includes(id)) {
      error('plan.hero-not-in-series', `首图轮播里的「${h.photo}」不在系列「${h.series}」里`, ['home', 'hero', j, 'photo']);
      return [];
    }
    return [{ series: h.series, photo: id }];
  });

  // ── 照片的文字 ───────────────────────────────────────────
  /** @type {Map<string, string>} 照片 id → 配置里 photos 的键 */
  const textKey = new Map();
  for (const key of Object.keys(config.photos)) {
    const id = photo(key, '照片的文字', ['photos', key]);
    if (!id) continue;
    const other = textKey.get(id);
    if (other !== undefined) error('plan.duplicate-photo', `「${key}」和「${other}」是同一张照片（第 ${lineOf(['photos', other])} 行），文字只能写一份`, ['photos', key]);
    else textKey.set(id, key);
  }

  // ── 找不到的照片：认出改名，否则猜一个最像的 ─────────────────
  const prevById = new Map((previous?.photos ?? []).map((p) => [p.id, p]));
  const fileByHash = new Map(files.map((f) => [f.hash, f]));
  for (const [id, refs] of missing) {
    const old = prevById.get(id);
    const renamed = old ? fileByHash.get(old.sourceHash) : undefined;
    if (renamed && renamed.id !== id) {
      const lines = refs.map((r) => lineOf(r.path)).filter((n) => n !== undefined);
      error(
        'plan.renamed',
        `照片「${id}」不见了，但多了一张内容完全一样的「${renamed.source.split('/').pop()}」，像是改了名。请把配置里的「${id}」改成「${renamed.id}」（第 ${[...new Set(lines)].join('、')} 行）`,
        refs[0].path,
      );
      continue;
    }
    const near = files
      .map((f) => ({ id: f.id, d: f.id.startsWith(id) || id.startsWith(f.id) ? 1 : editDistance(f.id, id) }))
      .filter((x) => x.d <= Math.max(2, Math.floor(id.length / 4)))
      .sort((a, b) => a.d - b.d)[0];
    for (const r of refs) {
      error('plan.unknown-photo', `${r.label}找不到这张照片。${near ? `是不是想写「${near.id}」？` : '照片要放在 originals/ 里（哪个文件夹都可以），这里写它的文件名'}`, r.path);
    }
  }

  // ── 要发布的照片：在某个系列里，或者在精选里 ─────────────────
  const published = new Set([...seriesPhotos.flatMap((s) => s.photos), ...featured]);
  const unused = files.filter((f) => !published.has(f.id)).map((f) => f.source);
  if (unused.length) warning('plan.unused', `这 ${unused.length} 张照片没写进任何系列、也不在精选里，先不发布：${list(unused)}`);

  /** @type {Map<string, string>} 照片 id → 主系列 */
  const mainSeries = new Map();
  for (const sp of seriesPhotos) for (const id of sp.photos) if (!mainSeries.has(id)) mainSeries.set(id, sp.id);
  for (const [id, key] of textKey) {
    const want = config.photos[key].mainSeries;
    if (want === undefined) continue;
    const p = ['photos', key, 'mainSeries'];
    if (!seriesRef(want, '主系列', p)) continue;
    if (!seriesPhotos[/** @type {number} */ (seriesIndex.get(want))].photos.includes(id)) {
      error('plan.main-series', `主系列「${want}」里没有这张照片。主系列要写包含它的系列`, p);
    } else mainSeries.set(id, want);
  }

  // ── 缺英文（提醒，不阻止发布） ────────────────────────────
  /** @type {MissingEnglish[]} */
  const missingEnglish = [];
  if (config.site.languages.includes('en')) {
    const check = (/** @type {any} */ text, /** @type {JsonPath} */ p, /** @type {string} */ what) => {
      if (text !== undefined && isMissingEnglish(text)) missingEnglish.push({ line: lineOf(p), what });
    };
    check(config.site.title, ['site', 'title'], '站名');
    check(config.site.tagline, ['site', 'tagline'], '首页大标题');
    check(config.site.intro, ['site', 'intro'], '首页介绍');
    config.series.forEach((s, i) => {
      check(s.title, ['series', i, 'title'], `${s.id} 的名称`);
      check(s.intro, ['series', i, 'intro'], `${s.id} 的介绍`);
    });
    for (const [id, key] of textKey) {
      if (!published.has(id)) continue;
      for (const [field, f] of Object.entries(PHOTO_TEXT_FIELDS)) {
        check(/** @type {any} */ (config.photos[key])[field], ['photos', key, field], `${id} 的${f.title}`);
      }
    }
    check(config.about?.text, ['about', 'text'], '「关于」的正文');
    // 直接写出是哪一个（「博客」），不说「一个其他网站的名称」（M1 质检问题 7）
    const nameOf = (/** @type {any} */ label) => toLocalizedLine(label).zh;
    config.about?.contacts.forEach((c, i) => check(c.label, ['about', 'contacts', i, 'label'], `联系方式「${nameOf(c.label)}」的名称`));
    config.links.forEach((l, i) => check(l.label, ['links', i, 'label'], `其他网站「${nameOf(l.label)}」的名称`));
    missingEnglish.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
    if (missingEnglish.length) {
      const first = missingEnglish.slice(0, 3).map((m) => `${m.line ? `第 ${m.line} 行 ` : ''}${m.what}`).join('；');
      warning(
        'i18n.missing-en',
        `英文还缺 ${missingEnglish.length} 处，英文页上会先显示中文：${first}${missingEnglish.length > 3 ? '；……（运行 npm run config:check -- --missing-en 看全部）' : ''}`,
      );
    }
  }

  if (problems.some((p) => p.level === 'error')) return { problems, missingEnglish };

  // ── 发布数据（除了图片信息和首图轮播） ──────────────────────
  /** @type {DraftPhoto[]} */
  const photos = [];
  /** @type {string[]} */
  const undated = [];
  for (const f of files) {
    if (!published.has(f.id)) continue;
    const key = textKey.get(f.id);
    const text = key === undefined ? undefined : config.photos[key];
    /** @type {Record<string, unknown>} */
    const localized = {};
    for (const [field, spec] of Object.entries(PHOTO_TEXT_FIELDS)) {
      const v = /** @type {any} */ (text)?.[field];
      if (v !== undefined) localized[field] = spec.kind === 'line' ? toLocalizedLine(v) : toLocalized(v);
    }
    const exif = { ...f.exif, ...text?.exif };
    const dateText = text?.date ?? f.exif?.takenAt;
    const parsed = dateText ? parsePhotoDate(dateText) : undefined;
    const date = parsed && !('error' in parsed) ? parsed.value : undefined;
    if (!date) undated.push(f.source);
    const main = mainSeries.get(f.id);
    photos.push({
      id: f.id,
      source: f.source,
      sourceHash: f.hash,
      ...localized,
      ...(Object.keys(exif).length ? { exif } : {}),
      ...(date ? { date } : {}),
      ...(main ? { mainSeries: main } : {}),
    });
  }
  if (undated.length) warning('plan.undated', `这 ${undated.length} 张照片没有拍摄时间，会排在「全部照片」最后的「时间未知」里：${list(undated)}。可以在配置里给它们写 "date"`);

  const optional = (/** @type {string} */ k, /** @type {unknown} */ v) => (v === undefined ? {} : { [k]: v });
  const { config: c } = loaded;
  return {
    problems,
    missingEnglish,
    value: {
      hero,
      photos,
      catalog: {
        format: CATALOG_FORMAT,
        site: {
          title: toLocalizedLine(c.site.title),
          languages: c.site.languages,
          ...optional('tagline', c.site.tagline === undefined ? undefined : toLocalizedLine(c.site.tagline)),
          ...optional('intro', c.site.intro === undefined ? undefined : toLocalized(c.site.intro)),
        },
        settings: c.settings,
        home: { featured, series: homeSeries },
        series: c.series.map((s, i) => ({
          id: s.id,
          title: toLocalizedLine(s.title),
          ...optional('intro', s.intro === undefined ? undefined : toLocalized(s.intro)),
          cover: /** @type {string} */ (seriesPhotos[i].cover),
          photos: seriesPhotos[i].photos,
        })),
        about: {
          ...optional('text', c.about?.text === undefined ? undefined : toLocalized(c.about.text)),
          contacts: (c.about?.contacts ?? []).map((l) => ({ label: toLocalizedLine(l.label), ...(l.handle ? { handle: l.handle } : {}), url: l.url })),
        },
        links: c.links.map((l) => ({ label: toLocalizedLine(l.label), url: l.url })),
      },
    },
  };
}

/** 宽高比大于这个就算全景：轮播里会被裁得很厉害 */
export const PANORAMA_RATIO = 2;

/**
 * 处理完图片之后：补上图片信息，定下首图轮播（3.5 节：跳过全景、按 heroCount 截断）。
 * @param {CatalogDraft} draft
 * @param {Map<string, MasterImage>} masters
 * @returns {{ catalog: Catalog, problems: Problem[] }}
 */
export function completeCatalog(draft, masters) {
  /** @type {Problem[]} */
  const problems = [];
  const photos = draft.photos.map(({ source: _source, ...p }) => /** @type {CatalogPhoto} */ ({ ...p, .../** @type {MasterImage} */ (masters.get(p.id)) }));
  const byId = new Map(photos.map((p) => [p.id, p]));
  const seriesById = new Map(draft.catalog.series.map((s) => [s.id, s]));
  const ratio = (/** @type {string} */ id) => {
    const p = byId.get(id);
    return p ? p.width / p.height : 1;
  };
  const max = draft.catalog.settings.heroCount;
  /** @type {{ series: string, photo: string }[]} */
  let hero;
  if (draft.hero) {
    hero = draft.hero.slice(0, max).map((h) => ({ series: h.series, photo: h.photo ?? /** @type {any} */ (seriesById.get(h.series)).cover }));
    const wide = hero.filter((h) => ratio(h.photo) > PANORAMA_RATIO).map((h) => h.photo);
    if (wide.length) {
      problems.push({ level: 'warning', code: 'plan.hero-panorama', message: `首图轮播里的 ${wide.join('、')} 是全景照片，在轮播里会被裁掉很多，建议换成普通横图` });
    }
  } else {
    hero = draft.catalog.home.series
      .map((id) => ({ series: id, photo: /** @type {any} */ (seriesById.get(id)).cover }))
      .filter((h) => ratio(h.photo) <= PANORAMA_RATIO)
      .slice(0, max);
  }
  return { catalog: { ...draft.catalog, home: { ...draft.catalog.home, hero }, photos }, problems };
}
