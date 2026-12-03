import { ConfirmButton, IntInput, Stepper, TeacherDiffStrip } from '../components/common'
import { classSize, fmt, subjectTotalHours, type YearStats } from '../lib/calc'
import { newSubject, removeSubject, updateSubject } from '../lib/ops'
import { SEMESTER_LABEL, type SchoolYear, type Settings, type Subject } from '../lib/types'

interface Props {
  year: SchoolYear
  stats: YearStats
  settings: Settings
  updateYear: (fn: (y: SchoolYear) => SchoolYear) => void
}

export function SubjectsView({ year, stats, settings, updateYear }: Props) {
  const patch = (id: string, p: Partial<Omit<Subject, 'id' | 'split'>>) => updateYear((y) => updateSubject(y, id, p))
  const ordered = [...year.subjects].sort((a, b) => a.semester - b.semester)

  return (
    <section className="view">
      <div className="summary-row">
        <Kpi label="1학기 총 시수" value={fmt(stats.totals[0])} sub={`교사 1인 ${fmt(stats.averages[0])}`} />
        <Kpi label="2학기 총 시수" value={fmt(stats.totals[1])} sub={`교사 1인 ${fmt(stats.averages[1])}`} />
        <Kpi label="교사 1인 학기 평균 시수" value={fmt(stats.avgAverage)} sub={`1·2학기 합 ${fmt(stats.yearAverage)} ÷ 2 (교사 ${year.teachers.length}명)`} />
      </div>
      <p className="muted small help">
        평균 시수는 <b>1학기와 2학기 시수의 합</b>으로 계산해 균형을 맞추고, 보기 쉽게 <b>학기 평균</b>(합 ÷ 2)으로 표시합니다. 예) 1학기 18 + 2학기 14 = 32 → 학기 평균
        16시수.
      </p>
      <div className="panel">
        <div className="panel-head">
          <h2>교사별 학기 평균 시수 과부족</h2>
          <span className="muted small">학기 평균 시수 / 목표 · 학급수를 바꾸면 즉시 갱신됩니다</span>
        </div>
        <TeacherDiffStrip stats={stats} />
      </div>

      <div className="table-wrap">
        <table className="grid subjects">
          <thead>
            <tr>
              <th className="left">과목명</th>
              <th>학기</th>
              <th>학년</th>
              <th>학점</th>
              <th>수강 인원</th>
              <th>학급수</th>
              <th>학급당 학생수</th>
              <th>총 시수</th>
              <th aria-label="삭제" />
            </tr>
          </thead>
          <tbody>
            {ordered.map((s) => {
              const cs = classSize(s.enrollment, s.classes)
              const over = cs != null && cs.max > settings.maxStudentsPerClass
              return (
                <tr key={s.id}>
                  <td className="left">
                    <input className="text-input" value={s.name} aria-label="과목명" onChange={(e) => patch(s.id, { name: e.target.value })} />
                    {s.split.length > 1 && <span className="tag">분할 {s.split.join('+')}</span>}
                  </td>
                  <td>
                    <select value={s.semester} aria-label="학기" onChange={(e) => patch(s.id, { semester: Number(e.target.value) as 0 | 1 })}>
                      <option value={0}>{SEMESTER_LABEL[0]}</option>
                      <option value={1}>{SEMESTER_LABEL[1]}</option>
                    </select>
                  </td>
                  <td>
                    <select value={s.grade} aria-label="학년" onChange={(e) => patch(s.id, { grade: Number(e.target.value) })}>
                      {[1, 2, 3].map((g) => (
                        <option key={g} value={g}>
                          {g}학년
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <IntInput value={s.credits} min={1} max={10} ariaLabel="학점" width="3em" onChange={(v) => patch(s.id, { credits: v })} />
                  </td>
                  <td>
                    <IntInput value={s.enrollment} ariaLabel="수강 인원" width="4em" onChange={(v) => patch(s.id, { enrollment: v })} />
                  </td>
                  <td>
                    <Stepper value={s.classes} label={`${s.name} 학급수`} onChange={(v) => patch(s.id, { classes: v })} />
                  </td>
                  <td className={`class-size ${over ? 'over-cap' : ''}`} title={over ? `상한 ${settings.maxStudentsPerClass}명 초과` : undefined}>
                    {cs ? (
                      <>
                        <span className="num strong">{cs.average.toFixed(1)}명</span>
                        {over && <span className="cap-flag">상한 초과</span>}
                        <span className="muted small block">{cs.label}</span>
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="num strong">{subjectTotalHours(s)}</td>
                  <td>
                    <ConfirmButton className="btn-small" confirmText="삭제 확인" onConfirm={() => updateYear((y) => removeSubject(y, s.id))}>
                      삭제
                    </ConfirmButton>
                  </td>
                </tr>
              )
            })}
            {ordered.length === 0 && (
              <tr>
                <td colSpan={9} className="empty">
                  과목이 없습니다. 아래 버튼으로 추가하세요.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <button type="button" className="btn" onClick={() => updateYear((y) => ({ ...y, subjects: [...y.subjects, newSubject({ semester: 0 })] }))}>
          + 1학기 과목
        </button>
        <button type="button" className="btn" onClick={() => updateYear((y) => ({ ...y, subjects: [...y.subjects, newSubject({ semester: 1 })] }))}>
          + 2학기 과목
        </button>
        <span className="muted small">학급당 학생수 상한 {settings.maxStudentsPerClass}명 (설정에서 변경)</span>
      </div>
    </section>
  )
}

export function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="kpi">
      <div className="kpi-label">{label}</div>
      <div className="kpi-value num">{value}</div>
      {sub && <div className="kpi-sub num">{sub}</div>}
    </div>
  )
}
