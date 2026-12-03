import { isValidSplit } from './calc'
import { DATA_VERSION, DEFAULT_SETTINGS, type AppData, type Assignment, type SchoolYear, type Settings, type Subject, type Teacher } from './types'

export const STORAGE_KEY = 'korean-hours:data'

export function emptyData(): AppData {
  return { version: DATA_VERSION, currentYearId: null, years: [], settings: { ...DEFAULT_SETTINGS } }
}

/* ---------- 검증·정규화 (가져오기·불러오기 공용) ---------- */

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d)
const int = (v: unknown, d: number, min = 0) => Math.max(min, Math.round(num(v, d)))
const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d)

function normTeacher(v: unknown): Teacher | null {
  if (!isObj(v) || typeof v.id !== 'string') return null
  const adj = Array.isArray(v.adjust) ? v.adjust : []
  return {
    id: v.id,
    name: str(v.name, '이름 없음'),
    adjust: [num(adj[0], 0), num(adj[1], 0)],
    memo: str(v.memo),
    maxSubjects: v.maxSubjects == null ? null : int(v.maxSubjects, 0, 1),
    excludedSubjectIds: Array.isArray(v.excludedSubjectIds) ? v.excludedSubjectIds.filter((x): x is string => typeof x === 'string') : [],
  }
}

function normSubject(v: unknown): Subject | null {
  if (!isObj(v) || typeof v.id !== 'string') return null
  const credits = int(v.credits, 1, 1)
  const split = Array.isArray(v.split) ? v.split.map((x) => int(x, 0)) : [credits]
  return {
    id: v.id,
    name: str(v.name, '과목'),
    semester: v.semester === 1 ? 1 : 0,
    grade: int(v.grade, 1, 1),
    credits,
    enrollment: int(v.enrollment, 0),
    classes: int(v.classes, 1, 0),
    split: isValidSplit(split, credits) ? split : [credits],
  }
}

function normAssignment(v: unknown, year: { teachers: Teacher[]; subjects: Subject[] }): Assignment | null {
  if (!isObj(v)) return null
  const subject = year.subjects.find((s) => s.id === v.subjectId)
  if (!subject || !year.teachers.some((t) => t.id === v.teacherId)) return null
  const piece = int(v.piece, 0)
  if (piece >= subject.split.length) return null
  return { teacherId: v.teacherId as string, subjectId: subject.id, piece, classes: int(v.classes, 0), locked: v.locked === true }
}

function normYear(v: unknown): SchoolYear | null {
  if (!isObj(v) || typeof v.id !== 'string') return null
  const teachers = (Array.isArray(v.teachers) ? v.teachers : []).map(normTeacher).filter((x): x is Teacher => !!x)
  const subjects = (Array.isArray(v.subjects) ? v.subjects : []).map(normSubject).filter((x): x is Subject => !!x)
  const assignments = (Array.isArray(v.assignments) ? v.assignments : [])
    .map((a) => normAssignment(a, { teachers, subjects }))
    .filter((x): x is Assignment => !!x)
  return { id: v.id, name: str(v.name, '학년도'), teachers, subjects, assignments }
}

function normSettings(v: unknown): Settings {
  const o = isObj(v) ? v : {}
  return {
    maxStudentsPerClass: int(o.maxStudentsPerClass, DEFAULT_SETTINGS.maxStudentsPerClass, 1),
    idealClassSize: int(o.idealClassSize, DEFAULT_SETTINGS.idealClassSize, 1),
    idealLoad: Math.max(0, num(o.idealLoad, DEFAULT_SETTINGS.idealLoad)),
    cautionThreshold: Math.max(0, num(o.cautionThreshold, DEFAULT_SETTINGS.cautionThreshold)),
    warningThreshold: Math.max(0, num(o.warningThreshold, DEFAULT_SETTINGS.warningThreshold)),
  }
}

/**
 * 저장된(또는 가져온) JSON을 현재 버전의 AppData로 변환한다.
 * 버전이 더 높으면(새 버전 앱에서 만든 파일) 오류를 던진다.
 * 이후 버전이 올라가면 여기서 단계별로 migrate 한다.
 */
export function parseData(raw: unknown): AppData {
  if (!isObj(raw)) throw new Error('올바른 데이터 파일이 아닙니다.')
  const version = num(raw.version, NaN)
  if (!Number.isFinite(version)) throw new Error('데이터 버전 정보가 없습니다.')
  if (version > DATA_VERSION) throw new Error(`이 파일은 더 새로운 버전(v${version})에서 만들어졌습니다. 앱을 새로고침한 뒤 다시 시도하세요.`)
  const settings = normSettings(raw.settings)
  if (version < 2 && isObj(raw.settings)) {
    // v1 → v2: 주의/경고 기준을 학년도 단위에서 학기 평균 단위로
    settings.cautionThreshold = num(raw.settings.cautionThreshold, 2) / 2
    settings.warningThreshold = num(raw.settings.warningThreshold, 4) / 2
  }
  const years = (Array.isArray(raw.years) ? raw.years : []).map(normYear).filter((x): x is SchoolYear => !!x)
  const currentYearId = years.some((y) => y.id === raw.currentYearId) ? (raw.currentYearId as string) : (years[0]?.id ?? null)
  return { version: DATA_VERSION, currentYearId, years, settings }
}

/* ---------- localStorage (모든 접근을 try/catch) ---------- */

export function loadData(storage: Pick<Storage, 'getItem'> | null = safeStorage()): { data: AppData; error: string | null } {
  try {
    const text = storage?.getItem(STORAGE_KEY)
    if (!text) return { data: emptyData(), error: null }
    return { data: parseData(JSON.parse(text)), error: null }
  } catch (e) {
    return { data: emptyData(), error: `저장된 데이터를 읽지 못했습니다: ${(e as Error).message}` }
  }
}

export function saveData(data: AppData, storage: Pick<Storage, 'setItem'> | null = safeStorage()): string | null {
  try {
    if (!storage) return '이 브라우저에서는 자동 저장을 사용할 수 없습니다.'
    storage.setItem(STORAGE_KEY, JSON.stringify(data))
    return null
  } catch (e) {
    return `자동 저장에 실패했습니다: ${(e as Error).message}`
  }
}

/** 읽기 실패 시 덮어쓰기 전에 원본을 보관 */
export function backupRaw(storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): void {
  try {
    const text = storage?.getItem(STORAGE_KEY)
    if (text) storage?.setItem(`${STORAGE_KEY}:broken-${Date.now()}`, text)
  } catch {
    /* 무시 */
  }
}

export function clearData(storage: Pick<Storage, 'removeItem'> | null = safeStorage()): void {
  try {
    storage?.removeItem(STORAGE_KEY)
  } catch {
    /* 무시 */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null
  } catch {
    return null
  }
}
