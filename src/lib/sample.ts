import type { Assignment, SchoolYear, Subject, Teacher } from './types'

/** 예시 데이터: 교사 5명, 과목 8개 (가상의 이름) */
export function sampleYear(): SchoolYear {
  const t = (id: string, name: string, adjust: [number, number], memo: string): Teacher => ({
    id,
    name,
    adjust,
    memo,
    maxSubjects: null,
    excludedSubjectIds: [],
  })
  const teachers: Teacher[] = [
    t('t1', '김가람', [-2, -2], '교무부장 감면'),
    t('t2', '이나래', [0, 0], ''),
    t('t3', '박다온', [0, 0], '1학년 담임'),
    t('t4', '최라온', [0, 0], ''),
    t('t5', '정마루', [0, 0], '신규'),
  ]
  const s = (id: string, name: string, semester: 0 | 1, grade: number, credits: number, enrollment: number, classes: number): Subject => ({
    id,
    name,
    semester,
    grade,
    credits,
    enrollment,
    classes,
    split: [credits],
  })
  const subjects: Subject[] = [
    s('s1', '공통국어1', 0, 1, 4, 218, 9),
    s('s2', '문학', 0, 2, 4, 160, 6),
    s('s3', '주제 탐구 독서', 0, 3, 4, 84, 3),
    s('s4', '독서 토론과 글쓰기', 0, 3, 3, 58, 2),
    s('s5', '공통국어2', 1, 1, 4, 218, 9),
    s('s6', '화법과 언어', 1, 2, 4, 128, 5),
    s('s7', '독서와 작문', 1, 2, 4, 102, 4),
    s('s8', '문학과 영상', 1, 3, 3, 50, 2),
  ]
  // 일부러 편차가 생기도록 한 배정 (추천·안내 기능을 바로 확인할 수 있게)
  const a = (teacherId: string, subjectId: string, classes: number): Assignment => ({
    teacherId,
    subjectId,
    piece: 0,
    classes,
    locked: false,
  })
  const assignments: Assignment[] = [
    a('t1', 's1', 3),
    a('t2', 's1', 6),
    a('t3', 's2', 4),
    a('t4', 's2', 2),
    a('t4', 's3', 3),
    a('t5', 's4', 2),
    a('t1', 's5', 3),
    a('t2', 's5', 3),
    a('t3', 's5', 3),
    a('t4', 's6', 3),
    a('t5', 's6', 2),
    a('t5', 's7', 4),
    a('t3', 's8', 2),
  ]
  return { id: 'sample-2027', name: '2027학년도 (예시)', teachers, subjects, assignments }
}
