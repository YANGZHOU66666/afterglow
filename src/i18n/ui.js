// @ts-check
/**
 * 界面固定文字（ARCHITECTURE.md 7.4，键表按 DESIGN.md 第 5 节「界面固定文字总表」）。
 * 全站只有这里写界面上的固定文字；每种语言一份，键完全一样（tests/i18n/ui.test.mjs 检查）。
 * 带数字的写成函数，英文的单复数在这里处理。英文是设计起草的，用户和组长可以改。
 */

/** @typedef {import('./locales.js').Locale} Locale */
/** @typedef {{ year: number, month?: number, day?: number }} DateParts */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const zh = {
  /** 顶栏、抽屉 */
  contents: '目录',
  close: '关闭',
  series: '系列',
  viewing: '正在看',
  allPhotos: '全部照片',
  allSeries: '全部系列',
  aboutContact: '关于 · 联系方式',
  otherSites: '我的其他网站',
  /** 页面名（标签页标题、「返回」） */
  home: '首页',
  featured: '精选',
  about: '关于',
  contact: '联系方式',
  photo: '照片',
  /** 等高行那一块的名字（读屏，原型 section.srows 的 aria-label） */
  photosRegion: '照片',
  /** 「返回」 */
  back: '返回',
  backTo: (/** @type {string} */ pageName) => `返回${pageName}`,
  /** 数量 */
  photoCount: (/** @type {number} */ n) => `${n} 张`,
  seriesCount: (/** @type {number} */ n) => `${n} 个`,
  seeAllSeries: (/** @type {number} */ n) => `查看全部 ${n} 个系列`,
  moreSeries: (/** @type {number} */ k) => `还有 ${k} 个系列没放在这里`,
  pageOf: (/** @type {number} */ n, /** @type {number} */ total) => `第 ${n} 页，共 ${total} 页`,
  /** 页头说明 */
  allSeriesLede: '所有系列都在这一页。',
  allPhotosLede: '所有系列的照片放在一起，按拍摄时间从新到旧排。',
  /** 看不见的描述（<meta name="description"> 和分享卡片，DESIGN 3.18、第 5 节）：全部系列页 */
  allSeriesDescription: (/** @type {string[]} */ names) => `${names.length} 个系列：${names.join('、')}。`,
  /** 系列没写介绍时的描述 */
  seriesDescription: (/** @type {number} */ n) => `这个系列有 ${n} 张照片。`,
  /**
   * 一句话末尾补句号（照片的图片描述当描述用时，DESIGN 3.18）：结尾已经是 。！？… 时不补；
   * 其他都补，包括结尾是右引号、右括号、英文字母（「招牌上写着『卖诗』」→「……『卖诗』。」）
   */
  sentence: (/** @type {string} */ text) => (/[。！？…]$/.test(text) ? text : `${text}。`),
  byDate: '按拍摄时间',
  continued: '接上一页',
  dateUnknown: '时间未知',
  /** 首屏轮播（DESIGN 3.3）：读屏用的角色名、名字，每一张、每个圆点的名字，暂停 / 播放，用户自己切换时的播报 */
  carousel: '轮播',
  carouselLabel: '系列轮播：每张照片代表一个系列',
  slide: '幻灯片',
  slideOf: (/** @type {number} */ n, /** @type {number} */ total) => `第 ${n} 张，共 ${total} 张`,
  slideLabel: (/** @type {number} */ n, /** @type {number} */ total, /** @type {string} */ series) => `第 ${n} 张，共 ${total} 张：${series}`,
  enterSeries: (/** @type {string} */ series) => `进入系列：${series}`,
  choosePhoto: '切换照片',
  pauseSlideshow: '暂停自动播放',
  playSlideshow: '开始自动播放',
  /**
   * 没有标题时不写逗号和标题。系列名、标题是空的就不念那一段（英文页上没有英文的名字，DESIGN 第 8 节第 7 条），
   * 两个都空时连冒号也不写
   */
  slideLive: (/** @type {number} */ n, /** @type {number} */ total, /** @type {string} */ series, /** @type {string} */ title) => {
    const said = [series, title].filter(Boolean).join('，');
    return said ? `第 ${n} 张，共 ${total} 张：${said}` : `第 ${n} 张，共 ${total} 张`;
  },
  /** 首页系列卡片的箭头（读屏） */
  previousSeries: '往前看系列',
  nextSeries: '往后看系列',
  /** 翻页（DESIGN 3.12） */
  previousPage: '上一页',
  nextPage: '下一页',
  pageN: (/** @type {number} */ n) => `第 ${n} 页`,
  featuredPages: '精选翻页',
  allPhotosPages: '全部照片翻页',
  /** 照片 */
  fromSeries: (/** @type {string} */ title) => `来自 ${title}`,
  /**
   * 精选、全部照片的格子：补在说明最后、只给读屏的位置（DESIGN 3.4）。after：前面有看得到的字，要加逗号；没有时不加，英文首字母大写
   * @param {'series' | 'featured'} list 所在列表：主系列，或者精选（照片不在任何系列里） @param {number} n @param {boolean} after
   */
  cellPosition: (list, n, after) => `${after ? '，' : ''}${list === 'series' ? '系列' : '精选'}第 ${n} 张`,
  previousPhoto: '上一张',
  nextPhoto: '下一张',
  rotateForLarger: '横过手机，看得更大',
  /**
   * 单张大图（DESIGN 3.11、第 5 节）：对话框的名字、提示（电脑、手机）、读屏播报。
   * 播报里的标题由脚本补上：t 是「titleSep + 标题」，没有标题时是空的（不写冒号）。组件拿 "{n}" "{m}" "{t}" 调用，写成模板放在 HTML 上
   */
  photoViewer: '照片大图',
  /** 提示都分成两半写，各自不折行，放不下时在「·」后面折成两行（3.11）：电脑那句（r2 质检，横屏排法里会挤）、手机那句（M3 质检问题 2） */
  browseHintKeys: '← → 切换 ·',
  browseHintClick: '点任意处关闭',
  browseHintSwipe: '左右滑动切换 ·',
  browseHintTap: '点任意处关闭',
  titleSep: '：',
  photoOf: (/** @type {number | string} */ n, /** @type {number | string} */ m, t = '') => `第 ${n} 张，共 ${m} 张${t}`,
  /**
   * 单张大图页上没有标题的照片：h1（只给读屏）和标签页标题（DESIGN 3.11、第 5 节）。
   * 没有图片描述、也没有标题时，首屏轮播和分享卡片的替代文字也用这一句（DESIGN 3.18）
   */
  photoInList: (/** @type {string} */ list, /** @type {number} */ n) => `${list} 第 ${n} 张`,
  /**
   * photoInList 的列表名没有这种语言时用它：只给读屏、又标不了 lang 的替代文字里，不把退回的中文名放进去
   *（首图轮播的 alt、分享卡片的 image:alt，DESIGN 第 8 节第 7 条）。中文页不会退回，这一条用不到
   */
  thisSeries: '这个系列',
  photoOpened: (/** @type {number | string} */ n, /** @type {number | string} */ m, t = '') => `第 ${n} 张，共 ${m} 张${t}。按左右方向键切换，按 Esc 关闭。`,
  /** 手机上（提示显示「左右滑动切换」时）打开：不念方向键那句（3.11「打开」，M3 质检问题 2） */
  photoOpenedTouch: (/** @type {number | string} */ n, /** @type {number | string} */ m, t = '') => `第 ${n} 张，共 ${m} 张${t}。`,
  shutterUnit: ' 秒',
  formatDate: (/** @type {DateParts} */ d) => `${d.year} 年${d.month ? ` ${d.month} 月` : ''}${d.month && d.day ? ` ${d.day} 日` : ''}`,
  /** 语言按钮后面视觉隐藏的读屏说明，连前面的标点一起写 */
  switchToOther: '，切换到英文',
  /** 页脚 */
  backToTop: '回到顶部',
  /** 404 */
  notFoundTitle: '找不到这一页',
  notFoundMessage: '网址可能有误，或者这一页已经不在了。',
  goHome: '回到首页',
  notFoundHint: '也可以打开「目录」找找。',
  /** 标签页标题：「页面名 · 站名」，首页只写站名 */
  documentTitle: (/** @type {string} */ page, /** @type {string} */ site) => `${page} · ${site}`,
};

