import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AssignGrid } from '../components/AssignGrid'
import { buildAdvice } from '../lib/advice'
import { computeStats } from '../lib/calc'
import { setSplit } from '../lib/ops'
import { cellChanges, recommend } from '../lib/recommend'
import { sampleYear } from '../lib/sample'
import { analyzeSections } from '../lib/sections'
import { updateSubject } from '../lib/ops'
import { emptyData } from '../lib/storage'
import { DEFAULT_SETTINGS } from '../lib/types'
import { AssignView } from './AssignView'
import { RecommendView } from './RecommendView'
import { SectionsView } from './SectionsView'
import { SettingsView } from './SettingsView'
import { StatsView } from './StatsView'
import { SubjectsView } from './SubjectsView'
import { TeachersView } from './TeachersView'

// 화면이 예시 데이터로 오류 없이 그려지는지 확인하는 스모크 테스트
describe('화면 렌더링', () => {
  const year = setSplit(sampleYear(), 's1', [2, 2])
  const stats = computeStats(year, DEFAULT_SETTINGS)
  const advice = buildAdvice(year, DEFAULT_SETTINGS, stats)
  const noop = () => {}

  it('과목 설정: 학급당 학생수·편성 예시·상한 초과 표시', () => {
    const html = renderToStaticMarkup(<SubjectsView year={year} stats={stats} settings={DEFAULT_SETTINGS} updateYear={noop} />)
    expect(html).toContain('25명 2반 + 24명 7반')
    expect(html).toContain('상한 초과') // 독서 토론과 글쓰기 58명 2반 = 29명
  })

  it('배정: 분할 조각 행과 남은 학급수', () => {
    const html = renderToStaticMarkup(<AssignView year={year} stats={stats} advice={advice} updateYear={noop} />)
    expect(html).toContain('조각2')
    expect(html).toContain('남은 학급수 9')
    expect(html).toContain('학기 평균 시수')
  })

  it('교사·통계·추천·설정', () => {
    expect(renderToStaticMarkup(<TeachersView year={year} stats={stats} updateYear={noop} />)).toContain('김가람')
    expect(renderToStaticMarkup(<StatsView year={year} stats={stats} advice={advice} settings={DEFAULT_SETTINGS} />)).toContain('최대-최소 차이 (학기 평균)')
    expect(
      renderToStaticMarkup(<RecommendView year={year} settings={DEFAULT_SETTINGS} session={null} setSession={noop} onApply={noop} onUndo={null} undoLabel={null} />),
    ).toContain('추천 계산')
    expect(renderToStaticMarkup(<SectionsView year={year} settings={DEFAULT_SETTINGS} session={null} setSession={noop} updateYear={noop} />)).toContain('교사')
    expect(renderToStaticMarkup(<SettingsView data={{ ...emptyData(), years: [year], currentYearId: year.id }} setData={noop} updateSettings={noop} />)).toContain('JSON 내보내기')
  })

  it('추천 미리보기: 바뀐 칸 강조', () => {
    const res = recommend(sampleYear(), DEFAULT_SETTINGS, { restarts: 6 })
    const plan = res.plans[0]
    const changes = cellChanges(sampleYear(), plan.year)
    const html = renderToStaticMarkup(<AssignGrid year={plan.year} stats={computeStats(plan.year, DEFAULT_SETTINGS)} editable={false} changes={changes} />)
    expect(changes.size).toBeGreaterThan(0)
    expect(html).toMatch(/cell-(up|down)/)
  })

  it('분반 분석: 추천값으로 바꾸면 현재 분반이 바뀌고 바꾸기 버튼이 사라진다', () => {
    const base = sampleYear()
    const report = analyzeSections(base, DEFAULT_SETTINGS, 4)
    const lit = report.subjects.find((r) => r.subjectId === 's2')! // 문학: 현재 6 → 추천 7
    expect(lit.current).toBe(6)
    expect(lit.recommended).toBe(7)
    const session = { yearId: base.id, fp: 'old', res: report }
    const before = renderToStaticMarkup(<SectionsView year={base} settings={DEFAULT_SETTINGS} session={session} setSession={noop} updateYear={noop} />)
    expect(before).toContain('7개반으로 바꾸기')

    const changed = updateSubject(base, 's2', { classes: 7 })
    const after = renderToStaticMarkup(<SectionsView year={changed} settings={DEFAULT_SETTINGS} session={session} setSession={noop} updateYear={noop} />)
    expect(after).not.toContain('7개반으로 바꾸기')
    expect(after).toContain('현재 7개반')
    expect(after).toContain('추천값 7개반으로 바꿨습니다')
    expect(after).toContain('현재 7개반이 적정합니다')
  })
})
