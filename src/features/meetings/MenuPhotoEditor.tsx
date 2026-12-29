import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { Camera, RotateCcw, Trash2 } from 'lucide-react'
import { Button } from '../../components/ui'
import { dataSourceMode } from '../../services'
import { prepareMenuPhoto } from './menuPhotoImage'
import styles from './MenuPhotoEditor.module.css'

interface MenuPhotoEditorProps {
  /** Undefined keeps the stored photo, null removes it, a Blob replaces it on submit. */
  value: Blob | null | undefined
  onChange: (photo: Blob | null | undefined) => void
  /** Display URL validated by the repository, not a user-entered address. */
  existingUrl?: string | null
  disabled?: boolean
  onBusyChange?: (busy: boolean) => void
}

function LocalPreview({ photo }: { photo: Blob }) {
  const image = useRef<HTMLImageElement>(null)
  useEffect(() => {
    const element = image.current
    if (!element) return
    const url = URL.createObjectURL(photo)
    element.src = url
    return () => {
      element.removeAttribute('src')
      URL.revokeObjectURL(url)
    }
  }, [photo])
  return <img ref={image} className={styles.preview} alt="저장 전 메뉴 사진 미리보기" width={512} height={384} />
}

/** Choosing a file never uploads it; submit the sanitized photo with the meeting. */
export function MenuPhotoEditor({ value, onChange, existingUrl, disabled = false, onBusyChange }: MenuPhotoEditorProps) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const picker = useRef<HTMLButtonElement>(null)
  const revision = useRef(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => () => { revision.current++ }, [])

  function clearOrRestore(next: null | undefined) {
    revision.current++
    setBusy(false)
    onBusyChange?.(false)
    setError('')
    onChange(next)
    picker.current?.focus({ preventScroll: true })
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file || disabled) return
    const request = ++revision.current
    setError('')
    setBusy(true)
    onBusyChange?.(true)
    try {
      const photo = await prepareMenuPhoto(file)
      if (request === revision.current) onChange(photo)
    } catch (cause) {
      if (request === revision.current) setError(cause instanceof Error ? cause.message : '사진을 열지 못했어요. 다른 파일을 선택해 주세요.')
    } finally {
      if (request === revision.current) {
        setBusy(false)
        onBusyChange?.(false)
      }
    }
  }

  const showExisting = value === undefined && !!existingUrl
  const hasPhoto = !!value || showExisting
  return (
    <section className={styles.editor} aria-labelledby={id}>
      <h4 id={id} className={styles.heading}>메뉴 사진 <small>(선택)</small></h4>
      <p id={id + '-limits'} className={styles.hint}>JPG · PNG · 정적 WebP, 최대 10 MiB. 가로·세로 각각 8,192px 이하, 전체 2,000만 픽셀 이하예요.</p>
      <p id={id + '-privacy'} className={styles.hint}>
        {dataSourceMode === 'mock' ? '체험 모드에서는 이 브라우저에만 저장돼요.' : '모임을 저장하면 모임 방문자와 사진 링크를 아는 사람이 볼 수 있어요.'}
        {' '}가운데를 4:3으로 잘라 512 × 384px WebP(최대 512 KiB)로 저장해요. 등록 전에는 이 탭의 임시 초안에만 보관해요.
      </p>
      {value && <LocalPreview photo={value} />}
      {showExisting && <img className={styles.preview} src={existingUrl!} alt="현재 등록된 메뉴 사진" width={512} height={384} />}
      <div className={styles.actions}>
        <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp" aria-label="메뉴 사진 파일" onChange={choose} disabled={disabled} />
        <button ref={picker} type="button" className={styles.pick} aria-describedby={id + '-limits ' + id + '-privacy'}
          disabled={disabled} onClick={() => input.current?.click()}>
          <Camera size={18} aria-hidden="true" />{hasPhoto ? '메뉴 사진 바꾸기' : '메뉴 사진 올리기'}
        </button>
        {hasPhoto && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => clearOrRestore(existingUrl ? null : undefined)}>
          <Trash2 size={16} aria-hidden="true" />사진 빼기
        </Button>}
        {(value !== undefined || busy) && <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => clearOrRestore(undefined)}>
          <RotateCcw size={16} aria-hidden="true" />사진 변경 취소
        </Button>}
      </div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <p className={styles.status} role="status">{busy ? '사진을 확인하고 있어요.' : value ? '사진을 선택했어요. 모임을 저장하면 반영돼요.' : value === null ? '모임을 저장하면 기존 사진이 삭제돼요.' : ''}</p>
    </section>
  )
}
