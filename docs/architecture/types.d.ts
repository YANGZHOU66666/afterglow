/**
 * Afterglow 架构设计稿 · 类型定义（只有类型和接口，没有实现）
 *
 * 和 docs/ARCHITECTURE.md 配套。实现时，这份文件拆进 src/model/types.d.ts 等位置，
 * JS 文件用 JSDoc 的 import('…') 引用（M0 就是这样做的，astro check 会检查）。
 *
 * 分组和 ARCHITECTURE.md 第 2 节的模块对应：
 *   1. 问题报告      scripts/lib/problems
 *   2. 语言          src/i18n
 *   3. 配置文件      scripts/lib/config/*
 *   4. 照片文件      scripts/lib/photos/*
 *   5. 发布数据      src/model/catalog-schema（sync 写，构建读）
 *   6. 纯算法        src/core/*（构建时、浏览器、sync 共用）
 *   7. 网址          src/core/routes
 *   8. 视图          src/views/*
 *   9. 流水线各步    scripts/lib/*
 *  10. 浏览器行为    src/client/*
 */

// ─────────────────────────────────────────────────────────────
// 1. 问题报告：每一步都返回问题列表，不直接打印、不直接退出
// ─────────────────────────────────────────────────────────────

/** 文件里的位置，从 1 开始数，和编辑器显示的一致。 */
export interface SourcePosition {
  /** 相对工作区的路径，例如 "originals/afterglow.json" */
  file: string;
  line: number;
  column?: number;
}

export interface Problem {
  /** error：这次不发布；warning：照常发布，但要告诉用户 */
  level: 'error' | 'warning';
  /** 给用户看的中文，一句话说清哪里不对、怎么改 */
  message: string;
  where?: SourcePosition;
  /** 稳定的代号，测试和去重用，例如 "config.unknown-photo"、"i18n.missing-en" */
  code: string;
}

/** 一步的结果：有 error 时 value 不能用。 */
export type Result<T> = { value: T; problems: Problem[] } | { value?: undefined; problems: Problem[] };

// ─────────────────────────────────────────────────────────────
// 2. 语言（src/i18n）：支持哪些语言、每种语言的界面文字。全站只有这里写界面上的固定文字。
// ─────────────────────────────────────────────────────────────

/** 网站支持的语言。中文是主语言：网址不带语言前缀；配置里只写一个字符串时就是中文。 */
export type Locale = 'zh' | 'en';

export interface LocaleInfo {
  /** <html lang> 和 hreflang 用，例如 "zh-CN"、"en" */
  tag: string;
  /** 分享卡片 og:locale 用，例如 "zh_CN"、"en_US" */
  ogLocale: string;
  /** 网址前缀："" 或 "en" */
  pathPrefix: string;
  /** 语言按钮上显示这种语言时写什么，例如 "中文"、"EN"（按钮的样子由设计定） */
  switchLabel: string;
}
export declare const LOCALES: Readonly<Record<Locale, LocaleInfo>>;
export declare const DEFAULT_LOCALE: 'zh';

/**
 * 界面文字表：每种语言一份，键完全一样（类型检查 + 单元测试保证，缺一条构建前就报出来）。
 * 带数字的用函数，英文的单复数在这里处理。这里只列一部分，完整的键表由设计的 DESIGN.md 界面文字总表决定。
 */
export interface UiStrings {
  contents: string;
  close: string;
  home: string;
  featured: string;
  allSeries: string;
  allPhotos: string;
  about: string;
  back: string;
  backTo(pageName: string): string;
  photoCount(n: number): string;
  seeAllSeries(n: number): string;
  pageOf(current: number, total: number): string;
  fromSeries(seriesTitle: string): string;
  previousPhoto: string;
  nextPhoto: string;
  rotateForLarger: string;
  dateUnknown: string;
  /** "2025 年 8 月" / "Aug 2025"：日期的显示由这里决定，dates.js 只负责校验和拆分 */
  formatDate(date: { year: number; month?: number; day?: number }): string;
  /** 语言按钮读屏用的说明：在中文页上是「切换到英文」，英文页上是 "Switch to Chinese" */
  switchToOther: string;
  notFoundTitle: string;
  notFoundMessage: string;
}
export declare const UI: Readonly<Record<Locale, UiStrings>>;

