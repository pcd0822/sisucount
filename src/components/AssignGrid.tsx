import { Fragment, useState } from 'react'
import { cellKey, fmt, pieceStatuses, remainingLabel, splitOptions, type YearStats } from '../lib/calc'
import type { CellChange } from '../lib/recommend'
import { SEMESTER_LABEL, type Assignment, type SchoolYear } from '../lib/types'
import { Diff, IntInput } from './common'

interface Props {
  year: SchoolYear
  stats: YearStats
  /** 편집 가능 여부 (추천 미리보기에서는 false) */
  editable: boolean
  onCell?: (teacherId: string, subjectId: string, piece: number, classes: number) => void
  onLock?: (teacherId: string, subjectId: string, piece: number) => void
  onSplit?: (subjectId: string, split: number[]) => void
  /** 바뀐 칸(교사|과목|조각) → 전후 학급수. 늘어난 칸과 줄어든 칸을 다른 색으로 표시 */
  changes?: Map<string, CellChange> | null
}

export function LockIcon({ locked }: { locked: boolean }) {
  return (
    <svg width="10" height="11" viewBox="0 0 11 12" aria-hidden="true">
      <rect x="1" y="5" width="9" height="6.5" rx="1.3" fill="currentColor" />
      <path d={locked ? 'M3 5V3.6a2.5 2.5 0 0 1 5 0V5' : 'M3 5V3.6a2.5 2.5 0 0 1 4.9-.6'} fill="none" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  )
}

