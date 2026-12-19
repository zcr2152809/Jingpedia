import fs from 'node:fs'
import path from 'node:path'
import { expect, it } from 'vitest'
import { serve } from '../../scripts/site.ts'

it('两个开发服务同时监听同一份 MDX，连续保存后各自刷新并保留正确的页面版本', async () => {
  fs.mkdirSync('.jing', { recursive: true })
  const dir = fs.mkdtempSync('.jing/dev-test-')
  const root = dir + '/content'
  const out = dir + '/dist'
  const config = { root, out, demo: false, dev: true, indexFile: dir + '/entries.json' }
  const file = root + '/单车/index.mdx'
  const save = (title: string) =>
    fs.writeFileSync(file, '---\nid: bike\ntitle: ' + title + '\n---\n\n单车正文')
  const servers: Awaited<ReturnType<typeof serve>>[] = []
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    // A previous interrupted dev server may have left an unmarked, non-empty directory.
    fs.mkdirSync(out)
    fs.writeFileSync(out + '/previous.txt', '保留原文件')
    save('共享单车')
    servers.push(await serve(config))
    servers.push(await serve({ ...config, basePath: '/second' }))
    const read = async ({ url }: (typeof servers)[number]) => {
      const html = await (await fetch(url + '/entry/bike/')).text()
      const version = await (await fetch(url + '/__version')).text()
      const base = new URL(url).pathname.replace(/\/$/, '')
      if (
        !html.includes('data-version="' + version + '"') ||
        !html.includes('data-base="' + base + '"')
      )
        return '页面版本不一致'
      return html.match(/<h1[^>]*>([^<]+)/)?.[1].trim()
    }
    const titles = () => Promise.all(servers.map(read))
    expect(await titles()).toEqual(['共享单车', '共享单车'])
    for (const title of ['第一次修改', '再次修改']) {
      save('编辑中')
      save(title)
      await expect.poll(titles, { timeout: 5000 }).toEqual([title, title])
    }
    await servers.pop()!.close()
    save('继续编辑')
    await expect.poll(titles, { timeout: 5000 }).toEqual(['继续编辑'])
    await servers.pop()!.close()
    expect(fs.readFileSync(out + '/previous.txt', 'utf8')).toBe('保留原文件')
    expect(fs.readdirSync(dir).filter((name) => name.startsWith('dist-'))).toEqual([])
  } finally {
    await Promise.all(servers.map((s) => s.close()))
    if (path.resolve(dir).startsWith(path.resolve('.jing') + path.sep + 'dev-test-'))
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  }
}, 20000)
