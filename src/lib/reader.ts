import path from 'node:path'
import { toString } from 'mdast-util-to-string'
import { Assets } from './assets.ts'
import { format, norm } from './catalog.ts'
import { component } from './components.ts'
import { componentProps, openBook, parseLink, visit, type Entry } from './content.ts'

export class QueryError extends Error {
  constructor(
    message: string,
    readonly candidates: unknown[] = [],
  ) {
    super(message)
  }
}

type Book = ReturnType<typeof openBook>

// Track exactly the dependencies opened by the site's static component renderer.
class ReadingAssets extends Assets {
  data: { file: string; value: unknown }[] = []
  animations?: string[]
  constructor(
    root: string,
    dir: string,
    private hidden: Set<string>,
  ) {
    super(root, dir)
  }
  protected override resolve(ref: string, dir = this.dir) {
    const id = super.resolve(ref, dir)
    for (let parent = path.posix.dirname(id); parent !== '.'; parent = path.posix.dirname(parent)) {
      if (this.hidden.has(parent)) throw Error('资源位于未公开草稿中')
    }
    return id
  }
  override json(ref: string) {
    const value = super.json(ref)
    this.data.push({ file: path.resolve(this.root, this.resolve(ref)), value })
    return value
  }
  override model(ref: string) {
    const result = super.model(ref)
    this.animations = result.animations
    return result
  }
}

function reference(book: Book, root: string, e: Entry, anchor = '') {
  const pending = book.pending.has(e.id)
  return {
    id: pending ? null : e.id,
    title: e.title,
    path: e.path,
    dir: e.dir,
    file: pending && !e.entry ? null : path.resolve(root, e.file),
    url: pending ? null : e.url + (anchor ? '#' + encodeURIComponent(anchor) : ''),
    draft: e.draft,
    entry: e.entry,
  }
}

type Ref = ReturnType<typeof reference>
type Link = {
  kind: string
  line: number
  label?: string
  target?: Ref
  url?: string
  anchor?: string
}
type Asset = {
  kind: string
  line: number
  props: Record<string, string>
  files: string[]
  data: ReadingAssets['data']
  animations?: string[]
}

function inspect(book: Book, root: string, e: Entry, tree: any) {
  const links: Link[] = [],
    assets: Asset[] = []
  const resolve = (
    kind: string,
    line: number,
    to: string,
    label?: string,
    anchor = '',
    viaPath?: boolean,
  ) => {
    const t = book.target(to, anchor, viaPath)
    links.push({
      kind,
      line,
      label,
      target: reference(book, root, t, anchor),
      anchor: anchor || undefined,
    })
    return t
  }
  const warn = (line: number, err: unknown) =>
    book.errors.push(e.file + ':' + line + ' ' + format(err))
  for (const id of e.related) {
    try {
      resolve('related', 1, id)
    } catch (err) {
      warn(1, err)
    }
  }
  for (const source of e.sources)
    links.push({ kind: 'source', line: 1, label: source.title, url: source.url })
  if (tree)
    visit(tree, (node) => {
      const line = node.position?.start.line ?? 1
      try {
        let kind: string, props: Record<string, string>
        if (node.type === 'link') {
          const link = parseLink(e.dir, node.url)
          const label = toString(node)
          if (link.kind === 'external') {
            links.push({ kind: 'external', line, label, url: link.url })
            return
          }
          if (link.kind === 'entry') {
            resolve('link', line, link.to, label, link.anchor, link.viaPath)
            return
          }
          kind = 'attachment'
          props = { src: link.ref, title: label }
        } else if (node.type === 'image') {
          kind = 'Figure'
          props = { src: node.url, alt: node.alt || '' }
        } else if (node.type.startsWith('mdxJsx')) {
          kind = node.name
          props = componentProps(node)
        } else return
        const a = new ReadingAssets(root, e.dir, book.draftPaths)
        if (kind === 'attachment' && node.type === 'link') a.file(props.src)
        else component(kind, props, a, (id) => resolve(kind, line, id))
        if (props.source) links.push({ kind: 'source', line, url: props.source })
        if (kind !== 'EntryCard') {
          assets.push({
            kind,
            line,
            props,
            files: [...new Set([...a.files.values(), ...a.data.map((d) => d.file)])],
            data: a.data,
            animations: a.animations,
          })
        }
      } catch (err) {
        warn(line, err)
      }
    })
  return { links, assets }
}

function names(e: Entry) {
  return [e.title, ...e.aliases, e.english || ''].filter(Boolean)
}
function matchEntry(book: Book, root: string, key: string) {
  const q = norm(key)
  const byId = book.all.find((e) => !book.pending.has(e.id) && norm(e.id) === q)
  if (byId) return byId
  const choices = book.all.filter((e) => [...names(e), e.path, e.dir].some((s) => norm(s) === q))
  if (!choices.length)
    throw new QueryError('没有找到「' + key + '」。请核对所选库，或用 search 查找关键词。')
  if (choices.length > 1) {
    const candidates = choices.map((e) => reference(book, root, e))
    throw new QueryError(
      '存在同名条目，请用 ID 或目录重试。\n' +
        candidates.map((c) => c.path + '  [' + (c.id ?? c.dir) + ']').join('\n'),
      candidates,
    )
  }
  return choices[0]
}

