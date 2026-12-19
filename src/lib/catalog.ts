import fs from 'node:fs'
import path from 'node:path'
import { isUtf8 } from 'node:buffer'
import { randomBytes } from 'node:crypto'
import { parse } from 'yaml'
import { z } from 'zod'
import { safeFile } from './assets.ts'
import { url, compare } from './base.ts'

const list = z
  .array(z.string().trim())
  .default([])
  .transform((v) => [...new Set(v.filter(Boolean))])
const title = z.string().trim().min(1)
const optional = z.string().optional()
const identifier = z
  .string()
  .regex(
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/,
    'ID 需以字母或数字开头，只使用字母、数字、短横线或下划线，最多 64 位',
  )
  .refine((id) => !/^(con|prn|aux|nul|com\d|lpt\d)$/i.test(id), 'ID 是系统保留名称')
const schema = z.strictObject({
  id: identifier.optional(),
  title,
  order: z.number().optional(),
  english: optional,
  description: optional,
  updated: z.iso.date().optional(),
  draft: z.boolean().default(false),
  aliases: list,
  related: list,
  sources: z
    .array(
      z.strictObject({
        title,
        url: z.url({ protocol: /^https?$/ }),
        author: optional,
        date: optional,
        license: optional,
        note: optional,
      }),
    )
    .default([]),
})
export type Meta = z.output<typeof schema>

const folderSchema = schema.pick({ id: true, title: true, order: true }).partial()
type RecordData = Meta & {
  id: string
  dir: string
  file: string
  markdown?: string
  parentId: string | null
  path: string
  url: string
}
type Change = { file: string; before?: string; after: string }
export const norm = (s: string) => s.normalize('NFC').toLowerCase()
export const format = (e: unknown) => (e instanceof Error ? e.message : String(e))

function save({ file, before, after }: Change) {
  if (before === after) return
  const temp = path.join(path.dirname(file), '.jing-' + randomBytes(8).toString('hex'))
  fs.writeFileSync(temp, after, {
    flag: 'wx',
    mode: before == null ? undefined : fs.statSync(file).mode,
  })
  try {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (stat ? !stat.isFile() || fs.readFileSync(file, 'utf8') !== before : before != null)
      throw Error(file + ' 同步时文件已改变，请重试')
    fs.renameSync(temp, file)
  } finally {
    if (fs.existsSync(temp)) fs.unlinkSync(temp)
  }
}

