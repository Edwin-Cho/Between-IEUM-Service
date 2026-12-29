import { useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, Card, CategoryArtwork, Chip, Input, Modal, Select, Skeleton, Textarea, useToast } from '../../components/ui'
import { repositories } from '../../services'
import { MENU_CATEGORIES, type Meeting, type MeetingLocationPin, type RestaurantPromotion } from '../../types/domain'
import { useMountedMutation } from '../auth/useMountedMutation'
import { RegionPicker } from '../regions/RegionPicker'
import type { RegionChoice } from '../regions/regionCatalog'
import { MenuPhotoEditor } from './MenuPhotoEditor'
import { isMenuPhotoMockUrl, menuPhotoMockUrl } from './menuPhotoImage'
import { MeetingLocationPicker } from '../maps/MeetingLocationPicker'
import { formatPromotionMeetingNote, promotionMeetingPlace, promotionToday } from '../partners/promotionMeeting'
import {
  COST_MAX,
  DESCRIPTION_MAX,
  EMPTY_VALUES,
  FIELD_ORDER,
  PARTICIPANTS_MAX,
  PARTICIPANTS_MIN,
  TITLE_MAX,
  MENU_NAME_MAX,
  selectedMeetingRegion,
  canSetMeetingLocationPin,
  descriptionWithPromotion,
  isSameMeetingLocationPin,
  isSameValues,
  meetingFormProgress,
  meetingLocationPinForValues,
  meetingLocationText,
  promotionMeetingIssue,
  toLocalDate,
  validateMeetingForm,
  valuesFromMeeting,
  valuesToDraft,
  type MeetingFormField,
  type MeetingFormValues,
  type MeetingPrefill,
  type MeetingPrefillSource,
} from './meetingFormModel'
import { CreateGuide } from './CreateGuide'
import { legacyMeetingDraftKey, loadMeetingDraft, meetingDraftKey, removeMeetingDraft, saveMeetingDraft } from './meetingDraft'
import styles from './meetings.module.css'

const KEEP_EDITING_BTN_ID = 'meeting-keep-editing'
const MENU_SELECT_OPTIONS = MENU_CATEGORIES.map((category) => ({ value: category, label: category === '기타' ? '기타 (직접 메뉴 이름 입력)' : category }))

const COST_PRESETS: { label: string; value: string }[] = [
  { label: '무료', value: '0' },
  { label: '10,000원', value: '10000' },
  { label: '15,000원', value: '15000' },
  { label: '20,000원', value: '20000' },
  { label: '미정', value: '' },
]

const PREFILL_LABELS: Record<MeetingPrefillSource, string> = {
  restaurant: '맛집 탐방에서 선택한 장소를 확인해 주세요. 지역은 목록에서 선택하고 만날 장소는 직접 확인해 적어 주세요.',
  partner: '식당 홍보에서 선택한 매장 정보를 채워 두었어요. 혜택 보장은 아니에요.',
  recommend: '오늘의 메뉴 추천 결과를 채워 두었어요.',
}

type PromotionLookup =
  | { status: 'loading' }
  | { status: 'ready'; promotion: RestaurantPromotion | null }
  | { status: 'error' }

async function lookupPromotion(id: string): Promise<RestaurantPromotion | null> {
  const promotions = await repositories.partners.list({ activeOnly: true })
  return promotions.find((promotion) => promotion.id === id) ?? null
}

interface MeetingFormProps {
  userId: string
  meeting?: Meeting
  prefill?: MeetingPrefill | null
}

