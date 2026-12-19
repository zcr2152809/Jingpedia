import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { git, history, inspect } from './guard.ts'

type Range = { tip: string; previous?: string }
const zero = /^0+$/
const object = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/

// Use the actual ref updates from Git. A push may target a branch other than the checked-out one.
export function updates(input: string): Range[] {
  const ranges: Range[] = []
  for (const line of input.split(/\r?\n/).filter(Boolean)) {
    const [, tip, , previous] = line.split(' ')
    if (!object.test(tip || '') || !object.test(previous || '')) throw Error('无法核对待推送的引用')
    if (!zero.test(tip)) ranges.push({ tip, previous: zero.test(previous) ? undefined : previous })
  }
  return ranges
}

function checkSnapshot(tip: string) {
  const root = fs.realpathSync('.')
  const parent = path.join(root, '.jing')
  fs.mkdirSync(parent, { recursive: true })
  if (fs.realpathSync(parent) !== parent || fs.lstatSync(parent).isSymbolicLink())
    throw Error('临时目录不能指向项目外部')
  const temp = fs.mkdtempSync(path.join(parent, 'release-'))
  const cwd = path.join(temp, 'site')
  const env = { ...process.env }
  for (const name of git(['rev-parse', '--local-env-vars']).trim().split(/\r?\n/)) delete env[name]
  delete env.GIT_PREFIX
  const checkout = {
    ...env,
    GIT_DIR: git(['rev-parse', '--absolute-git-dir']).trim(),
    GIT_WORK_TREE: cwd,
    GIT_INDEX_FILE: path.join(temp, 'index'),
  }
  function run(args: string[], variables: NodeJS.ProcessEnv = env) {
    execFileSync(process.execPath, args, {
      cwd,
      env: variables,
      stdio: ['ignore', 'inherit', 'inherit'],
    })
  }
  try {
    fs.mkdirSync(cwd)
    // An isolated index shares read-only object data. Never switch branches or touch the user's index.
    git(['-C', cwd, 'read-tree', tip], undefined, checkout)
    git(['-C', cwd, 'checkout-index', '--all'], undefined, checkout)
    console.log('核对待发布版本 ' + tip.slice(0, 12))
    const tsx = ['--import', 'tsx']
    run([...tsx, 'scripts/check-public.ts'], checkout)
    run([fileURLToPath(import.meta.resolve('typescript/bin/tsc')), '--noEmit'])
    run([...tsx, 'scripts/site.ts', 'check'])
    run([
      fileURLToPath(new URL('vitest.mjs', import.meta.resolve('vitest/package.json'))),
      'run',
      '--dir',
      'tests/unit',
    ])
    run([...tsx, 'scripts/site.ts', 'build', 'pages'])
  } finally {
    if (
      path.dirname(temp) === parent &&
      path.basename(temp).startsWith('release-') &&
      fs.realpathSync(temp) === temp &&
      !fs.lstatSync(temp).isSymbolicLink()
    ) {
      fs.rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

function release(ranges: Range[]) {
  const tips = new Set<string>()
  for (const { tip, previous } of ranges) {
    const commit = git(['rev-parse', '--verify', tip + '^{commit}']).trim()
    inspect(history(commit, previous))
    tips.add(commit)
  }
  for (const tip of tips) checkSnapshot(tip)
  if (tips.size) console.log('发布检查通过')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    if (process.argv[2] === '--pre-push') release(updates(fs.readFileSync(0, 'utf8')))
    else {
      console.log('检查本地 HEAD 及其历史，忽略暂存和未提交的修改。')
      release([{ tip: 'HEAD' }])
    }
  } catch (e) {
    console.error('发布检查失败，请先解决问题。', (e as Error).message)
    process.exitCode = 1
  }
}
