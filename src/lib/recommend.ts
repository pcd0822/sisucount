import { cellKey, computeStats, computeTargets, fmt, semesterTotals, splitOptions } from './calc'
import type { Assignment, SchoolYear, Settings } from './types'

/* ------------------------------------------------------------------ *
 * 추천 배정
 * 비용(사전식 비교, 앞일수록 중요):
 *  0 미배정 학급 수
 *  1 담당 과목 수 상한 초과
 *  2 학년도 목표 차이 중 허용폭을 넘는 부분² 합
 *  3 담당 학년 수 합 (다학년 지도 최소화)
 *  4 담당 과목 수 합 (다과목 최소화)
 *  5 현재 배정에서 옮긴 학급 수 (조정 모드에서만)
 *    └ 조정 모드의 '최소 조정' 전략에서는 이 항목을 3·4보다 앞에 둔다
 *  6 학년도 목표 차이² 합 (허용폭 안에서 미세 조정)
 *  7 학기 목표 차이² 합 (참고)
 *  8 분할 횟수
 *  9 배정 칸 수 (같은 조건이면 덜 쪼개진 배정)
 * 방법: 시작안(현재 배정 또는 탐욕 배정) → 두 교사 간 이동/맞바꾸기로 개선.
 *       시작 조건을 바꿔 여러 번 실행하고 서로 다른 상위 3개 안을 고른다.
 * ------------------------------------------------------------------ */

export type Cost = number[]

const EPS = 1e-6
const NCOMP = 7 // 교사별 비용 성분 수

/** 'principles' = 다학년·다과목 최소화 우선, 'minimal' = 옮기는 학급 최소화 우선 */
export type Strategy = 'principles' | 'minimal'
// 성분 순서: [위반, 초과², 학년, 과목, 변경, 학년도², 학기²] 각각이 비용 배열의 몇 번째 칸에 들어가는지
const POSITIONS: Record<Strategy, number[]> = {
  principles: [0, 1, 2, 3, 4, 5, 6],
  minimal: [0, 1, 3, 4, 2, 5, 6],
}

export function compareCost(a: readonly number[], b: readonly number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0)
    if (d < -EPS) return -1
    if (d > EPS) return 1
  }
  return 0
}

