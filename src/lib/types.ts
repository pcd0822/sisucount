/** 학기: 0 = 1학기, 1 = 2학기 (배열 인덱스로 바로 쓰기 위해 0/1 사용) */
export type SemesterIndex = 0 | 1

export interface Teacher {
  id: string
  name: string
  /** 기준 시수 조정값 [1학기, 2학기]. 부장·담임 감면 등은 음수 */
  adjust: [number, number]
  memo: string
  /** 담당 과목 수 상한 (추천 기능용). null = 제한 없음 */
  maxSubjects: number | null
  /** 맡지 않을 과목 id 목록 (추천 기능용) */
  excludedSubjectIds: string[]
}

export interface Subject {
  id: string
  name: string
  semester: SemesterIndex
  grade: number
  credits: number
  enrollment: number
  classes: number
  /** 조각별 학점. 합 = credits. 분할하지 않으면 [credits] */
  split: number[]
}

export interface Assignment {
  teacherId: string
  subjectId: string
  /** 조각 번호 (split 배열의 인덱스) */
  piece: number
  classes: number
  locked: boolean
}

export interface SchoolYear {
  id: string
  name: string
  teachers: Teacher[]
  subjects: Subject[]
  assignments: Assignment[]
}

export interface Settings {
  /** 학급당 학생수 상한 */
  maxStudentsPerClass: number
  /** 지도하기 적정한 학급당 학생수 (분반 분석용) */
  idealClassSize: number
  /** 교사 1인 적정 시수, 학기 평균 (분반 분석용) */
  idealLoad: number
  /** 학기 평균 시수의 목표 대비 차이가 이 값 이상이면 "주의" */
  cautionThreshold: number
  /** 학기 평균 시수의 목표 대비 차이가 이 값 이상이면 "경고" */
  warningThreshold: number
}

/**
 * 데이터 버전
 * v1: 주의/경고 기준이 학년도(1·2학기 합) 시수 단위
 * v2: 주의/경고 기준이 학기 평균 시수 단위 (v1 값 ÷ 2)
 */
export const DATA_VERSION = 2

export interface AppData {
  version: typeof DATA_VERSION
  currentYearId: string | null
  years: SchoolYear[]
  settings: Settings
}

export const DEFAULT_SETTINGS: Settings = {
  maxStudentsPerClass: 28,
  idealClassSize: 25,
  idealLoad: 16,
  cautionThreshold: 1,
  warningThreshold: 2,
}

export const SEMESTER_LABEL = ['1학기', '2학기'] as const
