import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { generate, serve } from '../../scripts/site.ts'
const sleep = '/entry/sleep/'
test('A01–A03 A13 A16 空正式库、第二篇、原子保存、移动与删除', async ({ page }) => {
  fs.mkdirSync('.jing', { recursive: true })
  const dir = fs.mkdtempSync('.jing/live-')
  const prod = {
    demo: false,
    indexFile: dir + '/entries.json',
    root: dir + '/content',
    out: dir + '/out',
    dev: false,
  }
  const root = prod.root
  fs.mkdirSync(root)
  await generate(prod)
  const server = await serve({ ...prod, dev: true, out: dir + '/dev' })
  try {
    // Simulate the first successful version check arriving only after the first edit.
    await page.route('**/__version', (route) => route.abort())
    await page.goto(server.url)
    await expect(page.locator('.tree > ul > li')).toHaveCount(0)
    await expect(page.locator('body')).not.toContainText('演示百科')
    const target = root + '/观察/动物/Whale'
    fs.mkdirSync(target, { recursive: true })
    const note = (title: string, body = '') => '---\ntitle: ' + title + '\n---\n' + body
    const read = (file: string) => fs.readFileSync(file, 'utf8')
    const get = async (path: string) => (await page.request.get(server.url + path)).text()
    const fetchIndex = () =>
      JSON.parse(read(prod.indexFile)) as { id: string; dir: string; url: string }[]
    fs.writeFileSync(target + '/index.md', note('鲸鱼', '第一次观察。'))
    await expect.poll(() => get('/entries.json')).toContain('鲸鱼')
    await page.unroute('**/__version')
    const article = fetchIndex().find((v) => v.dir === '观察/动物/Whale')!
    const parent = fetchIndex().find((v) => v.dir === '观察/动物')!
    expect(read(target + '/index.md')).toContain(article.id)
    await expect(page.locator('.tree a[href="' + article.url + '"]')).toHaveText('鲸鱼')
    await expect(page.locator('main')).not.toContainText('第一篇')
    fs.mkdirSync(root + '/睡眠')
    fs.writeFileSync(
      root + '/睡眠/index.md',
      note('睡眠', '## 节律\n\n夜间观察。').replace('title:', 'id: sleep\ntitle:'),
    )
    const source = read(target + '/index.md')
      .replace('鲸鱼', '海中鲸')
      .replace('第一次观察。', '[[sleep#节律|睡眠]]和[[sleep]]')
    fs.writeFileSync(target + '/new.tmp', source)
    fs.renameSync(target + '/new.tmp', target + '/index.md')
    await expect(page.locator('.tree a[href="' + sleep + '"]')).toHaveText('睡眠')
    await expect(page.locator('.tree a[href="' + article.url + '"]')).toHaveText('海中鲸')
    await page.goto(server.url + sleep)
    await expect(page.locator('article')).toContainText('夜间观察。')
    await expect(page.locator('main')).not.toContainText('海中鲸')
    fs.writeFileSync(root + '/观察/动物/index.md', note('动物', '概述正文'))
    await expect.poll(() => get(parent.url)).toContain('概述正文')
    fs.unlinkSync(root + '/观察/动物/index.md')
    await expect.poll(() => get(parent.url)).not.toContain('概述正文')
    expect(await get(parent.url)).toContain('海中鲸')
    fs.renameSync(root + '/睡眠', root + '/观察/夜间')
    fs.writeFileSync(
      root + '/观察/夜间/index.md',
      read(root + '/观察/夜间/index.md').replace('title: 睡眠', 'title: 休息'),
    )
    await expect(page.locator('main h1')).toHaveText('休息')
    await expect(page).toHaveURL(server.url + sleep)
    await expect(page.locator('.crumb a')).toHaveText(['首页', '观察', '休息'])
    await page.goto(server.url + article.url)
    await expect(page.locator('.prose a')).toHaveText(['睡眠', '休息'])
    expect(read(target + '/index.md')).toBe(source)
    await page.locator('.prose a').first().click()
    await expect(page.locator('.prose h2:target')).toHaveText('节律')
    await generate(prod)
    const output = read(prod.out + article.url + 'index.html')
    expect(output).toContain(sleep + '#')
    expect(output).not.toContain('GearSmall')
    const updateImage = (version: string) =>
      fs.writeFileSync(
        target + '/pic.svg',
        '<svg xmlns="http://www.w3.org/2000/svg"><title>' + version + '</title></svg>',
      )
    updateImage('v1')
    fs.writeFileSync(target + '/index.md', source + '\n\n![图](./pic.svg)')
    const media = () => get('/media/观察/动物/Whale/pic.svg')
    await expect.poll(() => get(article.url)).toContain('pic.svg')
    expect(await media()).toContain('v1')
    updateImage('v2')
    await expect.poll(media).toContain('v2')
    fs.renameSync(target, target + '2')
    await expect.poll(() => get(article.url)).toContain('/Whale2/pic.svg')
    expect(fetchIndex().find((v) => v.id === article.id)?.dir).toBe('观察/动物/Whale2')
    fs.unlinkSync(target + '2/index.md')
    await expect.poll(() => get('/search.json')).not.toContain('海中鲸')
    await expect(page.locator('.tree')).not.toContainText('海中鲸')
    await expect(page.locator('main h1')).toHaveText('休息')
  } finally {
    await server.close()
    if (path.resolve(dir).startsWith(path.resolve('.jing') + path.sep + 'live-'))
      fs.rmSync(dir, { recursive: true, force: true })
  }
})