/** 결정적 난수 (테스트 재현용) */
export function mulberry32(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Problem {
  year: SchoolYear
  T: number
  P: number
  S: number
  G: number
  pieceSubject: number[]
  pieceIndex: number[]
  pieceGrade: number[]
  credits: number[]
  sem: number[]
  classes: number[]
  locked: Uint8Array // T*P
  lockedVal: Int32Array // T*P
  eligible: Uint8Array // T*P
  targets: Float64Array // T*2
  maxSubj: number[]
  splitCount: number
  /** 조정 모드의 기준(현재) 배정. null이면 처음부터 */
  x0: Int32Array | null
  /** 학년도 단위 허용폭 */
  tol: number
  pos: number[]
}

function buildProblem(year: SchoolYear, adjust: boolean, tol: number, strategy: Strategy = 'principles'): Problem {
  const T = year.teachers.length
  const S = year.subjects.length
  const teacherIdx = new Map(year.teachers.map((t, i) => [t.id, i]))
  const gradeList = [...new Set(year.subjects.map((s) => s.grade))].sort((a, b) => a - b)
  const gradeIdx = new Map(gradeList.map((g, i) => [g, i]))
  const pieceSubject: number[] = []
  const pieceIndex: number[] = []
  const pieceGrade: number[] = []
  const credits: number[] = []
  const sem: number[] = []
  const classes: number[] = []
  const pieceOf = new Map<string, number>()
  year.subjects.forEach((s, si) => {
    s.split.forEach((c, k) => {
      pieceOf.set(`${s.id}#${k}`, pieceSubject.length)
      pieceSubject.push(si)
      pieceIndex.push(k)
      pieceGrade.push(gradeIdx.get(s.grade)!)
      credits.push(c)
      sem.push(s.semester)
      classes.push(s.classes)
    })
  })
  const P = pieceSubject.length
  const locked = new Uint8Array(T * P)
  const lockedVal = new Int32Array(T * P)
  const x0 = adjust ? new Int32Array(T * P) : null
  for (const a of year.assignments) {
    const t = teacherIdx.get(a.teacherId)
    const p = pieceOf.get(`${a.subjectId}#${a.piece}`)
    if (t == null || p == null) continue
    if (x0) x0[t * P + p] = a.classes
    if (!a.locked) continue
    locked[t * P + p] = 1
    lockedVal[t * P + p] = a.classes
  }
  const eligible = new Uint8Array(T * P)
  year.teachers.forEach((t, ti) => {
    for (let p = 0; p < P; p++) {
      const sid = year.subjects[pieceSubject[p]].id
      eligible[ti * P + p] = !locked[ti * P + p] && !t.excludedSubjectIds.includes(sid) ? 1 : 0
    }
  })
  const tg = computeTargets(year.teachers, semesterTotals(year.subjects))
  const targets = new Float64Array(T * 2)
  year.teachers.forEach((t, ti) => {
    const v = tg.get(t.id)!
    targets[ti * 2] = v[0]
    targets[ti * 2 + 1] = v[1]
  })
  return {
    year,
    T,
    P,
    S,
    G: Math.max(1, gradeList.length),
    pieceSubject,
    pieceIndex,
    pieceGrade,
    credits,
    sem,
    classes,
    locked,
    lockedVal,
    eligible,
    targets,
    maxSubj: year.teachers.map((t) => (t.maxSubjects == null ? Infinity : t.maxSubjects)),
    splitCount: year.subjects.reduce((a, s) => a + s.split.length - 1, 0),
    x0,
    tol,
    pos: POSITIONS[strategy],
  }
}

class State {
  x: Int32Array
  hours: Float64Array
  subjCnt: Int32Array
  nSubj: Int32Array
  gradeCnt: Int32Array
  nGrade: Int32Array
  private pr: Problem

  constructor(pr: Problem) {
    this.pr = pr
    this.x = new Int32Array(pr.T * pr.P)
    this.hours = new Float64Array(pr.T * 2)
    this.subjCnt = new Int32Array(pr.T * pr.S)
    this.nSubj = new Int32Array(pr.T)
    this.gradeCnt = new Int32Array(pr.T * pr.G)
    this.nGrade = new Int32Array(pr.T)
    for (let t = 0; t < pr.T; t++)
      for (let p = 0; p < pr.P; p++) {
        const v = pr.lockedVal[t * pr.P + p]
        if (pr.locked[t * pr.P + p] && v > 0) this.add(t, p, v)
      }
  }

  add(t: number, p: number, k: number) {
    const pr = this.pr
    this.x[t * pr.P + p] += k
    this.hours[t * 2 + pr.sem[p]] += pr.credits[p] * k
    const si = t * pr.S + pr.pieceSubject[p]
    const sb = this.subjCnt[si]
    this.subjCnt[si] = sb + k
    if (sb === 0 && sb + k > 0) this.nSubj[t]++
    else if (sb > 0 && sb + k === 0) this.nSubj[t]--
    const gi = t * pr.G + pr.pieceGrade[p]
    const gb = this.gradeCnt[gi]
    this.gradeCnt[gi] = gb + k
    if (gb === 0 && gb + k > 0) this.nGrade[t]++
    else if (gb > 0 && gb + k === 0) this.nGrade[t]--
  }

  /** 조각 p의 아직 배정되지 않은 학급 수 (음수면 초과) */
  remaining(p: number): number {
    let sum = 0
    for (let t = 0; t < this.pr.T; t++) sum += this.x[t * this.pr.P + p]
    return this.pr.classes[p] - sum
  }

  comp(t: number, out: number[]) {
    const pr = this.pr
    const h0 = this.hours[t * 2]
    const h1 = this.hours[t * 2 + 1]
    const t0 = pr.targets[t * 2]
    const t1 = pr.targets[t * 2 + 1]
    const yd = h0 + h1 - t0 - t1
    const excess = Math.max(0, Math.abs(yd) - pr.tol)
    const pos = pr.pos
    out[pos[0]] += Math.max(0, this.nSubj[t] - pr.maxSubj[t])
    out[pos[1]] += excess * excess
    out[pos[2]] += this.nGrade[t]
    out[pos[3]] += this.nSubj[t]
    if (pr.x0) {
      let ch = 0
      const base = t * pr.P
      for (let p = 0; p < pr.P; p++) ch += Math.abs(this.x[base + p] - pr.x0[base + p])
      out[pos[4]] += ch
    }
    out[pos[5]] += yd * yd
    out[pos[6]] += (h0 - t0) ** 2 + (h1 - t1) ** 2
  }

  cost(): Cost {
    const c = new Array(NCOMP).fill(0)
    for (let t = 0; t < this.pr.T; t++) this.comp(t, c)
    let unassigned = 0
    for (let p = 0; p < this.pr.P; p++) unassigned += Math.max(0, this.remaining(p))
    let cells = 0
    for (let i = 0; i < this.x.length; i++) if (this.x[i] > 0) cells++
    return [unassigned, ...c, this.pr.splitCount, cells]
  }

  pairComp(a: number, b: number): number[] {
    const c = new Array(NCOMP).fill(0)
    this.comp(a, c)
    this.comp(b, c)
    return c
  }
}

/** 남은 학급을 시수가 적은 교사에게 채운다. 이미 그 과목·학년을 맡은 교사를 우선한다 */
function fill(pr: Problem, st: State, rng: () => number, jitter: number) {
  const order = [...Array(pr.P).keys()].sort((p, q) => {
    const kp = pr.credits[p] + (jitter ? rng() * jitter : 0)
    const kq = pr.credits[q] + (jitter ? rng() * jitter : 0)
    return kq - kp || pr.classes[q] - pr.classes[p]
  })
  for (const p of order) {
    let rem = st.remaining(p)
    const s = pr.pieceSubject[p]
    const g = pr.pieceGrade[p]
    while (rem > 0) {
      let cands: number[] = []
      for (let t = 0; t < pr.T; t++) if (pr.eligible[t * pr.P + p]) cands.push(t)
      if (cands.length === 0) break
      const withinCap = cands.filter((t) => st.subjCnt[t * pr.S + s] > 0 || st.nSubj[t] < pr.maxSubj[t])
      if (withinCap.length) cands = withinCap
      let bestT = cands[0]
      let bestScore = -Infinity
      let bestDef = 0
      for (const t of cands) {
        const yDef = pr.targets[t * 2] + pr.targets[t * 2 + 1] - st.hours[t * 2] - st.hours[t * 2 + 1]
        const sDef = pr.targets[t * 2 + pr.sem[p]] - st.hours[t * 2 + pr.sem[p]]
        const affinity = st.subjCnt[t * pr.S + s] > 0 ? 6 : st.gradeCnt[t * pr.G + g] > 0 ? 3 : 0
        const score = yDef + 0.5 * sDef + (yDef > 0 ? affinity : 0) + (jitter ? rng() * jitter * 2 : 0)
        if (score > bestScore) {
          bestScore = score
          bestT = t
          bestDef = yDef
        }
      }
      const k = Math.min(rem, Math.max(1, Math.round(bestDef / pr.credits[p])))
      st.add(bestT, p, k)
      rem -= k
    }
  }
}

/** 현재 배정에서 시작: 잠기지 않은 배정을 그대로 넣고, 초과분은 덜어내고, 부족분은 채운다 */
function fromCurrent(pr: Problem, rng: () => number, jitter: number): State {
  const st = new State(pr)
  const x0 = pr.x0!
  for (let t = 0; t < pr.T; t++)
    for (let p = 0; p < pr.P; p++) {
      const i = t * pr.P + p
      // 맡지 않을 과목으로 지정된 칸은 넣지 않고 다시 채운다
      if (!pr.locked[i] && pr.eligible[i] && x0[i] > 0) st.add(t, p, x0[i])
    }
  for (let p = 0; p < pr.P; p++) {
    let over = -st.remaining(p)
    while (over > 0) {
      // 목표보다 가장 많은 교사에게서 덜어냄
      let bestT = -1
      let bestSurplus = -Infinity
      for (let t = 0; t < pr.T; t++) {
        const i = t * pr.P + p
        if (pr.locked[i] || st.x[i] <= 0) continue
        const surplus = st.hours[t * 2] + st.hours[t * 2 + 1] - pr.targets[t * 2] - pr.targets[t * 2 + 1]
        if (surplus > bestSurplus) {
          bestSurplus = surplus
          bestT = t
        }
      }
      if (bestT < 0) break
      const k = Math.min(over, st.x[bestT * pr.P + p])
      st.add(bestT, p, -k)
      over -= k
    }
  }
  fill(pr, st, rng, jitter)
  return st
}

/** 시작점을 흔들기 위한 무작위 이동 */
function perturb(pr: Problem, st: State, rng: () => number, moves: number) {
  for (let m = 0; m < moves; m++) {
    const cells: number[] = []
    for (let i = 0; i < st.x.length; i++) if (!pr.locked[i] && st.x[i] > 0) cells.push(i)
    if (!cells.length) return
    const i = cells[Math.floor(rng() * cells.length)]
    const a = Math.floor(i / pr.P)
    const p = i % pr.P
    const targets = [...Array(pr.T).keys()].filter((b) => b !== a && pr.eligible[b * pr.P + p])
    if (!targets.length) continue
    const b = targets[Math.floor(rng() * targets.length)]
    const k = 1 + Math.floor(rng() * st.x[i])
    st.add(a, p, -k)
    st.add(b, p, k)
  }
}

function localSearch(pr: Problem, st: State, maxPasses = 400) {
  const { T, P } = pr
  const movable = (t: number, p: number) => (pr.locked[t * P + p] ? 0 : st.x[t * P + p])
  const zero = new Array(NCOMP).fill(0)
  const lexLess = (a: number[], b: number[]) => compareCost(a, b) < 0
  for (let pass = 0; pass < maxPasses; pass++) {
    let best: { delta: number[]; apply: () => void } | null = null

    // 1) 이동: a의 조각 p에서 k개반을 b에게
    for (let a = 0; a < T; a++)
      for (let p = 0; p < P; p++) {
        const m = movable(a, p)
        if (!m) continue
        for (let b = 0; b < T; b++) {
          if (b === a || !pr.eligible[b * P + p]) continue
          const before = st.pairComp(a, b)
          for (let k = 1; k <= m; k++) {
            st.add(a, p, -k)
            st.add(b, p, k)
            const after = st.pairComp(a, b)
            st.add(b, p, -k)
            st.add(a, p, k)
            const delta = after.map((v, i) => v - before[i])
            if (lexLess(delta, best ? best.delta : zero)) {
              best = {
                delta,
                apply: () => {
                  st.add(a, p, -k)
                  st.add(b, p, k)
                },
              }
            }
          }
        }
      }

    // 2) 맞바꾸기: a는 p를 k1개반, b는 q를 k2개반 서로 넘김 (이동으로 개선이 없을 때만)
    if (!best) {
      for (let a = 0; a < T; a++)
        for (let b = a + 1; b < T; b++) {
          const before = st.pairComp(a, b)
          for (let p = 0; p < P; p++) {
            const ma = movable(a, p)
            if (!ma || !pr.eligible[b * P + p]) continue
            for (let q = 0; q < P; q++) {
              if (q === p) continue
              const mb = movable(b, q)
              if (!mb || !pr.eligible[a * P + q]) continue
              for (let k1 = 1; k1 <= ma; k1++)
                for (let k2 = 1; k2 <= mb; k2++) {
                  st.add(a, p, -k1)
                  st.add(b, p, k1)
                  st.add(b, q, -k2)
                  st.add(a, q, k2)
                  const after = st.pairComp(a, b)
                  st.add(a, q, -k2)
                  st.add(b, q, k2)
                  st.add(b, p, -k1)
                  st.add(a, p, k1)
                  const delta = after.map((v, i) => v - before[i])
                  if (lexLess(delta, best ? best.delta : zero)) {
                    best = {
                      delta,
                      apply: () => {
                        st.add(a, p, -k1)
                        st.add(b, p, k1)
                        st.add(b, q, -k2)
                        st.add(a, q, k2)
                      },
                    }
                  }
                }
            }
          }
        }
    }
    if (!best) return
    best.apply()
  }
}

interface Solution {
  pr: Problem
  x: Int32Array
  cost: Cost
  key: string
}

function solveMany(pr: Problem, restarts: number, rng: () => number): Solution[] {
  const seen = new Map<string, Solution>()
  for (let r = 0; r < restarts; r++) {
    let st: State
    if (pr.x0) {
      st = fromCurrent(pr, rng, r === 0 ? 0 : 1)
      if (r > 0) perturb(pr, st, rng, 1 + (r % 3))
    } else {
      st = new State(pr)
      fill(pr, st, rng, r === 0 ? 0 : 1 + (r % 4))
    }
    localSearch(pr, st)
    const key = Array.from(st.x).join(',')
    if (!seen.has(key)) seen.set(key, { pr, x: Int32Array.from(st.x), cost: st.cost(), key })
  }
  return [...seen.values()].sort((a, b) => compareCost(a.cost, b.cost))
}

function toAssignments(sol: Solution): Assignment[] {
  const { pr, x } = sol
  const out: Assignment[] = []
  for (let t = 0; t < pr.T; t++)
    for (let p = 0; p < pr.P; p++) {
      const i = t * pr.P + p
      if (x[i] > 0 || pr.locked[i]) {
        out.push({
          teacherId: pr.year.teachers[t].id,
          subjectId: pr.year.subjects[pr.pieceSubject[p]].id,
          piece: pr.pieceIndex[p],
          classes: x[i],
          locked: pr.locked[i] === 1,
        })
      }
    }
  return out
}

export interface PlanSummary {
  /** 교사별 학기 평균 시수의 최대 − 최소 */
  avgGap: number
  /** 학기 평균 시수의 목표 대비 최대 차이 */
  maxAbsAvgDiff: number
  splitCount: number
  unassigned: number
  totalSubjects: number
  totalGrades: number
  /** 2개 학년 이상 맡은 교사 수 */
  multiGradeTeachers: number
  perTeacher: {
    teacherId: string
    name: string
    hours: [number, number]
    avgHours: number
    avgDiff: number
    subjectCount: number
    grades: number[]
  }[]
}

export interface SplitChange {
  subjectId: string
  name: string
  from: number[]
  to: number[]
}

export interface Plan {
  id: string
  /** 이 안을 적용한 학년도 (분할·배정 반영) */
  year: SchoolYear
  cost: Cost
  splitChanges: SplitChange[]
  /** 분할을 제안하는 이유 */
  splitReason: string | null
  /** 현재 배정에서 옮긴 학급 수 (분할이 바뀐 과목 제외) */
  movedClasses: number
  /** 안의 성격 */
  strategy: Strategy | 'fresh'
  label: string
  summary: PlanSummary
}

export interface RecommendResult {
  plans: Plan[]
  current: PlanSummary
  /** 'adjust' = 현재 배정을 조정, 'fresh' = 처음부터 */
  mode: 'adjust' | 'fresh'
  /** 분할 탐색 결과 안내 */
  splitNote: string | null
  elapsedMs: number
}

export function summarize(year: SchoolYear, settings: Settings): PlanSummary {
  const stats = computeStats(year, settings)
  const assigned = new Map<string, number>()
  for (const a of year.assignments) assigned.set(`${a.subjectId}#${a.piece}`, (assigned.get(`${a.subjectId}#${a.piece}`) ?? 0) + a.classes)
  let unassigned = 0
  for (const s of year.subjects) s.split.forEach((_, k) => (unassigned += Math.max(0, s.classes - (assigned.get(`${s.id}#${k}`) ?? 0))))
  return {
    avgGap: stats.avgGap,
    maxAbsAvgDiff: stats.maxAbsAvgDiff,
    splitCount: year.subjects.reduce((a, s) => a + s.split.length - 1, 0),
    unassigned,
    totalSubjects: stats.teachers.reduce((a, t) => a + t.subjectIds.length, 0),
    totalGrades: stats.teachers.reduce((a, t) => a + t.grades.length, 0),
    multiGradeTeachers: stats.teachers.filter((t) => t.grades.length > 1).length,
    perTeacher: stats.teachers.map((t) => ({
      teacherId: t.teacher.id,
      name: t.teacher.name,
      hours: t.hours,
      avgHours: t.avgHours,
      avgDiff: t.avgDiff,
      subjectCount: t.subjectIds.length,
      grades: t.grades,
    })),
  }
}

function diffCount(a: Solution, b: Solution): number {
  if (a.pr !== b.pr) return Infinity // 분할이 다르면 서로 다른 안
  let n = 0
  for (let i = 0; i < a.x.length; i++) if (a.x[i] !== b.x[i]) n++
  return n
}

export interface RecommendOptions {
  restarts?: number
  splitRestarts?: number
  seed?: number
  /** 분할 탐색 여부 (기본 true) */
  allowSplit?: boolean
  /** true면 현재 배정을 무시하고 처음부터 */
  fresh?: boolean
}

export function recommend(year: SchoolYear, settings: Settings, opts: RecommendOptions = {}): RecommendResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  const rng = mulberry32(opts.seed ?? 20260301)
  const restarts = opts.restarts ?? 24
  const splitRestarts = opts.splitRestarts ?? 6
  const current = summarize(year, settings)
  const hasCurrent = year.assignments.some((a) => !a.locked && a.classes > 0)
  const adjust = hasCurrent && !opts.fresh
  // 허용폭(학년도 단위) = 학기 평균 '주의' 기준값 → 학기 평균으로는 주의 기준의 절반
  const tol = Math.max(0, settings.cautionThreshold)

  type Cand = { sol: Solution; change: SplitChange | null; strategy: Strategy | 'fresh' }
  const firstStrategy: Strategy = adjust ? 'minimal' : 'principles'
  const base = buildProblem(year, adjust, tol, firstStrategy)
  const primary: Cand[] = solveMany(base, restarts, rng).map((sol) => ({ sol, change: null, strategy: adjust ? 'minimal' : 'fresh' }))
  // 조정 모드에서는 '원칙 우선'(다학년·다과목 최소화를 옮기는 학급 수보다 앞에) 전략도 함께 계산
  const secondary: Cand[] = adjust
    ? solveMany(buildProblem(year, adjust, tol, 'principles'), restarts, rng).map((sol) => ({ sol, change: null, strategy: 'principles' as const }))
    : []
  const bestBase = primary[0]
  const maxAvg = (sol: Solution) => summarize({ ...sol.pr.year, assignments: toAssignments(sol) }, settings).maxAbsAvgDiff

  let splitNote: string | null = null
  const reasons = new Map<Solution, string>()
  const splitCands: Cand[] = []
  if (opts.allowSplit !== false && bestBase && year.teachers.length > 1) {
    const baseMax = maxAvg(bestBase.sol)
    if (baseMax + EPS >= settings.cautionThreshold) {
      const lockedSubjects = new Set(year.assignments.filter((a) => a.locked).map((a) => a.subjectId))
      const found: { sol: Solution; change: SplitChange; max: number }[] = []
      for (const s of year.subjects) {
        if (s.split.length > 1 || s.credits < 2 || lockedSubjects.has(s.id)) continue
        for (const opt of splitOptions(s.credits).filter((o) => o.length === 2)) {
          // 조정 모드: 기존 담당 교사가 각 조각을 같은 학급수로 맡은 상태를 기준으로 삼는다
          const old = year.assignments.filter((a) => a.subjectId === s.id)
          const variant: SchoolYear = {
            ...year,
            subjects: year.subjects.map((x) => (x.id === s.id ? { ...x, split: opt } : x)),
            assignments: [...year.assignments.filter((a) => a.subjectId !== s.id), ...opt.flatMap((_, k) => old.map((a) => ({ ...a, piece: k })))],
          }
          const best = solveMany(buildProblem(variant, adjust, tol, firstStrategy), splitRestarts, rng)[0]
          if (!best) continue
          const m = maxAvg(best)
          // 분할은 목표 차이가 실제로 줄어들 때만 제안
          const better = compareCost(best.cost.slice(0, 3), bestBase.sol.cost.slice(0, 3)) < 0 && m < baseMax - 0.25 + EPS
          if (better) found.push({ sol: best, change: { subjectId: s.id, name: s.name, from: s.split, to: opt }, max: m })
        }
      }
      found.sort((a, b) => compareCost(a.sol.cost, b.sol.cost))
      for (const f of found.slice(0, 2)) {
        reasons.set(
          f.sol,
          `${f.change.name}을(를) ${f.change.to.join('+')}로 나누면 학기 평균 시수의 목표 대비 최대 차이가 ${fmt(baseMax)}시수에서 ${fmt(f.max)}시수로 줄어듭니다.`,
        )
        splitCands.push({ sol: f.sol, change: f.change, strategy: bestBase.strategy })
      }
      splitNote = found.length
        ? `분할 없이는 목표 대비 최대 차이가 ${fmt(baseMax)}시수(학기 평균) 남아 분할안을 함께 검토했습니다.`
        : `분할 없이 목표 대비 최대 차이가 ${fmt(baseMax)}시수(학기 평균) 남지만, 과목을 나눠도 더 나아지지 않습니다.`
    }
  }

  // 안 고르기: (분할안) → 첫 전략 최선 → 둘째 전략 최선 → 나머지. 앞선 안과 2칸 이상 달라야 함
  const chosen: Cand[] = []
  const tryAdd = (c: Cand | undefined, strict = true) => {
    if (!c || chosen.length >= 3 || chosen.includes(c)) return
    if (!strict || chosen.every((x) => diffCount(x.sol, c.sol) >= 2)) chosen.push(c)
  }
  tryAdd(splitCands[0])
  tryAdd(primary[0])
  for (const c of secondary) {
    if (chosen.some((x) => x.strategy === 'principles')) break
    tryAdd(c)
  }
  for (const c of [...splitCands, ...primary, ...secondary]) tryAdd(c)
  for (const c of [...primary, ...secondary]) tryAdd(c, false)

  const labelOf = (c: Cand) =>
    c.change ? `분할(${c.change.name} ${c.change.to.join('+')})` : c.strategy === 'minimal' ? '최소 조정' : c.strategy === 'principles' ? (adjust ? '원칙 우선' : '추천') : '추천'

  const plans: Plan[] = chosen.map((c, i) => {
    const planYear: SchoolYear = { ...c.sol.pr.year, assignments: toAssignments(c.sol) }
    let moved = 0
    for (const [key, v] of cellChanges(year, planYear)) {
      if (c.change && key.split('|')[1] === c.change.subjectId) continue
      moved += Math.abs(v.after - v.before)
    }
    return {
      id: `plan-${i + 1}`,
      year: planYear,
      cost: c.sol.cost,
      splitChanges: c.change ? [c.change] : [],
      splitReason: reasons.get(c.sol) ?? null,
      movedClasses: Math.ceil(moved / 2),
      strategy: c.strategy,
      label: labelOf(c),
      summary: summarize(planYear, settings),
    }
  })
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now()
  return { plans, current, mode: adjust ? 'adjust' : 'fresh', splitNote, elapsedMs: Math.round(t1 - t0) }
}