// ─────────────────────────────────────────────────────────────
// 3. 配置文件（用户手改的 originals/afterglow.json）
//    实现时由 zod schema 推导（z.output<typeof Config>），这里写出来方便审查。
//    这是「补上默认值之后」的样子；文件里可以省略有默认值的字段。
// ─────────────────────────────────────────────────────────────

/** 一段文字，或者几段（每段一个字符串）。 */
export type Paragraphs = string | string[];
/** 长文字（介绍、说明、正文）：只有中文时直接写；有英文时写成 { zh, en }。中文必须有，英文可以缺。 */
export type ConfigText = Paragraphs | { zh: Paragraphs; en?: Paragraphs };
/** 一行文字（名称、标题、图片描述）：同上，但不能分段。 */
export type ConfigLine = string | { zh: string; en?: string };

/** 照片的引用：文件名，可以带扩展名，也可以不带；按 photoIdFromFilename 换成照片 id 再查。 */
export type PhotoRef = string;
/** 系列的 id，例如 "bay-area-dusk" */
export type SeriesId = string;
/** 照片的 id：文件名去掉扩展名、转成小写、不是字母数字的换成连字符，例如 "01-sf-golden-gate-pink-dusk" */
export type PhotoId = string;

export interface ConfigLink {
  label: ConfigLine;
  url: string;
}

export interface AfterglowConfig {
  $schema?: string;
  /** 配置格式的版本。改格式时加 1，旧文件由 migrate 在内存里升级 */
  version: 1;
  site: {
    /** 默认 "Afterglow" */
    title: ConfigLine;
    /** 默认 ["zh", "en"]；第一种必须是 "zh"。英文还没准备好时写 ["zh"]，就不生成英文页 */
    languages: Locale[];
    tagline?: ConfigLine;
    intro?: ConfigText;
  };
  settings: DisplaySettings;
  home: {
    /** 不写：从首页系列里依次取封面，最多 heroCount 张 */
    hero?: { series: SeriesId; photo?: PhotoRef }[];
    /** 默认 [] */
    featured: PhotoRef[];
    /** 不写：全部系列 */
    series?: SeriesId[];
  };
  /** 顺序就是全站的系列顺序（目录、全部系列页） */
  series: {
    id: SeriesId;
    title: ConfigLine;
    intro?: ConfigText;
    /** 不写就用 photos 的第一张 */
    cover?: PhotoRef;
    /** 顺序就是系列页里的顺序；同一张照片可以出现在几个系列里 */
    photos: PhotoRef[];
  }[];
  /** 键是照片引用（文件名）。没写到的照片就没有标题、说明 */
  photos: Record<PhotoRef, {
    title?: ConfigLine;
    caption?: ConfigText;
    alt?: ConfigLine;
    /** "2025"、"2025-08"、"2025-08-12" 或 "2025-08-12 18:30"；不写就用照片里的拍摄时间（如果有） */
    date?: string;
    /** 照片在几个系列里时，大图里「来自 X」写哪个；不写就是排在最前面的那个系列 */
    mainSeries?: SeriesId;
    /** 手写的拍摄参数，优先于照片里的（待定问题 2） */
    exif?: Partial<Exif>;
  }>;
  about?: {
    text?: ConfigText;
    contacts: ConfigLink[];
  };
  /** 另外两个站：上线了才写进来，目录和页脚就会出现入口 */
  links: ConfigLink[];
}

export interface DisplaySettings {
  /** 首图轮播张数，1–12，默认 6 */
  heroCount: number;
  /** 精选每页几张，6–200，默认 24 */
  featuredPerPage: number;
  /** 全部照片每页几张，6–200，默认 24 */
  allPhotosPerPage: number;
  /** 目录里列前几个系列，1–50，默认 8 */
  drawerSeries: number;
}

