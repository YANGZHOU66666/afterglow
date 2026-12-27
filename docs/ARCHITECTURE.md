# Afterglow 架构设计

> 设计稿 v3 · 2026-12-10 · 工程
> - v2 按组长「审查意见 1」改过，组长复查通过（每条意见改在哪里，见附录 D）；
> - v3 写入用户的 12 个决定（第 14 节），加了「切换语言时能不能不刷新整页」的评估（第 6.5 节）；
> - 之后用户看过第 8 版原型，定了切换语言剩下的 4 件事（第 14 节决定 13–16），文档已对照第 8 版（`design/m1/v8/`）和 DESIGN.md 核对。
> 依据：
> - 任务书 `docs/tasks/ARCH-design.md`（含补充 1：中英文切换；审查意见 1；补充 2：用户的决定和一项评估）
> - `docs/PLAN.md` v0.8、`docs/FEATURES.md` v0.2（F1–F14）、`docs/INTEGRATION.md` v1.1
> - 定稿原型 `design/m1/v6/`；`docs/DESIGN.md`（设计变量、组件、界面文字总表，第 9 节组长的决定）
> - main 上的 M0 代码（4a6b619）
>
> 附件：
> - `docs/architecture/types.d.ts`：类型和接口，只有声明，`tsc --strict` 0 错误
> - `schema/afterglow.example.json`：用 17 张样张写的中英双语示例配置（地基第 2 步从 `docs/architecture/` 搬到这里）
> - `schema/afterglow.schema.json`：配置文件的 JSON Schema，由 `npm run schema` 从 zod schema 生成（地基第 2 步起不再手放草稿）
>
> 这是设计，不是实现：现有脚本的行为没有改，也没有写页面代码。

---

## 一页纸总览

**一句话**：用户只管两样东西，`originals/` 里的照片和一个 JSON 配置文件。本机运行 `npm run sync`，把它们变成仓库里的「发布数据」：一份 `catalog.json`，加上去掉元数据的母版图。GitHub Actions 只用发布数据，给每种语言生成一套静态网页。浏览器里只有几段互不依赖的小脚本。

```
 本机（有原图）                        仓库 photos/                   GitHub Actions（没有原图）          浏览器
┌──────────────────────────┐  提交  ┌────────────────────┐  构建  ┌───────────────────────────┐  上线  ┌───────────────┐
│ originals/ 照片           │        │ catalog.json        │        │ site-data → views(语言) → │        │ 静态 HTML      │
│ originals/afterglow.json  │─sync─▶ │ 母版图 <id>.<指纹>.jpg │ ─────▶ │ 网址表 → 页面模板 → dist/  │ ─────▶ │ 中文 /afterglow/  │
│ 读配置 · 扫描 · 组装 ·     │        │（发布数据：本机和 CI  │        │ → verify-dist 检查         │        │ 英文 /afterglow/en/│
│ 处理图片 · 一次性发布      │        │  之间唯一的约定）     │        │                           │        │ + 行为脚本     │
└──────────────────────────┘        └────────────────────┘        └───────────────────────────┘        └───────────────┘
```

**六层，依赖只朝一个方向**（箭头表示「可以用」）：

```
页面层 pages/templates/components ─▶ 视图 views ─▶ 数据契约 model + 语言 i18n ─▶ 纯算法 core
同步流水线 scripts/lib ──────────────────────────▶ 数据契约 model + 语言 i18n ─▶ 纯算法 core
浏览器行为 client ────────────────────────────────────────────────────────────▶ 纯算法 core
```

`core` 不依赖任何东西：不读文件、不碰页面、不引用 Astro。所以构建时、浏览器里、sync 里用的是同一份代码。

**最重要的七个决定**

1. **配置 → 发布数据 → 网页，分成两段。**
   - 用户手改的配置文件和原图都不进仓库。
   - `sync` 在本机把配置校验好、和照片对上、补齐默认值，写成 `catalog.json`。构建只认 `catalog.json`。
   - 出错时，`sync` 什么都不写，构建直接失败。线上永远是上一个完整的版本。（第 1、4 节）
2. **每个字段只声明一次。** 字段的类型、默认值、范围、中文名、说明都写在 zod schema 里。校验、补默认值、JSON Schema（编辑器里的提示）、中文报错里的字段名，全部从这一处来。（第 4.3 节）
3. **语言只是一个参数。**
   - 网址、视图都接收「语言」参数。
   - 全站只有一个页面入口文件，按一张网址表生成两种语言的全部页面，每种页面的模板只写一次。
   - 界面文字两种语言放在一处，少一条单元测试就失败；CI 在构建前先跑 `npm test`。
   - 内容缺英文时退回中文，并标出实际语言。不含汉字的文字（人名、`Instagram`）两种语言通用。（第 6、7 节）
4. **每页一个网址，静态生成。** 精选、全部照片的翻页，单张大图，英文版的每一页，都有自己的网址，没有脚本也能看、能翻、能切换语言。翻页链接带锚点（`#featured`），打开后停在精选开头。分页规则写成纯函数，只写一次。（第 6、8 节）
5. **等高行在浏览器里排，但在第一次绘制之前排好。**
   - 屏幕宽度只有浏览器知道。构建时只给出宽高比，没有脚本时用 CSS 换行。
   - 有脚本时，每页一段内联脚本（等高行算法 + 量宽度 + 窗口变化），每个容器后面一行调用，在第一次绘制前排好，避免布局跳动（CLS）。（第 8.3 节）
6. **不用前端框架。** 7 个行为各是一个小文件，只认 HTML 上的 `data-` 属性，互相不引用。切换语言还是去另一个网址，但用浏览器的跨页过渡淡入，并停在原来看的那张照片（第 6.5 节）。（第 8 节）
7. **零个新依赖。**
   - 带位置的 JSON 解析器自己写：字段错误要指到值所在的行（zod 只给出路径），还要查重复的键，`JSON.parse` 都做不到。实验里约 80 行，和 `JSON.parse` 对照 3000 份随机 JSON 结果一致。
   - 校验用 Astro 自带的 zod。
   - 站点地图继续用 M0 已有的 `@astrojs/sitemap`，打开它的多语言选项即可。

**三个要求怎么检查**：第 0 节把它们写成了检查清单。依赖方向和「同一件事只写一次」由一个自动测试检查（`architecture.test.mjs`），不靠人记。

**已经定了的事**：第 14 节。用户的 16 项、组长的几项都定了，现在没有待定的问题。留到后面模块再处理的事记在 14.3「以后再定」。

**读的顺序**：总览 → 第 1 节（总图）→ 第 3 节（领域模型）→ 第 6 节（网址和语言）→ 附录 A（给用户看的配置文件）→ 第 14 节（决定）。其余各节按需查。

---

## 0. 三个要求，换成能检查的标准

### 0.1 检查清单

| 要求 | 标准 | 怎么检查 |
|---|---|---|
| **高内聚** | 每个模块的职责能用一句话说清 | 第 2 节模块清单，每个模块都有「一句话职责」，审查时说不清的就要拆 |
| | 同一件事只在一个地方实现 | 0.2 节的表：每条规则只有一个「负责的地方」；`architecture.test.mjs` 自动检查其中能查的几条 |
| | 改一个功能，只动一两个模块 | 第 9 节逐个走查 8 个扩展场景 |
| **低耦合** | 依赖只朝一个方向 | `architecture.test.mjs`：扫描每个文件的 `import`，按 0.3 节的规则表判断 |
| | 模块之间只通过写明的接口交流 | 接口都在 `types.d.ts`；跨层只传这些类型，由 `astro check` 检查 |
| | 页面不直接读文件和配置 | 只有 `src/data/site-data.js` 能读 `catalog.json` 和母版图（自动检查） |
| | 图片处理不知道页面长什么样 | `scripts/lib/photos/` 不能引用 `src/views`、`src/templates`、`src/components`、`src/pages`（自动检查）；页面要的尺寸档位在 `src/model/image-presets.js`，构建时才用 |
| | 视图不依赖 Astro | `createSite(catalog, …)` 是纯函数，视图测试直接用示例数据，图片用占位（第 2.4 节） |
| | 浏览器脚本之间只靠 `data-` 属性 | `src/client/*.js` 之间不能互相引用，只能引用 `src/core` 和 `src/client/lib`（自动检查）；要内联的文件不是行为，可以引用（`carousel.js` 和首页的内联调用共用 `carousel-dom.js`，6.5）；组件写的和脚本读的 `data-` 属性名两边核对（第 8.2 节，自动检查） |
| | 组件不知道当前是哪种语言 | 组件不引用 `src/i18n`，文字都从 props 进来（自动检查） |
| **高可扩展** | 常见的变化只改配置，或者只加模块 | 第 9 节：8 个场景里，4 个只改配置，2 个是加文件、外加改几处登记，1 个只改一个文件，再加一种语言只改 2 个文件和语言按钮 |

### 0.2 「同一件事只写一次」：每条规则由谁负责

| 规则 | 只写在这里 | 谁会用 |
|---|---|---|
| `/afterglow` 前缀、域名 | `site.config.mjs` | `astro.config.mjs`、`core/routes`、`verify-dist` |
| 每种页面的网址长什么样（含语言前缀）；用到哪些顶层网址段（`TOP_SEGMENTS`）、静态文件夹（`ASSET_DIRS`）、网站图标的文件（`SITE_ICONS`） | `src/core/routes.js` | 视图、网址表、`verify-dist`、保留名单、`SiteIcons.astro`、架构测试 |
| 系列 id 不能用的名字 | 不手写：`src/model/reserved.js` 把 `TOP_SEGMENTS`、`ASSET_DIRS`、所有语言代码合起来 | 配置校验 |
| 翻页链接的锚点名（`featured`、`by-date`） | `src/views/pager.js` | 首页、全部照片的视图；组件拿它当那一块的 `id` |
| 切换语言时认「同一块」的 key（`p:<照片 id>`、`s:<系列 id>`、块名） | `src/views/keys.js`（`keyOf`） | 视图、组件写 `data-key`；`CarryRuntime` 只按 key 找，不认识它的写法（6.5） |
| 支持哪些语言；每种语言的 `lang` 标记、网址前缀、分享卡片语言 | `src/i18n/locales.js` | 网址、视图、配置 schema（文字能写哪几种语言、哪些系列 id 被占用）、`astro.config.mjs`（站点地图） |
| 界面上的固定文字（两种语言）、日期的显示格式 | `src/i18n/ui.js` | 视图（交给组件）、浏览器脚本经由 HTML 拿到 |
| 什么算缺英文（不含汉字的文字两种语言通用） | `src/model/localized.js` 的 `toLocalized` | 组装（缺英文清单）、发布数据 |
| 内容缺英文时怎么退回 | `src/views/text.js` | 所有视图 |
| 文件名怎么变成照片 id | `src/core/ids.js` | 扫描、配置校验、组装 |
| 拍摄时间的写法、是否真实存在、排先后用哪个时间 | `src/core/dates.js` | 配置校验、全部照片的年份和顺序 |
| 每页几张；最后一页不到三分之一并入前一页 | `src/core/paginate.js` 的 `mergeShortTail` | 精选、全部照片（按年份分页最后也调用它） |
| 等高行怎么换行 | `src/core/justify.js` | 页面里内联的等高行脚本（第一次排版和窗口变化都用它，只下发一次） |
| 配置里每个字段：类型、默认值、范围、中文名、说明 | `scripts/lib/config/config-schema.js`（显示设置和文字的形状在 `src/model/`） | 校验、默认值、JSON Schema、中文报错 |
| `catalog.json` 的格式 | `src/model/catalog-schema.js` | sync 写之前检查，构建读之后检查 |
| 主系列怎么定 | `scripts/lib/catalog/plan-catalog.js` | — |
| 照片格子读屏怎么念：`alt` 只放替代文字、说明里的字、最后只给读屏的「，系列第 N 张」（DESIGN 3.4） | `src/views/cells.js` 的 `cellAlt`、`cellCaption` | — |
| 照片的所在列表（主系列；没有时是精选）：「来自 X」、单张大图页的上一张下一张、格子最后补的「系列第 N 张 / 精选第 N 张」 | `src/views/cells.js` 的 `photoContext` | 格子、单张大图页 |
| 每种用途的图片尺寸和格式；每页前几张不懒加载 | `src/model/image-presets.js`（`IMAGE_PRESETS`、`EAGER_COUNT`） | 视图（写好每张图的 `loading`）、`Photo` 组件、分享卡片、体积预算检查 |
| 颜色、字号、间距、断点 | `src/styles/tokens.css`（从 `docs/DESIGN.md` 抄过来） | 所有组件的样式；脚本要用断点时读 CSS 变量 |
| `data-` 属性的名字 | 组件和脚本里直接写；`architecture.test.mjs` 核对两边一致 | — |
| 哪种页面用哪个模板 | `src/pages/[...path].astro` 里的一张登记表 | — |
| 中文报错的格式（文件、行、列） | `scripts/lib/problems.js` | sync、release、配置检查 |

### 0.3 依赖规则（`architecture.test.mjs` 按这张表检查）

| 这里的文件 | 可以引用 | 不能引用 |
|---|---|---|
| `src/core/` | 同目录 | 其他一切，包括 `node:*`、`astro*`、`window`/`document` |
| `src/i18n/` | 同目录 | 其他一切 |
| `src/model/` | `src/core`、`src/i18n/locales.js`、`astro/zod` | 文件读写、视图、页面 |
| `src/views/` | `src/core`、`src/model`、`src/i18n` | `astro:*`、`node:*`、`src/data`、组件 |
| `src/data/site-data.js` | `src/model`（检查格式）、`src/views/site.js`（`createSite`）、`site.config.mjs`、Vite 的 `import.meta.glob` | 其他视图、组件 |
| `src/pages/` | `src/data`、`src/views`、`src/templates`、`src/layouts` | 直接读 `catalog.json`、自己拼网址 |
| `src/templates/`、`src/layouts/`、`src/components/` | `src/model`（只用类型和图片档位）、`src/components`、`src/client`（写在 `<script>` 里）；组件另外可以用 `src/core`（`inline-script`）、`src/build`（`InlineScript.astro` 压缩内联脚本，`HeadMeta.astro` 算分享图的网址） | `src/data`、`src/views`、`src/i18n`（数据和文字都从 props 进来） |
| `src/build/`（M5） | `vite`（astro 自带的，不另装）、`sharp`、`node:` 模块、`src/model`（图片档位、母版图文件夹）、`src/styles`（底色 `--bg`） | 其他一切。只在构建时运行（组件的 frontmatter 里、`astro.config.mjs` 的集成），不进浏览器 |
| `src/client/*.js` | `src/core`、`src/client/lib` | 其他 `src/client/*.js`、`src/model`、`src/views`、`src/i18n` |
| `scripts/lib/` | `src/core`、`src/model`、`src/i18n/locales.js`、`node:*`、sharp、exifr | `src/views`、`src/templates`、`src/components`、`src/pages`、`src/client` |

另外还检查：
- `'/afterglow'` 这个字符串只出现在 `site.config.mjs`；
- 颜色值（`#xxx`、`rgb(`）只出现在 `tokens.css`；
- 要内联进页面的文件（等高行的 `src/core/justify.js`、`src/client/rows-runtime.js`，切换语言的 `src/client/carry-runtime.js`，M4 起首页的 `src/client/carousel-dom.js`：轮播第几张、暂停按钮、顶栏透明、卡片滑到哪里）没有 `import`，顶层只有 `export function`，剥掉 `export` 后能直接运行（第 8.3、6.5 节）；
- 组件写的 `data-` 属性名和脚本读的一致（第 8.2 节）；
- `routes` 生成的每个网址，第一段都在 `TOP_SEGMENTS` 里或者是系列 id；`public/` 的顶层文件夹、Astro 的 `build.assets` 都在 `ASSET_DIRS` 里（第 3.2 节）。

---

## 1. 总图：从原图到网页

### 1.1 数据流

```mermaid
flowchart LR
  subgraph local["本机 · npm run sync（或 release）"]
    O["originals/ 照片"] --> SCAN["扫描<br>scanOriginals"]
    C["originals/afterglow.json"] --> READ["读配置<br>readConfig"]
    SCAN --> PLAN["组装<br>planCatalog"]
    READ --> PLAN
    PLAN --> IMG["处理图片<br>processImages"]
    IMG --> PUB["发布<br>publish"]
  end
  PUB -- "catalog.json + 母版图<br>（release 提交、推送）" --> REPO[("仓库 photos/")]
  subgraph ci["GitHub Actions · npm test → astro build"]
    REPO --> TEST["npm test<br>单元测试、界面文字、架构检查"]
    TEST --> DATA["读发布数据<br>site-data → createSite"]
    DATA --> VIEWS["视图 views<br>每种语言算一遍"]
    VIEWS --> TABLE["网址表<br>allPages"]
    TABLE --> PAGES["页面入口 [...path]<br>→ 模板 → 组件"]
    PAGES --> DIST["dist/"]
    DIST --> VERIFY["检查<br>verify-dist"]
  end
  VERIFY --> LIVE["线上 /afterglow/ 和 /afterglow/en/"]
  LIVE --> CLIENT["浏览器行为<br>client/*"]
```

前一步有 `error` 就停，后面的都不做：

| 哪一步出错 | 结果 |
|---|---|
| 读配置、扫描、组装 | `sync` 打印中文问题清单，退出码 1，仓库里什么都没动 |
| 处理图片 | 同上。新母版图只写进暂存区 `.cache/stage/` |
| 发布 | 分三步：① 写新母版图，文件名带内容指纹，不覆盖旧的；② 一次性替换 `catalog.json`，先写临时文件再改名；③ 删掉不再用的旧母版图。①、② 之间中断时，`catalog.json` 还是旧的，旧母版图也都在，仓库里永远是一个完整的版本 |
| `release` | 同步、构建、检查任何一步失败就停，不提交、不推送（M0 已经这样） |
| 同时跑了两个 | `sync`、`release` 开始时在 `.cache/update.lock` 记下进程号；第二个进来说「已经在更新了，请等上一个窗口跑完」，什么都不动，退出码 4（`BUSY_EXIT`）：「更新网站.command」看到它只说「等上一个窗口跑完，再双击一次这个文件」，不说「照着改好」（M1 质检问题 7）。记的进程已经不在（上次被强制关掉）或者锁超过 12 小时，就清掉重拿。`release` 启动的 `sync` 用 `release` 的锁 |
| 意外的错误（程序的问题） | 各命令最外层接住：先用中文说「出了意外的错误」，请用户把下面的「技术信息」整段发给帮他维护网站的人（比如贴给 Claude），技术细节放在后面。退出码 1 |
| 构建前（CI） | 先跑 `npm test`：界面文字两种语言齐不齐、架构规则、各层单元测试。不过就停，不构建、不部署 |
| 构建（CI） | `site-data` 用 `catalog-schema` 检查发布数据。不对就抛出中文错误，构建失败，部署那一步不会运行，线上还是上一个版本 |
| `verify-dist` | 发现坏链、前缀不对、语言标记不对、图片带元数据、超出体积预算时失败，不部署 |

所以**不会发布半个网站**：要么整个新版本上线，要么什么都不变。

### 1.2 分层

| 层 | 目录 | 职责 | 输入 → 输出 | 可以依赖 |
|---|---|---|---|---|
| L0 纯算法 | `src/core/` | 分页、等高行、拍摄时间、id 规则、网址 | 数据 → 数据 | 无 |
| L1 数据契约和语言 | `src/model/`、`src/i18n/` | `catalog.json` 的格式、显示设置、图片档位、类型；支持的语言、界面文字 | — | L0 |
| L2 同步流水线 | `scripts/lib/` + `scripts/*.mjs` | 原图 + 配置 → 发布数据 | 文件 → 文件 | L0、L1 |
| L3 视图 | `src/views/` | 发布数据 → 索引（`createSite`）；索引 + 语言 → 每种页面要的数据；全站网址表 | `Catalog` → `Site`；`Site`、语言 → `XxxView` | L0、L1 |
| L4 页面 | `src/data/`、`src/pages/`、`src/templates/`、`src/layouts/`、`src/components/` | 视图 → HTML | `XxxView` → HTML | L0、L1、L3 |
| L5 浏览器行为 | `src/client/` | 页面上的交互 | HTML 上的 `data-` 属性 → 交互 | L0 |

每一层解决的具体问题：
- **L0** 让同一条规则只写一次，而且三处都能用：等高行在浏览器里算，分页在构建时算，日期规则 sync 校验时用。
- **L1** 是本机和 CI 之间唯一的约定。原图不进仓库，CI 只能看到发布数据，两边必须按同一个格式写和读。支持哪些语言也是两边共用的约定。
- **L2** 把「用户写错了」挡在本机：报错能指到配置文件的第几行，而 CI 里已经看不到配置文件了。
- **L3** 把「页面要什么数据」从 Astro 里拿出来，做成纯函数，不用构建就能测。例如「目录列前 8 个、第 9 个起出现『查看全部』」「缺英文时退回中文并标出 `lang`」。
- **L4** 只管长什么样。
- **L5** 只管交互，没有脚本时页面照样能用。

---

## 2. 模块清单

记号：
- **职责**：一句话；
- **接口**：见 `types.d.ts` 里同名的声明；
- **不能知道**：这个模块必须保持无知的东西。

### 2.1 L0 纯算法 `src/core/`

| 模块 | 职责 | 公开接口 | 依赖 | 不能知道 | 怎么测 |
|---|---|---|---|---|---|
| `ids.js` | 文件名 → 照片 id；系列 id 的格式 | `photoIdFromFilename`、`SLUG_RE` | 无 | 文件在哪、配置长什么样 | 单元测试：中文文件名、大写、空格、HEIC |
| `dates.js` | 拍摄时间的校验、规范化、拆出年月日；排先后用哪个时间 | `parsePhotoDate`、`photoSortTime` | 无 | 配置字段名、显示成什么样 | 单元测试：闰年、月底、不存在的日期（沿用 M0 问题 18 的用例）；粗细不同的时间比先后 |
| `paginate.js` | 分页规则 | `pageSizes`、`mergeShortTail`、`paginateByYear` | 无 | 照片、页面 | 单元测试 + 性质测试：总数不变、顺序不变、除最后一页外每页正好 N 张、最后一页 ≥ N/3、一年不被切出一小截 |
| `justify.js` | 等高行的换行（动态规划，算法参考原型 v6） | `justifyRows` | 无。**不能有 import，顶层只有 `export function`**：构建时剥掉 `export` 内联进页面（8.3） | DOM、屏幕 | 单元测试：每行高度在 0.7–1.45 倍之间、顺序不变、全景照片、只有 1 张 |
| `routes.js` | 所有网址，含语言前缀；网站占用的顶层网址段和静态文件夹；网站图标的文件和 `<link>` 写法 | `createRoutes(basePath, locale, pathPrefix)`、`toPathParam`、`localeOfPath`、`TOP_SEGMENTS`、`ASSET_DIRS`、`SITE_ICONS` | 无（语言前缀由调用方传入） | 前缀写死成什么 | 单元测试：都以前缀开头、都以 `/` 结尾、第 1 页没有 `/1/`、中英一一对应、第一段都在 `TOP_SEGMENTS` 里 |

### 2.2 L1 数据契约和语言 `src/model/`、`src/i18n/`

| 模块 | 职责 | 公开接口 | 依赖 | 不能知道 | 怎么测 |
|---|---|---|---|---|---|
| `model/types.d.ts` | 跨层传递的类型 | 见附件 | — | — | `astro check` |
| `model/settings.js` | 显示设置（每页几张等）的 schema，配置和发布数据共用 | `DisplaySettingsSchema` | `astro/zod` | — | 默认值、范围 |
| `model/localized.js` | 「可以写两种语言的文字」的形状：配置里怎么写、发布数据里怎么存；什么算缺英文（不含汉字的两种语言通用） | `ConfigText`、`ConfigLine`、`toLocalized` | `i18n/locales`、zod | 页面 | 三种写法都能读；只写中文、写全两种；`"Instagram"`、人名不算缺英文 |
| `model/reserved.js` | 系列 id 不能用的名字：由网址、静态文件夹、语言合起来，不手写 | `RESERVED_SERIES_IDS` | `core/routes`、`i18n/locales` | — | 架构测试：`public/` 的顶层文件夹、`build.assets` 都在名单里 |
| `model/photo-text.js` | 照片的文字字段（标题、说明、图片描述……），配置和发布数据共用 | `PhotoTextFields` | `localized` | 页面 | 随 `config-schema`、`catalog-schema` 一起测 |
| `model/catalog-schema.js` | `catalog.json` 的格式和检查（含引用一致性） | `CatalogSchema`、`parseCatalog(json)` | L0、zod | 原图、配置文件 | 用示例配置生成的发布数据做正反例 |
| `model/image-presets.js` | 每种用途的图片尺寸、格式、`sizes`；每页最先看到的那一块有几张不懒加载 | `IMAGE_PRESETS`、`EAGER_COUNT` | 无 | 图片怎么生成 | 体积预算测试（第 5.3 节） |
| `i18n/locales.js` | 支持哪些语言，每种语言的 `lang` 标记、网址前缀、分享卡片语言、按钮上的名字 | `LOCALES`、`DEFAULT_LOCALE` | 无 | — | — |
| `i18n/ui.js` | 两种语言的界面文字（含日期格式、单复数），键表按 DESIGN.md 第 5 节「界面固定文字总表」 | `UI` | 无 | 页面、组件 | 单元测试（只在这里查，CI 构建前跑）：两种语言的键完全一样、没有空字符串、函数都返回文字 |

### 2.3 L2 同步流水线 `scripts/`

| 模块 | 职责 | 公开接口 | 依赖 | 不能知道 | 怎么测 |
|---|---|---|---|---|---|
| `lib/problems.js` | 问题的格式：中文、文件、行、列；按级别分组打印 | `Problem`、`formatProblems` | 无 | 是谁报的 | 快照测试 |
| `lib/config/json-position.js` | 带位置的 JSON 解析：记下每个值的行列号、中文语法提示、重复的键；跳过文件开头的 BOM | `parseJson(text)` | 无 | 配置的字段 | 和 `JSON.parse` 对照随机 JSON；每种语法错一个用例；有 BOM 和没 BOM 的行列号一样 |
| `lib/config/config-schema.js` | 配置文件每个字段的声明（唯一一处） | `ConfigSchema`、`CONFIG_VERSION` | L1、zod | 照片文件 | 示例配置通过；每种字段错误一个用例 |
| `lib/config/explain.js` | zod 的问题 → 中文提示（字段中文名取自 schema） | `explainIssue` | zod | — | 每种问题一个快照 |
| `lib/config/read-config.js` | 读配置：文件 → 带位置解析 → 校验（版本不是 1 就报错，不做升级） | `readConfig(file)` | 上面三个 | 照片 | 坏文件用例 |
| `lib/photos/scan.js` | 找出 `originals/` 里的照片，算 id，查重名和不支持的格式 | `scanOriginals(dir)` | L0 `ids`、`heic` | 配置、系列 | 临时目录用例（沿用 M0 的扩展名、HEIC、视频、RAW 用例） |
| `lib/photos/pipeline.js` | 一张原图 → 母版图 + 占位图 + 平均色；去掉全部元数据；检查疑似损坏 | `renderMaster` | sharp | 页面、尺寸档位、语言 | 沿用 M0 测试 |
| `lib/photos/exif.js` | 从原图读白名单里的拍摄参数和时间 | `extractExif` | exifr | — | 沿用 M0 |
| `lib/photos/heic.js`、`photo-errors.js` | HEIC 转换；图片错误的中文说明 | 不变 | — | — | 沿用 M0 |
| `lib/photos/cache.js` | 原图指纹缓存（大小 + 修改时间没变就不重算） | `hashWithCache` | `node:*` | — | 临时目录 |
| `lib/catalog/plan-catalog.js` | 配置 + 照片文件 → 要发布什么：查引用、算主系列、补轮播、找没用上的照片、认出改名、统一文字形状、列出缺英文的地方 | `planCatalog` | L0、L1 | 图片内容、页面 | 纯函数，用例最多（第 12 节） |
| `lib/catalog/process.js` | 只处理新增、改过的照片，其余沿用上次的结果 | `processImages` | `pipeline`、`cache` | 配置的写法 | 计数：第二次同步 0 张重新处理 |
| `lib/catalog/diff.js` | 和上次比：增、删、改、文字变化，用于汇总和提交说明。比文字时不看对象里字段的先后（`sortKeys`；读出来的和新算出来的先后可能不同，M5 质检 C 轮），数组的先后照旧算 | `diffCatalog`、`sortKeys` | 无 | — | 沿用 M0 `gallery-diff` 的用例；M5 加字段先后、数组先后、写全每种字段的样例倒过来比（用固定样例，不读仓库里的 `catalog.json`：测试不能跟着用户的内容变，M5 质检 D 轮） |
| `lib/commit-message.js` | `release` 的提交说明：拿上一次提交里的 `catalog.json` 和这次的用 `diffCatalog` 比，说法和 `sync` 的汇总一致（新增、更新、删除几张，文字或排序有没有改动）。不数 git 里的文件：换了图在 git 看来是加一个、删一个（M5 质检 D 轮） | `commitMessage` | `diff` | — | 不改、改字、改顺序、加、删、换图、处理参数变了、几样一起、第一次发布；`release` 端到端测试加换图 |
| `lib/publish.js` | 一次性发布：写母版图 → 替换 `catalog.json` → 清理旧图；删除保险 | `publish` | `node:fs` | 配置 | 在中途模拟失败，检查仓库仍然完整 |
| `lib/cli-options.js`、`preflight.js` | 命令行参数、开工前检查 | 不变 | — | — | 沿用 M0 |
| `lib/lock.js` | 同时只能跑一个 `sync` / `release`：`.cache/update.lock` 记进程号，进程不在了的锁清掉 | `holdLock`、`acquireLock` | `node:fs` | 配置、照片 | 临时目录：锁住、清旧锁、`release` 带的 `sync` 不拦 |
| `lib/confirm-delete.js` | 双击「更新网站」时删除保险怎么问：列出要删的照片，输入 y 才继续 | `deletePrompt`、`askYes` | `node:readline` | — | 假输入：只有 y、yes 算同意 |
| `lib/crash.js` | 命令最外层的错误：意外的错误先说中文，技术信息放后面；故意停下的（`Halt`）原样显示 | `describeFailure`、`Halt` | 无 | — | 快照；命令行端到端 |
| `sync.mjs` | 命令：把上面几步串起来，打印结果 | CLI | 上面全部 | — | 端到端（临时目录） |
| `release.mjs` | 命令：同步 → 构建 → 检查 → 提交 → 推送；提交说明用 `commit-message` | CLI | `sync`、`commit-message`、git | 配置的写法 | 沿用 M0 的端到端测试。临时仓库只复制代码，不复制仓库里的 `catalog.json` 和母版图，「上次发布」用 8 张样例照片：用户网站上有几张、是什么照片都不影响测试（少于 5 张时删除保险不拦，原来的测试就对不上，M5 质检 E 轮） |
| `config-check.mjs`（新） | 命令：只检查配置和照片对不对得上、哪里缺英文、`$schema` 找不找得到，不处理图片，几秒出结果 | CLI | `readConfig`、`scan`、`planCatalog` | — | 端到端 |
| `schema.mjs`（新） | 命令：由 zod schema 生成 `schema/afterglow.schema.json` | CLI | `config-schema` | — | 生成结果和仓库里的一致（忘了重新生成就失败） |
| `verify-dist.mjs` | 构建结果检查（第 12 节） | CLI | L0 `routes`、L1 | 原图 | 沿用 + 新用例 |
| `lib/verify/languages.js` | 只看 `dist/` 里的网页查语言：`hreflang` 目标存在、指回来；中英页按网址规则一一对应；语言按钮去对应的那一页 | `checkLanguagePairs` | L1 `LOCALES` | 视图 | 手写的页面：对的、指错的、缺页、多语言 |

