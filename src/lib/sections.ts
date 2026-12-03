import { classSize, fmt, semesterTotals } from './calc'
import { recommend } from './recommend'
import type { SchoolYear, Settings, Subject } from './types'

/* ------------------------------------------------------------------ *
 * 분반 수 분석
 * 과목 하나의 학급수(분반 수)만 바꾸고 나머지는 그대로 둔 채,
 * 후보마다 추천 로직(처음부터 배정)을 실제로 돌려 다음을 비교한다.
 *  - 학급당 학생수 (평균·최대, 상한 충족)
 *  - 교사 1인 학기 평균 시수 (시수 부담)
 *  - 추천 배정의 균형 (학기 평균 목표 대비 최대 차이)
 *  - 다학년 지도 교사 수, 담당 과목 수 합
 *  - 해당 학년 시수가 '교사 몇 명분'인지 (정수에 가까울수록 한 학년 안에서 끝내기 쉬움)
 * 종합 추천: 상한을 넘지 않는 후보 중 [경고 수준 불균형 없음 → 부담 점수 → 다학년 교사 수 → 균형 → 적은 분반]
 * 부담 점수 = 학생수 부담 + 시수 부담
 *   학생수 부담 = (평균 학생수 − 적정 학생수)⁺ ÷ (상한 − 적정 학생수)   … 적정이면 0, 상한이면 1
 *   시수 부담   = (교사 학기 평균 시수 − 적정 시수)⁺ ÷ 2                … 적정보다 2시수 많으면 1
 * ------------------------------------------------------------------ */

export interface SectionOption {
  classes: number
  isCurrent: boolean
  avgSize: number
  maxSize: number
  sizeLabel: string
  overCap: boolean
  subjectHours: number
  /** 교사 1인 학기 평균 시수 */
  avgLoad: number
  /** 추천 배정의 학기 평균 목표 대비 최대 차이 */
  balance: number
  multiGrade: number
  totalSubjects: number
  /** 이 과목 학년의 학년도 시수 ÷ 교사 1인 학년도 평균 */
  gradeTeachers: number
  sizeBurden: number
  loadBurden: number
  burden: number
  tags: string[]
}

export interface SectionAnalysis {
  subjectId: string
  name: string
  grade: number
  semester: number
  enrollment: number
  credits: number
  current: number
  recommended: number | null
  options: SectionOption[]
  message: string
}

export function candidateCounts(subject: Subject, settings: Settings): number[] {
  const min = Math.max(1, Math.ceil(subject.enrollment / Math.max(1, settings.maxStudentsPerClass)))
  const set = new Set([min, min + 1, min + 2, subject.classes].filter((c) => c >= 1))
  return [...set].sort((a, b) => a - b)
}

/** 여러 과목의 분반 수를 함께 바꿀 때의 단계 (효율 좋은 순) */
export interface CombinedStep {
  subjectId: string
  name: string
  from: number
  to: number
  sizeBefore: number
  sizeAfter: number
  /** 이 단계까지 모두 반영했을 때 교사 1인 학기 평균 시수 */
  loadAfter: number
  withinIdeal: boolean
  /** 상한 초과 해소처럼 반드시 필요한 변경 */
  required: boolean
}

export interface SectionReport {
  subjects: SectionAnalysis[]
  /** 지금 교사 1인 학기 평균 시수 */
  loadNow: number
  combined: CombinedStep[]
}

