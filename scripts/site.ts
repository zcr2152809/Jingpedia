import { fileURLToPath, pathToFileURL } from 'node:url'
import path from 'node:path'
import fs from 'node:fs'
import http from 'node:http'
import { once } from 'node:events'
import { pipeline } from 'node:stream/promises'
import { setTimeout as delay } from 'node:timers/promises'
import mime from 'mime'
import { watch } from 'chokidar'
import { build as bundle } from 'esbuild'
import * as pagefind from 'pagefind'
import { SyncConflictError } from '../src/lib/catalog.ts'
import { scan } from '../src/lib/content.ts'
import { pages } from '../src/lib/pages.ts'
import { h } from '../src/lib/base.ts'
import { report } from './size.ts'

export function siteBase(value = '') {
  if (!value || value === '/') return ''
  if (!/^\/[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*\/?$/.test(value))
    throw Error('无效的站点路径，请使用 / 或 /Jingpedia/ 等目录')
  return value.replace(/\/$/, '')
}
export const config = (demo = false, dev = false, basePath = '') => ({
  basePath: siteBase(basePath),
  demo,
  dev,
  root: demo ? 'examples/content' : 'content',
  indexFile: demo ? 'examples/entries.json' : 'entries.json',
  out: (dev ? '.jing/' : '') + (demo ? 'dist-demo' : 'dist'),
})
type Settings = Omit<ReturnType<typeof config>, 'indexFile' | 'basePath'> & {
  indexFile?: string
  basePath?: string
}
export function sync(c: Settings) {
  return scan(
    c.root,
    c.demo,
    c.dev,
    c.indexFile ?? path.join(c.root, '.entries.json'),
    siteBase(c.basePath),
  )
}
function save(dest: string, content: string | Buffer) {
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, content)
}
export async function generate(c: Settings, devVersion?: number) {
  const start = performance.now(),
    { out, dev } = c
  const book = sync(c)
  const base = book.basePath
  if (book.errors.length && !dev) throw Error(book.errors.join('\n'))
  const rendered = pages(book, devVersion)
  if (fs.existsSync(out)) {
    if (fs.lstatSync(out).isSymbolicLink()) throw Error('请先移走非本项目输出目录 ' + out)
    if (fs.readdirSync(out).length) {
      if (!fs.existsSync(path.join(out, '.jingpedia')))
        throw Error('请先移走非本项目输出目录 ' + out)
      fs.rmSync(out, { recursive: true, force: true })
    }
  }
  save(out + '/.jingpedia', 'generated')
  await bundle({
    entryPoints: ['src/client/app.ts'],
    format: 'esm',
    target: 'es2022',
    splitting: true,
    bundle: true,
    minify: !dev,
    outdir: out + '/ui',
    chunkNames: '[name]-[hash]',
  })
  save(
    out + '/ui/style.css',
    ['style', 'media'].map((key) => fs.readFileSync('src/' + key + '.css', 'utf8')).join('\n'),
  )
  if (book.entries.some((x) => x.body.includes('class="katex'))) {
    const css = fileURLToPath(import.meta.resolve('katex/dist/katex.min.css'))
    fs.copyFileSync(css, out + '/ui/katex.css')
    fs.cpSync(path.join(path.dirname(css), 'fonts'), out + '/ui/fonts', { recursive: true })
  }
  for (const [dest, src] of book.files) {
    fs.mkdirSync(path.dirname(out + '/' + dest), { recursive: true })
    fs.copyFileSync(src, out + '/' + dest)
  }
  for (const [file, content] of rendered) save(out + '/' + file, content)
  if (!dev && book.all.length) {
    const assertOk = (r: { errors: string[] }) => {
      if (r.errors.length) throw Error(r.errors.join('\n'))
    }
    try {
      const result = await pagefind.createIndex({ forceLanguage: 'zh' })
      assertOk(result)
      const index = result.index!
      for (let i = 0; i < book.all.length; i += 16) {
        const results = await Promise.all(
          book.all.slice(i, i + 16).map((e) =>
            index.addHTMLFile({
              url: e.url.slice(base.length),
              content: rendered.get(e.url.slice(base.length + 1) + 'index.html')!,
            }),
          ),
        )
        results.forEach(assertOk)
      }
      assertOk(await index.writeFiles({ outputPath: out + '/pagefind' }))
      if (!fs.existsSync(out + '/pagefind/pagefind.js')) throw Error('缺少搜索索引')
    } finally {
      await pagefind.close()
    }
  }
  const checked = new Set<string>()
  for (const [file, html] of rendered)
    if (file.endsWith('.html')) {
      for (const match of html.matchAll(/ (?:href|src|data-src|poster|action)="(\/[^"?<\s#]*)/g)) {
        if (checked.has(match[1])) continue
        checked.add(match[1])
        if (!match[1].startsWith(base + '/')) throw Error(file + ' 缺少站点前缀 ' + match[1])
        const key = decodeURIComponent(match[1].slice(base.length))
        if (!fs.existsSync(out + key + (key.endsWith('/') ? 'index.html' : '')))
          throw Error(file + ' 无效链接 ' + key)
      }
    }
  console.log(
    `${path.relative('.', out)} · ${book.entries.length} 篇 · ${Math.round(performance.now() - start)} ms`,
  )
  return book
}

// Each dev build owns a fresh directory. Never empty the directory being served,
// or share it with another watcher (even when both use the same port preference).
function devOutput(prefix: string) {
  fs.mkdirSync(path.dirname(prefix), { recursive: true })
  const dir = fs.mkdtempSync(path.resolve(prefix) + '-')
  const readers = new Set<Promise<void>>()
  return {
    dir,
    readers,
    async dispose() {
      await Promise.allSettled(readers)
      try {
        await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5 })
      } catch (error) {
        console.warn('未能清理旧预览缓存 ' + dir, error)
      }
    },
  }
}