/** 读配置的结果：配置本身 + 每个值在文件里的位置（报错时用）。 */
export interface LoadedConfig {
  config: AfterglowConfig;
  /** 按 JSON 路径查位置，例如 ["series", 2, "photos", 0] */
  positionOf(path: (string | number)[]): SourcePosition | undefined;
  /** 文件里写的版本比现在旧、在内存里升级过时为 true */
  migratedFrom?: number;
}

// ─────────────────────────────────────────────────────────────
// 4. 照片文件
// ─────────────────────────────────────────────────────────────

/** originals/ 里的一张照片（扫描结果，还没处理）。 */
export interface PhotoFile {
  id: PhotoId;
  /** 相对 originals/ 的路径，例如 "bay-area-dusk/01-sf-golden-gate-pink-dusk.jpg"。文件夹没有含义 */
  source: string;
  /** 原图内容的 sha256（有缓存：大小和修改时间都没变就不重算） */
  hash: string;
  size: number;
  mtimeMs: number;
}

/** 拍摄参数：只有白名单里的字段，GPS、序列号、机主等一律不读。 */
export interface Exif {
  camera: string;
  lens: string;
  focalLength: number;
  aperture: number;
  /** "1/250"、"0.5"、"2" */
  shutter: string;
  iso: number;
  /** 照片里记的拍摄时间（相机本地时间） */
  takenAt: string;
}

/** 处理一张原图得到的东西：网页母版图 + 从图里读到的信息。和语言无关。 */
export interface MasterImage {
  /** 母版图文件名，带内容指纹：<id>.<hash8>.jpg，内容变了文件名就变，新旧可以同时存在 */
  file: string;
  width: number;
  height: number;
  /** 16px 宽的 WebP data URI，加载前的模糊占位 */
  placeholder: string;
  /** 平均色，例如 "#917988"，占位图之前的底色 */
  color: string;
  exif?: Partial<Exif>;
  /** 解码时有警告（M0 问题 17）：照常发布，提醒用户检查 */
  possiblyDamaged: boolean;
}

// ─────────────────────────────────────────────────────────────
// 5. 发布数据 src/content/catalog.json：sync 写，构建读。
//    它是本机（有原图）和 GitHub Actions（没有原图）之间唯一的约定。
//    规则：所有引用都已经检查过、默认值都已经补上、只含要发布的照片；
//    文字统一成 { zh, en? } 的形状（中文必有），用哪种、缺了怎么办由视图决定。
// ─────────────────────────────────────────────────────────────

/** 文字按语言分开存：中文必有，英文可能没有。 */
export type Localized<T> = { zh: T } & Partial<Record<Exclude<Locale, 'zh'>, T>>;

export interface CatalogLink {
  label: Localized<string>;
  url: string;
}

export interface Catalog {
  /** catalog.json 自己的格式版本（和配置文件的版本分开） */
  format: 1;
  site: {
    title: Localized<string>;
    /** 要生成哪些语言的页面，第一种是主语言 */
    languages: Locale[];
    tagline?: Localized<string>;
    intro: Localized<string[]>;
  };
  settings: DisplaySettings;
  home: {
    /** 已经按 heroCount 截好、photo 已经补成具体的照片 */
    hero: { series: SeriesId; photo: PhotoId }[];
    featured: PhotoId[];
    series: SeriesId[];
  };
  /** 全站顺序 */
  series: CatalogSeries[];
  /** 只含要发布的照片，顺序无意义（各个列表自己定顺序） */
  photos: CatalogPhoto[];
  about: { text: Localized<string[]>; contacts: CatalogLink[] };
  links: CatalogLink[];
}

export interface CatalogSeries {
  id: SeriesId;
  title: Localized<string>;
  intro: Localized<string[]>;
  cover: PhotoId;
  photos: PhotoId[];
}

export interface CatalogPhoto extends MasterImage {
  id: PhotoId;
  title?: Localized<string>;
  caption: Localized<string[]>;
  alt?: Localized<string>;
  /** 规范化后的拍摄时间："2025"、"2025-08"、"2025-08-12"、"2025-08-12T18:30"；配置优先，其次照片里的 */
  date?: string;
  /** 已经算好：配置的 mainSeries，或者排在最前面的、包含这张照片的系列；不在任何系列里时没有 */
  mainSeries?: SeriesId;
  /** 原图内容的 sha256，用来判断要不要重新处理、认出改名 */
  sourceHash: string;
}

