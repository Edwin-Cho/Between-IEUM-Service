import { useEffect, useId, useRef, useState, type ChangeEvent } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import { Button, Modal } from '../../components/ui'
import { dataSourceMode, repositories } from '../../services'
import type { Profile } from '../../types/domain'
import { prepareAvatarImage } from './avatarImage'
import { DemoPortraitPicker } from './demo/DemoPortraitPicker'
import { loadDemoPortrait } from './demo/demoPortraits'
import { useMountedMutation } from './useMountedMutation'
import styles from './AvatarEditor.module.css'

interface AvatarEditorProps {
  userId: string
  profile: Profile
  disabled: boolean
  onUpdated: (profile: Profile) => void
  onBusyChange: (busy: boolean) => void
}

interface Preview {
  blob: Blob
  url: string
}

export function AvatarEditor({ userId, profile, disabled, onUpdated, onBusyChange }: AvatarEditorProps) {
  const titleId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const chooseRef = useRef<HTMLDivElement>(null)
  const lifetime = useRef<{ revision: number; url: string | null }>({ revision: 0, url: null })
  const mutationLock = useRef(false)
  const mounted = useMountedMutation()
  const [preview, setPreview] = useState<Preview | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [mutating, setMutating] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [cleanupWarning, setCleanupWarning] = useState('')
  const hasAvatar = Boolean(profile.avatarPath || profile.avatarUrl)

  useEffect(() => {
    const owned = lifetime.current
    return () => {
      owned.revision++
      if (owned.url) URL.revokeObjectURL(owned.url)
      owned.url = null
    }
  }, [])

  function clearPreview() {
    if (lifetime.current.url) URL.revokeObjectURL(lifetime.current.url)
    lifetime.current.url = null
    setPreview(null)
  }

  function focusChoose() {
    window.requestAnimationFrame(() => {
      if (mounted.current) chooseRef.current?.querySelector<HTMLButtonElement>('[data-avatar-choose]')?.focus({ preventScroll: true })
    })
  }

  function cancel() {
    if (mutationLock.current) return
    lifetime.current.revision++
    clearPreview()
    setPreparing(false)
    setError('')
    focusChoose()
  }

  function chooseFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // Clear the native input so the same file can be picked again after cancel/rejection.
    event.target.value = ''
    if (file) void preparePreview(() => file)
  }

  async function preparePreview(load: () => Blob | Promise<Blob>) {
    if (disabled || mutationLock.current) return
    const request = ++lifetime.current.revision
    clearPreview()
    setError('')
    setNotice('')
    setPreparing(true)
    try {
      const file = await load()
      if (!mounted.current || request !== lifetime.current.revision) return
      const blob = await prepareAvatarImage(file)
      if (!mounted.current || request !== lifetime.current.revision) return
      const url = URL.createObjectURL(blob)
      lifetime.current.url = url
      setPreview({ blob, url })
    } catch (e) {
      if (mounted.current && request === lifetime.current.revision) {
        setError(e instanceof Error ? e.message : '사진 미리보기를 만들지 못했어요.')
      }
    } finally {
      if (mounted.current && request === lifetime.current.revision) setPreparing(false)
    }
  }

  async function mutate(remove: boolean) {
    if (disabled || mutationLock.current || (!remove && !preview)) return
    const selected = preview
    mutationLock.current = true
    setMutating(true)
    onBusyChange(true)
    setConfirmRemove(false)
    setNotice('')
    setError('')
    setCleanupWarning('')
    const request = ++lifetime.current.revision
    try {
      // The editor is keyed by account. Recheck immediately before handing a photo to storage,
      // and the repository separately verifies the user/authorization.
      const current = await repositories.auth.getCurrentUser()
      if (!mounted.current || request !== lifetime.current.revision || current?.id !== userId) {
        if (mounted.current && request === lifetime.current.revision) setError('로그인 계정이 변경됐어요. 다시 시도해 주세요.')
        return
      }
      const updated = remove
        ? await repositories.auth.removeAvatar(userId)
        : await repositories.auth.updateAvatar(userId, selected!.blob)
      if (!mounted.current || request !== lifetime.current.revision) return
      onUpdated(updated)
      clearPreview()
      setNotice(remove ? '프로필 사진을 기본 아이콘으로 변경했어요.' : '프로필 사진을 저장했어요.')
      if (updated.avatarCleanupWarning) setCleanupWarning(updated.avatarCleanupWarning)
      focusChoose()
    } catch (e) {
      if (mounted.current && request === lifetime.current.revision) {
        setError(e instanceof Error ? e.message : '사진 변경 여부를 확인할 수 없어요. 다시 확인해 주세요.')
      }
    } finally {
      mutationLock.current = false
      if (mounted.current) {
        setMutating(false)
        onBusyChange(false)
      }
    }
  }

  const busy = disabled || mutating
  return (
    <section className={styles.editor} aria-labelledby={titleId}>
      <div className={styles.top}>
        <div className={styles.copy}>
          <h3 id={titleId} className={styles.title}>프로필 사진</h3>
          <p className={styles.hint}>
            {dataSourceMode === 'mock'
              ? '체험 모드에서는 이 브라우저에만 저장돼요. 실제 서비스에서 등록한 사진은 다른 사람과 사진 링크를 아는 사람도 볼 수 있어요.'
              : '공개 프로필 사진이에요. 다른 회원이나 사진 링크를 아는 사람도 볼 수 있어요. 얼굴 사진이 아니어도 괜찮아요.'}
          </p>
          <p id={titleId + '-limits'} className={styles.hint}>JPG · PNG · 정적 WebP, 최대 10 MiB. 가로·세로 각각 8,192px 이하, 전체 2,000만 픽셀 이하예요. 가운데를 정사각형으로 잘라 256 × 256px WebP(최대 512 KiB)로 저장해요.</p>
        </div>
        <div ref={chooseRef} className={styles.actions}>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="프로필 사진 파일"
            hidden
            disabled={busy}
            onChange={chooseFile}
          />
          <Button
            aria-describedby={titleId + '-limits'}
            data-avatar-choose
            variant="secondary"
            size="sm"
            disabled={busy}
            icon={<Camera size={17} aria-hidden="true" />}
            onClick={() => inputRef.current?.click()}
          >
            {hasAvatar ? '사진 바꾸기' : '사진 선택'}
          </Button>
          {hasAvatar && !preview && !preparing && (
            <Button variant="ghost" size="sm" disabled={busy} icon={<Trash2 size={16} aria-hidden="true" />} onClick={() => setConfirmRemove(true)}>
              사진 삭제
            </Button>
          )}
        </div>
      </div>

      {dataSourceMode === 'mock' && (
        <DemoPortraitPicker disabled={busy} onChoose={(number) => void preparePreview(() => loadDemoPortrait(number))} />
      )}

      {preparing && (
        <div className={styles.previewRow}>
          <p role="status">사진 미리보기를 준비하는 중이에요…</p>
          <Button variant="secondary" size="sm" disabled={busy} onClick={cancel}>취소</Button>
        </div>
      )}

      {preview && (
        <div className={styles.previewRow}>
          <img className={styles.preview} src={preview.url} alt="저장 전 원형 프로필 사진 미리보기" />
          <div className={styles.copy}>
            <p className={styles.previewTitle}>저장 전 미리보기</p>
            <p className={styles.hint}>256 × 256px · 저장하기 전에는 업로드되지 않아요.</p>
            <div className={styles.actions}>
              <Button variant="secondary" size="sm" disabled={busy} onClick={cancel}>취소</Button>
              <Button size="sm" loading={mutating} disabled={disabled} loadingText="사진 저장 중…" onClick={() => void mutate(false)}>프로필 사진 저장</Button>
            </div>
          </div>
        </div>
      )}

      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.success} role="status">{notice}</p>}
      {cleanupWarning && <p className={styles.error} role="alert">{cleanupWarning}</p>}

      <Modal
        open={confirmRemove}
        title="프로필 사진을 삭제할까요?"
        description="프로필에는 기본 아이콘이 표시됩니다. 이미 내려받거나 별도로 복사한 사진까지 삭제할 수는 없어요."
        onClose={() => setConfirmRemove(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmRemove(false)}>취소</Button>
            <Button variant="danger" onClick={() => void mutate(true)}>사진 삭제 확인</Button>
          </>
        }
      />
    </section>
  )
}
