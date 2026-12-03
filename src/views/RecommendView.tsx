import { useMemo, useState } from 'react'
import { AssignGrid, ChangeLegend, ChangeList } from '../components/AssignGrid'
import { Diff } from '../components/common'
import { computeStats, deviationLevel, fmt } from '../lib/calc'
import { cellChanges, type Plan, type PlanSummary, type RecommendResult } from '../lib/recommend'
import type { SchoolYear, Settings } from '../lib/types'
import { fingerprint } from '../state/fingerprint'
import { runRecommend } from '../state/runRecommend'

/** 추천 결과는 탭을 옮겨도 남도록 App에서 보관한다 */
export interface RecommendSession {
  yearId: string
  res: RecommendResult
  /** 계산할 때의 입력 지문 (바뀌면 결과가 낡은 것) */
  fp: string
  base: SchoolYear
  selected: number
  applied: number | null
}

interface Props {
  year: SchoolYear
  settings: Settings
  session: RecommendSession | null
  setSession: (s: RecommendSession | null) => void
  onApply: (plan: Plan) => void
  onUndo: (() => void) | null
  undoLabel: string | null
}

export function RecommendView({ year, settings, session, setSession, onApply, onUndo, undoLabel }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [fresh, setFresh] = useState(false)
  const fp = fingerprint(year, settings)
  const result = session && session.yearId === year.id ? session : null
  const stale = result != null && result.fp !== fp
  const selected = result?.selected ?? 0

  const lockedCount = year.assignments.filter((a) => a.locked).length
  const optCount = year.teachers.filter((t) => t.maxSubjects != null || t.excludedSubjectIds.length).length
  const hasCurrent = year.assignments.some((a) => !a.locked && a.classes > 0)

  const run = async () => {
    setBusy(true)
    setError(null)
    try {
      const res = await runRecommend(year, settings, { fresh })
      setSession({ yearId: year.id, res, fp, base: year, selected: 0, applied: null })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const plan = result?.res.plans[selected] ?? null
  const preview = useMemo(() => {
    if (!plan || !result) return null
    return { stats: computeStats(plan.year, settings), changes: cellChanges(result.base, plan.year) }
  }, [plan, result, settings])

  if (!year.teachers.length || !year.subjects.length) {
    return (
      <section className="view">
        <p className="empty-box">과목과 교사를 먼저 입력하세요.</p>
      </section>
    )
  }

  const adjustMode = result ? result.res.mode === 'adjust' : hasCurrent && !fresh

  return (
    <section className="view">
      <div className="panel">
        <div className="rec-head">
          <div>
            <h2>추천 배정 {adjustMode ? '· 현재 배정 조정' : '· 처음부터 배정'}</h2>
            <p className="muted small">
              {adjustMode
                ? '현재 배정을 출발점으로, 꼭 필요한 칸만 옮겨 개선합니다. '
                : '비어 있는 배정을 처음부터 채웁니다. '}
              잠긴 칸 {lockedCount}개는 그대로 두고, 교사 옵션(과목 수 상한·맡지 않을 과목){optCount ? ` ${optCount}명` : ' 없음'}을 지킵니다.
            </p>
            <p className="muted small">
              원칙: ① 모든 학급 배정 → ② 학기 평균 시수 목표 차이 줄이기(주의 기준 절반 이내면 충분) → ③ <b>다학년 지도 최소화</b> → ④ <b>다과목 최소화</b> → ⑤
              학기별 차이·분할 최소화.
              {adjustMode && (
                <>
                  {' '}
                  조정 모드에서는 <b>최소 조정안</b>(옮기는 학급 수를 ③·④보다 우선)과 <b>원칙 우선안</b>(③·④를 옮기는 학급 수보다 우선)을 함께 보여 드립니다.
                </>
              )}
            </p>
          </div>
          <div className="rec-actions">
            {hasCurrent && (
              <label className="inline small">
                <input type="checkbox" checked={fresh} onChange={(e) => setFresh(e.target.checked)} /> 현재 배정 무시하고 처음부터
              </label>
            )}
            {onUndo && (
              <button type="button" className="btn" onClick={onUndo}>
                ↶ 되돌리기{undoLabel ? ` (${undoLabel})` : ''}
              </button>
            )}
            <button type="button" className="btn btn-primary" onClick={run} disabled={busy}>
              {busy ? '계산 중…' : result ? '다시 계산' : '추천 계산'}
            </button>
          </div>
        </div>
        {error && <p className="error">{error}</p>}
        {stale && result?.applied != null && (
          <p className="notice ok">{result.applied + 1}안을 적용했습니다. 배정 탭에 바뀐 칸이 색으로 표시됩니다. 원래대로 돌리려면 ‘되돌리기’를 누르세요.</p>
        )}
        {stale && result?.applied == null && <p className="notice">배정이나 설정이 바뀌었습니다. 결과를 적용하려면 다시 계산하세요.</p>}
        {result?.res.splitNote && <p className="notice">{result.res.splitNote}</p>}
      </div>

      {result && (
        <>
          <div className="table-wrap">
            <table className="grid compare">
              <thead>
                <tr>
                  <th className="left">항목</th>
                  <th>현재</th>
                  {result.res.plans.map((p, i) => (
                    <th key={p.id} className={i === selected ? 'col-selected' : ''}>
                      <button type="button" className={`plan-tab ${i === selected ? 'on' : ''}`} onClick={() => setSession({ ...result, selected: i })}>
                        {i + 1}안 · {p.label}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <CompareRow label="미배정 학급" current={result.res.current} plans={result.res.plans} sel={selected} get={(s) => s.unassigned} />
                <CompareRow label="목표 대비 최대 차이 (학기 평균)" current={result.res.current} plans={result.res.plans} sel={selected} get={(s) => s.maxAbsAvgDiff} />
                <CompareRow label="학기 평균 시수 최대-최소" current={result.res.current} plans={result.res.plans} sel={selected} get={(s) => s.avgGap} />
                <CompareRow label="다학년 지도 교사 수" current={result.res.current} plans={result.res.plans} sel={selected} get={(s) => s.multiGradeTeachers} />
                <CompareRow label="담당 과목 수 합" current={result.res.current} plans={result.res.plans} sel={selected} get={(s) => s.totalSubjects} />
                <CompareRow label="분할 수" current={result.res.current} plans={result.res.plans} sel={selected} get={(s) => s.splitCount} />
                {result.res.mode === 'adjust' && (
                  <tr>
                    <td className="left">옮기는 학급 수</td>
                    <td className="num">—</td>
                    {result.res.plans.map((p, i) => (
                      <td key={p.id} className={`num ${i === selected ? 'col-selected' : ''}`}>
                        {p.movedClasses}
                        {p.splitChanges.length ? ' + 분할' : ''}
                      </td>
                    ))}
                  </tr>
                )}
                {result.res.current.perTeacher.map((ct, ti) => (
                  <tr key={ct.teacherId} className="teacher-row">
                    <td className="left">{ct.name}</td>
                    {[result.res.current, ...result.res.plans.map((p) => p.summary)].map((s, i) => {
                      const t = s.perTeacher[ti]
                      return (
                        <td key={i} className={i - 1 === selected ? 'col-selected' : ''}>
                          <span className="num">{fmt(t.avgHours)}</span> <Diff value={t.avgDiff} level={deviationLevel(t.avgDiff, settings)} />
                          <span className="muted small">
                            {' '}
                            · {t.subjectCount}과목 · {t.grades.length ? `${t.grades.join('·')}학년` : '—'}
                          </span>
                        </td>
                      )
                    })}
                  </tr>
                ))}
                <tr>
                  <td className="left">분할 제안</td>
                  <td className="muted small">—</td>
                  {result.res.plans.map((p, i) => (
                    <td key={p.id} className={`small left ${i === selected ? 'col-selected' : ''}`}>
                      {p.splitReason ?? <span className="muted">분할 없음</span>}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td />
                  <td />
                  {result.res.plans.map((p, i) => (
                    <td key={p.id} className={i === selected ? 'col-selected' : ''}>
                      <button
                        type="button"
                        className="btn btn-primary btn-small"
                        disabled={stale}
                        onClick={() => {
                          onApply(p)
                          setSession({ ...result, applied: i })
                        }}
                      >
                        이 안 적용
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted small">
            시수는 학기 평균((1학기+2학기)÷2) 기준입니다. 계산 시간 {result.res.elapsedMs}ms (별도 작업 스레드)
          </p>

          {plan && preview && (
            <div className="panel">
              <div className="panel-head">
                <h2>{selected + 1}안 미리보기</h2>
                <ChangeLegend count={preview.changes.size} />
              </div>
              <div className="change-box">
                <ChangeList year={plan.year} changes={preview.changes} />
              </div>
              <AssignGrid year={plan.year} stats={preview.stats} editable={false} changes={preview.changes} />
            </div>
          )}
        </>
      )}
    </section>
  )
}

function CompareRow({
  label,
  current,
  plans,
  sel,
  get,
}: {
  label: string
  current: PlanSummary
  plans: Plan[]
  sel: number
  get: (s: PlanSummary) => number
}) {
  const vals = plans.map((p) => get(p.summary))
  const best = Math.min(...vals)
  return (
    <tr>
      <td className="left">{label}</td>
      <td className="num">{fmt(get(current))}</td>
      {vals.map((v, i) => (
        <td key={i} className={`num ${i === sel ? 'col-selected' : ''} ${Math.abs(v - best) < 1e-6 ? 'best' : ''}`}>
          {fmt(v)}
        </td>
      ))}
    </tr>
  )
}