export function analyzeSections(year: SchoolYear, settings: Settings, restarts = 8): SectionReport {
  const T = year.teachers.length
  const empty: SectionReport = { subjects: [], loadNow: 0, combined: [] }
  if (!T) return empty
  const result: SectionAnalysis[] = []
  for (const subject of year.subjects) {
    if (subject.enrollment <= 0) continue
    const options: SectionOption[] = candidateCounts(subject, settings).map((c) => {
      const variant: SchoolYear = {
        ...year,
        subjects: year.subjects.map((s) => (s.id === subject.id ? { ...s, classes: c } : s)),
        assignments: year.assignments.filter((a) => a.locked && a.subjectId !== subject.id),
      }
      const res = recommend(variant, settings, { fresh: true, restarts, allowSplit: false })
      const sum = res.plans[0]?.summary ?? res.current
      const cs = classSize(subject.enrollment, c)!
      const totals = semesterTotals(variant.subjects)
      const yearPerTeacher = (totals[0] + totals[1]) / T
      const gradeHours = variant.subjects.filter((s) => s.grade === subject.grade).reduce((a, s) => a + s.credits * s.classes, 0)
      const avgLoad = yearPerTeacher / 2
      const sizeBurden = Math.max(0, cs.average - settings.idealClassSize) / Math.max(1, settings.maxStudentsPerClass - settings.idealClassSize)
      const loadBurden = Math.max(0, avgLoad - settings.idealLoad) / 2
      return {
        classes: c,
        isCurrent: c === subject.classes,
        avgSize: cs.average,
        maxSize: cs.max,
        sizeLabel: cs.label,
        overCap: cs.max > settings.maxStudentsPerClass,
        subjectHours: subject.credits * c,
        avgLoad,
        balance: sum.maxAbsAvgDiff,
        multiGrade: sum.multiGradeTeachers,
        totalSubjects: sum.totalSubjects,
        gradeTeachers: yearPerTeacher > 0 ? gradeHours / yearPerTeacher : 0,
        sizeBurden,
        loadBurden,
        burden: sizeBurden + loadBurden,
        tags: [],
      }
    })

    const feasible = options.filter((o) => !o.overCap)
    const pool = feasible.length ? feasible : options
    const best = <K extends keyof SectionOption>(key: K, dir: 1 | -1) => {
      const vals = pool.map((o) => o[key] as number)
      const target = dir === 1 ? Math.min(...vals) : Math.max(...vals)
      return pool.filter((o) => Math.abs((o[key] as number) - target) < 1e-6)
    }
    for (const o of best('balance', 1)) o.tags.push('균형 최적')
    for (const o of best('multiGrade', 1)) o.tags.push('다학년 최소')
    for (const o of best('avgSize', 1)) o.tags.push('학생수 최소')
    for (const o of best('avgLoad', 1)) o.tags.push('시수 최소')

    const rank = (o: SectionOption) => [o.overCap ? 1 : 0, o.balance >= settings.warningThreshold - 1e-9 ? 1 : 0, Math.round(o.burden * 100) / 100, o.multiGrade, o.balance, o.classes]
    const sorted = [...options].sort((a, b) => {
      const ra = rank(a)
      const rb = rank(b)
      for (let i = 0; i < ra.length; i++) if (Math.abs(ra[i] - rb[i]) > 1e-9) return ra[i] - rb[i]
      return 0
    })
    const rec = sorted[0] ?? null
    if (rec) rec.tags.unshift('종합 추천')

    result.push({
      subjectId: subject.id,
      name: subject.name,
      grade: subject.grade,
      semester: subject.semester,
      enrollment: subject.enrollment,
      credits: subject.credits,
      current: subject.classes,
      recommended: rec?.classes ?? null,
      options,
      message: rec ? explainSection(subject, rec, options, settings) : '',
    })
  }

  // 과목별 추천을 한꺼번에 반영하면 시수 부담이 합쳐진다.
  // 상한 초과 해소를 먼저, 나머지는 '늘어나는 시수 1시간당 줄어드는 학생수 부담'이 큰 순서로 쌓아 본다.
  const totals = semesterTotals(year.subjects)
  const loadNow = (totals[0] + totals[1]) / T / 2
  const subjectById = new Map(year.subjects.map((s) => [s.id, s]))
  const changes = result
    .filter((a) => a.recommended != null && a.recommended !== a.current)
    .map((a) => {
      const s = subjectById.get(a.subjectId)!
      const from = a.options.find((o) => o.classes === a.current)!
      const to = a.options.find((o) => o.classes === a.recommended)!
      const dHours = (to.classes - from.classes) * s.credits
      return { a, s, from, to, dHours, required: from.overCap, gain: dHours > 0 ? (from.sizeBurden - to.sizeBurden) / dHours : Infinity }
    })
    .sort((x, y) => Number(y.required) - Number(x.required) || y.gain - x.gain)
  let load = loadNow
  const combined: CombinedStep[] = changes.map((c) => {
    load += c.dHours / T / 2
    return {
      subjectId: c.a.subjectId,
      name: c.a.name,
      from: c.from.classes,
      to: c.to.classes,
      sizeBefore: c.from.avgSize,
      sizeAfter: c.to.avgSize,
      loadAfter: load,
      withinIdeal: load <= settings.idealLoad + 1e-9,
      required: c.required,
    }
  })
  return { subjects: result, loadNow, combined }
}

/** 분석 결과 설명. 화면에서는 현재 분반이 바뀌어도 맞도록 현재 과목 값으로 다시 만든다 */
export function explainSection(subject: Subject, rec: SectionOption, options: SectionOption[], settings: Settings): string {
  const parts: string[] = []
  const head =
    rec.classes === subject.classes
      ? `현재 ${rec.classes}개반이 적정합니다`
      : `${rec.classes}개반을 권합니다(현재 ${subject.classes}개반)`
  parts.push(`${head}: 학급당 ${fmt(rec.avgSize)}명, 교사 학기 평균 ${fmt(rec.avgLoad)}시수.`)
  const fewer = options.filter((o) => o.classes < rec.classes).at(-1)
  const more = options.find((o) => o.classes > rec.classes)
  if (fewer) {
    parts.push(
      fewer.overCap
        ? `${fewer.classes}개반은 최대 ${fewer.maxSize}명으로 상한(${settings.maxStudentsPerClass}명)을 넘습니다.`
        : `${fewer.classes}개반이면 시수는 ${fmt(rec.avgLoad - fewer.avgLoad)}시수 줄지만 학급당 ${fmt(fewer.avgSize)}명${fewer.avgSize > settings.idealClassSize ? `으로 적정(${settings.idealClassSize}명)을 넘습니다` : '입니다'}.`,
    )
  }
  if (more) {
    parts.push(
      `${more.classes}개반이면 학급당 ${fmt(more.avgSize)}명으로 줄지만 교사 학기 평균 시수가 ${fmt(more.avgLoad)}시수로 늘어납니다${more.avgLoad > settings.idealLoad ? `(적정 ${settings.idealLoad}시수 초과)` : ''}.`,
    )
  }
  const mg = options.map((o) => `${o.classes}반 ${o.multiGrade}명`).join(', ')
  parts.push(`다학년 지도 교사: ${mg}.`)
  return parts.join(' ')
}
