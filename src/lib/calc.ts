import type { Assignment, SchoolYear, Settings, Subject, Teacher } from './types'

const EPS = 1e-9

/** 배정 시수 = 조각 학점 × 담당 학급수 */
export function pieceHours(credits: number, classes: number): number {
  return credits * classes
}

/** 과목 총 시수 = 학점 × 학급수 (분할 여부와 무관) */
export function subjectTotalHours(subject: Subject): number {
  return subject.credits * subject.classes
}

/** 학기별 과목 총 시수 합 [1학기, 2학기] */
export function semesterTotals(subjects: Subject[]): [number, number] {
  const totals: [number, number] = [0, 0]
  for (const s of subjects) totals[s.semester] += subjectTotalHours(s)
  return totals
}

/** 조각의 학점. 잘못된 조각 번호면 0 */
export function pieceCredits(subject: Subject, piece: number): number {
  return subject.split[piece] ?? 0
}

/**
 * 교사별 목표 시수 (학기별).
 * 목표 = 평균 + 조정값. 조정값 합만큼은 조정값이 0인 나머지 교사에게 고르게 재분배한다.
 * 모든 교사에게 조정값이 있으면 전원에게 고르게 재분배한다. 목표 합 = 학기 총 시수.
 */
export function computeTargets(teachers: Teacher[], totals: [number, number]): Map<string, [number, number]> {
  const result = new Map<string, [number, number]>()
  const n = teachers.length
  if (n === 0) return result
  for (const t of teachers) result.set(t.id, [0, 0])
  for (const sem of [0, 1] as const) {
    const avg = totals[sem] / n
    const sumAdj = teachers.reduce((a, t) => a + t.adjust[sem], 0)
    const rest = teachers.filter((t) => t.adjust[sem] === 0)
    for (const t of teachers) {
      let target: number
      if (rest.length > 0 && rest.length < n) {
        target = t.adjust[sem] === 0 ? avg - sumAdj / rest.length : avg + t.adjust[sem]
      } else {
        target = avg + t.adjust[sem] - sumAdj / n
      }
      result.get(t.id)![sem] = target
    }
  }
  return result
}

/** 교사별 실제 배정 시수 [1학기, 2학기] */
export function teacherHours(year: SchoolYear): Map<string, [number, number]> {
  const result = new Map<string, [number, number]>()
  for (const t of year.teachers) result.set(t.id, [0, 0])
  const subjects = new Map(year.subjects.map((s) => [s.id, s]))
  for (const a of year.assignments) {
    const s = subjects.get(a.subjectId)
    const h = result.get(a.teacherId)
    if (!s || !h) continue
    h[s.semester] += pieceHours(pieceCredits(s, a.piece), a.classes)
  }
  return result
}

export type DeviationLevel = 'ok' | 'caution' | 'warning'

/** 학기 평균 시수의 목표 대비 차이 수준 */
export function deviationLevel(diff: number, settings: Settings): DeviationLevel {
  const d = Math.abs(diff) + EPS
  if (d >= settings.warningThreshold) return 'warning'
  if (d >= settings.cautionThreshold) return 'caution'
  return 'ok'
}

export interface TeacherStat {
  teacher: Teacher
  hours: [number, number]
  yearHours: number
  target: [number, number]
  yearTarget: number
  /** 실제 − 목표 (+ 많음 / − 적음) */
  diff: [number, number]
  yearDiff: number
  /** 학기 평균 시수 = (1학기 + 2학기) ÷ 2. 화면 표시 기준 */
  avgHours: number
  avgTarget: number
  avgDiff: number
  /** avgDiff 기준 수준 */
  level: DeviationLevel
  /** 담당 과목 id (중복 없음, 과목 순서대로) */
  subjectIds: string[]
  /** 담당 학년 (오름차순) */
  grades: number[]
}

export interface YearStats {
  totals: [number, number]
  averages: [number, number]
  yearTotal: number
  yearAverage: number
  teachers: TeacherStat[]
  /** 교사 1인당 학기 평균 시수 = 학년도 평균 ÷ 2 */
  avgAverage: number
  /** 교사별 학년도 시수의 최대 − 최소 */
  yearGap: number
  /** 교사별 학기 평균 시수의 최대 − 최소 */
  avgGap: number
  /** 학기별 교사 시수의 최대 − 최소 */
  semesterGaps: [number, number]
  /** 목표 대비 학년도 차이의 절댓값 최대 */
  maxAbsYearDiff: number
  /** 목표 대비 학기 평균 차이의 절댓값 최대 */
  maxAbsAvgDiff: number
}

