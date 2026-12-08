const OC = 'jjh68412026'

// 개발: Vite 프록시(/law-api → http://www.law.go.kr/DRF)
// 프로덕션: HTTPS 직접 호출 (CORS 허용 여부에 따라 동작)
const BASE = import.meta.env.DEV
  ? '/law-api'
  : 'https://www.law.go.kr/DRF'

// ─── 유틸 ──────────────────────────────────────────────────────

/** "20250601" → "2025-06-01" */
function formatDate(raw) {
  const s = String(raw ?? '').trim()
  if (s.length !== 8) return s
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

/** 현행연혁코드 → 상태 배지 */
function mapStatus(code) {
  const map = {
    제정: '신규',
    '일부개정': '변경',
    '전부개정': '변경',
    '타법개정': '변경',
    현행: '현행',
    폐지: '폐지',
  }
  return map[code] ?? '현행'
}

/** 법령명 키워드 기반 카테고리 규칙 (우선순위 순) */
const TITLE_RULES = [
  { kw: ['전세', '임대', '주거', '부동산', '토지', '주택', '임차', '분양'], cat: '주거' },
  { kw: ['청년', '대학', '학생', '취업'], cat: '청년' },
  { kw: ['소상공인', '창업', '중소기업', '자영업', '벤처'], cat: '창업·사업' },
  { kw: ['의료', '건강', '병원', '보건', '국민건강', '의약품', '약사', '간호', '의사'], cat: '의료·건강' },
  { kw: ['육아', '출산', '가족', '아동', '보육', '양육', '어린이', '유아'], cat: '육아·가족' },
]

/** 소관부처명 기반 카테고리 규칙 (법령명 매핑 실패 시 적용) */
const DEPT_RULES = [
  { kw: ['국토교통부'], cat: '주거' },
  { kw: ['보건복지부', '식품의약품'], cat: '의료·건강' },
  { kw: ['고용노동부'], cat: '창업·사업' },
]

/**
 * 법령명 + 소관부처 + 검색어로 카테고리 추론
 * 우선순위: 법령명 키워드 > 소관부처명 > 기타
 */
function guessCategory(title = '', dept = '', query = '') {
  const titleText = `${title} ${query}`
  for (const { kw, cat } of TITLE_RULES) {
    if (kw.some((k) => titleText.includes(k))) return cat
  }
  for (const { kw, cat } of DEPT_RULES) {
    if (kw.some((k) => dept.includes(k))) return cat
  }
  return '기타'
}

/** 법령명에서 태그 추출 */
const TAG_WORDS = ['전세', '임대', '청년', '소상공인', '의료', '육아', '창업', '주택', '건강보험', '출산', '사기', '보육', '아동']

function extractTags(title = '') {
  return TAG_WORDS.filter((w) => title.includes(w))
}

// ─── 변환 ──────────────────────────────────────────────────────

/**
 * 법제처 API 단건 응답 → mockLaws 포맷
 * isExternal: true 이면 LawCard가 외부 링크로 열어줌
 */
function transformLaw(raw, query = '') {
  const get = (k) => raw[k] ?? ''

  const title = get('법령명한글')
  const dept = get('소관부처명')
  const type = get('법령구분명')
  const statusCode = get('현행연혁코드')
  const detailUrl = get('법령상세링크')
  const id = get('법령일련번호') || String(Math.random())

  return {
    id: String(id),
    title,
    category: guessCategory(title, dept, query),
    status: mapStatus(statusCode),
    summary: [dept, type].filter(Boolean).join(' · ') || '법제처 제공 법령',
    effectDate: formatDate(get('시행일자')),
    benefit: dept ? `${dept} 소관 법령. 상세 내용 및 신청은 법제처 사이트를 확인하세요.` : '법제처 원문에서 상세 내용을 확인하세요.',
    applyUrl: detailUrl || 'https://www.law.go.kr',
    tags: extractTags(title),
    detailUrl,
    isExternal: true,
  }
}

// ─── API 함수 ──────────────────────────────────────────────────

/**
 * 키워드로 법령 목록 검색
 * @param {string} query 검색어 (예: "전세 임대 주거")
 * @returns {Promise<Array>} mockLaws 포맷 배열
 */
export async function searchLaws(query) {
  const params = new URLSearchParams({
    OC,
    target: 'law',
    type: 'JSON',
    query,
    display: 20,
    page: 1,
  })

  const res = await fetch(`${BASE}/lawSearch.do?${params}`)
  if (!res.ok) throw new Error(`API 오류 (HTTP ${res.status})`)

  const data = await res.json()

  // 결과 없음
  const rawLaws = data?.LawSearch?.law
  if (!rawLaws) return []

  // 단건이면 객체, 복수면 배열로 옴
  const list = Array.isArray(rawLaws) ? rawLaws : [rawLaws]
  return list.map((l) => transformLaw(l, query))
}

/**
 * 법령 상세 조회
 * @param {string} mst 법령일련번호(= 검색 결과의 법령일련번호, law.id)
 *
 * 주의: lawService.do 는 `MST`(법령일련번호)를 받습니다. `ID`는 법령ID(예: 013784)용이라
 *       `ID=` 로 보내면 "일치하는 법령이 없습니다"가 돌아옵니다.
 */
export async function getLawDetail(mst) {
  const params = new URLSearchParams({
    OC,
    target: 'law',
    type: 'JSON',
    MST: mst,
  })

  const res = await fetch(`${BASE}/lawService.do?${params}`)
  if (!res.ok) throw new Error(`API 오류 (HTTP ${res.status})`)

  return res.json()
}

/**
 * lawService.do 응답 → 상세 화면용 객체
 * 응답 기본정보에는 법령일련번호(MST)가 없으므로 요청에 쓴 mst 를 그대로 넘겨받습니다.
 * 응답에 실제로 있는 값만 담고, 없는 값은 빈 값으로 둡니다(지어내지 않음).
 */
export function transformDetail(raw, mst) {
  const root = raw?.법령
  if (!root) return null

  const info = root.기본정보 ?? {}
  const dept =
    typeof info.소관부처 === 'object' ? info.소관부처?.content : info.소관부처
  const contact = info.연락부서?.부서단위

  // 제개정이유: 문단 묶음(2차원 배열). 마지막 "<법제처 제공>" 표기는 제외.
  const reasonBlocks = root.제개정이유?.제개정이유내용 ?? []
  const reason = (Array.isArray(reasonBlocks) ? reasonBlocks : [reasonBlocks])
    .flat()
    .map((s) => String(s).trim())
    .filter((s) => s && !s.startsWith('<법제처 제공>') && !s.startsWith('◇'))

  // 조문: 조문여부 === '조문' 인 것만 실제 조문 (편·장 제목 행은 '전문')
  const articles = (root.조문?.조문단위 ?? [])
    .filter((a) => a.조문여부 === '조문' && a.조문내용)
    .map((a) => ({
      no: String(a.조문번호 ?? ''),
      branch: a.조문제목 ?? '',
      text: String(a.조문내용).trim(),
    }))

  const amendType = info.제개정구분 ?? ''
  const title = info.법령명_한글 ?? ''

  return {
    id: String(mst ?? ''),
    mst: String(mst ?? ''),
    title,
    altTitle: info.법령명약칭 ?? '',
    lawId: info.법령ID ?? '',
    lawType: info.법종구분?.content ?? '',
    dept: dept ?? '',
    amendType,
    status: mapStatus(amendType),
    publishDate: formatDate(info.공포일자),
    effectDate: formatDate(info.시행일자),
    reason,
    articles,
    contact: contact
      ? { dept: contact.부서명 ?? '', phone: contact.부서연락처 ?? '' }
      : null,
    sourceUrl: `https://www.law.go.kr/DRF/lawService.do?OC=${OC}&target=law&MST=${mst ?? ''}&type=HTML`,
    tags: extractTags(title),
  }
}
