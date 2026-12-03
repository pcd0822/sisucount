import { computeStats, fmt, pieceStatuses, type DeviationLevel, type TeacherStat, type YearStats } from './calc'
import type { SchoolYear, Settings, Subject, Teacher } from './types'
import { SEMESTER_LABEL } from './types'

/** 받침 유무에 따라 조사 선택 (은/는, 이/가 등). 한글이 아니면 "은(는)" 형태 */
export function josa(word: string, withBatchim: string, withoutBatchim: string): string {
  const last = word.trim().slice(-1)
  const code = last.charCodeAt(0) - 0xac00
  if (code < 0 || code > 11171) return `${word}${withBatchim}(${withoutBatchim})`
  return word + ((code % 28) !== 0 ? withBatchim : withoutBatchim)
}

export interface Move {
  /** null = 미배정 학급에서 가져옴 */
  fromTeacherId: string | null
  toTeacherId: string
  subjectId: string
  piece: number
  classes: number
}

export interface Advice {
  teacherId: string
  level: DeviationLevel
  /** 학기 평균 시수의 목표 대비 차이 */
  avgDiff: number
  message: string
  move: Move | null
  /** 이동 후 이 교사의 학기 평균 차이 */
  newDiff: number | null
}

function subjectLabel(subject: Subject, piece: number): string {
  const sem = SEMESTER_LABEL[subject.semester]
  if (subject.split.length <= 1) return `${sem} ${subject.name}`
  return `${sem} ${subject.name}(조각${piece + 1}, ${subject.split[piece]}학점)`
}

function affinityOf(st: TeacherStat, subject: Subject): number {
  if (st.subjectIds.includes(subject.id)) return 2
  if (st.grades.includes(subject.grade)) return 1
  return 0
}

function canTake(teacher: Teacher, subjectId: string, currentSubjects: string[]): boolean {
  if (teacher.excludedSubjectIds.includes(subjectId)) return false
  if (teacher.maxSubjects != null && !currentSubjects.includes(subjectId) && currentSubjects.length >= teacher.maxSubjects) {
    return false
  }
  return true
}

interface Candidate {
  move: Move
  newSelf: number
  score: number
  /** 받는 교사와의 친화도: 2 = 이미 그 과목 담당, 1 = 같은 학년 담당, 0 = 새 학년 (다과목·다학년 최소화) */
  affinity: number
}

function better(a: Candidate, b: Candidate | null): boolean {
  if (!b) return true
  if (Math.abs(a.score - b.score) > 1e-9) return a.score < b.score
  if (a.affinity !== b.affinity) return a.affinity > b.affinity
  return a.move.classes < b.move.classes
}

/**
 * 학기 평균 시수의 목표 대비 차이가 주의 이상인 교사마다, 한 번의 학급 이동으로 차이를 줄이는 방법을 하나 제시한다.
 * 이동 평가는 (이 교사 차이² + 상대 교사 차이²)가 가장 작아지는 것을 고르되, 이 교사의 차이 절댓값이 반드시 줄어야 한다.
 */
