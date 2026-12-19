import { checkIndex, git } from './guard.ts'
import fs from 'node:fs'
import path from 'node:path'
import { scan } from '../src/lib/content.ts'

// Compare the Git index with the source files consumed by the site. This never calls sync.
function checkPublic() {
  if (fs.realpathSync(git(['rev-parse', '--show-toplevel']).trim()) !== fs.realpathSync('.'))
    throw Error('请在主仓库根目录运行检查。')
  if (git(['diff', '--name-only', '-z', '--', 'content', '.gitignore']))
    throw Error('content/ 或 .gitignore 有未暂存修改，请先核对暂存版本。')
  const problems = new Set<string>()
  const tracked = checkIndex()
  const book = scan('content')
  for (const message of book.errors) problems.add(message)
  const inputs = new Set<string>()
  for (const e of book.all) {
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