### 2.4 L3 视图 `src/views/`

全部是纯函数，形如 `(site, locale) → XxxView`。它们不引用 Astro，可以直接用 `node --test` 测。

| 模块 | 职责 | 接口 |
|---|---|---|
| `site.js` | 发布数据 → 查找用的索引：照片、系列、照片在哪些系列里、母版图对应的图片对象、每种语言的网址。纯函数 | `createSite(catalog, { basePath, resolveImage })`。M2 的 `resolveImageUrl`、`imageUrl(id)`（母版图文件的网址）M3 去掉了：格子改去单张大图页，母版图不再进 `dist/`（5.3） |
| `text.js` | 从 `{ zh, en? }` 里取当前语言的文字；缺了就退回中文，并标出实际语言 | `pickText(localized, locale) → TextView` |
| `cells.js` | 照片 → 一张图片、等高行的一格（替代文字、「来自 X」、懒不懒加载、**点了去哪**、悬停说明和只给读屏的那一段）；大图上的文字（标题、拍摄年月、说明、拍摄参数两行）；照片的所在列表；列表里的位置「03 / 07」；首图的 alt | `photoCell(site, locale, id, { place })`、`photoText`、`photoShot`、`photoDate`、`cellAlt`、`cellCaption`、`heroAlt`、`photoContext(site, id)`、`listPosition(n, total)` |
| `pager.js` | 翻页条：每页的网址带上这一块的锚点；锚点名只在这里写 | `pagerView(hrefs, current, anchor)` |
| `keys.js` | 切换语言时认「同一块」的 key，两种语言一样（6.5） | `keyOf` |
| `chrome.js` | 顶栏、目录、页脚：列前 X 个系列、「查看全部 N 个」、「正在看」、其他站入口、当前语言的界面文字；「目录」「关闭」按钮的文字槽（所有语言的词） | `Views.chrome` |
| `home.js` | 首图轮播（精选的每一页都有）、精选分页、首页系列卡片 | `Views.homePages` |
| `series.js` | 系列页 | `Views.seriesPages` |
| `photo.js` | 单张大图页：在所在列表（主系列；没有时是精选）里的位置、上一张、下一张；大图上的文字和 `cells.js` 的 `photoText` 是同一份 | `Views.photoPages`（`photoPage(site, locale, id)`） |
| `all-photos.js` | 全部照片：排序、按年份分段、分页 | `Views.allPhotosPages` |
| `all-series.js`、`about.js`、`not-found.js` | 全部系列、关于、404（两种语言都在一页，每种语言带自己的顶栏、目录、页脚） | `Views.allSeries`、`Views.about`、`Views.notFound` |
| `meta.js` | 每页的标题、描述、分享图、规范网址、另一种语言的同一页、「返回」的名字和去处 | 被上面各个视图调用 |
| `pages.js` | 全站网址表：所有语言 × 所有页面，每一项是「网址参数 + 视图 + 顶栏目录数据」 | `Views.allPages` |

- **依赖**：L0、L1。
- **不能知道**：Astro、文件、屏幕宽度。
- **测试**：示例配置（17 张，中英双语、故意缺几处英文）组装出 `Catalog`，再 `createSite(catalog, { basePath: '/afterglow', resolveImage: () => 占位 })` 做夹具，检查每种视图在两种语言下的结果。不用构建，也不用 Astro。

### 2.5 L4 页面

| 模块 | 职责 | 备注 |
|---|---|---|
| `src/data/site-data.js` | **唯一**读 `catalog.json` 和母版图的地方：用 `catalog-schema` 检查格式，用 `import.meta.glob` 找到母版图，再调用 `createSite`。只做这几件事，约 20 行；不检查界面文字（那是单元测试的事） | 用 JSON import 和 `import.meta.glob`（实验已验证）；不再用 content collections。视图把图片对象原样放进 `PictureView.image`，所以组件不用自己找图 |
| `src/pages/[...path].astro` | **全站唯一的页面入口**：`getStaticPaths` 直接用网址表 `allPages`，按页面种类交给对应的模板 | 约 20 行，见 7.1 节 |
| `src/pages/404.astro` | 404（两种语言都在一页），用 `views.notFound(site)` | GitHub Pages 只认一个 404.html |
| `src/templates/*Page.astro` | 每种页面一个模板：拿到视图，摆放组件 | 不取数据 |
| `src/layouts/Base.astro` | `<html>` 外壳：`lang`、head（标题、描述、分享卡片、`hreflang`、字体、tokens）、顶栏、目录、页脚、`data-page-name`；页脚后面的 `dialog` 插槽放大图的外壳（M3） | head 里每页一样的那几条在 `HeadMeta.astro`，单张大图页没有顶栏、页脚，直接用它（M3） |
| `src/components/*.astro` | 只接收 props，不取数据、不挑语言（清单见第 7 节） | — |
| `src/build/share-image.js`（M5 F8） | 分享卡片的图怎么做：`shareLayout`（裁满还是放进底色）、`renderShareImage`（sharp 由调用的人交进来）、`shareImageName`、`shareRecipeHash`（做法的指纹） | `HeadMeta.astro` 用它算网址（源码由 `?raw` 读进来算指纹），`share-images.js` 用它出图，`verify-dist` 用它对照，第 5.3 节 |
| `src/build/share-images.js`（M5 F8） | Astro 的集成：`astro:build:done` 时给母版图文件夹里每张照片出一张分享图，放进 `dist/_astro/`，有缓存就用缓存 | `astro.config.mjs` 用，第 5.3 节 |
| `src/build/minify-script.js`（M5） | 内联脚本构建时压缩：`minifyScript`（Vite 自带的 `minifySync`，也就是 rolldown 的 oxc 压缩器，和压缩打包脚本的是同一个）、`namesIn`（调用里写到的名字不改） | 只有 `InlineScript.astro` 用，第 7.3 节 |
| `src/styles/tokens.css`、`global.css` | 设计变量、基础样式 | 第 7.4 节 |

### 2.6 L5 浏览器行为 `src/client/`

清单和 `data-` 约定见第 8 节。规则：
- 每个文件只认自己的 `data-` 属性；
- 可以引用 `src/core` 和 `src/client/lib`（`modal.js`、`page-memory.js`；M3 加了 `swipe.js`、`fit-caption.js`、`lightbox-text.js`，见 8.2）；
- 不能引用别的行为；
- 等高行不是打包的行为，而是每页一段内联脚本（`client/rows-runtime.js` + `core/justify.js`，第 8.3 节）；切换语言到达时的恢复也是内联的（`client/carry-runtime.js`，第 6.5 节）；
- 不写任何界面文字：要显示的文字由组件按页面的语言写在 HTML 上。

---

## 3. 领域模型

### 3.1 实体

| 实体 | 是什么 | 主要字段 | 从哪来 |
|---|---|---|---|
| **照片** Photo | `originals/` 里的一个图片文件 | id、宽高、占位图、平均色、标题、说明、图片描述、拍摄时间、拍摄参数、主系列 | 文件 + 配置 `photos` + 原图里的 EXIF 白名单 |
| **系列** Series | 一组有顺序的照片 | id、名称、介绍、封面、照片 id 列表 | 配置 `series` |
| **站点设置** | 全站的文字和参数 | 站名、语言、首页文字、首页轮播 / 精选 / 系列、显示设置、关于、其他站 | 配置 `site`、`home`、`settings`、`about`、`links` |

- **照片和系列是多对多**：一张照片可以在几个系列里，也可以不在任何系列里、只在精选里。
- **关系只记在系列那一边**（`series[].photos`），因为系列内的顺序要由那个列表决定。
- **所有给人看的文字**（名称、介绍、标题、说明、图片描述、关于、链接名）都可以有中英两份，**中文必有，英文可缺**。id、文件名、日期、拍摄参数和语言无关。

### 3.2 id 怎么定

**照片 id = 文件名规范化**，沿用 M0 的 `photoIdFromFilename`：
- 去掉扩展名，转小写，不是英文字母或数字的字符换成 `-`。例如 `01-sf-golden-gate-pink-dusk.jpg` → `01-sf-golden-gate-pink-dusk`，`DSC_1234.JPG` → `dsc-1234`。
- 文件名里没有英文和数字时（`金门大桥.jpg`），用文件名算一个固定的短码 `p-1a2b3c4d`。
- **配置里引用照片时，先用同一个函数规范化再查**。用户写 `01-sf-golden-gate-pink-dusk`、`01-sf-golden-gate-pink-dusk.jpg`，或者直接从访达粘贴文件名，都能对上。
- 照片在 `originals/` 下的**哪个文件夹里没有关系**，所以照片 id 在全站必须唯一。`a.jpg` 和 `a.png`、`A.jpg` 和 `a.jpg` 会报重名（沿用 M0 的 `describeIdClash`）。

**系列 id 由用户在配置里写**：
- 只能用英文小写字母、数字、连字符，例如 `bay-area-dusk`。
- 它会出现在网址里，中英两种语言共用。
- 不能用网站自己占用的名字。**名单不手写**，由 `src/model/reserved.js` 把三样合起来：
  - `routes.js` 用到的顶层网址段 `TOP_SEGMENTS`，现在是 `p`、`page`、`all`、`series`、`about`；
  - 构建输出和 `public/` 的顶层文件夹 `ASSET_DIRS`，现在是 `_astro`、`fonts`；
  - 所有语言代码，现在是 `zh`、`en`。
- 以后加一种页面、加一个静态文件夹、加一种语言，名单自动跟上。漏了的话架构测试会报：`routes` 生成的网址第一段不在 `TOP_SEGMENTS` 里，或者 `public/` 下多了一个不在 `ASSET_DIRS` 里的文件夹。
- `public/` 顶层还有网站图标的三个文件（`SITE_ICONS`，DESIGN 3.17）。文件名带点，系列 id 只能用小写字母、数字、连字符，不会重名，所以不进保留名单。架构测试检查 `public/` 顶层只有这三个文件。

### 3.3 文件改名、换图

| 用户做了什么 | sync 怎么认出来 | 结果 |
|---|---|---|
| **换图**：文件名不变，内容换了 | 内容指纹变了 | 重新处理，母版图换新指纹的文件名，旧的在发布后删掉。网址不变 |
| **改名** | 旧 id 不见了，又多了一个**内容指纹一样**的新文件 | 配置里还写着旧名字，所以报 error，提示精确到行：「照片 `01-a` 不见了，但多了一张内容完全一样的 `01-b.jpg`，像是改了名。请把配置里的 `01-a` 改成 `01-b`（第 12、40、88 行）」 |
| **删掉一张照片** | 配置里还引用着它时报 error，指出每一处引用；没被引用的照片本来就没发布，什么都不用做 | — |
| **删掉很多**（发布的照片少了 5 张以上，并且少了原来的一半以上） | 和上次的 `catalog.json` 比 | 沿用 M0 的删除保险：命令行要加 `--allow-delete`；双击「更新网站」时在窗口里列出要删哪几张，问「确定吗？」，输入 y 回车才继续；否则什么都不改，只说一句「✗ 没有删除，这次什么都没改，也没有发布。」（不算出错，但退出码是 3，`release` 和 `.command` 认出它就不再接别的话） |
| **上次的 `catalog.json` 读不出来**（git 冲突标记、只写了一半、格式版本不对） | 读上次的 `catalog.json` 时 | 算不出会删掉哪些，整次停下，一张都不删，说明可以用 git 恢复它，或者确认后加 `--allow-delete`（双击时同样在窗口里问）。确认继续时没法和上次比（每张都会算成「新增」），结尾不报新增多少张，说「上次的发布记录读不出来，没法和上次比，这次按配置重新写了一份」（M1 质检问题 7）。`config:check` 只提醒 |

改名会让这张照片的网址变掉，旧链接会 404。v1 先接受。以后需要时，可以在配置里加一个 `redirects` 表，再在构建时生成跳转页（做法同第 9 节场景 4），现在不做。

### 3.4 一张照片在几个系列里

- **主系列**：配置里写了 `mainSeries` 就用它；没写就用全站系列顺序里排在最前面的、包含这张照片的系列。由 `planCatalog` 算好、写进发布数据，页面直接用。
- **大图里的「来自 X」**：
  - 从**系列页**打开时，不写（就在这个系列里）。
  - 从**精选、全部照片**打开时，写主系列。
  - 照片不在任何系列里（只在精选里）时，不写（第 3.6 节）。
- **单张大图页**：在照片的「所在列表」里切换上一张、下一张。所在列表是主系列；没有主系列时是精选（第 3.6 节）。规则只写在 `views/cells.js` 的 `photoContext`。
- **网址**：一张照片（每种语言）只有一个网址，和它在几个系列里无关（第 6 节，决定 1）。

### 3.5 派生出来的视图

都由第 2.4 节的视图函数算出来，每种语言各算一遍。页面拿到的就是这些结果，不再自己算。

| 视图 | 规则 | 来源 |
|---|---|---|
| **首图轮播** | 配置写了 `home.hero`：按顺序取前 `heroCount` 张，没写 `photo` 的用那个系列的封面。没写 `home.hero`：从首页系列里依次取封面，跳过全景（宽高比 > 2），取到 `heroCount` 张为止。写了全景时给提醒（F1：建议只放普通横图）。**精选的每一页都有**，第 2 页起结构和第 1 页相同 | F1，DESIGN 第 9 节第 8 条 |
| **精选分页** | 按 `home.featured` 的顺序；`pageSizes(总数, featuredPerPage)` 分页；翻页链接带 `#featured`，打开后停在精选开头 | F1，DESIGN 第 9 节第 8 条 |
| **全部照片** | 所有要发布的照片，**严格按拍摄时间从新到旧，精确到秒**，不同系列的穿插着排（用户 2026-12-26 定）。每张照片用哪个时间比（`core/dates.js` 的 `photoSortTime`）：<br>• 照片自带的时间（`exif.takenAt`）以 `date` 开头，也就是 `date` 只是写得粗一些：用照片自带的；<br>• 两者对不上，或者照片没有自带时间：用 `date`，配置里写的是用户定的，优先；<br>• 只有月份的，排在同一个月有准确时间的后面。<br>时间完全一样时按全站系列顺序，只在精选里的排在后面；没有 `date` 的放在最后一组「时间未知」。显示的年月、按年份分段都只看 `date`。这一页的顺序不为行高调整。<br>`paginateByYear(…, allPhotosPerPage)` 分页；翻页链接带 `#by-date` | F12 |
| **目录里的系列** | 全站顺序的前 `drawerSeries` 个；系列总数更多时加「查看全部 N 个系列」；当前所在的系列标「正在看」 | F7 |
| **首页系列卡片** | `home.series`，不写就是全部系列；总数多于展示数时，最后一张是「查看全部」 | F1、F11 |
| **全部系列** | 所有系列，全站顺序 | F11 |
| **「返回」（丁）** | 每页有自己的名字（`pageName`，和页面同一种语言）：首页叫「首页」，精选第 N 页也叫「首页」；全部照片第 N 页叫「全部照片」；系列页是系列名；单张大图是照片标题（没有标题时叫「照片」）；其他页是页名。来源页是本站、并且浏览历史多于一条才后退（来源页是这一页的另一种语言、或者就是这一页自己的不算）；否则就是构建时写好的「返回首页」链接。每页一个，一直浮在屏幕左下角（r3 第二步；r2 是页头一个、页尾一个跟着走） | F2，DESIGN 3.8、第 9 节第 7 条，第 8.4 节 |
| **图片描述（替代文字）** | **照片格子**（精选、系列页、全部照片）：`alt` 只放替代文字，没写、或者和标题一字不差时是空的；说明里的字全部给读屏；精选、全部照片在说明最后补只给读屏的「，系列第 N 张」，不在任何系列里的照片补「，精选第 N 张」（DESIGN 3.4，组长 2026-12-10 定，M2 质检问题 2）。<br>**首图轮播**还是原来的「图片描述 → 标题 → 所在列表名 第 N 张」（组长 2026-12-09 定），M4 做首页时再定；最后一档和单张大图页没有标题时的页面标题同一句（`photoInList`，英文 "Photo 7 in Shanghai · Summer Nights"，M5 DESIGN 3.18） | DESIGN 3.4；PLAN 决策记录，第 3.6 节 |
| **语言按钮** | 同一页的另一种语言版本的网址。没有生成英文时不出现 | F14，第 6.4 节 |
| **一段文字** | 有当前语言就用当前语言；没有就退回中文，并在元素上标 `lang="zh-CN"`（决定 9）。不含汉字的文字（`"Instagram"`、人名）两种语言通用：英文页上照常显示，不标 `lang`，不算缺英文 | F14 |

### 3.6 边界情况

标 ★ 的是用户定的（第 14 节），其余是工程定的。

| 情况 | 建议 |
|---|---|
| ★ 精选是空的 | 首页不显示「精选」这一块，`sync` 提醒 |
| ★ 照片没写进任何系列、也不在精选里 | 不发布（相当于草稿），`sync` 列出这些照片 |
| 照片只在精选里，不在任何系列里 | 照常发布。它没有主系列，「所在列表」是精选（规则只写在 `views/cells.js` 的 `photoContext`）：<br>• **「来自 X」**：不写，没有系列可去。从精选、全部照片打开大图时都不写。<br>• **单张大图页的上一张、下一张**：在精选里按精选的顺序切换（整个精选，不分页），到头不循环。位置写「精选 3 / 40」，「精选」链接到它在精选里的那一页（带 `#featured`）。<br>• **格子读屏补的位置**：「，精选第 3 张」（英文 ", photo 3 in Selected"）；说明里一个看得到的字都没有时是「精选第 3 张」（"Photo 3 in Selected"），见 DESIGN 3.4。精选的顺序改了，这句跟着变，没有关系。 |
| ★ 某段文字缺英文 | 英文页上显示中文并标出语言，`sync` 列出缺了哪些（警告，不阻止发布） |
| 照片没有拍摄时间 | 照常发布；在全部照片里排在最后的「时间未知」组；`sync` 列出来 |
| 系列只有 1 张照片 | 正常 |
| 封面不在这个系列的照片里 | error |
| 同一个系列里同一张照片写了两次 | error |

---

## 4. 配置文件

### 4.1 放哪、怎么拆

**已定**：一个文件，放在 `originals/afterglow.json`，和照片放在一起（决定 4）。

- **为什么和照片放在一起**：用户只需要找一个文件夹。照片和描述照片的文字放在一起，备份、换电脑时一起搬走。
- **为什么只有一个文件**：17 张、双语时约 270 行，500 张时约 6000 行。分成好几个文件，就要记哪样东西在哪个文件里。一个文件用编辑器的搜索（文件名就是 id）和折叠就够了。
- **以后真的太长了**：只改 `read-config`，让 `photos` 可以放到同目录的 `photos.json` 里（读进来后合并），其他模块都不用动。现在不做。
- **路径可以换**：`sync --config <文件>`，或者环境变量 `AFTERGLOW_CONFIG`，和现在的 `--originals` 一样。
- **为什么不放进仓库**：
  - 放进仓库，用户就要在代码仓库里改东西，还要和 release 的提交混在一起；
  - 照片反正要在本机处理，配置放在本机最顺；
  - 代价是配置文件本身没有版本记录，但每次发布的 `catalog.json` 在仓库里有完整的历史，必要时可以还原。

### 4.2 字段

完整的例子见 `schema/afterglow.example.json`，说明见附录 A。「默认」一栏写「—」的是必填项。

表里「文字」都可以写两种语言：只有中文时直接写 `"…"`；有英文时写成 `{ "zh": "…", "en": "…" }`。「几段」表示还可以写成 `["第一段", "第二段"]`。

| 字段 | 类型 | 默认 | 含义 |
|---|---|---|---|
| `$schema` | 路径 | 没有 | 给编辑器找说明文件用，照抄附录 A 的写法 |
| `version` | `1` | — | 配置格式的版本，现在只能写 1 |
| `site.title` | 文字 | `"Afterglow"` | 站名 |
| `site.languages` | `["zh", "en"]` 或 `["zh"]` | `["zh", "en"]` | 生成哪些语言的页面；英文没准备好时写 `["zh"]` |
| `site.tagline` | 文字 | 没有 | 首页大标题 |
| `site.intro` | 文字，可分段 | 没有 | 首页大标题下面的一行 |
| `settings.heroCount` | 整数 1–12 | 6 | 首图轮播几张 |
| `settings.featuredPerPage` | 整数 6–200 | 24 | 精选每页几张 |
| `settings.allPhotosPerPage` | 整数 6–200 | 24 | 全部照片每页几张 |
| `settings.drawerSeries` | 整数 1–50 | 8 | 目录里列前几个系列 |
| `home.hero` | 列表：`{ series, photo? }` | 从首页系列里取封面 | 首图轮播：每张代表一个系列 |
| `home.featured` | 照片列表 | `[]` | 精选，按这个顺序 |
| `home.series` | 系列 id 列表 | 全部系列 | 首页下面展示哪些系列 |
| `series[]` | 列表 | — | 全站的系列，**这个顺序就是目录和全部系列页的顺序** |
| `series[].id` | 网址名 | — | 用在网址里，两种语言共用 |
| `series[].title` | 文字 | — | 系列名 |
| `series[].intro` | 文字，可分段 | 没有 | 系列介绍 |
| `series[].cover` | 照片 | 第一张 | 封面 |
| `series[].photos` | 照片列表，至少 1 张 | — | 系列里的照片，按这个顺序 |
| `photos.<照片>.title` | 文字 | 没有 | 标题 |
| `photos.<照片>.caption` | 文字，可分段 | 没有 | 说明 |
| `photos.<照片>.alt` | 文字 | 见第 3.5 节 | 图片描述（读屏软件用） |
| `photos.<照片>.date` | `2025` / `2025-08` / `2025-08-12` / `2025-08-12 18:30` | 照片里的拍摄时间 | 拍摄时间 |
| `photos.<照片>.mainSeries` | 系列 id | 第一个包含它的系列 | 「来自 X」写哪个系列 |
| `photos.<照片>.exif` | 相机、镜头、焦距、光圈、快门、ISO | 照片里的 | 手写的拍摄参数，覆盖照片自带的（决定 2） |
| `about.text` | 文字，可分段 | 没有 | 「关于」页的正文 |
| `about.contacts` | 列表：`{ label, handle?, url }` | `[]` | 联系方式（DESIGN 3.10）：`label` 名称是文字（可以中英各一份）；`handle` 账号，显示在名称右边，不翻译、只写一份，不写就不显示；有汉字时照退回中文的规则在英文页上带 `lang`。视图在账号的「@」「.」前面插 `<wbr>` |
| `links` | 列表：`{ label, url }` | `[]` | 另外两个站，上线了才写进来 |

**字段名用英文**（决定 4）：
- 打字段名时不用切换输入法，少一类全角引号、全角冒号的错误；
- 不用在中文名和代码里的名字之间再做一次映射。

中文说明放在 JSON Schema 里：编辑器把鼠标放上去就能看到；报错时也带上中文名，例如「`featuredPerPage`（精选每页几张）要在 6 到 200 之间」。

**文字的三种写法**都由 `src/model/localized.js` 定义：
- `"外滩"`：只有中文；
- `["第一段", "第二段"]`：中文，分段；
- `{ "zh": "外滩", "en": "The Bund" }`：中英两份，`zh` 必写，`en` 可以先空着。

只写一个字符串时**一定当作中文**，不会因为别的设置变成英文。这样「先只写中文，以后再补英文」不用改已经写好的东西。

**不含汉字的文字两种语言通用**：例如 `"Instagram"`、人名、品牌名、站名 `"Afterglow"`。英文没写、而且中文里一个汉字都没有时（按 Unicode 的「汉字」判断），`toLocalized` 把同一份也当作英文：不算缺英文，英文页上照常显示，也不标 `lang="zh-CN"`。这条规则只写在 `src/model/localized.js`。

**`photos` 用照片文件名做键**：找一张照片的文字时直接搜文件名。同一张照片写了两次（JSON 里重复的键）会报错。普通的 `JSON.parse` 会悄悄只留后一个，这也是要自己写解析器的原因之一。

### 4.3 加一个新参数要改几处

**一处声明，加上用到它的地方。**

**例 1：加「系列页每页几张」**
- 在 `src/model/settings.js` 加一行：`seriesPerPage: z.number().int().min(6).max(500).default(60).meta({ title: '系列页每页几张', description: '…' })`。
- 在 `src/views/series.js` 里用它。
- 以下都自动跟上：校验、默认值、JSON Schema、编辑器提示、中文报错里的字段名、`catalog.json` 的格式、类型推导。

**例 2：照片加「地点」（要能写两种语言）**
- 照片的文字字段定义在 `src/model/photo-text.js`，配置和发布数据共用。在这里加一行 `place: Line.optional()`，用的是现成的「可以写两种语言的一行文字」。
- `planCatalog` 把照片的文字字段整体带过去，统一成 `{ zh, en? }`，不用改。
- 缺英文的检查也是按「文字」类型自动做的，不用改。
- 再加上用到它的视图和组件。

### 4.4 校验

分三关，每一关的问题都带文件和行号，全部用中文：

1. **语法**（`json-position`）：
   - 文件开头的 BOM（Windows 记事本等会加）直接跳过，不算错，行列号和编辑器一致；
   - 漏逗号、多逗号；
   - 中文引号、中文逗号、中文冒号；
   - 注释、单引号、没闭合、空文件；
   - 重复的键。
2. **字段**（zod schema + `explain`）：
   - 缺必填项、类型不对、数字超出范围；
   - id 格式、占用的名字；
   - 日期不存在；
   - 不认识的字段（会猜「是不是想写 X」）；
   - 中英文字的写法、语言列表；
   - 版本号。
