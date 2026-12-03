import { useMemo, useState, type ReactNode } from 'react'
import { buildAdvice } from './lib/advice'
import { computeStats } from './lib/calc'
import { copyYear, emptyYear, newId } from './lib/ops'
import { cellChanges, type Plan } from './lib/recommend'
import { sampleYear } from './lib/sample'
import type { SchoolYear } from './lib/types'
import { useAppData } from './state/useAppData'
import { AssignView } from './views/AssignView'
import { RecommendView, type RecommendSession } from './views/RecommendView'
import { SectionsView, type SectionsSession } from './views/SectionsView'
import { SettingsView } from './views/SettingsView'
import { StatsView } from './views/StatsView'
import { SubjectsView } from './views/SubjectsView'
import { TeachersView } from './views/TeachersView'

const TABS = [
  ['subjects', '과목 설정'],
  ['sections', '분반 분석'],
  ['teachers', '교사'],
  ['assign', '배정'],
  ['stats', '통계'],
  ['recommend', '추천'],
  ['settings', '설정·데이터'],
] as const
type Tab = (typeof TABS)[number][0]

function loadTab(): Tab {
  try {
    const t = localStorage.getItem('korean-hours:tab')
    if (TABS.some(([k]) => k === t)) return t as Tab
  } catch {
    /* 무시 */
  }
  return 'subjects'
}

function nextYearName(years: SchoolYear[]): string {
  const nums = years.map((y) => parseInt(y.name, 10)).filter((n) => Number.isFinite(n))
  const base = nums.length ? Math.max(...nums) + 1 : new Date().getFullYear() + 1
  return `${base}학년도`
}

export default function App() {
  const { data, setData, year, updateYear, updateSettings, loadError, saveError } = useAppData()
  const [tab, setTabState] = useState<Tab>(loadTab)
  const [newYearOpen, setNewYearOpen] = useState(false)
  const [undo, setUndo] = useState<{ yearId: string; snapshot: SchoolYear; label: string } | null>(null)
  const [showChanges, setShowChanges] = useState(false)
  // 탭을 옮겨도 계산 결과가 남도록 여기서 보관
  const [recSession, setRecSession] = useState<RecommendSession | null>(null)
  const [secSession, setSecSession] = useState<SectionsSession | null>(null)

  const setTab = (t: Tab) => {
    setTabState(t)
    try {
      localStorage.setItem('korean-hours:tab', t)
    } catch {
      /* 무시 */
    }
  }

  const stats = useMemo(() => (year ? computeStats(year, data.settings) : null), [year, data.settings])
  const advice = useMemo(() => (year && stats ? buildAdvice(year, data.settings, stats) : []), [year, data.settings, stats])

  const addYear = (y: SchoolYear) => {
    setData((d) => ({ ...d, years: [...d.years, y], currentYearId: y.id }))
    setNewYearOpen(false)
    setUndo(null)
  }

  const applyPlan = (plan: Plan) => {
    if (!year) return
    setUndo({ yearId: year.id, snapshot: year, label: `${plan.id.replace('plan-', '')}안 적용 전` })
    setShowChanges(true)
    updateYear((y) => ({ ...y, subjects: plan.year.subjects, assignments: plan.year.assignments }))
  }
  const changes = useMemo(
    () => (showChanges && undo && year && undo.yearId === year.id ? cellChanges(undo.snapshot, year) : null),
    [showChanges, undo, year],
  )
  const undoApply =
    undo && year && undo.yearId === year.id
      ? () => {
          const snap = undo.snapshot
          updateYear(() => snap)
          setUndo(null)
          setShowChanges(false)
        }
      : null

  return (
    <div className="app">
      <header className="topbar">
        <h1>국어과 시수 배정</h1>
        {data.years.length > 0 && (
          <div className="year-switch">
            <select
              aria-label="학년도 선택"
              value={data.currentYearId ?? ''}
              onChange={(e) => setData((d) => ({ ...d, currentYearId: e.target.value }))}
            >
              {data.years.map((y) => (
                <option key={y.id} value={y.id}>
                  {y.name}
                </option>
              ))}
            </select>
            <button type="button" className="btn btn-small" onClick={() => setNewYearOpen((v) => !v)} aria-expanded={newYearOpen}>
              + 새 학년도
            </button>
          </div>
        )}
        <div className="save-state" role="status">
          {saveError ? <span className="error">{saveError}</span> : <span className="muted small">✓ 이 브라우저에 자동 저장됨</span>}
        </div>
      </header>
      {loadError && <div className="banner error">{loadError} (원본은 별도 키로 보관했습니다)</div>}
      {newYearOpen && <NewYearForm years={data.years} current={year} onCreate={addYear} onCancel={() => setNewYearOpen(false)} />}

      {!year ? (
        <Welcome
          onSample={() => addYear({ ...sampleYear(), id: newId('y') })}
          onEmpty={() => addYear(emptyYear(nextYearName(data.years)))}
          hasYears={data.years.length > 0}
          settingsView={<SettingsView data={data} setData={setData} updateSettings={updateSettings} />}
        />
      ) : (
        <>
          <nav className="tabs" role="tablist">
            {TABS.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={tab === key} className={`tab ${tab === key ? 'on' : ''}`} onClick={() => setTab(key)}>
                {label}
                {key === 'stats' && advice.length > 0 && <span className="tab-dot" aria-label={`편차 안내 ${advice.length}건`}>{advice.length}</span>}
              </button>
            ))}
          </nav>
          <main>
            {tab === 'subjects' && stats && <SubjectsView year={year} stats={stats} settings={data.settings} updateYear={updateYear} />}
            {tab === 'teachers' && stats && <TeachersView year={year} stats={stats} updateYear={updateYear} />}
            {tab === 'sections' && (
              <SectionsView year={year} settings={data.settings} session={secSession} setSession={setSecSession} updateYear={updateYear} />
            )}
            {tab === 'assign' && stats && (
              <AssignView
                year={year}
                stats={stats}
                advice={advice}
                updateYear={updateYear}
                changes={changes}
                changesLabel={undo ? `추천안 적용 (${undo.label.replace(' 적용 전', '')})` : null}
                onDismissChanges={() => setShowChanges(false)}
              />
            )}
            {tab === 'stats' && stats && <StatsView year={year} stats={stats} advice={advice} settings={data.settings} />}
            {tab === 'recommend' && (
              <RecommendView
                year={year}
                settings={data.settings}
                session={recSession}
                setSession={setRecSession}
                onApply={applyPlan}
                onUndo={undoApply}
                undoLabel={undo?.label ?? null}
              />
            )}
            {tab === 'settings' && <SettingsView data={data} setData={setData} updateSettings={updateSettings} />}
          </main>
        </>
      )}
    </div>
  )
}