export function AssignGrid({ year, stats, editable, onCell, onLock, onSplit, changes }: Props) {
  const [splitOpen, setSplitOpen] = useState<string | null>(null)
  const cells = new Map<string, Assignment>()
  for (const a of year.assignments) cells.set(cellKey(a), a)
  const status = new Map(pieceStatuses(year).map((p) => [`${p.subjectId}#${p.piece}`, p]))
  const T = year.teachers.length
  const statOf = new Map(stats.teachers.map((t) => [t.teacher.id, t]))
  const COLS = T + 5

  return (
    <div className="table-wrap assign-wrap">
      <table className="grid assign">
        <thead>
          <tr>
            <th className="sticky-col col-sem">학기</th>
            <th className="sticky-col2 left col-subject">과목</th>
            <th className="col-narrow">학년</th>
            <th className="col-narrow">학급</th>
            <th className="col-narrow">학점</th>
            {year.teachers.map((t) => (
              <th key={t.id} className="col-teacher">
                {t.name}
              </th>
            ))}
            <th className="col-remain">남은 학급</th>
          </tr>
        </thead>
        <tbody>
          {([0, 1] as const).map((sem) => {
            const subjects = year.subjects.filter((s) => s.semester === sem)
            const rowCount =
              subjects.reduce((a, s) => a + s.split.length + (editable && splitOpen === s.id ? 1 : 0), 0) || 1
            let first = true
            const semCell = () => {
              if (!first) return null
              first = false
              return (
                <th rowSpan={rowCount} className="sticky-col col-sem sem-cell" scope="rowgroup">
                  <span>{SEMESTER_LABEL[sem]}</span>
                </th>
              )
            }
            if (!subjects.length) {
              return (
                <tr key={sem} className="sem-start">
                  {semCell()}
                  <td colSpan={COLS - 1} className="empty">
                    {SEMESTER_LABEL[sem]} 과목이 없습니다.
                  </td>
                </tr>
              )
            }
            return subjects.map((s, si) => {
              const isSplit = s.split.length > 1
              return (
                <Fragment key={s.id}>
                  {s.split.map((credits, k) => {
                    const r = status.get(`${s.id}#${k}`)?.remaining ?? s.classes
                    return (
                      <tr key={k} className={`${si === 0 && k === 0 ? 'sem-start' : ''} ${k > 0 ? 'subject-piece' : ''}`}>
                        {semCell()}
                        <th className="sticky-col2 left col-subject" scope="row">
                          <div className="subj-cell">
                            {k === 0 ? <span className="subj-name">{s.name}</span> : <span className="piece-label">└ 조각{k + 1}</span>}
                            {k === 0 && isSplit && <span className="piece-label">조각1</span>}
                            {k === 0 && editable && s.credits >= 2 && (
                              <button
                                type="button"
                                className={`btn btn-tiny ${splitOpen === s.id ? 'btn-active' : ''}`}
                                aria-expanded={splitOpen === s.id}
                                onClick={() => setSplitOpen(splitOpen === s.id ? null : s.id)}
                              >
                                {isSplit ? `분할 ${s.split.join('+')}` : '시수 분할'}
                              </button>
                            )}
                            {k === 0 && !editable && isSplit && <span className="tag">분할 {s.split.join('+')}</span>}
                          </div>
                        </th>
                        <td className="num col-narrow">{k === 0 ? s.grade : ''}</td>
                        <td className="num col-narrow">{s.classes}</td>
                        <td className="num col-narrow">{credits}</td>
                        {year.teachers.map((t) => {
                          const key = cellKey({ teacherId: t.id, subjectId: s.id, piece: k })
                          const a = cells.get(key)
                          const v = a?.classes ?? 0
                          const locked = a?.locked ?? false
                          const excluded = t.excludedSubjectIds.includes(s.id)
                          const ch = changes?.get(key)
                          const dir = ch ? (ch.after > ch.before ? 'up' : 'down') : null
                          const cls = ['cell', locked ? 'cell-locked' : '', excluded ? 'cell-excluded' : '', dir ? `cell-${dir}` : '', v > 0 ? 'cell-filled' : '']
                            .filter(Boolean)
                            .join(' ')
                          return (
                            <td
                              key={t.id}
                              className={cls}
                              title={[excluded ? `${t.name}: 맡지 않을 과목` : '', ch ? `변경: ${ch.before}반 → ${ch.after}반` : ''].filter(Boolean).join(' · ') || undefined}
                            >
                              <div className="cell-inner">
                                {ch && (
                                  <span className="was num" aria-label="이전 학급수">
                                    {ch.before}→
                                  </span>
                                )}
                                {editable ? (
                                  <>
                                    <IntInput
                                      value={v}
                                      width="2.2em"
                                      ariaLabel={`${t.name} ${s.name}${isSplit ? ` 조각${k + 1}` : ''} 학급수`}
                                      className={v === 0 ? 'zero' : ''}
                                      onChange={(nv) => onCell?.(t.id, s.id, k, nv)}
                                    />
                                    <button
                                      type="button"
                                      className={`lock-btn ${locked ? 'on' : ''}`}
                                      aria-pressed={locked}
                                      aria-label={locked ? '잠금 해제' : '잠금'}
                                      title={locked ? '잠김: 추천에서 그대로 유지합니다' : '잠그면 추천에서 이 칸을 바꾸지 않습니다'}
                                      onClick={() => onLock?.(t.id, s.id, k)}
                                    >
                                      <LockIcon locked={locked} />
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span className={`num ro-val ${v === 0 ? 'zero' : ''}`}>{v || '·'}</span>
                                    {locked && <LockIcon locked />}
                                  </>
                                )}
                              </div>
                            </td>
                          )
                        })}
                        <td className={`col-remain ${r > 0 ? 'remain-under' : r < 0 ? 'remain-over' : 'remain-ok'}`}>
                          {r === 0 ? <span className="ok-mark">✓</span> : remainingLabel(r)}
                        </td>
                      </tr>
                    )
                  })}
                  {editable && splitOpen === s.id && (
                    <tr className="split-row">
                      <td colSpan={COLS - 1}>
                        <div className="split-panel">
                          <span className="small">
                            <b>{s.name}</b>({s.credits}학점) 분할 방법 · 조각마다 {s.classes}개반이 모두 배정되어야 합니다.
                          </span>
                          <div className="split-options">
                            <button
                              type="button"
                              className={`btn btn-small ${!isSplit ? 'btn-active' : ''}`}
                              onClick={() => {
                                onSplit?.(s.id, [s.credits])
                                setSplitOpen(null)
                              }}
                            >
                              분할 안 함 ({s.credits})
                            </button>
                            {splitOptions(s.credits).map((opt) => {
                              const label = opt.join('+')
                              return (
                                <button
                                  key={label}
                                  type="button"
                                  className={`btn btn-small ${s.split.join('+') === label ? 'btn-active' : ''}`}
                                  onClick={() => {
                                    onSplit?.(s.id, opt)
                                    setSplitOpen(null)
                                  }}
                                >
                                  {label}
                                </button>
                              )
                            })}
                            <span className="muted small">조각 수가 줄면 없어진 조각의 배정은 지워집니다.</span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })
          })}
        </tbody>
        <tfoot>
          <tr>
            <th className="sticky-col left foot-label" colSpan={5}>
              1학기 / 2학기 시수
            </th>
            {year.teachers.map((t) => {
              const st = statOf.get(t.id)
              return (
                <td key={t.id} className="num">
                  {st ? `${fmt(st.hours[0])} / ${fmt(st.hours[1])}` : ''}
                </td>
              )
            })}
            <td />
          </tr>
          <tr>
            <th className="sticky-col left foot-label" colSpan={5}>
              학기 평균 시수 <span className="muted small">(목표)</span>
            </th>
            {year.teachers.map((t) => {
              const st = statOf.get(t.id)
              return (
                <td key={t.id} className="num">
                  {st ? (
                    <>
                      <b>{fmt(st.avgHours)}</b> <span className="muted small">({fmt(st.avgTarget)})</span>
                    </>
                  ) : null}
                </td>
              )
            })}
            <td />
          </tr>
          <tr className="foot-diff">
            <th className="sticky-col left foot-label" colSpan={5}>
              목표 대비
            </th>
            {year.teachers.map((t) => {
              const st = statOf.get(t.id)
              return <td key={t.id}>{st ? <Diff value={st.avgDiff} level={st.level} /> : null}</td>
            })}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

/** 바뀐 내역 목록 (과목별로 묶어서) */
export function ChangeList({ year, changes }: { year: SchoolYear; changes: Map<string, CellChange> }) {
  const subj = new Map(year.subjects.map((s) => [s.id, s]))
  const teacher = new Map(year.teachers.map((t) => [t.id, t.name]))
  const groups = new Map<string, { label: string; items: { name: string; ch: CellChange }[] }>()
  for (const [key, ch] of changes) {
    const [tid, sid, piece] = key.split('|')
    const s = subj.get(sid)
    if (!s) continue
    const gk = `${sid}#${piece}`
    const label = `${SEMESTER_LABEL[s.semester]} ${s.name}${s.split.length > 1 ? ` 조각${Number(piece) + 1}` : ''}`
    if (!groups.has(gk)) groups.set(gk, { label, items: [] })
    groups.get(gk)!.items.push({ name: teacher.get(tid) ?? '?', ch })
  }
  if (!groups.size) return <p className="muted small">바뀐 칸이 없습니다.</p>
  return (
    <ul className="change-list">
      {[...groups.values()].map((g) => (
        <li key={g.label}>
          <b>{g.label}</b>{' '}
          {g.items.map((it, i) => (
            <span key={i} className={`chg ${it.ch.after > it.ch.before ? 'chg-up' : 'chg-down'}`}>
              {it.name} {it.ch.before}→{it.ch.after}
              {it.ch.after > it.ch.before ? ' ▲' : ' ▼'}
            </span>
          ))}
        </li>
      ))}
    </ul>
  )
}

export function ChangeLegend({ count }: { count: number }) {
  return (
    <span className="change-legend small">
      <span className="chg chg-up">▲ 늘어난 칸</span>
      <span className="chg chg-down">▼ 줄어든 칸</span>
      <span className="muted">변경 {count}칸 · 칸 안의 ‘이전→’ 숫자는 바뀌기 전 학급수</span>
    </span>
  )
}
