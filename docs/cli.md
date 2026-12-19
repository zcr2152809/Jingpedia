# 用 jing 查阅百科

在 Jingpedia 根目录运行。使用现有的 Node.js 24 和项目依赖，网站可以保持关闭。PowerShell 用 `.\jing.cmd`，也可以运行 `pnpm jing` 或 `npm.cmd run --silent jing --`，在后面接相同的参数。项目不会向系统注册全局命令。

## 从问题找到出处

只下载主项目时，先用 `.\jing.cmd tree` 查看正式目录，再用 `.\jing.cmd search "关键词"` 查自己的内容。空库会返回空结果。下面带 `--demo` 的例子需要另外准备本地演示库。以自行车为例，可以先查关键词，再读整节。

~~~powershell
.\jing.cmd search "摩擦力" --demo
.\jing.cmd read "自行车" --section "先转动车把" --demo
.\jing.cmd assets "自行车" --demo --json
~~~

搜索会给出命中段落的起始行和章节地址。第二条命令保留 Markdown 里的原句、公式和链接。第三条列出条目引用的模型、插图与传动示意图，可以从模型的部件表核对前叉说明。动画名只表示文件中有这个片段，具体怎样转动仍需查看模型。

如果在 Codex 中安装了个人 Jingpedia Skill，可以明确进入百科模式，然后用自然语言问“只根据演示库，链条没接前轮，前轮为什么会转？请附出处。”CLI 负责提供原始资料，Agent 负责对照、解读和引用。

## 命令

| 在项目根目录运行 | 结果 |
| --- | --- |
| `.\jing.cmd tree` | 正式库完整目录，含只有下级的节点 |
| `.\jing.cmd tree 人造物 --demo` | 从选中条目开始的子树 |
| `.\jing.cmd search "半脑睡眠" --demo` | 命中字段、片段、源文件和章节 |
| `.\jing.cmd read 鲸类 --demo` | 按别名读取《鲸鱼》全文 |
| `.\jing.cmd read whale --section "水下的休息" --demo` | 指定大节及其子节，截止到下一个同级或更高级标题 |
| `.\jing.cmd links whale --demo` | 正文链接的显示文字、目标、锚点，以及组件目标、关联和外部来源 |
| `.\jing.cmd assets 齿轮 --demo` | 附件绝对路径、图表原始数值、部件和动画名等 |
| `.\jing.cmd --help` | 查看参数 |

- 选库时默认读 `content/`。`--demo` 切换到 `examples/content/`，每次只读一套库。默认排除设置 `draft: true` 的整个子树。加 `--drafts` 才显示这些条目。项目外层的 `drafts/` 讨论区始终不在查询范围内。
- 定位条目时优先匹配永久 ID，也接受标题、英文名、别名、显示路径和库内目录，例如 `"Nature/Animal/Whale"`。多个条目匹配会列出候选，改用 ID 或目录重试。重名章节可按提示用 `--section "#周期-1"` 精确定位。包含空格或 `#` 的值请加引号。
- 搜索按连续字符串匹配，忽略英文大小写。查标题、别名、英文名、摘要、章节、正文、代码、公式以及组件的标题、替代文字、图注和音频文字稿。不会自动扩展同义词或扫描二进制附件。要查部件和外部数据表，请先用 `assets`。精确名称优先，每段最多一条结果。`--limit 20 --offset 0` 控制分页，按命中处数计。
- 查询读取当前保存的源文件，文件夹改名或移动后可直接重查。不会写入 ID、更新 `entries.json`、运行 MDX 表达式、联网或启动服务。没有永久 ID 的条目仍可按名称或目录读取，尚无可引用的站点 URL。需要正式分配 ID 时另行使用对应库的同步命令。

## 给 Agent 的输出

所有命令均可加 `--json`。标准输出为单个 JSON 对象，程序调用可直接传参数给 `node --import tsx scripts/jing.ts`，避免拼接 shell 指令。正常查询退出码为 0，查无匹配的搜索返回空数组。参数、目录或定位错误返回非零退出码和 `error`，有歧义时附 `candidates`。读到局部异常时检查 `warnings`，例如缺图、坏链接或无法解析的正文。不要把不完整的结果当作不存在的证据。

| 命令 | 主要字段 |
| --- | --- |
| `tree` | `results[]` 为按目录顺序展开的条目，`depth` 从本次查询的根节点算起，`parentId` 指实际父条目 |
| `search` | `total`、`offset`、`results[]`，每处给出 `entry`、`field`、`line`、`anchor` 和 `excerpt` |
| `read` | `entry`、`markdown`、`line`、`headings`、`sources`、`children` 和条目元数据 |
| `links` | `links[]` 按引用位置保留多次出现的链接。内部目标为 `target`，外部链接为 `url` |
| `assets` | `assets[]` 含 `kind`、`line`、`props`、`files`、`data[].value` 和模型的 `animations` |

条目中的 `path` 是显示路径，`dir` 是库内目录，`file` 是本机绝对路径，`url` 是站点相对地址。没有永久 ID 时 `id` 和 `url` 均为 `null`。`entry: false` 表示该目录还没有正文文件。行号从 1 开始，元数据命中定位到文件头。引用时优先使用源文件和章节，站点正在运行时也可将实际服务地址与 `url` 拼接。
