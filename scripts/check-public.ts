import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { scan } from '../src/lib/content.ts'

// Compare the Git index with the source files consumed by the site. This never calls sync.
function git(...args: string[]) {
  return execFileSync('git', ['--no-optional-locks', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
}
function list(...args: string[]) {
  return git('ls-files', '-z', ...args)
    .split('\0')
    .filter(Boolean)
}

function checkPublic() {
  if (fs.realpathSync(git('rev-parse', '--show-toplevel').trim()) !== fs.realpathSync('.'))
    throw Error('请在主仓库根目录运行检查。')
  if (git('diff', '--name-only', '-z', '--', 'content', '.gitignore'))
    throw Error('content/ 或 .gitignore 有未暂存修改，请先核对暂存版本。')
  const problems = new Set<string>()
  const tracked = new Set<string>()
  for (const record of list('--stage')) {
    const split = record.indexOf('\t'),
      file = record.slice(split + 1)
    if (!/^100(644|755) [a-f0-9]+ 0$/.test(record.slice(0, split)))
      problems.add('不允许子仓库指针、符号链接或冲突文件 ' + file)
    tracked.add(file)
  }
  for (const file of list('--cached', '--ignored', '--exclude-per-directory=.gitignore'))
    problems.add('已跟踪应排除的文件 ' + file)
  for (const file of tracked) {
    if (/^(drafts|examples|skills|\.jing|dist|dist-demo|node_modules|docs\/screenshots)\//i.test(file))
      problems.add('本地目录进入了主仓库 ' + file)
  }

  // Read draft metadata too, so an unpublished subtree cannot slip into the public repository.
  const book = scan('content', false, true)
  for (const message of book.errors) problems.add(message)
  const inputs = new Set<string>()
  for (const e of book.all) {
    if (e.draft) problems.add('未公开条目应移至 drafts/ ' + e.file)
    inputs.add('content/' + e.file)
    const sidecar = 'content/' + e.dir + '/_meta.json'
    if (fs.existsSync(sidecar)) inputs.add(sidecar)
  }
  for (const source of [...book.files.values(), ...book.jsonSources])
    inputs.add(path.relative('.', source).split(path.sep).join('/'))
  for (const file of inputs)
    if (!tracked.has(file)) problems.add('尚未纳入主仓库的条目或依赖 ' + file)
  for (const file of tracked)
    if (file.startsWith('content/') && file !== 'content/.gitkeep' && !inputs.has(file))
      problems.add('未被网站引用的文件，请核对是否应留在本机 ' + file)
  if (problems.size) throw Error([...problems].join('\n'))
  console.log(
    '主仓库检查通过，共 ' + tracked.size + ' 个文件，其中条目和素材 ' + inputs.size + ' 个。',
  )
}

try {
  checkPublic()
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
}
