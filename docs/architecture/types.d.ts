/**
 * Afterglow 架构设计稿 · 类型定义（只有类型和接口，没有实现）
 *
 * 和 docs/ARCHITECTURE.md（设计稿 v2）配套。实现时，这份文件拆进 src/model/types.d.ts 等位置，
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
  /** 语言按钮「中 / EN」上这种语言写什么："中"、"EN"（决定 16，DESIGN 3.16） */
  shortLabel: string;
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
  /** 图片描述的第三档：「湾区 · 暮色 第 3 张」/ "Bay Area · Dusk, photo 3"（列表名是主系列或「精选」） */
  nthInList(listTitle: string, n: number): string;
  previousPhoto: string;
  nextPhoto: string;
  rotateForLarger: string;
  dateUnknown: string;
  /** "2025 年 8 月" / "Aug 2025"：日期的显示由这里决定，dates.js 只负责校验和拆分 */
  formatDate(date: { year: number; month?: number; day?: number }): string;
  /**
   * 语言按钮后面那段视觉隐藏的读屏说明，用这一页的语言，连前面的标点一起写：
   * 中文页「，切换到英文」，英文页 ", switch to Chinese"。读屏读出「中 EN，切换到英文」。
   */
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
  /** 给编辑器找 JSON Schema 用：配置在 originals/ 时写 "../photos/schema/afterglow.schema.json"（附录 A） */
  $schema?: string;
  /** 配置格式的版本，现在只能写 1；不是 1 就报错（不做自动升级） */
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
    /** 手写的拍摄参数，优先于照片里的（决定 2）。拍摄时间用上面的 date 写，这里不重复 */
    exif?: Partial<Omit<Exif, 'takenAt'>>;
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
  /** 按 JSON 路径查位置，例如 ["series", 2, "photos", 0]。zod 只给路径，报错的行列号靠它找回来 */
  positionOf(path: (string | number)[]): SourcePosition | undefined;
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
  /**
   * 生成这张母版图时的处理参数，例如 "v1;edge=2400;q=85;ph=16"（实现时加的）。
   * 和这次的参数不一样就重新处理；原图指纹 sourceHash 一样、参数一样、文件还在，就直接用上次的。
   */
  pipeline: string;
}

// ─────────────────────────────────────────────────────────────
// 5. 发布数据 src/content/catalog.json：sync 写，构建读。
//    它是本机（有原图）和 GitHub Actions（没有原图）之间唯一的约定。
//    规则：所有引用都已经检查过、默认值都已经补上、只含要发布的照片；
//    文字统一成 { zh, en? } 的形状（中文必有），用哪种、缺了怎么办由视图决定。
// ─────────────────────────────────────────────────────────────

/** 文字按语言分开存：中文必有，英文可能没有。 */
export type Localized<T> = { zh: T } & Partial<Record<Exclude<Locale, 'zh'>, T>>;

/**
 * 配置里的文字 → 发布数据里的形状（src/model/localized.js，planCatalog 调用）。
 * 一个字符串就是中文。英文没写、而且中文里没有汉字时（"Instagram"、人名、"Afterglow"），
 * 当作两种语言通用：en 直接用同一份，不算缺英文，英文页上也不标 lang="zh-CN"。
 */
export declare function toLocalized(text: ConfigText): Localized<string[]>;
export declare function toLocalizedLine(text: ConfigLine): Localized<string>;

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
    /** 实现时：没写就没有（不存空数组），下面几处长文字一样 */
    intro?: Localized<string[]>;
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
  about: { text?: Localized<string[]>; contacts: CatalogLink[] };
  links: CatalogLink[];
}

export interface CatalogSeries {
  id: SeriesId;
  title: Localized<string>;
  intro?: Localized<string[]>;
  cover: PhotoId;
  photos: PhotoId[];
}