export function computeStats(year: SchoolYear, settings: Settings): YearStats {
  const n = year.teachers.length
  const totals = semesterTotals(year.subjects)
  const yearTotal = totals[0] + totals[1]
  const averages: [number, number] = n ? [totals[0] / n, totals[1] / n] : [0, 0]
  const yearAverage = n ? yearTotal / n : 0
  const targets = computeTargets(year.teachers, totals)
  const hours = teacherHours(year)
  const subjectOrder = new Map(year.subjects.map((s, i) => [s.id, i]))
  const subjectById = new Map(year.subjects.map((s) => [s.id, s]))

  const teachers: TeacherStat[] = year.teachers.map((t) => {
    const h = hours.get(t.id) ?? [0, 0]
    const target = targets.get(t.id) ?? [0, 0]
    const diff: [number, number] = [h[0] - target[0], h[1] - target[1]]
    const yearDiff = diff[0] + diff[1]
    const subjectIds = [
      ...new Set(
        year.assignments
          .filter((a) => a.teacherId === t.id && a.classes > 0 && subjectOrder.has(a.subjectId))
          .map((a) => a.subjectId),
      ),
    ].sort((a, b) => subjectOrder.get(a)! - subjectOrder.get(b)!)
    const grades = [...new Set(subjectIds.map((id) => subjectById.get(id)!.grade))].sort((a, b) => a - b)
    return {
      teacher: t,
      hours: h,
      yearHours: h[0] + h[1],
      target,
      yearTarget: target[0] + target[1],
      diff,
      yearDiff,
      avgHours: (h[0] + h[1]) / 2,
      avgTarget: (target[0] + target[1]) / 2,
      avgDiff: yearDiff / 2,
      level: deviationLevel(yearDiff / 2, settings),
      subjectIds,
      grades,
    }
  })

  const gap = (vals: number[]) => (vals.length ? Math.max(...vals) - Math.min(...vals) : 0)
  return {
    totals,
    averages,
    yearTotal,
    yearAverage,
    avgAverage: yearAverage / 2,
    teachers,
    yearGap: gap(teachers.map((t) => t.yearHours)),
    avgGap: gap(teachers.map((t) => t.avgHours)),
    maxAbsAvgDiff: teachers.reduce((m, t) => Math.max(m, Math.abs(t.avgDiff)), 0),
    semesterGaps: [gap(teachers.map((t) => t.hours[0])), gap(teachers.map((t) => t.hours[1]))],
    maxAbsYearDiff: teachers.reduce((m, t) => Math.max(m, Math.abs(t.yearDiff)), 0),
  }
}

export interface PieceStatus {
  subjectId: string
  piece: number
  credits: number
  required: number
  assigned: number
  /** 남은 학급수 (음수면 초과) */
  remaining: number
}

/** 조각별 배정 현황 */
export function pieceStatuses(year: SchoolYear): PieceStatus[] {
  const assigned = new Map<string, number>()
  for (const a of year.assignments) {
    const key = `${a.subjectId}#${a.piece}`
    assigned.set(key, (assigned.get(key) ?? 0) + a.classes)
  }
  const result: PieceStatus[] = []
  for (const s of year.subjects) {
    s.split.forEach((credits, piece) => {
      const got = assigned.get(`${s.id}#${piece}`) ?? 0
      result.push({ subjectId: s.id, piece, credits, required: s.classes, assigned: got, remaining: s.classes - got })
    })
  }
  return result
}

/** "남은 학급수 N" / "N개반 초과" / "" */
export function remainingLabel(remaining: number): string {
  if (remaining > 0) return `남은 학급수 ${remaining}`
  if (remaining < 0) return `${-remaining}개반 초과`
  return ''
}

export interface ClassSize {
  /** 학급당 평균 학생수 (소수 첫째 자리 반올림) */
  average: number
  /** 실제 편성 예시: 큰 학급부터 */
  parts: { size: number; count: number }[]
  /** 예: "25명 2반 + 24명 7반" */
  label: string
  /** 가장 큰 학급의 학생수 */
  max: number
}

/** 학급당 학생수 = 수강 인원 ÷ 학급수, 실제 편성 예시 포함 */
export function classSize(enrollment: number, classes: number): ClassSize | null {
  if (classes <= 0) return null
  const base = Math.floor(enrollment / classes)
  const extra = enrollment - base * classes
  const parts: { size: number; count: number }[] = []
  if (extra > 0) parts.push({ size: base + 1, count: extra })
  if (classes - extra > 0) parts.push({ size: base, count: classes - extra })
  return {
    average: Math.round((enrollment / classes) * 10) / 10,
    parts,
    label: parts.map((p) => `${p.size}명 ${p.count}반`).join(' + '),
    max: extra > 0 ? base + 1 : base,
  }
}

/**
 * 학점을 2개 이상의 정수 조각으로 나누는 모든 조합 (내림차순, 큰 조각 먼저).
 * 예) 4 → [3,1], [2,2], [2,1,1], [1,1,1,1]
 */
export function splitOptions(credits: number): number[][] {
  const out: number[][] = []
  const walk = (left: number, max: number, acc: number[]) => {
    if (left === 0) {
      if (acc.length >= 2) out.push([...acc])
      return
    }
    for (let v = Math.min(left, max); v >= 1; v--) walk(left - v, v, [...acc, v])
  }
  if (credits >= 2) walk(credits, credits, [])
  return out
}

export function isValidSplit(split: number[], credits: number): boolean {
  return (
    split.length >= 1 &&
    split.every((c) => Number.isInteger(c) && c > 0) &&
    split.reduce((a, b) => a + b, 0) === credits
  )
}

/** 표시용: 소수 첫째 자리까지, 정수면 정수로 */
export function round1(n: number): number {
  const r = (Math.sign(n) * Math.round(Math.abs(n) * 10)) / 10
  return Object.is(r, -0) ? 0 : r
}

export function fmt(n: number): string {
  return String(round1(n))
}

/** 표시용: +/− 기호 포함 (0이면 ±0) */
export function fmtSigned(n: number): string {
  const r = round1(n)
  if (r > 0) return `+${r}`
  if (r < 0) return `−${Math.abs(r)}`
  return '±0'
}

/** 과목별 배정의 교사·조각 단위 조회용 키 */
export function cellKey(a: Pick<Assignment, 'teacherId' | 'subjectId' | 'piece'>): string {
  return `${a.teacherId}|${a.subjectId}|${a.piece}`
}