3. **引用**（`planCatalog`，要和照片文件对照）：
   - 引用了不存在的照片或系列；
   - id 重复、同一列表里重复；
   - 封面不在系列里、轮播的照片不在那个系列里；
   - 主系列不包含这张照片；
   - 改名的猜测；
   - 缺英文（警告）。

**每种错误的提示**：标 ✓ 的是实验里真的跑出来的原文（附录 B 第 2、6 项），其余是设计。字段和引用的行号是改坏示例配置后的实际行号；语法错误的几条是用几行的小文件试的。

| 错误 | 提示 |
|---|---|
| 漏逗号 ✓ | `afterglow.json 第 87 行第 49 列：上一项后面少了逗号 ,（或者少了右括号 }）` |
| 多了逗号 ✓ | `第 2 行第 10 列：最后一项后面多了一个逗号，删掉它` |
| 中文引号 ✓ | `第 6 行第 14 列：这里用了中文标点「“」，要换成英文的「"」` |
| 写了注释 ✓（位置） | `第 2 行第 3 列：JSON 里不能写注释（// 或 /* */），删掉它就行` |
| 文件没写完 ✓ | `第 3 行第 1 列：文件在这里就结束了，前面可能少了 } 或 ]` |
| 空文件 ✓ | `第 1 行第 1 列：文件是空的` |
| 文件中间有看不见的字符 | `第 2 行第 8 列：这里有一个看不见的字符（BOM），删掉它`（实验里报出了位置，提示文字要专门写，现在显示的是一个看不见的字） |
| 照片写了两次 ✓ | `第 189 行：「08-nyc-brooklyn-bridge-blue-hour」写了两次（第 185 行也有），只能留一份` |
| 数字超出范围 ✓ | `第 20 行：「featuredPerPage」（精选每页几张）要在 6 到 200 之间，现在写的是 0` |
| 缺必填项 ✓ | `第 68 行：缺少「title」（系列名称）` |
| 写错字段名 ✓ | `第 235 行：不认识「dat」，是不是想写「date」？` |
| 英文的键写错 ✓ | `第 125 行：不认识「eng」，是不是想写「en」？` |
| 中英两份但没写中文 ✓ | `第 241 行：缺少「zh」（中文）` |
| 语言写错 ✓ | `第 7 行：「languages」（网站语言）写的是 ["en", "zh"]，第一种要是 "zh"，每种只写一次` |
| 系列 id 格式 ✓ | `第 99 行：「id」（系列 id）只能用英文小写字母、数字和连字符，比如 bay-area-dusk，现在写的是「Blue Hour」` |
| 系列 id 被占用 ✓ | `第 99 行：「id」（系列 id）不能叫「en」，这个网址已经给网站自己的页面用了` |
| 日期不存在 ✓ | `第 154 行：「date」（拍摄时间）写的是 2023-02-30，2023 年 2 月没有 30 日（这个月只有 28 天）` |
| 版本号不是 1 ✓ | `第 3 行：「version」（格式版本）现在只能写 1` |
| 引用了不存在的照片 | `第 31 行：精选里的「01-sf-golden-gat」找不到这张照片。是不是想写「01-sf-golden-gate-pink-dusk」？` |
| 引用了不存在的系列 | `第 22 行：首图轮播里的系列「bay-area」不存在。现有的系列：bay-area-dusk、new-york-autumn、shanghai-summer` |
| 系列 id 重复 | `第 99 行：系列 id「blue-hour」重复了（第 60 行也是它），每个系列的 id 要不一样` |
| 封面不在系列里 | `第 64 行：封面「09-nyc-seagull」不在这个系列的照片里` |
| 像是改了名 | `照片「01-a」不见了，但多了一张内容完全一样的「01-b.jpg」，像是改了名。请把配置里的「01-a」改成「01-b」（第 12、40、88 行）` |
| 缺英文（警告）✓ 位置 | `英文还缺 10 处，英文页上会先显示中文：第 101 行 blue-hour 的介绍；第 170 行 06-nyc-f-train-skyline 的图片描述；……（运行 npm run config:check 看全部）`。不含汉字的文字不算（示例里的 `"Instagram"`、`"Afterglow"`） |
| `$schema` 找不到（警告） | `第 2 行：「$schema」写的 ../photos/schema/afterglow.schema.json 找不到，编辑器里不会有提示。照现在的文件夹，应该写 …` |

**sync、release、构建各怎么表现**：
- **sync**：三关全部跑完，把所有问题一次列出来，不是遇到第一个就停。有 error 时退出码 1，仓库不动；只有 warning 时照常发布，结尾再列一次 warning。缺英文只在结尾汇总成一行加前几处，不刷屏；联系方式、其他网站直接写出是哪一个（「其他网站「博客」的名称」）。
- **release**：同步没通过就停，不提交、不推送。
- **构建**：只检查 `catalog.json` 的格式。它是生成的，不对说明有人手改了或者版本不匹配，提示「重新运行 npm run sync」。
- **`npm run config:check`**（新命令）：只跑三关、不处理图片，几秒出结果，适合手改配置后先检查一遍。加 `--missing-en` 列出全部缺英文的地方。

### 4.5 版本号

- 配置文件写 `"version": 1`。双语从第 1 版就有。
- **版本号不是 1 就报错**。不做自动升级，不备份、不改写用户的文件。现在只有第 1 版，升级代码没有东西可以测；以后真的要改格式时，再决定怎么升级，到时只改 `read-config`。
- `catalog.json` 有自己的 `format` 版本。它是生成的，不做迁移，格式不对就重新同步。

### 4.6 写给用户的说明

单独写成了附录 A，可以直接转给用户。

---

## 5. 照片文件

### 5.1 `originals/` 怎么放

```
originals/
├── afterglow.json          唯一的配置文件
├── bay-area-dusk/          文件夹随便建，只是给自己整理用，和系列没有关系
│   ├── 01-sf-golden-gate-pink-dusk.jpg
│   └── …
├── 2025-上海/
│   └── 14-shanghai-pudong-skyline-night.jpg
└── _模板/                   以 _ 或 . 开头的文件夹不读；. 开头的文件不读，_ 开头的文件照常读（_MG_1234.JPG）
```

- 照片可以放在 `originals/` 下的任何一层文件夹。**文件夹没有含义**：系列由配置决定。
  - M0 现在的三个系列文件夹可以原样留着，迁移时不用搬照片；
  - 用户以后也可以按年份、按相机整理文件夹，不影响网站。
- 格式沿用 M0：
  - JPEG（含 `.jfif`、`.jpe`）、PNG、TIFF、WebP、AVIF；
  - HEIC 在 Mac 上自动转换；
  - RAW、视频等跳过并提示。
- M0 的 `.md` 文字文件不再读。现在 `originals/` 里只有 `_模板/` 下的三个模板，没有用户写的文字，所以初始配置直接用 17 张的示例配置（第 10.2 节）。

### 5.2 增、删、改名、换图

见第 3.3 节的表。另外：
- **新增**：放进来、在配置里引用它，就会发布。只放进来、没引用：当草稿，不发布，`sync` 会列出来（决定 6）。
- **增量**：每张照片的「原图指纹 + 处理参数」记在发布数据里，两者都没变就不重新处理（M0 已经这样做，`settingsKey`）。

### 5.3 图片处理

**两段处理，分工明确**：

| 哪一段 | 在哪里 | 做什么 | 由谁决定参数 |
|---|---|---|---|
| 母版图 | 本机 `sync`（`lib/photos/pipeline`） | 原图 → 长边不超过 2400 的 JPEG，**去掉全部元数据**（GPS、序列号、相机信息都不留），转 sRGB；同时生成 16px 模糊占位图和平均色 | `site.config.mjs` 的 `PHOTO_PIPELINE`（M0 已有） |
| 网页图 | GitHub Actions 构建时（Astro `<Picture>`） | 母版图 → 各种宽度的 AVIF 和 WebP | `src/model/image-presets.js` |

- 拍摄参数只按白名单读取，写进发布数据的字段里（`exif.mjs`），图片文件本身不带任何元数据。
- M0 的隐私检查保留：母版图、`dist/` 里的每张图都扫一遍。
- **图片和语言无关**：中文页和英文页用的是同一批图片文件，所以加英文版不会让图片多一倍。

**尺寸档位**（建议值，M1 按设计稿的实际版面再调）：

| 用途 | 宽度 | `sizes` | 加载 |
|---|---|---|---|
| 等高行的格子（也给大图用） | 400、800、1200、1600、2400 | 按每一格实际显示多宽写（`gridSizes(ratio, mobile)`，JustifiedRows 按整个容器算）：<br>• **手机上**（≤720px）CSS 按顺序换行，和谁并排只看前后几张，构建时用 `mobileShares` 算好：「（屏幕宽 − 两边留白 − 这一行的间距）× 占这一行的比例」。单独一行的竖图写整行宽（M2 质检问题 1：原来一律按半行宽，iPhone 上放大 1.3–1.75 倍）；<br>• **电脑上**按「1.3 H × 宽高比」估，不超过整屏宽。排出来更高的行（DESIGN 4.1 允许的例外），由等高行脚本把那几格的 `sizes` 改成实际的像素宽（8.3）。只在电脑上、只有这几格：不懒加载的那几张会先下载估的那一档、再下载够大的那一档（实测：湾区 1024 宽多下 8KB，蓝调 2560 宽多下 65KB） | 每页最先看到的那一块：前 `EAGER_COUNT` 张不懒加载，第 1 张加 `fetchpriority="high"`；其余懒加载（8.6） |
| 首图轮播 | 960、1600、2400 | `100vw` | 第一张不懒加载，首页第 1 页它还加 `fetchpriority="high"`；其余懒加载 |
| 系列卡片 | 400、800 | 卡片宽度 | 懒加载；全部系列页上前几张同格子的规则 |
| 目录里的小图 | 120、240 | `48px`：显示的宽度（`tokens.css` 的 `--thumb-w`，测试对照）。1 倍屏、2 倍屏下载 120，3 倍屏 240（M1 质检问题 3） | 懒加载 |
| 分享卡片（M5 F8） | 1200×630 一张 JPEG，≤ 300KB（`SHARE_IMAGE`） | —（不在页面上显示，只写在 `og:image`） | — |

- **分享卡片的图**（M5 F8，DESIGN 3.18）：
  - 每张照片一张 1200×630 的 JPEG，中文页、英文页共用。宽高比 1.4–2.4 的横图居中裁满；竖图、方图、全景图按比例缩到正好放进去，空出来的地方填网站底色 `--bg`（从 `tokens.css` 读）。图上没有字。质量从 80 开始，放不下 300KB 就每次降 5，最低 50（示例 17 张都是 80，41–176KB，共 1.57MB）。sharp 默认不写 EXIF、ICC。
  - **不用 Astro 的 `<Picture>`、`getImage` 出**：竖图、全景图要补边补满 1200×630，Astro 的 sharp 服务没有这种缩放（`fit: contain` 只缩小、不补边）。换自己的图片服务也不行：Astro 给网页图起的文件名里有图片服务的名字，一换所有网页图都改名，页面就不是原样了。
  - 所以 `astro.config.mjs` 里加了一个集成（`src/build/share-images.js`），在 `astro:build:done` 时给母版图文件夹里的每张照片出一张（每张照片都有单张大图页，都用得到），放进 `dist/_astro/`，和别的网页图在一起。不新加文件夹，系列 id 能用的名字不变。
  - **文件名**：「母版图名.share-〔做法的指纹〕.jpg」。指纹是 `src/build/share-image.js` 的源码、`SHARE_IMAGE` 和底色合起来的 8 位：做法改了网址就变，App 会重新抓；母版图换了，母版图名里的指纹也变。页面上的网址由 `HeadMeta.astro` 用同样的函数算（源码、`tokens.css` 由 `?raw` 读进来），所以两边一定一样，`verify-dist` 也照样算一遍对照。
  - **缓存**：和 Astro 的网页图放在同一个缓存文件夹（`node_modules/.astro/assets/`），文件名和 `dist/_astro/` 里的一样，同名就直接拿来用。CI 的图片缓存（下面「时间和缓存」）不用改路径，整理缓存的规则（`dist/_astro/` 里没有同名文件就删）也照样适用；缓存键的后一段多算 `share-image.js` 和 `tokens.css`。出一张约 20 毫秒，17 张 0.4 秒。
  - **体积**：不算进每张照片的预算（它有自己的 300KB 上限）；整站体积和「约能放多少张」算进去了。加上分享图以后 `dist/` 是 15.78MB，照这个平均整站约能放 1,020 张。
- **格式**：AVIF + WebP。回退图用 WebP，不再另出 JPEG：Chrome 和 Safari 都支持 WebP，这样每张照片能省约 200KB。
- **大图**：格子的 `srcset` 一直到 2400。大图直接用格子上的 `srcset`，不用另外再出一套图，大图因此比 1600px 大，满足 PLAN 的要求。`sizes` 不写 `100vw`，写照片在大图里实际显示的像素宽（M3：脚本按照片区的大小和宽高比算，说明多高照片就缩多少，`lightbox.js` 的 `widthFor`）：竖图只占屏幕的一小块，写 `100vw` 会在 2 倍屏上多下载一两档。单张大图页没有脚本，`sizes` 按 CSS 的同一个公式写（`StaticLightbox.astro`）。`check:browser` 量了下载的那一档够不够清楚。

**体积和时间预算**（实验数据见附录 B）：
- **实验**：10 张长边 2000 的样张，3 档宽度加回退图，每张照片平均 467KB。冷构建 6.4 秒，有缓存时 0.8 秒。
- **估算**：长边 2400、5 档宽度时，每张照片约 0.8–1MB。GitHub Pages 每个站最多 1GB，大约 1000 张以内没问题。英文页只多出 HTML，几十 KB 一页，不影响这个估算。
  - M2 到 M3 之间，点照片打开的是母版图文件本身（8.3），所以母版图也进了 `dist/`，每张多约 0.3–0.7MB（示例 17 张共 4.4MB）。M3 有了单张大图页，格子不再链接母版图，它就不进 `dist/` 了：`site-data.js` 不再取母版图的 `.src`（取了 Astro 就会把文件放进 `dist/`），`verify-dist` 发现 `dist/` 里有和母版图同名的文件就失败。
- **M5 实测**（main 3c25862 的构建，示例 17 张；母版图长边 2000–2400，竖图 1333–1600 宽）：
  - `dist/` 共 14.16MB：网页图 13.13MB（192 个文件）、HTML 0.93MB（51 页）、其他 0.10MB；
  - 每张照片（所有档位、两种格式）平均 791KB（0.77MB），中位 668KB，最小 212KB（05 旧金山天际线，画面干净），最大 1,649KB（13 南京路路口，人群和招牌）；长边 2400 的那 7 张平均约 900KB；
  - 按宽度合计（MB，AVIF / WebP）：120、240 0.01 / 0.03；400 0.15 / 0.27；800 0.46 / 0.85；960（首图）0.21 / 0.41；1200 0.86 / 1.61；1333、1334（竖图）0.21 / 0.37；1600 1.13 / 2.05；2000 0.64 / 1.08；2400 0.98 / 1.78；合计 4.67 / 8.47。WebP 是 AVIF 的 1.8 倍；
  - 照现在的平均（连 HTML 每张约 0.83MB），整站 950MB 约能放 1,140 张。
- **每张照片的体积预算**（M5，`scripts/lib/verify/photo-size.js`）：一张照片在 `dist/` 里所有档位、两种格式的网页图加起来。
  - 超过 **1.8MB** 提醒，超过 **3MB** 报错（构建检查失败，不部署）。都用中文说是哪张、一共多大、最大的是哪一档哪种格式、可以怎么减（修图时降噪或裁掉不要的部分；整站的办法见 14.3）；
  - 平均每张超过 **0.9MB** 时提醒：照这个平均整站放不下 1000 张；
  - 为什么是这几个数：整站 950MB 想放约 1000 张（上面的估算），连 HTML 平均每张要在 0.95MB 以内，网页图约 0.9MB。提醒线是它的 2 倍：细节多、噪点多的照片会到这里，一两张不要紧，多了就放不下 1000 张；现在最大的 1.61MB 不提醒。上限 3MB：一张顶三张多，最大一档的 WebP 一个文件就有 1MB 上下，打开大图要等很久，多半是噪点特别多或者图片参数不对；
  - `verify` 每次都打出平均、最大和照现在的平均能放多少张。
- **检查**：`verify-dist` 在 `dist/` 超过 700MB 时提醒，超过 950MB 时报错，并说明可以减少的档位；每张照片按上面的预算查。
- **时间和缓存**（M5 查过、改过）：Astro 把处理好的每一档图存在 `node_modules/.astro/assets`，文件名里有母版图内容和这一档参数（宽度、格式、质量）的指纹，有同名文件就直接拿来用。
  - **原来**用 `withastro/action` 自带的缓存，确实有用：最近 3 次部署（合并 M3、r2、r3）192 个文件全部用缓存，构建那一步 8–13 秒；M4 那次新出 90 个文件，图片处理 66 秒。但是：键是提交号，每次部署另存一份（每份约 38MB）；键里没有 sharp 版本，升级 sharp 后旧图照样被拿来用；换掉的照片和 `npm test` 里测试用的图（`release.test` 的临时仓库链接到同一个 `node_modules`）一直跟着缓存存下去，缓存 38MB，用到的只有 14MB。
  - **M5 起**部署流程自己管这份缓存（`deploy.yml`、`scripts/image-cache.mjs`、`scripts/lib/image-cache.js`），GitHub Actions 自带的缓存，免费，build 这一步不加权限：
    - 键的前一段：系统、sharp 和 libvips 的版本、Astro 的版本、`astro.config` 的图片设置（编码参数写在那里时，Astro 的文件名不变）。前一段不一样，旧缓存一律不用，全部重新处理；
    - 键的后一段：母版图（文件名和内容）、图片档位（`image-presets.js`、`Photo.astro`）和分享图的做法（`src/build/share-image.js`、`tokens.css`，M5 F8）的指纹（`scripts/lib/image-cache.js` 的 `PRESET_FILES`）。只有后一段不一样时，取回最近的一份，Astro 只处理变了的，处理完存一份新的；
    - 两段都一样（只改了文字、代码）：整份取回，不再存；
    - 存之前删掉这次构建没用到的图（`image-cache.mjs prune`）。
  - **本机模拟**（示例 17 张，192 个文件）：删掉缓存构建 29.9 秒（其中图片 29.1 秒），取回缓存后 2.0 秒，缺一张照片的 16 个文件时 5.1 秒；三次输出逐字节一样，也和 main 的构建一样。
  - **冷构建要多久**：CI 的机器比本机慢约 5 倍（M4 那次每个文件约 0.7 秒）。500 张约 5,600 个文件，冷构建约 1 小时（原来估的 10 分钟太乐观）。只有第一次、升级 sharp 或 Astro 以后、缓存 7 天没用被 GitHub 删掉以后这么久。
- **仓库体积**：母版图每张约 0.4–0.7MB，500 张约 300MB，在 GitHub 建议的 1GB 以内。
- **git 历史只增不减**：换图，或者改了母版参数（`PHOTO_PIPELINE`），新的母版图会换新文件名提交，旧的从当前版本里删掉，但一直留在 git 历史里。换一张图多约 0.5MB；改一次母版参数，500 张就多约 300MB，仓库会永久变大。所以母版参数定下来以后尽量不改。真要把历史清掉，只能改写 git 历史，到时由组长决定。

---

## 6. 网址、页面和语言

### 6.1 网址一览

都由 `src/core/routes.js` 生成。`/afterglow` 前缀来自 `site.config.mjs`，语言前缀来自 `src/i18n/locales.js`。下表按建议的方案 A（6.3 节）。

| 页面 | 中文 | 英文 | 视图 |
|---|---|---|---|
| 首页（精选第 1 页） | `/afterglow/` | `/afterglow/en/` | `homePages[0]` |
| 精选第 n 页 | `/afterglow/page/2/`（翻页链接写成 `/afterglow/page/2/#featured`） | `/afterglow/en/page/2/` | `homePages[n-1]` |
| 全部系列 | `/afterglow/series/` | `/afterglow/en/series/` | `allSeries` |
| 系列页 | `/afterglow/bay-area-dusk/` | `/afterglow/en/bay-area-dusk/` | `seriesPages` |
| 单张大图（决定 1） | `/afterglow/p/01-sf-golden-gate-pink-dusk/` | `/afterglow/en/p/01-sf-golden-gate-pink-dusk/` | `photoPages` |
| 全部照片 | `/afterglow/all/`、`/afterglow/all/2/`（翻页链接带 `#by-date`） | `/afterglow/en/all/`、`/afterglow/en/all/2/` | `allPhotosPages` |
| 关于 | `/afterglow/about/` | `/afterglow/en/about/` | `about` |
| 404 | `/afterglow/404.html`（两种语言共用一页） | 同左 | `notFound` |
| 站点地图 | `/afterglow/sitemap-index.xml`（含两种语言） | 同左 | — |

- 网址都以 `/` 结尾，`trailingSlash: 'always'` 不变；第 1 页不带 `/1/`。
- 中英两边**一一对应**：英文网址就是中文网址在 `/afterglow/` 后面插入 `en/`。
- 系列 id 不能和网站占用的名字重名，配置校验时就挡住了。名单由网址段、静态文件夹、语言合起来，不手写（第 3.2 节）。
- **锚点**：翻页链接带锚点，打开后停在那一块的开头：精选是 `#featured`，全部照片是 `#by-date`（DESIGN 第 9 节第 8 条，组长定了用英文）。
  - 锚点名只写在 `views/pager.js`：`PagerView` 的每个网址都带上它，组件也拿它当那一块的 `id`，两边不会对不上。
  - 第 1 页的翻页链接也带（`/afterglow/#featured`），从第 2 页翻回来同样停在精选。
  - 规范网址、`hreflang`、站点地图、语言按钮不带锚点。
- 和 `INTEGRATION.md` 一致：
  - 只在 `/afterglow/` 下面，`/afterglow/` 仍然是摄影站的入口；
  - 跨站链接只用 `/`、`/blog/`，由 `routes.external` 原样输出、不加任何前缀；
  - 站点地图在 `/afterglow/sitemap-index.xml`，和第 3 节根站 `robots.txt` 要列的地址一致；
  - `verify-dist` 允许的跨站链接从发布数据的 `links` 和 `about.contacts` 读，不再写死；
  - 网站图标用 `/afterglow/` 下面自己的三份（INTEGRATION v1.2 第 3 节，DESIGN 3.17）：每页（包括 404）的 `<head>` 都写明，不靠根目录的 `/favicon.ico`（那是根站的）。`npm run check:browser` 里浏览器要了 `/afterglow/` 以外的地址就算错。

### 6.2 单张大图的网址

三个方案，用户选了 B（决定 1）：

| 方案 | 例子 | 好处 | 问题 |
|---|---|---|---|
| A 系列 + 文件名 | `/afterglow/bay-area-dusk/01-sf-golden-gate-pink-dusk/` | 一看就知道在哪个系列 | 一张照片在 3 个系列里就有 3 个网址；照片换了系列，旧链接就断了 |
| **B 只用文件名**（已定） | `/afterglow/p/01-sf-golden-gate-pink-dusk/` | 一张照片一个网址；整理系列、换精选，链接都不会断 | 网址里看不出系列（页面上会写「来自 X」） |
| C 系列 + 序号 | `/afterglow/bay-area-dusk/03/` | 短 | 调了顺序，网址就指向别的照片了，不建议 |

- 之前组长和工程都建议「用文件名」，这一点不变。
- 新的考虑：用户改成了「一张照片可以在几个系列里」，网址里带系列就会出现一张照片多个网址的问题，所以选 B。
- `p` 这一段只是为了不和系列网址混在一起，叫什么可以再定。

**在浏览器里打开大图时，地址栏也换成这张照片的网址**（`history.pushState`）：
- 复制地址就能分享这一张；
- 手机上按「后退」是关掉大图，而不是离开这一页；
- 大图里左右切换照片只替换地址（`replaceState`），不会在后退记录里堆一长串；
- 直接打开这个网址时，看到的是构建时生成的单张大图页，没有脚本也能看。
- 从大图里点链接离开（例如「来自 X」），浏览器后退回来时大图不能还开着（PLAN 第 4 版原型的要求）。做法见第 8.2 节。

### 6.3 英文版的网址

三个方案，用户选了 A（决定 8）：

| 方案 | 中文首页 / 英文首页 | 好处 | 问题 |
|---|---|---|---|
| **A 中文不带前缀，英文加 `/en/`**（已定） | `/afterglow/` / `/afterglow/en/` | 中文网址和以前计划的完全一样；`/afterglow/` 还是入口，不用跳转；两边一一对应，语言按钮是普通链接，没有脚本也能切换；搜索引擎、分享卡片两种语言各自正确 | 中英两边不对称（中文没有 `/zh/`），对用户没有影响 |
| B 两种都带前缀 | `/afterglow/zh/` / `/afterglow/en/` | 对称，以后加第三种语言也一样 | `/afterglow/` 要变成一个跳转页。GitHub Pages 不能在服务器上跳转，只能先打开一页再用脚本或 `meta refresh` 跳，每次从主页、博客点进来都多跳一次，搜索引擎也会看到一个空的跳转页 |
| C 同一个网址，用脚本换语言 | `/afterglow/` 一个 | 网址最少 | 没有脚本就切换不了；分享出去的链接、搜索结果、分享卡片只能是一种语言；后退、刷新时语言可能变回去 |

选 A。以后真要换方案，也只改 `src/core/routes.js` 和 `src/i18n/locales.js` 的前缀，视图、模板、组件都不用动。

### 6.4 语言相关的页面细节

| 项目 | 怎么做 | 由谁提供 |
|---|---|---|
| `<html lang>` | 中文页 `zh-CN`，英文页 `en` | `PageMeta.htmlLang`，来自 `locales.js` |
| 退回中文的那段文字 | 元素上加 `lang="zh-CN"`，读屏软件就用中文读 | `TextView.lang`，来自 `views/text.js` |
| 标不了 `lang` 的读屏文字（M5 质检 F 轮，DESIGN 第 8 节第 7 条，组长 2026-12-12） | 只给读屏、又标不了 `lang` 的整句（`aria-label`、`alt`、读屏播报、分享卡片的 `image:alt`）遇到退回中文的名字，不把中文放进去。用户不用为此补英文名，更新网站也不会因此停下。首图每一张写「3 of 6」；左下角系列名链接不写 `aria-label`，用看得见、带 `lang` 的中文名；首图和大图的播报不念没有英文的那一段；替代文字的退路写「Photo 2 in this series」（`ui.thisSeries`），没有标题的单张大图页的页名（`h1.vh`、「返回」用的）也写这一句。整句都是中文的（图片描述只写了中文）照旧整句中文、带 `lang`。`<title>`、分享卡片的标题和描述是给人看的，照旧用中文 | `views/pages.js` 的首图、`views/cells.js` 的 `heroAlt`、`client/lib/lightbox-text.js` 的 `announce` |
| `hreflang` | 每页 head 里列出每种语言的同一页（含自己），再加 `x-default` 指向中文 | `PageMeta.alternates` |
| 语言按钮（F14） | 顶栏「目录」左边，写「中 / EN」：两种语言都写，当前语言亮（决定 16，DESIGN 3.16）。整个是一个普通链接，去另一种语言的同一页；带 `hreflang`；「中」「EN」各带自己的 `lang`；后面一段视觉隐藏的读屏说明，用这一页的语言（「，切换到英文」「, switch to Chinese」）。不用 `aria-label`，语音控制说「点 EN」也能点到 | 数据：`PageMeta.langSwitch`（`LangSwitchView`，`views/meta.js` 用 `routes` 和 `LOCALES` 算出来）；组件：`LangSwitch.astro` |
| 「目录」按钮和「关闭」的文字槽 | 「目录」按钮按最宽的词定宽，两条杠在最右边，打开后 ✕ 在同一个位置，切换语言后什么都不挪（决定 13，DESIGN 3.1）。做法：按钮里叠放所有语言的「目录」「关闭」「Contents」「Close」，只显示当前那个，其余的看不见、读屏也不读，只用来撑宽。抽屉的「关闭」同样叠放「关闭」「Close」。大图的「关闭」也是 ✕ 在右边，只是样式 | 数据：`ChromeView.slots`（`views/chrome.js` 从每种语言的界面文字取，网站只开中文时只有中文的词）；组件：`TopBar.astro`、`Drawer.astro` |
| 站点地图 | 继续用 M0 的 `@astrojs/sitemap`，打开它的 `i18n` 选项（默认语言 zh，en 在 `/en/` 下）。它会给每个网址写上另一种语言的对应网址。语言表从 `locales.js` 读，不另外写 | `astro.config.mjs` |
| 分享卡片（F8） | 标题、描述、图的替代文字用这一页的语言；`og:locale` 是 `zh_CN` 或 `en_US`，另一种写成 `og:locale:alternate`。图两种语言共用一张（M5，DESIGN 3.18）：单张大图页用这张照片，系列页用封面，首页（每一页）、全部系列、全部照片（每一页）、关于用首屏轮播的第一张（`siteShareImage`，没有首图时退到精选第一张）；404 不加。替代文字的规则和首图轮播一样（`heroAlt`）。描述改了三处：照片没写说明时用图片描述（补句号：中文结尾是 。！？… 时不补，英文结尾是 . ! ? …、后面可以再跟一个右引号或右括号时不补，`ui.js` 的 `sentence`），再没有用主系列介绍的第一段；全部系列写「N 个系列：……」；系列没写介绍时写「这个系列有 N 张照片。」 | `PageMeta.ogImage`（`ShareImageView`：母版图名、替代文字）、`views/cells.js`、`views/photo.js` 的 `photoDescription`、`HeadMeta.astro`、`locales.js` |
| 「返回」（丁）的名字 | 每页写自己的名字，天然是这一页的语言；切换语言后的第一页不使用上一页（另一种语言）的名字（第 8.4 节）。每页的名字只有一种语言（M5）：英文页上系列名、照片标题没有英文时，名字是整个中文名，`<html>` 上另写 `data-page-name-lang`（名字自己的 `lang`），「返回」把名字那段标上它；没有标题、系列名又只有中文的照片写「Photo 4 in this series」 | `PageMeta.pageName`、`pageNameLang` |
| 404 | 见下 | `views/not-found.js` |

