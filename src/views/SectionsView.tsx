import { useState } from 'react'
import { fmt, semesterTotals } from '../lib/calc'
import { updateSubject } from '../lib/ops'
import { explainSection, type SectionReport } from '../lib/sections'
import { SEMESTER_LABEL, type SchoolYear, type Settings } from '../lib/types'
import { runSections } from '../state/runRecommend'
import { fingerprint } from '../state/fingerprint'

export interface SectionsSession {
  yearId: string
  fp: string
  res: SectionReport
}

interface Props {
  year: SchoolYear
  settings: Settings
  session: SectionsSession | null
  setSession: (s: SectionsSession | null) => void
  updateYear: (fn: (y: SchoolYear) => SchoolYear) => void
}

export function SectionsView({ year, settings, session, setSession, updateYear }: Props) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const fp = fingerprint(year, settings)
  const result = session && session.yearId === year.id ? session : null
  const stale = result != null && result.fp !== fp
  const T = year.teachers.length
  const totals = semesterTotals(year.subjects)
  const yearPerTeacher = T ? (totals[0] + totals[1]) / T : 0
  const grades = [...new Set(year.subjects.map((s) => s.grade))].sort((a, b) => a - b)

  // 현재 분반 수는 분석 당시 값이 아니라 지금 데이터에서 읽는다
  const liveSubject = new Map(year.subjects.map((s) => [s.id, s]))

  const run = async (target: SchoolYear = year) => {
    setBusy(true)
    setError(null)
    try {
      setSession({ yearId: target.id, fp: fingerprint(target, settings), res: await runSections(target, settings) })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  if (!T || !year.subjects.length) {
    return (
      <section className="view">
        <p className="empty-box">과목과 교사를 먼저 입력하세요.</p>
      </section>
    )
  }

  return (
    <section className="view">
      <div className="panel principles">
        <div className="panel-head">
          <h2>분반 수를 정하는 기준</h2>
          <span className="muted small">교사 {T}명 · 지금 교사 1인 학기 평균 {fmt(yearPerTeacher / 2)}시수</span>
        </div>
        <ol className="principle-list">
          <li>
            <b>시수 부담</b> — 분반 1개를 늘리면 그 과목 학점만큼 전체 시수가 늘고, 교사 1인 학기 평균은 <b>학점 ÷ {T}명 ÷ 2</b>만큼 늘어납니다
            (4학점이면 +{fmt(4 / T / 2)}, 3학점이면 +{fmt(3 / T / 2)}시수). 실제로는 그 시수를 한 교사가 통째로 맡게 되므로 체감 부담은 더 큽니다.
          </li>
          <li>
            <b>학급당 학생수</b> — 분반이 늘수록 학생수가 줄어 지도가 편해집니다. 적정 {settings.idealClassSize}명 이하는 부담 0, 상한 {settings.maxStudentsPerClass}명에
            가까울수록 부담이 커지고 상한을 넘으면 후보에서 제외합니다.
          </li>
          <li>
            <b>시수 균형</b> — 교사별 목표를 맞추려면 전체 시수를 학점 단위 조각으로 고르게 나눌 수 있어야 합니다. 4학점 과목만 있으면 교사 간 차이를 4시수(학기 평균 2)
            단위로만 조정할 수 있어, 3학점 과목이나 분할이 미세 조정 역할을 합니다. 분석표의 ‘균형’은 그 분반 수로 실제 추천을 돌렸을 때의 목표 대비 최대 차이입니다.
          </li>
          <li>
            <b>다학년 지도</b> — 한 학년의 국어 시수가 ‘교사 몇 명분’인지가 정수에 가까울수록 교사들이 한 학년 안에서 끝납니다. 예) 2.0명분이면 두 교사가 그 학년만,
            2.3명분이면 누군가는 다른 학년과 섞어서 맡아야 합니다.
          </li>
          <li>
            <b>종합 추천</b> — 상한 안의 후보 중 경고 수준의 불균형이 없는 것 가운데 <b>부담 점수</b>(학생수 부담 + 시수 부담)가 가장 낮은 분반 수를 고르고, 같으면 다학년
            지도 교사 수 → 균형 → 적은 분반 순으로 정합니다. 시수 부담은 교사 학기 평균이 적정 {settings.idealLoad}시수를 2시수 넘을 때 1로 계산합니다. 적정값은 설정 탭에서
            바꿀 수 있습니다.
          </li>
        </ol>
        <div className="grade-fit">
          {grades.map((g) => {
            const h = year.subjects.filter((s) => s.grade === g).reduce((a, s) => a + s.credits * s.classes, 0)
            const worth = yearPerTeacher ? h / yearPerTeacher : 0
            const frac = Math.abs(worth - Math.round(worth))
            return (
              <span key={g} className={`fit ${frac < 0.15 ? 'fit-good' : frac > 0.35 ? 'fit-bad' : ''}`}>
                {g}학년 {h}시수 = 교사 <b className="num">{worth.toFixed(2)}</b>명분
              </span>
            )
          })}
          <span className="muted small">정수에 가까울수록(초록) 다학년 지도를 줄이기 쉽습니다.</span>
        </div>
      </div>

      <div className="panel">
        <div className="rec-head">
          <div>
            <h2>과목별 분반 수 분석</h2>
            <p className="muted small">
              과목마다 분반 후보(상한을 지키는 최소 분반부터 +2까지, 현재 값 포함)로 바꿔 보고, 나머지는 그대로 둔 채 추천 배정을 실제로 돌려 비교합니다.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => void run()} disabled={busy}>
            {busy ? '분석 중…' : result ? '다시 분석' : '분석 실행'}
          </button>
        </div>
        {error && <p className="error">{error}</p>}
        {busy && result && <p className="notice ok">바뀐 분반 수를 반영해 다시 분석하고 있습니다…</p>}
        {stale && !busy && <p className="notice">과목·교사·설정이 바뀌었습니다. 최신 결과를 보려면 다시 분석하세요.</p>}
      </div>

      {result && result.res.combined.length > 0 && (
        <div className="panel">
          <div className="panel-head">
            <h2>여러 과목을 함께 바꾼다면</h2>
            <span className="muted small">
              위 과목별 결과는 한 과목씩 따로 계산한 것입니다. 함께 바꾸면 시수가 합쳐지므로, 상한 초과 해소를 먼저 하고 나머지는 ‘늘어나는 시수 대비 학생수 감소 효과’가 큰
              순서로 쌓아 보았습니다. 지금 교사 1인 학기 평균 {fmt(result.res.loadNow)}시수.
            </span>
          </div>
          <div className="table-wrap">
            <table className="grid sections">
              <thead>
                <tr>
                  <th>순서</th>
                  <th className="left">과목</th>
                  <th>분반</th>
                  <th>학급당 학생수</th>
                  <th>누적 교사 학기 평균</th>
                  <th className="left">판단</th>
                </tr>
              </thead>
              <tbody>
                {result.res.combined.map((c, i) => (
                  <tr key={c.subjectId} className={c.withinIdeal ? '' : 'row-out'}>
                    <td className="num">{i + 1}</td>
                    <td className="left">{c.name}</td>
                    <td className="num">
                      {c.from} → <b>{c.to}</b>
                    </td>
                    <td className="num">
                      {fmt(c.sizeBefore)} → {fmt(c.sizeAfter)}명
                    </td>
                    <td className={`num ${c.withinIdeal ? '' : 'warn-text'}`}>{fmt(c.loadAfter)}</td>
                    <td className="left small">
                      {liveSubject.get(c.subjectId)?.classes === c.to ? (
                        <span className="tag tag-done">✓ 반영됨</span>
                      ) : c.required ? (
                        <span className="tag tag-rec">필수(상한 초과 해소)</span>
                      ) : c.withinIdeal ? (
                        <span className="tag">적정 시수 안</span>
                      ) : (
                        <span className="warn-text">여기부터는 적정 {settings.idealLoad}시수 초과 — 학생수 이점과 시수 부담을 비교해 결정</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {result?.res.subjects.map((a) => {
        const subj = liveSubject.get(a.subjectId)
        if (!subj) return null
        const current = subj.classes
        const recOpt = a.options.find((o) => o.classes === a.recommended)
        const applied = a.recommended != null && a.recommended !== a.current && a.recommended === current
        const message = recOpt ? explainSection(subj, recOpt, a.options, settings) : a.message
        return (
        <div key={a.subjectId} className="panel section-card">
          <div className="panel-head">
            <h2>
              {SEMESTER_LABEL[a.semester]} {a.name}
            </h2>
            <span className="muted small">
              {a.grade}학년 · {a.credits}학점 · 수강 {a.enrollment}명 · 현재 {current}개반
            </span>
            {applied && <span className="tag tag-done push-right">✓ 추천값 {current}개반으로 바꿨습니다</span>}
            {a.recommended != null && a.recommended !== current && (
              <button
                type="button"
                className="btn btn-small push-right"
                disabled={busy}
                onClick={() => {
                  const next = updateSubject(year, a.subjectId, { classes: a.recommended! })
                  updateYear(() => next)
                  // 한 과목이 바뀌면 다른 과목의 균형·다학년 결과도 달라지므로 바로 다시 분석
                  void run(next)
                }}
              >
                {a.recommended}개반으로 바꾸기
              </button>
            )}
          </div>
          <p className="section-msg">{message}</p>
          <div className="table-wrap">
            <table className="grid sections">
              <thead>
                <tr>
                  <th>분반 수</th>
                  <th>학급당 학생수</th>
                  <th>과목 시수</th>
                  <th>교사 학기 평균</th>
                  <th>균형 (목표 대비 최대)</th>
                  <th>다학년 교사</th>
                  <th>과목 수 합</th>
                  <th>{a.grade}학년 = 교사 n명분</th>
                  <th>부담 점수</th>
                  <th className="left">평가</th>
                </tr>
              </thead>
              <tbody>
                {a.options.map((o) => (
                  <tr key={o.classes} className={`${o.tags.includes('종합 추천') ? 'row-rec' : ''} ${o.overCap ? 'row-out' : ''}`}>
                    <td className="num strong">
                      {o.classes}
                      {o.classes === current && <span className="tag">현재</span>}
                    </td>
                    <td className={`num ${o.overCap ? 'over-cap' : ''}`}>
                      {fmt(o.avgSize)}명 <span className="muted small">({o.sizeLabel})</span>
                    </td>
                    <td className="num">{o.subjectHours}</td>
                    <td className={`num ${o.avgLoad > settings.idealLoad ? 'warn-text' : ''}`}>{fmt(o.avgLoad)}</td>
                    <td className="num">{fmt(o.balance)}</td>
                    <td className="num">{o.multiGrade}</td>
                    <td className="num">{o.totalSubjects}</td>
                    <td className="num">{o.gradeTeachers.toFixed(2)}</td>
                    <td className="num" title={`학생수 부담 ${o.sizeBurden.toFixed(2)} + 시수 부담 ${o.loadBurden.toFixed(2)}`}>
                      {o.overCap ? '상한 초과' : o.burden.toFixed(2)}
                    </td>
                    <td className="left">
                      {o.tags.map((t) => (
                        <span key={t} className={`tag ${t === '종합 추천' ? 'tag-rec' : ''}`}>
                          {t}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )
      })}
    </section>
  )
}