// ─────────────────────────────────────────────────────────────
// 6. 纯算法（src/core）：不读文件、不碰 DOM、不 import astro。
//    构建时、浏览器、sync 用的是同一份代码。
// ─────────────────────────────────────────────────────────────

/** 每页几张。最后一页不到 perPage 的三分之一时并入前一页（这条规则全站只在这里写一次）。 */
export declare function pageSizes(total: number, perPage: number): number[];
/** pageSizes 和 paginateByYear 共用的收尾规则。 */
export declare function mergeShortTail(sizes: number[], perPage: number): number[];

export interface YearItem {
  /** 年份，例如 "2025"；没有时间的照片是 undefined，排在最后一组 */
  year: string | undefined;
  /** 宽高比 */
  ratio: number;
}
/**
 * 按年份分段后再分页：翻页的分界不把一年切出一小截
 * （留在分界一边的那一截，宽高比加起来不到 minRowRatio 时，整段挪到同一页）。
 * 只看宽高比、不看屏幕宽度，所以每页放哪几张在任何设备上都一样，可以静态生成。
 */
export declare function paginateByYear(items: YearItem[], perPage: number, minRowRatio?: number): number[];

export interface JustifyOptions {
  /** 容器宽度（像素） */
  width: number;
  /** 照片之间的间距（像素） */
  gap: number;
  /** 基准行高（像素） */
  targetHeight: number;
  /** 行高超出 [lo, hi] 倍时重罚，默认 0.7、1.45 */
  lo?: number;
  hi?: number;
  /** 一行最多几张，默认 12 */
  maxPerRow?: number;
}
/** 等高行：返回每一行放几张。每一行都正好铺满，照片顺序不变，最后一行也是满的。 */
export declare function justifyRows(ratios: number[], options: JustifyOptions): number[];

/**
 * 文件名 → 照片 id（沿用 M0 的规则）："DSC_1234.JPG" → "dsc-1234"。
 * 文件名里没有英文和数字时（例如「金门大桥.jpg」），用文件名算一个固定的短码 "p-1a2b3c4d"。
 * 配置里写的照片引用也先过一遍它再查，所以用户直接粘贴文件名也能对上。
 */
export declare function photoIdFromFilename(filename: string): PhotoId;
/** 网站自己的页面和语言前缀占用的名字，系列 id 不能用：p、page、all、series、about、404、_astro、zh、en。 */
export declare const RESERVED_SERIES_IDS: readonly string[];

export interface PhotoDate {
  /** 规范化后的字符串，例如 "2025-08-12T18:30" */
  value: string;
  year: number;
  month?: number;
  day?: number;
}
/** 校验并拆分拍摄时间。日期不存在时返回中文原因，例如「2023 年 2 月没有 30 日（这个月只有 28 天）」。显示成什么样由 UiStrings.formatDate 决定。 */
export declare function parsePhotoDate(text: string): PhotoDate | { error: string };

// ─────────────────────────────────────────────────────────────
// 7. 网址：全站只有 routes 知道网址长什么样、知道 /photos 前缀和语言前缀
// ─────────────────────────────────────────────────────────────

/** 某一种语言的网址。中文：/photos/bay-area-dusk/；英文：/photos/en/bay-area-dusk/ */
export interface Routes {
  locale: Locale;
  home(): string;
  /** 精选第 n 页（n ≥ 2），第 1 页就是首页 */
  featuredPage(n: number): string;
  allSeries(): string;
  series(id: SeriesId): string;
  /** 单张大图（待定问题 1） */
  photo(id: PhotoId): string;
  allPhotos(page?: number): string;
  about(): string;
  /** 跨站链接原样返回（"/"、"/blog/"），不加任何前缀 */
  external(url: string): string;
}
export declare function createRoutes(basePath: string, locale: Locale): Routes;
/** 页面网址 → Astro 的 [...path] 参数（去掉 /photos 和首尾的斜杠；首页是 undefined）。 */
export declare function toPathParam(basePath: string, href: string): string | undefined;
/** 浏览器里用：从网址认出语言（看有没有 /en/ 前缀）。 */
export declare function localeOfPath(basePath: string, pathname: string): Locale;

