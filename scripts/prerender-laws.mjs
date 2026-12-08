#!/usr/bin/env node
// ─────────────────────────────────────────────────────────────
// scripts/prerender-laws.mjs   (Rule 저장소, 빌드 후 실행)
//
// 왜 필요한가
//   GitHub Pages 는 /Rule/law/{id} 처럼 실제 파일이 없는 경로에 HTTP 404 를 돌려준다.
//   Google 은 200 이 아닌 응답에서는 JS 를 렌더하지 않으므로, 지금 구조로는
//   법령 상세 페이지가 "원리적으로" 색인될 수 없다.
//   → 빌드 시점에 dist/law/{id}/index.html 파일을 실제로 만들어 200 + 고유 콘텐츠를 준다.
//
// 실행
//   package.json:  "build": "vite build && node scripts/prerender-laws.mjs"
//   (CI 에서 법제처 API 호출이 필요하므로 네트워크가 되는 Actions 러너에서 실행)
//
// 원칙
//   - API 가 실패한 법령은 페이지를 만들지 않는다(빈 페이지 생성 금지).
//   - 화면/JSON-LD 에는 API 응답에 있는 값만 넣는다(평점·수치 창작 금지).
//   - 생성 목록은 sitemap.xml 로 함께 출력한다.
// ─────────────────────────────────────────────────────────────
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'

const OC = 'jjh68412026' // 법제처 Open API 신청 시 등록한 ID
const SITE = 'https://jjh6841-hub.github.io'
const BASE = '/Rule'
const API = 'https://www.law.go.kr/DRF'

// 어떤 법령을 정적 페이지로 만들지: 카테고리별 검색어로 상위 N건씩 수집
// 주의: lawSearch.do 의 query 는 여러 단어를 AND 로 해석하지 않습니다.
//       ("전세 임대 주거" → 0건, 2026-12-08 실측) 그래서 카테고리마다
//       실제로 결과가 나오는 '단일 키워드'를 여러 개 돌려 모읍니다.
const SEEDS = [
  { cat: '주거', queries: ['주택', '주거', '임대', '전세'] },
  { cat: '청년', queries: ['청년', '대학', '취업'] },
  { cat: '창업·사업', queries: ['중소기업', '소상공인', '창업'] },
  { cat: '의료·건강', queries: ['의료', '보건', '건강보험'] },
  { cat: '육아·가족', queries: ['가족', '아동', '출산', '보육'] },
]
const PER_CATEGORY = 20
const MAX_TOTAL = 100

// 검색 결과와 무관하게 항상 만들어 두는 대표 URL (공유·문서·검증에 쓰는 법령)
const PINNED_MSTS = ['292601']

const fmtDate = (s) => {
  const v = String(s ?? '').trim()
  return v.length === 8 ? `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}` : v
}
const esc = (s = '') =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

async function apiJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'LawPing-prerender/1.0' } })
  if (!res.ok) throw new Error(`HTTP ${res.status} ${url}`)
  return res.json()
}

async function collectMsts() {
  const byMst = new Map()
  for (const mst of PINNED_MSTS) byMst.set(mst, { mst, cat: '기타', title: '' })
  for (const { cat, queries } of SEEDS) {
    let taken = 0
    for (const query of queries) {
      if (taken >= PER_CATEGORY || byMst.size >= MAX_TOTAL) break
      const params = new URLSearchParams({
        OC, target: 'law', type: 'JSON', query, display: '20', page: '1',
      })
      try {
        const data = await apiJson(`${API}/lawSearch.do?${params}`)
        const raw = data?.LawSearch?.law
        const list = Array.isArray(raw) ? raw : raw ? [raw] : []
        for (const l of list) {
          const mst = String(l['법령일련번호'] ?? '')
          if (!mst || byMst.has(mst)) continue
          byMst.set(mst, { mst, cat, title: l['법령명한글'] ?? '' })
          taken++
          if (taken >= PER_CATEGORY || byMst.size >= MAX_TOTAL) break
        }
      } catch (e) {
        console.warn(`[skip] 검색 실패 (${query}): ${e.message}`)
      }
    }
  }
  return [...byMst.values()]
}

function detailToPage(d) {
  const root = d?.법령
  if (!root) return null
  const info = root.기본정보 ?? {}
  const dept = typeof info.소관부처 === 'object' ? info.소관부처?.content : info.소관부처
  const title = info.법령명_한글 ?? ''
  if (!title) return null

  const reason = (root.제개정이유?.제개정이유내용 ?? [])
    .flat()
    .map((s) => String(s).trim())
    .filter((s) => s && !s.startsWith('<법제처 제공>') && !s.startsWith('◇'))

  const articles = (root.조문?.조문단위 ?? [])
    .filter((a) => a.조문여부 === '조문' && a.조문내용)
    .slice(0, 5)
    .map((a) => ({ no: a.조문번호, text: String(a.조문내용).trim().slice(0, 300) }))

  const contact = info.연락부서?.부서단위

  return {
    title,
    altTitle: info.법령명약칭 ?? '',
    lawId: info.법령ID ?? '',
    lawType: info.법종구분?.content ?? '',
    dept: dept ?? '',
    publishDate: fmtDate(info.공포일자),
    effectDate: fmtDate(info.시행일자),
    reason,
    articles,
    contact: contact ? { dept: contact.부서명, phone: contact.부서연락처 } : null,
  }
}