**404 怎么同时照顾两种语言**：GitHub Pages 只认一个 `/afterglow/404.html`，访问 `/afterglow/en/不存在/` 时也显示它。
- **页面上两种语言都有**：中文一块、英文一块，各自带 `lang`。每块都有自己的顶栏、目录、页脚（DESIGN 3.14：和其他页面完全一样，只是没有当前项），还有「回到首页」，分别去中文首页和英文首页。`NotFoundView` 给每块一份 `ChromeView`。
- **两块里的 id 不能重名**：英文那块的 id 加后缀 `-en`（目录是 `#menu-en`），由视图的 `idSuffix` 给出。
- `<title>` 默认写「找不到这一页 · Afterglow」，脚本按网址换成英文的。
- **有脚本时只显示一种**：页面里一段很小的内联脚本看地址。在 `/afterglow/en/` 下，就只显示英文那一块，`<html lang>` 改成 `en`，标题改成英文；否则只显示中文。
- **语言按钮**：写法和别的页面一样（「中 / EN」）。没有脚本时去另一种语言的首页；有脚本时直接把显示的那一块换成另一种语言，不跳转、网址不变（第 6.5 节；已定，组长 2026-12-10）。
- **没有脚本时**（DESIGN 3.14，已定）：两块都显示。中文块完整在上；英文块只显示它自己的页头（「404」、标题、说明、「Go to the home page」），它的顶栏、目录、页脚在没有脚本时用 CSS 藏起来（`html:not(.js)`），中间一条分隔线。

**404 里的链接和资源只能用绝对路径**：
- 原因：GitHub Pages 会在任何找不到的网址上返回 `404.html`，地址栏还是访客输入的那个网址，例如 `/afterglow/en/a/b/c/`。页面里的 `../x.css`、`fonts/a.woff2` 这类相对路径会按这个网址去找，层数一变就全错了。
- 做法：
  - 404 里的链接都由 `routes` 生成，本来就是 `/afterglow/…` 开头的绝对路径；
  - 样式、脚本、字体由 Astro 输出，在 `base: '/afterglow'` 下也是 `/afterglow/_astro/…`、`/afterglow/fonts/…` 这样的绝对路径；
  - 认语言的那段脚本是内联的，不引用外部文件。
- 全站其他页面也照这条做（INTEGRATION 第 2 节也要求链接带前缀），`verify-dist` 检查每个页面（第 12 节）。
- 404 页加 `<meta name="robots" content="noindex">`，不让搜索引擎收录。

排版见 DESIGN 3.14（原型 `design/m1/v8/site/404.html`）。架构约定的是：两块、各带 `lang`、按网址只显示一块、只用绝对路径。

### 6.5 切换语言时能不能不刷新整页（评估和决定）

用户问：「开发的时候能不能做到中英文切换的时候不要重新刷新整页？」下面先是评估，最后是定下来的做法（甲，决定 14、15）。

**先弄清现在会看到什么**。语言按钮是去另一个网址，整页重新打开：
- 屏幕会闪一下，或者白一下；
- 回到页面顶上；
- 首屏轮播从第一张重新开始。

另外两件其实不会发生：
- **照片不会重新下载**：两种语言用的是同一批图片文件，浏览器有缓存。
- **目录、大图不会被关掉**：它们开着的时候，语言按钮在后面点不到（DESIGN 3.16：`inert`）。

所以要解决的是三件事：**闪、跳回顶上、轮播重来**。

**约束**（用户已定）：
- 每种语言一个网址；
- 没有脚本也能切换；
- 只用免费、开源的东西。

**四种做法**：
- **甲 静态页 + 跨页过渡 + 记住位置**：
  - 还是每种语言一套静态页，语言按钮还是普通链接。
  - CSS 加一行 `@view-transition { navigation: auto; }`，浏览器在两页之间做交叉淡入。
  - 点按钮时记下「看到哪一张」和轮播停在第几张，新页面在第一次显示前滚到同一张、接着放那一张。
- **乙 Astro 的 `ClientRouter`**：点站内链接时由脚本取回另一页的 HTML，换掉页面内容，不整页重开。对全站所有链接生效。
- **丙 同一页换文字 + `pushState`**：不离开这一页，用脚本把页面上所有文字换成另一种语言，地址栏换成另一种语言的网址。
- **丁 两种语言写在同一个 HTML 里**：每段文字写两份，用 CSS 显示一种；点按钮时切换。

**对比**：

| | 甲 跨页过渡 + 记住位置（建议） | 乙 ClientRouter | 丙 同页换文字 | 丁 两种语言写在一页 |
|---|---|---|---|---|
| **闪不闪** | 不闪，交叉淡入（约 0.25 秒） | 不闪，有过渡 | 不闪，文字直接换 | 不闪，文字直接换 |
| **停在原来的位置** | 是，停在同一张照片（脚本恢复） | 默认回到顶上（源码确认），要自己加和甲一样的恢复 | 是 | 文字长短一变，上面的内容会把照片往下推，要另外处理 |
| **轮播** | 接着当前那张放（带过去） | 重新开始，也要带过去 | 不受影响 | 不受影响 |
| **iPhone 上的 Safari** | iOS 18.2 起有淡入；更早的没有淡入，但照样停在原位 | 能用 | 能用 | 能用 |
| **其他浏览器** | Chrome、Edge 126 起有淡入；Firefox 2026 年在做（Interop 2026 的重点之一），现在没有淡入，但照样停在原位 | 都能用；不支持过渡的用它自带的 CSS 动画代替 | 都能用 | 都能用 |
| **没有脚本时** | 普通链接，整页打开，回到顶上 | 同左 | 同左 | 同左 |
| **每页多多少** | 脚本约 2KB（打包的约 1KB，内联的约 1KB） | 脚本 16.7KB（压缩后 5.6KB，实测），占掉每页 20KB 脚本预算的八成 | 另一种语言的整页 HTML 要现取（几十 KB），外加对比、替换的脚本 | 每页的文字多一倍 |
| **Lighthouse、CLS** | 不影响：测的是冷启动打开，过渡只在切换时出现 | 脚本多了，分数会降一点，预算要放宽 | 加载时不影响；切换是用户点的，引起的移动不算 CLS | 加载时 HTML 变大；切换同丙 |
| **浏览器脚本要不要改** | 不用。整页打开，所有脚本照旧重新运行 | 都要改成能反复挂载、卸载：计时器、全局监听、`ResizeObserver` 都要在换页前清掉 | 每个读了文字的脚本都要能接受文字被换掉 | 同丙，还要换掉所有属性（`alt`、`aria-label`、`data-` 上的文字），CSS 换不了属性 |
| **等高行的内联脚本** | 不受影响 | 头部那段保留、容器后面的调用会重跑（源码确认），能用；但旧容器的 `ResizeObserver` 要清掉；`<html>` 上脚本加的类会被整个换掉（源码确认），要再加回去 | 不受影响（照片不变） | 不受影响 |
| **和「每种语言一个网址」「没有脚本也能切换」** | 兼容 | 兼容 | 兼容，但「后退」要自己处理：`pushState` 之后后退还在这一页，要把文字换回来 | 网址兼容，但每个网址里都有两种语言的文字，搜索引擎看到的是混在一起的内容 |
| **会不会多出耦合** | 几乎没有：一个新行为 + 一段很小的内联脚本 | 多：每个行为都要接路由的生命周期事件；大图和路由都要管浏览器历史（路由把带状态的历史记录都当成自己的，源码确认），要互相迁就；「返回」靠的 `document.referrer` 在换页后不变，要改 | 多：浏览器里要知道整页的结构，等于在浏览器里再做一遍视图；大图和它都要管历史 | 最多：「语言只是参数」不成立了，每个视图、每个组件都要同时输出两种语言 |
| **工作量** | 小：约半天到一天，加测试 | 大：所有行为、大图的历史、返回、测试都要改一遍，以后每加一个行为都要记着 | 大 | 很大，而且以后每个组件都要多写一份 |

**结论：甲**。工程建议，组长同意；设计在第 8 版原型里做了出来，用户 2026-12-10 点着试过后定了（决定 14、15）。
- 用户在意的三件事都解决了：不闪、停在原来那张照片、轮播接着放。
- 支持跨页过渡的浏览器有淡入；不支持的照样停在原位，只是没有淡入，直接换过去；没有脚本时是普通跳转。
- 每页多约 2KB 脚本，现有架构基本不动：语言还是参数，每种语言还是一个网址，已有的行为脚本不用改成能反复挂载。
- 乙、丙、丁能做到「真的不换页」，但用户看到的差别和甲很小，代价是多十几 KB 脚本、改动所有交互，或者每个组件都要写两份，得不偿失。

**甲的做法**（对照第 8 版原型 `design/m1/v8/shared/v8.js` 第 12 段、`v8.css`，和 DESIGN 2.6、3.16）：
- **样式**：
  - 开关 `@view-transition { navigation: auto; }`：新旧两页整页交叉淡入。它不在 `global.css` 里，而是由 `CarryRuntime` 内联进每页 `<head>`，放在任何外部样式之前（写在 `src/styles/view-transition.js`，只此一处）。原因：新页面认这个开关时，外部样式可能还没到，浏览器就放弃过渡，报「ViewTransition opt-in disabled」（M1 质检问题 1：平时约 1%；不用缓存、80ms 延迟、CPU 慢 6 倍时 80 次里 80 次。内联以后两种情况都是 0 次）；
  - 过渡本身的样子在 `src/styles/global.css`：.25s ease；
  - 系统要求减少动态效果时不淡入，照样停在原处。也不是一下子就换：那样新页面第一帧里的懒加载照片还没解码，会先闪一下模糊的占位图（M4 质检问题 1，约 20–80 毫秒）。做法：
    - 到达的那一页在第一次显示前（`carryArrive`，`<body>` 最后）把屏幕里的照片改成马上加载、同步画（`decoding="sync"`），开始 `decode()`（`decodeInView`，结果放在 `window.__agReady`）；
    - 过渡的旧、新两层改成「旧的一直盖着、新的透明」的 `ag-hold` 动画（`global.css`，最多 .6s，没有动作）；`carryHold` 等 `__agReady` 好了让动画马上结束，新页面一下子出现，照片已经是清楚的；
    - 实测（无头 Chrome 逐帧录屏，照片区 64×40 个点和最后一帧比）：首页首图、精选中间、系列页「上海 · 夏夜」第 4 张，1280、390 宽，原来每次 0–3 帧模糊（最大差 22.5），改后 3 轮加系列页 16 轮都是 0；一般等 30 毫秒左右。`check:browser` 核对过渡结束时屏幕里的照片都加载好了；
  - `html.carried` 时关掉所有 CSS 过渡，免得顶栏变色、照片淡入、轮播换张在淡入的同时自己又动一下。
- **只有语言按钮带过渡**（决定 15）：
  - 旧页面：在 `pageswap` 里，不是从语言按钮离开的，跳过过渡；
  - 新页面：在 `pagereveal` 里，不是语言切换打开的（没有对得上的记录），跳过过渡；
  - 浏览器的前进后退、站内其他链接都和现在一样，直接打开。
- **离开时**：新行为 `src/client/lang-switch.js`（打包），认 `a[data-lang-switch]`：
  - 只处理普通点击（没按 Ctrl、Cmd、Shift、Alt），不阻止跳转；
  - 在 `sessionStorage` 里写一条记录（由 `page-memory` 管）：
    - 要去的网址、时间；
    - 是不是用键盘按的（`event.detail === 0`）；
    - 页面在不在最顶上；
    - 屏幕上最上面那一块的 key、它所在大块的 key、它离屏幕顶端多远。「最上面那一块」是顶栏下面第一个上边露出来的 `[data-key]`；没有的话，取盖住顶栏下沿的那一块；
    - 各个行为登记的状态：轮播放到第几张、是不是暂停了，系列卡片横向滑到哪里（M4 时登记，见下）。
- **到达时**：一段内联脚本 `CarryRuntime`，不打包，和等高行同一种做法（8.3），分两处：
  - **`<head>` 里**（约 0.4KB）：读记录，网址对得上、15 秒以内才算数。算数时：
    - 给 `<html>` 加 `carried`；
    - 留着 `<head>` 里的 `<link rel="expect" href="#ag-end" blocking="render">`，让浏览器等整页读完再第一次显示（`#ag-end` 是 `<body>` 最后的一个空元素）。这个 link 每页都写在 HTML 里，紧挨在这段脚本前面（和原型一样）；不算数时脚本马上删掉它，平时打开页面不用等；
    - 登记 `pagereveal`（见上）；
    - 登记 `unhandledrejection`：浏览器自己放弃的跨页过渡（例如新页面在过渡开始前已经显示出来，Chrome 报「Transition was aborted because of invalid state. Page already revealed」），页面拿不到那个过渡，没法在它的 promise 上接住，只能在这里认出来、不让它进控制台。只认 `InvalidStateError`/`AbortError` 且消息以「Transition was aborted/skipped」开头的，别的拒绝照常报。
  - **`<body>` 最后、`#ag-end` 前面**（约 0.6KB），在第一次显示之前：
    - 滚到「同一块离屏幕顶端同样远」的地方。按那一块对齐，不按滚动距离：两种语言页头文字长短不同，同一张照片离页面顶部的距离不一样（设计实测系列页差 30–40px）；
    - 新页面上找不到那一块时（比如关于页两种语言的段数不同），对齐它所在的大块；记录是在最顶上的，就留在最顶上；
    - 用键盘切换的，把焦点放到语言按钮上（不滚动），接着按 Tab 不用从头来；
    - 记录用完就删，刷新不再用；
    - 之后字体（`document.fonts.ready`）、图片（`load`）到了，如果用户还没动过页面（滚轮、触摸、按键、点击），就再对齐一次；
    - 0.7 秒后去掉 `carried`。
  - **为什么要内联**：打包的行为脚本是模块脚本，要等整页读完才运行，可能赶不上第一次显示。第一次显示前必须做完的事（等高行排好、滚到原处、轮播停在哪张），都和等高行一样用内联脚本做。
- **「同一块」怎么认：`data-key`**。两种语言一样，只从和语言无关的东西算出来：
  - 照片格子 `p:<照片 id>`，系列卡片 `s:<系列 id>`，全部照片的年份 `y:<年>`；
  - 其他块用固定的块名：首屏 `hero`、页头标题 `head`、页头说明 `lede`、精选 `featured`、系列 `series`、全部照片 `by-date`、翻页 `pager`、关于的正文 `about`（第 n 段 `about:<n>`）、联系方式 `contact`（第 n 项 `contact:<n>`）、页脚 `foot` 等。完整的表实现时对照原型认块的列表（v8.js 第 12 段的 `ANCH`）定；
  - 写法只在 `src/views/keys.js` 一处（`types.d.ts` 的 `keyOf`），组件用它写 `data-key`。同一个组件给两种语言输出同样的结构，key 自然一样；
  - `verify-dist` 检查：两种语言的同一页，`data-key` 的顺序一样（关于页的段落除外）。
- **轮播、系列卡片的状态**（M4）：
  - 离开时：`carousel.js`、`deck.js` 挂载时各自在 `page-memory` 登记「切换语言时要带什么」，`lang-switch.js` 点的时候统一收集。两个行为和 `lang-switch.js` 互不引用；
  - 到达时：要在第一次显示前用上，所以也是内联：`HeroCarousel`、`SeriesDeck` 在容器后面各放一行调用（和等高行一样），设好第几张、滑到哪里。「显示第几张」写在 `client/carousel-dom.js`，`carousel.js` 和这行调用共用一份（构建时去掉 `export` 内联，做法同 `justify.js`）；
  - `carousel.js` 挂载时从页面上读出当前是第几张、是不是暂停，接着放（重新计时 7 秒），不再读记录。
  - 实现（M4）：`carryHead` 认可记录时把各个行为的状态放到 `window.__agCarry`（`{ carousel: { i, paused }, deck: scrollLeft }`）；`HomeRuntime` 把 `carousel-dom.js` 内联进 `<head>`，登记 `__agHero`、`__agDeck`，两行调用读 `__agCarry`。带过来的播放、暂停优先；没有记录时：系统要求减少动态效果就默认暂停（M4 质检问题 4：开着减少动态效果、自己点了播放的，切换后接着放）。顶栏的 `.over` 也在 `__agHero` 里定（首图上透明），打开时不跑变色过渡，第一次显示前再定一次（第 2 页起浏览器会滚到 `#featured`）。
- **404**（决定见 6.4）：
  - 语言按钮不带 `data-lang-switch`，带 `data-nf-swap`，由 404 自己那段内联脚本处理；
  - 拦下点击，原地换成另一种语言的那一块，`<html lang>`、`<title>` 一起换，网址不变；
  - 支持同一页过渡（`document.startViewTransition`：Chrome 111、Safari 18、Firefox 144 起）的浏览器也用 .25s 交叉淡入，减少动态效果时直接换；
  - 焦点放到新那一块的语言按钮上。
- **做在哪个模块**：语言按钮、过渡、记住位置在 M1；轮播、卡片的状态在 M4 接上。

**实现时还要实测**（质检）：
- iPhone 上的 Safari：有没有淡入、停没停在原来那张。caniuse 上 iOS 的 Safari 还不支持 `rel="expect"`，第一次显示的时机由浏览器自己决定：如果整页没读完就先显示了，会在淡入以后再跳一下。要实测多不多；
- ~~Chrome 认不认脚本插入的 `rel="expect"`~~（M1 已改）：组长在应用内浏览器（Chrome 156）里切换语言后，新页面控制台报 `Uncaught (in promise) InvalidStateError: … Page already revealed`。这是新页面的跨页过渡被浏览器放弃时拒绝的 `ready`：新页面在过渡开始前就显示出来了，页面拿不到这个过渡。改成每页都写在 HTML 里，不算数时脚本马上删掉（普通打开不用等整页读完），再加上面的 `unhandledrejection` 兜底。本机 Chrome 158 上新旧两种写法都停在原处、都不报错，应用内浏览器里也只偶尔出现过一次，所以没能稳定复现原来的报错；Lighthouse 要复测；
- 控制台不能有错误：`npm run check:browser`（构建以后）在无界面 Chrome 里来回点语言按钮（鼠标、键盘）、点普通链接、404 原地换块，正常显示、不画帧各跑一遍，有错误就失败；
- 慢网也有淡入：`npm run check:browser` 在不用缓存、80ms 延迟、CPU 慢 4 倍时切换语言 4 次，每次新页面的 `pagereveal` 里都要有过渡；`verify-dist` 核对每页 `<head>` 里正好有一段开关、在所有外部样式之前，构建出来的样式文件里没有第二份；
- 不支持跨页过渡的浏览器（Firefox）：没有淡入，但停在原位；
- 减少动态效果：不淡入，停在原位；屏幕里的照片解码好了再换过去，不闪模糊的占位图（M4 质检问题 1）；
- 没有脚本时：普通跳转，回到顶上。

**怎么评估的**：
- 在临时目录里用 Astro 7 做了两个版本的小站，不进分支：
  - 甲版：加跨页过渡和位置记忆，脚本约 1.2KB；
  - 乙版：加 `ClientRouter`，量出它的脚本是 16,686 字节，压缩后约 5.6KB。
- 读了 Astro 7.4 的路由源码，确认四件事：
  - 换页后默认滚到顶上；
  - 新页面里的内联脚本会重新运行；
  - `<html>` 的属性整个换成新页面的；
  - 带状态的历史记录都当成路由自己的。
- 浏览器支持查的是 Chrome 开发者文档、caniuse 和 Mozilla 的 Interop 2026 公告：
  - 跨页过渡：Chrome、Edge 126 起，Safari 18.2 起；
  - Firefox 还在做。
- 工程这次没有在浏览器里实际点一遍：预览工具要改工作区共用的启动配置，那个文件不归工程。
- 第 8 版原型按甲做了出来。设计在 Chrome 上实测：中英文各种页面、320 到 1280 宽，同一块离屏幕顶端的偏差不超过 0.2px，轮播停在同一张（DESIGN 3.16）。没在 iPhone 上试过，见上面的实测项。

---

## 7. 页面层

### 7.1 一个页面入口，按网址表生成全部页面

页面不是每种一个文件、每种语言再写一遍，而是：

```astro
---
// src/pages/[...path].astro：全站唯一的页面入口
import { site } from '../data/site-data.js';
import { views } from '../views/index.js';
import HomePage from '../templates/HomePage.astro';
import SeriesPage from '../templates/SeriesPage.astro';
import PhotoPage from '../templates/PhotoPage.astro';
import AllPhotosPage from '../templates/AllPhotosPage.astro';
import AllSeriesPage from '../templates/AllSeriesPage.astro';
import AboutPage from '../templates/AboutPage.astro';

export const getStaticPaths = () =>
  views.allPages(site).map(({ path, view, chrome }) => ({ params: { path }, props: { view, chrome } }));

// 登记表：哪种页面用哪个模板
const TEMPLATES = { home: HomePage, series: SeriesPage, photo: PhotoPage, 'all-photos': AllPhotosPage, 'all-series': AllSeriesPage, about: AboutPage };
const { view, chrome } = Astro.props;
const Template = TEMPLATES[view.kind];
---
<Template view={view} chrome={chrome} />
```

- **网址只在 `routes.js` 里定义一次**。`allPages` 用它算出每一页的网址，Astro 按网址生成文件，不再有「文件夹结构」和「网址函数」两份要保持一致。
- **语言只是参数**：`allPages` 对每种语言调用同一组视图函数。模板、组件一份，不分语言。
- **实验已验证**（附录 B 第 11 项）：在 `base: '/afterglow'`、`trailingSlash: 'always'` 下，这个入口生成了 `dist/index.html`、`dist/page/2/`、`dist/en/`、`dist/en/bay-area-dusk/`、`dist/en/p/…/` 等全部页面，`404.astro` 和站点地图照常生成；`<html lang>` 两种语言各自正确。
- **代价**（实验第 12 项）：Astro 按「这个入口引用了哪些模板」收集 CSS，所以每页都会带上所有模板的样式。原型全站的样式一共约 34KB（压缩后 9.4KB），合成一个文件后各页共用、浏览器只下载一次，可以接受。脚本不受影响：只有页面上真的用到的组件，它的脚本才会出现。
- **另一种做法**（同样验证过）：每种页面一个文件，用 `src/pages/[...lang]/[series].astro` 这样的写法，语言也是参数，每页只带自己的样式。代价是网址的样子在文件夹结构里又写了一遍，要靠 `verify-dist` 保证两边一致。两种做法只差 `src/pages/` 这一层，换起来不影响视图、模板和组件。

模板只摆放组件，例如系列页：

```astro
---
// src/templates/SeriesPage.astro
import Base from '../layouts/Base.astro';
import RowsRuntime from '../components/RowsRuntime.astro';
import PageHead from '../components/PageHead.astro';
import JustifiedRows from '../components/JustifiedRows.astro';
const { view, chrome } = Astro.props;
---
<Base meta={view} chrome={chrome}>
  <RowsRuntime slot="head" />  <!-- 用到等高行的模板才放，每页一次（8.3） -->
  <PageHead title={view.heading} intro={view.intro} count={view.cells.length} back={view.back} ui={chrome.ui} />
  <JustifiedRows cells={view.cells} scope={view.heading.text} ui={chrome.ui} />
</Base>
```

### 7.2 组件

| 组件 | 接收什么（都来自视图） | 用到的浏览器行为 |
|---|---|---|
| `Base.astro`（布局） | `PageMeta`、`ChromeView`；`head` 插槽（模板往里放 `RowsRuntime`）；每页都放 `CarryRuntime` 的两段（`<head>` 里一段，`<body>` 最后一段加 `#ag-end`）；有 `meta.back` 时在 `<main>` 最前面放 `BackPill` | 切换语言到达时的内联脚本（6.5） |
| `TopBar.astro` | 站名、首页网址、语言按钮、界面文字、「目录」按钮的文字槽（`ChromeView.slots.menu`）；404 上加地标的名字 `label` | `drawer`（按钮） |
| `LangSwitch.astro` | `LangSwitchView`（「中 / EN」，当前语言亮）；在 404 上写 `data-nf-swap`，别的页面写 `data-lang-switch` | `lang-switch`（只是记住位置，链接照常跳转，6.5）；404 上归 404 的内联脚本 |
| `Drawer.astro` | `ChromeView.drawer`（缩略图是 `PictureView`）、「关闭」的文字槽（`ChromeView.slots.close`）；id 后缀（404 的英文块是 `menu-en`）。外层是 `<div role="dialog">`（不用 `<aside>`：`aside` 不该带 dialog 的 role，M1 质检问题 6） | `drawer` |
| `Footer.astro` | `ChromeView.footer`；404 上加地标的名字 `label`；`pill`：这一页有左下角的「返回」时，下内边距留出胶囊的位置（`calc(84px + 安全区)`），滚到底时页脚的字不被盖住（8.4 末尾） | — |
| `PageHead.astro` | 标题、介绍、张数；`top` 插槽（404 的「404」小字）。上内边距 `clamp(72px, 9vw, 136px)`，有 `top` 的（`.with-top`，404）还是 `clamp(48px, 8vw, 120px)` | — |
| `BackPill.astro` | `PageMeta.back`：「返回」（丁）。屏幕左下角的玻璃胶囊，`position: fixed`，一直显示，没有脚本也一样；放在 `<main>` 最前面，不带 `data-key`；字在 `span.t` 里（8.4 末尾，DESIGN 3.8） | `back` |
| `Text.astro` | `TextView` / `ParagraphsView`：输出文字，需要时带 `lang` | — |
| `Photo.astro` | 一张图片 `PictureView` + 用途（对应 `image-presets` 的一档）；按视图给的 `loading`、`priority` 输出 | `fade`（由 `Document.astro` 引入，见 7.3） |
| `RowsRuntime.astro` | 无。把等高行脚本内联进 `<head>`，每页一次（8.3）；经 `InlineScript` | — |
| `InlineScript.astro`（M5） | 源文件内容、最后的调用。剥掉 `export`、包进立即执行的函数（`core/inline-script.js`），构建时压缩（`build/minify-script.js`），`astro dev` 时不压缩。四段内联脚本（等高行、首页、切换语言到达、404）都经过它（7.3） | — |
| `JustifiedRows.astro` | `PhotoCellView[]`；容器后面放一行调用。大图的范围（`data-lightbox="范围名"`）不写在这里，写在模板里包着这些格子的那一块上（系列页的 `section.srows`、首页精选、全部照片的 `Section`）：全部照片一页有好几个年份的等高行，大图要在整页里连着切换（M3） | 等高行内联脚本 |
| `PhotoCell.astro` | 一个 `PhotoCellView` 和它的 `sizes`（`JustifiedRows` 算好）：链接（去单张大图页）、`--r`、`data-key`；图片用 `Photo`（`grid` 档）；悬停说明 `.cap`，最后只给读屏的 `.vh`；触屏上说明只对眼睛隐藏（不用 `display: none`，DESIGN 3.4）；大图要的文字写在链接的 `data-` 上（8.2） | `fade`、`lightbox`（`aria-haspopup` 由脚本加，没有脚本时它就是普通链接） |
| `Section.astro` | 首页、全部照片的一大块 `section.sec`：小标题 h2、个数、右边的插槽（首页「系列」放箭头）。`paged` 时 h2 的 id 就是翻页锚点（`PagerView.anchor`），`tabindex="-1"`，`scroll-margin-top` 留出顶栏 + 16px。`major`（首页的「精选」「系列」，r2）：标题和全部照片的年份一样大（`--fs-sec`，字重 300，ink），行高沿用正文，标题行按基线对齐，箭头上下居中；全部照片的「按拍摄时间」不用它 | — |
| `Pager.astro` | `PagerView`（链接已带锚点；页码列表、上一页、下一页由视图算好）；只有一页时不输出。到头的「上一页」「下一页」是不带 `href` 的 `<a role="link" aria-disabled="true">`（ARIA 1.2 不认普通 `span` 上的 `aria-disabled`，M4 质检问题 6），单张大图页到头的按钮同一种写法 | 不需要（普通链接） |
| `YearGroup.astro` | 一年的标题、张数、「接上一页」、格子 | — |
| `HomeRuntime.astro` | 无。把 `carousel-dom.js` 内联进首页的 `<head>`，每页一次（6.5）；经 `InlineScript` | — |
| `HeroCarousel.astro` | `HomeView.hero`（精选每一页都有）：每一张的名字、播报、左下角的「系列名链接 + 照片标题」都写在页面上，脚本只切换显示哪一组；照片标题不放在链接里（链接名「进入系列：系列名」要包含看得见的字，WCAG 2.5.3）；容器后面一行调用 | `carousel`、首页内联脚本 |
| `SeriesDeck.astro`、`SeriesCard.astro` | `HomeView.series`：卡片、「N 个」（全站系列数）、列不下时最后一张「查看全部」（`AllSeriesCardView`：去哪、一共几个、还有几个没列出；不放图，深灰整块，右上圆圈箭头、左下大字，r2 起原来的 2×2 拼图和挑选规则作废）；列表后面一行调用 | `deck`、首页内联脚本 |
| `Lightbox.astro` | 大图的外壳（有格子的页面每页一份，放在 `Base` 的 `dialog` 插槽，内容由脚本填）；按钮的文字、读屏说明的模板按页面语言写好 | `lightbox` |
| `StaticLightbox.astro` | 单张大图页：`PhotoView`，样子和大图一样（共用 `styles/lightbox.css`），内容在构建时写好；整块是 `main`（不是对话框）。上一张、下一张、「关闭」、语言按钮都是普通链接，到头的那一个是不带 `href` 的 `<a role="link" aria-disabled="true">`；标题行是 `div.lb-head`（`h1.lb-t` 和拍摄年月 `span.lb-x`，年月不在 h1 里），没有标题时 `h1.vh` 写「上海 · 夏夜 第 4 张」；没有「来自」。手机上没有脚本时上一张、下一张放在底部（DESIGN 3.11 单张大图页，组长 2026-12-11 定甲） | `photo-page` |
| `HeadMeta.astro` | `PageMeta`：描述、规范网址、另一种语言、分享卡片（M5：`og:type`、`og:site_name`，`og:image` 和宽、高、类型、替代文字，`twitter:card`、`twitter:image:alt`，给 QQ 的三条 `itemprop`；DESIGN 3.18 的标签表）。分享图的网址按 `src/build/share-image.js` 算。`Base` 和单张大图页都用；404 不用 | — |
| `NotFound.astro` | `NotFoundView`：每种语言一块，各带顶栏、目录、页脚。两块的顶栏、页脚是同样的地标，各带名字「中文」「English」（`regionLabel`，来自 `LOCALES` 的 `name`），读屏分得开（M1 质检问题 6） | 内联的一小段（6.4 节） |