export async function serve(c: Settings, port = 0) {
  const { dev } = c
  const base = siteBase(c.basePath)
  if (!dev && !fs.existsSync(c.out + '/index.html'))
    throw Error('请先运行 pnpm build' + (c.demo ? ':demo' : ''))
  let current: ReturnType<typeof devOutput> | undefined
  const cleanups = new Set<Promise<void>>()
  function retire(output: ReturnType<typeof devOutput>) {
    const done = output.dispose().finally(() => cleanups.delete(done))
    cleanups.add(done)
  }
  let running: Promise<void> | undefined
  let failure = '',
    change = Date.now(),
    closed = false,
    pending = false
  async function rebuild(retry = true): Promise<void> {
    let next: ReturnType<typeof devOutput> | undefined
    try {
      next = devOutput(c.out)
      // The first poll may arrive after the next save. Identify the HTML that was served.
      await generate({ ...c, out: next.dir }, change + 1)
      if (current) retire(current)
      current = next
      failure = ''
    } catch (e) {
      if (next) retire(next)
      // A simultaneous save or another watcher assigning an ID can invalidate the scan.
      const code = (e as NodeJS.ErrnoException).code
      if (
        retry &&
        (e instanceof SyncConflictError ||
          code === 'EPERM' ||
          code === 'EBUSY' ||
          code === 'ENOENT')
      ) {
        await delay(150)
        if (!closed) await rebuild(false)
        return
      }
      failure = h((e as Error).message)
      console.error(e)
    }
    change++
  }
  function update() {
    if (closed) return
    if (running) {
      pending = true
      return running
    }
    running = rebuild().finally(() => {
      running = undefined
      if (pending) {
        pending = false
        update()
      }
    })
    return running
  }
  const watcher = dev
    ? watch([c.root, 'src/client', 'src/style.css', 'src/media.css'], {
        ignoreInitial: true,
        ignored: (file) =>
          path.basename(file).startsWith('.jing-') || path.basename(file) === '.entries.json',
        followSymlinks: false,
        awaitWriteFinish: { stabilityThreshold: 100, pollInterval: 40 },
      })
    : null
  let timer: NodeJS.Timeout
  watcher?.on('all', () => {
    clearTimeout(timer)
    timer = setTimeout(update, 120)
  })
  if (watcher) {
    // Do not publish the URL until immediate saves are observable.
    await once(watcher, 'ready')
    await update()
  }
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url!, 'http://localhost')
      if (base && url.pathname === base) {
        res.writeHead(301, { Location: base + '/' + url.search }).end()
        return
      }
      if (!url.pathname.startsWith(base + '/')) {
        res.writeHead(404).end()
        return
      }
      const key = decodeURIComponent(url.pathname.slice(base.length))
      if (dev && key === '/__version') {
        res.setHeader('Cache-Control', 'no-store')
        res.end(String(change))
        return
      }
      if (/[:\\\0]/.test(key) || key.split('/').some((p) => p.startsWith('.'))) {
        res.writeHead(400).end()
        return
      }
      if (failure) {
        res
          .writeHead(500, { 'Content-Type': 'text/html;charset=utf-8' })
          .end('<pre>' + failure + '</pre><script>setTimeout(()=>location.reload(),1500)</script>')
        return
      }
      const snapshot = current
      const out = snapshot?.dir ?? c.out
      let file = out + key,
        status = 200
      if (fs.statSync(file, { throwIfNoEntry: false })?.isDirectory()) {
        if (!key.endsWith('/')) {
          res.writeHead(301, { Location: url.pathname + '/' + url.search }).end()
          return
        }
        file += 'index.html'
      }
      if (!fs.existsSync(file)) {
        file = out + '/404.html'
        status = 404
      }
      const size = fs.statSync(file).size
      const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/)
      const start = Number(range?.[1] || 0),
        end = Math.min(Number(range?.[2] || size - 1), size - 1)
      if (range) {
        if (start > end) {
          res.writeHead(416).end()
          return
        }
        res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`)
        status = 206
      }
      res.writeHead(status, {
        'Content-Type': mime.getType(file) || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
      })
      if (req.method === 'HEAD' || size === 0) res.end()
      else {
        const transfer = pipeline(fs.createReadStream(file, { start, end }), res)
        snapshot?.readers.add(transfer)
        try {
          await transfer
        } finally {
          snapshot?.readers.delete(transfer)
        }
      }
    } catch {
      if (!res.headersSent) res.writeHead(400)
      res.end()
    }
  })
  for (;;) {
    try {
      server.listen(port, '127.0.0.1')
      await once(server, 'listening')
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EADDRINUSE') throw e
      port++
    }
  }
  const address = server.address() as { port: number }
  const url = 'http://127.0.0.1:' + address.port + base
  console.log((c.demo ? '演示百科' : '正式百科') + ' ' + url + '/')
  return {
    url,
    async close() {
      closed = true
      clearTimeout(timer)
      await watcher?.close()
      server.close()
      server.closeAllConnections()
      await running
      if (current) retire(current)
      await Promise.all(cleanups)
    },
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [action, mode] = process.argv.slice(2),
    c = config(
      mode === 'demo',
      action === 'dev',
      process.env.JING_BASE_PATH ?? (mode === 'pages' ? '/Jingpedia' : ''),
    )
  if (c.demo && !fs.existsSync(c.root)) {
    throw Error('未找到本地演示库 examples/content/。正式库请使用不带 :demo 的命令。')
  }
  if (action === 'sync') {
    const book = sync({ ...c, dev: true })
    if (book.errors.length) throw Error(book.errors.join('\n'))
    console.log(c.indexFile + ' 已同步，共 ' + book.all.length + ' 个条目（含目录）')
  } else if (action === 'check') {
    const book = scan(c.root, c.demo)
    if (book.errors.length) throw Error(book.errors.join('\n'))
    console.log(book.entries.length + ' 篇，检查通过')
  } else if (action === 'build') {
    await generate(c)
    if (!c.demo) report(c.out)
  } else {
    if (action === 'preview') await generate(c)
    const server = await serve(
      c,
      Number(process.env.PORT) || (action === 'dev' ? 4321 : 4121) + Number(c.demo),
    )
    if (c.dev) {
      process.once('SIGINT', server.close)
      process.once('SIGTERM', server.close)
    }
  }
}
