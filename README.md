# Jingpedia

用文件夹整理、用 Markdown 写作的个人百科。正文和目录是独立 HTML 页面。项目内的交互功能使用本地资源。

## 在 Windows 上启动

使用 Node.js 24 或更高版本和 pnpm。打开项目根目录中的 PowerShell，首次使用时先安装锁定的依赖。

~~~powershell
pnpm install --frozen-lockfile
pnpm run hooks:install
npm.cmd run dev
~~~

打开[本地百科](http://127.0.0.1:4321/)，实际地址以终端为准。首次使用可以从空库开始。服务运行时可以直接编辑 `index.md` 或 `index.mdx`，保存后会自动同步并刷新页面。按 Ctrl+C 停止。依赖已安装时，`pnpm dev` 和 `npm.cmd run dev` 等效。

多个浏览器窗口可以共用同一个地址。如果重复启动开发服务，新服务会自动选择空闲端口。每个服务使用独立的预览缓存，共用同一份条目和本地索引。

首页和条目页共用一套目录。点左侧箭头展开下级，点名称打开页面，点左上角的 Jingpedia 回到扉页。手机上可用左上角菜单或扉页的「打开目录」。

右上角可选「浅色」和「深色」。首次打开或以前使用「系统」时默认显示浅色。浏览器会记住手动选择的主题。

## 用文件夹组织条目

正式库放在 `content/`。每个条目有自己的文件夹，顶层条目与其他条目的写法相同。父文件夹决定唯一的直接上级。将文件夹移到 `content/` 下就能成为顶层条目。

例如在 `content/观察/鲸鱼/index.md` 新建一篇笔记，保存为 UTF-8。

~~~md
---
title: 鲸鱼
---
第一次观察。
~~~

再建 `content/睡眠/index.md`。这里指定易读的示例 ID，平时只填 `title` 就可以。

~~~md
---
id: sleep
title: 睡眠
---
## 节律

夜间观察。
~~~

运行 `npm.cmd run dev` 后，程序自动分配缺失的 ID，并把条目清单写到项目根目录的 `entries.json`。网站未运行时可以直接执行 `npm.cmd run sync`。索引里可按标题和别名查找条目，同名时再核对 `dir`。保留文件头里的 `id`，在鲸鱼的正文里加入下面这行。

~~~md
参见[[sleep#节律|睡眠中的节律]]。这篇笔记的现名是《[[sleep]]》。
~~~

试着将 `睡眠` 文件夹移入 `观察`，并把 `title` 改为「夜间休息」。第一个链接仍显示「睡眠中的节律」，第二个自动显示「夜间休息」。两个链接都指向 [同一条目](http://127.0.0.1:4321/entry/sleep/)，第一个会定位到「节律」一节。

[写作指南](docs/author-guide.md) 说明了如何给上级目录补正文、复制条目、处理同名和检查失效链接。

## 查阅与检查

在项目根目录使用下列命令。条目名和章节名取自上面的例子。阅读 CLI 直接读取源文件，网站关闭时也能用。

~~~powershell
.\jing.cmd tree
.\jing.cmd search "夜间"
.\jing.cmd read sleep --section "节律" --json
~~~

| 命令 | 用途 |
| --- | --- |
| `npm.cmd run sync` | 分配缺少的永久 ID，重建本机索引 |
| `npm.cmd run check` | 检查 TypeScript、条目、引用和附件 |
| `npm.cmd run build` | 同步并生成 `dist/` |
| `npm.cmd run preview` | 构建并[在本机预览](http://127.0.0.1:4121/) |
| `npm.cmd test` | 运行自带测试数据的单元测试 |
| `npm.cmd run test:e2e` | 用 Playwright 和本机 Chrome 验证临时库的编辑、导航和移动 |
| `npm.cmd run test:scale` | 测量 500 篇临时条目的构建和查询 |
| `npm.cmd run check:public` | 暂存后检查主仓库的文件范围和内容依赖，不提交、不推送 |

[写作指南](docs/author-guide.md) · [组件参数](docs/components.md) · [CLI 使用与问答](docs/cli.md)

## 版本管理

- 主仓库保存 `content/` 中可公开的原文、`_meta.json`、条目实际使用的附件和数据，以及网站、CLI、公共测试、文档和依赖配置。将永久 ID 与正文一起提交，保留目录下的元数据文件。`content/` 内所有条目都参与构建，公开仓库中可直接阅读原文。
- 主项目可独立运行。`drafts/`、`examples/` 和 `skills/` 下的个人工具均由本地单独维护，克隆主仓库不会下载它们。草稿与未公开资料放在 `drafts/`，可编辑的模型和制作脚本放在 `drafts/主题/实验/`。缺少 `drafts/` 不影响正式命令。CLI 只读取选定的内容库。
- `examples/` 保存演示条目和测试。带 `:demo`、`--demo` 的命令以及 `demo:assets` 需要本地演示库，缺少时会报错。
- `entries.json`、`dist/`、`dist-demo/`、`.jing/`、测试输出、日志和安装的依赖可以重新生成。构建会清理对应的输出目录。避免把手工工程放入这些目录。
- 暂存指定改动后，用 `git diff --cached --stat` 与 `npm.cmd run check:public` 核对文件。该检查要求 `content/` 和 `.gitignore` 没有未暂存变动，会检查被忽略的已跟踪文件、子仓库指针、缺少或未引用的附件。仍需自行审核原文、隐私、来源授权和提交历史。

## 发布到 GitHub Pages

从 [部署与检查](docs/publishing.md) 了解首次设置、容量限制和检查失败的处理。只在已核对的可信副本运行 `pnpm run hooks:install`，每次克隆安装一次。主仓库提交时自动检查文件范围，推送前校验提交历史并隔离构建，推送到 `main` 后由 GitHub Actions 验证并发布 `dist/`。

- 用 `pnpm run preview:pages` 在本机预览 `/Jingpedia/` 下的工作区内容。命令行会显示实际地址。
- 用 `pnpm run size` 查看最近一次正式构建的容量。用 `pnpm run check:release` 复核本地 HEAD 及其历史，这两个命令都不会推送。

## 构建与刷新

- 静态页面由 `scripts/site.ts` 调用 `src/lib/content.ts`、`src/lib/pages.ts` 和 `src/lib/components.ts` 生成。这里采用 TypeScript 静态生成器，使用 unified、remark 和 rehype 解析文章，用 esbuild 按需拆分交互代码。MDX 支持已注册的静态组件和字面量参数。Three.js 和 Pagefind 按需加载。
- 写作模式下，每次保存重新扫描选定库。正式构建完成 HTML 后才运行 Pagefind。正式库为空时不生成空索引。编辑源码中的生成器后需重启，编辑文章和资源无须重启。

## 常见问题

- **搜索不到刚修改的文章**　确认正在使用 `dev` 和正确的正式或演示库。`preview` 启动时生成快照，后续编辑请使用 `dev`。
- **链接或模型加载失败**　先运行 `npm.cmd run sync` 和 `npm.cmd run check`，核对 ID、章节、资源相对路径、部件节点、贴图和缓冲区。若浏览器无法启用 WebGL 2，仍可使用海报和部件列表。
- **依赖安装失败**　先用 `node --version`、`pnpm --version` 检查版本。若本机缓存仍完整，可用 `pnpm install --offline --frozen-lockfile`。
- **端口不同或打不开**　查看当前终端的实际地址并保持终端运行。直接双击 HTML 无法加载根路径资源。请勿把开发服务器暴露到公网。
