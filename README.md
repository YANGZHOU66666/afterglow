# Afterglow

个人摄影作品站，部署在 GitHub Pages 的 `/afterglow/` 路径下，用 Astro 构建。

## 第一次使用

需要准备（每台电脑只做一次）：

1. **Node.js** 22.23.4 以上：到 <https://nodejs.org> 下载 LTS 版本的安装包，双击安装。
2. **git**：打开「终端」，输入 `git --version` 回车。如果弹出「需要安装命令行开发者工具」，点「安装」。
3. **打开终端，进到网站代码的文件夹**：「终端」在「应用程序 → 实用工具」里，也可以按 ⌘ 空格搜索「终端」。
   在终端里输入 `cd `（cd 后面有一个空格），把 `photos` 文件夹从访达拖进终端窗口，回车。
   之后所有命令都在这个窗口里运行；关掉终端以后，下次要重新做这一步。
4. **安装依赖**：运行 `npm ci`，等它装完（几分钟）。以后代码更新了（`package.json` 有变化），再运行一次。
   没装依赖就运行命令时，会提示「先运行 npm ci」。
5. **登录 GitHub**（要推送到网站时才需要）：安装 GitHub CLI（<https://cli.github.com> 下载安装包），
   在终端运行 `gh auth login`，按提示选 GitHub.com → HTTPS → 用浏览器登录，最后运行 `gh auth setup-git`。登录一次以后就不用再管了。
   还没登录时，可以先用 `npm run release -- --no-push` 只在本机提交。

准备好以后，平时只需要「加一张新照片」那几步。

## 内容从哪来

网站内容全部来自仓库外面的 `originals/` 文件夹：照片文件，加一个配置文件 `afterglow.json`。

```
originals/
├── afterglow.json        配置：站名、系列、每个系列放哪些照片、精选、照片的文字（中文、英文）
├── bay-area-dusk/        照片放在哪个文件夹都行，文件夹只是方便自己整理
│   ├── 01-xxx.jpg
│   └── 02-xxx.jpg
├── 新拍的/
│   └── 18-yyy.jpg
└── _模板/                以 _ 或 . 开头的文件夹不读；. 开头的文件不读，_ 开头的文件照常读（相机给的 _MG_1234.JPG）
```

- **照片的名字就是文件名去掉扩展名**（`01-xxx.jpg` 叫 `01-xxx`），也是它的网址 `/afterglow/p/01-xxx/`。只能用英文小写字母、数字和连字符；两张照片不能同名（放在不同文件夹也不行）。
- **只有写进配置的照片才会发布**：在某个系列的 `photos` 里，或者在首页精选 `home.featured` 里。没写进去的照片留在 `originals/` 里也没关系，同步时会提醒一句「先不发布」。
- 照片格式：JPEG（包括 `.jfif`、`.jpe`）、PNG、TIFF、WebP、AVIF。iPhone 的 HEIC/HEIF 在 Mac 上会自动转换（用系统自带的 `sips`，临时文件放在 `.cache/`，用完即删）；没有 `sips` 的电脑上，新的 HEIC 会报错、请先导出成 JPEG，已经发布过的保留现有版本。RAW、GIF、BMP、PSD 等其他格式不支持，请先导出成 JPEG；视频不读。

配置文件怎么写，照 `schema/afterglow.example.json`（17 张照片的完整示例）。要点：

| 位置 | 写什么 |
|---|---|
| `site` | `title` 站名、`languages`（`["zh"]` 或 `["zh", "en"]`）、`tagline` 一句话、`intro` 首页介绍 |
| `settings` | `heroCount` 首图轮播张数、`featuredPerPage` 精选每页张数、`allPhotosPerPage` 全部照片每页张数、`drawerSeries` 目录里列几个系列 |
| `home` | `hero` 首图轮播（不写就用首页系列的封面）、`featured` 精选、`series` 首页放哪几个系列 |
| `series` | 一个系列一项：`id`（网址，例如 `/afterglow/bay-area-dusk/`）、`title`、`intro`、`cover`（不写用第一张）、`photos`（照片的名字，按这个顺序显示） |
| `photos` | 照片的文字，都可以不写：`title` 标题、`caption` 说明、`alt` 图片描述（给读屏软件）、`date` 拍摄时间（不写就用照片自带的） |
| `about` | 关于页：`text` 正文、`contacts` 联系方式（每一项：`label` 名称，写平台名，越短越好，可以中英各写一份；`handle` 账号，显示在名称右边，不翻译、只写一份，不写就不显示；`url` 链接，`mailto:` 或网址） |
| `links` | 页脚和目录底部的其他站点 |