规则：
- 组件**只接收 props**，不引用 `src/data`、`src/views`、`src/i18n`（自动检查）。
- 界面文字也从 props 进来：布局把当前语言的界面文字表 `chrome.ui` 交给需要的组件。所以同一个组件，中文页、英文页用的是同一份代码。
- 图片也从 props 进来：`PictureView.image` 是 `site-data` 找到的图片对象，`Photo.astro` 直接交给 `<Picture>`。格子、卡片封面、目录缩略图、分享图都一样，组件从不自己找图。视图只是原样转交，不看它的内容；单元测试和 `verify-dist` 里用一个占位代替，所以视图不依赖 Astro。
- 页面入口和模板只负责「拿视图 → 交给组件」，不写逻辑。

### 7.3 浏览器脚本怎么进页面

每个组件在自己的 `<script>` 里引入自己的行为，例如 `Drawer.astro` 里写 `import '../client/drawer.js'`。Astro 会打包、去重，只有用到这个组件的页面才带这段脚本（实验第 12 项也确认了）。等高行是例外：它不打包，整段内联（第 8.3 节）。

**内联脚本构建时压缩**（M5）：等高行、首页、切换语言到达、404 这四段内联脚本都由 `InlineScript.astro` 放进页面。源码照旧好读，`astro build` 时用 Vite 自带的压缩器（`vite` 导出的 `minifySync`，就是 rolldown 的 oxc 压缩器；astro 自带 vite，没有新加依赖）压缩：去掉空白、函数里的名字改短、按 Vite 默认的目标浏览器（`baseline-widely-available`：Chrome 111、Firefox 114、Safari 16.4）合并写法；`astro dev` 时不压缩。
- 调用里写到的名字不改（`installRows`、`justifyRows`、`installHome`、`carryHead`、`nfHead`，共多 86 字节）：页面源码里认得出是哪一段，`verify-dist` 靠 `installRows(` 认出等高行脚本，`check:browser` 改坏 `function justifyRows(` 来测出错的路径（8.3）；
- 压缩前后算出来的一样：`tests/build/minify-script.test` 把 `justifyRows`、`rowFlex`、`rowWidths`（2000 组随机输入）、`carryFits`、`isAbandonedTransition`、`nfLangOf` 压缩后和源码对照；页面上的行为由 `check:browser` 在构建结果上测；
- `verify-dist` 检查 `dist/` 里的内联脚本都压缩过（没有换行）：有一段没经过 `InlineScript` 就报出来；
- 每段省多少（`dist/` 里的字节，压缩前 → 后）：等高行 3,975 → 2,614，首页 2,289 → 1,571，切换语言到达 3,932 → 2,818，404 1,448 → 1,106。

另一个例外是照片淡入 `fade.js`：Astro 把组件的 `<script>` 放在第一次用到这个组件的地方，`Photo` 第一次出现在目录第一个链接里，脚本就落进了 `<a>`，用 `textContent` 读这个链接会读到一段代码（M1 质检问题 4）。所以它由 `Document.astro` 在 `<body>` 里引入（每页都有照片，至少目录里的小图）。会被放进链接、按钮里的组件，都不在自己里面写 `<script>`；`verify-dist` 检查 `<a>` 里没有 `<script>`。

### 7.4 设计变量

- 设计写 `docs/DESIGN.md`。工程把其中的变量抄进 `src/styles/tokens.css`：颜色、字号、间距、圆角、玻璃效果、动效时长、断点。全站只有这一处写具体的值。
- DESIGN.md 写好之前，先按定稿原型 `design/m1/v6/shared/v6.css` 的 `:root` 变量规划。原型现在有：
  - 颜色：`--bg`、`--ink`、`--sub`、`--sub-on`、`--rule`、`--acc`；
  - 间距、尺寸：`--pad`、`--gap`、`--bar`，窄屏时 `--bar`、`--gap` 另有一组值；
  - 字体：`--font`（西文 Albert Sans，中文用设备自带的黑体）。
  原型里还有一些直接写在规则里的数值，例如「返回」的 16px、44px，以 DESIGN.md 整理出来的为准，一起放进 `tokens.css`。
- 界面文字也一样：`src/i18n/ui.js` 的键表按 DESIGN.md 第 5 节「界面固定文字总表」来。
- 英文页和中文页的不同（行高、换行、长单词），照 DESIGN 2.9 用 `html[lang="en"]` 写在同一份样式里，数值也来自 `tokens.css`。不用 `:lang(en)`：那样会连中文页上带 `lang="en"` 的字（语言按钮的「EN」、文字槽里的「Contents」）也一起改掉。
- 组件的样式写在组件里（Astro 会自动限定作用范围），只用 `var(--…)`。
- 不在 CSS 里、但要用颜色的地方，也从 `tokens.css` 读，不另写颜色值：`<meta name="theme-color">` 要的是 `--bg`（DESIGN 2.1），`Document.astro` 构建时读 `tokens.css` 取出来（`styles/token-value.js`）；`verify-dist` 核对每页都有一个、值等于 `--bg`。
- 唯一的例外是网站图标（DESIGN 3.17，F15）：`favicon.svg`、`favicon.ico`、`apple-touch-icon.png` 是设计给的成品（`design/m1/favicon/`，由那里的 `_build/make.py` 生成），原样放在 `public/`，颜色写死在文件里。架构测试的「颜色只在 tokens.css」把这三个文件列为例外；`tests/styles/icons.test.mjs` 对照 token：SVG 的 `fill`、ICO 里两张 PNG 的圆点都等于 `--acc`，主屏幕图标的圆点等于 `--acc`、底色等于 `--bg`。改了这两个 token，测试会失败，提醒重新生成图标。
- 每页 `<head>` 里的图标由 `components/SiteIcons.astro` 写：三条 `<link>` 的顺序和属性照 `SITE_ICONS`（ICO 在前、标 `sizes="32x32"`，Chrome 才会用 SVG），地址用 `base` 拼；再加 `<meta name="apple-mobile-web-app-title">`，内容是配置里的站名（视图的 `appName`），从哪一页加到 iPhone 主屏幕，默认名字都是站名。不做 web app manifest。
- 脚本要知道断点时（例如宽度 ≤720px 时等高行不接手），不在 JS 里写 `720`，而是读 CSS 变量。例如 `tokens.css` 在 `@media (max-width: 720px)` 里设 `--rows-js: 0`，脚本读这个值。断点只写在 CSS 里。
- 等高行的数值（DESIGN 4.1–4.3）也在 `tokens.css`：基准行高 `--rows-h`、间距 `--rows-gap`、单张最高 `--rows-cap`、`--rows-js`，手机上另有一组；悬停小字的渐变 `--cap-clear`、`--cap-shade`，淡入 `--t-cap`，行高 `--lh-cap`。`image-presets.js` 算 `sizes` 时要用基准行高，那里的 `ROWS_H` 和 `--rows-h` 由 `tests/styles/tokens.test.mjs` 对照，改一处忘了另一处就失败。
- 字体自托管（组长 2026-12-09 定，不用 Google Fonts），放 `public/fonts/`，在 `Base.astro` 里预加载。英文页如果要用另一套西文字体，也由 `tokens.css` 按 `html[lang="en"]` 切换（理由同上）。

---

## 8. 浏览器脚本

### 8.1 不用前端框架

**建议不用**（React、Preact、Svelte、Vue 都不用）：
- **页面本身是静态的**：内容在构建时就定了。要做的只是 7 个独立的交互（抽屉、轮播、大图、切换语言……）加等高行，每个几十到一两百行。
- **框架帮不上忙**：组件状态、数据绑定这些框架擅长的东西，这里都用不上。反而要多下载 10–45KB，让 Lighthouse 的性能分更难达到 90。
- **约束更清楚**：不用框架，各个行为只能通过 HTML 交流，这正是「低耦合」要的约束。
- **原型已经证明够用**：原型就是这样写的，约 26KB 未压缩的 JS 覆盖了全部交互。

### 8.2 行为模块和 `data-` 约定

每个行为一个文件，导出 `{ selector, mount }`（`types.d.ts` 的 `Behavior`），文件末尾自己挂载。

`data-` 属性名直接写在组件和脚本里，不另设常量（`.astro` 模板里用常量做属性名反而难读）。`architecture.test.mjs` 扫描两边核对：脚本读的每个名字都有组件写；组件写的每个名字都有脚本读，或者在「只给 CSS 用」的白名单里。名字写错一边，测试就失败。

| 行为 | 文件 | 认哪些属性（组件写） | 做什么 | 没有脚本时 |
|---|---|---|---|---|
| 图片淡入 | `fade.js` | `img[data-fade]` | 图片加载完再淡入；一运行就给 `<html>` 加 `fade-on` | CSS 只在 `html.js` 时才先隐藏图片，所以没有脚本时直接显示。有 `js` 却没有 `fade-on`（淡入脚本下载失败、出错）时，4 秒后照样显示出来。这个保险只给没有 `fade-on` 的页面：不然 4 秒以后才下载完的照片（慢网、懒加载）不会淡入（M2 质检问题 3） |
| 等高行 | 内联脚本，不打包（`RowsRuntime`，8.3） | `[data-rows]` 容器；格子 `[data-cell]` 上用 `style="--r: 1.5"` 写宽高比；排好后加 `data-laid` | 量容器宽度，用 `justifyRows` 算每行几张，写每格的 `flex`；窗口变化时重排 | CSS 按宽高比换行，除最后一行外都铺满 |
| 目录抽屉 | `drawer.js` | `[data-drawer-toggle]`（`aria-controls` 指向）、`[data-drawer]`；按钮文字槽里当前那个词 `[data-label]`，按钮上 `data-label-open`、`data-label-closed`（这一页语言的「关闭」「目录」） | 打开、关闭、焦点只在抽屉里循环、Esc 关闭、关上后焦点回到原处；打开、关上时换按钮上的字（格子宽度不变） | 按钮是指向 `#menu` 的链接，用 CSS `:target` 也能打开抽屉 |
| 「返回」（丁） | `back.js` | `a[data-back]`、`data-back-template`；`<html data-page-name>` | 见 8.4 | 写着「返回首页」的首页链接 |
| 单张大图 | `lightbox.js` | 见下面的说明 | 打开、左右切换、滑动、Esc、点任意处关闭；地址栏跟着换（第 6.2 节） | 格子是去单张大图页的普通链接 |
| 单张大图页 | `photo-page.js` | `main[data-photo-page]`（`data-photo-home`：这种语言的首页）；上一张、下一张 `a[data-photo-step]`，「关闭」`a[data-photo-close]` | ← → 和滑动去前后一张（`location.replace`，不加历史）；Esc、点任意处、「关闭」：从本站来的后退回上一页，从外面来的去所在列表（见下）；说明太高时照片缩小 | 都是普通链接 |
| 首图轮播 | `carousel.js` | `[data-carousel]`；幻灯片 `[data-slide]`（播报文字 `data-live`）、圆点 `[data-dot]`、左下角每一张的一组 `[data-now]`、暂停按钮 `[data-play]`（`data-state`，两种名字 `data-label-play`、`data-label-pause`）；顶栏 `[data-top]`（首页内联脚本切换 `.over`） | 自动播放、暂停、圆点、滑动、键盘；系统设置了减少动态效果时不自动播放 | 只显示第一张，带「进入系列」链接 |
| 系列卡片 | `deck.js` | `[data-deck]`；列表 `[data-deck-list]`、箭头那一组 `[data-deck-arrows]`（先写 `hidden`）、两个箭头 `button[data-step]`（-1、1） | 电脑上的左右箭头 | 原生横向滚动，箭头隐藏 |
| 切换语言 | 离开时 `lang-switch.js`；到达时内联的 `CarryRuntime`（`<head>` 一段、`<body>` 最后一段） | `a[data-lang-switch]`；各块上的 `data-key`；`<body>` 最后的 `#ag-end`；404 的语言按钮是 `[data-nf-swap]`，归 404 的内联脚本 | 记下看到哪里，新页面第一次显示前恢复；只给语言切换做跨页过渡（6.5） | 普通链接，整页打开，回到顶上 |

单张大图 `lightbox.js` 认的属性：
- 范围：`[data-lightbox="范围名"]`（`data-lightbox-lang`：范围名退回中文时的语言）里的 `a[data-cell]`；
- 格子上的文字（`PhotoCell.astro` 写）：
  - `data-title`、`data-caption`（几段，JSON 数组），各带 `-lang`；
  - 拍摄参数 `data-exposure`（焦距、光圈、快门、ISO）、`data-gear`（相机、镜头），JSON 数组，每一项一个元素，「·」由 CSS 加（DESIGN 3.11「拍摄参数」）；
  - `data-date`：拍摄年月，从哪里打开都有，大图里跟在标题后面（DESIGN 3.11 标题行，用户 2026-12-11 选了位置 1）；
  - `data-from-title`、`data-from-lang`、`data-from-href`：「来自 X」；`data-from-last`：X 的最后一个字（构建时由视图的 `lastGrapheme` 算好，按字形算，组合表情、带变音符的字母算一个）。大图把它和箭头包进一个不折行的 `.lb-end`，箭头是它的 `::after`，名字折成两行时箭头跟着最后一个字（DESIGN 3.11，质检 M3 问题 4，r2）。
  - 原来计划的一个 `data-meta` 拆成了上面几个：拍摄参数要分两行、每项一个元素，年月跟在标题后面，「来自」单独一行。
- 格子里的 `<picture>`：大图复制一份，去掉懒加载，换上自己的 `sizes`（5.3）；
- 外壳（`[data-lb]`）上的模板：`data-position-template`（「{i} / {n}」）、`data-live-open`、`data-live-open-touch`（手机上打开时只念「第 n 张，共 M 张：标题。」，不念电脑上的操作说明；看显示的提示是不是手机的那一段来分，r2。横屏排法里只有触屏才显示手机那句，电脑窗口矮时念整句，r3）、`data-live-switch`（读屏播报）、`data-title-sep`、`data-from-template`（「来自 {t}」）；外壳里每一块的钩子都是 `data-lb-*`。

**界面文字都在 HTML 上**：
- 大图的「关闭」「上一张」、读屏说明、「第 {i} / {n} 张」的模板，都由 `Lightbox.astro` 按页面语言写在外壳上；
- 格子上的标题、说明本来就是这一页的语言；
- 所以脚本里一个中文、英文字都没有，加语言时脚本不用改。

**大图和后退**：PLAN 记录了第 4 版原型的要求：从大图里点「来自 X」跳走后，浏览器后退回来时大图不能还开着。另外，后退记录里不能多出重复的一条。

- **打开**：`pushState` 到 `/p/<id>/`，历史是 [A, A 的大图]。左右切换只 `replaceState`，不加记录。
- **关闭**（「关闭」、Esc、点任意处）：`history.back()`，回到 [A]。按浏览器的后退键效果一样（`popstate` 时关上大图）。
- **从大图里点链接离开**：
  - 大图开着时页面其他部分是 `inert` 的，能点的链接只有大图里的「来自 X」。
  - `lightbox.js` 只拦截普通的左键点击（没按 Ctrl、Cmd、Shift、Alt）：先 `replaceState` 把当前这条记录的地址换回 A，再 `location.replace(X)`。X 替换掉了当前这条记录，历史是 [A, X]。
  - 从 X 后退，回到 A，大图关着；再后退就离开 A，不会在 A 停两次。
  - X 的来源页是 A 的地址，所以 X 上的「返回」写的是 A 的名字，点了也回到 A。
  - 按着 Ctrl、Cmd 等点击时不拦截，照常在新标签页打开，原来的大图不动。
- **从缓存恢复页面时**（`pageshow`）：按当前地址校正大图的开关。是 A 的地址就关着，是 `/p/<id>/` 就打开那一张。
- **单张大图页的「关闭」**（DESIGN 3.11）：从本站来的后退，规则和「返回」一样（`lib/back-target.js`：同源的来源页，历史多于一条，刚切换了语言的不算，来源页就是这一页自己的也不算，这时直接去所在列表，r2）。另外两种也算从本站来的：
  - 这一条记录是大图开着时留下的（`history.state.lightbox`，大图开着时刷新了）；
  - 从上一张、下一张换过来的：换过来时来源页是上一张，认不出最早从哪来，所以换之前把结果记进 `sessionStorage`（`page-memory.js` 的 `passClose`），新页面认出来源页就是记下的那一页才用（`takeClose`，读了就删）。
  - 所以从大图刷新、再切换语言以后，「关闭」去另一种语言的所在列表。
- **大图开着时刷新**：刷新出来的是单张大图页。历史里 A 那一条和大图那一条原来共用一个文档，刷新换掉的是这个共用的文档，所以从单张大图页后退到 A 只换地址、不换内容。`photo-page.js` 在 `popstate` 时发现地址变了就重新读一遍（M3 实测 Chrome 是这样）。单张大图页上 Esc、「关闭」：历史状态里有 `lightbox` 就后退回 A，否则去所在列表。
- **没选的做法**：先 `history.back()` 再跳。要等 `popstate` 回来才能跳，两次导航，时序靠不住。
- **M3 的测试用例**（质检在 Chrome 和 Safari 上各走一遍，手机也走一遍）：
  1. 打开大图 → 点「来自 X」→ 后退：回到 A，大图关着，滚动位置不变；
  2. 接着再后退：离开 A，不会在 A 停两次；
  3. 打开大图 → 左右切换几张 → 后退：大图关上，不会一张一张退回去；
  4. 按着 Cmd（Windows 上 Ctrl）点「来自 X」：新标签页打开，原来的大图还开着；新标签页里的「返回」写「返回首页」（第 8.4 节）；
  5. 打开大图 → 点「来自 X」→ 在 X 上点「返回」：文字是 A 的名字，回到 A。

共用的小工具 `client/lib/`（不是行为，没有自己的 `data-` 属性）：
- `modal.js`：焦点循环、`inert`、锁定滚动。抽屉和大图都用，按计数锁定滚动，两个同时打开也不冲突。
- `swipe.js`（M3 从 `carousel.js` 搬出来）：什么算左右滑动（横向超过 40px、是竖向的 1.5 倍以上）、什么是普通点击。轮播、大图、单张大图页共用。
- `fit-caption.js`（M3）：说明太高时照片缩小。量说明的高度写进 `--capH`，CSS 用它算照片区，最多量三遍（换行会跟着宽度变）。量的是不缩放时的高度：大图刚打开时照片和说明还在从 .985 放大，量到的高度要除掉说明和外面各层的纵向缩放（读 `transform` 的矩阵，动画进行到一半时也对），不然开着的大图比单张大图页量小 1.5%（质检 M3 供参考 5，r2 改）。CSS 把 `--capFit` 设成 `0` 时不量、用 CSS 里写的 `--capH`（手机横屏，见下面）。
- `lightbox-text.js`（M3）：读格子上的 JSON 数组、填读屏播报的模板。标题退回了中文（格子上有 `data-title-lang`）时不念标题（M5 质检 F 轮）。纯函数，有单元测试。
- `page-memory.js`：在 `sessionStorage` 里记「哪个网址叫什么名字、是哪种语言」（名字里退回中文的那一段也记下，M5）；还管切换语言的那条记录：行为在这里登记要带过去的状态，`lang-switch.js` 点的时候统一收集（6.5）。

**手机上的大图（r2，质检 M3 问题 1–3；r3，r2 质检的 3 条；DESIGN 3.11、2.8）**：全在 `styles/lightbox.css`，大图和单张大图页共用，不靠脚本（只有横屏排法下的键盘在 `lightbox.js` 里）。
- **横屏**：`(orientation: landscape) and (max-height: 500px)`，盖过 720 那条。顶上一行 48px（`--lbTop`），提示回到顶上一行中间。提示用哪句看是不是触屏（r3）：`hover: none` 用手机那句，`hover: hover`（电脑窗口矮到用这种排法）用电脑那句，又矮又窄（720 宽以下）时把 720 那条换回来；`--side: 72px`，按钮上下居中、离边 12px；`--capH` 固定 36px（`--capFit: 0`，不量），照片宽 = min(屏宽 − 144, (屏高 − 108) × 宽高比)，和 DESIGN 3.11 的表一样。说明放不下时照片区（`.lb-main`）上下滚，最下面 16px 用遮罩淡出（遮罩的不透明色是 `tokens.css` 的 `--mask-solid`），照片 `margin-block: auto` 放得下时上下居中；换张时脚本把照片区滚回顶上。单张大图页不滚照片区、不淡出，整页往下滚。`sizes` 加了同一个公式（`StaticLightbox.astro`、`lightbox.js` 的 `widthFor` 量的就是 CSS 算出来的宽）。
- **横屏的键盘**（r3，r2 质检问题 2）：这种排法在电脑上也会用，说明藏在照片区下面。大图开着、焦点不在照片区里（在大图本身、「关闭」、上一张 / 下一张上）时，`lightbox.js` 的 keydown 把 ↑ ↓（40px）、Page Up / Page Down（照片区高度的 87.5%）、Home / End 交给照片区 `scrollBy`（`SCROLL_KEYS`），和浏览器自己滚页面的步子一样。焦点在照片区里（「来自」链接）时不拦，浏览器自己会滚。别的排法下照片区不能滚，按了什么也不发生（后面的页面本来就锁着）。不加 Tab 停靠点，所以 axe 的 `scrollable-region-focusable` 还会报这一条，DESIGN 3.11 定为已知。单张大图页不用：横屏时整页滚，浏览器自己会滚。
- **竖着（≤ 720）**：上一张、下一张移到底部，离底边 40px、左右 `--pad`；提示夹在两个按钮中间（左右 `--pad + 56px`，中线和按钮对齐），分成「左右滑动切换 ·」「点任意处关闭」两段，各自不折行，放不下时在「·」后面换行。电脑那句也分两段（`ui.js` 的 `browseHintKeys`、`browseHintClick`，r3），横屏排法里会用到。
- **顶上一行**：范围名包在一层 `span` 里（`Lightbox.astro`、`StaticLightbox.astro`），≤ 720 时、横屏时不管多宽（r3）最多两行（行高 1.3、`text-wrap: balance`，第二行末尾省略号），整块和顶栏上下居中；间距 16→12、12→10，「n / N」跟在右边不折行。两种情况写成一条规则（`@media (max-width: 720px), (orientation: landscape) and (max-height: 500px)`）。≤ 360 宽「关闭」只留 ✕（字视觉隐藏，读屏照样念，44×44）。
- **横屏顶上一行放不下时**（r3，r2 质检问题 1）：提示 `min-width: min-content`，最窄是两半里宽的那一半，不再缩到比字窄、压到语言按钮和「关闭」上（全站有 `* { min-width: 0 }`）；由范围名让位，先折两行、再加省略号。纯 CSS。

**和原型的不同**：原型的翻页是脚本在一个页面里换照片。正式网站改成每页一个网址（8.5），所以「翻页」不再需要脚本。

### 8.3 等高行：一段内联脚本，在第一次绘制前排好

- **为什么不在构建时算**：每行放几张取决于容器宽度，构建时不知道。给几种常见宽度各算一份的话，手机、平板、窗口拖动都对不上，HTML 也会变大。
- **为什么不能只用 CSS**：纯 CSS 的弹性换行做不到「最后一行也铺满」，而 F1 要求「右下角不能空一块」。

**做法**：
1. **构建时**：只输出每张照片的宽高比（`--r`），图片按比例占好位置，所以没有图片撑开后的跳动。
2. **没有脚本时**：CSS 按宽高比换行，除最后一行外都铺满，照片完整、不裁切。
3. **有脚本时：每页一段内联脚本，所有事都在里面**：
   - 内容由两个源文件拼成：
     - `src/core/justify.js`：算每行几张，单元测试测的就是这一份；
     - `src/client/rows-runtime.js`：量容器宽度、读每格的 `--r`、写每格的 `flex`；窗口宽度变化时用 `ResizeObserver` 重排。
     - 排好以后，比构建时估的宽（`min(整屏宽, 宽高比 × data-rows × H)`，`data-rows` 是 `image-presets` 的 `ROWS_ESTIMATE`）还宽的格子，把 `<source>`、`<img>` 的 `sizes` 改成实际的像素宽，原来的记在 `data-sizes`；不再更宽时改回去（`fitSizes`）。在懒加载开始之前改，懒加载的图只下载一次（M2 质检问题 1）。手机上脚本不接手，`sizes` 是构建时按顺序算好的（5.3）。
   - `RowsRuntime.astro` 把它放进 `<head>`，**每页只输出一次**。只有用到等高行的模板（首页、系列页、全部照片）才放 `RowsRuntime`。
   - 每个等高行容器后面**只放一行调用**：`<script>self.__agRows&&__agRows(document.currentScript.previousElementSibling)</script>`，87 字节（`self.__agRows&&`：头部那段没运行时，这一行也不报错）。全部照片每个年份组是一个容器，也只是一行，不会各内联一份。
   - 容器一出现就排好，浏览器第一次绘制时已经是对的。
   - **不再打包 `rows.js`**，`justify` 也只下发这一次。
4. **宽度 ≤720px**（原型定的）：脚本不接手，CSS 已经能行行铺满。断点从 CSS 变量读（第 7.4 节）。

**`export` 怎么处理**：
- 两个源文件都写成普通的 ES 模块（`export function …`），单元测试直接 `import`。
- `RowsRuntime.astro` 用 Vite 的 `?raw` 读进源码，构建时把行首的 `export ` 剥掉，拼起来，最后加一句 `installRows(justifyRows, window)`。
- 为了让这一步靠得住，`architecture.test.mjs` 检查这两个文件：没有 `import`；顶层只有 `export function`；剥掉以后能用 `new Function` 直接运行。
- 构建时压缩（M5，7.3）：两个文件合起来 3,975 字节，压缩后 2,614。源码不变。

