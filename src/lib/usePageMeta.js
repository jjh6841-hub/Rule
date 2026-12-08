// ─────────────────────────────────────────────────────────────
// src/lib/usePageMeta.js  (Rule — 외부 패키지 없이 쓰는 페이지별 메타 훅)
//
// 현재 문제: 어떤 화면으로 이동해도 <title>이 "lawping" 그대로이고,
//            description·canonical·OG 가 없습니다.
// 사용 예:
//   usePageMeta({
//     title: '전세사기피해자 지원 및 주거안정에 관한 특별법',
//     description: '2025-06-01 시행 · 국토교통부 · 법률',
//     path: `/law/${law.id}`,
//     jsonLd: legislationJsonLd(law),
//   })
// ─────────────────────────────────────────────────────────────
import { useEffect } from 'react'

const SITE_NAME = 'LawPing'
const ORIGIN = 'https://jjh6841-hub.github.io'
const BASE = '/Rule' // vite base 와 동일하게 유지

function upsertMeta(selector, attrs) {
  let el = document.head.querySelector(selector)
  if (!el) {
    el = document.createElement('meta')
    document.head.appendChild(el)
  }
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v))
  return el
}

function upsertLink(rel, href) {
  let el = document.head.querySelector(`link[rel="${rel}"]`)
  if (!el) {
    el = document.createElement('link')
    el.setAttribute('rel', rel)
    document.head.appendChild(el)
  }
  el.setAttribute('href', href)
}

export function usePageMeta({ title, description, path = '/', image, jsonLd } = {}) {
  useEffect(() => {
    const fullTitle = title ? `${title} | ${SITE_NAME}` : SITE_NAME
    const url = ORIGIN + BASE + path
    document.title = fullTitle

    if (description) {
      upsertMeta('meta[name="description"]', { name: 'description', content: description })
      upsertMeta('meta[property="og:description"]', { property: 'og:description', content: description })
    }
    upsertMeta('meta[property="og:title"]', { property: 'og:title', content: fullTitle })
    upsertMeta('meta[property="og:url"]', { property: 'og:url', content: url })
    upsertMeta('meta[property="og:type"]', { property: 'og:type', content: 'article' })
    if (image) upsertMeta('meta[property="og:image"]', { property: 'og:image', content: image })
    upsertLink('canonical', url)

    // 페이지 고유 구조화 데이터 (없으면 기존 것 제거)
    let script = document.getElementById('page-jsonld')
    if (jsonLd) {
      if (!script) {
        script = document.createElement('script')
        script.type = 'application/ld+json'
        script.id = 'page-jsonld'
        document.head.appendChild(script)
      }
      script.textContent = JSON.stringify(jsonLd)
    } else if (script) {
      script.remove()
    }
  }, [title, description, path, image, JSON.stringify(jsonLd)])
}

/* ── 법령 상세용 구조화 데이터 ────────────────────────────────
   원칙: 화면에 실제로 있는 값만 넣는다. 평점·수치·기관명을 지어내지 않는다.
   law 예시 필드: { id(MST), title, altTitle, lawId, dept, lawType,
                    publishDate(YYYY-MM-DD), effectDate(YYYY-MM-DD) }
   ※ 법령 페이지에는 아직 '작성자'가 없으므로 author 를 넣지 않는다.
*/
export function legislationJsonLd(law) {
  if (!law) return null
  return {
    '@context': 'https://schema.org',
    '@type': 'Legislation',
    name: law.title,
    ...(law.altTitle ? { alternateName: law.altTitle } : {}),
    ...(law.lawId ? { legislationIdentifier: `법령ID ${law.lawId}` } : {}),
    ...(law.lawType ? { legislationType: law.lawType } : {}),
    ...(law.publishDate ? { legislationDate: law.publishDate } : {}),
    jurisdiction: 'KR',
    inLanguage: 'ko',
    url: `${ORIGIN}${BASE}/law/${law.id}/`,
    ...(law.dept
      ? { publisher: { '@type': 'GovernmentOrganization', name: law.dept } }
      : {}),
    isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: `${ORIGIN}${BASE}/` },
  }
}