export function buildAdvice(year: SchoolYear, settings: Settings, stats: YearStats = computeStats(year, settings)): Advice[] {
  const subjects = new Map(year.subjects.map((s) => [s.id, s]))
  const statById = new Map(stats.teachers.map((t) => [t.teacher.id, t]))
  const unassigned = pieceStatuses(year).filter((p) => p.remaining > 0)
  const result: Advice[] = []

  const flagged = stats.teachers
    .filter((t) => t.level !== 'ok')
    .sort((a, b) => Math.abs(b.avgDiff) - Math.abs(a.avgDiff))

  for (const st of flagged) {
    const self = st.teacher
    const d = st.yearDiff
    let best: Candidate | null = null

    const consider = (move: Move, delta: number, other: { diff: number } | null, affinity: number) => {
      // 계산은 1·2학기 합(학년도) 단위. delta: 이 교사 시수 변화량, 상대 교사는 −delta 만큼 변한다
      const newSelf = d + delta
      if (Math.abs(newSelf) >= Math.abs(d) - 1e-9) return
      const before = d * d + (other ? other.diff * other.diff : 0)
      const after = newSelf * newSelf + (other ? (other.diff - delta) ** 2 : 0)
      if (after >= before - 1e-9) return
      const c: Candidate = { move, newSelf, score: after, affinity }
      if (better(c, best)) best = c
    }

    if (d > 0) {
      // 많은 교사: 자신의 (잠금 아닌) 배정을 다른 교사에게 넘김
      for (const a of year.assignments) {
        if (a.teacherId !== self.id || a.locked || a.classes <= 0) continue
        const s = subjects.get(a.subjectId)
        if (!s) continue
        const credits = s.split[a.piece] ?? 0
        for (const other of stats.teachers) {
          if (other.teacher.id === self.id) continue
          if (!canTake(other.teacher, s.id, other.subjectIds)) continue
          for (let k = 1; k <= a.classes; k++) {
            consider(
              { fromTeacherId: self.id, toTeacherId: other.teacher.id, subjectId: s.id, piece: a.piece, classes: k },
              -credits * k,
              { diff: other.yearDiff },
              affinityOf(other, s),
            )
          }
        }
      }
    } else {
      // 적은 교사: 미배정 학급을 맡거나, 다른 교사의 (잠금 아닌) 배정을 넘겨받음
      for (const p of unassigned) {
        const s = subjects.get(p.subjectId)
        if (!s || !canTake(self, s.id, st.subjectIds)) continue
        for (let k = 1; k <= p.remaining; k++) {
          consider(
            { fromTeacherId: null, toTeacherId: self.id, subjectId: s.id, piece: p.piece, classes: k },
            p.credits * k,
            null,
            affinityOf(st, s),
          )
        }
      }
      for (const a of year.assignments) {
        if (a.teacherId === self.id || a.locked || a.classes <= 0) continue
        const s = subjects.get(a.subjectId)
        const other = statById.get(a.teacherId)
        if (!s || !other || !canTake(self, s.id, st.subjectIds)) continue
        const credits = s.split[a.piece] ?? 0
        for (let k = 1; k <= a.classes; k++) {
          consider(
            { fromTeacherId: a.teacherId, toTeacherId: self.id, subjectId: s.id, piece: a.piece, classes: k },
            credits * k,
            { diff: other.yearDiff },
            affinityOf(st, s),
          )
        }
      }
    }

    const name = self.name
    const head = `${josa(name, '은', '는')} 학기 평균 시수가 목표보다 ${fmt(Math.abs(d) / 2)}시수 ${d > 0 ? '많습니다' : '적습니다'}.`
    const found = best as Candidate | null
    if (!found) {
      result.push({
        teacherId: self.id,
        level: st.level,
        avgDiff: d / 2,
        move: null,
        newDiff: null,
        message: `${head} 학급 하나를 옮기는 방법으로는 차이를 줄일 수 없습니다. 추천 탭에서 분할을 포함한 안을 확인해 보세요.`,
      })
      continue
    }
    const m = found.move
    const s = subjects.get(m.subjectId)!
    const what = `${subjectLabel(s, m.piece)} ${m.classes}개반`
    const tail =
      Math.abs(found.newSelf) < 0.05 ? '차이가 없어집니다' : `차이가 ${fmt(Math.abs(found.newSelf) / 2)}시수로 줄어듭니다`
    let action: string
    if (d > 0) {
      const to = year.teachers.find((t) => t.id === m.toTeacherId)!.name
      action = `${josa(what, '을', '를')} ${to}에게 넘기면 ${tail}.`
    } else if (m.fromTeacherId == null) {
      action = `미배정된 ${josa(what, '을', '를')} 맡으면 ${tail}.`
    } else {
      const from = year.teachers.find((t) => t.id === m.fromTeacherId)!.name
      action = `${from}의 ${josa(what, '을', '를')} 넘겨받으면 ${tail}.`
    }
    result.push({ teacherId: self.id, level: st.level, avgDiff: d / 2, move: m, newDiff: found.newSelf / 2, message: `${head} ${action}` })
  }
  return result
}
