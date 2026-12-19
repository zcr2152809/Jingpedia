import path from 'node:path'
import { catalog, norm, format, type Meta } from './catalog.ts'
import { unified } from 'unified'
import markdown from 'remark-parse'
import mdx from 'remark-mdx'
import gfm from 'remark-gfm'
import math from 'remark-math'
import rehype from 'remark-rehype'
import highlight from 'rehype-highlight'
import html from 'rehype-stringify'
import katex from 'katex'
import { toString } from 'mdast-util-to-string'
import Slugger from 'github-slugger'
import { h, type Summary } from './base.ts'
import { Assets, relative } from './assets.ts'
import { component } from './components.ts'

type Heading = { id: string; text: string; depth: number; line: number }
export type Entry = Summary &
  Meta & {
    dir: string
    parentId: string | null
    lead?: string
    children: Entry[]
    headings: Heading[]
    body: string
    text: string
    sections: { id: string; text: string }[]
    file: string
  }
export type Book = {
  all: Entry[]
  entries: Entry[]
  roots: Entry[]
  byPath: Map<string, Entry>
  byId: Map<string, Entry>
  files: Map<string, string>
  jsonSources: Set<string>
  errors: string[]
  demo: boolean
  dev: boolean
}
const parser = (jsx: boolean) => {
  const p = unified().use(markdown).use(gfm).use(math)
  if (jsx) p.use(mdx)
  return p
}
const render = unified()
  .use(rehype, { allowDangerousHtml: true, footnoteLabel: '注释', footnoteBackLabel: '返回正文' })
  .use(highlight)
  .use(html, { allowDangerousHtml: true })
