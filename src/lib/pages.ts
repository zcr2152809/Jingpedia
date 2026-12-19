import { h, listing, type Summary } from './base.ts'
import { icon, frontispiece } from './icons.ts'
import type { Book, Entry } from './content.ts'
const summary = ({
  id,
  title,
  url,
  path,
  description,
  aliases,
  english,
  updated,
  entry,
}: Entry): Summary => ({
  id,
  title,
  url,
  path,
  description,
  aliases,
  english,
  updated,
  entry,
})
const logo = (base: string) => `<a class="brand" href="${base}/">${icon('book', 25)}Jingpedia</a>`
function tree(list: Entry[], current?: Entry): string {
  const branches = list.map((e) => {
    const link = `<a href="${e.url}"${current === e ? ' aria-current="page"' : ''}>${h(e.title)}</a>`
    if (!e.children.length) return `<li>${link}</li>`
    const expanded = current === e || current?.dir.startsWith(e.dir + '/')
    return `<li><details${expanded ? ' open' : ''}><summary>${link}</summary>${tree(e.children, current)}</details></li>`
  })
  return `<ul>${branches.join('')}</ul>`
}

function metadata(e: Entry) {
  const details = [
    e.updated ? `<time datetime="${e.updated}">更新于 ${e.updated}</time>` : '',
    e.aliases.length ? `<span>又称 ${h(e.aliases.join('、'))}</span>` : '',
  ].filter(Boolean)
  return details.length ? `<div class="meta">${details.join('')}</div>` : ''
}