- 文字可以只写中文（`"title": "外滩"`），也可以中英文都写（`"title": { "zh": "外滩", "en": "The Bund" }`）。缺英文的地方，英文页上先显示中文。
- 长文字（介绍、说明）可以写成列表，一项一段。
- 用 VS Code 打开配置文件，会按 `schema/afterglow.schema.json` 提示每个字段、标出写错的地方。
- 写错时 `sync` 会停下来，说明是第几行、怎么改，什么都不会发布。先检查不发布：`npm run config:check`。

## 常用命令

| 命令 | 做什么 |
|---|---|
| `npm run sync` | 按配置把 `originals/` 同步到网站（只处理新增或改过的照片，配置里去掉的一并删掉），然后本地构建并检查 |
| `npm run config:check` | 只检查配置：写法、字段、和照片文件对不对得上。加 `-- --missing-en` 列出还没写英文的地方 |
| `npm run release` | 一键发布：`sync` + 提交生成的文件 + 推送到 GitHub，GitHub 随后自动更新网站。加 `-- --no-push` 只提交不推送 |
| `npm run preview` | 在本机预览构建好的网站：<http://localhost:4321/afterglow/> |
| `npm run dev` | 开发模式 |
| `npm test` | 自动测试（配置检查、图片处理、增删改同步、页面数据） |
| `npm run schema` | 改了配置的格式以后，重新生成 `schema/afterglow.schema.json` |
| `npm run check` | TypeScript 类型检查 |
| `npm run check:browser` | 构建以后，在本机的 Chrome（无界面）里点一遍语言按钮、普通链接、404，控制台有错误就失败；再量一遍等高行（各种宽度下铺满、不闪、出错照样显示、切换语言停在同一张）；照片慢到也淡入、淡入脚本坏了照片照样出现；照片格子读屏念的名字；每格下载的图够不够清楚；首页的轮播、系列卡片、顶栏、切换语言后停在同一张，有第 2 页时翻页停在哪里；减少动态效果时切换语言不闪模糊的照片；单张大图的打开、切换、关闭、后退、单张大图页（「关闭」去哪、到头的按钮、没有脚本时的底部按钮）、标题行和拍摄参数的几种情况、每一张照片的单张大图页；首页的「精选」「系列」标题和「查看全部」卡片、左下角的「返回」（一直在、滚到底不盖页脚、Tab 顺序、目录和大图打开时、名字太长、切换语言时不被当参照、没有脚本），来源页就是这一页自己时的「返回」和「关闭」，刷新以后认得出上一页；手机上的大图（横屏几种尺寸的照片大小、滚动、sizes，竖着的底部按钮、提示折行、读屏文字，顶上一行的范围名两行、窄屏只留 ✕，「来自」两行时的箭头）；横屏顶上一行放不下时范围名让位、提示不缩，横屏排法下用键盘滚照片区，手机、电脑各用哪句提示。约 12 分钟，每一步超过 90 秒就报出卡在哪里。找不到 Chrome 时跳过 |

命令的参数要写在 `--` 后面，例如 `npm run release -- --no-push`。少写了中间的 `--`，npm 会把参数当成它自己的设置；脚本会认出来、照你的意思办，并提醒下次的完整写法（`--no-push` 被吞掉时也绝不会推送）。

`sync` 和 `release` 会自动往上找名叫 `originals` 的文件夹，也可以用 `npm run sync -- --originals <目录>` 或环境变量 `AFTERGLOW_ORIGINALS` 指定。配置文件默认是原图目录里的 `afterglow.json`，也可以用 `--config <文件>` 指定。
一次要删掉一半以上（且至少 5 张）照片时，`sync` 会停下来，确认无误后照提示运行 `npm run release -- --allow-delete`（或 `npm run sync -- --allow-delete`）。

