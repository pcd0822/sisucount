import { useState } from 'react'
import { fmt, fmtSigned, type TeacherStat } from '../lib/calc'

/**
 * 교사별 시수 막대 그래프.
 * mode="year": 학기 평균 시수((1학기+2학기)÷2) 막대 + 목표선
 * mode="semester": 학기별 묶음 막대 + 학기 목표선
 */
export function HoursChart({ teachers, mode }: { teachers: TeacherStat[]; mode: 'year' | 'semester' }) {
  const [hover, setHover] = useState<number | null>(null)
  const W = 640
  const H = 230
  const m = { top: 14, right: 12, bottom: 34, left: 34 }
  const iw = W - m.left - m.right
  const ih = H - m.top - m.bottom
  const maxVal =
    mode === 'year'
      ? Math.max(1, ...teachers.map((t) => Math.max(t.avgHours, t.avgTarget)))
      : Math.max(1, ...teachers.flatMap((t) => [t.hours[0], t.hours[1], t.target[0], t.target[1]]))
  const step = niceStep(maxVal)
  const top = Math.ceil(maxVal / step) * step
  const y = (v: number) => m.top + ih - (v / top) * ih
  const n = Math.max(1, teachers.length)
  const band = iw / n
  const barW = Math.min(mode === 'year' ? 34 : 18, band * (mode === 'year' ? 0.5 : 0.3))
  const ticks: number[] = []
  for (let v = 0; v <= top + 1e-9; v += step) ticks.push(v)

  const tip = hover != null ? teachers[hover] : null

  return (
    <div className="chart">
      <div className="chart-legend">
        {mode === 'year' ? (
          <span className="lg">
            <i className="sw sw-avg" />
            학기 평균 시수
          </span>
        ) : (
          <>
            <span className="lg">
              <i className="sw sw-s1" />
              1학기
            </span>
            <span className="lg">
              <i className="sw sw-s2" />
              2학기
            </span>
          </>
        )}
        <span className="lg">
          <i className="sw-line" />
          목표
        </span>
      </div>
      <div className="chart-box">
        <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={mode === 'year' ? '교사별 학기 평균 시수' : '교사별 학기 시수'}>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={m.left} x2={W - m.right} y1={y(v)} y2={y(v)} className={v === 0 ? 'axis' : 'gridline'} />
              <text x={m.left - 6} y={y(v) + 3.5} className="tick" textAnchor="end">
                {v}
              </text>
            </g>
          ))}
          {teachers.map((t, i) => {
            const cx = m.left + band * i + band / 2
            const active = hover === i
            return (
              <g key={t.teacher.id} className={hover != null && !active ? 'dim' : ''}>
                {/* 넓은 투명 히트 영역 */}
                <rect
                  x={m.left + band * i}
                  y={m.top}
                  width={band}
                  height={ih}
                  fill="transparent"
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  tabIndex={0}
                  aria-label={`${t.teacher.name} 학기 평균 ${fmt(t.avgHours)}시수, 목표 대비 ${fmtSigned(t.avgDiff)}`}
                />
                {mode === 'year' ? (
                  <>
                    <Bar x={cx - barW / 2} w={barW} y0={y(0)} y1={y(t.avgHours)} cls="avg" roundTop />
                    <line x1={cx - barW / 2 - 7} x2={cx + barW / 2 + 7} y1={y(t.avgTarget)} y2={y(t.avgTarget)} className="target" />
                    <text x={cx} y={Math.min(y(t.avgHours), y(t.avgTarget)) - 5} textAnchor="middle" className="val">
                      {fmt(t.avgHours)}
                    </text>
                  </>
                ) : (
                  ([0, 1] as const).map((s) => {
                    const x = cx + (s === 0 ? -barW - 1 : 1)
                    return (
                      <g key={s}>
                        <Bar x={x} w={barW} y0={y(0)} y1={y(t.hours[s])} cls={s === 0 ? 's1' : 's2'} roundTop />
                        <line x1={x - 3} x2={x + barW + 3} y1={y(t.target[s])} y2={y(t.target[s])} className="target" />
                      </g>
                    )
                  })
                )}
                <text x={cx} y={H - m.bottom + 16} textAnchor="middle" className="xlabel">
                  {t.teacher.name}
                </text>
              </g>
            )
          })}
        </svg>
        {tip && hover != null && (
          <div className="chart-tip" style={{ left: `${((m.left + band * hover + band / 2) / W) * 100}%` }}>
            <b>{tip.teacher.name}</b>
            <div className="num">
              1학기 {fmt(tip.hours[0])} <span className="muted">(목표 {fmt(tip.target[0])})</span>
            </div>
            <div className="num">
              2학기 {fmt(tip.hours[1])} <span className="muted">(목표 {fmt(tip.target[1])})</span>
            </div>
            <div className="num">
              학기 평균 {fmt(tip.avgHours)} / 목표 {fmt(tip.avgTarget)} · {fmtSigned(tip.avgDiff)}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Bar({ x, w, y0, y1, cls, roundTop }: { x: number; w: number; y0: number; y1: number; cls: string; roundTop: boolean }) {
  const h = Math.max(0, y0 - y1)
  if (h <= 0) return null
  const r = roundTop ? Math.min(4, h, w / 2) : 0
  // 위쪽 모서리만 둥글게 (기준선 쪽은 각지게)
  const d = `M${x},${y0} V${y1 + r} Q${x},${y1} ${x + r},${y1} H${x + w - r} Q${x + w},${y1} ${x + w},${y1 + r} V${y0} Z`
  return <path d={d} className={`bar bar-${cls}`} />
}

function niceStep(max: number): number {
  const raw = max / 5
  const mag = Math.pow(10, Math.floor(Math.log10(raw)))
  const n = raw / mag
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * mag
}