// MDX components and math are rendered to trusted HTML only after validating their inputs.
export function visit(node: any, fn: (n: any) => void) {
  fn(node)
  for (const c of node.children ?? []) visit(c, fn)
}
function replace(node: any, value: string) {
  Object.assign(node, { type: 'html', value, children: undefined, data: undefined })
}
const pos = (n: any) => n?.position?.start ?? { line: 1, column: 1 }
// Convert only prose, before deriving headings, excerpts and full-text search data.
function wikiLinks(node: any, byId: Map<string, Entry>) {
  if (!node.children || ['link', 'linkReference', 'image', 'imageReference'].includes(node.type))
    return
  node.children = node.children.flatMap((child: any) => {
    if (child.type !== 'text') {
      wikiLinks(child, byId)
      return [child]
    }
    const result = [],
      text: string = child.value
    let cursor = 0
    for (const match of text.matchAll(/\[\[([^\]#|\n]+)(?:#([^\]|\n]+))?(?:\|([^\]\n]*))?\]\]/g)) {
      const [raw, key, anchor, label] = match
      const id = key.trim(),
        prefix = text.slice(0, match.index)
      if (match.index > cursor)
        result.push({ type: 'text', value: text.slice(cursor, match.index) })
      const lines = prefix.split('\n'),
        start = pos(child)
      result.push({
        type: 'link',
        url: 'entry:' + id + (anchor ? '#' + encodeURIComponent(anchor.trim()) : ''),
        children: [{ type: 'text', value: label || byId.get(id)?.title || id }],
        position: {
          start: {
            line: start.line + lines.length - 1,
            column: lines.length === 1 ? start.column + prefix.length : lines.at(-1)!.length + 1,
          },
        },
      })
      cursor = match.index + raw.length
    }
    if (!cursor) return [child]
    if (cursor < text.length) result.push({ type: 'text', value: text.slice(cursor) })
    return result
  })
}

// Read Markdown without rendering HTML or opening every media file. Only the site passes an indexFile.
export function openBook(root: string, dev = false, indexFile?: string) {
  const { records, drafts, draftPaths, errors, pending, needsSync } = catalog(root, dev, indexFile)
  const sources = new Map(records.map((r) => [r.dir, r.markdown]))
  const trees = new Map<string, { tree: any; markdown: string } | undefined>()
  const all: Entry[] = records.map(({ markdown, ...item }) => ({
    ...item,
    entry: markdown !== undefined,
    description: item.description ?? '',
    lead: item.description,
    children: [],
    headings: [],
    body: '',
    text: '',
    sections: [],
  }))
  const byPath = new Map(all.map((e) => [e.dir, e])),
    byId = new Map(all.map((e) => [e.id, e]))
  const roots: Entry[] = []
  for (const item of all) {
    const parent = byPath.get(path.posix.dirname(item.dir))
    if (parent) parent.children.push(item)
    else roots.push(item)
  }
  function article(item: Entry) {
    const { dir, file } = item
    const markdown = sources.get(dir)
    if (markdown === undefined) return
    if (trees.has(dir)) return trees.get(dir)
    trees.set(dir, undefined)
    try {
      const tree = parser(file.endsWith('.mdx')).parse(markdown)
      const slug = new Slugger()
      wikiLinks(tree, byId)
      let section = { id: '', text: '' }
      item.sections.push(section)
      visit(tree, (n) => {
        if (n.type === 'heading') {
          if (n.depth === 1) errors.push(file + ':' + pos(n).line + ' 请从二级标题 ## 开始')
          const text = toString(n),
            key = slug.slug(text || 'section') || slug.slug('section')
          n.data = { hProperties: { id: key } }
          item.headings.push({ id: key, depth: n.depth, text, line: pos(n).line })
          section = { id: key, text: text + '\n' }
          item.sections.push(section)
        }
        if (['paragraph', 'tableCell'].includes(n.type)) {
          const text = toString(n)
          section.text += text + '\n'
          if (!item.description && n.type === 'paragraph') item.description = text.slice(0, 95)
        }
      })
      item.text = item.sections.map((s) => s.text).join(' ')
      const definitions = new Map<string, any>()
      visit(tree, (n) => {
        if (n.type === 'definition') definitions.set(n.identifier, n)
      })
      visit(tree, (n) => {
        if (n.type === 'linkReference' || n.type === 'imageReference') {
          n.type = n.type.replace('Reference', '')
          n.url = definitions.get(n.identifier)?.url
        }
      })
      trees.set(dir, { tree, markdown })
      return trees.get(dir)
    } catch (e) {
      errors.push(file + ':' + ((e as any).line || 1) + ' ' + format(e))
    }
  }
  function target(to: string, anchor = '', viaPath = to.includes('/')) {
    const t = viaPath ? byPath.get(to) : byId.get(to)
    if ((viaPath ? draftPaths : drafts).has(to)) throw Error('目标是未公开草稿 ' + to)
    if (!t) {
      const possible = all
        .filter(
          (e) =>
            norm(e.id) === norm(to) ||
            norm(path.posix.basename(e.dir)) === norm(path.posix.basename(to)) ||
            e.title === to,
        )
        .slice(0, 4)
      throw Error(
        '找不到条目 ' +
          to +
          '，请核对' +
          (viaPath ? '相对路径' : '永久 ID') +
          '。候选 ' +
          possible.map((e) => e.title + ' (' + (pending.has(e.id) ? e.dir : e.id) + ')').join('、'),
      )
    }
    if (anchor) article(t)
    if (anchor && !t.headings.some((v) => v.id === anchor))
      throw Error('失效锚点 #' + anchor + '，可用 ' + t.headings.map((v) => v.id).join('、'))
    return t
  }
  return { all, roots, byId, byPath, errors, pending, needsSync, article, target, draftPaths }
}

export function parseLink(dir: string, href: string) {
  if (/^(https?:\/\/|mailto:)/i.test(href)) return { kind: 'external', url: href } as const
  const [ref, fragment = ''] = href.split('#'),
    anchor = decodeURIComponent(fragment)
  if (!ref.startsWith('entry:') && /\.(?:pdf|png|jpe?g|webp|mp4|webm|wav|mp3|ogg)$/i.test(ref)) {
    return { kind: 'asset', ref } as const
  }
  const viaPath = !ref.startsWith('entry:')
  const to = viaPath ? (ref ? relative(dir, ref).replace(/\/index\.mdx?$/, '') : dir) : ref.slice(6)
  return { kind: 'entry', to, anchor, viaPath } as const
}

export function componentProps(n: any) {
  const props: Record<string, string> = {}
  if (n.children?.length) throw Error('组件请使用自闭合标签')
  for (const a of n.attributes) {
    if (!a.name || (typeof a.value !== 'string' && !/^-?\d+(\.\d+)?$/.test(a.value?.value)))
      throw Error('组件参数请使用字符串或数字')
    props[a.name] = typeof a.value === 'string' ? a.value : a.value.value
  }
  return props
}

export function scan(root: string, demo = false, dev = false, indexFile?: string): Book {
  const { all, roots, byId, byPath, errors, needsSync, article, target } = openBook(
    root,
    dev,
    indexFile,
  )
  if (needsSync) errors.push('存在未分配永久 ID 的条目，请先运行同步命令。首个文件 ' + needsSync)
  const files = new Map<string, string>()
  const jsonSources = new Set<string>()
  const entries = all.filter((e) => e.entry)
  for (const item of entries) article(item)
  for (const item of entries) {
    const { dir, file } = item,
      tree = article(item)?.tree,
      assets = new Assets(root, dir, jsonSources)
    if (!tree) continue
    item.related = item.related.map((ref) => {
      try {
        return target(ref).id
      } catch (e) {
        errors.push(file + ':1 ' + format(e))
        return ref
      }
    })
    visit(tree, (n) => {
      try {
        if (
          n.type === 'html' ||
          ['mdxjsEsm', 'mdxFlowExpression', 'mdxTextExpression'].includes(n.type)
        )
          throw Error('仅支持已注册的静态 MDX 组件，请移除 HTML 或可执行表达式')
        if (n.type === 'link') {
          const link = parseLink(dir, n.url)
          if (link.kind === 'external') return
          if (link.kind === 'asset') {
            n.url = assets.file(link.ref)
            return
          }
          const { to, anchor, viaPath } = link
          n.url = target(to, anchor, viaPath).url + (anchor ? '#' + encodeURIComponent(anchor) : '')
        }
        if (n.type === 'image')
          replace(
            n,
            component('Figure', { src: n.url, alt: n.alt ?? '', inline: 'true' }, assets, target),
          )
        if (n.type === 'math' || n.type === 'inlineMath')
          replace(
            n,
            katex.renderToString(n.value, {
              displayMode: n.type === 'math',
              throwOnError: true,
              output: 'htmlAndMathml',
            }),
          )
        if (n.type.startsWith('mdxJsx')) {
          replace(n, component(n.name, componentProps(n), assets, target))
        }
      } catch (e) {
        errors.push(file + ':' + pos(n).line + ':' + pos(n).column + ' ' + format(e))
        replace(n, '<strong class="error">' + h(format(e)) + '</strong>')
      }
    })
    item.body = String(render.stringify(render.runSync(tree)))
    for (const [dest, src] of assets.files) files.set(dest, src)
  }
  return { all, entries, roots, byPath, byId, files, jsonSources, errors, demo, dev }
}
