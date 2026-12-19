import { describe, expect, it } from 'vitest'
import { blobLevel, forbidden } from '../../scripts/guard.ts'
import { updates } from '../../scripts/release.ts'
import { siteLevel } from '../../scripts/size.ts'
import { siteBase } from '../../scripts/site.ts'

describe('本地发布规则', () => {
  it('区分站点 MB 与 Git 单个文件的 MiB', () => {
    expect([499, 500, 799, 800, 1000, 1001].map((n) => siteLevel(n * 1e6))).toEqual([
      '正常',
      '提醒',
      '提醒',
      '接近上限',
      '接近上限',
      '超限',
    ])
    expect(blobLevel(50 * 1024 ** 2)).toBe('正常')
    expect(blobLevel(50 * 1024 ** 2 + 1)).toBe('提醒')
    expect(blobLevel(100 * 1024 ** 2)).toBe('提醒')
    expect(blobLevel(100 * 1024 ** 2 + 1)).toBe('拒绝')
  })
  it('拦住本机目录、工程和密钥，保留条目和发布用成品', () => {
    for (const name of [
      'drafts/a.md',
      'examples/test',
      'skills/jingpedia/SKILL.md',
      'content/x/A.BLEND1',
      'dist/ui/app.js',
      '.env.local',
      'x/key.pem',
      'entries.json',
    ])
      expect(forbidden(name)).toBe(true)
    for (const name of [
      'docs/author-guide.md',
      'content/鲸鱼/鲸.glb',
      'content/草稿纸/index.md',
      '.github/workflows/pages.yml',
    ])
      expect(forbidden(name)).toBe(false)
  })
  it('从 Git 读取首推、已有分支、删除引用和多分支', () => {
    const a = 'a'.repeat(40),
      b = 'b'.repeat(40),
      z = '0'.repeat(40)
    expect(
      updates(
        [
          'main ' + a + ' main ' + z,
          'other ' + b + ' other ' + a,
          '(delete) ' + z + ' old ' + a,
          '',
        ].join('\n'),
      ),
    ).toEqual([{ tip: a }, { tip: b, previous: a }])
    expect(() => updates('bad input')).toThrow()
  })
  it('统一根路径与项目路径，拒绝跳出目录或注入属性', () => {
    expect(siteBase('/')).toBe('')
    expect(siteBase('/Jingpedia/')).toBe('/Jingpedia')
    for (const bad of ['//example.com', '/../secret', '/a"b', 'https://github.com'])
      expect(() => siteBase(bad)).toThrow()
  })
})
