# Afterglow

个人摄影作品站，部署在 GitHub Pages 的 `/photos/` 路径下，用 Astro 构建。

## 内容从哪来

网站内容全部来自仓库外面的 `originals/` 文件夹，不需要手动编辑任何数据文件：

```
originals/
├── _site.md              可选：站名、首页介绍
├── bay-area-dusk/        一个子文件夹 = 一个系列；文件夹名就是网址 /photos/bay-area-dusk/
│   ├── _series.md        可选：系列标题、排序、封面、介绍
│   ├── 01-xxx.jpg        照片，默认按文件名排序
│   └── 01-xxx.md         可选：和照片同名的文字（标题、说明、是否首页精选……）
├── new-york-autumn/
└── _模板/                带注释的文字文件示例
```

- 以 `_` 或 `.` 开头的文件和文件夹都不处理。
- 系列文件夹名只能用英文小写字母、数字和连字符。
- 照片格式：JPEG、PNG、TIFF、WebP、AVIF。iPhone 的 HEIC/HEIF 在 Mac 上会自动转换（用系统自带的 `sips`，临时文件放在 `.cache/`，用完即删）；在没有 `sips` 的电脑上会跳过并提示。RAW 要先导出成 JPEG。
- 所有文字文件都可以不写：系列标题会用文件夹名，照片按文件名排序，封面用第一张。

## 常用命令

| 命令 | 做什么 |
|---|---|
| `npm run sync` | 把 `originals/` 同步到网站（只处理新增或改过的照片，删掉的一并删掉），然后本地构建并检查 |
| `npm run release` | 一键发布：`sync` + 提交生成的文件 + 推送到 GitHub，GitHub 随后自动更新网站。加 `-- --no-push` 只提交不推送 |
| `npm run preview` | 在本机预览构建好的网站：<http://localhost:4321/photos/> |
| `npm run dev` | 开发模式 |
| `npm test` | 自动测试（图片处理、文字解析、增删改同步） |
| `npm run check` | TypeScript 类型检查 |

`sync` 和 `release` 会自动往上找名叫 `originals` 的文件夹，也可以用 `-- --originals <目录>` 或环境变量 `AFTERGLOW_ORIGINALS` 指定。
一次要删掉一半以上（且至少 5 张）照片时，`sync` 会停下来，确认无误后加 `-- --allow-delete` 再跑。

### 加一张新照片

1. 把照片放进 `originals/` 里对应的系列文件夹。
2. （可选）旁边放一个同名的 `.md` 写标题和说明，格式照 `originals/_模板/照片同名.md`。
3. 运行 `npm run release`。

改文字、删照片、加系列都是一样：改文件夹，然后运行 `npm run release`。

## 隐私

- 原图不进仓库。仓库里只有处理过的网页母版图（长边 ≤2400px）。
- 母版图和网页上的每张图都**去掉了全部元数据**（EXIF、XMP、IPTC、ICC）。
- 拍摄参数用白名单读取，只有相机、镜头、焦距、光圈、快门、ISO、拍摄时间。**GPS 和相机、镜头序列号一律不读。**
- `npm run verify`（`sync` 和自动部署都会跑）逐张检查图片里有没有残留的元数据，有就失败。

## 作品数据

`npm run sync` 生成两样东西，都要提交（GitHub Actions 读不到本机的 `originals/`），都不要手改：

- `src/assets/photos/<系列>/<照片>.jpg`：网页母版图。构建时 Astro 的 `<Picture>` 再从它生成 AVIF/WebP 和多种尺寸。
- `src/content/gallery.json`：全站文字和照片信息，格式定义在 `src/lib/content-model.mjs`。

页面通过三个 content collection 读取（定义在 `src/content.config.ts`，取数据用 `src/lib/gallery.ts`）：

**site**（只有一条）：`title` 站名、`summary` 首页介绍的纯文本摘要；正文用 `render()`。

**series**：`id` 文件夹名（网址）、`title`、`summary`、`cover`（引用 photos）、`order`；正文（系列介绍）用 `render()`。

**photos**：id 是 `系列/照片名`。

| 字段 | 说明 |
|---|---|
| `series` | 所属系列（引用 series） |
| `slug` | 照片在网址里的名字，由文件名生成 |
| `order` | 在系列里的位置，从 1 开始 |
| `image` | 母版图，直接交给 `<Picture>` / `<Image>` |
| `title`、`alt` | 用户写的标题、替代文字，可能没有 |
| `featured` | 是否首页精选 |
| `width`、`height` | 母版图尺寸 |
| `placeholder` | 16px 宽的模糊占位图（WebP data URI） |
| `exif` | 拍摄参数，可能没有：`camera` `lens` `focalLength` `aperture` `shutter` `iso` `takenAt` |
| `summary` | 照片说明的纯文本摘要；正文用 `render()` |

文字文件的字段（中文名，也接受括号里的英文名）：

| 文件 | 字段 |
|---|---|
| `_site.md` | 标题 (title) |
| `_series.md` | 标题 (title)、排序 (order)、封面 (cover) |
| `照片名.md` | 标题 (title)、精选 (featured)、排序 (order)、替代文字 (alt)、相机 (camera)、镜头 (lens)、焦距 (focalLength)、光圈 (aperture)、快门 (shutter)、ISO / 感光度 (iso)、拍摄日期 (takenAt) |

正文（第二条 `---` 下面）就是首页介绍、系列介绍或照片说明，支持 Markdown。

## 配置

站点地址、路径前缀、图片参数都在 `site.config.mjs`。GitHub 用户名确认后只改那里的 `SITE_URL`。

## 部署

`.github/workflows/deploy.yml`：推送到 `main` 后用 `withastro/action` 构建，跑一遍 `npm run verify`，通过后部署到 GitHub Pages。
仓库设置 → Pages → Source 要选「GitHub Actions」。
