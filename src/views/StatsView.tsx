import { AdviceList, Diff, LevelBadge } from '../components/common'
import { HoursChart } from '../components/HoursChart'
import type { Advice } from '../lib/advice'
import { fmt, type YearStats } from '../lib/calc'
import { SEMESTER_LABEL, type SchoolYear, type Settings } from '../lib/types'
import { Kpi } from './SubjectsView'

interface Props {
  year: SchoolYear
  stats: YearStats
  advice: Advice[]
  settings: Settings
}

export function StatsView({ year, stats, advice, settings }: Props) {
  const subjects = new Map(year.subjects.map((s) => [s.id, s]))
  if (!year.teachers.length) {
    return (
      <section className="view">
        <p className="empty-box">교사를 추가하면 통계가 표시됩니다.</p>
      </section>
    )
  }
  return (
    <section className="view">
      <div className="summary-row">
        <Kpi label="1학기 평균" value={fmt(stats.averages[0])} sub={`최대-최소 ${fmt(stats.semesterGaps[0])}`} />
        <Kpi label="2학기 평균" value={fmt(stats.averages[1])} sub={`최대-최소 ${fmt(stats.semesterGaps[1])}`} />
        <Kpi label="학기 평균 시수" value={fmt(stats.avgAverage)} sub={`(1학기+2학기) ÷ 2 · 합 ${fmt(stats.yearAverage)}`} />
        <Kpi label="최대-최소 차이 (학기 평균)" value={fmt(stats.avgGap)} sub={`목표 대비 최대 ${fmt(stats.maxAbsAvgDiff)}`} />
      </div>

      <div className="panel">
        <div className="panel-head">
          <h2>편차 안내</h2>
          <span className="muted small">
            학기 평균 시수가 목표와 {settings.cautionThreshold}시수 이상 차이 나면 주의 · {settings.warningThreshold}시수 이상 경고 (1·2학기 합 기준으로 계산)
          </span>
        </div>
        <AdviceList advice={advice} />
      </div>

      <div className="chart-grid">
        <div className="panel">
          <div className="panel-head">
            <h2>교사별 학기 평균 시수</h2>
          </div>
          <HoursChart teachers={stats.teachers} mode="year" />
        </div>
        <div className="panel">
          <div className="panel-head">
            <h2>교사별 학기 시수</h2>
            <span className="muted small">참고용</span>
          </div>
          <HoursChart teachers={stats.teachers} mode="semester" />
        </div>
      </div>

      <div className="table-wrap">
        <table className="grid stats">
          <thead>
            <tr>
              <th className="left">교사</th>
              <th>1학기<br /><span className="muted small">시수 (목표 차이)</span></th>
              <th>2학기<br /><span className="muted small">시수 (목표 차이)</span></th>
              <th>학기 평균 시수</th>
              <th>목표</th>
              <th>목표 대비</th>
              <th>담당 학년</th>
              <th>과목 수</th>
              <th className="left">담당 과목</th>
            </tr>
          </thead>
          <tbody>
            {stats.teachers.map((t) => (
              <tr key={t.teacher.id}>
                <td className="left">
                  <b>{t.teacher.name}</b>
                  {t.teacher.memo && <span className="muted small"> · {t.teacher.memo}</span>}
                </td>
                {([0, 1] as const).map((s) => (
                  <td key={s} className="num">
                    {fmt(t.hours[s])} <Diff value={t.diff[s]} weak />
                  </td>
                ))}
                <td className="num strong">{fmt(t.avgHours)}</td>
                <td className="num">{fmt(t.avgTarget)}</td>
                <td>
                  <Diff value={t.avgDiff} level={t.level} /> <LevelBadge level={t.level} />
                </td>
                <td className={`num ${t.grades.length > 1 ? 'warn-text' : ''}`}>{t.grades.length ? `${t.grades.join('·')}학년` : '—'}</td>
                <td className="num">{t.subjectIds.length}</td>
                <td className="left small">
                  {t.subjectIds
                    .map((id) => subjects.get(id))
                    .filter((s) => !!s)
                    .map((s) => {
                      const cls = year.assignments
                        .filter((a) => a.teacherId === t.teacher.id && a.subjectId === s!.id && a.classes > 0)
                        .map((a) => (s!.split.length > 1 ? `조각${a.piece + 1} ${a.classes}반` : `${a.classes}반`))
                        .join(', ')
                      return `${SEMESTER_LABEL[s!.semester][0]}·${s!.name}(${cls})`
                    })
                    .join(' / ') || <span className="muted">—</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}
