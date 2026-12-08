import { useEffect, useState } from 'react'
import { useParams, useLocation, Link } from 'react-router-dom'
import Calendar from 'react-calendar'
import 'react-calendar/dist/Calendar.css'
import { mockLaws, statusStyles } from '../data/mockLaws'
import CategoryTag from '../components/CategoryTag'
import { getLawDetail, transformDetail } from '../api/lawApi'
import { usePageMeta, legislationJsonLd } from '../lib/usePageMeta'

// ─── D-day 배너 ──────────────────────────────────────────────────
function DdayBanner({ effectDate }) {
  if (!effectDate) return null
  const effectObj = new Date(effectDate)
  if (isNaN(effectObj.getTime())) return null

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  effectObj.setHours(0, 0, 0, 0)
  const diff = Math.ceil((effectObj - today) / 86400000)

  const config =
    diff <= 0
      ? {
          label: '시행 중',
          sub: '현재 시행되고 있는 법령입니다',
          gradient: 'from-emerald-500 to-green-400',
        }
      : diff <= 30
        ? {
            label: `D-${diff}`,
            sub: `시행까지 ${diff}일 남았습니다 · 곧 시행됩니다`,
            gradient: 'from-orange-400 to-amber-400',
          }
        : {
            label: `D-${diff}`,
            sub: `${effectDate} 시행 예정`,
            gradient: 'from-[#1a3c6e] to-[#2563eb]',
          }

  return (
    <div className={`bg-gradient-to-r ${config.gradient} rounded-2xl p-6 text-white text-center shadow-sm`}>
      <p className="text-5xl font-black tracking-tight mb-1.5">{config.label}</p>
      <p className="text-sm opacity-80">{config.sub}</p>
    </div>
  )
}

// ─── 시행일 캘린더 ────────────────────────────────────────────────
function EffectCalendar({ effectDate }) {
  if (!effectDate) return null
  const effectObj = new Date(effectDate)
  if (isNaN(effectObj.getTime())) return null

  const startOfMonth = new Date(effectObj.getFullYear(), effectObj.getMonth(), 1)

  const isSameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()

  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
      <h3 className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#1a3c6e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
          <line x1="16" y1="2" x2="16" y2="6" />
          <line x1="8" y1="2" x2="8" y2="6" />
          <line x1="3" y1="10" x2="21" y2="10" />
        </svg>
        시행일 캘린더
      </h3>

      <div className="lawping-calendar">
        <Calendar
          value={effectObj}
          activeStartDate={startOfMonth}
          maxDetail="month"
          minDetail="month"
          showNeighboringMonth={false}
          prev2Label={null}
          next2Label={null}
          locale="ko"
          tileContent={({ date }) =>
            isSameDay(date, effectObj) ? (
              <div className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5 bg-white rounded-full opacity-80" />
            ) : null
          }
        />
      </div>

      {/* 범례 */}
      <div className="flex items-center gap-4 mt-3 pt-3 border-t border-gray-100">
        <span className="flex items-center gap-1.5 text-xs text-gray-500">
          <span className="w-3 h-3 rounded-sm bg-[#1a3c6e] inline-block" />
          시행일 ({effectDate})
        </span>
        <span className="flex items-center gap-1.5 text-xs text-gray-500">
          <span className="w-3 h-3 rounded-sm bg-blue-100 inline-block" />
          오늘
        </span>
      </div>
    </div>
  )
}

// ─── 섹션 카드 래퍼 ───────────────────────────────────────────────
function SectionCard({ title, icon, children }) {
  return (
    <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm">
      {title && (
        <h2 className="text-[15px] font-bold text-gray-900 mb-4 flex items-center gap-2">
          {icon && <span>{icon}</span>}
          {title}
        </h2>
      )}
      {children}
    </div>
  )
}

// API가 채워 주는 "혜택"은 실제 혜택이 아니라 안내 문장이므로 화면에 내보내지 않는다.
const BOILERPLATE_BENEFIT = /법제처 사이트를 확인하세요|법제처 원문에서 상세 내용을 확인하세요/