// ─────────────────────────────────────────────────────────────
// 8. 视图（src/views）：Catalog + 语言 → 每种页面要的数据。纯函数，可以单独测。
//    页面和组件只用视图给的数据，不自己拼网址、不自己排序分页、不自己挑语言。
// ─────────────────────────────────────────────────────────────

/**
 * 母版图对应的图片对象。构建时是 Astro 的 ImageMetadata（由 site-data 用 import.meta.glob 找到），
 * 单元测试和 verify-dist 里是一个占位。视图不看它的内容，只原样放进 PhotoCellView，组件交给 <Picture>。
 */
export type ImageRef = unknown;

/** 构建时的站点数据：Catalog 加上查找用的索引（src/data/site-data 生成）。和语言无关。 */
export interface Site {
  catalog: Catalog;
  image(id: PhotoId): ImageRef;
  routes(locale: Locale): Routes;
  photo(id: PhotoId): CatalogPhoto;
  series(id: SeriesId): CatalogSeries;
  /** 包含这张照片的所有系列，按全站顺序 */
  seriesOf(id: PhotoId): CatalogSeries[];
}

/**
 * 视图里的一段文字。缺英文、退回用中文时，lang 写出实际的语言（例如 "zh-CN"），
 * 组件把它写到元素的 lang 属性上，读屏软件就会用中文读。
 */
export interface TextView {
  text: string;
  lang?: string;
}
export interface ParagraphsView {
  paragraphs: string[];
  lang?: string;
}

/** 每页都有的：语言、标题、分享卡片、「返回」要用的名字、另一种语言的同一页。 */
export interface PageMeta {
  locale: Locale;
  /** <html lang>，例如 "zh-CN" */
  htmlLang: string;
  /** <title> 和分享卡片标题 */
  title: string;
  description: string;
  /** 分享卡片用的照片 */
  ogPhoto?: PhotoId;
  canonical: string;
  /** 每种语言的同一页（含自己），给 hreflang 和站点地图用 */
  alternates: { locale: Locale; hreflang: string; href: string }[];
  /** 语言按钮：去另一种语言的同一页。只生成中文时没有 */
  langSwitch?: { href: string; hreflang: string; label: string; ariaLabel: string };
  /** 这一页叫什么，「返回」写「返回<名字>」时用（丁）。和页面同一种语言 */
  pageName: string;
  /** 没有脚本、或者从站外直接打开时，「返回」去哪里、写什么：这种语言的首页，「返回首页」（第 6 版原型定稿） */
  back?: { href: string; label: string };
}

/** 顶栏、目录抽屉、页脚：每页都一样，只有「正在看」不同。 */
export interface ChromeView {
  siteTitle: string;
  homeHref: string;
  ui: UiStrings;
  drawer: {
    /** 前 drawerSeries 个系列 */
    series: { id: SeriesId; title: TextView; href: string; count: number; cover: PhotoId; current: boolean }[];
    /** 系列多于 drawerSeries 个时才有 */
    allSeries?: { href: string; total: number };
    allPhotosHref: string;
    aboutHref: string;
    links: { label: TextView; href: string }[];
  };
  footer: { links: { label: TextView; href: string }[] };
}

/** 等高行里的一格：页面渲染格子、大图脚本读格子上的 data- 属性，都从这里来。 */
export interface PhotoCellView {
  id: PhotoId;
  /** 单张大图的网址（同一种语言）：没有脚本时直接打开它 */
  href: string;
  /** 交给 <Picture> 的图片对象，组件不用自己去找图片 */
  image: ImageRef;
  ratio: number;
  color: string;
  placeholder: string;
  alt: TextView;
  title?: TextView;
  caption?: ParagraphsView;
  /** 拍摄时间和参数拼好的一行，例如 "2025 年 8 月 · 35mm · f/4 · 1/15 秒 · ISO 100" */
  meta?: string;
  /** 在精选、全部照片里时写「来自 X」；在系列页里没有 */
  from?: { title: TextView; href: string };
}