export interface CatalogPhoto extends MasterImage {
  id: PhotoId;
  title?: Localized<string>;
  caption?: Localized<string[]>;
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
/** 系列 id 的格式：英文小写字母、数字、连字符。 */
export declare const SLUG_RE: RegExp;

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
// 7. 网址：全站只有 routes 知道网址长什么样、知道 /afterglow 前缀和语言前缀
// ─────────────────────────────────────────────────────────────

/** 某一种语言的网址。中文：/afterglow/bay-area-dusk/；英文：/afterglow/en/bay-area-dusk/ */
export interface Routes {
  locale: Locale;
  home(): string;
  /** 精选第 n 页（n ≥ 2），第 1 页就是首页 */
  featuredPage(n: number): string;
  allSeries(): string;
  series(id: SeriesId): string;
  /** 单张大图：/afterglow/p/<id>/（决定 1） */
  photo(id: PhotoId): string;
  allPhotos(page?: number): string;
  about(): string;
  /** 跨站链接原样返回（"/"、"/blog/"），不加任何前缀 */
  external(url: string): string;
}
/** core 不能 import 语言表，所以语言的网址前缀（LOCALES[locale].pathPrefix）由调用方传入。 */
export declare function createRoutes(basePath: string, locale: Locale, pathPrefix: string): Routes;

/** routes 用到的顶层网址段：["p", "page", "all", "series", "about"]。加一种页面时在这里加，架构测试检查每个网址的第一段都在里面。 */
export declare const TOP_SEGMENTS: readonly string[];
/** 构建输出和 public/ 的顶层文件夹：["_astro", "fonts"]。架构测试检查 public/ 下没有别的文件夹、Astro 的 build.assets 在里面。 */
export declare const ASSET_DIRS: readonly string[];
/**
 * 系列 id 不能用的名字（src/model/reserved.js）。不手写，由三样合起来：
 * TOP_SEGMENTS + ASSET_DIRS + 所有语言代码（Object.keys(LOCALES)）。
 */
export declare const RESERVED_SERIES_IDS: readonly string[];
/** 页面网址 → Astro 的 [...path] 参数（去掉 /afterglow 和首尾的斜杠；首页是 undefined）。 */
export declare function toPathParam(basePath: string, href: string): string | undefined;
/** 浏览器里用：从网址认出语言（看有没有 /en/ 前缀）。prefixes 是语言 → 网址前缀（PATH_PREFIXES），由调用方传入。 */
export declare function localeOfPath(basePath: string, pathname: string, prefixes: Record<Locale, string>): Locale;

// ─────────────────────────────────────────────────────────────
// 8. 视图（src/views）：Catalog + 语言 → 每种页面要的数据。纯函数，可以单独测。
//    页面和组件只用视图给的数据，不自己拼网址、不自己排序分页、不自己挑语言。
// ─────────────────────────────────────────────────────────────

/**
 * 母版图对应的图片对象。构建时是 Astro 的 ImageMetadata（由 site-data 用 import.meta.glob 找到），
 * 单元测试和 verify-dist 里是一个占位。视图不看它的内容，只原样放进 PhotoCellView，组件交给 <Picture>。
 */
export type ImageRef = unknown;

/** 构建时的站点数据：Catalog 加上查找用的索引。和语言无关。由 createSite 生成。 */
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
 * 纯函数（src/views/site.js）：发布数据 → Site。不引用 Astro、不读文件。
 * - 构建时：src/data/site-data.js 读 catalog.json、用 import.meta.glob 找到母版图，再调用它；
 * - 测试和 verify-dist 里：直接传示例数据，resolveImage 返回一个占位。
 */
export declare function createSite(
  catalog: Catalog,
  options: { basePath: string; resolveImage(masterFile: string): ImageRef },
): Site;
// 实现时 Site 还多了 basePath、locales（catalog.site.languages 对应的 LocaleInfo），视图拼网址、列语言用。

/**
 * 照片的「所在列表」：「来自 X」、单张大图页的上一张和下一张、图片描述第三档都按它来（src/views/cells.js）。
 * 有主系列就是主系列；不在任何系列里（只在精选里）就是精选。
 * 两样都不在的照片不发布（决定 6），所以不会有第三种。
 */
export type PhotoContext =
  | { kind: 'series'; series: SeriesId }
  | { kind: 'featured' };
export declare function photoContext(site: Site, id: PhotoId): PhotoContext;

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

/** 一张图片：组件交给 <Picture>，不用自己找图、不用自己决定懒不懒加载。 */
export interface PictureView {
  image: ImageRef;
  ratio: number;
  color: string;
  placeholder: string;
  /** 目录缩略图这类旁边已经写了名字的，alt 是空字符串 */
  alt: TextView;
  /** 每页最先看到的那一块的前 EAGER_COUNT 张是 'eager'，其余 'lazy'（第 8.6 节） */
  loading: 'eager' | 'lazy';
  /** 每页最多一张：fetchpriority="high" */
  priority?: boolean;
}

/** 每页都有的：语言、标题、分享卡片、「返回」要用的名字、另一种语言的同一页。 */
export interface PageMeta {
  locale: Locale;
  /** <html lang>，例如 "zh-CN" */
  htmlLang: string;
  /** 分享卡片的 og:locale，例如 "zh_CN"（实现时加的）；其他语言的写在 og:locale:alternate */
  ogLocale: string;
  ogLocaleAlternates: string[];
  /** <title> 和分享卡片标题 */
  title: string;
  description: string;
  /** 分享卡片用的图片对象（image-presets 的分享档），组件不用自己找图。M5 做分享卡片时才填 */
  ogImage?: ImageRef;
  /** 不带域名的网址，例如 "/afterglow/en/bay-area-dusk/"；Base 用 Astro.site 补成完整网址 */
  canonical: string;
  /** 每种语言的同一页（含自己），给 hreflang 和站点地图用 */
  alternates: { locale: Locale; hreflang: string; href: string }[];
  /** 语言按钮：去另一种语言的同一页。只生成中文时没有 */
  langSwitch?: LangSwitchView;
  /**
   * 这一页叫什么，「返回」写「返回<名字>」时用（丁）。和页面同一种语言。
   * 精选第 N 页叫「首页」，全部照片第 N 页叫「全部照片」（DESIGN 第 9 节第 7 条）。
   */
  pageName: string;
  /**
   * 构建时写好的「返回」：这种语言的首页，「返回首页」。
   * 只有来源页是本站、并且浏览历史多于一条时，脚本才改成后退（DESIGN 3.8）；否则就用它。
   */
  back?: { href: string; label: string };
}

/**
 * 语言按钮（决定 16，DESIGN 3.16）：写「中 / EN」，两种语言都写，当前语言亮；整个是一个普通链接。
 * 不用 aria-label：看得见的字在最前面，后面跟一段视觉隐藏的说明，语音控制说「点 EN」也能点到。
 */
export interface LangSwitchView {
  /** 去另一种语言的同一页（404：去另一种语言的首页，有脚本时原地换块，6.4） */
  href: string;
  /** 目标语言，例如 "en" */
  hreflang: string;
  /** 按 LOCALES 的顺序每种语言一项："中"（lang="zh-CN"）、"EN"（lang="en"）；这一页的语言 current 为 true */
  items: { label: string; lang: string; current: boolean }[];
  /** UiStrings.switchToOther：「，切换到英文」/ ", switch to Chinese" */
  srText: string;
}

/** 文字槽里的一个词：叠在同一格里撑宽用，看不见、读屏也不读（aria-hidden），带自己的 lang */
export interface SlotWord {
  text: string;
  lang: string;
}

/** 顶栏、目录抽屉、页脚：每页都一样，只有「正在看」不同。 */
export interface ChromeView {
  /** 站名：没写英文、站名里又有汉字时，英文页退回中文并带 lang（verify-dist 会查出没带 lang 的中文） */
  siteTitle: TextView;
  homeHref: string;
  locale: Locale;
  ui: UiStrings;
  /**
   * 文字槽（决定 13，DESIGN 3.1、3.2）：按钮里叠放所有语言的词，格子按最宽的词定宽，
   * 所以切换语言、打开前后按钮都一样宽，两条杠和 ✕ 不挪位置。当前显示的词取 ui.contents / ui.close。
   * 网站只开中文时只有中文的词。
   */
  slots: {
    /** 「目录」按钮：目录、关闭、Contents、Close */
    menu: SlotWord[];
    /** 抽屉里的「关闭」：关闭、Close */
    close: SlotWord[];
  };
  drawer: {
    /** 前 drawerSeries 个系列；thumb 是缩略图（alt 为空，名字就在旁边） */
    series: { id: SeriesId; title: TextView; href: string; count: number; thumb: PictureView; current: boolean }[];
    /** 系列多于 drawerSeries 个时才有 */
    allSeries?: { href: string; total: number };
    allPhotosHref: string;
    aboutHref: string;
    /** 当前是全部照片、关于或全部系列时：目录里那一行加 aria-current，不写「正在看」（DESIGN 3.2） */
    currentPage?: 'all-photos' | 'about' | 'all-series';
    links: { label: TextView; href: string }[];
  };
  /** year：页脚的「© 年份」，构建时的年份 */
  footer: { links: { label: TextView; href: string }[]; year: number };
}

/** 等高行里的一格：页面渲染格子、大图脚本读格子上的 data- 属性，都从这里来。 */
export interface PhotoCellView extends PictureView {
  id: PhotoId;
  /** 切换语言时认「同一块」用（6.5）：keyOf.photo(id)，例如 "p:01-sf-golden-gate-pink-dusk" */
  key: string;
  /** 单张大图的网址（同一种语言）：没有脚本时直接打开它 */
  href: string;
  title?: TextView;
  caption?: ParagraphsView;
  /** 拍摄时间和参数拼好的一行，例如 "2025 年 8 月 · 35mm · f/4 · 1/15 秒 · ISO 100" */
  meta?: string;
  /** 在精选、全部照片里时写「来自 X」；在系列页里没有；照片不在任何系列里时也没有 */
  from?: { title: TextView; href: string };
}

/** 翻页条（src/views/pager.js）。锚点名只在那里写一次。 */
export interface PagerView {
  current: number;
  total: number;
  /** 这一块的锚点："featured"（精选）或 "by-date"（全部照片）。组件也拿它当这一块的 id */
  anchor: string;
  /** 每一页的网址，已经带上 #anchor，例如 "/afterglow/page/2/#featured"；下标 0 是第 1 页 */
  hrefs: string[];
}

export interface HomeView extends PageMeta {
  kind: 'home';
  /** 精选的每一页都有，结构和第 1 页相同（DESIGN 第 9 节第 8 条） */
  hero: { seriesTitle: TextView; seriesHref: string; photo: PhotoCellView }[];
  featured: { cells: PhotoCellView[]; pager: PagerView };
  /** 首页下面的系列卡片；总数多于展示数时最后一张是「查看全部」 */
  series: { cards: SeriesCardView[]; allSeries?: { href: string; total: number } };
}

export interface SeriesCardView {
  id: SeriesId;
  /** keyOf.series(id)，例如 "s:bay-area-dusk"（6.5） */
  key: string;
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
  /** 所在列表（photoContext）：主系列，或者精选。写成「湾区 · 暮色 3 / 6」「精选 3 / 40」 */
  context: { title: TextView; href: string; index: number; total: number };
  /** 在所在列表里的上一张、下一张；到头就没有，不循环 */
  prev?: { href: string; title: TextView };
  next?: { href: string; title: TextView };
}

export interface AllPhotosView extends PageMeta {
  kind: 'all-photos';
  /** key：keyOf.year(…)，例如 "y:2025"（6.5） */
  years: { key: string; label: string; total: number; continued: boolean; cells: PhotoCellView[] }[];
  pager: PagerView;
}

export interface AllSeriesView extends PageMeta {
  kind: 'all-series';
  cards: SeriesCardView[];
}

export interface AboutView extends PageMeta {
  kind: 'about';
  /** keys：每一段的 key（"about:1"…），两种语言段数可以不同 */
  text?: ParagraphsView & { keys: string[] };
  /** key："contact:1"… */
  contacts: { label: TextView; href: string; key: string }[];
}

/**
 * 404：GitHub Pages 只有一个 404.html，所以每种语言一块都在这一页上，有脚本时按网址只显示一块。
 * 每块都有自己的顶栏、目录、页脚（和其他页面一样，只是没有当前项）。
 * 没有脚本时两块都显示：中文块完整，英文块只显示它的页头，顶栏、目录、页脚用 CSS 藏起来（DESIGN 3.14）。
 * 页面里所有地址都是 /afterglow/ 开头的绝对路径（第 6.4 节）。
 */
export interface NotFoundView {
  kind: 'not-found';
  variants: {
    locale: Locale;
    htmlLang: string;
    /** <title>：「找不到这一页 · Afterglow」 */
    documentTitle: string;
    heading: string;
    message: string;
    /** 「回到首页」 */
    home: { href: string; label: string };
    /** 「也可以打开「目录」找找。」 */
    hint: string;
    /** 语言按钮：没有脚本时去另一种语言的首页；有脚本时原地换成另一块（data-nf-swap，6.4、6.5） */
    langSwitch?: LangSwitchView;
    chrome: ChromeView;
    /** 这一块里元素 id 的后缀，避免两块重名：中文 ""，英文 "-en"（目录是 #menu、#menu-en） */
    idSuffix: string;
  }[];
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
  /** M1 起：首页、系列、全部系列、全部照片、关于，每种语言各一套；单张大图页 M3 再加进来 */
  allPages(site: Site): PageEntry[];
}

/**
 * 切换语言时认「同一块」用的 key（src/views/keys.js，ARCHITECTURE.md 6.5）。
 * 只从和语言无关的东西算出来，两种语言的同一页 key 一样；组件把它写在 data-key 上。
 * 固定的块名（首屏、页头、精选、翻页、页脚……）对照第 8 版原型认块的列表定（BLOCK_NAMES）。
 * 组件不能引用视图，固定的块名由组件直接写；tests/views/keys.test.mjs 检查组件写的都在这张表里。
 */
export declare const BLOCK_NAMES: readonly BlockName[];
export type BlockName =
  | 'hero' | 'head' | 'lede' | 'featured' | 'series' | 'by-date' | 'pager'
  | 'about' | 'contact' | 'back' | 'foot';
export declare const keyOf: {
  /** "p:<照片 id>" */
  photo(id: PhotoId): string;
  /** "s:<系列 id>" */
  series(id: SeriesId): string;
  /** "y:2025"；日期不明的那一组是 "y:unknown" */
  year(year: number | 'unknown'): string;
  /** 固定的块："head"；块里的第 n 项（从 1 数）："about:3"、"contact:2" */
  block(name: BlockName, n?: number): string;
};

// ─────────────────────────────────────────────────────────────
// 9. 流水线各步（scripts/lib）：sync = 读 → 校验 → 处理 → 发布，前一步有 error 就停
// ─────────────────────────────────────────────────────────────

/** 读配置：文件 → 去掉开头的 BOM → 带位置的 JSON → 按 schema 校验、补默认值（版本不是 1 就报错）。 */
export declare function readConfig(file: string): Promise<Result<LoadedConfig>>;

/**
 * 扫描 originals/：找出照片、算 id、查 id 重复和不支持的格式。不处理图片（scripts/lib/photos/scan.js）。
 * 原图指纹有缓存（.cache/originals.json）：大小和修改时间都没变就不重算。
 */
export declare function scanOriginals(dir: string, options: { cache: unknown }): Promise<{ files: PhotoFile[]; problems: Problem[] }>;

/**
 * 配置 + 照片文件 → 要发布的内容（还没有图片信息）。纯函数（scripts/lib/catalog/plan-catalog.js）。
 * 查所有引用、算主系列、找出没用上的照片、认出改名（同样内容的照片换了文件名）、
 * 把文字统一成 { zh, en? }、列出缺英文的地方（一条 warning；config:check --missing-en 列全部）。
 * 实现时：轮播放到 completeCatalog 里补（要知道宽高才能跳过全景）。
 */
export declare function planCatalog(
  loaded: LoadedConfig,
  files: PhotoFile[],
  previous?: Catalog,
): { value?: CatalogDraft; problems: Problem[]; missingEnglish: { line?: number; what: string }[] };

/** 除了图片信息和首图轮播以外都已经定好的 catalog */
export interface CatalogDraft {
  catalog: Omit<Catalog, 'home' | 'photos'> & { home: Omit<Catalog['home'], 'hero'> };
  /** 配置里写的首图轮播（照片已换成 id）；不写是 undefined */
  hero: { series: SeriesId; photo?: PhotoId }[] | undefined;
  /** 要发布的照片：除了母版图的信息都有了，source 是原图的相对路径 */
  photos: (Omit<CatalogPhoto, 'file' | 'width' | 'height' | 'placeholder' | 'color' | 'possiblyDamaged' | 'pipeline'> & { source: string })[];
}

/**
 * 处理图片（scripts/lib/catalog/process.js）：同样的原图、同样的参数、母版图还在，就直接用上次的；
 * 其余的生成到暂存区 .cache/stage。任何一张失败都是 error，整次不发布。
 * 没有 sips 时：新的 HEIC 是 error；已经发布过的 HEIC 保留现有版本（warning）。
 */
export declare function processImages(options: {
  root: string;
  originalsDir: string;
  stageDir: string;
  draft: CatalogDraft;
  previous?: Catalog;
  settings: PipelineSettings;
  force?: boolean;
}): Promise<{
  masters: Map<PhotoId, MasterImage & { sourceHash: string }>;
  staged: string[];
  problems: Problem[];
  possiblyDamaged: string[];
  changes: { added: PhotoId[]; updated: PhotoId[]; unchanged: number };
}>;

/** 草稿 + 图片信息 → 完整的 Catalog；补轮播（没写就用首页系列的封面，跳过全景）。纯函数。 */
export declare function completeCatalog(draft: CatalogDraft, masters: Map<PhotoId, MasterImage>): { catalog: Catalog; problems: Problem[] };

export interface PipelineSettings {
  maxEdge: number;
  jpegQuality: number;
  placeholderWidth: number;
}

/**
 * 发布（scripts/lib/publish.js）：先把暂存区的新母版图搬进 src/assets/photos/（文件名带指纹，不会覆盖旧的），
 * 再一次性替换 catalog.json，最后删掉不再用的母版图。
 * 任何一步失败，仓库里的 catalog.json 和母版图仍然是上一次完整的版本。
 */
export declare function publish(options: { root: string; catalog: Catalog; stageDir: string; staged: string[] }): Promise<{ written: boolean; removed: string[] }>;

/** 和上次发布的比（scripts/lib/catalog/diff.js）：只加、删、换了照片不算文字改动。 */
export declare function diffCatalog(previous: Catalog | undefined, next: Catalog): {
  added: PhotoId[];
  removed: PhotoId[];
  updated: PhotoId[];
  textChanged: boolean;
};

/** 整个 sync（scripts/lib/sync.js）：读配置 → 扫描 → planCatalog → 删除保险 → processImages → completeCatalog → publish */
export declare function syncSite(options: {
  root: string;
  originalsDir: string;
  configFile: string;
  settings: PipelineSettings;
  force?: boolean;
  allowMassDelete?: boolean;
}): Promise<{
  problems: Problem[];
  possiblyDamaged: string[];
  changes: { added: PhotoId[]; updated: PhotoId[]; removed: PhotoId[]; unchanged: number; textChanged: boolean; written: boolean };
  totals?: { series: number; photos: number };
  missingEnglish: { line?: number; what: string }[];
}>;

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

/*
 * data- 属性的名字不集中成常量：组件和脚本里直接写（ARCHITECTURE.md 第 8.2 节有完整的表）。
 * architecture.test.mjs 扫描两边核对：脚本读的每个名字都有组件写，组件写的每个名字都有脚本读（或者是给 CSS 用的）。
 */

/**
 * 等高行不是打包的行为，而是每页一段内联脚本（ARCHITECTURE.md 第 8.3 节）。
 * 内容 = src/core/justify.js + src/client/rows-runtime.js，构建时剥掉行首的 export 拼起来，
 * 最后一句是 installRows(justifyRows, window)。它在 window 上留一个 __agRows(container)，
 * 每个等高行容器后面一行 <script> 调用它。
 */
export declare function installRows(
  justify: typeof justifyRows,
  win: Window,
): (container: Element) => void;

/**
 * 切换语言（ARCHITECTURE.md 6.5）：离开时 lang-switch.js（打包）写这条记录，
 * 到达时内联的 CarryRuntime（<head> 一段、<body> 最后一段）在第一次显示前用它恢复，用完就删。
 * 存在 sessionStorage 里，由 client/lib/page-memory.js 读写。
 */
export interface CarryRecord {
  /** 要去的网址的路径部分；和新页面的 location.pathname 对得上才用 */
  to: string;
  /** 写下的时间（毫秒）；超过 15 秒不用 */
  at: number;
  /** 用键盘按的语言按钮：新页面把焦点放到语言按钮上 */
  keyboard: boolean;
  /** 在最顶上：新页面也在最顶上，下面三项没有 */
  atTop: boolean;
  /** 屏幕上最上面那一块的 data-key */
  key?: string;
  /** 它所在大块的 data-key：新页面上找不到 key 时对齐这一块 */
  blockKey?: string;
  /** 那一块的上边离屏幕顶端多远（px） */
  offset?: number;
  /** 各个行为登记的状态，例如 { hero: { index: 2, paused: false }, series: { scrollLeft: 340 } }（M4） */
  states: Record<string, unknown>;
}
