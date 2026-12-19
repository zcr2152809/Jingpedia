import { execFileSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

export function git(args: string[], input?: string, env = process.env) {
  return execFileSync('git', ['--no-optional-locks', ...args], {
    encoding: 'utf8',
    input,
    env,
    maxBuffer: 128 * 1024 * 1024,
  })
}
const MiB = 1024 * 1024
export function blobLevel(bytes: number) {
  return bytes > 100 * MiB ? '拒绝' : bytes > 50 * MiB ? '提醒' : '正常'
}

export function forbidden(file: string) {
  return (
    /^(drafts|examples|skills|\.jing|dist|dist-demo|test-results|playwright-report|docs\/screenshots)(\/|$)/i.test(
      file,
    ) ||
    /^(entries\.json|Jingpedia-development\.md)$/i.test(file) ||
    /(^|\/)(node_modules|__pycache__|\.git|\.codex|\.agents)(\/|$)/i.test(file) ||
    /(^|\/)(Thumbs\.db|\.DS_Store)$/i.test(file) ||
    /(^|\/)\.env(?!\.example$)($|\.)|\.(blend\d*@?|psd|kra|xcf|bak|key|pem|bundle|log|tmp|pyc|tsbuildinfo)$/i.test(
      file,
    )
  )
}

type File = { mode: string; oid: string; name: string }
export function staged(): File[] {
  return git(['ls-files', '--stage', '-z'])
    .split('\0')
    .filter(Boolean)
    .map((line) => {
      const tab = line.indexOf('\t')
      const [mode, oid, stage] = line.slice(0, tab).split(' ')
      if (stage !== '0') throw Error('存在合并冲突 ' + line.slice(tab + 1))
      return { mode, oid, name: line.slice(tab + 1) }
    })
}

// Inspect the added/modified blobs of every outgoing commit, including deleted-in-a-later-commit files.
export function history(tip: string, previous?: string): File[] {
  const args = [
    'log',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--format=',
    '--raw',
    '--no-abbrev',
    '-m',
    '--root',
    '--no-renames',
    '--diff-filter=AMT',
    '-z',
    tip,
  ]
  if (previous) args.push('^' + previous)
  const fields = git([...args, '--']).split('\0')
  const files: File[] = []
  for (let i = 0; i < fields.length - 1; i += 2) {
    const [, mode, , oid] = fields[i].trim().split(' ')
    if (!mode || !oid || !fields[i + 1]) throw Error('无法核对提交历史')
    files.push({ mode, oid, name: fields[i + 1] })
  }
  return files
}

export function inspect(files: File[]) {
  const errors = new Set<string>()
  const blobs = new Map<string, string>()
  for (const { mode, oid, name } of files) {
    if (forbidden(name)) errors.add('禁止公开本地文件 ' + name)
    if (!/^100(644|755)$/.test(mode)) errors.add('不允许符号链接或嵌套仓库 ' + name)
    else blobs.set(oid, name)
  }
  if (blobs.size) {
    const lines = git(
      ['cat-file', '--batch-check=%(objectname) %(objecttype) %(objectsize)'],
      [...blobs.keys()].join('\n') + '\n',
    )
    for (const line of lines.trim().split('\n')) {
      const [oid, type, raw] = line.trim().split(' ')
      if (type !== 'blob' || !Number.isFinite(Number(raw))) throw Error('无法核对文件大小 ' + oid)
      const level = blobLevel(Number(raw))
      const label = blobs.get(oid) + ' (' + (Number(raw) / MiB).toFixed(2) + ' MiB)'
      if (level === '拒绝') errors.add('单个文件超过 100 MiB ' + label)
      if (level === '提醒') console.warn('单个文件超过 50 MiB，建议压缩 ' + label)
    }
  }
  if (errors.size) throw Error([...errors].join('\n'))
}

export function checkIndex() {
  const files = staged()
  inspect(files)
  const ignored = git([
    'ls-files',
    '--cached',
    '--ignored',
    '--exclude-per-directory=.gitignore',
    '-z',
  ])
    .split('\0')
    .filter(Boolean)
  if (ignored.length) throw Error('已跟踪应排除的文件\n' + ignored.join('\n'))
  return new Set(files.map((f) => f.name))
}

function install() {
  if (fs.realpathSync(git(['rev-parse', '--show-toplevel']).trim()) !== fs.realpathSync('.'))
    throw Error('请在主仓库根目录运行')
  const current = spawnSync('git', ['config', '--get', 'core.hooksPath'], { encoding: 'utf8' })
  if (current.status !== 1 && (current.status !== 0 || current.stdout.trim() !== '.githooks'))
    throw Error('已有自定义 Git 钩子路径，请手动整合，不覆盖现有配置')
  if (current.status === 1) {
    const original = git(['rev-parse', '--git-path', 'hooks']).trim()
    if (fs.existsSync(original) && fs.readdirSync(original).some((f) => !f.endsWith('.sample')))
      throw Error('已有本地 Git 钩子，未修改配置，请先手动整合')
  }
  for (const name of ['pre-commit', 'pre-push']) {
    const file = path.join('.githooks', name)
    if (!fs.readFileSync(file, 'utf8').startsWith('#!/bin/sh\n'))
      throw Error('请核对钩子和 LF 换行 ' + file)
    if (process.platform !== 'win32') fs.chmodSync(file, 0o755)
  }
  git(['config', '--local', 'core.hooksPath', '.githooks'])
  console.log('主仓库已启用 pre-commit 与 pre-push')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === 'install') install()
    else if (process.argv[2] === 'staged')
      console.log('暂存范围检查通过，共 ' + checkIndex().size + ' 个文件')
    else throw Error('需要 install 或 staged')
  } catch (e) {
    console.error((e as Error).message)
    process.exitCode = 1
  }
}