### 加一张新照片

1. 把照片放进 `originals/`（用访达拖进去就行，哪个文件夹都可以）。
2. 打开 `originals/afterglow.json`，把照片的名字（文件名去掉扩展名）加进某个系列的 `photos`；想写标题、说明，在 `photos` 里加一项。
3. 在「访达」里双击 `更新网站.command`（它会打开终端、运行 `npm run release`，跑完按任意键关窗口）。
   也可以自己打开终端，进到 `photos` 文件夹（见「第一次使用」第 3 步），运行 `npm run release`。
   想先在本机看看效果：运行 `npm run sync`，再运行 `npm run preview`，用浏览器打开 <http://localhost:4321/afterglow/>（看完在终端按 Ctrl+C 退出）。
4. 看到「✓ 已推送」就完成了，GitHub 会在几分钟内更新网站。如果看到「✗」，照着提示改好，再运行一次。

改文字、删照片、加系列都是一样：改配置文件（和照片），然后运行 `npm run release`。

## 隐私

- 原图不进仓库。仓库里只有处理过的网页母版图（长边 ≤2400px）。
- 母版图和网页上的每张图都**去掉了全部元数据**（EXIF、XMP、IPTC、ICC）。
- 拍摄参数用白名单读取，只有相机、镜头、焦距、光圈、快门、ISO、拍摄时间。**GPS 和相机、镜头序列号一律不读。**
- `npm run verify`（`sync` 和自动部署都会跑）逐张检查图片里有没有残留的元数据，有就失败。

## 作品数据

`npm run sync` 生成两样东西，都要提交（GitHub Actions 读不到本机的 `originals/`），都不要手改：

- `src/assets/photos/<照片>.<指纹>.jpg`：网页母版图（指纹是图片内容的前 8 位 sha256，图换了文件名就跟着换）。构建时 Astro 的 `<Picture>` 再从它生成 AVIF/WebP 和多种尺寸。
- `src/content/catalog.json`：发布数据，格式定义在 `src/model/catalog-schema.js`。文字已经统一成 `{ zh, en? }`，图片信息（尺寸、平均色、占位图）也在里面。

页面怎么读：`src/data/site-data.js` 读 `catalog.json` → `src/views/`（纯函数，按语言算出每一页要显示什么）→ `src/pages/[...path].astro` 生成每一页。代码分层和约定见 `docs/ARCHITECTURE.md`。

`.cache/` 是本机缓存（原图指纹、处理中的临时文件），不进仓库，删掉也没关系，下次同步会重新算。

## 配置

站点地址、路径前缀、图片参数都在 `site.config.mjs`。GitHub 用户名确认后只改那里的 `SITE_URL`。

## 部署

`.github/workflows/deploy.yml`：推送到 `main` 后先跑 `npm test` 和类型检查，再构建、跑一遍 `npm run verify`，通过后部署到 GitHub Pages。
`npm run verify` 还查体积：每页脚本 ≤ 28KB、样式 ≤ 40KB、HTML ≤ 150KB；每张照片的网页图（各档宽度、AVIF 和 WebP 加起来）超过 1.8MB 提醒、超过 3MB 报错，说明是哪张、可以怎么减；整站超过 700MB 提醒、超过 950MB 报错（ARCHITECTURE 5.3、8.6）。
分享卡片（发链接到聊天 App 时的预览，DESIGN 3.18）：每张照片构建时出一张 1200×630 的 JPEG 分享图（`src/build/share-images.js`），`npm run verify` 查每页的 `og:` 标签、每张分享图 ≤ 300KB、没有元数据。
处理好的网页图存在 GitHub Actions 自带的缓存里（`scripts/image-cache.mjs`），只改了文字时不重新处理图片；换了照片只处理变了的；升级 sharp 或 Astro 以后全部重新处理一遍（ARCHITECTURE 5.3）。
仓库设置 → Pages → Source 要选「GitHub Actions」。