// ─── 메인 페이지 ──────────────────────────────────────────────────
export default function LawDetail() {
  const { id } = useParams()
  const { state: passedLaw } = useLocation()

  const mockLaw = mockLaws.find((l) => String(l.id) === id)
  const [law, setLaw] = useState(passedLaw ?? mockLaw ?? null)
  // 카드에서 넘어온 값이 있으면 바로 그리고, 뒤에서 상세 API로 보강한다.
  const [loadState, setLoadState] = useState(mockLaw || passedLaw ? 'ready' : 'loading')

  useEffect(() => {
    if (mockLaw) {
      setLaw(mockLaw)
      setLoadState('ready')
      return
    }
    let alive = true
    setLoadState((prev) => (prev === 'ready' ? prev : 'loading'))
    ;(async () => {
      try {
        // URL의 id = 검색 결과의 법령일련번호(MST)
        const raw = await getLawDetail(id)
        const detail = transformDetail(raw, id)
        if (!alive) return
        if (!detail || !detail.title) {
          setLoadState('notfound')
          return
        }
        setLaw((prev) => ({
          // 카드에서 넘어온 카테고리·상태 표시는 유지하고, 상세 정보로 덮어쓴다.
          ...(prev ?? {}),
          ...detail,
          category: prev?.category ?? detail.category,
          status: detail.status || prev?.status,
        }))
        setLoadState('ready')
      } catch {
        // API 실패: 카드에서 넘어온 값이 있으면 그대로 보여주고, 없으면 오류 안내
        if (alive) setLoadState(passedLaw ? 'ready' : 'error')
      }
    })()
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  usePageMeta({
    title: law?.title,
    description: law
      ? [
          law.effectDate ? `${law.effectDate} 시행` : null,
          law.dept || null,
          law.lawType || null,
          law.title
            ? `${law.title}의 개정 이유와 주요 내용, 시행일, 담당 부서를 법제처 데이터로 확인하세요.`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '법령 상세 정보',
    path: `/law/${id}/`,
    jsonLd: legislationJsonLd(law),
  })

  if (loadState === 'loading' && !law) {
    return (
      <main className="max-w-[800px] mx-auto px-6 py-8 pb-24 md:pb-8">
        <div className="flex flex-col items-center justify-center py-24 gap-3">
          <div className="w-9 h-9 border-[3px] border-blue-100 border-t-[#1a3c6e] rounded-full animate-spin" />
          <p className="text-sm text-gray-400">법령 정보를 불러오는 중...</p>
        </div>
      </main>
    )
  }

  if (!law) {
    return (
      <main className="max-w-[800px] mx-auto px-6 py-8 pb-24 md:pb-8 text-center">
        <div className="bg-white rounded-2xl border border-gray-100 p-12 shadow-sm">
          <p className="text-gray-400 mb-4">
            {loadState === 'error'
              ? '법령 정보를 불러오지 못했습니다. 잠시 후 다시 시도해주세요.'
              : '법령 정보를 찾을 수 없습니다.'}
          </p>
          <Link to="/" className="text-sm text-[#1a3c6e] font-medium hover:underline">
            홈으로 돌아가기
          </Link>
        </div>
      </main>
    )
  }

  const status = statusStyles[law.status] ?? { bg: 'bg-gray-400', text: 'text-white' }
  // 카드 요약은 "부처명 · 법령종류" 형태. 상세 API 값을 우선 사용한다.
  const summaryParts = (law.summary ?? '').includes(' · ') ? law.summary.split(' · ') : []
  const dept = law.dept || summaryParts[0]
  const lawType = law.lawType || summaryParts[1]
  const benefit = law.benefit && !BOILERPLATE_BENEFIT.test(law.benefit) ? law.benefit : null
  const sourceUrl = law.sourceUrl || law.detailUrl || law.applyUrl
  const articles = (law.articles ?? []).slice(0, 5)

  return (
    <main className="max-w-[800px] mx-auto px-6 py-8 pb-24 md:pb-8">
      {/* 뒤로가기 */}
      <Link
        to="/"
        className="inline-flex items-center gap-1.5 text-sm text-gray-400 hover:text-[#1a3c6e] mb-5 transition-colors"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 18 9 12 15 6" />
        </svg>
        홈으로
      </Link>

      {/* ── 섹션 1: 헤더 ── */}
      <div className="bg-white rounded-2xl border border-gray-100 p-6 shadow-sm mb-4">
        {/* 배지 줄 */}
        <div className="flex items-center gap-2 mb-3">
          {law.category && <CategoryTag category={law.category} />}
          <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${status.bg} ${status.text}`}>
            {law.status}
          </span>
          {lawType && (
            <span className="text-xs text-gray-400">{lawType}</span>
          )}
        </div>

        {/* 법령명 */}
        <h1 className="text-xl md:text-2xl font-bold text-gray-900 leading-snug mb-3">
          {law.title}
        </h1>
        {law.altTitle && (
          <p className="text-xs text-gray-400 mb-3">약칭: {law.altTitle}</p>
        )}

        {/* 메타 정보 */}
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-gray-500">
          {dept && (
            <span className="flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z" />
                <polyline points="9 22 9 12 15 12 15 22" />
              </svg>
              <span className="font-medium text-gray-700">{dept}</span>
            </span>
          )}
          {law.effectDate && (
            <span className="flex items-center gap-1.5">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="4" width="18" height="18" rx="2" />
                <line x1="16" y1="2" x2="16" y2="6" />
                <line x1="8" y1="2" x2="8" y2="6" />
                <line x1="3" y1="10" x2="21" y2="10" />
              </svg>
              시행일 <span className="font-medium text-gray-700">{law.effectDate}</span>
            </span>
          )}
          {law.publishDate && (
            <span className="flex items-center gap-1.5">
              공포일 <span className="font-medium text-gray-700">{law.publishDate}</span>
            </span>
          )}
        </div>
      </div>

      {/* ── 섹션 2+3: D-day + 캘린더 ── */}
      {law.effectDate && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <DdayBanner effectDate={law.effectDate} />
          <EffectCalendar effectDate={law.effectDate} />
        </div>
      )}

      {/* ── 섹션 4: 개정 이유·주요 내용 (법령마다 고유한 본문) ── */}
      {(law.reason ?? []).length > 0 && (
        <div className="mb-4">
          <SectionCard title="개정 이유·주요 내용" icon="📋">
            <div className="space-y-3">
              {law.reason.slice(0, 8).map((para, i) => (
                <p key={i} className="text-sm text-gray-600 leading-relaxed whitespace-pre-line">
                  {para}
                </p>
              ))}
            </div>
          </SectionCard>
        </div>
      )}

      {/* ── 섹션 5: 담당 부서 ── */}
      {law.contact && (law.contact.dept || law.contact.phone) && (
        <div className="mb-4">
          <SectionCard title="담당 부서" icon="🏛️">
            <p className="text-sm text-gray-700">
              {law.contact.dept}
              {law.contact.phone && (
                <span className="text-gray-400"> · {law.contact.phone}</span>
              )}
            </p>
            <p className="text-xs text-gray-400 mt-2">
              개정 내용·시행에 대한 문의는 위 부처로 확인하세요.
            </p>
          </SectionCard>
        </div>
      )}

      {/* ── 섹션 6: 주요 조문 ── */}
      {articles.length > 0 && (
        <div className="mb-4">
          <SectionCard title="주요 조문" icon="📑">
            <ol className="space-y-4">
              {articles.map((a) => (
                <li key={`${a.no}-${a.branch}`} className="text-sm text-gray-600 leading-relaxed">
                  <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-gray-50 border border-gray-200 text-xs font-semibold text-gray-700 mr-2">
                    제{a.no}조
                  </span>
                  <span className="whitespace-pre-line">
                    {a.text.length > 220 ? `${a.text.slice(0, 220)}…` : a.text}
                  </span>
                </li>
              ))}
            </ol>
            <p className="text-xs text-gray-400 mt-4 pt-4 border-t border-gray-100">
              조문 전체는 아래 국가법령정보센터 원문에서 확인하세요.
            </p>
          </SectionCard>
        </div>
      )}

      {/* ── 섹션 7: 받을 수 있는 혜택 (실제 혜택 정보가 있을 때만) ── */}
      {benefit && (
        <div className="mt-4">
          <SectionCard title="받을 수 있는 혜택" icon="✅">
            <div className="flex items-start gap-3 bg-blue-50 rounded-xl p-4 mb-4">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1a3c6e" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 mt-0.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
              <p className="text-sm text-blue-800 leading-relaxed">{benefit}</p>
            </div>

            {law.applyUrl && (
              <a
                href={law.applyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 w-full bg-[#1a3c6e] text-white
                  font-semibold py-3.5 rounded-xl hover:bg-[#15306b] active:scale-[0.98]
                  transition-all text-sm"
              >
                신청하러 가기
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            )}
          </SectionCard>
        </div>
      )}

      {/* ── 섹션 8: 원문 링크 ── */}
      <div className="mt-4">
        <SectionCard title="관련 링크" icon="🔗">
          <div className="flex flex-col gap-2">
            {sourceUrl && (
              <a
                href={sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-200
                  hover:bg-blue-50 hover:border-blue-200 transition-colors group"
              >
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-[#1a3c6e] rounded-lg flex items-center justify-center shrink-0">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 2L2 7l10 5 10-5-10-5z" />
                      <path d="M2 17l10 5 10-5" />
                      <path d="M2 12l10 5 10-5" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-gray-900 group-hover:text-[#1a3c6e] transition-colors">
                      법제처 원문 보기
                    </p>
                    <p className="text-xs text-gray-400">국가법령정보센터에서 전문 확인</p>
                  </div>
                </div>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 group-hover:text-[#1a3c6e] transition-colors">
                  <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            )}

            <a
              href="https://www.law.go.kr"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between p-4 bg-gray-50 rounded-xl border border-gray-200
                hover:bg-blue-50 hover:border-blue-200 transition-colors group"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-gray-200 rounded-lg flex items-center justify-center shrink-0">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#6b7280" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-semibold text-gray-900 group-hover:text-[#1a3c6e] transition-colors">
                    국가법령정보센터
                  </p>
                  <p className="text-xs text-gray-400">law.go.kr 전체 법령 검색</p>
                </div>
              </div>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-gray-300 group-hover:text-[#1a3c6e] transition-colors">
                <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
                <polyline points="15 3 21 3 21 9" />
                <line x1="10" y1="14" x2="21" y2="3" />
              </svg>
            </a>
          </div>
        </SectionCard>
      </div>
    </main>
  )
}
