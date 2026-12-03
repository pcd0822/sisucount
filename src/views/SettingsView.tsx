import { useRef, useState } from 'react'
import { ConfirmButton, IntInput, NumInput } from '../components/common'
import { newId } from '../lib/ops'
import { sampleYear } from '../lib/sample'
import { emptyData, parseData } from '../lib/storage'
import type { AppData, Settings } from '../lib/types'

interface Props {
  data: AppData
  setData: (fn: (d: AppData) => AppData) => void
  updateSettings: (p: Partial<Settings>) => void
}

export function SettingsView({ data, setData, updateSettings }: Props) {
  const fileRef = useRef<HTMLInputElement>(null)
  const [msg, setMsg] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)
  const [pendingImport, setPendingImport] = useState<AppData | null>(null)
  const s = data.settings
  const year = data.years.find((y) => y.id === data.currentYearId)

  const exportJson = () => {
    try {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      const d = new Date()
      const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
      a.href = url
      a.download = `국어과-시수배정-${stamp}.json`
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
      setMsg({ kind: 'ok', text: 'JSON 파일로 내보냈습니다.' })
    } catch (e) {
      setMsg({ kind: 'error', text: `내보내기 실패: ${(e as Error).message}` })
    }
  }

  const onFile = async (file: File) => {
    try {
      const parsed = parseData(JSON.parse(await file.text()))
      setPendingImport(parsed)
      setMsg(null)
    } catch (e) {
      setPendingImport(null)
      setMsg({ kind: 'error', text: `가져오기 실패: ${(e as Error).message}` })
    } finally {
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  return (
    <section className="view settings">
      <div className="panel">
        <h2>기준값</h2>
        <div className="form-grid">
          <label>
            학급당 학생수 상한
            <span>
              <IntInput value={s.maxStudentsPerClass} min={1} width="3.4em" onChange={(v) => updateSettings({ maxStudentsPerClass: v })} /> 명
            </span>
          </label>
          <label>
            "주의" 기준 (학기 평균 목표 대비)
            <span>
              <NumInput value={s.cautionThreshold} step={0.5} onChange={(v) => updateSettings({ cautionThreshold: Math.max(0, v) })} /> 시수 이상
            </span>
          </label>
          <label>
            "경고" 기준 (학기 평균 목표 대비)
            <span>
              <NumInput value={s.warningThreshold} step={0.5} onChange={(v) => updateSettings({ warningThreshold: Math.max(0, v) })} /> 시수 이상
            </span>
          </label>
          <label>
            적정 학급당 학생수 (분반 분석)
            <span>
              <IntInput value={s.idealClassSize} min={1} width="3.4em" onChange={(v) => updateSettings({ idealClassSize: v })} /> 명 이하면 부담 없음
            </span>
          </label>
          <label>
            교사 적정 시수 (학기 평균, 분반 분석)
            <span>
              <NumInput value={s.idealLoad} step={0.5} onChange={(v) => updateSettings({ idealLoad: Math.max(0, v) })} /> 시수
            </span>
          </label>
        </div>
      </div>

      <div className="panel">
        <h2>학년도</h2>
        {year ? (
          <div className="form-grid">
            <label>
              현재 학년도 이름
              <input
                className="text-input"
                value={year.name}
                onChange={(e) => setData((d) => ({ ...d, years: d.years.map((y) => (y.id === year.id ? { ...y, name: e.target.value } : y)) }))}
              />
            </label>
            <div>
              <ConfirmButton
                confirmText={`‘${year.name}’ 삭제 확인`}
                onConfirm={() =>
                  setData((d) => {
                    const years = d.years.filter((y) => y.id !== year.id)
                    return { ...d, years, currentYearId: years[0]?.id ?? null }
                  })
                }
              >
                현재 학년도 삭제
              </ConfirmButton>
            </div>
          </div>
        ) : (
          <p className="muted">학년도가 없습니다.</p>
        )}
        <div className="actions">
          <button
            type="button"
            className="btn"
            onClick={() => {
              const y = { ...sampleYear(), id: newId('y') }
              setData((d) => ({ ...d, years: [...d.years, y], currentYearId: y.id }))
              setMsg({ kind: 'ok', text: '예시 학년도(교사 5명, 과목 8개)를 추가했습니다.' })
            }}
          >
            예시 데이터 불러오기
          </button>
        </div>
      </div>

      <div className="panel">
        <h2>백업 · 다른 기기로 옮기기</h2>
        <p className="muted small">
          모든 데이터는 이 브라우저(localStorage)에만 자동 저장됩니다. 다른 기기·브라우저에서 쓰려면 JSON으로 내보낸 뒤 그곳에서 가져오세요.
        </p>
        <div className="actions">
          <button type="button" className="btn" onClick={exportJson}>
            JSON 내보내기
          </button>
          <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
            JSON 가져오기
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) void onFile(f)
            }}
          />
        </div>
        {pendingImport && (
          <div className="notice">
            파일에 학년도 {pendingImport.years.length}개({pendingImport.years.map((y) => y.name).join(', ') || '없음'})가 있습니다. 지금 데이터를 모두 이 파일 내용으로 바꿀까요?
            <div className="actions">
              <button
                type="button"
                className="btn btn-primary btn-small"
                onClick={() => {
                  setData(() => pendingImport)
                  setPendingImport(null)
                  setMsg({ kind: 'ok', text: '가져오기를 완료했습니다.' })
                }}
              >
                바꾸기
              </button>
              <button
                type="button"
                className="btn btn-small"
                onClick={() => {
                  const imported = pendingImport.years.map((y) => ({ ...y, id: newId('y') }))
                  setData((d) => ({ ...d, years: [...d.years, ...imported], currentYearId: imported[0]?.id ?? d.currentYearId }))
                  setPendingImport(null)
                  setMsg({ kind: 'ok', text: `학년도 ${imported.length}개를 추가했습니다.` })
                }}
              >
                기존 데이터에 학년도만 추가
              </button>
              <button type="button" className="btn btn-small" onClick={() => setPendingImport(null)}>
                취소
              </button>
            </div>
          </div>
        )}
        {msg && <p className={msg.kind === 'error' ? 'error' : 'notice ok'}>{msg.text}</p>}
      </div>

      <div className="panel danger-zone">
        <h2>전체 초기화</h2>
        <p className="muted small">모든 학년도와 설정을 지웁니다. 되돌릴 수 없으니 먼저 JSON으로 내보내 두세요.</p>
        <ConfirmButton confirmText="정말 모두 지우기 (한 번 더 누르세요)" onConfirm={() => setData(() => emptyData())}>
          전체 초기화
        </ConfirmButton>
      </div>
    </section>
  )
}