export interface CellChange {
  before: number
  after: number
}

/**
 * 기준 배정과 새 배정이 다른 칸(교사|과목|조각)과 전후 학급수.
 * 분할이 바뀐 과목은 모든 칸을 바뀐 것으로 본다(이전 값 = 분할 전 학급수).
 */
export function cellChanges(current: SchoolYear, next: SchoolYear): Map<string, CellChange> {
  const cur = new Map<string, number>()
  const nxt = new Map<string, number>()
  for (const a of current.assignments) cur.set(cellKey(a), a.classes)
  for (const a of next.assignments) nxt.set(cellKey(a), a.classes)
  const changed = new Map<string, CellChange>()
  const curSplit = new Map(current.subjects.map((s) => [s.id, s.split.join('+')]))
  const resplit = new Set(next.subjects.filter((s) => curSplit.has(s.id) && curSplit.get(s.id) !== s.split.join('+')).map((s) => s.id))
  for (const k of new Set([...cur.keys(), ...nxt.keys()])) {
    if (resplit.has(k.split('|')[1])) continue
    const before = cur.get(k) ?? 0
    const after = nxt.get(k) ?? 0
    if (before !== after) changed.set(k, { before, after })
  }
  for (const s of next.subjects) {
    if (!resplit.has(s.id)) continue
    for (const t of next.teachers) {
      const before = cur.get(cellKey({ teacherId: t.id, subjectId: s.id, piece: 0 })) ?? 0
      s.split.forEach((_, k) => {
        const key = cellKey({ teacherId: t.id, subjectId: s.id, piece: k })
        const after = nxt.get(key) ?? 0
        if (before || after) changed.set(key, { before, after })
      })
    }
  }
  return changed
}
