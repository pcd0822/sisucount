import type { SchoolYear, Settings } from '../lib/types'

/** 계산 결과가 낡았는지 판단하기 위한 입력 지문 */
export const fingerprint = (y: SchoolYear, s: Settings) => JSON.stringify([y.teachers, y.subjects, y.assignments, s])
