import { describe, it, expect, afterEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { scan as check } from '../../src/lib/content.ts'
import { generate } from '../../scripts/site.ts'
import { pages } from '../../src/lib/pages.ts'
import { relative } from '../../src/lib/assets.ts'
const dirs: string[] = []
function scan(root: string, demo = false, dev = false) {
  return check(root, demo, dev, root + '/.entries.json')
}
function temp() {
  fs.mkdirSync('.jing', { recursive: true })
  const root = fs.mkdtempSync('.jing/test-')
  dirs.push(root)
  function write(file: string, s: string) {
    fs.mkdirSync(path.dirname(root + '/' + file), { recursive: true })
    fs.writeFileSync(root + '/' + file, s)
  }
  function md(id: string, body = '', meta = '') {
    write(id + '/index.md', '---\ntitle: ' + path.basename(id) + '\n' + meta + '\n---\n' + body)
  }
  return { root, write, md }
}
afterEach(() => {
  for (const dir of dirs.splice(0))
    if (path.resolve(dir).startsWith(path.resolve('.jing') + path.sep + 'test-'))
      fs.rmSync(dir, { recursive: true, force: true })
})
describe('目录与正文', () => {
  it('空库没有预设的顶层条目', () => {
    const b = scan(temp().root)
    expect(b.all).toHaveLength(0)
    expect(b.entries).toHaveLength(0)
    expect(pages(b).get('index.html')).toContain('第一篇')
    expect(pages(b).get('index.html')).not.toContain('content/')
  })
  it('项目网址只影响网页和搜索链接，本地索引及输出目录仍可直接使用', async () => {
    const { root, md, write } = temp()
    const out = root + '-out'
    dirs.push(out)
    md('a', '[[target|站内链接]]\n\n![图片](./图.jpg)\n\n[外部](https://example.org/)', 'id: first')
    md('b', '正文', 'id: target')
    write('a/图.jpg', 'image')
    await generate({ root, out, demo: false, dev: false, basePath: '/Jingpedia/' })
    const read = (file: string) => fs.readFileSync(out + '/' + file, 'utf8')
    const html = read('entry/first/index.html')
    expect(html).toContain('href="/Jingpedia/entry/target/"')
    expect(html).toContain('src="/Jingpedia/media/a/%E5%9B%BE.jpg"')
    expect(html).toContain('href="https://example.org/"')
    expect(read('entries.json')).toContain('/Jingpedia/entry/first/')
    expect(read('404.html')).toContain('href="/Jingpedia/search/"')
    expect(read('wiki/a/index.html')).toContain('/Jingpedia/entry/first/')
    expect(fs.readFileSync(root + '/.entries.json', 'utf8')).not.toContain('/Jingpedia/')
    expect(fs.existsSync(out + '/pagefind/pagefind.js')).toBe(true)
  })
  it('所有层级共用一套搜索字段，保留路径和别名', () => {
    const { root, md } = temp()
    md('观察', '笔记', 'id: observations')
    md('观察/鲸鱼', '## 呼吸', 'id: whale\naliases: [鲸类]')
    const book = scan(root, false, true)
    expect(book.errors).toEqual([])
    const output = pages(book)
    for (const name of ['entries.json', 'search.json']) {
      const entries = JSON.parse(output.get(name)!)
      expect(entries).toHaveLength(2)
      expect(entries).toContainEqual(expect.objectContaining({ path: '观察', id: 'observations' }))
      expect(entries).toContainEqual(
        expect.objectContaining({ path: '观察 / 鲸鱼', id: 'whale', aliases: ['鲸类'] }),
      )
      for (const entry of entries) {
        expect(entry).not.toHaveProperty('category')
        expect(entry).not.toHaveProperty('tags')
      }
    }
    expect(output.get('entry/whale/index.html')).toContain('又称 鲸类')
  })
  it('同名、中文空格、标题顺序、父项概述与资源目录', () => {
    const { md, write, root } = temp()
    md('Nature/海 洋/蓝鲸', '## 大小！\n\n## 大小！')
    md('Science/蓝鲸', '[参见](../../Nature/海%20洋/蓝鲸/index.md#大小-1)')
    write('Nature/海 洋/models/data.txt', 'secret')
    expect(relative('Science/蓝鲸', '..\\..\\Nature\\海 洋')).toBe('Nature/海 洋')
    for (const action of [
      () => {},
      () => md('Nature/海 洋', '父项'),
      () => fs.unlinkSync(root + '/Nature/海 洋/index.md'),
    ]) {
      action()
      const b = scan(root)
      expect(b.errors).toEqual([])
      expect(b.byPath.get('Nature/海 洋')!.children).toHaveLength(1)
      expect(b.entries.filter((e) => e.title === '蓝鲸')).toHaveLength(2)
      expect(b.byPath.get('Science/蓝鲸')?.body).toContain(
        b.byPath.get('Nature/海 洋/蓝鲸')!.url + '#',
      )
    }
  })
  it('重复引用、自引、环和不同关系', () => {
    const { md, root } = temp()
    md(
      'Nature/A',
      '[a](./) [b](../B/) [b](../B/)\n\n`[未建](../C/)`',
      'id: first\nrelated: [second]',
    )
    md('Nature/B', '[a](../A/)', 'id: second')
    const b = scan(root)
    expect(b.errors).toEqual([])
    const a = b.byId.get('first')!.body
    expect(a.match(/href="\/entry\/second\/"/g)).toHaveLength(2)
    expect(a).toContain('href="/entry/first/"')
    expect(b.byId.get('second')!.body).toContain('href="/entry/first/"')
    expect(pages(b).get('entry/first/index.html')).toContain('推荐阅读')
  })
  it('条目保留正文链接、子条目和资料来源，不生成引用列表或图谱', () => {
    const { root, md } = temp()
    md('观察', '[[sleep]]', 'id: whale')
    md('观察/记录')
    md('睡眠', '研究资料', 'id: sleep\nsources: [{title: 记录, url: "https://example.org/"}]')
    const rendered = pages(scan(root))
    expect(rendered.get('entry/whale/index.html')).toContain('直接子项')
    expect(rendered.get('entry/sleep/index.html')).toContain('资料来源')
    expect(rendered.has('all/index.html')).toBe(false)
    expect(rendered.has('graph.json')).toBe(false)
    expect(rendered.has('graph/index.html')).toBe(false)
    for (const [name, text] of rendered) {
      if (!name.endsWith('.html')) continue
      if (name.startsWith('wiki/')) {
        expect(text).toContain('rel="canonical"')
        continue
      }
      expect(text).toContain('role="search"')
      expect(text).toContain('class="tree"')
      expect(text).not.toMatch(
        /最近更新|全部条目|href="\/all|正文引用|反向引用|模型关联|图谱|data-relation|href="\/graph/,
      )
    }
  })
  it('不泄露未引用附件或绝对路径，能清理上次输出', async () => {
    const { root, md, write } = temp()
    const out = root + '-out'
    dirs.push(out)
    md('Human/Note', '初稿')
    write('Human/Note/private.jpg', 'secret')
    expect(scan(root, false, true).entries).toHaveLength(1)
    const c = { root, out, demo: false, dev: false }
    const previous = await generate(c)
    expect(fs.existsSync(out + '/media')).toBe(false)
    const text = fs.readFileSync(out + '/entries.json', 'utf8')
    expect(text).not.toMatch(/private|Whale|[a-z]:\\/i)
    fs.unlinkSync(root + '/Human/Note/index.md')
    await generate(c)
    expect(fs.existsSync(out + '/pagefind')).toBe(false)
    expect(fs.existsSync(out + previous.entries[0].url)).toBe(false)
  })
})
describe('构建阻断', () => {
  it.each([
    ['[x](../Lost/)', '', '找不到条目'],
    ['[x](#错)', '', '失效锚点'],
    ['![图](./lost.png)', '', '缺少文件'],
    ['[x](../../../Outside/)', '', '越界'],
    ['', 'updated: "2026-02-30"', 'updated'],
    ['', 'tags: [海洋]', '可用字段'],
    ['', 'category: 自然', '可用字段'],
    ['', 'aliases: abc', 'aliases'],
    ['', 'draft: true', '可用字段'],
    ['', 'draft: false', '可用字段'],
    ['$\\badcommand$', '', 'KaTeX'],
  ])('%s %s', (text, meta, error) => {
    const { root, md } = temp()
    md('Human/A', text, meta)
    expect(scan(root).errors.join()).toContain(error)
  })
  it('重复入口和规范化冲突', () => {
    const { root, md, write } = temp()
    md('Human/é')
    md('Human/e\u0301')
    write('Human/é/index.mdx', '---\ntitle: b\n---')
    expect(scan(root).errors.join()).toMatch(/重复入口/)
    expect(scan(root).errors.join()).toMatch(/冲突/)
  })
  it('大小写冲突或引用路径大小写错误', () => {
    const { root, md } = temp()
    md('Human/Name')
    md('Human/name')
    md('Human/Ref', '[x](../NAME/)')
    expect(scan(root).errors.join()).toMatch(/冲突|候选/)
  })
  it('手动模型检查独立动画、初始位置与额外节点', () => {
    const { root, write } = temp()
    write(
      '车/index.mdx',
      '---\ntitle: 车\n---\n<Model3D src="./car.gltf" alt="车" poster="./car.png" parts="./parts.json" />',
    )
    write('车/car.png', 'fixture')
    write(
      '车/car.gltf',
      JSON.stringify({
        asset: { version: '2.0' },
        scenes: [{ nodes: [0, 1] }],
        meshes: [{}],
        nodes: [{ name: 'Front' }, { name: 'Rear' }],
        animations: [{ name: '转向' }, { name: '踩踏' }],
      }),
    )
    const parts = [{ node: 'Front', also: ['Rear'], label: '反光片', description: '同组' }]
    const sliders = [
      { clip: '转向', min: -24, max: 24, initial: 0 },
      { clip: '踩踏', min: 0, max: 360, initial: 0 },
    ]
    function read(flight?: unknown) {
      write('车/parts.json', JSON.stringify({ parts, sliders, flight }))
      return scan(root)
    }
    const book = read()
    expect(book.errors).toEqual([])
    expect(book.entries[0].body).toContain('data-sliders=')
    expect(book.entries[0].body).toContain('Rear')
    expect(book.entries[0].body).not.toContain('data-flight=')
    const flight = {
      frame: 'Front',
      radius: 0.01,
      pose: [0, 180],
      views: [{ label: '正面', eye: [0, 1, 2], target: [0, 0, 0] }],
    }
    expect(read(flight).entries[0].body).toContain('data-flight=')
    expect(read({ ...flight, frame: 'Lost' }).errors.join()).toContain('Lost')
    expect(read({ ...flight, pose: [0, 361] }).errors.join()).toContain('漫游姿态')
    expect(read({ ...flight, radius: 0 }).errors.length).toBeGreaterThan(0)
    parts[0].also[0] = 'Lost'
    expect(read().errors.join()).toContain('Lost')
    parts[0].also[0] = 'Front'
    expect(read().errors.join()).toContain('重复绑定')
    parts[0].also[0] = 'Rear'
    sliders[1].clip = '转向'
    expect(read().errors.join()).toContain('重名')
    sliders[1].clip = '不存在'
    expect(read().errors.join()).toContain('不存在')
    sliders[1].initial = -1
    expect(read().errors.join()).toContain('初始位置')
  })
  it('缺贴图、非法依赖、歧义节点、损坏模型', async () => {
    const { root, write } = temp()
    write(
      'Science/Rotation/index.mdx',
      [
        '---',
        'title: 模型',
        '---',
        '<Model3D src="./rotation.gltf" alt="轴" poster="./stripe.png" parts="./parts.json" />',
      ].join('\n'),
    )
    write('Science/Rotation/stripe.png', 'fixture')
    write(
      'Science/Rotation/parts.json',
      JSON.stringify({ parts: [{ node: 'Drum', label: '轴', description: '测试部件' }] }),
    )
    const file = 'Science/Rotation/rotation.gltf'
    const g = {
      asset: { version: '2.0' },
      scenes: [{ nodes: [0, 1] }],
      nodes: [{ name: 'Drum' }, { name: 'Axis' }],
      meshes: [{}],
      images: [{ uri: 'stripe.png' }],
    }
    const update = () => {
      write(file, JSON.stringify(g))
      return scan(root).errors.join()
    }
    expect(update()).toBe('')
    expect(check(root).jsonSources.has(path.resolve(root, 'Science/Rotation/parts.json'))).toBe(
      true,
    )
    g.images[0].uri = './missing.png'
    expect(update()).toContain('missing.png')
    g.images[0].uri = '../../../foo.png'
    expect(update()).toContain('越界')
    g.images[0].uri = 'stripe.png'
    g.nodes[1].name = 'Drum'
    expect(update()).toContain('重名')
    write('Artifacts/Gear/index.mdx', '---\ntitle: 损坏模型\n---\n<Model3D src="./gear.glb" />')
    write('Artifacts/Gear/gear.glb', 'bad')
    await expect(generate({ root, demo: false, dev: false, out: root + '-out' })).rejects.toThrow(
      '损坏',
    )
  })
  it('允许超长标题，不允许正文读出可执行表达式', () => {
    const { root, write } = temp()
    write('Nature/Test/index.mdx', '---\ntitle: ' + '长'.repeat(400) + '\n---\n{process.env}')
    expect(scan(root).errors.join()).toMatch(/表达式/)
  })
})

describe('永久 ID 和手动同步', () => {
  it('只补一行并保留原始格式，重复同步不重写，删除索引可以重建', () => {
    const { root, write } = temp()
    const source = '\uFEFF---\r\n# 备注\r\ntitle: 蓝鲸\r\naliases: [大鲸]\r\n---\r\n正文末尾  '
    const file = '手记/鲸鱼/index.md'
    write(file, source)
    write('手记/鲸鱼/照片/2025/图.svg', '<svg/>')
    const read = (file: string) => fs.readFileSync(root + '/' + file, 'utf8')
    expect(check(root).errors.join()).toContain('未分配永久 ID')
    expect(read(file)).toBe(source)
    const b = scan(root)
    expect(b.errors).toEqual([])
    const record = b.byPath.get('手记/鲸鱼')!
    expect(record.id).toMatch(/^j[a-f0-9]{16}$/)
    expect(read(file)).toBe(source.replace('---\r\n', '---\r\nid: "' + record.id + '"\r\n'))
    expect(fs.readdirSync(root + '/手记/鲸鱼/照片')).toEqual(['2025'])
    const index = read('.entries.json')
    expect(JSON.parse(index)).toContainEqual(
      expect.objectContaining({
        id: record.id,
        title: '蓝鲸',
        file,
        path: '手记 / 蓝鲸',
        parentId: b.roots[0].id,
        aliases: ['大鲸'],
      }),
    )
    for (const name of [file, '.entries.json', '手记/_meta.json'])
      fs.utimesSync(root + '/' + name, 10000, 10000)
    expect(scan(root).errors).toEqual([])
    for (const name of [file, '.entries.json', '手记/_meta.json'])
      expect(fs.statSync(root + '/' + name).mtimeMs).toBe(10000000)
    fs.unlinkSync(root + '/.entries.json')
    expect(scan(root).errors).toEqual([])
    expect(read('.entries.json')).toBe(index)
    expect(check(root).errors).toEqual([])
  })
  it('移动整棵树和改名后，重建父子、面包屑和搜索，原文与公开网址保持不变', () => {
    const { root, md, write } = temp()
    md('图鉴', '正文', 'id: guide\norder: 1')
    md('图鉴/鲸鱼', '## 观察', 'id: whale')
    md('图鉴/鲸鱼/蓝鲸')
    md('日志/鲸鱼')
    write(
      '手记/index.mdx',
      '---\ntitle: 手记\nrelated: [whale]\n---\n[[whale|那条鲸]]和[[whale]]，[[whale#观察|见图]]。\n\n`[[missing]]`\n\n~~~md\n[[missing]]\n~~~\n\n<EntryCard target="whale" />',
    )
    const before = scan(root)
    expect(before.errors).toEqual([])
    const source = fs.readFileSync(root + '/手记/index.mdx', 'utf8')
    const old = before.byId.get('whale')!
    expect(old.parentId).toBe('guide')
    expect(before.roots[0].id).toBe('guide')
    fs.renameSync(root + '/图鉴/鲸鱼', root + '/日志/海洋')
    const moved = root + '/日志/海洋/index.md'
    fs.writeFileSync(moved, fs.readFileSync(moved, 'utf8').replace('title: 鲸鱼', 'title: 鲸类'))
    const after = scan(root)
    expect(after.errors).toEqual([])
    const whale = after.byId.get('whale')!
    expect(whale.url).toBe(old.url)
    expect(whale.parentId).toBe(after.byPath.get('日志')!.id)
    expect(whale.path).toBe('日志 / 鲸类')
    expect(whale.children[0].id).toBe(old.children[0].id)
    expect(whale.children[0].path).toBe('日志 / 鲸类 / 蓝鲸')
    expect(after.byId.get('guide')!.children).toEqual([])
    const note = after.byPath.get('手记')!
    expect(note.body).toContain('href="/entry/whale/">那条鲸</a>')
    expect(note.body).toContain('href="/entry/whale/">鲸类</a>')
    expect(note.body).toContain('href="/entry/whale/#' + encodeURIComponent('观察') + '"')
    expect(note.body).toContain('鲸类 ↗')
    expect(note.body).toContain('[[missing]]')
    expect(note.description).toBe('那条鲸和鲸类，见图。')
    expect(note.text).toContain(note.description)
    expect(pages(after).get(note.url.slice(1) + 'index.html')).not.toContain('class="lead"')
    expect(fs.readFileSync(root + '/手记/index.mdx', 'utf8')).toBe(source)
    expect(pages(after).get('entry/whale/index.html')).toContain('aria-current="page">鲸类')
  })
  it('行内 YAML、显式链接文字与异常编码', () => {
    const { root, write } = temp()
    write('甲/index.md', '---\n# 原样保留\n{title: 甲}\n---\n[阅读笔记](entry:note)')
    write('乙/index.md', '---\nid: note\ntitle: 甲\n---\n')
    const b = scan(root)
    expect(b.errors).toEqual([])
    expect(b.byPath.get('甲')!.body).toContain('<a href="/entry/note/">阅读笔记</a>')
    expect(fs.readFileSync(root + '/甲/index.md', 'utf8')).toContain('# 原样保留\n{id: "')
    const bytes = Buffer.concat([Buffer.from('---\ntitle: x\n---\n'), Buffer.from([0xff])])
    fs.writeFileSync(root + '/甲/index.md', bytes)
    expect(scan(root).errors.join()).toContain('UTF-8')
    expect(fs.readFileSync(root + '/甲/index.md')).toEqual(bytes)
  })
  it('复制目录产生重复 ID 时保留原稿和上次有效索引', () => {
    const { root, md } = temp()
    md('初稿', '', 'id: fixed')
    scan(root)
    const previous = fs.readFileSync(root + '/.entries.json', 'utf8')
    md('副本', '', 'id: Fixed')
    md('新建')
    const b = scan(root)
    expect(b.errors.join()).toMatch(/重复 ID.*冲突/)
    expect(fs.readFileSync(root + '/.entries.json', 'utf8')).toBe(previous)
    expect(fs.readFileSync(root + '/新建/index.md', 'utf8')).not.toContain('id:')
  })
  it.each(['"../bad"', '"a b"', '"带空格"', '"NUL"', '""'])('拒绝不安全 ID %s', (id) => {
    const { root, md } = temp()
    md('新建', '', 'id: ' + id)
    expect(scan(root).errors.join()).toContain('ID')
    expect(fs.existsSync(root + '/.entries.json')).toBe(false)
  })
  it('开发与正式构建使用同一目录，缺失目标仍报告原始行号', () => {
    const { root, md } = temp()
    md('目录/子项', '正文', 'id: child')
    md('公开', '[[child|看看]]\n\n[[missing]]')
    const b = scan(root)
    expect(b.all).toHaveLength(3)
    expect(b.errors.join()).toContain('公开/index.md:8:1 找不到条目 missing')
    expect(scan(root, false, true).all.map((e) => e.id)).toEqual(b.all.map((e) => e.id))
    expect(fs.readFileSync(root + '/.entries.json', 'utf8')).not.toContain('"draft"')
  })
})
