import { ConfirmButton, IntInput, NumInput } from '../components/common'
import { fmt, type YearStats } from '../lib/calc'
import { newTeacher, removeTeacher } from '../lib/ops'
import { SEMESTER_LABEL, type SchoolYear, type Teacher } from '../lib/types'

interface Props {
  year: SchoolYear
  stats: YearStats
  updateYear: (fn: (y: SchoolYear) => SchoolYear) => void
}

export function TeachersView({ year, stats, updateYear }: Props) {
  const patch = (id: string, p: Partial<Teacher>) =>
    updateYear((y) => ({ ...y, teachers: y.teachers.map((t) => (t.id === id ? { ...t, ...p } : t)) }))
  const statOf = new Map(stats.teachers.map((s) => [s.teacher.id, s]))
  const move = (idx: number, dir: -1 | 1) =>
    updateYear((y) => {
      const ts = [...y.teachers]
      const j = idx + dir
      if (j < 0 || j >= ts.length) return y
      ;[ts[idx], ts[j]] = [ts[j], ts[idx]]
      return { ...y, teachers: ts }
    })

  return (
    <section className="view">
      <p className="muted small help">
        기준 시수 조정값은 감면(−)·추가(+) 시수입니다. 조정값의 합만큼은 조정값이 0인 나머지 교사에게 고르게 재분배되어 목표 시수의 합은 항상 전체 시수와 같습니다.
        담당 과목 수 상한과 맡지 않을 과목은 <b>추천</b> 기능에서만 쓰입니다.
      </p>
      <div className="table-wrap">
        <table className="grid teachers">
          <thead>
            <tr>
              <th aria-label="순서" />
              <th className="left">이름</th>
              <th>1학기 조정</th>
              <th>2학기 조정</th>
              <th>목표 시수<br /><span className="muted small">1학기 / 2학기 / 학기 평균</span></th>
              <th>과목 수 상한</th>
              <th className="left">맡지 않을 과목</th>
              <th className="left">메모</th>
              <th aria-label="삭제" />
            </tr>
          </thead>
          <tbody>
            {year.teachers.map((t, i) => {
              const st = statOf.get(t.id)
              return (
                <tr key={t.id}>
                  <td className="order">
                    <button type="button" className="icon-btn" aria-label="위로" onClick={() => move(i, -1)} disabled={i === 0}>
                      ↑
                    </button>
                    <button type="button" className="icon-btn" aria-label="아래로" onClick={() => move(i, 1)} disabled={i === year.teachers.length - 1}>
                      ↓
                    </button>
                  </td>
                  <td className="left">
                    <input className="text-input" value={t.name} aria-label="이름" onChange={(e) => patch(t.id, { name: e.target.value })} />
                  </td>
                  <td>
                    <NumInput value={t.adjust[0]} step={1} ariaLabel="1학기 조정값" onChange={(v) => patch(t.id, { adjust: [v, t.adjust[1]] })} />
                  </td>
                  <td>
                    <NumInput value={t.adjust[1]} step={1} ariaLabel="2학기 조정값" onChange={(v) => patch(t.id, { adjust: [t.adjust[0], v] })} />
                  </td>
                  <td className="num">
                    {st ? (
                      <>
                        {fmt(st.target[0])} / {fmt(st.target[1])} / <b>{fmt(st.avgTarget)}</b>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td>
                    <label className="inline">
                      <input
                        type="checkbox"
                        checked={t.maxSubjects != null}
                        onChange={(e) => patch(t.id, { maxSubjects: e.target.checked ? 3 : null })}
                        aria-label="과목 수 상한 사용"
                      />
                      {t.maxSubjects != null ? (
                        <IntInput value={t.maxSubjects} min={1} width="2.6em" ariaLabel="과목 수 상한" onChange={(v) => patch(t.id, { maxSubjects: v })} />
                      ) : (
                        <span className="muted small">제한 없음</span>
                      )}
                    </label>
                  </td>
                  <td className="left">
                    <div className="chips">
                      {year.subjects.map((s) => {
                        const on = t.excludedSubjectIds.includes(s.id)
                        return (
                          <button
                            key={s.id}
                            type="button"
                            className={`chip ${on ? 'chip-on' : ''}`}
                            aria-pressed={on}
                            title={`${SEMESTER_LABEL[s.semester]} ${s.name}`}
                            onClick={() =>
                              patch(t.id, {
                                excludedSubjectIds: on ? t.excludedSubjectIds.filter((x) => x !== s.id) : [...t.excludedSubjectIds, s.id],
                              })
                            }
                          >
                            {on ? '✕ ' : ''}
                            {s.name}
                          </button>
                        )
                      })}
                    </div>
                  </td>
                  <td className="left">
                    <input className="text-input memo" value={t.memo} aria-label="메모" placeholder="부장, 담임 등" onChange={(e) => patch(t.id, { memo: e.target.value })} />
                  </td>
                  <td>
                    <ConfirmButton className="btn-small" confirmText="삭제 확인" onConfirm={() => updateYear((y) => removeTeacher(y, t.id))}>
                      삭제
                    </ConfirmButton>
                  </td>
                </tr>
              )
            })}
            {year.teachers.length === 0 && (
              <tr>
                <td colSpan={9} className="empty">
                  교사가 없습니다. 아래 버튼으로 추가하세요.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="actions">
        <button
          type="button"
          className="btn"
          onClick={() => updateYear((y) => ({ ...y, teachers: [...y.teachers, newTeacher(`교사${y.teachers.length + 1}`)] }))}
        >
          + 교사 추가
        </button>
      </div>
    </section>
  )
}
