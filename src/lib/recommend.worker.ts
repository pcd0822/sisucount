import { recommend, type RecommendOptions } from './recommend'
import { analyzeSections } from './sections'
import type { SchoolYear, Settings } from './types'

type Job =
  | { id: number; kind: 'recommend'; year: SchoolYear; settings: Settings; opts: RecommendOptions }
  | { id: number; kind: 'sections'; year: SchoolYear; settings: Settings }

self.onmessage = (e: MessageEvent<Job>) => {
  const job = e.data
  try {
    const result = job.kind === 'recommend' ? recommend(job.year, job.settings, job.opts) : analyzeSections(job.year, job.settings)
    self.postMessage({ id: job.id, ok: true, result })
  } catch (err) {
    self.postMessage({ id: job.id, ok: false, error: (err as Error).message })
  }
}
