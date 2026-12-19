import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const MB = 1_000_000
export function siteLevel(bytes: number) {
  if (bytes > 1000 * MB) return '超限'
  if (bytes >= 800 * MB) return '接近上限'
  if (bytes >= 500 * MB) return '提醒'
  return '正常'
}

function group(file: string) {
  if (file.startsWith('pagefind/')) return '搜索索引'
  if (file.startsWith('ui/')) return '页面程序与字体'
  if (/\.(png|jpe?g|webp|gif|svg|avif)$/i.test(file)) return '图片'
  if (/\.(glb|gltf|bin)$/i.test(file)) return '三维模型'
  if (/\.(mp3|wav|flac|m4a|ogg)$/i.test(file)) return '音频'
  if (/\.(mp4|webm|vtt)$/i.test(file)) return '视频'
  return '网页与其他数据'
}

export function report(out = 'dist') {
  if (!fs.existsSync(path.join(out, 'index.html')))
    throw Error('缺少正式网站，请先运行 pnpm build:pages')
  const files: { name: string; size: number }[] = []
  const totals = new Map<string, number>()
  let bytes = 0
  function walk(folder: string) {
    for (const entry of fs.readdirSync(path.join(out, folder), { withFileTypes: true })) {
      const name = path.posix.join(folder, entry.name)
      if (entry.isDirectory()) {
        walk(name)
        continue
      }
      if (!entry.isFile()) throw Error('发布目录中不允许链接或特殊文件 ' + name)
      if (name === '.jingpedia') continue
      const size = fs.statSync(path.join(out, name)).size
      bytes += size
      totals.set(group(name), (totals.get(group(name)) || 0) + size)
      files.push({ name, size })
    }
  }
  walk('')
  const level = siteLevel(bytes)
  const mb = (n: number) => (n / MB).toFixed(2) + ' MB'
  console.log(
    '正式网站 ' +
      mb(bytes) +
      ' / 1000 MB · ' +
      (bytes / (10 * MB)).toFixed(1) +
      '% · 剩余 ' +
      mb(Math.max(0, 1000 * MB - bytes)),
  )
  for (const [key, n] of totals) console.log('  ' + key + '  ' + mb(n))
  console.log('占用最大的文件')
  for (const file of files.sort((a, b) => b.size - a.size).slice(0, 5))
    console.log('  ' + mb(file.size) + '  ' + file.name)
  if (level === '超限') throw Error('超过 Pages 的 1 GB 限制，请先精简发布资源')
  if (level !== '正常') console.warn('::warning::网站容量' + level + '，请留意大型媒体')
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    report()
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}
