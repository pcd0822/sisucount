import { recommend, type RecommendOptions, type RecommendResult } from '../lib/recommend'
import { analyzeSections, type SectionReport } from '../lib/sections'
import type { SchoolYear, Settings } from '../lib/types'

/**
 * 무거운 계산(추천, 분반 분석)은 0.5초 이상 걸릴 수 있으므로 Web Worker에서 돌려 화면이 멈추지 않게 한다.
 * Worker를 만들 수 없거나 실패하면 메인 스레드에서 직접 계산한다.
 */
let worker: Worker | null = null
let seq = 0

function runJob<T>(job: Record<string, unknown>, fallback: () => T): Promise<T> {
  try {
    worker ??= new Worker(new URL('../lib/recommend.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    worker = null
  }
  const w = worker
  if (!w) return Promise.resolve().then(fallback)
  const id = ++seq
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      w.removeEventListener('message', onMessage)
      w.removeEventListener('error', onError)
    }
    const onMessage = (e: MessageEvent<{ id: number; ok: boolean; result?: T; error?: string }>) => {
      if (e.data.id !== id) return
      cleanup()
      if (e.data.ok) resolve(e.data.result as T)
      else reject(new Error(e.data.error ?? '계산에 실패했습니다.'))
    }
    const onError = () => {
      cleanup()
      worker = null
      try {
        resolve(fallback())
      } catch (err) {
        reject(err)
      }
    }
    w.addEventListener('message', onMessage)
    w.addEventListener('error', onError)
    w.postMessage({ ...job, id })
  })
}

export function runRecommend(year: SchoolYear, settings: Settings, opts: RecommendOptions = {}): Promise<RecommendResult> {
  return runJob({ kind: 'recommend', year, settings, opts }, () => recommend(year, settings, opts))
}

export function runSections(year: SchoolYear, settings: Settings): Promise<SectionReport> {
  return runJob({ kind: 'sections', year, settings }, () => analyzeSections(year, settings))
}
