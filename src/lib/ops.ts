import { isValidSplit } from './calc'
import type { Assignment, SchoolYear, Subject, Teacher } from './types'

/** 짧은 고유 id */
export function newId(prefix = ''): string {
  const rand =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}${Date.now().toString(36)}${rand}`
}

export function emptyYear(name: string): SchoolYear {
  return { id: newId('y'), name, teachers: [], subjects: [], assignments: [] }
}

/** 이전 학년도를 복사해 새 학년도 만들기 (교사·과목·분할 복사, 배정은 선택) */
export function copyYear(src: SchoolYear, name: string, withAssignments: boolean): SchoolYear {
  const clone = structuredClone(src)
  return {
    ...clone,
    id: newId('y'),
    name,
    assignments: withAssignments ? clone.assignments : [],
  }
}

export function newTeacher(name: string): Teacher {
  return { id: newId('t'), name, adjust: [0, 0], memo: '', maxSubjects: null, excludedSubjectIds: [] }
}

export function newSubject(partial: Partial<Subject> = {}): Subject {
  const credits = partial.credits ?? 4
  return {
    id: newId('s'),
    name: '새 과목',
    semester: 0,
    grade: 1,
    enrollment: 0,
    classes: 1,
    ...partial,
    credits,
    split: partial.split && isValidSplit(partial.split, credits) ? partial.split : [credits],
  }
}

export function removeTeacher(year: SchoolYear, teacherId: string): SchoolYear {
  return {
    ...year,
    teachers: year.teachers.filter((t) => t.id !== teacherId),
    assignments: year.assignments.filter((a) => a.teacherId !== teacherId),
  }
}

export function removeSubject(year: SchoolYear, subjectId: string): SchoolYear {
  return {
    ...year,
    subjects: year.subjects.filter((s) => s.id !== subjectId),
    assignments: year.assignments.filter((a) => a.subjectId !== subjectId),
    teachers: year.teachers.map((t) => ({
      ...t,
      excludedSubjectIds: t.excludedSubjectIds.filter((id) => id !== subjectId),
    })),
  }
}

/** 과목 정보 변경. 학점이 바뀌어 분할이 맞지 않으면 분할을 해제하고 조각 1 이후 배정은 지운다 */
export function updateSubject(year: SchoolYear, subjectId: string, patch: Partial<Omit<Subject, 'id' | 'split'>>): SchoolYear {
  let resetSplit = false
  const subjects = year.subjects.map((s) => {
    if (s.id !== subjectId) return s
    const next = { ...s, ...patch }
    if (!isValidSplit(next.split, next.credits)) {
      next.split = [next.credits]
      resetSplit = true
    }
    return next
  })
  const assignments = resetSplit
    ? year.assignments.filter((a) => a.subjectId !== subjectId || a.piece === 0)
    : year.assignments
  return { ...year, subjects, assignments }
}

/**
 * 시수 분할 설정. 조각 수가 줄면 없어진 조각의 배정은 지운다.
 * 분할 해제([credits])도 이 함수로 처리한다.
 */
export function setSplit(year: SchoolYear, subjectId: string, split: number[]): SchoolYear {
  const subject = year.subjects.find((s) => s.id === subjectId)
  if (!subject || !isValidSplit(split, subject.credits)) return year
  return {
    ...year,
    subjects: year.subjects.map((s) => (s.id === subjectId ? { ...s, split: [...split] } : s)),
    assignments: year.assignments.filter((a) => a.subjectId !== subjectId || a.piece < split.length),
  }
}

function sameCell(a: Assignment, teacherId: string, subjectId: string, piece: number) {
  return a.teacherId === teacherId && a.subjectId === subjectId && a.piece === piece
}

/** 칸의 담당 학급수 설정. 0이면 배정을 지운다(잠금도 해제) */
export function setCell(year: SchoolYear, teacherId: string, subjectId: string, piece: number, classes: number): SchoolYear {
  const value = Math.max(0, Math.floor(classes))
  const existing = year.assignments.find((a) => sameCell(a, teacherId, subjectId, piece))
  let assignments: Assignment[]
  if (value === 0 && existing?.locked) {
    assignments = year.assignments.map((a) => (a === existing ? { ...a, classes: 0 } : a))
  } else if (value === 0) {
    assignments = year.assignments.filter((a) => a !== existing)
  } else if (existing) {
    assignments = year.assignments.map((a) => (a === existing ? { ...a, classes: value } : a))
  } else {
    assignments = [...year.assignments, { teacherId, subjectId, piece, classes: value, locked: false }]
  }
  return { ...year, assignments }
}

export function toggleLock(year: SchoolYear, teacherId: string, subjectId: string, piece: number): SchoolYear {
  const existing = year.assignments.find((a) => sameCell(a, teacherId, subjectId, piece))
  if (existing?.locked && existing.classes === 0) {
    return { ...year, assignments: year.assignments.filter((a) => a !== existing) }
  }
  if (existing) {
    return {
      ...year,
      assignments: year.assignments.map((a) => (a === existing ? { ...a, locked: !a.locked } : a)),
    }
  }
  // 빈 칸 잠금 = "이 교사는 이 조각을 맡지 않음"으로 유지 (0개반 잠금)
  return { ...year, assignments: [...year.assignments, { teacherId, subjectId, piece, classes: 0, locked: true }] }
}
