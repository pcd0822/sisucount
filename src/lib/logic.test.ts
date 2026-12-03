import { describe, expect, it } from 'vitest'
import { buildAdvice, josa } from './advice'
import { computeStats, pieceStatuses } from './calc'
import { setCell } from './ops'
import { cellChanges, recommend } from './recommend'
import { analyzeSections } from './sections'
import { sampleYear } from './sample'
import { emptyData, loadData, parseData, saveData, STORAGE_KEY } from './storage'
import { DEFAULT_SETTINGS, type SchoolYear, type Teacher } from './types'

const teacher = (id: string, name = id): Teacher => ({ id, name, adjust: [0, 0], memo: '', maxSubjects: null, excludedSubjectIds: [] })

describe('조사', () => {
  it('받침에 따라', () => {
    expect(josa('교사A', '은', '는')).toBe('교사A은(는)')
    expect(josa('김가람', '은', '는')).toBe('김가람은')
    expect(josa('이나래', '은', '는')).toBe('이나래는')
  })
})

describe('편차 안내', () => {
  it('많은 교사에게 넘길 과목과 결과를 구체적으로 제시', () => {
    // A: 2학기 화법과 언어 4학점 × 5반 = 20, B: 0 → 평균 10, A +10 / B −10
    const y: SchoolYear = {
      id: 'y',
      name: 'y',
      teachers: [teacher('A', '교사A'), teacher('C', '교사C')],
      subjects: [{ id: 'h', name: '화법과 언어', semester: 1, grade: 2, credits: 4, enrollment: 120, classes: 5, split: [4] }],
      assignments: [{ teacherId: 'A', subjectId: 'h', piece: 0, classes: 5, locked: false }],
    }
    const adv = buildAdvice(y, DEFAULT_SETTINGS)
    const a = adv.find((x) => x.teacherId === 'A')!
    expect(a.level).toBe('warning')
    // 학년도 +10 = 학기 평균 +5, 2개반(8시수) 넘기면 학년도 +2 = 학기 평균 +1
    expect(a.message).toBe('교사A은(는) 학기 평균 시수가 목표보다 5시수 많습니다. 2학기 화법과 언어 2개반을 교사C에게 넘기면 차이가 1시수로 줄어듭니다.')
    const c = adv.find((x) => x.teacherId === 'C')!
    expect(c.message).toContain('교사A의 2학기 화법과 언어 2개반을 넘겨받으면')
  })

  it('미배정 학급이 있으면 그것을 맡도록 안내', () => {
    let y = sampleYear()
    y = setCell(y, 't5', 's7', 0, 0) // 정마루 독서와 작문 4반 해제 → 16시수 미배정
    const adv = buildAdvice(y, DEFAULT_SETTINGS)
    const m = adv.find((x) => x.teacherId === 't5')!
    expect(m.message).toContain('미배정된 2학기 독서와 작문')
  })

  it('잠긴 배정은 옮기지 않는다', () => {
    const y: SchoolYear = {
      id: 'y',
      name: 'y',
      teachers: [teacher('A'), teacher('B')],
      subjects: [{ id: 'h', name: 'h', semester: 0, grade: 1, credits: 4, enrollment: 100, classes: 4, split: [4] }],
      assignments: [{ teacherId: 'A', subjectId: 'h', piece: 0, classes: 4, locked: true }],
    }
    const a = buildAdvice(y, DEFAULT_SETTINGS).find((x) => x.teacherId === 'A')!
    expect(a.move).toBeNull()
  })
})