function rows(list: Entry[]) {
  return list
    .map((e) => {
      const sub = e.children.length
        ? `<details><summary>${e.children.length} 个子项</summary>${tree(e.children)}</details>`
        : ''
      return listing(e, h(e.title), h(e.description), '', sub)
    })
    .join('')
}
function searchbox(resultsPage: boolean, base: string) {
  return `<form role="search" action="${base}/search/" class="search">
<button type="submit" aria-label="搜索">${icon('search', 18)}</button>
<input name="q" type="search" aria-label="搜索百科" aria-keyshortcuts="/" placeholder="搜索条目、别名或正文" autocomplete="off" enterkeyhint="search">
<kbd aria-hidden="true">/</kbd>
${resultsPage ? '' : '<div class="suggestions" hidden><div role="status"></div><div class="matches"></div><button type="submit">查看搜索结果 ↵</button></div>'}
</form>`
}
export function pages(b: Book, devVersion?: number) {
  const out = new Map<string, string>(),
    roots = b.roots,
    base = b.basePath
  const simple = b.all.map(summary)
  out.set('entries.json', JSON.stringify(simple))
  if (b.dev)
    out.set(
      'search.json',
      JSON.stringify(b.all.map((e) => ({ ...summary(e), sections: e.sections }))),
    )
  const shell = (key: string, title: string, body: string, item?: Entry, toc = '') => {
    const treeHtml = tree(roots, item)
    out.set(
      key === '404' ? '404.html' : (key ? key + '/' : '') + 'index.html',
      `<!doctype html>
<html lang="zh-CN" data-theme="light" data-base="${base}" data-dev="${b.dev}"${b.dev && devVersion ? ` data-version="${devVersion}"` : ''}>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${h(title)} · Jingpedia</title><link rel="icon" href="data:,">
<script>try{if(localStorage.getItem('jing-theme')==='dark')document.documentElement.dataset.theme='dark'}catch{}</script>
<link rel="stylesheet" href="${base}/ui/style.css">${body.includes('class="katex') ? `<link rel="stylesheet" href="${base}/ui/katex.css">` : ''}<script type="module" src="${base}/ui/app.js"></script></head>
<body><a href="#main" class="skip">跳至正文</a>
<header><div class="bar">
<div class="identity"><button class="menu" aria-label="展开导航" aria-controls="drawer">${icon('menu', 20)}</button>${logo(base)}${b.demo ? '<span class="badge">演示百科</span>' : ''}</div>
${searchbox(key === 'search', base)}
<div class="appearance">${icon('sun', 17)}${icon('moon', 17)}<select aria-label="主题" id="theme"><option value="light">浅色</option><option value="dark">深色</option></select></div></div></header>
<dialog id="drawer" aria-label="百科目录"><div><span>百科目录</span><button data-close>关闭</button></div>${treeHtml}</dialog>
<noscript>搜索与互动功能需启用 JavaScript，可沿目录和正文链接阅读。</noscript>
${b.errors.length ? '<pre class="error">' + h(b.errors.join('\n')) + '</pre>' : ''}
<div class="reader${key ? '' : ' home'}"><aside class="tree" aria-label="百科目录"><small>百科目录</small>${treeHtml}</aside>
<main id="main" tabindex="-1">${body}</main>${toc}</div>
${key ? `<footer><span>${b.demo ? '演示素材均为自制示意' : 'Jingpedia'}</span><a href="#main">回到顶部 ${icon('up', 14)}</a></footer>` : ''}</body></html>`,
    )
  }
  const hint = simple.length
    ? '<span class="desktop-hint">从左侧目录选择条目</span><button class="mobile-hint" aria-controls="drawer">打开目录</button>，或在顶部搜索。'
    : b.dev
      ? '在 <code>content/鲸鱼/index.md</code> 写下第一篇条目。'
      : '第一篇条目正在准备中。'
  shell(
    '',
    '首页',
    `<section class="frontispiece">${frontispiece}<h1>Jingpedia</h1><p>${hint}</p></section>`,
  )
  for (const e of b.all) {
    const chain = [e]
    const parts = e.dir.split('/')
    while (parts.length > 1) {
      parts.pop()
      const parent = b.byPath.get(parts.join('/'))
      if (!parent) break
      chain.unshift(parent)
    }
    // Old bookmarks for the current directory still reach the permanent address.
    if (!e.dir.split('/').some((part) => part.toLowerCase() === 'index.html'))
      out.set(
        'wiki/' + e.dir + '/index.html',
        `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>${h(e.title)}</title><link rel="canonical" href="${e.url}"><a href="${e.url}">${h(e.title)}</a><script>location.replace("${e.url}"+location.search+location.hash)</script></html>`,
      )
    const recommendations = e.related
      .filter((id) => id !== e.id && b.byId.has(id))
      .map((id) => b.byId.get(id)!)
      .map((item) => `<a href="${item.url}">${h(item.title)}</a>`)
      .join('、')
    const heads = e.headings.filter((v) => v.depth < 4)
    const toc = heads.length
      ? `<aside class="toc" aria-label="本页目录"><small>本页目录</small>${heads.map((v) => `<div class="depth${v.depth}"><a href="#${encodeURIComponent(v.id)}">${h(v.text)}</a><button title="复制章节链接" aria-label="复制章节链接" data-copy="${h(v.id)}">${icon('copy', 15)}</button></div>`).join('')}</aside>`
      : ''
    shell(
      e.url.slice(base.length + 1, -1),
      e.title,
      `<nav class="crumb" aria-label="所在位置"><a href="${base}/">首页</a>${chain.map((x) => `<span aria-hidden="true">/</span><a href="${x.url}">${h(x.title)}</a>`).join('')}</nav>
<article data-pagefind-body>
<div class="title-line"><h1 data-pagefind-meta="title">${h(e.title)}</h1>${e.english ? `<span lang="en" class="english">${h(e.english)}</span>` : ''}</div>
${metadata(e)}
${e.lead && !e.body.startsWith('<p>' + h(e.lead)) ? '<p class="lead">' + h(e.lead) + '</p>' : ''}
<div class="prose">${e.body}</div></article>
${e.children.length ? '<h2>直接子项</h2>' + rows(e.children) : !e.entry ? '<p>这里还没有条目。</p>' : ''}
${e.sources.length ? '<section class="sources"><h2>资料来源</h2><ol>' + e.sources.map((s) => `<li><a href="${h(s.url)}">${h(s.title)}</a> ${h([s.author, s.date, s.license, s.note].filter(Boolean).join(' · '))}</li>`).join('') + '</ol></section>' : ''}
${recommendations ? `<p class="recommended">推荐阅读　${recommendations}</p>` : ''}`,
      e,
      toc,
    )
  }
  shell(
    'search',
    '搜索结果',
    `<h1>搜索结果</h1>
<div class="result-info"><span role="status"></span><button id="clear" hidden>清空搜索</button></div><div id="results"></div>`,
  )
  shell(
    '404',
    '未找到页面',
    `<h1>找不到这一页</h1><p id="missing"></p><nav class="recovery"><a href="${base}/">回首页</a><a href="${base}/search/">搜索条目</a></nav>`,
  )
  return out
}
