import { useCallback, useEffect, useState } from 'react'
import { backupRaw, loadData, saveData } from '../lib/storage'
import type { AppData, SchoolYear, Settings } from '../lib/types'

/** 앱 전체 데이터. 바뀔 때마다 즉시 localStorage에 저장한다. */
export function useAppData() {
  const [initial] = useState(() => {
    const r = loadData()
    // 읽기 실패 시 빈 데이터로 덮어쓰기 전에 원본을 따로 보관
    if (r.error) backupRaw()
    return r
  })
  const [data, setData] = useState<AppData>(initial.data)
  const [saveError, setSaveError] = useState<string | null>(null)

  useEffect(() => {
    const err = saveData(data)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 저장 결과를 화면에 알리기 위함
    setSaveError(err)
  }, [data])

  const year = data.years.find((y) => y.id === data.currentYearId) ?? null

  const updateYear = useCallback((fn: (y: SchoolYear) => SchoolYear) => {
    setData((d) => ({ ...d, years: d.years.map((y) => (y.id === d.currentYearId ? fn(y) : y)) }))
  }, [])

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  }, [])

  return { data, setData, year, updateYear, updateSettings, loadError: initial.error, saveError }
}
