import { describe, expect, it } from 'vitest'
import {
  classSize,
  computeStats,
  computeTargets,
  deviationLevel,
  fmtSigned,
  pieceHours,
  pieceStatuses,
  remainingLabel,
  semesterTotals,
  splitOptions,
  subjectTotalHours,
} from './calc'
import { setCell, setSplit, updateSubject, toggleLock } from './ops'
import { sampleYear } from './sample'
import { DEFAULT_SETTINGS, type SchoolYear, type Subject, type Teacher } from './types'

const teacher = (id: string, adjust: [number, number] = [0, 0]): Teacher => ({
  id,
  name: id,
  adjust,
  memo: '',
  maxSubjects: null,
  excludedSubjectIds: [],
})
const subject = (id: string, credits: number, classes: number, semester: 0 | 1 = 0, split = [credits]): Subject => ({
  id,
  name: id,
  semester,
  grade: 1,
  credits,
  enrollment: classes * 25,
  classes,
  split,
})

describe('시수 계산', () => {
  it('배정 시수 = 조각 학점 × 담당 학급수', () => {
    expect(pieceHours(4, 5)).toBe(20) // 공통국어1 분할 없이 5개반
    expect(pieceHours(2, 9)).toBe(18) // 2+2 분할 조각1을 9개반
  })

  it('과목 총 시수는 분할과 무관', () => {
    expect(subjectTotalHours(subject('a', 4, 9))).toBe(36)
    expect(subjectTotalHours(subject('a', 4, 9, 0, [2, 2]))).toBe(36)
  })

  it('학기별 총 시수', () => {
    expect(semesterTotals([subject('a', 4, 9, 0), subject('b', 3, 2, 1), subject('c', 4, 1, 0)])).toEqual([40, 6])
  })

  it('분할 과목: 조각마다 학급수가 모두 배정돼야 한다', () => {
    let y: SchoolYear = {
      id: 'y',
      name: 'y',
      teachers: [teacher('A'), teacher('B')],
      subjects: [subject('k1', 4, 9)],
      assignments: [],
    }
    y = setSplit(y, 'k1', [2, 2])
    y = setCell(y, 'A', 'k1', 0, 9)
    const st = pieceStatuses(y)
    expect(st.map((p) => p.remaining)).toEqual([0, 9])
    expect(remainingLabel(st[1].remaining)).toBe('남은 학급수 9')
    y = setCell(y, 'B', 'k1', 1, 10)
    expect(remainingLabel(pieceStatuses(y)[1].remaining)).toBe('1개반 초과')
    const stats = computeStats(y, DEFAULT_SETTINGS)
    expect(stats.teachers.map((t) => t.hours[0])).toEqual([18, 20])
  })
})

describe('목표 시수', () => {
  it('조정값이 없으면 평균', () => {
    const tg = computeTargets([teacher('A'), teacher('B')], [30, 20])
    expect(tg.get('A')).toEqual([15, 10])
  })

  it('조정값 합을 나머지 교사에게 고르게 재분배', () => {
    // 1학기 80시수, 5명 → 평균 16. A −2 → 14, 나머지 4명은 +0.5 → 16.5
    const ts = [teacher('A', [-2, 0]), teacher('B'), teacher('C'), teacher('D'), teacher('E')]
    const tg = computeTargets(ts, [80, 80])
    expect(tg.get('A')![0]).toBeCloseTo(14)
    expect(tg.get('B')![0]).toBeCloseTo(16.5)
    const sum = ts.reduce((a, t) => a + tg.get(t.id)![0], 0)
    expect(sum).toBeCloseTo(80)
    expect(tg.get('A')![1]).toBeCloseTo(16)
  })

  it('모든 교사에게 조정값이 있으면 전원에게 재분배', () => {
    const ts = [teacher('A', [-2, 0]), teacher('B', [2, 0]), teacher('C', [-3, 0])]
    const tg = computeTargets(ts, [30, 0])
    const sum = ts.reduce((a, t) => a + tg.get(t.id)![0], 0)
    expect(sum).toBeCloseTo(30)
    expect(tg.get('B')![0] - tg.get('A')![0]).toBeCloseTo(4)
  })

  it('학년도 평균·차이·최대-최소', () => {
    const y = sampleYear()
    const st = computeStats(y, DEFAULT_SETTINGS)
    expect(st.totals).toEqual([78, 78])
    expect(st.yearAverage).toBeCloseTo(31.2)
    const sumDiff = st.teachers.reduce((a, t) => a + t.yearDiff, 0)
    // 모두 배정됐으면 차이 합은 0
    expect(pieceStatuses(y).every((p) => p.remaining === 0)).toBe(true)
    expect(sumDiff).toBeCloseTo(0)
  })
})

describe('편차 수준', () => {
  it('학기 평균 기준 1시수 이상 주의, 2시수 이상 경고 (= 1·2학기 합 2 / 4시수)', () => {
    expect(deviationLevel(0.9, DEFAULT_SETTINGS)).toBe('ok')
    expect(deviationLevel(-1, DEFAULT_SETTINGS)).toBe('caution')
    expect(deviationLevel(2, DEFAULT_SETTINGS)).toBe('warning')
  })
  it('부호 표시', () => {
    expect(fmtSigned(2)).toBe('+2')
    expect(fmtSigned(-1.25)).toBe('−1.3')
    expect(fmtSigned(0.01)).toBe('±0')
  })
})

describe('학급당 학생수', () => {
  it('218명 9반 → 24.2명, 25명 2반 + 24명 7반', () => {
    const c = classSize(218, 9)!
    expect(c.average).toBe(24.2)
    expect(c.label).toBe('25명 2반 + 24명 7반')
    expect(c.max).toBe(25)
  })
  it('나누어 떨어지면 한 종류', () => {
    expect(classSize(84, 3)!.label).toBe('28명 3반')
  })
  it('학급수 0이면 null', () => {
    expect(classSize(10, 0)).toBeNull()
  })
})

describe('분할 조합', () => {
  it('4학점', () => {
    expect(splitOptions(4)).toEqual([
      [3, 1],
      [2, 2],
      [2, 1, 1],
      [1, 1, 1, 1],
    ])
  })
  it('1학점은 분할 불가', () => {
    expect(splitOptions(1)).toEqual([])
  })
})

describe('편집 연산', () => {
  const base = (): SchoolYear => ({
    id: 'y',
    name: 'y',
    teachers: [teacher('A')],
    subjects: [subject('k', 4, 3, 0, [2, 2])],
    assignments: [],
  })
  it('학점이 바뀌어 분할이 맞지 않으면 분할 해제, 조각1 이후 배정 삭제', () => {
    let y = setCell(base(), 'A', 'k', 1, 2)
    y = setCell(y, 'A', 'k', 0, 3)
    y = updateSubject(y, 'k', { credits: 3 })
    expect(y.subjects[0].split).toEqual([3])
    expect(y.assignments).toHaveLength(1)
    expect(y.assignments[0].piece).toBe(0)
  })
  it('잠긴 칸을 0으로 해도 잠금 유지', () => {
    let y = setCell(base(), 'A', 'k', 0, 2)
    y = toggleLock(y, 'A', 'k', 0)
    y = setCell(y, 'A', 'k', 0, 0)
    expect(y.assignments).toEqual([{ teacherId: 'A', subjectId: 'k', piece: 0, classes: 0, locked: true }])
    y = toggleLock(y, 'A', 'k', 0)
    expect(y.assignments).toEqual([])
  })
})
