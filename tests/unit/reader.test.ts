import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { describe, expect, it, afterEach } from 'vitest'
import { queryBook, QueryError } from '../../src/lib/reader.ts'
import { scan } from '../../src/lib/content.ts'

const temps: string[] = []
function fixture() {
  fs.mkdirSync('.jing', { recursive: true })
  const root = fs.mkdtempSync('.jing/test-reader-')
  temps.push(root)
  function put(file: string, text: string) {
    const full = path.join(root, file)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, text)
  }
  function note(dir: string, header: string, body = '') {
    put(dir + '/index.md', '---\n' + header + '\n---\n' + body)
  }
  return { root, put, note }
}
afterEach(() => {
  for (const root of temps.splice(0)) {
    if (path.resolve(root).startsWith(path.resolve('.jing') + path.sep + 'test-reader-'))
      fs.rmSync(root, { recursive: true, force: true })
  }
})

const search = (key: string, limit = 20, offset = 0) =>
  ({ command: 'search', key, limit, offset }) as const

describe('只读查阅', () => {
  it('没有索引和 ID 也可读，移动与编辑立即可见，不生成或更改任何文件', () => {
    const { root, put, note } = fixture()
    put('entries.json', '过期索引')
    note('A/新稿', 'title: 初稿', '## 原文\n\n第一次写作')
    const file = path.join(root, 'A/新稿/index.md')
    const before = fs.readFileSync(file)
    expect(queryBook(root, { command: 'tree' })).toMatchObject({
      results: [
        { title: 'A', depth: 0, id: null, file: null, entry: false },
        { title: '初稿', depth: 1, id: null, url: null, path: 'A / 初稿' },
      ],
    })
    expect(queryBook(root, { command: 'read', key: 'A/新稿', section: '原文' })).toMatchObject({
      line: 4,
      markdown: '## 原文\n\n第一次写作',
      entry: { id: null },
    })
    expect(queryBook(root, search('写作'))).toMatchObject({ total: 1, results: [{ line: 6 }] })
    for (const command of ['links', 'assets'] as const)
      expect(queryBook(root, { command, key: '初稿' }).warnings).toEqual([])
    expect(fs.readFileSync(file)).toEqual(before)
    expect(fs.existsSync(path.join(root, 'A/_meta.json'))).toBe(false)
    expect(fs.readFileSync(path.join(root, 'entries.json'), 'utf8')).toBe('过期索引')
    expect(scan(root).errors.join()).toContain('未分配')
    fs.renameSync(path.join(root, 'A'), path.join(root, 'B'))
    note('B/新稿', 'id: abc\ntitle: 新名', '改后')
    expect(queryBook(root, { command: 'read', key: 'abc' })).toMatchObject({
      entry: { path: 'B / 新名' },
      markdown: '改后',
    })
    expect(queryBook(root, search('第一次'))).toMatchObject({ total: 0 })
  })

  it('查目录、正文、附件时隔离未发布子树，显式请求才显示', () => {
    const { root, put, note } = fixture()
    note('P/Hidden', 'title: 隐藏\ndraft: true\nid: hidden')
    note('P/Hidden/C', 'title: Child\nid: child', '保密字样')
    put('P/Hidden/file.json', '[{"x":1,"y":2}]')
    put(
      'visible/index.mdx',
      '---\ntitle: 可见\nid: public\n---\n<Chart src="../P/Hidden/file.json" x="x" y="y" type="bar" />',
    )
    expect(queryBook(root, { command: 'tree' })).toMatchObject({ results: [{ title: '可见' }] })
    expect(queryBook(root, search('保密'))).toMatchObject({ total: 0 })
    expect(() => queryBook(root, { command: 'read', key: 'child' })).toThrow('没有找到')
    expect(queryBook(root, { command: 'assets', key: 'public' })).toMatchObject({
      assets: [],
      warnings: [expect.stringContaining('草稿')],
    })
    expect(queryBook(root, search('保密'), true)).toMatchObject({
      results: [{ entry: { draft: true, id: 'child' } }],
    })
  })

  it('同名条目和章节都列出候选，永久 ID 和锚点精确选择', () => {
    const { root, note } = fixture()
    note(
      'A/W',
      'id: first\ntitle: 波\naliases: [水波]',
      '## 周期\n前段\n### 测量\n子节\n## 周期\n后段',
    )
    note('B/W', 'id: second\ntitle: 波\naliases: [水波]', '第二篇')
    for (const key of ['波', '水波']) {
      expect(() => queryBook(root, { command: 'read', key })).toThrow(
        /A \/ 波.*first[\s\S]*B \/ 波.*second/,
      )
    }
    expect(() => queryBook(root, { command: 'read', key: 'first', section: '周期' })).toThrow(
      /周期-1/,
    )
    expect(queryBook(root, { command: 'read', key: 'A/W', section: '#周期' })).toMatchObject({
      markdown: '## 周期\n前段\n### 测量\n子节',
      headings: [{ id: '周期' }, { id: '测量' }],
    })
    expect(queryBook(root, { command: 'read', key: 'first', section: '#周期-1' })).toMatchObject({
      markdown: '## 周期\n后段',
    })
    expect(() => queryBook(root, { command: 'read', key: 'first', section: '未知' })).toThrow(
      QueryError,
    )
  })

  it('按站点解析引用式、相对、章节和外部链接，不跟随代码段或执行 MDX', () => {
    const { root, note, put } = fixture()
    note('B', 'id: b\ntitle: 乙', '## 小节\n看这里')
    note(
      'A',
      'id: a\ntitle: 甲',
      '[[b]] [[b#小节|固定文字]] [原名][x] [外部](https://example.org/)\n\n[x]: ../B/index.md\n\n`[[a]]`\n\n[[missing]]',
    )
    const r = queryBook(root, { command: 'links', key: 'a' })
    expect(r).toMatchObject({
      links: [
        { label: '乙', target: { id: 'b' } },
        { label: '固定文字', anchor: '小节' },
        { label: '原名', target: { id: 'b' } },
        { kind: 'external', url: 'https://example.org/' },
      ],
      warnings: [expect.stringContaining('missing')],
    })
    put('M/index.mdx', '---\nid: test\ntitle: 组件\n---\n<Figure src={process.exit(1)} />')
    expect(queryBook(root, { command: 'assets', key: 'test' })).toMatchObject({
      assets: [],
      warnings: [expect.stringContaining('参数')],
    })
  })

  it('命令行 JSON 可以直接解析，错误返回非零状态', () => {
    function run(...args: string[]) {
      const r = spawnSync(
        process.execPath,
        ['--import', 'tsx', 'scripts/jing.ts', ...args, '--json'],
        { encoding: 'utf8' },
      )
      return { status: r.status, body: JSON.parse(r.stdout) }
    }
    expect(run('tree')).toMatchObject({ status: 0, body: { root: 'content', drafts: false } })
    expect(run('search', '词', '--limit', '0')).toMatchObject({
      status: 1,
      body: { error: expect.stringContaining('limit') },
    })
  }, 30000)
})