**先隐藏、排好再显示**：
- 有脚本时，CSS 让还没排好的容器先不显示，但占着位置：`.rows-on [data-rows]:not([data-laid]) { visibility: hidden }`。排好以后，脚本给容器加 `data-laid`。
- `rows-on` 这个类由内联脚本自己加到 `<html>` 上。所以脚本没运行时什么都不隐藏。
- 每次排版都写在 `try … finally` 里，出错也加 `data-laid`，照片退回 CSS 的样子显示。
- 页面读完时（`DOMContentLoaded`）再把还没排的容器补排一遍。万一哪个容器后面漏了那一行调用，也不会一直看不见。
- 正常情况下调用紧跟在容器后面、同步执行，「隐藏」的那一刻根本画不出来。它防的是第一次绘制之后才排好的情况，例如字体晚到、出现滚动条改变了宽度。

**实验验证**：Astro 7 能用 `?raw` 把源码原样内联进页面，并且同步执行（附录 B 第 8 项）。

**M2 的实现**：
- **基准行高 H 从 CSS 来**：容器里放一个看不见的 `.probe`，高度是 `--rows-h`，脚本量它。H 只写在 `tokens.css`。
- **每格写 `flex`，不写像素**：`justifyRows(ratios, { width, gap, targetHeight: H })` 给出每行几张，`rowFlex` 把每格写成 `grow grow calc((100% - (k-1) × 间距 - 1px) × r / 这一行的 r 之和)`。宽度用百分比写，所以 `ResizeObserver` 来得晚一点也不会溢出；`grow` 补上那 1px，每行正好铺满（包括最后一行）。
- **CSS 退路**（没有脚本、脚本出错、宽度 ≤720px）：每格 `flex: (r×100) 1 (r × --rows-h)`，容器最后放一个弹簧占住最后一行的空白，最后一行不会被拉大；单张高度不超过 `--rows-cap`（电脑 1.5 H，手机 75svh）。脚本排好时加 `.jr`，去掉弹簧和高度上限。
- **图片裁切**：格子用容器查询，`img` 的高度是 `min(100cqi / r, --cap)`、`object-fit: cover`。正常情况下不裁；只有退路里超过上限的竖图会上下裁一点。
- **行高的范围**：DESIGN 4.1 的 0.7–1.45 H 是算法里的重罚，不是绝对不允许。照片少、比例一样时，怎么分都可能超出（例如 5 张 3:2 横图在 1280 宽：3 + 2，第二行 1.57 H，原型也一样）。`check:browser` 只在「有一种分法能都在范围里，算法却没选」时算错，否则记为备注。
- **点照片去哪**（组长定：甲）：M2 还没有单张大图页和大图，格子链接到这张照片最大的图片文件，也就是母版图本身（长边不超过 2400、去掉了元数据）。不加 `aria-haspopup`，鼠标不变放大镜。**M3 改了**：格子链接单张大图页（`routes.photo(id)`，只在 `views/cells.js` 里定），有脚本时打开大图、加 `aria-haspopup="dialog"`、鼠标是放大镜；`imageUrl`、`resolveImageUrl` 去掉了。M3 改成 `routes.photo(id)`，母版图就不再进 `dist/`（5.3）。
- **在照片中间切换语言**：每格的 `data-key` 是 `p:<id>`，两种语言的格子顺序一样，切过去以后同一张照片离顶端的距离不变（6.5）。

**M2 必测**（除 Lighthouse 外都已自动化）：
- 先隐藏、排好再显示：慢网、刷新、从别的页后退回来时，格子都不会先以 CSS 的样子闪一下再变。`check:browser` 在每一帧画之前看一眼，没排好的容器不能是显示着的；
- 出错的路径：故意让排版函数抛错，或者删掉一个容器后面的调用，照片照样显示出来。`check:browser` 的本地服务器带 `?break=throw`、`?break=nocall` 时故意改坏网页；
- 每行铺满（包括最后一行）、同一行等高、电脑上每行张数和算法一样：`check:browser` 在 320、390、1280、2560 宽量每个系列页，再在页面里复制出一个 60 张的长等高行（真实的系列最多 7 张）；判断写在 `scripts/lib/verify/rows-layout.js`，有单元测试；
- 在照片中间切换语言，同一张离顶端的距离差不超过 1px：`check:browser`，1280、390 宽；
- Lighthouse 量 CLS < 0.1：首页、系列页、全部照片，手机和电脑都量（质检）；
- 每页最多一段等高行脚本，每个 `[data-rows]` 后面紧跟一行调用：`verify-dist` 检查（第 12 节）。

### 8.4 「返回」（丁）：上一页的名字从哪来

**定稿原型（第 6 版）的行为**：
- 原型：页头标题上方一个「返回」，页面最底下一个，两个一样。2026-12-11 用户两次改（DESIGN 3.8）：先改成页尾那个跟着走、同一时间只出现一个（r2），再改成只留屏幕左下角一个、一直显示（r3 第二步），见本节末尾。
- 文字写出回到哪里，例如「返回首页」「返回全部系列」「返回上海 · 夏夜」；认不出上一页时只写「返回」。
- 从本站来的，点了就 `history.back()`，回到上一页原来的滚动位置。
- 从外面直接打开的，去首页；没有脚本时，就是写着「返回首页」的首页链接。

**原型怎么认出上一页**：每页放一张「全站页面路径 → 名字」的表（`#ag-names`），用 `document.referrer` 按完整路径去查。

**正式网站里这张表从哪来、包括哪些页面**：三个做法比较：

| 做法 | 表从哪来 | 问题 |
|---|---|---|
| 甲 照原型：每页内联全站名单 | 构建时由网址表生成，写进每一页 | 单张大图也有自己的网址，两种语言加起来，500 张时约 1100 个网址，每页多出几十 KB，几乎都用不上 |
| 乙 全站名单单独一个文件，用到时再取 | 构建时生成 `names.json`，`back.js` 加载后去取 | 每次打开页面多一个请求；取到之前「返回」的文字会跳一下 |
| **丙 每页只写自己的名字，浏览时记下来（采用）** | 每页的 `<html data-page-name>`（来自视图的 `pageName`）；`page-memory` 在这一页打开时，把「路径 → 名字、语言」记进 `sessionStorage` | 只认得这个标签页里看过的页面。但「返回」本来就只回到上一页，上一页一定是刚看过的，所以实际上认得出的和甲一样多 |

采用丙。细节：
- **什么时候后退**（DESIGN 3.8）：两条都满足才拦截点击、`history.back()`：
  1. 来源页是本站：同源，并且在 `/afterglow/` 下面；
  2. 这个标签页的浏览历史多于一条（`history.length > 1`）。
  3. 来源页不是这一页的另一种语言版本，也不是这一页自己（完整路径相同，例如在这一页上又打开了这一页；DESIGN 3.8，2026-12-11 补）。不然全部照片页上会写「返回全部照片」，指的是自己。单张大图页的「关闭」用同一个函数，规则一样。
- **否则保留构建时写好的链接**：「返回首页」，去这种语言的首页。例如：
  - 从外面直接打开、手输网址；
  - **在新标签页里打开**（Cmd/Ctrl 点击、右键「在新标签页中打开」）：来源页是本站，但这个标签页没有上一页，`history.back()` 点了没反应，所以不后退；
  - **刚切换了语言**：上一页是另一种语言，也就是这一页的另一种语言版本（DESIGN 3.8）。否则英文页上会出现「Back to 湾区 · 暮色」，点了还会切回中文。
- **刷新以后**（r2，质检复现：首页 → 上海 · 夏夜 → 打开第 4 张 → 刷新 → 「关闭」）：Chrome 刷新时把来源页换成这一页自己，按上一条就认不出上一页了。所以 `page-memory.js` 的 `pageReferrer` 在页面第一次带着正常的来源页打开时，把「这一页的路径 → 来源页」记进 `sessionStorage`（`ag:from`，最多 200 页）；以后发现来源页就是这一页自己，就用记下的那个，没有记录才按上一条走。`back.js` 和单张大图页的「关闭」（`photo-page.js`）都先过这一步。大图开着时刷新、后退回系列页时，系列页重新读一遍（8.2），也就认得出它真正的上一页（首页、全部系列）。
- **后退时写什么**：「返回」加上一页的名字；上一页是本站但没记过名字（例如 404），只写「返回」，照样后退。
- **名字从哪来、包括哪些页面**：所有有 `data-page-name` 的页面都会被记下来，包括首页和精选各页、系列页、全部系列、全部照片各页、关于、单张大图页。精选第 N 页叫「首页」，全部照片第 N 页叫「全部照片」（DESIGN 第 9 节第 7 条）。在页面里打开大图、换到下一张时，大图脚本也把 `/p/<id>/` 记一次。404 没有名字，不记。
- **怎么比对**：取来源页地址的路径部分（去掉 `?` 和 `#` 后面的），在记录里查。只看路径，所以不会出现原型里「`index.html` 和 `/` 对不上」的问题，翻页链接带的 `#featured` 也不影响。
- **两种语言**：名字天然是那一页自己的语言，所以不需要两份名单。
- **名字退回了中文**（M5 质检 F 轮，DESIGN 第 8 节第 7 条，任务书第四批「8 的补充」）：每页的名字只有一种语言。英文页上系列名、照片标题没有英文时，名字是整个中文名（系列页、只有中文标题的照片），`<html>` 上另写 `data-page-name-lang`（名字自己的 `lang`）；没有标题、系列名又只有中文的照片不夹中文，写「Photo 4 in this series」（和替代文字的退路同一句；`<title>` 照旧「Photo 4 in 上海 · 夏夜」）。`page-memory` 把名字的 `lang`（`nameLang`）和页面的 `lang` 分开记：认来源页是不是另一种语言（`back-target.js`）只看页面的 `lang`，不然从英文的「上海 · 夏夜」进下一页会被当成刚切换了语言；`back.js` 写「Back to 〔名字〕」时把名字包进带 `nameLang` 的 `span`。
- 「返回」的文字模板（「返回{名字}」「Back to {name}」）由组件按页面语言写在链接上，`back.js` 只填名字，写进链接里的 `span.t`（直接写链接的 `textContent` 会把这层冲掉，省略号就没了）。
- **切换语言后不记切换前从哪里来**（DESIGN 第 9 节第 13 条）：已定，不做（组长 2026-12-10）。切换后的第一页照上面的规则写「返回首页」。

每页只多一个属性，不需要全站名单。

**左下角的「返回」（r3 第二步，DESIGN 3.8，用户 2026-12-11 第二次改）**：每页只有一个「返回」，屏幕左下角的玻璃胶囊，一直浮着。代替 r2 的「页头一个、页尾一个跟着走」。
- 由 `BackPill.astro` 输出，`Base` 在有 `meta.back` 时把它放在 `<main>` 最前面：系列页、全部系列、全部照片、关于。首页、404、单张大图页没有。
- **只靠 CSS，没有脚本也一样**：`.back-pill` 是 `position: fixed; left: var(--pad); bottom: calc(20px + env(safe-area-inset-bottom))`，层级 `--z-back`（20），最宽是屏幕减去两边 `--pad`。不随滚动出现、消失，滚到底也不停靠；没有透明度、`visibility`、过渡。r2 的 `PageEnd.astro`、`page-end.js`、页头的 `.back-top`、`BackLink.astro`、`--t-back` 都删了。
- **在 `<main>` 最前面**：Tab 顺序是字标 → 语言 → 目录 → 「返回」→ 内容，读屏从头读也先读到它，和以前页头那个的位置一样；它一直在屏幕上，Tab 到它时页面不动。目录、大图打开时 `<main>` 是 `inert`，它点不到、Tab 不到；层级也在遮罩（35）和大图（50）下面。
- **不带 `data-key`**：切换语言时挑屏幕上最上面的 `data-key` 当参照（6.5），它不跟着页面走，不能当参照。r2 页尾那个带着 `data-key="back"`，手机横屏时会被挑中，切换以后照片的位置偏了；`keys.js` 的块名里也去掉了 `back`。
- **名字太长**：字包在 `span.t` 里（`min-width: 0; overflow: hidden; text-overflow: ellipsis`），放不下时显示省略号。r2 的字直接写在 `inline-flex` 的链接里，`text-overflow` 不起作用，被直接切掉。不另加宽度上限：320 宽的英文页上一页是长系列名时 280px、省略号，390 宽放得下（307px）。
- **盖住的内容**：有它的页面，`Footer` 的 `pill` 把页脚下内边距从 40px 改成 `calc(84px + env(safe-area-inset-bottom))`（胶囊 44 + 离底 20 + 间隔 20），滚到底时页脚那一行到胶囊 20px；页脚上边距回到 `--gap`。页面中间时胶囊盖住左下角那张照片的一角，往下滚就露出来，不另外处理。
- **键盘**：`html:has(.back-pill)` 加同样的 `scroll-padding-bottom`，浏览器把 Tab 到的照片滚进来时底部留出胶囊的位置；不要求有脚本。
- **标题离顶栏**：页头没有了「返回」那一行，上内边距改成 `clamp(72px, 9vw, 136px)`，和首页每一块一样（390 宽 72px、1280 宽 115px）。404 页头上面是「404」小字（`top` 插槽，`.with-top`），还是 `clamp(48px, 8vw, 120px)`，`--back-lift` 留给它。

### 8.5 精选、全部照片的分页：每页一个网址

**建议静态生成**：
- 精选第 1 页是 `/afterglow/`，第 2 页起是 `/afterglow/page/2/`；全部照片是 `/afterglow/all/`、`/afterglow/all/2/`；英文版同样加 `/en/`。
- 每页放几张由 `core/paginate` 在构建时算好，规则只写一次：每页 N 张，最后一页不到三分之一并入前一页；全部照片不把一年切出一小截。
- 这些规则只看宽高比、不看屏幕，所以每页的内容在任何设备上都一样，可以静态生成（原型的注释里也是这样设计的）。分页和语言无关，所以中英两边每页的照片完全一样，语言按钮能准确对应到同一页。

好处：
- 没有脚本也能翻页；
- 每页能分享、能被搜索引擎收录；
- 浏览器的后退、前进自然就对；
- 不用写翻页脚本。

另外两点：
- **翻页后停在「精选」开头**（原型的行为）：精选第 2 页起和第 1 页结构相同，也有首图轮播和系列卡片（DESIGN 第 9 节第 8 条）。翻页链接带锚点 `#featured`，打开后直接停在精选开头；全部照片的翻页链接带 `#by-date`。锚点名只在 `views/pager.js` 里写一次（第 6.1 节）。
- **大图只在当前页的照片里切换**（原型的行为）：不跨页（决定 7）。

### 8.6 性能预算

| 项目 | 预算 | 怎么保证 |
|---|---|---|
| Lighthouse 性能、无障碍、最佳实践、SEO | 手机和电脑都 ≥ 90 | 质检每个模块量一次，中英文页各抽几页 |
| CLS | < 0.1 | 图片按比例占位；等高行同步排版（8.3） |
| LCP | 每页最先看到的那一块不懒加载 | 视图给每张图写好 `loading`、`priority`：<br>• 首页第 1 页：首图第一张 `fetchpriority="high"`；<br>• 精选第 2 页起（翻页停在精选）、系列页、全部照片各页、全部系列：第一块的前 `EAGER_COUNT` 张不懒加载，第 1 张加 `fetchpriority="high"`。精选第 2 页起的首图第一张也不懒加载，但不加优先；<br>• 其余都懒加载。<br>`EAGER_COUNT` 先定 6，在 `image-presets.js`，M2 按实测调 |
| 脚本 | 每页合计 ≤ 28KB，按 `dist/` 里实际发出去的字节算（打包的、内联的都是构建压缩过的，不算 gzip）。<br>• 算法：页面里的内联脚本 + 页面引用的脚本文件 + 这些文件 `import` 的公共文件（构建拆出来的 `page-memory`、`modal`、`swipe`……），一直往下找，每个文件每页只算一次；<br>• 由来：原来是 20KB。M3 的大图脚本跟首页一起加载，起初只算了页面上直接引用的文件，以为首页约 22KB，放宽到 24KB；M3 改成连 `import` 的公共文件一起算，首页实测 26.7KB（压缩后约 9.1KB），组长 2026-12-11 定为 28KB。没选：大图脚本等点了照片再下载（第一次打开大图会慢一下）；<br>• M3 实测（压缩前）：首页 26.7KB，其中内联 10.2KB；系列页、全部照片 20.9KB；单张大图页 10.1KB。首页 Lighthouse 手机性能：中文 95、英文 97（13.8.0，3 次取中位）；<br>• r2 实测（压缩前）：首页 27.65KB（多了约 1KB：刷新后认出上一页 0.37KB、大图的「来自」箭头和手机读屏 0.35KB、`fit-caption` 除掉缩放 0.23KB，都已经是构建压缩过的；离 28KB 只剩约 0.35KB）；系列页、全部照片 22.6KB（另外多了跟着走的「返回」的脚本，约 0.8KB）；全部系列、关于 11.2KB；单张大图页 10.8KB；<br>• r3 实测（压缩前）：首页 28,528 字节（27.86KB，多了 211 字节：横屏排法下键盘滚照片区，DESIGN 估约 190；离 28KB 还剩 144 字节）；系列页、全部照片 23,387 字节（22.84KB）；全部系列、关于、单张大图页不变。提示拆成两段、横屏顶上一行都只改了 HTML 和样式；<br>• r3 第二步实测（压缩前，「返回」只留左下角一个）：首页 28,506 字节（`back.js` 改成写进 `span.t`，少了 22 字节；离 28KB 还剩 166 字节）；系列页、全部照片 22,616 字节（22.09KB），全部系列、关于 10,706 字节（10.46KB），都少了 771 字节（删了 `page-end.js`，`back.js` 也少 22）；单张大图页 11,051 字节（少 22）；<br>• M5：内联脚本也在构建时压缩（7.3），用 Vite 自带的压缩器，没有新加依赖（原来以为要加）。实测（字节，压缩内联脚本前 → 后）：首页 28,506 → 25,313（24.72KB，离 28KB 还剩 3,359 字节）；系列页、全部照片 22,616 → 20,141；全部系列、关于 10,706 → 9,592；单张大图页 11,051 → 9,937；404 只算内联的 5,430 → 3,974。原来估的「压缩后首页约 23.5KB」是把调用里的名字也改短、按 esnext 合并写法的结果，现在留着这几个名字、按 Vite 默认的目标浏览器 | `verify-dist` 统计并检查；首页中英文的 Lighthouse 手机分照样 ≥ 90 |
| 样式 | 每页合计 ≤ 40KB | 同上 |
| 单页 HTML | ≤ 150KB | 同上（全部照片每页 24 张，远低于这个数） |
| 整站 | ≤ 950MB（GitHub Pages 上限 1GB） | 第 5.3 节 |

---

## 9. 扩展场景走查

每个场景写三件事：**改**（已有文件要动的地方）、**加**（新文件）、**不动**。

**1. 照片从 17 张到 500 张，系列从 3 个到 40 个**
- 改：只改 `afterglow.json`，放进新照片。
- 加：无。
- 不动：全部代码。
- 说明：
  - 分页、目录的前 X 个、「查看全部」都是现成的规则；
  - 同步只处理新照片，构建有图片缓存；
  - 体积预算在 `verify-dist` 里盯着，大约 1000 张前会提醒；
  - 页面数是「照片数 × 语言数」量级（500 张约 1000 个单张大图页），HTML 很小，构建很快，图片两种语言共用；
  - 配置文件变长：编辑器折叠加搜索文件名就够了。真的太长，再按 4.1 节拆出 `photos.json`，只改 `read-config`；
  - 单个系列很长（几百张）：照片都是懒加载，一页也能放。以后要分页，就在 `views/series.js` 里调同一个 `pageSizes`，在 `routes.js` 里加系列的第 n 页。

**2. 一张照片同时属于 3 个系列**
- 改：只改 `afterglow.json`：在 3 个系列的 `photos` 里都写上它；想指定「来自哪个」就写 `mainSeries`。
- 加：无。
- 不动：全部代码。网址不变（方案 B）。

**3. 每页从 24 张改成 30 张；目录从列 8 个改成列 10 个**
- 改：只改 `afterglow.json` 的 `settings.featuredPerPage`、`allPhotosPerPage`、`drawerSeries`。
- 加：无。
- 不动：全部代码。

**4. 新加一种页面：按「地点」或「标签」浏览**
- 改：
  - `src/model/photo-text.js` 加一个字段 `place`（可以写两种语言，配置和发布数据共用这个定义）；
  - `src/core/routes.js` 加 `place(id)`，顶层网址段 `place` 加进 `TOP_SEGMENTS`（系列 id 的占用名单自动跟上；漏写了架构测试会报）；
  - `src/views/pages.js` 的网址表里加一行；
  - `src/pages/[...path].astro` 的登记表里加一行；
  - 要放进目录的话，`src/views/chrome.js` 加一行入口。
- 加：
  - `src/views/places.js`：按地点分组，用现成的 `photoCell`、`pageSizes`、`pickText`；
  - `src/templates/PlacePage.astro`：用现成的 `PageHead`、`JustifiedRows`、`Pager`；
  - 两种语言的「地点」二字加进 `src/i18n/ui.js`。
- 不动：
  - sync 流水线：文字字段整体带过去；
  - 其他视图、所有组件；
  - 所有浏览器脚本：大图、返回都按 `data-` 属性自动生效，等高行用现成的 `RowsRuntime`；
  - 英文版：自动有，因为网址表对每种语言都生成。

**5. 英文版**（任务书原来写「以后加」，补充 1 改为第一版就做）
- 第一版就做，结构见第 6.3、6.4、7.1 节。中英文切换用到的地方：
  - `src/i18n/`：支持的语言、两种语言的界面文字；
  - `src/model/localized.js`：文字的形状；
  - `src/views/text.js`：取文字、缺了退回；
  - `src/core/routes.js`：语言前缀；
  - `views/meta.js`：`hreflang` 和语言按钮；
  - `LangSwitch.astro`；
  - `astro.config.mjs` 的站点地图选项；
  - 404 的两块。
- 图片处理、浏览器脚本、所有其他组件都没有为了语言写任何东西。
- **以后再加第三种语言（比如日文）要改什么**：
  - 改：`src/i18n/locales.js` 加一行 `ja`；`src/i18n/ui.js` 加一份日文界面文字（类型检查会逼着把每一条都写上）；`LangSwitch.astro`（两种语言是一个按钮，三种语言可能要变成一个小菜单，由设计定）。
  - 加：无。
  - 自动跟上（因为都从 `locales.js` 读）：配置里文字可以写 `"ja"`、系列 id 不能叫 `ja`、网址 `/afterglow/ja/…`、`hreflang`、站点地图、404（多一块）。
  - 用户：在 `site.languages` 里加 `"ja"`，写日文内容。

**6. 加访问统计（GoatCounter）这类第三方小部件**
- 改：
  - `config-schema.js` 加 `analytics: { goatcounter: "名字" }`（可选）；
  - `Base.astro` 的 head 里加一行 `<Analytics />`；
  - `verify-dist` 允许的外部脚本域名加 `gc.zgo.at`（同样从发布数据读）。
- 加：`src/components/Analytics.astro`（没配置时什么都不输出）。
- 不动：其他一切。
- 注意：FEATURES 第 3 节写着第一版不做访问统计。这里只是说明结构上容易加，现在不做。

**7. 换图片格式，或者加一档尺寸**
- 改：只改 `src/model/image-presets.js`。
- 加：无。
- 不动：
  - sync：母版图不变，不用重新同步；
  - 视图、组件；
  - 脚本：大图直接用格子上的 `srcset`。
- 说明：构建时会重新生成网页图，第一次会慢一些。体积预算会告诉你加了这一档以后还有多少余量。
- 例外：如果改的是**母版图**的长边或质量，就改 `site.config.mjs` 的 `PHOTO_PIPELINE`。下次 `sync` 会自动重新处理全部照片（M0 已有的「处理参数变了就重新处理」）。

**8. 主页、博客上线后，目录和页脚里出现它们的入口**
- 改：只改 `afterglow.json` 的 `links`，例如 `[{ "label": { "zh": "主页", "en": "Home" }, "url": "/" }, { "label": { "zh": "博客", "en": "Blog" }, "url": "/blog/" }]`。
- 加：无。
- 不动：全部代码。`verify-dist` 允许的跨站链接也从 `links`（和 `about.contacts`）读。
- 这符合 INTEGRATION 第 4 节「还没上线的站先不显示入口」。

| 场景 | 只改配置 | 只改一个文件 | 加文件 + 改几处登记 |
|---|---|---|---|
| 1 照片和系列变多 | ✅ | | |
| 2 一张照片在 3 个系列 | ✅ | | |
| 3 每页张数、目录个数 | ✅ | | |
| 4 新页面类型 | | | ✅ 加 2 个，改 4–5 处 |
| 5 再加一种语言 | | | 改 2 个文件 + 语言按钮，其余自动跟上 |
| 6 第三方小部件 | | | ✅ 加 1 个，改 3 处 |
| 7 图片格式和尺寸 | | ✅ `image-presets.js` | |
| 8 另外两个站上线 | ✅ | | |

---

## 10. M0 改造方案

### 10.1 每个现有部分怎么处理

| M0 的部分 | 处理 | 去向 |
|---|---|---|
| `scripts/lib/cli-options.mjs`、`preflight.mjs`、`heic.mjs`、`photo-errors.mjs` | **保留** | 挪进 `scripts/lib/`、`scripts/lib/photos/` |
| `scripts/lib/pipeline.mjs`、`exif.mjs` | **保留，小改** | 母版图文件名带指纹；多输出平均色；EXIF 白名单加拍摄时间（已有 `formatDate`） |
| `scripts/lib/scan.mjs` | **改写** | → `photos/scan.js`：扫描任意层文件夹、不读 `.md`、不管系列。保留扩展名分类、重名检测；`photoIdFromFilename` 移到 `core/ids` |
| `scripts/lib/text-file.mjs` | **删除** | 配置改成 JSON。日期规则移到 `core/dates`，问题 18 的用例一起搬过去；引号、分隔线那些规则不再需要 |
| `scripts/lib/sync-core.mjs` | **拆开** | → `read-config`、`plan-catalog`、`process`、`publish`。删除保险、HEIC 临时目录、疑似损坏提醒保留 |
| `scripts/lib/gallery-diff.mjs` | **改名、小改** | → `catalog/diff.js`，比较的对象换成 `catalog.json` |
| `scripts/sync.mjs`、`release.mjs` | **保留，小改** | 换成新流水线；提交的路径改成 `catalog.json` 和母版图目录；顺手做 M0 留下的 release 措辞（组长 2026-12-09 记下：GitHub 上已经是最新时，结尾不说「请等网站更新后」） |
| `scripts/verify-dist.mjs` | **保留，扩展** | 见第 12 节 |
| `src/content/gallery.json` | **替换** | → `src/content/catalog.json`（新格式，带 `format` 版本） |
| `src/lib/content-model.mjs` | **拆开** | → `src/model/catalog-schema.js`、`settings.js`、`image-presets.js`；路径常量留在一个地方 |
| `src/content.config.ts`、`src/lib/loaders.ts`、`src/lib/gallery.ts` | **删除** | → `src/data/site-data.js` + `src/views/*`。多对多的关系用 content collections 表达很别扭，M0 的 `gallery.ts` 已经在手工重新拼接 |
| `src/pages/index.astro`（占位页） | M1 时替换 | → `src/pages/[...path].astro` + 模板 |
| `astro.config.mjs` | **小改** | 站点地图加多语言选项（语言表从 `src/i18n/locales.js` 读）；`base`、`trailingSlash` 不变 |
| `@astrojs/sitemap` | **保留** | 已经是依赖 |
| `originals/_模板/` | 不再需要 | 删不删由组长决定（originals 不归工程改） |
| `.github/workflows/deploy.yml` | **要改** | 构建前加 `npm test` 和 `astro check`。界面文字两种语言齐不齐只在单元测试里查，`site-data` 不管，所以 CI 必须跑 `npm test` |
| `originals/` 里 M0 的 `.md` 文字 | 不再读 | 现在只有 `_模板/` 下的三个模板，没有用户写的文字。初始配置直接用示例配置（第 10.2 节） |

### 10.2 按什么顺序改

每一步都能单独测试、单独合并。第 1、2 步合并后，线上网站不变；第 3 步把数据格式和页面的数据来源一起换掉。

