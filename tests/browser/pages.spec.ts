import { test, expect } from '@playwright/test'
import fs from 'node:fs'
import path from 'node:path'
import { generate, serve } from '../../scripts/site.ts'

test('项目主页下的全文搜索、媒体、跳转与移动端目录', async ({ page }) => {
  fs.mkdirSync('.jing', { recursive: true })
  const dir = fs.mkdtempSync('.jing/pages-')
  const c = {
    root: dir + '/content',
    out: dir + '/site',
    indexFile: dir + '/entries.json',
    demo: false,
    dev: false,
    basePath: '/Jingpedia/',
  }
  try {
    fs.mkdirSync(c.root + '/自然/鲸', { recursive: true })
    fs.writeFileSync(
      c.root + '/自然/index.md',
      '---\nid: nature\ntitle: 自然\n---\n[[whale#观察|去观察]]',
    )
    fs.writeFileSync(
      c.root + '/自然/鲸/index.md',
      '---\nid: whale\ntitle: 鲸鱼\n---\n一段简介。\n\n## 观察\n\n水面出现白色雾柱。$1+1$\n\n![图](./图.svg)',
    )
    fs.writeFileSync(
      c.root + '/自然/鲸/图.svg',
      '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"/>',
    )
    await generate(c)
    const server = await serve(c)
    const root = server.url
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) && !r.url().startsWith(root + '/')) errors.push(r.url())
    })
    try {
      await page.goto(root + '/')
      await page.locator('.tree a').first().click()
      await page.getByText('去观察').click()
      await expect(page.locator('h2:target')).toHaveText('观察')
      await expect
        .poll(() => page.locator('.prose img').evaluate((e: HTMLImageElement) => e.naturalWidth))
        .toBe(16)
      await page.goto(root + '/search/?q=白色雾柱')
      await expect(page.locator('#results a')).toHaveCount(1)
      await expect(page.locator('.result-info')).not.toContainText('失败')
      await page.locator('#results a').click()
      await expect(page.locator('article h1')).toContainText('鲸鱼')
      await page.setViewportSize({ width: 390, height: 844 })
      await page.goto(root + '/wiki/自然/鲸/?v=1')
      await expect(page).toHaveURL(root + '/entry/whale/?v=1')
      await page.locator('.menu').click()
      await expect(page.locator('#drawer a').first()).toHaveAttribute(
        'href',
        '/Jingpedia/entry/nature/',
      )
      await page.goto(root + '/nonexistent/')
      await page.locator('.recovery a').first().click()
      await expect(page).toHaveURL(root + '/')
      expect(errors).toEqual([])
    } finally {
      await server.close()
    }
  } finally {
    if (path.resolve(dir).startsWith(path.resolve('.jing') + path.sep + 'pages-'))
      fs.rmSync(dir, { recursive: true, force: true })
  }
})
