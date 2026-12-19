import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { generate, serve } from '../scripts/site.ts'
import { chromium } from '@playwright/test'
fs.mkdirSync('.jing', { recursive: true })
const dir = fs.mkdtempSync('.jing/bench-')
const c = {
  demo: false,
  dev: false,
  root: dir + '/content',
  indexFile: dir + '/entries.json',
  out: dir + '/out',
}
try {
  for (let i = 0; i < 500; i++) {
    const p = c.root + '/Nature/Group' + Math.floor(i / 50) + '/Item' + i
    fs.mkdirSync(p, { recursive: true })
    const link = i % 50 ? '[上一项](../Item' + (i - 1) + '/)' : ''
    fs.writeFileSync(
      p + '/index.md',
      '---\ntitle: 样本 ' +
        i +
        '\n---\n\n临时生成的演示条目 ' +
        i +
        '。' +
        (i === 123 ? '半脑睡眠' : '') +
        link,
    )
  }
  const start = performance.now()
  const book = await generate(c)
  const build = Math.round(performance.now() - start)
  const server = await serve(c)
  try {
    const browser = await chromium.launch({ channel: process.env.JING_BROWSER || 'chrome' })
    try {
      const p = await browser.newPage()
      const measure = async (url: string, selector: string) => {
        const t = performance.now()
        await p.goto(server.url + url)
        await p.locator(selector).first().waitFor({ timeout: 30000 })
        return Math.round(performance.now() - t)
      }
      const article = await measure(book.byPath.get('Nature/Group2/Item123')!.url, 'h1')
      const search = await measure('/search/?q=半脑睡眠', '#results .row')
      const directory = await measure('/', '.tree > ul')
      const count = await p
        .locator('.tree a')
        .filter({ hasText: /^样本 \d+$/ })
        .count()
      if (count !== 500) throw Error(`首页目录中只有 ${count} 篇测试条目`)
      console.log({
        platform: os.platform(),
        cpu: os.cpus()[0].model,
        node: process.version,
        chrome: browser.version(),
        build,
        article,
        search,
        directory,
        count,
      })
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
} finally {
  if (path.resolve(dir).startsWith(path.resolve('.jing') + path.sep + 'bench-'))
    fs.rmSync(dir, { recursive: true, force: true })
}