| 步骤 | 内容 | 合并后的效果 | 测试 |
|---|---|---|---|
| 1 | `src/core/*` 五个纯函数模块、`src/i18n/locales.js`、`src/model/reserved.js` + `architecture.test.mjs`；`deploy.yml` 构建前加 `npm test` 和 `astro check` | 没有行为变化，新代码还没人用 | 单元测试、性质测试、架构测试 |
| 2 | 配置读取：`json-position`、`config-schema`（含中英文字）、`explain`、`read-config`；新命令 `npm run config:check`；新命令 `npm run schema`（生成 `schema/afterglow.schema.json`），示例配置也放进 `schema/` | 多了检查配置的命令；sync 还是旧的 | 每种错误一个用例；示例配置通过；JSON Schema 和 schema 一致 |
| 3 | **数据格式和页面一起换**：新 sync（`scan` → `plan-catalog` → `process` → `publish`、`catalog.json`、母版图带指纹、`release` 跟着改）+ `createSite`、`site-data`、`views`（两种语言）、`[...path].astro`，用视图重写占位页；`verify-dist` 扩展；站点地图多语言 | 构建换用新数据；占位页内容和以前一样，多一个英文占位页 | 搬过来的 M0 测试 + 新的引用、改名、中途失败、缺英文用例；视图单元测试；构建后 `verify-dist` |

**为什么第 3 步不拆开**：只换 sync、不换页面的话，旧页面要读的 `gallery.json` 没了，构建就失败。要拆开，就得让新 sync 暂时继续输出 `gallery.json`、不清理旧母版图，写一段马上要删的兼容代码。现在的页面只是一个占位页，和新 sync 一起换更省事。

**第 3 步之前要准备好初始配置**：
- 不写 `config:init`。直接把示例配置（第 2 步后在仓库的 `schema/afterglow.example.json`）复制成 `originals/afterglow.json`，再把第一行的 `$schema` 改成 `../photos/schema/afterglow.schema.json`（附录 A）。
- 它已经引用了现在的 17 张；文字来自原型；英文是工程起草的，由用户审改（决定 12）。
- `originals/` 不归工程写，由组长代为复制，或者请用户复制（任务书第 10 项）。

### 10.3 现有测试怎么迁移

| 测试文件 | 处理 |
|---|---|
| `cli-options`、`preflight`、`heic`、`photo-errors`、`pipeline`、`workflow` | 原样保留（改 import 路径） |
| `release` | 保留，夹具从「文件夹 + .md」改成「照片 + afterglow.json」 |
| `scan` | 改写：去掉 `.md` 相关的，加「任意层文件夹」「`_` 开头的文件夹不读」 |
| `sync` | 拆成三份：`plan-catalog`（纯函数）、`publish`（中途失败）、端到端 |
| `text-file` | 日期相关的用例搬到 `core/dates.test`，其余删除 |
| `gallery-diff` | → `catalog-diff` |
| `templates`（现在检查 `_模板` 能被解析） | 改成检查 `schema/afterglow.example.json` 能通过 `config:check` |

---

## 11. 实现顺序

按 PLAN 的模块顺序。地基（第 10.2 节的 3 步）在 M1 之前，或者和 M1 一起做。

| 模块 | 用到架构里的哪些部分 | 这个模块先搭好的地基 |
|---|---|---|
| **地基** | 第 10.2 节 1–3 步 | 纯算法、语言表、保留名单、配置、发布数据、`createSite`、视图框架、网址表、架构测试 |
| **M1 外壳** | `Base`、`TopBar`、`LangSwitch`、`Drawer`、`Footer`、`BackLink`（r3 并进 `BackPill`）、`PageHead`、`Text`、`NotFound`；**`Photo`、`SeriesCard`**（目录缩略图、全部系列页的卡片要用）；`tokens.css`；`chrome`、`meta`、`text`、**`cells`** 视图；`i18n/ui.js`（按 DESIGN.md 第 5 节）；**`image-presets`（目录小图、系列卡片两档）**；`drawer.js`、`back.js`、**`fade.js`**、**`lang-switch.js` 和内联的 `CarryRuntime`（跨页过渡、记住位置，6.5）**、`keys` 视图（`data-key`）、`page-memory`、`modal`；404、关于、全部系列三种页面 | 页面层的骨架；图片输出；`data-` 约定和两边核对；语言按钮、`hreflang`；`verify-dist` 检查每页的 `lang`、`data-page-name`、标题、描述、对应语言的页 |
| **M2 系列页** | `series` 视图；`JustifiedRows`、`RowsRuntime`；等高行内联脚本（`justify` + `rows-runtime`）；`image-presets` 的格子档位、`EAGER_COUNT` | 等高行，之后精选、全部照片直接复用；第 8.3 节的必测项 |
| **M3 大图** | `photo` 视图（含只在精选里的照片）；单张大图页；`Lightbox`；`lightbox.js`（地址栏、后退、滑动） | 每张照片的网址；第 8.2 节「大图和后退」的 5 个测试用例 |
| **M4 首页** | `home` 视图（每页都有首图）、`pager` 视图（锚点）；`HeroCarousel`、`SeriesDeck`、`Pager`；`carousel.js`、`deck.js`（登记切换语言时要带过去的状态，到达时的内联调用、`carousel-dom.js`，6.5）；精选分页；**全部照片**（`all-photos` 视图、`YearGroup`） | — |
| **M5 收尾** | 分享卡片（`meta` 视图 + `image-presets` 的分享图，两种语言）；体积和性能预算；全站回归 | — |

全部照片（F12）放在 M4：它要用到 M2 的等高行和 M4 的分页（组长 2026-12-10 同意）。

---

## 12. 测试策略

| 层次 | 测什么 | 怎么测 | 谁 |
|---|---|---|---|
| 纯函数 | `core/*` | `node:test` 单元测试；分页和等高行加性质测试（随机输入，检查总数不变、顺序不变、规则成立） | 工程 |
| 语言 | `i18n/ui.js`、`model/localized.js`、`views/text.js` | 两种语言的键完全一样、没有空字符串（**只在这里查**，CI 构建前跑）；缺英文时退回中文并带 `lang`；不含汉字的不算缺英文 | 工程 |
| 配置 | 三关校验、中文提示、BOM | 每种错误一个用例，提示文字做快照；示例配置必须通过；JSON Schema 必须和 schema 一致（不一致说明忘了重新生成） | 工程 |
| 组装 | `planCatalog` | 纯函数用例：多系列、主系列、轮播补齐、没用上的照片、改名、空精选、缺英文的清单 | 工程 |
| 同步 | 端到端 | 临时目录（M0 的做法）：增删改名换图、中途失败后仓库仍完整、第二次同步 0 张重新处理 | 工程 |
| 视图 | 每种页面的数据 | `createSite(示例数据, 占位图片)` 做夹具，两种语言各测：目录列前 X 个、分页、翻页链接带锚点、每页都有首图、年份分段、返回的去处、语言按钮的去处、前几张不懒加载、只在精选里的照片（没有「来自」、上一张下一张在精选里）；照片格子读屏念的名字照 DESIGN 3.4 的两张例子表（精选、系列页、全部照片 × 有替代文字、只有标题、两样都没有；只在精选里的照片） | 工程 |
| 架构 | 依赖方向、单一来源 | `architecture.test.mjs`（第 0.3 节）：依赖方向；`data-` 属性名两边一致；保留名单齐全；`public/` 顶层只有图标；要内联的文件能剥掉 `export` | 工程 |
| 构建结果 | `verify-dist` 扩展 | 见下 | 工程写，CI 每次跑 |
| 浏览器 | 交互、还原度、手机、Safari、性能、无障碍 | 质检在临时目录里用 Lighthouse、axe-core 等免费工具（组长 2026-12-09 定的质检做法） | 质检 |
| 浏览器控制台 | 切换语言、普通链接、404 换块时控制台没有错误；不向 `/afterglow/` 以外要东西 | `npm run check:browser`（构建以后）：本机 Chrome 无界面，正常显示、不画帧各跑一遍（6.5） | 工程 |
| 等高行 | 各种宽度下铺满、等高、不闪、出错照样显示、切换语言停在同一张 | `npm run check:browser` 的第二段（8.3「M2 必测」）；判断逻辑 `scripts/lib/verify/rows-layout.js` 有单元测试 | 工程 |
| 照片淡入 | 6 秒才下载完的照片照样淡入；淡入脚本下载失败时照片 4 秒后照样出现 | `npm run check:browser` 的第三段：用 DevTools 协议扣住一张照片的下载、让淡入脚本下载失败 | 工程 |
| 照片格子的读屏名字 | Chrome 算出来的名字和 DESIGN 3.4 的规则逐格一样；触屏上说明看不见、名字照样完整 | `npm run check:browser` 的第四段：读 Chrome 的无障碍树，和 `scripts/lib/verify/cell-name.js` 按视图拼的对照。电脑、模拟触屏各一遍；本地服务器去掉格子里的 alt 再一遍（`?cells=noalt`），覆盖「只有标题」「两样都没有」。Chrome 在只给读屏的 `.vh` 前面会多一个空格（「01 / 07 ，系列第 1 张」），读出来一样，对照时不算 | 工程 |
| 图片够清楚 | 每一格下载的那一档不小于「显示宽 × 屏幕倍数」（已经是最大一档的除外） | `npm run check:browser` 的第五段：320×2、390×3、720×1、1024、1440、2560 宽，每个系列页、首页、全部照片 | 工程 |
| 首页（M4） | 顶栏在首图上透明、打开时不变色；轮播的圆点、键盘、自动播放（用户切换后重新计时）、暂停、减少动态效果（默认暂停；自己点了播放切换语言后接着放；切换语言时新页面露出来那一刻屏幕里的照片都好了）、手机滑动；卡片箭头；切换语言时轮播停在同一张、卡片位置不变（第一次画之前就设好），到了接着放；没有脚本时只有第一张；有第 2 页时翻页停在标题处、焦点在标题上 | `npm run check:browser` 的第六段。正式内容只有 1 页，翻页用每页 6 张的测试构建再跑一遍；视图（首图文字、张数、页码列表）有单元测试 | 工程 |
| 单张大图（M3） | 从系列页、首页精选、全部照片打开（中英文）：地址、历史、范围名、位置、标题、说明、「来自」、拍摄年月、读屏播报、焦点、锁定和 `inert`；← →、按钮、手机滑动（短的、偏竖的不算，刚滑过的点击不算）；Esc、「关闭」、点照片关上，滚动位置和焦点回到原处，前进又打开；Tab 只在大图里转；8.2 的 5 个后退用例；开着时刷新；单张大图页的键盘、语言按钮、Esc；没有脚本时格子、上一张下一张、「关闭」都是普通链接；拍摄参数全有、部分、全缺、超长镜头名 × 1280、390、320 × 中英文 × 竖图横图（缺的行不出现、每项不超出、说明不压到底部提示）；标题行有标题有年月、没标题有年月、有标题没年月、两样都没有、英文长标题（年月整个换行、按基线跟在标题后面、说明的上边距）；单张大图页的「关闭」（从本站来、从别的网站来、换到下一张以后、刷新再切换语言以后）、到头的按钮、320 宽时顶部一行只动范围名（两行，第二行末尾省略号）、手机上没有脚本时的底部按钮；每一张照片的单张大图页（中英文）和视图对照；1280 宽每一张照片，系列页上开着的大图和单张大图页留给说明的高度（`--capH`）一样（r2 加，质检 M3 供参考 5）；下载的那一档够清楚 | `npm run check:browser` 的第七段，约 3 分钟。手机滑动每一下先等页面空闲；Chrome 偶尔一直不回应触摸事件，10 秒没回应就取消、重滑一次，记进备注，再不回应照旧报错（M5 质检 D 轮）。视图（文字、拍摄参数怎么拼、单张大图页的前后张和所在列表）、`swipe.js`、`lightbox-text.js` 有单元测试 | 工程 |
| 首页第 2 轮（r2） | 「精选」「系列」标题的大小、字重、颜色、行高、和张数基线对齐、箭头居中，跳到精选时离顶栏 16px，全部照片的「按拍摄时间」不变；「查看全部」卡片不放图、和别的卡片一样高、上边对齐、圆圈右上、字左下、悬停、键盘焦点（框向里 2px）、读屏不念圆圈，1280、390、320 宽 × 中英文，没有横向滚动；「返回」（r3 第二步改成只留左下角一个）在全部照片、最长的系列页、全部系列、关于 × 1280、390 宽：整页只有一个、页头没有，在 `<main>` 最前面、不带 `data-key`，样子、没有透明度和过渡，顶上、中间、滚到底都是 fixed、左边 `--pad`、离底 20px、点得到、页面高度不变，滚到底页脚那一行到胶囊 20px，页脚上边距 `--gap`、下内边距 84px，`scroll-padding-bottom` 84px，标题上面 `clamp(72px, 9vw, 136px)`；Tab 顺序（字标 → 语言 → 目录 → 返回 → 内容，第 4 下到它、页面不动、焦点框 1px 离 3px）、长页中间 Shift+Tab 回到它页面不动、最后一个链接的下一个是页脚、Tab 到屏幕外的照片时底下留出 84px；大图、目录打开时 `<main>` inert、胶囊点不到、Tab 一直在大图里；英文最长的系列名 320、390 宽：`back.js` 写进 `span.t`、放不下时屏幕减两边 `--pad` 宽、省略号；来源页是这一页自己时写「返回首页」/ Back to Home、去这种语言的首页，单张大图页的「关闭」去所在列表、不后退（DESIGN 3.8、3.11）；首页、全部系列 → 最长的系列 → 打开第 4 张 → 刷新 → 「关闭」回到系列页，「返回」写对、点了回到入口（重载以后认出上一页）；568×320 全部照片在 3 个位置切换语言，屏幕上的照片不动、胶囊一到就在；首页、单张大图页、404 没有胶囊，404 页头上内边距不变；没有脚本时一样在左下角、写「返回首页」、滚到底不盖页脚 | `npm run check:browser` 的第八段，约 1.5 分钟。拿 m3 的旧构建跑会报 163 项（r2 的「返回」那一版）；r3 第二步的「返回」检查拿 r2 的构建（和 main 一样）跑报 41 项，其中 568×320 在 1306px 切换语言照片偏了 1303.8px。「来源页是这一页自己」在 `back-target` 的单元测试里也有 | 工程 |
| 单张大图第 2 轮（r2） | 手机横屏 932×430、844×390、667×375、568×320 × 全部照片里最宽的全景、最接近 16:9 的一张：照片尺寸和 DESIGN 3.11 的表一样，顶上一行 48px、提示在里面、手机的文字，按钮上下居中离边 12px，`--capH` 固定 36px 不量，照片区上下滚、最下面淡出，滚到底说明在淡出区上面，标题行一打开就看得见，`sizes` 按新宽度，左右滑换张并滚回顶上、上下滑不换张，没有横向滚动；单张大图页（667×375）有没有脚本：照片一样大、整页滚、照片区不滚不淡出；竖着 390、320 × 中英文：按钮在底部离底边 40px、提示夹在中间、两段各自不折行（中文一行、英文两行）、说明不压到按钮，打开时只念「第 n 张，共 M 张：标题。」，单张大图页有脚本时也一样；顶上一行（单张大图页、大图 × 390、320 × 英文的每个系列）：范围名最多两行不截断、上下居中，360 宽以下「关闭」只留 ✕；「来自」320 宽 × 中英文：真名字一行，加长的名字两行、箭头跟着最后一个字；重载以后认得出上一页（从首页、从全部系列进入各一次，见首页第 2 轮那段） | `npm run check:browser` 的第九段，约 1 分钟。拿 m3 的旧构建跑会报 86 项。`page-memory` 的 `pageReferrer`、视图的 `lastGrapheme` 有单元测试 | 工程 |
| r2 质检的 3 条小调整（r3） | 顶上一行：手机横屏 480×320、568×320、640×360、667×375、740×360、844×390、932×430（触屏）和电脑矮窗口 1280×480、800×450、640×360 × 单张大图页、开着的大图 × 中英文，范围名依次换成每个真系列名和两个故意加长的名字：提示 `min-width` 是 `min-content`、字不出格子、离语言按钮 12px / 「关闭」的字 22px 以上不叠，两半各自一行、最多两行、在顶上一行里；范围名最多两行（line-clamp 2），「n / N」跟在右边不缩不折行；间隔 12 / 10px；没有横向滚动；真系列名在 568 宽以上的手机、800 宽以上的电脑窗口不截断。提示用哪句：触屏是手机那句，电脑（矮窗口和 1280×800）是电脑那句，都和 `ui.js` 一样分两段；打开时电脑念整句、手机只念前一句。键盘：1280×480 电脑、667×375 手机，焦点在大图本身时 ↓ ↑ Page Down / Page Up Home End 滚到该到的位置、不换张不关，焦点在「关闭」、上一张、下一张上也一样，换张后回到顶上、End 照样能滚，焦点在「来自」上时不拦；1280×800 正常排法按了什么也不发生、后面的页面不动 | `npm run check:browser` 的第十段，约 1 分钟。拿 r2 的构建（和 main 0e050b6 一样）跑会报 423 项：47 处提示压到右边、12 处提示用错句、24 处按键不滚、6 处读屏念错句，其余是提示的最小宽和范围名在 720 宽以上的横屏只有一行。Chrome 单例目录的清理有单元测试（`scripts/tests/chrome-cleanup.test.mjs`） | 工程 |
| 检查不会卡住 | `check:browser` 每一步最多 90 秒、整个最多 15 分钟、发给 Chrome 的每条命令最多 30 秒；超时就报出卡在哪一步，关掉 Chrome，退出码 1（M2 质检问题 5）。每一段一开始就换上这一段的步名（「读屏名字：准备（打开 Chrome、开启无障碍功能）」），准备工作卡住时报得对（问题 6）。正常结束、出错、超时都等 Chrome 退出后删掉它的临时资料夹（`afterglow-chrome-*`，每个 50–130MB，问题 7）。Chrome 自己还会在系统临时目录建一个单例目录（macOS 上是 `com.google.Chrome.*`，放 `SingletonSocket`、`SingletonCookie`），被结束进程时不删：启动后从资料夹里的 `SingletonSocket` 链接记下是哪一个，退出后里面只有单例那几样才删，不会认错别人的 Chrome 的；另外加 `--disable-component-update`，组件下载器不再留下空的 `com.google.Chrome.chrome_chrome_url_fetcher_.*`（r3，r2 质检）；中途按 Ctrl+C、被结束（SIGINT、SIGTERM）也一样收尾，退出码 130、143 | 用两份故意卡住的副本验过：一步永远不结束（看门的计时器）、一条命令 Chrome 永远不回应（出错）；跑到一半发 SIGINT、SIGTERM，和像终端按 Ctrl+C 那样发给整组进程 | 工程 |
| M5 性能（构建） | 内联脚本：压缩后照样运行、调用里的名字不改、压缩前后算出来的一样（`justifyRows` 等 2000 组随机输入）、用的是 astro 自带的 vite；`dist/` 里的内联脚本都压缩过。图片缓存：键的哪一段跟着什么变（母版图、档位只变后一段，sharp、libvips、Astro 的版本、图片设置变前一段）、整理缓存只删没用到的、部署流程里取回 → 构建 → 整理 → 存 → 检查 → 上传的顺序、键对上时不再存、build 没有写权限。每张照片的体积：1.8MB 提醒、3MB 报错、平均超过 0.9MB 提醒，说清是哪张、哪一档、怎么减 | `tests/build/minify-script.test`、`scripts/tests/image-cache.test`、`workflow.test`、`photo-size.test`；`verify-dist`；`check:browser` 在压缩过的构建上全部重跑。缓存在本机模拟过：删掉缓存构建、取回缓存再构建，输出逐字节一样（5.3） | 工程 |
| M5 分享卡片（F8） | 每种页用哪张图、替代文字（和首图轮播同一规则）、描述改的三处（中英文、退回中文时补中文句号、什么时候补句号：DESIGN 3.18 的例子，直引号弯引号一样）、全部系列的描述；分享图：裁满还是放进底色（1.4、2.4 两头）、照 EXIF 方向摆正以后再定、1200×630、没有元数据（原图带 EXIF、GPS 也不留）、两边是 `--bg`、噪点图降质量；出图第一次全新做、第二次全用缓存且一样，文件名和页面上算的一样；做法、底色变了指纹就变；缓存键算进 `share-image.js`、`tokens.css`；verify 的标签、图片检查 | `tests/build/share-image.test`、`scripts/tests/share-card.test`、`views.test`、`image-cache.test`；`verify-dist`（故意删掉标签、删掉一张图、多放一张、把一张撑到 383KB、404 加标签，都报出来）；`check:browser` 全部重跑。缓存在本机模拟过：没有缓存 31.5 秒，有缓存 1.1 秒（分享图全部用缓存），缺一张照片 4.3 秒（分享图新做 1 张），输出逐字节一样 | 工程 |
| M5 名字只写中文（质检 F 轮问题 1） | 系列名、照片标题只写中文时照样发布：英文页上标不了 `lang` 的读屏文字（`aria-label`、`alt`、`title`、`data-live*`、分享卡片的 `image:alt`）里没有汉字；看得见的中文名照旧显示、带 `lang`；页名（「返回」用、没有标题时的 `h1.vh`）只有一种语言，中文的标出名字的 `lang`，「返回」认来源页的语言只看页面的 `lang`；中文页和系列名写了英文时一字不差 | `scripts/tests/zh-only-names.test`（自己准备的样例内容，临时目录里 sync：同步、构建、verify）；`views.test`（首图、替代文字的退路、页名；所有文字都只写中文时的英文页）；`ui.test`、`lightbox-text.test`、`back-target.test`、`page-memory.test`；`verify-dist` 的新检查（拿 71c2572 的页面代码构建会报出来） | 工程 |

**`verify-dist` 加的检查**：
- **页面齐全**：网址表里的每个网址，`dist/` 里都有页面；`dist/` 里也没有多出来的页面。
- **分享卡片**（M5 F8，`scripts/lib/verify/share-card.js`）：每页（404 除外）DESIGN 3.18 的标签正好各一条，标题、描述、站名、图的网址（完整的 https 网址）、替代文字和视图一样；用到的分享图都在 `dist/_astro/` 里，`dist/` 里的分享图都有页面用；每张 1200×630 的 JPEG、≤ 300KB、没有元数据；404 没有 `og:`、`twitter:`、`itemprop` 标签。分享图不算进每张照片的预算，另打一行合计和最大的一张。
- **每页都有**：`<title>`、描述、分享图、`data-page-name`、和网址前缀一致的 `lang`、一个等于 `--bg` 的 `theme-color`、写在 HTML 里的 `<link rel="expect">`，网站图标的三条 `<link>`（顺序、属性照 `SITE_ICONS`）和一个写站名的 `apple-mobile-web-app-title`（404 也有）；图标文件在 `dist/` 里。
- **跨页过渡的开关**：每页 `<head>` 里正好一段内联的 `@view-transition`，在所有外部样式之前；`dist/_astro/` 的样式文件里没有（6.5）。
- **结构和读屏**（M1 质检问题 4–6）：
  - 看得见的文字都在某个地标里（`header`、`main`、`footer`、`nav`，或者 `role="dialog"` 之类）；
  - 同一种地标有好几个时，名字各不相同；
  - `<a>` 里没有 `<script>`；
  - 关于页有账号的联系方式，链接的 `aria-label` 是「名称 账号」（视图的 `name`），不被 `<wbr>` 拆开。
- **语言**：
  - 只看 `dist/` 里的网页本身，不拿视图和自己比：每页的 `hreflang` 两边互相指向、目标存在；`/en/` 下的页和去掉 `/en` 的中文页一一对应；
  - 语言按钮去的是对应的那一页（404 除外，第 6.4 节）；
  - 两种语言的同一页，`data-key` 的顺序一样（关于页的段落除外，6.5）；
  - 英文页上不出现中文界面文字。退回显示的中文内容都带 `lang="zh-CN"`，可以和界面文字区分开。
  - 标不了 `lang` 的读屏文字里不夹退回中文的名字（M5 质检 F 轮，DESIGN 第 8 节第 7 条）：英文页上 `data-live*`（脚本整句搬进播报区）没有汉字；`<img alt>`、分享卡片的 `og:image:alt`、`twitter:image:alt` 有汉字的，只能是某张照片整句只写了中文的图片描述或标题（从发布数据取，不用视图）；`data-page-name` 有汉字的，只能是整个只写了中文的系列名、照片标题，并且带 `data-page-name-lang`（不能是「Photo 2 in 上海 · 夏夜」）；没有汉字的不带它。
- **链接**：站内链接都能打开；跨站链接只允许 `links` 和 `about.contacts` 里的。
- **前缀和隐私**：沿用 M0 的前缀检查、图片元数据检查。
- **不用相对路径**：所有页面（尤其是 404）的 `href`、`src`、`srcset` 都以 `/afterglow/` 开头，或者是允许的跨站链接、`#`、`mailto:`、`data:`；出现 `../`、`./` 或不带斜杠开头的路径就失败。
- **等高行脚本**：用到等高行的页面正好有一段，放在 `<head>` 里；没有等高行的页面一段也没有；每个 `[data-rows]` 的下一个兄弟元素就是那一行调用；容器不是空的，每格有 `data-cell` 和 `--r`（第 8.3 节）。
- **加载**：每页最多一张 `fetchpriority="high"`。
- **大图**（M3）：有格子的页面正好一个大图外壳 `[data-lb]`，没有格子的页面一个也没有；每个格子都在某个 `[data-lightbox]` 里，链接是 `/p/<id>/`；单张大图页正好一个 `main[data-photo-page]`、一个 `h1`；`dist/` 里没有母版图。
- **内联脚本都压缩过**（M5）：`dist/` 里没有 `src` 的 `<script>` 都没有换行（7.3）。
- **预算**：脚本、样式、HTML、整站体积（第 8.6 节）；每张照片的网页图（第 5.3 节，M5）。

**和质检的分工**：
- **工程**保证规则和数据对：上表的前八层和最后两层，外加构建检查。
- **质检**保证用户看到的对：
  - 和原型一致；
  - 各设备和浏览器；
  - 性能和无障碍分数；
  - 英文排版（长单词、长标题会不会溢出）；
  - 手改配置时提示好不好懂（可以按附录 A 的常见操作故意写错几处）。
- 质检发现的问题，能变成自动测试的，工程修复时补上。

---

## 13. 取舍：考虑过但没选的方案

