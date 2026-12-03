import { useState } from 'react'
import { AssignGrid, ChangeLegend, ChangeList } from '../components/AssignGrid'
import { AdviceList } from '../components/common'
import type { Advice } from '../lib/advice'
import { fmt, pieceStatuses, type YearStats } from '../lib/calc'
import { setCell, setSplit, toggleLock } from '../lib/ops'
import type { CellChange } from '../lib/recommend'
import type { SchoolYear } from '../lib/types'

interface Props {
  year: SchoolYear
  stats: YearStats
  advice: Advice[]
  updateYear: (fn: (y: SchoolYear) => SchoolYear) => void
  /** 추천안을 적용한 뒤 바뀐 칸 (적용 전 대비) */
  changes?: Map<string, CellChange> | null
  changesLabel?: string | null
  onDismissChanges?: () => void
}

export function AssignView({ year, stats, advice, updateYear, changes, changesLabel, onDismissChanges }: Props) {
  const [showAdvice, setShowAdvice] = useState(false)
  const [showChangeList, setShowChangeList] = useState(false)
  const ps = pieceStatuses(year)
  const under = ps.reduce((a, p) => a + Math.max(0, p.remaining), 0)
  const over = ps.reduce((a, p) => a + Math.max(0, -p.remaining), 0)
  const lockedCount = year.assignments.filter((a) => a.locked).length

  if (!year.teachers.length || !year.subjects.length) {
    return (
      <section className="view">
        <p className="empty-box">
          먼저 <b>과목 설정</b>과 <b>교사</b> 탭에서 과목과 교사를 추가하세요.
        </p>
      </section>
    )
  }

  return (
    <section className="view tight">
      <div className="assign-status">
        {under === 0 && over === 0 ? (
          <span className="pill pill-ok">✓ 모든 학급 배정됨</span>
        ) : (
          <>
            {under > 0 && <span className="pill pill-under">미배정 {under}개반</span>}
            {over > 0 && <span className="pill pill-over">초과 {over}개반</span>}
          </>
        )}
        <span className="small">
          교사 1인 학기 평균 <b className="num">{fmt(stats.avgAverage)}</b>시수 · 목표 대비 최대 <b className="num">{fmt(stats.maxAbsAvgDiff)}</b>
        </span>
        <span className="muted small">↑↓ 키로 증감 · 자물쇠 = 추천 시 유지{lockedCount ? ` (${lockedCount}칸)` : ''}</span>
        <button type="button" className={`btn btn-small push-right ${advice.length ? 'btn-attn' : ''}`} onClick={() => setShowAdvice((v) => !v)} aria-expanded={showAdvice}>
          편차 안내 {advice.length ? `${advice.length}건 ` : ''}
          {showAdvice ? '▴' : '▾'}
        </button>
      </div>
      {changes && changes.size > 0 && (
        <div className="change-bar">
          <b>{changesLabel ?? '추천안 적용'}</b>
          <ChangeLegend count={changes.size} />
          <button type="button" className="btn btn-tiny" onClick={() => setShowChangeList((v) => !v)}>
            변경 내역 {showChangeList ? '접기' : '보기'}
          </button>
          <button type="button" className="btn btn-tiny push-right" onClick={onDismissChanges}>
            변경 표시 끄기
          </button>
          {showChangeList && (
            <div className="change-bar-list">
              <ChangeList year={year} changes={changes} />
            </div>
          )}
        </div>
      )}
      {showAdvice && (
        <div className="panel advice-panel">
          <AdviceList advice={advice} compact />
        </div>
      )}
      <AssignGrid
        year={year}
        stats={stats}
        editable
        changes={changes}
        onCell={(t, s, p, v) => updateYear((y) => setCell(y, t, s, p, v))}
        onLock={(t, s, p) => updateYear((y) => toggleLock(y, t, s, p))}
        onSplit={(s, split) => updateYear((y) => setSplit(y, s, split))}
      />
    </section>
  )
}