const frontmatter = /^\uFEFF?---(\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/
function readArticle(raw: string) {
  const fm = frontmatter.exec(raw)
  if (!fm) throw Error('请在开头用 --- 包围元数据，并填写 title')
  const result = schema.safeParse(parse(fm[2]))
  if (!result.success) {
    throw Error(
      result.error.issues
        .map((err) => {
          const field = err.code === 'unrecognized_keys' ? err.keys[0] : String(err.path[0])
          const row = fm[2].split('\n').findIndex((s) => s.split(':')[0].trim() === field)
          const hint =
            err.code === 'unrecognized_keys'
              ? '。可用字段 ' + Object.keys(schema.shape).join('、')
              : ''
          return '第 ' + (row + 2) + ' 行 ' + err.path.join('.') + ' ' + err.message + hint
        })
        .join('\n'),
    )
  }
  return { meta: result.data, header: fm[0], newline: fm[1] }
}

// Only ancestors of actual articles are implicit entries. A media directory never gets metadata.
export function catalog(root: string, dev: boolean, indexFile?: string) {
  let needsSync: string | undefined
  const errors: string[] = [],
    changes: Change[] = []
  const records = new Map<string, RecordData>(),
    names = new Map<string, string>(),
    ids = new Map<string, string>()
  const pending = new Set<string>(),
    drafts = new Set<string>(),
    draftPaths = new Set<string>()
  function readSource(file: string) {
    const bytes = fs.readFileSync(safeFile(root, file))
    if (!isUtf8(bytes)) throw Error(file + ' 请将文件保存为 UTF-8 后再同步')
    return bytes.toString('utf8')
  }
  function load(dir: string): boolean {
    const nodes = fs
      .readdirSync(path.join(root, dir), { withFileTypes: true })
      .filter((d) => !d.name.startsWith('.'))
    let hasChildren = false
    for (const d of nodes) {
      const child = path.posix.join(dir, d.name)
      if (d.isSymbolicLink()) errors.push(child + ' 禁止符号链接')
      else if (d.isDirectory() && load(child)) hasChildren = true
    }
    const inputs = nodes.filter((n) => n.isFile() && /^index\.mdx?$/.test(n.name))
    if (!dir) {
      if (inputs.length) errors.push('请把条目放在内容根目录下的独立文件夹中')
      return false
    }
    if (!inputs.length && !hasChildren) return false
    if (inputs.length > 1) errors.push(dir + ' 重复入口，请只保留 index.md 或 index.mdx')
    const previous = names.get(norm(dir))
    if (previous) errors.push(dir + ' 路径冲突 ' + previous)
    names.set(norm(dir), dir)
    const sidecar = dir + '/_meta.json'
    const file = inputs.length ? dir + '/' + inputs[0].name : sidecar
    try {
      const sideRaw = nodes.some((n) => n.name === '_meta.json') ? readSource(sidecar) : undefined
      const folder =
        sideRaw === undefined ? {} : folderSchema.parse(JSON.parse(sideRaw.replace(/^\uFEFF/, '')))
      const raw = inputs.length ? readSource(file) : undefined
      const article = raw === undefined ? undefined : readArticle(raw)
      const meta = article?.meta ?? schema.parse({ title: path.posix.basename(dir), ...folder })
      if (meta.id && folder.id && meta.id !== folder.id) throw Error('条目 ID 与 _meta.json 不一致')
      const id = meta.id ?? folder.id ?? 'j' + randomBytes(8).toString('hex')
      const conflict = ids.get(norm(id))
      if (conflict) errors.push(file + ' 重复 ID ' + id + '，与 ' + conflict + ' 冲突')
      ids.set(norm(id), file)
      let content = raw,
        header = article?.header
      // A read-only query must keep the original line numbers and never advertise a provisional ID.
      if (!meta.id && !indexFile) {
        if (!folder.id) pending.add(id)
        needsSync ??= path.join(root, file)
      } else if (!meta.id) {
        if (article && raw !== undefined) {
          // Insert just one line, preserving BOM, comments, line endings and the original body.
          const flow = /^(\uFEFF?---\r?\n(?:[ \t]*(?:#[^\r\n]*)?\r?\n)*[ \t]*\{)/
          content = flow.test(raw)
            ? raw.replace(flow, '$1id: "' + id + '", ')
            : raw.replace(/^(\uFEFF?---\r?\n)/, '$1id: "' + id + '"' + article.newline)
          const checked = readArticle(content)
          if (checked.meta.id !== id) throw Error('无法插入 ID，请在元数据里手动添加 id')
          header = checked.header
        } else content = JSON.stringify({ ...folder, id }, null, 2) + '\n'
        changes.push({ file: path.join(root, file), before: raw ?? sideRaw, after: content })
      }
      const markdown =
        header && content
          ? header.replace(/[^\n]/g, '') + content.slice(header.length).replaceAll('\r\n', '\n')
          : undefined
      records.set(dir, {
        ...meta,
        id,
        dir,
        file,
        markdown,
        parentId: null,
        path: meta.title,
        url: url(id),
      })
    } catch (e) {
      errors.push(file + ' ' + format(e))
    }
    return true
  }
  if (fs.existsSync(root)) {
    if (fs.lstatSync(root).isSymbolicLink()) throw Error('内容根目录不能使用符号链接')
    load('')
  }
  // Visit parents first, deriving all relationships from the current directory tree.
  const ordered = [...records.values()].reverse()
  for (const item of ordered) {
    const parent = records.get(path.posix.dirname(item.dir))
    if (parent) {
      item.parentId = parent.id
      item.path = parent.path + ' / ' + item.title
      item.draft ||= parent.draft
    }
    if (!dev && item.draft) {
      drafts.add(item.id)
      draftPaths.add(item.dir)
    }
  }
  ordered.sort(
    (a, b) =>
      (a.order ?? Infinity) - (b.order ?? Infinity) ||
      compare(a.title, b.title) ||
      a.id.localeCompare(b.id, 'en'),
  )
  if (!errors.length && indexFile) {
    const index = ordered.map(
      ({ id, title, aliases, dir, file, path, parentId, draft, url, markdown }) => ({
        id,
        title,
        aliases,
        dir,
        file,
        path,
        parentId,
        draft,
        url,
        entry: markdown !== undefined,
      }),
    )
    const stat = fs.lstatSync(indexFile, { throwIfNoEntry: false })
    if (stat && !stat.isFile()) throw Error('索引需要普通文件 ' + indexFile)
    const before = stat ? fs.readFileSync(indexFile, 'utf8') : undefined
    for (const change of changes) save(change)
    save({ file: indexFile, before, after: JSON.stringify(index, null, 2) + '\n' })
  }
  // Records were collected children first. Hide ancestors whose only descendants are drafts.
  const visible = new Set<string>()
  for (const record of records.values()) {
    if (drafts.has(record.id) || (record.markdown === undefined && !visible.has(record.dir)))
      continue
    visible.add(record.dir)
    visible.add(path.posix.dirname(record.dir))
  }
  return {
    records: ordered.filter((v) => visible.has(v.dir)),
    drafts,
    draftPaths,
    errors,
    pending,
    needsSync,
  }
}