function NewYearForm({
  years,
  current,
  onCreate,
  onCancel,
}: {
  years: SchoolYear[]
  current: SchoolYear | null
  onCreate: (y: SchoolYear) => void
  onCancel: () => void
}) {
  const [name, setName] = useState(nextYearName(years))
  const [sourceId, setSourceId] = useState<string>(current?.id ?? '')
  const [withAssign, setWithAssign] = useState(false)
  const source = years.find((y) => y.id === sourceId) ?? null
  return (
    <div className="new-year panel">
      <label>
        이름 <input className="text-input" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        시작 내용
        <select value={sourceId} onChange={(e) => setSourceId(e.target.value)}>
          <option value="">빈 학년도</option>
          {years.map((y) => (
            <option key={y.id} value={y.id}>
              ‘{y.name}’ 복사 (교사·과목)
            </option>
          ))}
        </select>
      </label>
      {source && (
        <label className="inline">
          <input type="checkbox" checked={withAssign} onChange={(e) => setWithAssign(e.target.checked)} /> 배정도 복사
        </label>
      )}
      <button
        type="button"
        className="btn btn-primary btn-small"
        disabled={!name.trim()}
        onClick={() => onCreate(source ? copyYear(source, name.trim(), withAssign) : emptyYear(name.trim()))}
      >
        만들기
      </button>
      <button type="button" className="btn btn-small" onClick={onCancel}>
        취소
      </button>
    </div>
  )
}

function Welcome({
  onSample,
  onEmpty,
  hasYears,
  settingsView,
}: {
  onSample: () => void
  onEmpty: () => void
  hasYears: boolean
  settingsView: ReactNode
}) {
  const [showImport, setShowImport] = useState(false)
  return (
    <main className="welcome">
      <div className="panel welcome-box">
        <h2>{hasYears ? '학년도를 선택하세요' : '처음 오셨군요'}</h2>
        <p>
          국어과 교사별 시수와 과목 배정을 계산합니다. 데이터는 서버 없이 이 브라우저에만 저장됩니다.
        </p>
        <div className="actions">
          <button type="button" className="btn btn-primary" onClick={onSample}>
            예시 데이터 불러오기 (교사 5명, 과목 8개)
          </button>
          <button type="button" className="btn" onClick={onEmpty}>
            빈 학년도로 시작
          </button>
          <button type="button" className="btn" onClick={() => setShowImport((v) => !v)}>
            백업 파일(JSON) 가져오기
          </button>
        </div>
      </div>
      {showImport && settingsView}
    </main>
  )
}