/** @typedef {typeof zh} UiStrings */

/** @type {UiStrings} */
const en = {
  contents: 'Contents',
  close: 'Close',
  series: 'Series',
  viewing: 'Viewing',
  allPhotos: 'All Photos',
  allSeries: 'All Series',
  aboutContact: 'About · Contact',
  otherSites: 'My other sites',
  home: 'Home',
  featured: 'Selected',
  about: 'About',
  contact: 'Contact',
  photo: 'Photo',
  photosRegion: 'Photos',
  back: 'Back',
  backTo: (pageName) => `Back to ${pageName}`,
  photoCount: (n) => (n === 1 ? '1 photo' : `${n} photos`),
  seriesCount: (n) => `${n} series`,
  seeAllSeries: (n) => `See all ${n} series`,
  moreSeries: (k) => `${k} more series not shown here`,
  pageOf: (n, total) => `Page ${n} of ${total}`,
  allSeriesLede: 'Every series, in one place.',
  allPhotosLede: 'Photos from every series together, newest first.',
  allSeriesDescription: (names) => `${names.length} series: ${names.join(', ')}.`,
  seriesDescription: (n) => (n === 1 ? '1 photo in this series.' : `${n} photos in this series.`),
  // 结尾是 . ! ? … 时不补，后面还可以跟一个右引号或右括号，直引号、弯引号一样（…"Poems." 不补；the Smiths' 要补）
  sentence: (text) => (/[.!?…]["'”’)\]]?$/.test(text) ? text : `${text}.`),
  byDate: 'By date taken',
  continued: 'continued',
  dateUnknown: 'Date unknown',
  carousel: 'carousel',
  carouselLabel: 'Series carousel: each photo stands for a series',
  slide: 'slide',
  slideOf: (n, total) => `${n} of ${total}`,
  slideLabel: (n, total, series) => `${n} of ${total}: ${series}`,
  enterSeries: (series) => `Open series: ${series}`,
  choosePhoto: 'Choose a photo',
  pauseSlideshow: 'Pause slideshow',
  playSlideshow: 'Play slideshow',
  slideLive: (n, total, series, title) => {
    const said = [series, title].filter(Boolean).join(', ');
    return said ? `${n} of ${total}: ${said}` : `${n} of ${total}`;
  },
  previousSeries: 'Show previous series',
  nextSeries: 'Show more series',
  previousPage: 'Previous',
  nextPage: 'Next',
  pageN: (n) => `Page ${n}`,
  featuredPages: 'Pages of Selected',
  allPhotosPages: 'Pages of All Photos',
  fromSeries: (title) => `From ${title}`,
  cellPosition: (list, n, after) => `${after ? ', photo' : 'Photo'} ${n} in ${list === 'series' ? 'the series' : 'Selected'}`,
  previousPhoto: 'Previous photo',
  nextPhoto: 'Next photo',
  rotateForLarger: 'Turn your phone sideways to see it larger',
  photoViewer: 'Photo viewer',
  browseHintKeys: '← → to browse ·',
  browseHintClick: 'Click anywhere to close',
  browseHintSwipe: 'Swipe to browse ·',
  browseHintTap: 'Tap anywhere to close',
  titleSep: ': ',
  photoOf: (n, m, t = '') => `Photo ${n} of ${m}${t}`,
  photoInList: (list, n) => `Photo ${n} in ${list}`,
  thisSeries: 'this series',
  photoOpened: (n, m, t = '') => `Photo ${n} of ${m}${t}. Use the left and right arrow keys to browse, and Escape to close.`,
  photoOpenedTouch: (n, m, t = '') => `Photo ${n} of ${m}${t}.`,
  shutterUnit: ' s',
  formatDate: (d) => (d.month ? `${d.day ? `${MONTHS[d.month - 1]} ${d.day}, ` : `${MONTHS[d.month - 1]} `}${d.year}` : String(d.year)),
  switchToOther: ', switch to Chinese',
  backToTop: 'Back to top',
  notFoundTitle: 'Page not found',
  notFoundMessage: 'The address may be wrong, or the page is no longer here.',
  goHome: 'Go to the home page',
  notFoundHint: 'Or open Contents to look around.',
  documentTitle: (page, site) => `${page} · ${site}`,
};

/** @type {Readonly<Record<Locale, UiStrings>>} */
export const UI = Object.freeze({ zh: Object.freeze(zh), en: Object.freeze(en) });
