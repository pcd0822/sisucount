import { useEffect, useState, type ReactNode } from 'react'
import type { Advice } from '../lib/advice'
import { fmt, fmtSigned, round1, type DeviationLevel, type YearStats } from '../lib/calc'

/** 과부족: 색 + 기호를 함께 표시 */
export function Diff({ value, level, weak }: { value: number; level?: DeviationLevel; weak?: boolean }) {
  const r = round1(value)
  const sign = r > 0 ? 'over' : r < 0 ? 'under' : 'zero'
  return <span className={`diff diff-${sign} ${level ? `lv-${level}` : ''} ${weak ? 'diff-weak' : ''}`}>{fmtSigned(value)}</span>
}

export function LevelBadge({ level }: { level: DeviationLevel }) {
  if (level === 'ok') return null
  return <span className={`badge badge-${level}`}>{level === 'warning' ? '▲ 경고' : '△ 주의'}</span>
}

/** 정수 입력. 입력 중에는 자유롭게, 값이 바뀌면 즉시 반영 */
export function IntInput({
  value,
  onChange,
  min = 0,
  max,
  className = '',
  ariaLabel,
  width,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  className?: string
  ariaLabel?: string
  width?: string
}) {
  const [text, setText] = useState(String(value))
  useEffect(() => {
    // 외부에서 값이 바뀌면 입력칸도 맞춘다
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText((t) => (Number(t) === value && t !== '' ? t : String(value)))
  }, [value])
  return (
    <input
      className={`num-input ${className}`}
      inputMode="numeric"
      aria-label={ariaLabel}
      style={width ? { width } : undefined}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const raw = e.target.value.replace(/[^0-9-]/g, '')
        setText(raw)
        if (raw === '' || raw === '-') return
        let v = parseInt(raw, 10)
        if (Number.isNaN(v)) return
        v = Math.max(min, max != null ? Math.min(max, v) : v)
        onChange(v)
      }}
      onBlur={() => {
        if (text === '' || text === '-') {
          onChange(Math.max(min, 0))
          setText(String(Math.max(min, 0)))
        } else setText(String(value))
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowUp') {
          e.preventDefault()
          onChange(max != null ? Math.min(max, value + 1) : value + 1)
        } else if (e.key === 'ArrowDown') {
          e.preventDefault()
          onChange(Math.max(min, value - 1))
        }
      }}
    />
  )
}

/** 소수 허용 입력 (조정값, 기준값) */
export function NumInput({ value, onChange, step = 1, ariaLabel, width = '4.2em' }: { value: number; onChange: (v: number) => void; step?: number; ariaLabel?: string; width?: string }) {
  const [text, setText] = useState(String(value))
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setText((t) => (Number(t) === value ? t : String(value)))
  }, [value])
  return (
    <input
      className="num-input"
      type="number"
      step={step}
      aria-label={ariaLabel}
      style={{ width }}
      value={text}
      onChange={(e) => {
        setText(e.target.value)
        const v = parseFloat(e.target.value)
        if (Number.isFinite(v)) onChange(v)
      }}
      onBlur={() => setText(String(value))}
    />
  )
}

export function Stepper({ value, onChange, min = 0, label }: { value: number; onChange: (v: number) => void; min?: number; label: string }) {
  return (
    <span className="stepper">
      <button type="button" className="step-btn" aria-label={`${label} 줄이기`} onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min}>
        −
      </button>
      <IntInput value={value} onChange={onChange} min={min} ariaLabel={label} width="2.6em" />
      <button type="button" className="step-btn" aria-label={`${label} 늘리기`} onClick={() => onChange(value + 1)}>
        +
      </button>
    </span>
  )
}

/** 두 번 눌러야 실행되는 위험 버튼 (브라우저 확인창 대신) */
export function ConfirmButton({ children, confirmText, onConfirm, className = '' }: { children: ReactNode; confirmText: string; onConfirm: () => void; className?: string }) {
  const [armed, setArmed] = useState(false)
  useEffect(() => {
    if (!armed) return
    const t = setTimeout(() => setArmed(false), 4000)
    return () => clearTimeout(t)
  }, [armed])
  return (
    <button
      type="button"
      className={`btn ${armed ? 'btn-danger' : ''} ${className}`}
      onClick={() => {
        if (armed) {
          setArmed(false)
          onConfirm()
        } else setArmed(true)
      }}
    >
      {armed ? confirmText : children}
    </button>
  )
}

/** 교사별 학년도 과부족 요약 띠 (과목 설정 화면 상단) */
export function TeacherDiffStrip({ stats }: { stats: YearStats }) {
  if (!stats.teachers.length) return <p className="muted">교사를 추가하면 교사별 과부족이 여기에 표시됩니다.</p>
  return (
    <div className="diff-strip" aria-label="교사별 학기 평균 시수 과부족">
      {stats.teachers.map((t) => (
        <div key={t.teacher.id} className={`strip-item lvbox-${t.level}`}>
          <span className="strip-name">{t.teacher.name}</span>
          <span className="num">
            {fmt(t.avgHours)}
            <span className="muted">/{fmt(t.avgTarget)}</span>
          </span>
          <Diff value={t.avgDiff} level={t.level} />
        </div>
      ))}
    </div>
  )
}

export function AdviceList({ advice, compact }: { advice: Advice[]; compact?: boolean }) {
  if (!advice.length) {
    return <p className="advice-ok">✓ 모든 교사의 학기 평균 시수가 목표와 주의 기준 안에 있습니다.</p>
  }
  return (
    <ul className={`advice-list ${compact ? 'compact' : ''}`}>
      {advice.map((a) => (
        <li key={a.teacherId} className={`advice advice-${a.level}`}>
          <LevelBadge level={a.level} />
          <span>{a.message}</span>
        </li>
      ))}
    </ul>
  )
}