| 决定 | 选了 | 没选 | 为什么 |
|---|---|---|---|
| 数据怎么进 Astro | 一个 `site-data` 模块：JSON import + `import.meta.glob` 找母版图 | 继续用 content collections（M0 的做法） | 照片和系列是多对多，collections 的引用只适合一对多，M0 的 `gallery.ts` 已经在手工重新拼接；三个 collection、加载器、监听，对一个 JSON 文件来说太重。实验确认了 glob 出来的图片能直接给 `<Picture>` 用 |
| 怎么生成两种语言的页面 | 一个页面入口 `[...path].astro` + 网址表 + 每种页面一个模板 | 每种页面一个文件、用 `[...lang]` 参数；或者 `src/pages/en/` 下把页面再写一遍 | 网址只在 `routes.js` 定义一次，语言真的只是参数。代价是每页带上全站的样式（实测原型全站约 9.4KB 压缩后，一个文件各页共用），可以接受。第一种备选也可行（实验验证过），差别只在 `src/pages/`；第二种要写两遍，不选 |
| 英文网址 | 中文不带前缀，英文加 `/en/`（用户已定） | 两种都带前缀；同一网址用脚本换 | 见 6.3 节 |
| 缺英文 | 退回中文 + 标 `lang` + sync 列清单（用户已定） | 报错不让发布；缺英文的页不出英文版 | 报错会让「先发中文、慢慢补英文」做不到；缺页会让语言按钮点进 404。要整体不出英文版时，用 `site.languages: ["zh"]` |
| 分页 | 每页一个网址，静态生成 | 原型的做法：一个页面里用脚本换照片 | 没有脚本也能翻；能分享、能收录；后退前进自然；不用写翻页脚本。分页规则不依赖屏幕，所以能静态生成 |
| 等高行 | 浏览器里排：每页一段内联脚本，第一次绘制前同步排好；CSS 退路 | 构建时按几种宽度预先排好；或者内联第一次排版、另外再打包一份处理窗口变化 | 设备宽度千差万别，预先排好的一定对不上，还会让 HTML 变大。分成两份会让同一个算法下发两次 |
| 浏览器交互 | 原生 JS，一个行为一个文件 | Preact / Svelte 等框架做成岛屿组件 | 没有要同步的状态，框架只带来下载体积和耦合（8.1） |
| 配置文件 | 一个文件，中英文写在同一个字段里 `{ zh, en }` | 每个系列一个文件夹、每张照片一个文字文件（M0 的做法）；或者英文单独一个文件 | 用户要求照片放在一起、一张照片能在几个系列里，「文件夹 = 系列」已经不成立。英文单独一个文件时，中英两边要靠 id 对齐，改了中文很容易忘了英文，缺了哪段也看不出来 |
| JSON 解析 | 自己写约 80 行：记下每个值的位置、查重复的键、中文语法提示、跳过开头的 BOM | 加 `jsonc-parser` 依赖；或者只用 `JSON.parse` | 主要是两个原因：① **字段错误要指到值所在的行**。zod 报的是路径（`series[2].photos[0]`），要从路径找回行列号，就得在解析时记下每个值的位置，`JSON.parse` 不给；② **查重复的键**：同一张照片写了两次，`JSON.parse` 悄悄留后一个，前一段就白写了。其次，`JSON.parse` 遇到多余的逗号、中文引号、空文件时不给行号（实验第 1 项）。`jsonc-parser` 能给位置，但中文提示还是要自己写，而且会默认放过注释和多余的逗号 |
| 允不允许注释、多余逗号 | 不允许，但给明确的中文提示 | 放宽成 JSONC | 别的工具、编辑器都把它当普通 JSON，放宽了反而到处显示红线；明确告诉用户怎么改更好 |
| 「返回」认出上一页 | 每页写自己的名字，`sessionStorage` 记住 | 原型的做法：每页带全站页面名单 | 几百个单张大图页、两种语言，每页带一份全站名单太重 |
| 切换语言不刷新整页 | 甲：静态页 + 跨页过渡（`@view-transition`）+ 记住位置和轮播（6.5；用户已定） | 乙 Astro `ClientRouter`；丙 同一页换文字 + `pushState`；丁 两种语言写在同一个 HTML 里 | 甲已经解决用户在意的三件事（闪、跳回顶上、轮播重来），每页只多 1–2KB，架构不动。乙多 16.7KB 脚本、所有行为要改成能反复挂载、和大图抢浏览器历史；丙等于在浏览器里再做一遍视图；丁让每个组件都输出两种语言，「语言只是参数」不成立 |
| 大图里点链接离开 | `replaceState` 换回底下那一页的地址，再 `location.replace` | 离开前只 `replaceState`（v1 的做法）；先 `history.back()` 再跳 | v1 的做法会留下 [A, A, X]，从 X 退回 A 后还要再退一次；先后退再跳要等 `popstate`，时序靠不住（8.2） |
| 配置格式升级 | 版本不是 1 就报错 | 内存里自动升级 + `config:upgrade` + 自动备份 | 现在只有第 1 版，升级代码没有东西可测；真要改格式时再做 |
| 初始配置 | 直接用 17 张的示例配置 | 写 `config:init`，从 M0 的文件夹和 `.md` 生成 | 只用一次的命令；`originals/` 里没有用户写的 `.md` 文字，示例配置已经覆盖了 17 张 |
| `data-` 属性名 | 组件和脚本里直接写，测试核对 | 集中成一个常量 | `.astro` 模板里用常量做属性名要写成展开对象，反而难读；测试核对能达到同样的效果 |
| 网页图在哪生成 | CI 构建时生成，有缓存 | 本机生成好，提交进仓库 | 每张照片约 10 个文件，提交进仓库会让仓库体积翻好几倍，每次换档位还要重新提交 |

---

## 14. 决定

现在没有待定的问题。下面是定下来的事，正文里写「决定 N」的就是这里的第 N 条。留到后面模块再处理的事记在 14.3。

### 14.1 用户的决定（2026-12-10）

第 1–12 条：用户原话「12件事都按你的建议」。第 13–16 条：用户看过第 8 版原型后定的。

| # | 问题 | 定了什么 | 正文 |
|---|---|---|---|
| 1 | 单张大图的网址 | 方案 B，只用文件名：`/afterglow/p/<文件名>/`。一张照片一个网址，整理系列时链接不会断 | 6.2 |
| 2 | 拍摄参数从哪来 | c：自动读照片自带的拍摄信息，配置里可以手写覆盖。网页图照样不带任何元数据。显示哪几项，做大图（M3）时看原型再定 | 4.2、5.3 |
| 3 | 放好文件后怎么更新网站（Q9） | a：一键更新，双击或运行一条命令。「触发方式」和「发布流程」分开，以后要全自动只加一个入口 | M0 已有的 `npm run release` |
| 4 | 配置文件放哪、字段名用什么 | 放在 `originals/afterglow.json`，和照片放在一起；字段名用英文，中文说明在编辑器提示和报错里。`$schema` 写 `../photos/schema/afterglow.schema.json` | 4.1、4.2、附录 A |
| 5 | 精选是空的 | a：首页不显示「精选」这一块，`sync` 提醒 | 3.6 |
| 6 | 照片没写进任何系列、也不在精选里 | a：当草稿，不发布，`sync` 列出来 | 3.6、5.2 |
| 7 | 从精选打开大图时跨不跨页 | 不跨页，只在当前页的照片里切换 | 8.5 |
| 8 | 英文版的网址 | 方案 A：中文不带前缀，英文加 `/en/`，例如 `/afterglow/en/bay-area-dusk/` | 6.3 |
| 9 | 某段文字缺英文 | a：英文页上先显示中文，标出是中文（读屏软件用中文读）；`sync` 列出还缺哪些。英文全没准备好时，仍可用 `"languages": ["zh"]` 先不上英文版 | 3.5、4.4 |
| 10 | 第一次打开时默认哪种语言 | a：始终中文，`/afterglow/` 就是中文版，不看浏览器语言 | 6.3 |
| 11 | 记不记住上次选的语言 | 不记，网址就是语言。点了语言按钮以后，站内链接都是这种语言 | 6.3 |
| 12 | 英文内容谁来写 | b：现有 17 张由工程起草（示例配置里已经写了）、用户审改；以后新加照片由用户自己写，没写的先显示中文 | 附录 A |
| 13 | 「目录」按钮的宽度和排法 | 按最宽的词定宽，两条杠在最右边，打开后 ✕ 在同一个位置；抽屉和大图的「关闭」也是 ✕ 在右边。做法：同一格里叠放「目录 / 关闭 / Contents / Close」，只显示当前那个 | 6.4、8.2 |
| 14 | 切换语言时的样子 | 用 6.5 节的甲：每种语言一个网址，加浏览器的跨页过渡，淡入、停在原处，轮播接着放 | 6.5 |
| 15 | 站内其他跳转淡不淡入 | 先不加：只有语言按钮带过渡，其他跳转在 `pageswap`、`pagereveal` 里跳过 | 6.5 |
| 16 | 语言按钮的写法 | 乙「中 / EN」：两种语言都写，当前语言亮，整个是一个链接 | 6.4 |


### 14.2 组长的决定（2026-12-10）

- **全部照片（F12）放 M4**（原待定问题 13）：第 11 节已按这个写。
- **精选第 2 页起照样有首图轮播**（原待定问题 14，已删）：DESIGN 第 9 节第 8 条已经定了，第 2 页起结构和第 1 页相同，翻页链接带锚点。第 3.5、6.1、8.5 节已按这个改。
- **图片档位**（原待定问题 15）：先用第 5.3 节的建议值，M1 按设计稿再调。
- **切换语言后「返回」不记切换前从哪里来**（DESIGN 第 9 节第 13 条）：不做，保持「返回首页」（第 8.4 节）。
- **404 的语言按钮**：有脚本时原地换成另一种语言的那一块，不跳转、网址不变；没有脚本时去另一种语言的首页（第 6.4、6.5 节）。

### 14.3 以后再定

现在不改，到写明的模块再处理。

- **每张照片可以减的地方**（组长 2026-12-10 记下；M5 定了预算（5.3），会影响照片看起来的减法先不做，量好列在这里，组长看过再定，可能要问用户）：
  - 量法：照 Astro 的做法（`rotate`、按宽高缩小、编码）用 sharp 把 `dist/` 里的 192 个文件重出一遍，默认参数出来的和 `dist/` 逐字节一样，再只改一个参数。示例 17 张，网页图共 13.13MB、平均每张 791KB。PSNR 是最大一档和不压缩的缩小图比（越大越接近，粗略的客观指标），看画质还是要看对比图（`work/m5-perf-shots/`，同一块 1:1 裁切，下面再放大 2 倍）；
  - 现在的参数是 sharp 的默认值：AVIF 质量 50、effort 4，WebP 质量 80、effort 4（`Photo.astro` 没写 `quality`）。

    | 做法 | 17 张省多少 | 每张平均省 | 代价 |
    |---|---|---|---|
    | **1600 宽以上只出 AVIF**（WebP 只到 1200） | 5.29MB（40%） | 319KB | 只有不支持 AVIF 的浏览器（iOS 15 及以前的 Safari、Edge 121 以前等老版本）在大屏上看大图时只拿到 1200 的 WebP，放大了发虚（对比图 `avif-only-1600-up-13-nanjing-road.png`）；其他浏览器看到的不变。`<Picture>` 不能按格式给不同的宽度，`Photo.astro` 要改成自己写 `<picture>`（用 `getImage`） |
    | **AVIF 质量 50 → 45** | 0.86MB（6.5%；AVIF 小 18%） | 51KB | 几乎所有人看的是 AVIF：1:1 基本看不出，放大 2 倍时人脸、衣服纹理略软（`avif-quality-*.png`）。PSNR 38.5 → 37.2。看的人每张也少下载 18% |
    | **AVIF 质量 50 → 40** | 1.69MB（12.9%；AVIF 小 36%） | 102KB | 同上，放大后明显变软，夜空暗部更平。PSNR → 35.8 |
    | **WebP 质量 80 → 75** | 1.54MB（11.7%） | 93KB | 只有不支持 AVIF 的浏览器看 WebP（`webp-quality-*.png`）。PSNR 39.6 → 38.2 |
    | **WebP 质量 80 → 70** | 1.98MB（15.1%） | 119KB | 同上。PSNR → 37.9 |
    | **WebP effort 4 → 6** | 0.36MB（2.7%） | 22KB | 质量参数不变，只是编码时多找一会儿：PSNR 39.55 → 39.41，看不出差别；WebP 编码时间约 2 倍（WebP 本来就快，17 张多 2 秒）。图片字节会变 |
    | AVIF effort 4 → 6 | 0.07MB（0.5%） | 4KB | AVIF 编码时间 2.4 倍，不值 |
    | **少出一档**（例如去掉 1200） | 2.48MB（18.9%） | 149KB | 不发虚：浏览器改下大一档。但原来下 1200 的（3 倍屏手机看整行宽的照片、1 倍屏电脑看大图）改下 1600，那一张多下载约 60% |
    | **母版图长边 2400 → 2000** | 0.68MB（5.1%） | 41KB | 大屏、2 倍屏上看大图没那么清楚；要重新同步全部照片，新母版图换文件名提交，旧的一直留在 git 历史里（5.3） |
    | 格子最大一档只到 1600（2400 只给大图） | 0 | 0 | 不省 `dist/`（大图还要 2400），只是少数全景在 2 倍屏格子里少下载一档 |

  - **工程的看法**：现在平均每张 0.77MB，整站约能放 1,140 张，不急着减。真要减，先考虑「1600 宽以上只出 AVIF」（省得最多，只影响少数老浏览器）和「WebP effort 6」（几乎没有代价）；AVIF 质量影响几乎所有人看到的照片，建议不动。

---

## 附录 A：给用户看的配置文件

> 这一节写给自己改配置的人，可以单独转发。

网站上的文字、照片放进哪个系列、首页放什么，都写在 `originals/afterglow.json` 这一个文件里。改完运行 `npm run sync`（或者以后的一键更新），网站就跟着变。

写错了不会把网站弄坏：程序会用中文告诉你第几行哪里不对，改好之前网站保持原样。

### 一个完整的例子

```json
{
  "$schema": "../photos/schema/afterglow.schema.json",
  "version": 1,

  "site": {
    "title": "Afterglow",
    "languages": ["zh", "en"],
    "tagline": {
      "zh": "日落之后，光还会停留一会儿。",
      "en": "The light lingers a little after sunset."
    }
  },

  "settings": {
    "heroCount": 6,
    "featuredPerPage": 24,
    "allPhotosPerPage": 24,
    "drawerSeries": 8
  },

  "home": {
    "hero": [
      { "series": "bay-area-dusk", "photo": "01-sf-golden-gate-pink-dusk" },
      { "series": "shanghai-summer", "photo": "14-shanghai-pudong-skyline-night" }
    ],
    "featured": ["01-sf-golden-gate-pink-dusk", "07-nyc-washington-square-autumn"],
    "series": ["bay-area-dusk", "shanghai-summer"]
  },

  "series": [
    {
      "id": "bay-area-dusk",
      "title": { "zh": "湾区 · 暮色", "en": "Bay Area · Dusk" },
      "intro": "太阳落下去之后的二十分钟，天空往往比白天更有颜色。",
      "cover": "02-sf-skyline-lavender-dusk",
      "photos": ["01-sf-golden-gate-pink-dusk", "02-sf-skyline-lavender-dusk"]
    },
    {
      "id": "shanghai-summer",
      "title": "上海 · 夏夜",
      "photos": ["14-shanghai-pudong-skyline-night", "07-nyc-washington-square-autumn"]
    }
  ],

  "photos": {
    "01-sf-golden-gate-pink-dusk": {
      "title": { "zh": "粉色黄昏，金门大桥", "en": "Pink Dusk, Golden Gate" },
      "caption": "桥上的路灯刚亮，天空还是粉色的。",
      "alt": "金门大桥的红色钢架，远处是旧金山天际线和粉色晚霞",
      "date": "2024-01"
    }
  },

  "about": {
    "text": ["第一段介绍。", "第二段介绍。"],
    "contacts": [{ "label": { "zh": "邮箱", "en": "Email" }, "handle": "you@example.com", "url": "mailto:you@example.com" }]
  },

  "links": []
}
```

17 张样张的完整版本见网站仓库里的 `schema/afterglow.example.json`。里面的英文是工程起草的，请你审改；以后新加照片的英文由你自己写。

### 每一块是什么

| 这一块 | 管什么 |
|---|---|
| `$schema` | 告诉编辑器去哪里找说明，照抄 `"../photos/schema/afterglow.schema.json"`，不用改 |
| `version` | 格式版本，写 `1`，不用改 |
| `site` | 站名、网站有哪些语言、首页的大标题和介绍 |
| `settings` | 几个数字：首图轮播几张、精选和全部照片每页几张、目录里列几个系列。不写就用默认值（6、24、24、8） |
| `home` | 首页：`hero` 轮播哪几张（每张代表一个系列，点了进那个系列）、`featured` 精选哪几张、`series` 下面展示哪几个系列 |
| `series` | 所有系列，**写的顺序就是网站上的顺序**。每个系列有：`id`（网址里用，英文小写和连字符）、`title` 名字、`intro` 介绍、`cover` 封面、`photos` 照片（写的顺序就是排列的顺序） |
| `photos` | 每张照片的文字：`title` 标题、`caption` 说明、`alt` 图片描述（给看不见的人用）、`date` 拍摄时间。都可以不写；没写到的照片就是没有文字 |
| `about` | 「关于」页的正文和联系方式 |
| `links` | 主页、博客上线以后写进来，目录和页脚就会出现入口 |

**照片怎么写**：写文件名就行，带不带 `.jpg` 都可以，例如 `"01-sf-golden-gate-pink-dusk"`。照片放在 `originals/` 里哪个文件夹都没关系。

**文字要分段**：写成 `["第一段", "第二段"]`。

**时间**：`"2025"`、`"2025-08"`、`"2025-08-12"`、`"2025-08-12 18:30"` 都可以。

### 中文和英文怎么写

网站有中文版和英文版，顶栏「目录」左边的小按钮可以切换。每一段给人看的文字都可以写两种语言：

| 想要 | 写法 |
|---|---|
| 只有中文 | `"title": "外滩"` |
| 中文和英文 | `"title": { "zh": "外滩", "en": "The Bund" }` |
| 分段，只有中文 | `"intro": ["第一段", "第二段"]` |
| 分段，中文和英文 | `"intro": { "zh": ["第一段", "第二段"], "en": ["First paragraph.", "Second paragraph."] }` |

- **只写一个字符串时就是中文**。以后要补英文，把 `"外滩"` 改成 `{ "zh": "外滩", "en": "The Bund" }` 就行。
- **中文一定要写，英文可以先不写**。没写英文的地方，英文版上会先显示中文。运行 `npm run config:check` 会列出还缺英文的地方和行号。
- **英文还完全没准备好**：把 `"languages": ["zh", "en"]` 改成 `["zh"]`，网站就只有中文版，语言按钮也不出现。写好了再改回来。
- **不含汉字的文字不用写两份**：例如 `"Instagram"`、人名、站名 `"Afterglow"`，英文版上照样显示，也不算缺英文。
- 系列的 `id`、照片文件名、时间，两种语言共用，不用写两遍。

### 常见操作

**加一个系列**：在 `series` 里加一段，注意和上一段之间要有逗号：

```json
    { "id": "kyoto-2025", "title": { "zh": "京都 · 初冬", "en": "Kyoto · Early Winter" }, "photos": ["kyoto-01", "kyoto-02"] }
```

- 想放在目录的第一个，就把这一段挪到 `series` 的最前面。
- 想在首页下面展示，就把 `"kyoto-2025"` 加进 `home.series`。

**把一张照片放进两个系列**：在两个系列的 `photos` 里都写上它的文件名。大图里的「来自 X」默认写排在前面的那个系列；想指定，就在这张照片的文字里加 `"mainSeries": "系列的 id"`。

**换精选**：改 `home.featured` 这个列表，写哪几张、按什么顺序都由你定。

**改每页张数**：改 `settings` 里的 `featuredPerPage`（精选）或 `allPhotosPerPage`（全部照片），比如改成 `30`。

**给照片写标题**：在 `photos` 里找到这张照片（搜文件名），加上 `"title": "……"`。还没有这张照片的话，照着别的照片加一段。

**给系列补英文名**：把 `"title": "上海 · 夏夜"` 改成 `"title": { "zh": "上海 · 夏夜", "en": "Shanghai · Summer Nights" }`。

### 最容易写错的地方

- **逗号**：同一层的每一项之间要有逗号，最后一项后面**不能**有逗号。
- **标点要用英文的**：引号 `"`、逗号 `,`、冒号 `:`。中文输入法下打出来的 `“ ” ， ：` 不行。引号**里面**的文字随便写中文。
- **大括号成对**：`{ "zh": "…", "en": "…" }` 两头的 `{ }` 都要有。
- **不能写注释**：JSON 里不能写 `//`。

写错了也没关系。运行 `npm run config:check`（几秒钟，不处理图片），会告诉你类似这样的话：

```
afterglow.json 第 87 行第 49 列：上一项后面少了逗号 ,（或者少了右括号 }）
afterglow.json 第 125 行：不认识「eng」，是不是想写「en」？
afterglow.json 第 31 行：精选里的「01-sf-golden-gat」找不到这张照片。是不是想写「01-sf-golden-gate-pink-dusk」？
```

推荐用 VS Code（免费）打开这个文件：写错的地方会直接标红，鼠标放在字段名上会显示中文说明。

这要靠文件第一行的 `"$schema"`：它指向网站仓库里的说明文件。照片文件夹 `originals/` 和网站仓库 `photos/` 是并排的，所以写 `"../photos/schema/afterglow.schema.json"`。如果挪了文件夹，提示就不出现了，运行 `npm run config:check` 会告诉你现在该写什么。不写这一行也没关系，只是编辑器里没有提示，检查和发布照常。

---

## 附录 B：小实验记录

实验都在临时目录里做，没有进分支。用的是 M0 的依赖：Astro 7.4.14、zod 4.6.7、sharp 0.35.6、Node 24。

| # | 要验证的 | 结果 | 结论 |
|---|---|---|---|
| 1 | `JSON.parse` 能不能给出行号 | 漏逗号、注释、单引号、没闭合有行列号；**多余的逗号、中文引号、空文件没有**；**重复的键不报错，悄悄留后一个** | 自己写带位置的解析器 |
| 2 | 自己写解析器难不难 | 约 80 行，给出中文提示和行列号；能认出中文标点、注释、多余的逗号，能查重复的键；和 `JSON.parse` 对照 3000 份随机 JSON 结果一致；解析原型的 4.6KB 数据用 1.2ms | 可行。实现时先算好行首位置表，避免长文件变慢 |
| 2b | 文件开头有 BOM | 开头跳过后照常解析；第 1 行出错时，有 BOM 和没 BOM 报的列号一样；文件中间的 BOM 报出了位置，但提示里是一个看不见的字 | 只跳过开头的；中间的要专门提示「看不见的字符」 |
| 3 | zod 4 能不能「一处声明」 | `z.toJSONSchema` 能生成带中文标题、说明、默认值、范围的 JSON Schema（附件就是这样生成的）；`.meta()` 写的中文名能在报错时取回来。**注意**：zod 4 的嵌套对象要用 `.prefault({})` 才会补上里面的默认值，用 `.default({})` 不会 | 可行 |
| 4 | zod 自带的中文提示能不能直接用 | 有 `zhCN`，但像「数值过小：期望 string >=1 字符」，不够白话 | 自己写 `explain`，按问题类型配中文，带字段中文名 |
| 5 | 双语示例配置对不对 | zod 通过；**ajv（另一个独立的 JSON Schema 校验器）也通过**；引用的照片全在 `originals/` 里（17 张，0 张没用上）；3 张照片各在 2 个系列里；故意留了 10 处缺英文，都能按行号列出来。按「不含汉字的两种语言通用」重算还是 10 处（`"Instagram"`、`"Afterglow"` 本来就不算） | 示例可以直接用，也可以直接当初始配置 |
| 6 | 改坏示例配置时的提示 | 13 种改法都报在正确的行上，提示见 4.4 节标 ✓ 的。中英文字的写法用的是「几种写法选一种」，zod 报出来的是笼统的「不符合任何一种」，`explain` 要按用户实际写的形状挑最接近的那一种来解释（已做到） | 可行 |
| 7 | Astro 7：`import.meta.glob` 找到的图片能不能给 `<Picture>` 用；自己算的分页能不能生成 `/page/2/` | 都能。`base: '/afterglow'`、`trailingSlash: 'always'` 下生成 `dist/page/2/index.html`，图片网址带 `/afterglow/` 前缀 | 不用 content collections |
| 8 | Astro 7：同一份源码能不能原样内联进页面、同步执行 | `?raw` 读源码 + `<script is:inline set:html>` 可以；普通的 `<script>` 会被打包成 `type="module"`（小的会直接内联），是延后执行的 | 等高行的第一次排版用内联同步脚本（8.3） |
| 9 | 数据不对时构建会不会失败 | 加载数据时抛错 → `astro build` 退出码 1，`dist/` 里没有任何页面 | 构建会挡住坏数据 |
| 10 | 图片体积和时间 | 10 张样张（长边 2000），480 / 960 / 1600 三档 AVIF + WebP，加 WebP 回退图：65 个文件，每张照片平均 467KB；冷构建 6.4 秒，有缓存 0.8 秒 | 第 5.3 节的预算 |
| 11 | 一个页面入口 `[...path].astro` 能不能按网址表生成两种语言的全部页面 | 能。生成了中文首页、`page/2/`、系列页、`p/…/`，以及它们在 `en/` 下的对应页；`404.astro` 和站点地图照常；`<html lang>` 各自正确 | 用这个做法（7.1） |
| 12 | 一个入口引用所有模板时，样式和脚本会不会跑到别的页面上 | **样式会**：系列页模板的样式出现在了首页上；**脚本不会**：只出现在系列页。另一种做法 `src/pages/[...lang]/[series].astro`（每种页面一个文件、语言作参数）也能生成全部页面，样式只在用到的页面上 | 接受「每页带全站样式」：原型全站样式约 34KB、压缩后 9.4KB，一个文件各页共用 |

## 附录 C：依赖

**不加任何新依赖。**

- M5 F8：分享卡片的图用 `sharp` 出（同步照片早就在用它），不另加依赖，也不用外部出图服务。
- M5：内联脚本构建时压缩用 `vite` 导出的 `minifySync`（rolldown 的 oxc 压缩器）。vite 是 astro 自带的依赖，没有写进 `package.json`；`tests/build/minify-script.test` 核对引用到的就是 astro 用的那一份。

- zod 是 Astro 自带的（`astro/zod`），M0 已经在用。
- 带位置的 JSON 解析器自己写。
- 站点地图用 M0 已有的 `@astrojs/sitemap`（Astro 官方维护，MIT），只是打开它的 `i18n` 选项。
- 实验里装的 ajv 只在临时目录里用来交叉验证，不进项目。测试「JSON Schema 和 schema 是否一致」时，比较生成结果即可，不需要 ajv。

## 附录 D：审查意见 1 的处理

组长 2026-12-10 的 16 条意见（任务书末尾），每条改在哪里：

| # | 意见 | 处理 | 改在哪里 |
|---|---|---|---|
| 1 | 精选第 2 页起照样有首图轮播；翻页链接带锚点 | 采纳。每页都有首图；精选 `#featured`、全部照片 `#by-date`；锚点名只在 `views/pager.js`，`PagerView` 的网址带上，组件拿它当 `id`；待定问题 14 删掉 | 3.5、6.1、8.5、14.2；`types.d.ts` 的 `PagerView`、`HomeView` |
| 2 | 「返回」在新标签页里不能后退 | 采纳。来源页是本站、并且浏览历史多于一条才后退；否则保留「返回首页」 | 3.5、8.4；`PageMeta.back` |
| 3 | 只在精选里的照片：「来自」、上一张下一张、图片描述第三档 | 采纳。引入「所在列表」：主系列，没有就是精选。不写「来自」；在精选里切换；「精选 第 N 张」。规则只在 `photoContext` | 3.4、3.5、3.6；`PhotoContext`、`PhotoView.context` |
| 4 | 大图离开时历史变成 [A, A, X] | 采纳。`replaceState` 换回 A 的地址，再 `location.replace(X)`，历史是 [A, X]；只拦截普通左键点击；列了 5 个 M3 测试用例 | 8.2、13 |
| 5 | 等高行只做一个内联脚本 | 采纳。`RowsRuntime` 每页一次，容器后面一行调用；去掉 `rows.js`；构建时剥 `export`，架构测试把关；「先隐藏、排好再显示」写清楚并列为 M2 必测 | 8.3、7.2、0.3、12 |
| 6 | 保留的系列 id 不要手写 | 采纳。`TOP_SEGMENTS` + `ASSET_DIRS` + 语言代码，在 `model/reserved.js` 合起来；架构测试检查齐全。原来名单里的 `404` 去掉了（`404.html` 是文件，不和 `/afterglow/404/` 冲突） | 3.2、0.2、0.3、场景 4 |
| 7 | 视图类型的缺口 | 采纳。新增 `PictureView`；目录缩略图、分享图都是图片对象；`NotFoundView` 每种语言带 `ChromeView` 和 id 后缀 | 6.4、7.2；`types.d.ts` |
| 8 | 视图要能单独测 | 采纳。`createSite(catalog, { basePath, resolveImage })` 是纯函数；比意见多一个 `basePath`，因为视图要用它生成网址，又不能引用 `site.config.mjs` | 2.4、2.5、0.1；`createSite` |
| 9 | 改造第 4、5 步一起合并 | 采纳「一起合并」，没选「兼容输出 `gallery.json`」：现在只有占位页，兼容代码写了马上要删 | 10.2 |
| 10 | M1 要用的组件挪前 | 采纳。`Photo`、`SeriesCard`、`cells`、`image-presets` 两档、`fade.js` 挪进 M1 | 11 |
| 11 | 首屏格子不懒加载 | 采纳。每页最先看到的那一块前 `EAGER_COUNT`（先定 6）张不懒加载，第 1 张 `fetchpriority="high"`；由视图写进每张图 | 5.3、8.6；`PictureView.loading` |
| 12 | 不含汉字的文字两种语言通用 | 采纳。规则只在 `toLocalized`；示例配置重算仍是 10 处缺英文 | 3.5、4.2、附录 A；`toLocalized` |
| 13 | `$schema` 的路径 | 采纳。配置在 `originals/` 时写 `../photos/schema/afterglow.schema.json`；`config:check` 检查找不找得到；第 14 节决定 4 里提了 | 4.2、4.4、14.1 问题 4、附录 A |
| 14 | 砍掉现在用不上的 | 采纳。去掉 `migrate`、`config:upgrade`、备份（只留「版本不是 1 就报错」）；去掉 `config:init`（`originals/` 里只有模板，没有用户写的文字）；去掉 `data-` 常量，改由测试核对 | 2.3、4.5、8.2、10.2、13 |
| 15 | 换图、改母版参数让 git 历史变大 | 采纳 | 5.3 |
| 16 | 解析器的理由；BOM；界面文字只在单元测试里查 | 采纳。理由改成「字段错误要定位到值」「查重复的键」；跳过开头的 BOM（补了实验）；`site-data` 不再查界面文字，`deploy.yml` 构建前跑 `npm test` 从「建议」改成「要改」 | 1.1、2.2、2.5、10.1、13、附录 B |