function read(e: Entry, article: ReturnType<Book['article']>, section?: string) {
  const { markdown = '' } = article ?? {}
  const outline = e.headings
  const lines = markdown.split('\n')
  let line = Math.max(1, lines.findIndex((l) => l.trim()) + 1)
  let end = lines.length
  let anchor = ''
  if (section) {
    let matches = section.startsWith('#')
      ? outline.filter((h) => h.id === section.slice(1))
      : outline.filter((h) => norm(h.text) === norm(section))
    if (!matches.length) matches = outline.filter((h) => h.id === section)
    if (matches.length !== 1) {
      const choices = matches.length ? matches : outline
      throw new QueryError(
        (matches.length ? '存在同名章节，请用锚点。' : '没有找到该章节。') +
          choices.map((h) => '\n' + h.text + '  #' + h.id).join(''),
        choices,
      )
    }
    const start = matches[0]
    line = start.line
    anchor = start.id
    const next = outline.find((h) => h.line > line && h.depth <= start.depth)
    if (next) end = next.line - 1
  }
  return {
    line,
    anchor,
    headings: outline.filter((h) => h.line >= line && h.line <= end),
    markdown: lines
      .slice(line - 1, end)
      .join('\n')
      .trimEnd(),
    english: e.english,
    aliases: e.aliases,
    description: e.lead,
    updated: e.updated,
    sources: e.sources,
    related: e.related,
  }
}

function search(book: Book, root: string, query: string, offset: number, limit: number) {
  const q = norm(query)
  const hits: {
    entry: Ref
    field: string
    line: number
    anchor: string
    excerpt: string
    rank: number
  }[] = []
  for (const e of book.all) {
    let anchor = ''
    function add(field: string, value: string, line: number, rank: number) {
      const at = norm(value).indexOf(q)
      if (at < 0) return
      const start = Math.max(0, at - 60),
        end = at + q.length + 100
      const excerpt = (start ? '…' : '') + value.slice(start, end) + (end < value.length ? '…' : '')
      hits.push({ entry: reference(book, root, e, anchor), field, line, anchor, excerpt, rank })
    }
    const name = names(e).find((s) => norm(s) === q) ?? names(e).find((s) => norm(s).includes(q))
    if (name)
      add(
        name === e.title ? 'title' : name === e.english ? 'english' : 'alias',
        name,
        1,
        norm(name) === q ? 0 : 1,
      )
    if (e.lead) add('description', e.lead, 1, 2)
    const article = book.article(e)
    if (!article) continue
    visit(article.tree, (n) => {
      const line = n.position?.start.line ?? 1
      if (n.type === 'heading') {
        anchor = n.data.hProperties.id
        add('heading', toString(n), line, 2)
      } else if (['paragraph', 'tableCell', 'math', 'code'].includes(n.type)) {
        add('body', toString(n), line, 3)
      } else if (n.type.startsWith('mdxJsx')) {
        for (const a of n.attributes) {
          if (
            ['title', 'alt', 'caption', 'transcript'].includes(a.name) &&
            typeof a.value === 'string'
          )
            add(a.name, a.value, line, 3)
        }
      }
    })
  }
  hits.sort((a, b) => a.rank - b.rank)
  return {
    query,
    total: hits.length,
    offset,
    results: hits.slice(offset, offset + limit).map(({ rank, ...hit }) => hit),
  }
}

export type Query =
  | { command: 'tree'; key?: string }
  | { command: 'search'; key: string; limit: number; offset: number }
  | { command: 'read'; key: string; section?: string }
  | { command: 'links' | 'assets'; key: string }

export function queryBook(root: string, q: Query, drafts = false) {
  const book = openBook(root, drafts)
  if (book.errors.length) throw new QueryError(book.errors.join('\n'))
  const warnings = book.errors
  const ref = (e: Entry) => reference(book, root, e)
  if (q.command === 'tree') {
    const results: (Ref & { depth: number; parentId: string | null })[] = []
    const walk = (e: Entry, depth: number) => {
      const parentId = e.parentId && !book.pending.has(e.parentId) ? e.parentId : null
      results.push({ ...ref(e), depth, parentId })
      for (const c of e.children) walk(c, depth + 1)
    }
    if (q.key) walk(matchEntry(book, root, q.key), 0)
    else book.roots.forEach((e) => walk(e, 0))
    return { command: q.command, results, warnings } as const
  }
  if (q.command === 'search')
    return {
      command: q.command,
      ...search(book, root, q.key, q.offset, q.limit),
      warnings,
    } as const
  const e = matchEntry(book, root, q.key)
  const article = book.article(e)
  if (e.entry && !article) throw new QueryError(book.errors.join('\n'))
  if (q.command === 'read') {
    const content = read(e, article, q.section)
    return {
      command: q.command,
      entry: reference(book, root, e, content.anchor),
      ...content,
      children: e.children.map(ref),
      warnings,
    } as const
  }
  const { links, assets } = inspect(book, root, e, article?.tree)
  if (q.command === 'links') return { command: q.command, entry: ref(e), links, warnings } as const
  return { command: q.command, entry: ref(e), assets, warnings } as const
}