export interface PagerView {
  current: number;
  total: number;
  /** 每一页的网址，下标 0 是第 1 页 */
  hrefs: string[];
}

export interface HomeView extends PageMeta {
  kind: 'home';
  /** 只在第 1 页有 */
  hero?: { seriesTitle: TextView; seriesHref: string; photo: PhotoCellView }[];
  featured: { cells: PhotoCellView[]; pager: PagerView };
  /** 首页下面的系列卡片；总数多于展示数时最后一张是「查看全部」 */
  series: { cards: SeriesCardView[]; allSeries?: { href: string; total: number } };
}

export interface SeriesCardView {
  id: SeriesId;
  title: TextView;
  href: string;
  count: number;
  intro?: ParagraphsView;
  cover: PhotoCellView;
}

export interface SeriesView extends PageMeta {
  kind: 'series';
  id: SeriesId;
  heading: TextView;
  intro?: ParagraphsView;
  cells: PhotoCellView[];
}

export interface PhotoView extends PageMeta {
  kind: 'photo';
  photo: PhotoCellView;
  /** 在主系列里的上一张、下一张 */
  prev?: { href: string; title: TextView };
  next?: { href: string; title: TextView };
  position?: { index: number; total: number; seriesTitle: TextView };
}

export interface AllPhotosView extends PageMeta {
  kind: 'all-photos';
  years: { label: string; total: number; continued: boolean; cells: PhotoCellView[] }[];
  pager: PagerView;
}

export interface AllSeriesView extends PageMeta {
  kind: 'all-series';
  cards: SeriesCardView[];
}

export interface AboutView extends PageMeta {
  kind: 'about';
  text?: ParagraphsView;
  contacts: { label: TextView; href: string }[];
}

/** 404：GitHub Pages 只有一个 404.html，所以两种语言都在这一页上，浏览器里按网址只显示一种。 */
export interface NotFoundView {
  blocks: { locale: Locale; htmlLang: string; title: string; message: string; homeHref: string; homeLabel: string }[];
}

export type PageView = HomeView | SeriesView | PhotoView | AllPhotosView | AllSeriesView | AboutView;

/** 全站的一页：src/pages/[...path].astro 用它生成所有页面；verify-dist 也用它核对页面是否齐全。 */
export interface PageEntry {
  /** Astro 的 [...path] 参数，例如 "en/bay-area-dusk"；中文首页是 undefined */
  path: string | undefined;
  view: PageView;
  chrome: ChromeView;
}

/** 视图的入口。每种页面一个视图函数，语言只是参数；allPages 把所有语言、所有页面列出来。 */
export interface Views {
  chrome(site: Site, locale: Locale, current?: { series?: SeriesId; page?: 'all-photos' | 'about' | 'all-series' }): ChromeView;
  homePages(site: Site, locale: Locale): HomeView[];
  seriesPages(site: Site, locale: Locale): SeriesView[];
  photoPages(site: Site, locale: Locale): PhotoView[];
  allPhotosPages(site: Site, locale: Locale): AllPhotosView[];
  allSeries(site: Site, locale: Locale): AllSeriesView;
  about(site: Site, locale: Locale): AboutView;
  notFound(site: Site): NotFoundView;
  allPages(site: Site): PageEntry[];
}

// ─────────────────────────────────────────────────────────────
// 9. 流水线各步（scripts/lib）：sync = 读 → 校验 → 处理 → 发布，前一步有 error 就停
// ─────────────────────────────────────────────────────────────

/** 读配置：文件 → 带位置的 JSON → 升级旧版本 → 按 schema 校验、补默认值。 */
export declare function readConfig(file: string): Promise<Result<LoadedConfig>>;

/** 扫描 originals/：找出照片、算 id、查 id 重复和不支持的格式。不处理图片。 */
export declare function scanOriginals(dir: string): Promise<Result<PhotoFile[]>>;