/** 동행 모집글 작성 및 수정 폼 */
export function MeetingForm({ userId, meeting, prefill }: MeetingFormProps) {
  const navigate = useNavigate()
  const toast = useToast()
  const mounted = useMountedMutation()
  const submittingLock = useRef(false)
  const isEditMode = Boolean(meeting)
  const [initialValues] = useState<MeetingFormValues>(() =>
    meeting ? valuesFromMeeting(meeting) : prefill ? prefill.values : EMPTY_VALUES,
  )
  const [initialLocationPin] = useState<MeetingLocationPin | null>(
    () => meetingLocationPinForValues(initialValues, meeting?.locationPin),
  )
  const draftKey = meetingDraftKey(userId, meeting?.id, prefill)
  const legacyKey = prefill ? undefined : legacyMeetingDraftKey(meeting?.id)
  const [restoredDraft] = useState(() => loadMeetingDraft(draftKey, userId, initialValues, legacyKey))
  const hasStoredDraft = useRef(Boolean(restoredDraft))
  const [values, setValues] = useState<MeetingFormValues>(restoredDraft?.values ?? initialValues)
  const [menuPhotoData, setMenuPhotoData] = useState<string | null | undefined>(restoredDraft?.menuPhotoData)
  const [menuPhoto, setMenuPhoto] = useState<Blob | null | undefined>(() => {
    const data = restoredDraft?.menuPhotoData
    if (data === null) return null
    return isMenuPhotoMockUrl(data) ? new Blob([Uint8Array.from(atob(data.slice('data:image/webp;base64,'.length)), c => c.charCodeAt(0))], { type: 'image/webp' }) : undefined
  })
  const [photoBusy, setPhotoBusy] = useState(false)
  const [photoEncoding, setPhotoEncoding] = useState(false)
  const [photoEditorKey, setPhotoEditorKey] = useState(0)
  const photoRevision = useRef(0)
  const [locationPin, setLocationPin] = useState<MeetingLocationPin | null>(() => {
    if (!restoredDraft) return initialLocationPin
    if (restoredDraft.locationPin !== undefined) return restoredDraft.locationPin
    // 핀 기능 이전 초안은 기존 글의 위치 문구가 같을 때만 기존 핀을 유지합니다.
    return meetingLocationText(restoredDraft.values) === meetingLocationText(initialValues) ? initialLocationPin : null
  })
  const [prefillDetached, setPrefillDetached] = useState(restoredDraft?.prefillDetached ?? false)
  const [showDraftBanner, setShowDraftBanner] = useState(
    () => Boolean(restoredDraft && (
      restoredDraft.prefillDetached || restoredDraft.menuPhotoData !== undefined || !isSameValues(restoredDraft.values, initialValues) ||
      !isSameMeetingLocationPin(locationPin, initialLocationPin)
    )),
  )
  const [hasSubmitted, setHasSubmitted] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  const [leaveModalOpen, setLeaveModalOpen] = useState(false)
  const [leaveError, setLeaveError] = useState('')
  const [discardModal, setDiscardModal] = useState<'reset' | 'empty' | null>(null)
  const [promotionLookup, setPromotionLookup] = useState<PromotionLookup>(
    () => prefill?.promotionId ? { status: 'loading' } : { status: 'ready', promotion: null },
  )
  const [promotionRetry, setPromotionRetry] = useState(0)
  const linkedPromotion = !isEditMode && prefill?.source === 'partner' && !prefillDetached
  const promotionId = linkedPromotion ? prefill?.promotionId : undefined

  useEffect(() => {
    if (!promotionId) return
    let active = true
    lookupPromotion(promotionId)
      .then((promotion) => {
        if (active) setPromotionLookup({ status: 'ready', promotion })
      })
      .catch(() => {
        if (active) setPromotionLookup({ status: 'error' })
      })
    return () => { active = false }
  }, [promotionId, promotionRetry])

  const keepEditingRef = useMemo<RefObject<HTMLElement | null>>(
    () => ({
      get current() {
        return document.getElementById(KEEP_EDITING_BTN_ID)
      },
    }),
    [],
  )

  const minParticipants = meeting ? Math.max(PARTICIPANTS_MIN, meeting.confirmedCount + 1) : PARTICIPANTS_MIN
  const isDirty = menuPhoto !== undefined || prefillDetached || !isSameValues(values, initialValues) ||
    !isSameMeetingLocationPin(locationPin, initialLocationPin)
  const locationReady = Boolean(selectedMeetingRegion(values)) && canSetMeetingLocationPin(values)
  const photoPending = photoBusy || photoEncoding
  const representativeCategory = MENU_CATEGORIES.find(c => c === values.menuCategory && c !== '기타')
  const initialPlaceId = !prefillDetached ? prefill?.restaurantPlaceId : undefined
  const promotion = linkedPromotion && promotionLookup.status === 'ready' ? promotionLookup.promotion : null
  const promotionNote = promotion ? formatPromotionMeetingNote(promotion) : ''
  const promotionIssue = linkedPromotion
    ? promotionLookup.status === 'loading'
      ? '현재 식당 홍보 조건을 확인하고 있어요.'
      : promotionLookup.status === 'error'
        ? '식당 홍보를 조회하지 못했어요. 다시 조회하거나 일반 모임으로 전환해 주세요.'
        : promotionMeetingIssue(values, promotion, promotionToday(), promotion ? promotionMeetingPlace(promotion) : '')
    : null

  useEffect(() => {
    if (isDirty) {
      if (saveMeetingDraft(draftKey, userId, { values, prefillDetached, locationPin, menuPhotoData }, legacyKey) ||
          saveMeetingDraft(draftKey, userId, { values, prefillDetached, locationPin }, legacyKey)) hasStoredDraft.current = true
    } else if (hasStoredDraft.current) {
      removeMeetingDraft(draftKey, userId, legacyKey)
      hasStoredDraft.current = false
    }
  }, [isDirty, draftKey, userId, values, prefillDetached, locationPin, menuPhotoData, legacyKey])

  const changeMenuPhoto = (next: Blob | null | undefined) => {
    const revision = ++photoRevision.current
    setMenuPhoto(next)
    setMenuPhotoData(next === null ? null : undefined)
    setPhotoEncoding(Boolean(next))
    if (next) void next.arrayBuffer().then(buffer => {
      if (mounted.current && revision === photoRevision.current) setMenuPhotoData(menuPhotoMockUrl(new Uint8Array(buffer)))
    }).catch(() => {
      if (mounted.current && revision === photoRevision.current) toast.show({ tone: 'info', message: '사진의 초안 보관은 지원되지 않아요. 이 화면에서 등록하거나 다시 선택해 주세요.' })
    }).finally(() => {
      if (mounted.current && revision === photoRevision.current) setPhotoEncoding(false)
    })
  }

  const clearPhotoDraft = () => {
    changeMenuPhoto(undefined)
    setPhotoBusy(false)
    setPhotoEditorKey(n => n + 1)
  }

  const chooseRegion = (choice: RegionChoice | null) => {
    setSubmitError('')
    const code = choice?.code ?? ''
    const name = choice?.name ?? ''
    if ((values.regionCode !== code || values.region !== name) && locationPin) {
      setLocationPin(null)
      toast.show({ tone: 'info', message: '지역이 변경되어 이전 지도 위치를 해제했어요. 다시 지정해 주세요.' })
    }
    setValues(prev => ({ ...prev, regionCode: code, region: name }))
  }

  const handleClearDraft = () => {
    setSubmitError('')
    removeMeetingDraft(draftKey, userId, legacyKey)
    setValues(initialValues)
    clearPhotoDraft()
    setLocationPin(initialLocationPin)
    setPrefillDetached(false)
    if (prefill?.promotionId) {
      setPromotionLookup({ status: 'loading' })
      setPromotionRetry((n) => n + 1)
    }
    setHasSubmitted(false)
    setShowDraftBanner(false)
    setDiscardModal(null)
    toast.show({ tone: 'info', message: '이 작성 화면의 초안을 지웠어요.' })
  }

  const handleEmptyPrefill = () => {
    setSubmitError('')
    setValues({ ...EMPTY_VALUES })
    clearPhotoDraft()
    setLocationPin(null)
    setPrefillDetached(true)
    setHasSubmitted(false)
    setShowDraftBanner(false)
    setDiscardModal(null)
  }

  const handleDetachRestaurant = () => {
    setSubmitError('')
    if (locationPin?.kind === 'place-link' && locationPin.placeId === prefill?.restaurantPlaceId) setLocationPin(null)
    setPrefillDetached(true)
    toast.show({ tone: 'info', message: '직접 작성한 내용은 유지하고 맛집 링크 후보만 제외했어요.' })
  }

  const handleDetachPromotion = () => {
    setSubmitError('')
    setPrefillDetached(true)
    setHasSubmitted(false)
    toast.show({ tone: 'info', message: '입력 내용은 유지하고 식당 홍보 안내만 제외했어요.' })
  }

  const validate = (note: string) => {
    const next = validateMeetingForm(values, { minParticipants, locationPin, legacyLocation: meeting?.regionCode ? undefined : meeting?.location })
    if (note && descriptionWithPromotion(values.description, note).length > DESCRIPTION_MAX) {
      next.description = `홍보 안내와 모임 소개를 합해 ${DESCRIPTION_MAX}자 이내로 입력해 주세요.`
    }
    return next
  }

  const liveValidation = validate(promotionNote)
  const progress = meetingFormProgress(liveValidation)
  const completedGroups = progress.filter((group) => group.ready).length
  const errors = hasSubmitted ? liveValidation : {}
  const seatCount = Number(values.maxParticipants)
  const perPersonCost = Number(values.estimatedCost)
  const hasCostValue = values.estimatedCost.trim() !== ''
  const errorEntries = FIELD_ORDER.filter(({ field }) => errors[field])

  const updateField = (field: MeetingFormField, nextValue: string) => {
    setSubmitError('')
    if (field === 'place' && values[field] !== nextValue && locationPin) {
      // 위치 문구가 바뀌면 오래된 지도 핀을 자동 재사용하지 않습니다.
      setLocationPin(null)
      toast.show({ tone: 'info', message: '장소 문구가 바뀌어 이전 지도 위치를 해제했어요. 다시 지정해 주세요.' })
    }
    setValues((prev) => ({ ...prev, [field]: nextValue }))
  }

  const updateLocationPin = (pin: MeetingLocationPin | null) => {
    setSubmitError('')
    if (!pin) {
      setLocationPin(null)
      return
    }
    const safePin = meetingLocationPinForValues(values, pin)
    if (!safePin) {
      toast.show({ tone: 'error', message: '공식 지역을 선택하고 장소를 입력한 뒤 올바른 지도 위치를 지정해 주세요.' })
      return
    }
    setLocationPin(safePin)
  }

  const focusFieldById = (id: string) => document.getElementById(id)?.focus()

  const budgetSummaryText =
    liveValidation.maxParticipants || liveValidation.estimatedCost
      ? '인원과 비용을 올바르게 입력하면 예상 총액을 확인할 수 있어요.'
      : !hasCostValue
        ? `호스트 포함 ${seatCount}명 · 예상 비용 미정 (현장 1/N 정산)`
        : perPersonCost === 0
          ? `호스트 포함 ${seatCount}명 · 무료 모임 (참가비 없음)`
          : `1인 ${perPersonCost.toLocaleString('ko-KR')}원 × ${seatCount}명 · 정원 기준 예상 총액 ${(perPersonCost * seatCount).toLocaleString('ko-KR')}원`

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting || submittingLock.current || photoPending) return
    setSubmitError('')

    const nextErrors = validate(promotionNote)
    setHasSubmitted(true)
    const firstError = FIELD_ORDER.find(({ field }) => nextErrors[field])
    if (firstError) {
      focusFieldById(firstError.id)
      return
    }

    let draftPayload = {
      ...valuesToDraft(values, locationPin, meeting?.regionCode ? undefined : meeting?.location),
      ...(menuPhoto !== undefined ? { menuPhoto } : {}),
    }
    submittingLock.current = true
    setIsSubmitting(true)
    try {
      if (linkedPromotion) {
        // 등록 직전에 현재 게시된 조건을 다시 조회합니다. 최대 인원/날짜는
        // 방문 시 적용 확정이 아니며, 최신 홍보 안내를 소개와 별도로 덧붙입니다.
        let latest: RestaurantPromotion | null
        try {
          latest = promotionId ? await lookupPromotion(promotionId) : null
          if (!mounted.current) return
          setPromotionLookup({ status: 'ready', promotion: latest })
        } catch {
          if (!mounted.current) return
          setPromotionLookup({ status: 'error' })
          throw new Error('홍보 조건을 다시 조회하지 못했어요. 다시 시도하거나 일반 모임으로 전환해 주세요.')
        }
        const issue = promotionMeetingIssue(values, latest, promotionToday(), latest ? promotionMeetingPlace(latest) : '')
        if (issue || !latest) {
          throw new Error(issue ?? '홍보 조건을 확인할 수 없어요.')
        }
        const latestNote = formatPromotionMeetingNote(latest)
        if (!promotion || latestNote !== promotionNote) {
          throw new Error('최신 식당 홍보 안내를 확인한 뒤 다시 등록해 주세요.')
        }
        const checkedDescription = descriptionWithPromotion(values.description, latestNote)
        if (checkedDescription.length > DESCRIPTION_MAX) {
          focusFieldById('meeting-description')
          throw new Error(`홍보 안내와 모임 소개를 합해 ${DESCRIPTION_MAX}자 이내로 입력해 주세요.`)
        }
        draftPayload = { ...draftPayload, description: checkedDescription }
      }

      if (meeting) {
        const updated = await repositories.meetings.update(meeting.id, draftPayload)
        if (!mounted.current) return
        removeMeetingDraft(draftKey, userId, legacyKey)
        if (locationPin && !isSameMeetingLocationPin(locationPin, meetingLocationPinForValues(values, updated.locationPin))) {
          toast.show({ tone: 'info', message: '변경사항은 저장됐지만 지도 위치가 해제되었어요. 위치를 다시 지정해 주세요.' })
        } else {
          toast.show({ tone: 'success', message: '변경사항을 저장했어요.' })
        }
        if (updated.menuPhotoCleanupWarning) toast.show({ tone: 'info', message: updated.menuPhotoCleanupWarning })
        navigate(`/meetings/${updated.id}`)
      } else {
        const created = await repositories.meetings.create(userId, draftPayload)
        if (!mounted.current) return
        removeMeetingDraft(draftKey, userId, legacyKey)
        void repositories.analytics.track(
          'meeting_created',
          {
            meetingId: created.id,
            menuCategory: created.menuCategory,
            maxParticipants: created.maxParticipants,
          },
          userId,
        )
        if (locationPin && !isSameMeetingLocationPin(locationPin, meetingLocationPinForValues(values, created.locationPin))) {
          toast.show({ tone: 'info', message: '모임은 등록됐지만 지도 위치는 저장되지 않았어요. 지도 위치를 다시 확인해 주세요.' })
        } else {
          toast.show({ tone: 'success', message: '모임을 등록했어요.' })
        }
        if (created.menuPhotoCleanupWarning) toast.show({ tone: 'info', message: created.menuPhotoCleanupWarning })
        navigate(`/meetings/${created.id}`)
      }
    } catch (error) {
      if (mounted.current) {
        const message =
          error instanceof Error && error.message ? error.message : '저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
        setSubmitError(message)
        setIsSubmitting(false)
      }
    } finally {
      submittingLock.current = false
    }
  }

  const navigateBack = () => {
    const historyIdx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (historyIdx > 0) navigate(-1)
    else navigate('/')
  }

  const handleCancel = () => {
    setLeaveError('')
    if (isDirty && !isSubmitting) setLeaveModalOpen(true)
    else navigateBack()
  }

  return (
    <Card as="section" tone="plain" padding="none" aria-labelledby="meeting-form-title">
      <h2 id="meeting-form-title" className={styles.cardTitle}>
        모임 정보
      </h2>

      <form className={styles.form} noValidate onSubmit={handleSubmit} aria-labelledby="meeting-form-title">
        <div className={styles.formProgress} aria-label="작성 항목 확인">
          <p className={styles.progressCount}>{completedGroups}/3 입력 항목 확인</p>
          <ul className={styles.progressList}>
            {progress.map((group) => (
              <li key={group.id} data-ready={group.ready}>
                <span aria-hidden="true">{group.ready ? '✓' : '○'}</span>
                {group.label}
                <span className="visually-hidden">{group.ready ? ' 입력 확인' : ' 입력 필요'}</span>
              </li>
            ))}
          </ul>
        </div>
        {!prefillDetached && prefill && (
          <div className={styles.draftNotice}>
            <p role="status" className={styles.draftNoticeText}>{prefill.sampleId
              ? '샘플 맛집 정보예요. 실제 약속 장소를 직접 확인해 주세요.'
              : PREFILL_LABELS[prefill.source]}</p>
            {prefill.restaurantPlaceId ? (
              <Button
                variant="ghost"
                size="sm"
                className={styles.draftClear}
                onClick={handleDetachRestaurant}
                disabled={isSubmitting}
              >
                맛집 링크 후보 제외
              </Button>
            ) : prefill.source !== 'partner' && (
              <Button
                variant="ghost"
                size="sm"
                className={styles.draftClear}
                onClick={() => isDirty ? setDiscardModal('empty') : handleEmptyPrefill()}
                disabled={isSubmitting}
              >
                입력값 비우기
              </Button>
            )}
          </div>
        )}
        {linkedPromotion && (
          <div className={styles.draftNotice}>
            <div className={styles.draftNoticeText}>
              {promotion && (
                <>
                  <p>{promotion.restaurantName} · {promotion.address}</p>
                  <p>등록 시 현재 홍보 안내를 모임 소개에 추가해요.</p>
                  <p style={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{promotionNote}</p>
                </>
              )}
              {promotionIssue && <p role="status">{promotionIssue}</p>}
            </div>
            {promotionLookup.status === 'error' && promotionId && (
              <Button
                variant="secondary"
                size="sm"
                disabled={isSubmitting}
                onClick={() => {
                  setPromotionLookup({ status: 'loading' })
                  setPromotionRetry((n) => n + 1)
                }}
              >
                다시 조회
              </Button>
            )}
            <Button variant="secondary" size="sm" disabled={isSubmitting} onClick={handleDetachPromotion}>
              일반 모임으로 전환
            </Button>
          </div>
        )}
        {prefill?.source === 'partner' && prefillDetached && (
          <p role="status" className={styles.draftNoticeText}>식당 홍보 안내 없이 일반 모임으로 작성하고 있어요.</p>
        )}
        {showDraftBanner && (
          <div className={styles.draftNotice}>
            <p role="status" className={styles.draftNoticeText}>이전에 작성하던 내용을 불러왔어요.</p>
            <Button
              variant="ghost"
              size="sm"
              className={styles.draftClear}
              onClick={() => setDiscardModal('reset')}
              disabled={isSubmitting}
            >
              이 초안 지우기
            </Button>
          </div>
        )}
        {errorEntries.length > 0 && (
          <div role="alert" className={styles.errorSummary}>
            <p className={styles.errorSummaryTitle}>입력 내용을 확인해 주세요 ({errorEntries.length}개)</p>
            <ul className={styles.errorSummaryList}>
              {errorEntries.map(({ field, id, label }) => (
                <li key={field}>
                  <a
                    href={`#${id}`}
                    onClick={(event) => {
                      event.preventDefault()
                      focusFieldById(id)
                    }}
                  >
                    {label}: {errors[field]}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className={styles.groups}>
          <div role="group" aria-labelledby="meeting-group-intro" className={styles.group}>
            <h3 id="meeting-group-intro" className={styles.groupTitle}>
              모임 소개
            </h3>
            <div className={styles.groupBody}>
              <Input
                id="meeting-title"
                disabled={isSubmitting}
                label="모임 제목"
                required
                maxLength={TITLE_MAX}
                hint={`${values.title.length}/${TITLE_MAX}자`}
                placeholder="예: 퇴근길 성수 삼겹살"
                value={values.title}
                error={errors.title}
                onChange={(e) => updateField('title', e.target.value)}
              />
              <Select
                id="meeting-menu"
                disabled={isSubmitting}
                label="메뉴 분류"
                required
                options={MENU_SELECT_OPTIONS}
                placeholderOption="메뉴를 선택해 주세요"
                value={values.menuCategory}
                error={errors.menuCategory}
                onChange={(e) => updateField('menuCategory', e.target.value)}
              />
              <Input
                id="meeting-menu-name"
                disabled={isSubmitting}
                label="메뉴 이름 (선택)"
                maxLength={MENU_NAME_MAX}
                placeholder="예: 부타동, 수제버거, 똠얌꿍"
                hint="분류 목록에 없는 음식은 기타를 선택하고 이름을 적어 주세요."
                value={values.menuName}
                error={errors.menuName}
                onChange={(e) => updateField('menuName', e.target.value)}
              />
              {representativeCategory && !values.menuName && !menuPhoto && !(menuPhoto === undefined && meeting?.menuPhotoUrl) && (
                <div className={styles.menuExample}>
                  <CategoryArtwork category={representativeCategory} />
                  <p>메뉴 분류 참고 이미지</p>
                </div>
              )}
              <MenuPhotoEditor
                key={photoEditorKey}
                value={menuPhoto}
                existingUrl={meeting?.menuPhotoUrl}
                disabled={isSubmitting}
                onBusyChange={setPhotoBusy}
                onChange={changeMenuPhoto}
              />
              {menuPhoto && <p className={styles.draftNoticeText}>등록 전 사진은 이 탭의 초안에만 보관해요. 탭을 닫거나 로그아웃하거나 저장 공간이 부족하면 다시 선택해야 해요.</p>}
              <Textarea
                id="meeting-description"
                disabled={isSubmitting}
                label="소개"
                maxLength={DESCRIPTION_MAX}
                hint={promotionNote
                  ? `홍보 안내 포함 · ${descriptionWithPromotion(values.description, promotionNote).length}/${DESCRIPTION_MAX}자`
                  : `선택 · ${values.description.length}/${DESCRIPTION_MAX}자`}
                placeholder="만날 장소, 비용 분담 방법, 모임 분위기를 적어 주세요."
                value={values.description}
                error={errors.description}
                onChange={(e) => updateField('description', e.target.value)}
              />
            </div>
          </div>

          <div role="group" aria-labelledby="meeting-group-when" className={styles.group}>
            <h3 id="meeting-group-when" className={styles.groupTitle}>
              일시 및 장소
            </h3>
            <div className={`${styles.groupBody} ${styles.pairs}`}>
              <RegionPicker
                id="meeting-region"
                disabled={isSubmitting}
                label="지역"
                required
                value={values.regionCode}
                error={errors.region}
                hint={meeting && !values.regionCode && values.region ? `기존 지역: ${values.region} (장소를 바꾸려면 목록에서 새 지역을 선택하세요)` : '시·군·구 또는 읍·면·동을 검색해 목록에서 선택하세요.'}
                onChange={chooseRegion}
              />
              <Input
                id="meeting-place"
                disabled={isSubmitting}
                label="장소"
                required
                placeholder="예: 성수역 2번 출구"
                value={values.place}
                error={errors.place}
                onChange={(e) => updateField('place', e.target.value)}
              />
              <div className={styles.locationPickerSlot}>
                <p className={styles.draftNoticeText}>
                  지역과 장소에 적은 내용과 지도 위치는 모임을 볼 수 있는 모든 사람에게 공개돼요.
                  집 주소 대신 공개된 약속 장소만 사용해 주세요.
                </p>
                <MeetingLocationPicker
                  value={locationPin}
                  onChange={updateLocationPin}
                  initialQuery={[values.region.trim(), values.place.trim()].filter(Boolean).join(' ')}
                  initialPlaceId={initialPlaceId}
                  disabled={isSubmitting || !locationReady}
                />
                {!locationReady ? (
                  <p role="status" className={styles.draftNoticeText}>
                    공식 지역을 선택하고 장소를 직접 입력한 후 지도 위치나 링크를 지정할 수 있어요.
                  </p>
                ) : !locationPin ? (
                  <p role="status" className={styles.draftNoticeText}>
                    지도 위치 미지정 · 지도 없이 직접 작성한 장소 문구만으로도 모임을 등록할 수 있어요.
                  </p>
                ) : (
                  <p role="status" className={styles.draftNoticeText}>
                    {locationPin.kind === 'manual-pin' ? '직접 지정한 지도 위치' : '카카오맵 장소 링크'}가 연결됐어요.
                    지역이나 장소 문구를 변경하면 다시 지정해야 해요.
                  </p>
                )}
              </div>
              <Input
                id="meeting-date"
                disabled={isSubmitting}
                label="날짜"
                required
                type="date"
                min={toLocalDate(new Date())}
                value={values.date}
                error={errors.date}
                onChange={(e) => updateField('date', e.target.value)}
              />
              <Input
                id="meeting-time"
                disabled={isSubmitting}
                label="시간"
                required
                type="time"
                value={values.time}
                error={errors.time}
                onChange={(e) => updateField('time', e.target.value)}
              />
            </div>
          </div>

          <div role="group" aria-labelledby="meeting-group-people" className={styles.group}>
            <h3 id="meeting-group-people" className={styles.groupTitle}>
              인원 및 예상 1/N 비용
            </h3>
            <div className={`${styles.groupBody} ${styles.pairs}`}>
              <Input
                id="meeting-max"
                disabled={isSubmitting}
                label="최대 인원"
                required
                type="number"
                inputMode="numeric"
                min={minParticipants}
                max={PARTICIPANTS_MAX}
                step={1}
                hint={`호스트 포함 ${minParticipants}~${PARTICIPANTS_MAX}명`}
                value={values.maxParticipants}
                error={errors.maxParticipants}
                onChange={(e) => updateField('maxParticipants', e.target.value)}
              />
              <Input
                id="meeting-cost"
                disabled={isSubmitting}
                label="예상 비용 (원, 선택)"
                type="number"
                inputMode="numeric"
                min={0}
                max={COST_MAX}
                step={1}
                hint="1인 기준, 비워 두면 '미정'으로 표시돼요."
                value={values.estimatedCost}
                error={errors.estimatedCost}
                onChange={(e) => updateField('estimatedCost', e.target.value)}
              />
            </div>

            <div className={styles.costPresets} role="group" aria-label="예상 비용 빠른 선택">
              <span className={styles.costPresetLabel}>빠른 선택</span>
              {COST_PRESETS.map((preset) => (
                <Chip
                  key={preset.label}
                  disabled={isSubmitting}
                  pressed={values.estimatedCost.trim() === preset.value}
                  onPressedChange={() => updateField('estimatedCost', preset.value)}
                >
                  {preset.label}
                </Chip>
              ))}
            </div>

            <p className={styles.budget} role="status" aria-atomic="true">
              {budgetSummaryText}
            </p>
          </div>
        </div>

        <CreateGuide variant="inline" />

        {submitError && <p className={styles.submitError} role="alert">{submitError}</p>}
        {isSubmitting && (
          <p className={styles.draftNoticeText} role="status">
            {linkedPromotion ? '현재 홍보 조건과 모임 등록을 확인하는 중이에요.' : '모임 정보를 저장하는 중이에요.'}
          </p>
        )}
        <div className={styles.actions} aria-busy={isSubmitting || undefined}>
          <Button type="submit" disabled={photoPending} loading={isSubmitting} loadingText="저장 중…">
            {isEditMode ? '변경사항 저장' : '모임 등록'}
          </Button>
          <Button variant="secondary" onClick={handleCancel} disabled={isSubmitting || photoPending}>
            취소
          </Button>
        </div>
      </form>

      <Modal
        open={leaveModalOpen}
        onClose={() => setLeaveModalOpen(false)}
        title="작성을 그만둘까요?"
        description="이 작성 화면의 초안을 유지하거나 삭제하고 나갈 수 있어요."
        initialFocusRef={keepEditingRef}
        footer={
          <>
            <Button id={KEEP_EDITING_BTN_ID} variant="secondary" onClick={() => setLeaveModalOpen(false)}>
              계속 작성
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                if ((menuPhoto && !menuPhotoData) || !saveMeetingDraft(draftKey, userId, { values, prefillDetached, locationPin, menuPhotoData }, legacyKey)) {
                  setLeaveError('이 브라우저에 초안을 저장할 수 없어요. 입력 내용을 유지했어요.')
                  return
                }
                setLeaveModalOpen(false)
                navigateBack()
              }}
            >
              초안 유지하고 나가기
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setLeaveModalOpen(false)
                removeMeetingDraft(draftKey, userId, legacyKey)
                navigateBack()
              }}
            >
              초안 삭제하고 나가기
            </Button>
          </>
        }
      >
        {leaveError && <p className={styles.submitError} role="alert">{leaveError}</p>}
      </Modal>
      <Modal
        open={discardModal !== null}
        onClose={() => setDiscardModal(null)}
        title="이 작성 화면의 초안을 지울까요?"
        description="다른 작성 화면의 초안은 유지돼요."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDiscardModal(null)}>계속 작성</Button>
            <Button
              variant="danger"
              onClick={discardModal === 'empty' ? handleEmptyPrefill : handleClearDraft}
            >
              {discardModal === 'empty' ? '입력값 모두 비우기' : '이 초안 삭제'}
            </Button>
          </>
        }
      />
    </Card>
  )
}

/** 수정 모드에서 기존 모임 데이터를 불러오는 동안 표시하는 스켈레톤 */
export function MeetingFormSkeleton() {
  return (
    <Card as="section" tone="plain" padding="none" aria-busy="true">
      <span className="visually-hidden">모임 정보를 불러오는 중</span>
      <div className={styles.form}>
        <Skeleton width="30%" height={24} />
        <div className={styles.groups}>
          {[3, 4, 2].map((count, groupIndex) => (
            <div key={groupIndex} className={styles.group}>
              <Skeleton width="25%" className={styles.skeletonOnSand} />
              <div className={`${styles.groupBody} ${groupIndex > 0 ? styles.pairs : ''}`}>
                {Array.from({ length: count }, (_, idx) => (
                  <div key={idx} className={styles.skeletonField}>
                    <Skeleton width="40%" className={styles.skeletonOnSand} />
                    <Skeleton
                      shape="rect"
                      height={groupIndex === 0 && idx === 2 ? 100 : 44}
                      className={styles.skeletonOnSand}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <Skeleton shape="rect" width={120} height={44} />
      </div>
    </Card>
  )
}