describe('추천', () => {
  const allAssigned = (y: SchoolYear) => pieceStatuses(y).every((p) => p.remaining === 0)

  it('예시 데이터: 모든 학급을 배정하고 현재보다 편차가 작다', () => {
    const y = sampleYear()
    const res = recommend(y, DEFAULT_SETTINGS, { restarts: 12 })
    expect(res.plans.length).toBeGreaterThanOrEqual(1)
    expect(res.plans.length).toBeLessThanOrEqual(3)
    for (const p of res.plans) expect(allAssigned(p.year)).toBe(true)
    expect(res.plans[0].summary.maxAbsAvgDiff).toBeLessThanOrEqual(res.current.maxAbsAvgDiff)
    expect(res.mode).toBe('adjust')
    // 안끼리는 서로 달라야 함
    const keys = res.plans.map((p) => JSON.stringify(p.year.assignments.map((a) => [a.teacherId, a.subjectId, a.piece, a.classes]).sort()) + p.year.subjects.map((s) => s.split.join('+')).join())
    expect(new Set(keys).size).toBe(keys.length)
  })

  it('잠긴 배정과 맡지 않을 과목을 지킨다', () => {
    const y = sampleYear()
    y.assignments = y.assignments.map((a) => (a.teacherId === 't1' && a.subjectId === 's1' ? { ...a, locked: true } : a))
    y.teachers[1].excludedSubjectIds = ['s5']
    const res = recommend(y, DEFAULT_SETTINGS, { restarts: 8 })
    for (const p of res.plans) {
      const locked = p.year.assignments.find((a) => a.teacherId === 't1' && a.subjectId === 's1')!
      expect(locked.classes).toBe(3)
      expect(locked.locked).toBe(true)
      expect(p.year.assignments.some((a) => a.teacherId === 't2' && a.subjectId === 's5' && a.classes > 0)).toBe(false)
    }
  })

  it('분할 없이 균형이 안 맞을 때만 분할을 제안', () => {
    // 4학점 3반(12시수)을 2명이 → 분할 없이는 8/4(차이 ±2), 2+2 분할이면 6/6
    const y: SchoolYear = {
      id: 'y',
      name: 'y',
      teachers: [teacher('A'), teacher('B')],
      subjects: [{ id: 'k', name: '공통국어1', semester: 0, grade: 1, credits: 4, enrollment: 75, classes: 3, split: [4] }],
      assignments: [],
    }
    const res = recommend(y, DEFAULT_SETTINGS, { restarts: 6 })
    const best = res.plans[0]
    expect(best.splitChanges).toHaveLength(1)
    expect(best.splitChanges[0].to).toEqual([2, 2])
    expect(best.summary.maxAbsAvgDiff).toBe(0)
    expect(best.splitReason).toContain('공통국어1을(를) 2+2로 나누면')
    // 비교용 분할 없는 안도 포함
    expect(res.plans.some((p) => p.splitChanges.length === 0)).toBe(true)

    // 이미 균형이 맞으면 분할하지 않음: 4학점 2반을 2명
    const y2: SchoolYear = { ...y, subjects: [{ ...y.subjects[0], classes: 2 }] }
    const res2 = recommend(y2, DEFAULT_SETTINGS, { restarts: 6 })
    expect(res2.plans.every((p) => p.splitChanges.length === 0)).toBe(true)
    expect(res2.splitNote).toBeNull()
  })

  it('담당 과목 수 상한을 지킨다', () => {
    const y = sampleYear()
    y.assignments = []
    for (const t of y.teachers) t.maxSubjects = 3
    const res = recommend(y, DEFAULT_SETTINGS, { restarts: 10 })
    const st = computeStats(res.plans[0].year, DEFAULT_SETTINGS)
    for (const t of st.teachers) expect(t.subjectIds.length).toBeLessThanOrEqual(3)
  })

  it('바뀐 칸 표시', () => {
    const y = sampleYear()
    const moved = setCell(setCell(y, 't1', 's1', 0, 2), 't3', 's1', 0, 1)
    const ch = cellChanges(y, moved)
    expect([...ch.keys()].sort()).toEqual(['t1|s1|0', 't3|s1|0'])
    expect(ch.get('t1|s1|0')).toEqual({ before: 3, after: 2 })
    expect(ch.get('t3|s1|0')).toEqual({ before: 0, after: 1 })
  })

  it('배정이 있으면 현재 배정을 조정하는 방향으로 (옮기는 학급 최소)', () => {
    const y = sampleYear()
    const adj = recommend(y, DEFAULT_SETTINGS, { restarts: 12 })
    const fresh = recommend(y, DEFAULT_SETTINGS, { restarts: 12, fresh: true })
    expect(adj.mode).toBe('adjust')
    expect(fresh.mode).toBe('fresh')
    const total = y.assignments.reduce((a, x) => a + x.classes, 0)
    // 1안(최소 조정)은 전체 학급의 일부만 옮긴다
    expect(adj.plans[0].strategy).toBe('minimal')
    expect(adj.plans[0].movedClasses).toBeLessThan(total / 4)
    expect(adj.plans[0].movedClasses).toBeLessThanOrEqual(fresh.plans[0].movedClasses)
    expect(adj.plans[0].summary.maxAbsAvgDiff).toBeLessThan(DEFAULT_SETTINGS.cautionThreshold)
    // 원칙 우선안은 다학년 지도 교사가 더 적거나 같다
    const principle = adj.plans.find((p) => p.strategy === 'principles')!
    expect(principle).toBeTruthy()
    expect(principle.summary.multiGradeTeachers).toBeLessThanOrEqual(adj.plans[0].summary.multiGradeTeachers)
  })

  it('다학년 지도·다과목을 최소화', () => {
    // 1학년 8시수, 2학년 8시수, 교사 2명 → 각자 한 학년만 맡는 안이 최선
    const y: SchoolYear = {
      id: 'y',
      name: 'y',
      teachers: [teacher('A'), teacher('B')],
      subjects: [
        { id: 'g1', name: '공통국어1', semester: 0, grade: 1, credits: 4, enrollment: 50, classes: 2, split: [4] },
        { id: 'g2', name: '문학', semester: 0, grade: 2, credits: 4, enrollment: 50, classes: 2, split: [4] },
      ],
      assignments: [],
    }
    const res = recommend(y, DEFAULT_SETTINGS, { restarts: 6 })
    expect(res.plans[0].summary.multiGradeTeachers).toBe(0)
    expect(res.plans[0].summary.totalSubjects).toBe(2)
    expect(res.plans[0].summary.maxAbsAvgDiff).toBe(0)
  })
})