/**
 * 配置 + 照片文件 → 要发布的内容（还没有图片信息）。纯函数。
 * 查所有引用、算主系列、补轮播、找出没用上的照片、认出改名（同样内容的照片换了文件名）、
 * 把文字统一成 { zh, en? }、列出缺英文的地方（warning）。
 */
export declare function planCatalog(
  loaded: LoadedConfig,
  files: PhotoFile[],
  previous?: Catalog,
): Result<CatalogPlan>;

export interface CatalogPlan {
  /** 除了图片信息以外都已经定好的 catalog */
  draft: Omit<Catalog, 'photos'> & { photos: Omit<CatalogPhoto, keyof MasterImage>[] };
  /** 要处理的照片：新增的、内容变了的、处理参数变了的 */
  toProcess: PhotoFile[];
}

/** 处理图片：只处理 toProcess 里的；同样内容、同样参数的直接用上次的结果。 */
export declare function processImages(
  plan: CatalogPlan,
  previous: Catalog | undefined,
  settings: PipelineSettings,
): Promise<Result<{ catalog: Catalog; staged: Map<string, Uint8Array> }>>;

export interface PipelineSettings {
  maxEdge: number;
  jpegQuality: number;
  placeholderWidth: number;
}

/**
 * 发布：先写新的母版图（文件名带指纹，不会覆盖旧的），再一次性替换 catalog.json，最后删掉不再用的母版图。
 * 任何一步失败，仓库里的 catalog.json 和母版图仍然是上一次完整的版本。
 */
export declare function publish(root: string, catalog: Catalog, staged: Map<string, Uint8Array>): Promise<Result<PublishSummary>>;

export interface PublishSummary {
  added: PhotoId[];
  updated: PhotoId[];
  removed: PhotoId[];
  textChanged: boolean;
}

// ─────────────────────────────────────────────────────────────
// 10. 浏览器行为（src/client）：每个行为一个文件，互不 import，只认 HTML 上的 data- 属性。
//     界面文字不在脚本里：脚本用到的文字由组件按页面的语言写在 HTML 上。
// ─────────────────────────────────────────────────────────────

export interface Behavior {
  /** 它认的 data- 属性，例如 "[data-rows]" */
  selector: string;
  /** 找到的每个元素调用一次；同一个元素调用多次也只生效一次 */
  mount(element: HTMLElement): void;
}

/**
 * data- 属性约定（页面组件写、浏览器脚本读）。完整说明见 ARCHITECTURE.md 第 8 节。
 * 这里列出名字，实现时组件和脚本都从这个常量取，名字不会写错。
 */
export declare const DATA: {
  /** <html data-page-name="湾区 · 暮色">：这一页叫什么（返回·丁） */
  readonly pageName: 'data-page-name';
  /** 等高行容器 */
  readonly rows: 'data-rows';
  /** 格子：style="--r: 1.5"，宽高比 */
  readonly cell: 'data-cell';
  /** 大图能切换的范围，值是范围的名字，例如「精选」 */
  readonly lightboxScope: 'data-lightbox';
  /** 格子上给大图的文字（已经是这一页的语言） */
  readonly title: 'data-title';
  readonly caption: 'data-caption';
  readonly meta: 'data-meta';
  readonly fromTitle: 'data-from-title';
  readonly fromHref: 'data-from-href';
  /** 大图外壳上「第 {i} / {n} 张」的模板，由组件按语言写好 */
  readonly positionTemplate: 'data-position-template';
  /** 「返回」链接 */
  readonly back: 'data-back';
  /** 「返回」链接上的文字模板，由组件按页面语言写好，例如 "返回{name}"、"Back to {name}"；认不出时用 UiStrings.back */
  readonly backTemplate: 'data-back-template';
  /** 目录抽屉的按钮和面板 */
  readonly drawerToggle: 'data-drawer-toggle';
  readonly drawer: 'data-drawer';
  /** 首图轮播 */
  readonly carousel: 'data-carousel';
  /** 系列卡片的横向滚动 */
  readonly deck: 'data-deck';
  /** 图片加载完淡入 */
  readonly fade: 'data-fade';
  /** 404 页上每种语言的一块：<section data-locale-block="en" lang="en"> */
  readonly localeBlock: 'data-locale-block';
};
