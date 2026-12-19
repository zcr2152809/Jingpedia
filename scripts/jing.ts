import { parseArgs } from 'node:util'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { format } from '../src/lib/catalog.ts'
import { queryBook, QueryError, type Query } from '../src/lib/reader.ts'

const help = `Jingpedia · 本地只读查询

用法  .\\jing.cmd <命令> [参数] [选项]
      npm run --silent jing -- <命令> [参数] [选项]

  tree   [条目]                        查看目录或指定分支
  search <关键词> [--limit 20] [--offset 0]  查找匹配段落
  read   <条目> [--section "标题或#锚点"]   阅读原文或指定章节及其子节
  links  <条目>                        查看条目链接和外部来源
  assets <条目>                        查看组件、附件路径、数据和动画名称

条目可用永久 ID、标题、英文名、别名或库内目录。含空格的参数请加引号。
  --demo     查询演示库（默认正式库）
  --drafts   包含所选库内 draft: true 的子树，仍不读取 drafts/ 工作区
  --json     输出结构化数据
  -h, --help 显示帮助

例  .\\jing.cmd search 摩擦力 --demo
    .\\jing.cmd read 自行车 --section "先转动车把" --demo --json`

function options(args: string[]) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
      demo: { type: 'boolean' },
      drafts: { type: 'boolean' },
      section: { type: 'string' },
      limit: { type: 'string' },
      offset: { type: 'string' },
    },
  })
  const [command, raw] = positionals
  const key = raw?.trim()
  if (values.help || !args.length || command === 'help') return
  if (positionals.length > 2) throw new QueryError('参数过多，带空格的标题和关键词请用引号包围。')
  if (values.section !== undefined && (command !== 'read' || !values.section.trim()))
    throw new QueryError('--section 仅用于 read，需指定章节标题或锚点。')
  if ((values.limit !== undefined || values.offset !== undefined) && command !== 'search')
    throw new QueryError('--limit 和 --offset 仅用于 search。')
  let query: Query
  if (command === 'tree' && raw === undefined) query = { command }
  else {
    if (
      command !== 'tree' &&
      command !== 'search' &&
      command !== 'read' &&
      command !== 'links' &&
      command !== 'assets'
    )
      throw new QueryError('命令无效，请用 --help 查看用法。')
    if (!key)
      throw new QueryError(
        command + ' 需要' + (command === 'search' ? '关键词。' : '条目名称或 ID。'),
      )
    if (command === 'search') {
      const limit = Number(values.limit ?? 20),
        offset = Number(values.offset ?? 0)
      if (
        !Number.isSafeInteger(limit) ||
        limit < 1 ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        values.offset === ''
      )
        throw new QueryError('--limit 需为正整数，--offset 需为非负整数。')
      query = { command, key, limit, offset }
    } else if (command === 'read') query = { command, key, section: values.section?.trim() }
    else query = { command, key }
  }
  return { query, root: values.demo ? 'examples/content' : 'content', drafts: !!values.drafts }
}

type Result = ReturnType<typeof queryBook>
type Entry = Extract<Result, { command: 'read' }>['entry']
function label(e: Entry) {
  return (e.draft ? '【草稿】' : '') + e.title + '  [' + (e.id ?? '未同步 · ' + e.dir) + ']'
}
function display(r: Result) {
  if (r.command === 'tree') {
    return (
      r.results
        .map((e) => '  '.repeat(e.depth) + label(e) + (e.entry ? '' : '  仅目录'))
        .join('\n') || '当前库为空。'
    )
  }
  if (r.command === 'search') {
    const lines = [`共 ${r.total} 处匹配，跳过 ${r.offset} 处，显示 ${r.results.length} 处。`]
    for (const hit of r.results) {
      const e = hit.entry
      lines.push(
        '',
        label(e) + '  ' + e.path,
        (e.file ?? e.dir) + ':' + hit.line + '  ' + (e.url ?? ''),
        '[' + hit.field + '] ' + hit.excerpt,
      )
    }
    return lines.join('\n')
  }
  const lines = [
    label(r.entry) + '  ' + r.entry.path,
    (r.entry.file ?? r.entry.dir) +
      (r.command === 'read' ? ':' + r.line : '') +
      '  ' +
      (r.entry.url ?? ''),
  ]
  if (r.command === 'read') {
    if (r.english) lines.push(r.english)
    if (r.aliases.length) lines.push('又称 ' + r.aliases.join('、'))
    if (r.description) lines.push(r.description)
    lines.push('', r.markdown || '暂无正文。')
    if (r.sources.length) lines.push('', ...r.sources.map((s) => s.title + '  ' + s.url))
    if (r.children.length) lines.push('', '下级条目  ' + r.children.map(label).join('、'))
  } else if (r.command === 'links') {
    if (!r.links.length) lines.push('没有找到链接。')
    for (const link of r.links) {
      const dest = link.target
      lines.push(
        `L${link.line}  ${link.kind}  ${link.label || ''} → ` +
          (dest ? label(dest) + '  ' + (dest.url ?? dest.dir) : link.url),
      )
    }
  } else {
    if (!r.assets.length) lines.push('没有找到组件或附件。')
    for (const a of r.assets) {
      lines.push('', `L${a.line}  ${a.kind}`, JSON.stringify(a.props), ...a.files)
      if (a.animations?.length) lines.push('动画  ' + a.animations.join('、'))
      for (const d of a.data) lines.push(JSON.stringify(d.value, null, 2))
    }
  }
  return lines.join('\n')
}

const args = process.argv.slice(2)
const json = args.includes('--json')
try {
  const opts = options(args)
  if (!opts) console.log(json ? JSON.stringify({ help }) : help)
  else {
    const { query, root, drafts } = opts
    const source = path.resolve(import.meta.dirname, '..', root)
    if (!existsSync(source)) throw new QueryError('找不到所选内容目录 ' + root + '，请核对本地库。')
    const result = queryBook(source, query, drafts)
    if (json) console.log(JSON.stringify({ root, drafts, ...result }))
    else {
      console.log(
        (root === 'content' ? '正式库' : '演示库') +
          (drafts ? '（含草稿）' : '') +
          '\n' +
          display(result),
      )
      for (const message of result.warnings) console.error('注意  ' + message)
    }
  }
} catch (err) {
  if (json)
    console.log(
      JSON.stringify({
        error: format(err),
        candidates: err instanceof QueryError ? err.candidates : [],
      }),
    )
  else console.error(format(err))
  process.exitCode = 1
}