function bodyHtml(p) {
  const meta = [p.effectDate && `${p.effectDate} 시행`, p.dept, p.lawType]
    .filter(Boolean).join(' · ')
  const reason = p.reason.slice(0, 4).map((s) => `<p>${esc(s)}</p>`).join('\n')
  const arts = p.articles.length
    ? `<h2>주요 조문</h2><ul>${p.articles
        .map((a) => `<li>${esc(a.text)}</li>`)
        .join('')}</ul>`
    : ''
  const contact = p.contact
    ? `<h2>담당 부서</h2><p>${esc(p.contact.dept ?? '')} ${esc(p.contact.phone ?? '')}</p>`
    : ''
  return `<main>
  <h1>${esc(p.title)}</h1>
  <p>${esc(meta)}</p>
  ${p.altTitle ? `<p>약칭: ${esc(p.altTitle)}</p>` : ''}
  ${reason ? `<h2>개정 이유·주요 내용</h2>${reason}` : ''}
  <h2>시행일</h2><p>${esc(p.effectDate || '정보 없음')}</p>
  ${contact}
  ${arts}
  <p><a href="https://www.law.go.kr">국가법령정보센터에서 원문 보기</a></p>
  <p><a href="${BASE}/">LawPing에서 다른 법령 찾기</a></p>
</main>`
}

function pageJsonLd(p, url) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Legislation',
    name: p.title,
    ...(p.altTitle ? { alternateName: p.altTitle } : {}),
    ...(p.lawId ? { legislationIdentifier: `법령ID ${p.lawId}` } : {}),
    ...(p.lawType ? { legislationType: p.lawType } : {}),
    ...(p.publishDate ? { legislationDate: p.publishDate } : {}),
    jurisdiction: 'KR',
    inLanguage: 'ko',
    url,
    ...(p.dept ? { publisher: { '@type': 'GovernmentOrganization', name: p.dept } } : {}),
  }
}

function inject(template, { title, description, url, body, jsonLd }) {
  let html = template
  html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${esc(title)}</title>`)
  // 템플릿의 description / canonical / og:url / og:title 를 페이지 값으로 교체
  html = html.replace(
    /<meta\s+name="description"[\s\S]*?>/,
    `<meta name="description" content="${esc(description)}" />`,
  )
  html = html.replace(
    /<link rel="canonical"[\s\S]*?>/,
    `<link rel="canonical" href="${url}" />`,
  )
  html = html.replace(
    /<meta property="og:url"[\s\S]*?>/,
    `<meta property="og:url" content="${url}" />`,
  )
  html = html.replace(
    /<meta property="og:title"[\s\S]*?>/,
    `<meta property="og:title" content="${esc(title)}" />`,
  )
  // 페이지 고유 JSON-LD (템플릿의 홈 JSON-LD 뒤에 붙인다)
  if (jsonLd) {
    const tag = `<script type="application/ld+json" id="page-jsonld">${JSON.stringify(jsonLd)}</script>`
    html = html.replace('</head>', `  ${tag}\n  </head>`)
  }
  // #root 안의 정적 콘텐츠 교체 (JS 실행 전 크롤러가 읽는 부분)
  html = html.replace(/<div id="root">[\s\S]*?<\/div>/, `<div id="root">${body}</div>`)
  return html
}

function sitemap(urls) {
  const now = new Date().toISOString()
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${u.loc}</loc>
    <lastmod>${now}</lastmod>
    ${u.changefreq ? `<changefreq>${u.changefreq}</changefreq>` : ''}
    <priority>${u.priority ?? '0.7'}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`
}

async function main() {
  const template = await readFile(path.resolve('dist/index.html'), 'utf8')
  const targets = await collectMsts()
  console.log(`[info] 대상 법령 ${targets.length}건`)

  const urls = [
    { loc: `${SITE}${BASE}/`, changefreq: 'daily', priority: '1.0' },
  ]
  let made = 0

  for (const t of targets) {
    try {
      const params = new URLSearchParams({ OC, target: 'law', type: 'JSON', MST: t.mst })
      const raw = await apiJson(`${API}/lawService.do?${params}`)
      const p = detailToPage(raw)
      if (!p) continue

      // GitHub Pages 는 디렉터리 URL 을 끝 슬래시가 붙은 주소로 301 하므로,
      // canonical·sitemap 에는 최종 주소(끝 슬래시)를 쓴다.
      const url = `${SITE}${BASE}/law/${t.mst}/`
      const description =
        `${p.effectDate} 시행 · ${p.dept} · ${p.lawType} — ${p.title}의 개정 이유와 주요 내용, ` +
        `시행일, 담당 부서를 법제처 데이터로 확인하세요.`

      const html = inject(template, {
        title: `${p.title} (${p.effectDate} 시행) | LawPing`,
        description,
        url,
        body: bodyHtml(p),
        jsonLd: pageJsonLd(p, url),
      })

      const dir = path.resolve('dist/law', t.mst)
      await mkdir(dir, { recursive: true })
      await writeFile(path.join(dir, 'index.html'), html, 'utf8')
      urls.push({ loc: url, changefreq: 'monthly', priority: '0.8' })
      made++
    } catch (e) {
      console.warn(`[skip] MST ${t.mst} (${t.title}): ${e.message}`)
    }
  }

  await writeFile(path.resolve('dist/sitemap.xml'), sitemap(urls), 'utf8')
  console.log(`[done] 정적 페이지 ${made}건 + sitemap.xml 생성`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
