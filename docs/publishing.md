# 部署与检查

项目主页默认地址为 `https://用户名.github.io/Jingpedia/`。主仓库的原文、附件、提交记录都对外可见。网站只部署 `dist/`。个人笔记、实验和工程留在独立的 `drafts/`，不要加入主仓库。演示和个人工具也只在本机维护。

## 在本机准备

使用 Node.js 24、项目指定的 pnpm 和 Git。在已核对内容的主仓库根目录安装依赖和钩子。每个新克隆都要单独启用钩子，安装器只修改本仓库的配置，遇到已有其他钩子会停止。

~~~powershell
pnpm install --frozen-lockfile
pnpm run hooks:install
git config --local --get core.hooksPath
~~~

最后一行应输出 `.githooks`。提交和推送进程需要能找到 Node.js。在 Windows 已有依赖时也可以用 `npm.cmd run 命令名`。本机浏览器测试默认用 Chrome。

## 从编辑到上线

1. 在本地草稿区讨论。确认收录后，将正文和所需网页资源放入 `content/`。所有条目采用同一可见性。旧版草稿字段会导致校验报错，先确认内容能否公开，再移走私人草稿或去掉已确认公开的旧字段。
2. 开发服务自动同步 ID。离线编辑后运行 `pnpm run sync`，核对正文、目录元数据、引用和附件。用 `pnpm run preview:pages` 在本机预览当前文件，按输出地址检查搜索、图片、交互和深层链接。普通 `dev`、`preview` 使用根路径。
3. 只暂存本次要提交的文件，检查 `git diff --cached --stat` 和实际差异。`git commit` 触发 `pre-commit`，快速检查暂存版本中的私有路径、受限文件、被忽略的文件、链接、子仓库指针和单个文件大小。可以用 `pnpm run check:staged` 单独执行。
4. 提交后可运行 `pnpm run check:release`。它检查当前 HEAD 的整个可达历史，再从提交还原隔离副本，使用本机已安装的依赖校验公开范围、ID、引用、资源、类型、单元测试、项目路径构建和容量。不会发送文件。暂存区、未提交编辑和其他本地仓库不进入副本。依赖变更后应先按锁文件安装。
5. 决定公开时，核对远端、分支和本次所有提交。推送会自动运行 `pre-push`，按 Git 给出的分支新旧提交检查新增历史及最终版本。首次推送检查全部可达历史。失败会中止推送并保留提交。历史中出现私人文件时先处理历史，仅在最新版本删除文件仍会暴露旧内容。
6. GitHub 收到 `main` 的推送后会运行 [Pages 工作流](../.github/workflows/pages.yml)。在干净环境中按锁文件安装依赖，通过公开范围、类型、内容、单元与浏览器测试后才构建和发布。只有部署任务有写入 Pages 的权限。查看 Actions 的部署结果和实际网址。远端检查失败时，源文件已上传，不能依靠工作流保护隐私。

`pnpm run check:public` 可单独核对当前工作区与 Git 索引的内容依赖，要求 `content/` 和 `.gitignore` 没有未暂存的修改。有其他未完成条目时使用提交后的隔离检查。自动检查按路径、文件模式、大小和结构判断，不能判断文字、媒体、提交说明或作者资料是否适合公开。请人工复核隐私和素材授权。

## GitHub 首次设置

决定公开后再创建名为 `Jingpedia` 的公开空仓库并连接主仓库。核对仓库地址及全部本地提交。仓库的 **Settings → Pages → Build and deployment → Source** 选择 **GitHub Actions**。若空仓库尚不能设置 Pages，先完成首次授权推送，再设置来源并在 Actions 中重新运行首次工作流。无需提交 `dist/`。参见 [GitHub Pages 发布来源](https://docs.github.com/zh/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)。

工作流通过 `configure-pages` 获取实际的站点路径。手动执行 `pnpm run build:pages` 或 `pnpm run preview:pages` 时默认使用 `/Jingpedia/`，可用环境变量 `JING_BASE_PATH` 指定其他目录或 `/`。本地源文件索引和 CLI 仍使用 `/entry/ID/`，拼接访问地址时保留站点前缀。不要在 Markdown 里硬编码仓库名。

## 容量

`pnpm run size` 统计最近一次正式构建的 `dist/`，列出分类、剩余空间和最大的五个文件。变更后用 `pnpm run build:pages` 重新生成。按十进制 MB 计，500 MB 起提醒，800 MB 起加强预警，超过 1,000 MB 时中断发布。单个 Git 文件超过 50 MiB 提醒，超过 100 MiB 拦截。仓库历史、依赖、草稿和演示库不计入网页容量。

参见 [Pages 使用限制](https://docs.github.com/zh/pages/getting-started-with-github-pages/github-pages-limits) 和 [GitHub 文件大小限制](https://docs.github.com/zh/repositories/working-with-files/managing-large-files/about-large-files-on-github)。