describe('저장', () => {
  it('저장 후 그대로 복원', () => {
    const mem = new Map<string, string>()
    const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
    const data = { ...emptyData(), years: [sampleYear()], currentYearId: 'sample-2027' }
    expect(saveData(data, storage)).toBeNull()
    expect(mem.has(STORAGE_KEY)).toBe(true)
    expect(loadData(storage).data).toEqual(data)
  })

  it('쓰기 실패(용량 초과 등)는 오류 메시지로', () => {
    const storage = {
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }
    expect(saveData(emptyData(), storage)).toContain('자동 저장에 실패')
  })

  it('깨진 데이터는 빈 데이터 + 오류', () => {
    const r = loadData({ getItem: () => '{not json' })
    expect(r.error).not.toBeNull()
    expect(r.data.years).toEqual([])
  })

  it('v1 파일은 주의/경고 기준을 학기 평균 단위로 변환', () => {
    const d = parseData({ version: 1, years: [], settings: { cautionThreshold: 2, warningThreshold: 4 } })
    expect(d.version).toBe(2)
    expect(d.settings.cautionThreshold).toBe(1)
    expect(d.settings.warningThreshold).toBe(2)
    expect(d.settings.idealLoad).toBe(16)
  })

  it('버전 없는/더 새로운 파일은 거부', () => {
    expect(() => parseData({ years: [] })).toThrow('버전')
    expect(() => parseData({ version: 99, years: [] })).toThrow('더 새로운 버전')
  })

  it('잘못된 배정·분할은 정리', () => {
    const y = sampleYear()
    const raw = JSON.parse(JSON.stringify({ ...emptyData(), years: [y] }))
    raw.years[0].subjects[0].split = [3, 3]
    raw.years[0].assignments.push({ teacherId: 'nobody', subjectId: 's1', piece: 0, classes: 1 })
    const d = parseData(raw)
    expect(d.years[0].subjects[0].split).toEqual([4])
    expect(d.years[0].assignments).toHaveLength(y.assignments.length)
    expect(d.currentYearId).toBe(y.id)
  })
})

describe('분반 분석', () => {
  it('상한을 넘는 분반은 추천하지 않고, 학생수와 시수 부담을 함께 본다', () => {
    const report = analyzeSections(sampleYear(), DEFAULT_SETTINGS, 4)
    const res = report.subjects
    const k1 = res.find((r) => r.subjectId === 's1')!
    // 218명, 상한 28명 → 최소 8개반(27.3명)
    expect(k1.options.map((o) => o.classes)).toEqual([8, 9, 10])
    const eight = k1.options[0]
    expect(eight.overCap).toBe(false)
    expect(eight.sizeBurden).toBeGreaterThan(0) // 적정 25명 초과
    expect(k1.recommended).toBe(9) // 24.2명, 시수 부담 없음, 더 늘리면 시수만 증가
    expect(k1.message).toContain('9개반')
    // 독서 토론과 글쓰기 58명 2반은 29명 → 상한 초과라 후보 최소가 3개반
    const dt = res.find((r) => r.subjectId === 's4')!
    expect(dt.options.find((o) => o.classes === 2)!.overCap).toBe(true)
    expect(dt.recommended).not.toBe(2)
    // 함께 바꿀 때: 상한 초과 해소가 먼저, 누적 시수는 계속 늘어난다
    expect(report.combined[0].subjectId).toBe('s4')
    expect(report.combined[0].required).toBe(true)
    for (let i = 1; i < report.combined.length; i++) expect(report.combined[i].loadAfter).toBeGreaterThan(report.combined[i - 1].loadAfter)
    expect(report.combined.at(-1)!.withinIdeal).toBe(false) // 모두 늘리면 적정 16시수를 넘는다
  })
})
