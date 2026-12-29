import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Calendar, Check, Copy, MapPin, Pencil, Phone, Plus, Store, Tag, Ticket } from 'lucide-react'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CategoryArtwork,
  Chip,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../components/ui'
import { useCurrentUser } from '../features/auth/useCurrentUser'
import { toLocalDate } from '../features/meetings/meetingFormModel'
import { repositories } from '../services'
import {
  MENU_CATEGORIES,
  PROMOTION_BENEFIT_TYPES,
  type MenuCategory,
  type Profile,
  type PromotionBenefitType,
  type PromotionDraft,
  type RestaurantPromotion,
} from '../types/domain'
import styles from '../features/partners/PartnersPage.module.css'

const BENEFIT_LABELS: Record<PromotionBenefitType, string> = {
  DISCOUNT: '할인율',
  FREEBIE: '무료 메뉴/음료',
  GROUP_SET: '단체 특전',
}

const MENU_OPTIONS = [
  { value: '', label: '전체 메뉴' },
  ...MENU_CATEGORIES.map((c) => ({ value: c, label: c })),
]

const FORM_MENU_OPTIONS = MENU_CATEGORIES.map((c) => ({ value: c, label: c }))

const BENEFIT_FILTER_OPTIONS = [
  { value: '', label: '전체 혜택' },
  ...PROMOTION_BENEFIT_TYPES.map((value) => ({ value, label: BENEFIT_LABELS[value] })),
]

const FORM_BENEFIT_OPTIONS = PROMOTION_BENEFIT_TYPES.map((value) => ({ value, label: BENEFIT_LABELS[value] }))

function formatValidUntil(dateStr: string): string {
  return `${dateStr.replace(/-/g, '.')}까지`
}

function getDdayBadge(validUntil: string, isClosed: boolean): { label: string; urgent: boolean } {
  if (isClosed) return { label: '종료', urgent: false }
  const today = new Date(`${toLocalDate(new Date())}T00:00:00`).getTime()
  const target = new Date(`${validUntil}T00:00:00`).getTime()
  const diffDays = Math.round((target - today) / 86_400_000)
  if (diffDays < 0) return { label: '종료', urgent: false }
  if (diffDays === 0) return { label: '오늘 마감', urgent: true }
  return { label: `D-${diffDays}`, urgent: diffDays <= 5 }
}

function buildMeetingLinkFromPromotion(promo: RestaurantPromotion): string {
  const params = new URLSearchParams()
  params.set('from', 'partner')
  params.set('title', `${promo.restaurantName} (${promo.benefitTitle})`)
  params.set('menu', promo.menuCategory)
  params.set('region', promo.region.replace(/·/g, ' ').trim())
  params.set('place', `${promo.restaurantName} (${promo.address})`)
  params.set('min', String(promo.minParticipants))
  params.set(
    'note',
    [
      `[식당 홍보 혜택] ${promo.benefitTitle}`,
      promo.benefitDetail,
      `인증 방법: ${promo.usageGuide}`,
      `유효기간: ${formatValidUntil(promo.validUntil)}`,
    ]
      .filter(Boolean)
      .join('\n'),
  )
  return `/meetings/new?${params.toString()}`
}

function defaultValidUntil(): string {
  const date = new Date()
  date.setDate(date.getDate() + 14)
  return toLocalDate(date)
}

interface FormValues {
  restaurantName: string
  menuCategory: MenuCategory
  region: string
  address: string
  benefitType: PromotionBenefitType
  benefitTitle: string
  benefitDetail: string
  minParticipants: string
  validUntil: string
  usageGuide: string
  contactPhone: string
}

function emptyForm(): FormValues {
  return {
    restaurantName: '',
    menuCategory: '삼겹살',
    region: '',
    address: '',
    benefitType: 'DISCOUNT',
    benefitTitle: '',
    benefitDetail: '',
    minParticipants: '4',
    validUntil: defaultValidUntil(),
    usageGuide: '결제 시 IEUM 모임 채팅방 화면을 제시해 주세요.',
    contactPhone: '',
  }
}

export default function PartnersPage() {
  const { user } = useCurrentUser()
  const toast = useToast()

  const [profileEntry, setProfileEntry] = useState<{ userId: string; profile: Profile | null } | null>(null)
  const [regionQuery, setRegionQuery] = useState('')
  const [menuFilter, setMenuFilter] = useState<MenuCategory | ''>('')
  const [benefitFilter, setBenefitFilter] = useState<PromotionBenefitType | ''>('')
  const [activeOnly, setActiveOnly] = useState(true)
  const [reloadTick, setReloadTick] = useState(0)

  const [listState, setListState] = useState<{
    key: string
    items: RestaurantPromotion[]
    error: string | null
  } | null>(null)

  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<RestaurantPromotion | null>(null)
  const [form, setForm] = useState<FormValues>(emptyForm)
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [copiedId, setCopiedId] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let active = true
    repositories.auth
      .getProfile(user.id)
      .then((p) => {
        if (active) setProfileEntry({ userId: user.id, profile: p })
      })
      .catch(() => {
        if (active) setProfileEntry({ userId: user.id, profile: null })
      })
    return () => {
      active = false
    }
  }, [user])

  const requestKey = `${menuFilter}|${benefitFilter}|${regionQuery.trim()}|${activeOnly ? '1' : '0'}|${reloadTick}`

  useEffect(() => {
    let active = true
    repositories.partners
      .list({
        menuCategory: menuFilter || undefined,
        benefitType: benefitFilter || undefined,
        region: regionQuery.trim() || undefined,
        activeOnly,
      })
      .then((items) => {
        if (active) setListState({ key: requestKey, items, error: null })
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error && error.message ? error.message : '식당 홍보 목록을 불러오지 못했어요.'
        if (active) setListState({ key: requestKey, items: [], error: message })
      })
    return () => {
      active = false
    }
  }, [menuFilter, benefitFilter, regionQuery, activeOnly, requestKey])

  const profile = user && profileEntry?.userId === user.id ? profileEntry.profile : null
  const loading = listState?.key !== requestKey
  const promotions = listState?.key === requestKey ? listState.items : []
  const loadError = listState?.key === requestKey ? listState.error : null
  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), [])

  const openCreateModal = () => {
    setEditing(null)
    setForm(emptyForm())
    setFormError(null)
    setModalOpen(true)
  }

  const openEditModal = (promo: RestaurantPromotion) => {
    setEditing(promo)
    setForm({
      restaurantName: promo.restaurantName,
      menuCategory: promo.menuCategory,
      region: promo.region,
      address: promo.address,
      benefitType: promo.benefitType,
      benefitTitle: promo.benefitTitle,
      benefitDetail: promo.benefitDetail,
      minParticipants: String(promo.minParticipants),
      validUntil: promo.validUntil,
      usageGuide: promo.usageGuide,
      contactPhone: promo.contactPhone ?? '',
    })
    setFormError(null)
    setModalOpen(true)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting) return
    const minCount = Number(form.minParticipants)
    const today = toLocalDate(new Date())

    if (!form.restaurantName.trim()) {
      setFormError('식당 이름을 입력해 주세요.')
      return
    }
    if (!form.region.trim() || form.region.includes('·')) {
      setFormError('지역을 입력해 주세요. (· 기호는 사용할 수 없어요)')
      return
    }
    if (!form.address.trim()) {
      setFormError('상세 주소를 입력해 주세요.')
      return
    }
    if (form.benefitTitle.trim().length < 2) {
      setFormError('혜택 제목을 2자 이상 입력해 주세요.')
      return
    }
    if (!Number.isInteger(minCount) || minCount < 2 || minCount > 10) {
      setFormError('최소 방문 인원은 2~10명 사이의 정수로 입력해 주세요.')
      return
    }
    if (!form.validUntil || (!editing && form.validUntil < today)) {
      setFormError('유효기간은 오늘 이후 날짜로 선택해 주세요.')
      return
    }

    const payload: PromotionDraft = {
      restaurantName: form.restaurantName.trim(),
      menuCategory: form.menuCategory,
      region: form.region.trim(),
      address: form.address.trim(),
      benefitType: form.benefitType,
      benefitTitle: form.benefitTitle.trim(),
      benefitDetail: form.benefitDetail.trim(),
      minParticipants: minCount,
      validUntil: form.validUntil,
      usageGuide: form.usageGuide.trim() || '결제 시 IEUM 모임 채팅방 화면을 제시해 주세요.',
      contactPhone: form.contactPhone.trim() || null,
    }

    setSubmitting(true)
    setFormError(null)
    try {
      if (editing) {
        await repositories.partners.update(editing.id, payload)
        toast.show({ tone: 'success', message: '식당 홍보 정보를 수정했어요.' })
      } else {
        await repositories.partners.create(payload)
        toast.show({ tone: 'success', message: '식당 홍보를 등록했어요.' })
      }
      setModalOpen(false)
      triggerReload()
    } catch (error) {
      setFormError(error instanceof Error && error.message ? error.message : '홍보를 저장하지 못했어요.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleToggleStatus = async (promo: RestaurantPromotion) => {
    const nextStatus = promo.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE'
    try {
      await repositories.partners.setStatus(promo.id, nextStatus)
      toast.show({
        tone: 'success',
        message: nextStatus === 'CLOSED' ? '홍보를 마감 처리했어요.' : '홍보를 다시 열었어요.',
      })
      triggerReload()
    } catch (error) {
      toast.show({
        tone: 'error',
        message: error instanceof Error && error.message ? error.message : '상태를 변경하지 못했어요.',
      })
    }
  }

  const handleCopyBenefit = async (promo: RestaurantPromotion) => {
    const summary = `[IEUM 식당 혜택] ${promo.restaurantName} (${promo.region}) — ${promo.benefitTitle} · ${promo.usageGuide}`
    try {
      await navigator.clipboard.writeText(summary)
      setCopiedId(promo.id)
      toast.show({ tone: 'success', message: '식당 혜택 안내를 복사했어요.' })
      window.setTimeout(() => setCopiedId((prev) => (prev === promo.id ? null : prev)), 1800)
    } catch {
      toast.show({ tone: 'info', message: promo.benefitTitle })
    }
  }

  const isAdmin = profile?.role === 'ADMIN'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h1 className={styles.title}>식당 홍보</h1>
          <p className={styles.subtitle}>
            IEUM 모임으로 방문하면 할인 쿠폰과 단체 혜택을 받을 수 있는 제휴 매장을 모아 보여 드려요.
          </p>
        </div>

        {user ? (
          <Button onClick={openCreateModal} icon={<Store size={18} aria-hidden="true" />}>
            홍보 등록하기
          </Button>
        ) : (
          <ButtonLink to="/profile?redirect=%2Fpartners" variant="secondary" icon={<Store size={18} aria-hidden="true" />}>
            로그인하고 홍보 등록
          </ButtonLink>
        )}
      </header>

      <Card as="section" padding="md" className={styles.filters} aria-label="식당 홍보 필터">
        <div className={styles.filterRow}>
          <Input
            id="partner-region"
            label="지역·매장명 검색"
            placeholder="예: 성수, 강남, 을지로, 홍대"
            value={regionQuery}
            onChange={(e) => setRegionQuery(e.target.value)}
          />
          <Select
            id="partner-menu"
            label="메뉴 카테고리"
            options={MENU_OPTIONS}
            value={menuFilter}
            onChange={(e) => setMenuFilter(e.target.value as MenuCategory | '')}
          />
          <Select
            id="partner-benefit"
            label="혜택 유형"
            options={BENEFIT_FILTER_OPTIONS}
            value={benefitFilter}
            onChange={(e) => setBenefitFilter(e.target.value as PromotionBenefitType | '')}
          />
        </div>

        <div className={styles.chipRow}>
          <span className={styles.filterLabel}>상태</span>
          <Chip size="sm" pressed={activeOnly} onPressedChange={setActiveOnly}>
            진행 중인 혜택만 보기
          </Chip>
          {(regionQuery || menuFilter || benefitFilter || !activeOnly) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setRegionQuery('')
                setMenuFilter('')
                setBenefitFilter('')
                setActiveOnly(true)
              }}
            >
              필터 초기화
            </Button>
          )}
        </div>
      </Card>

      <div className={styles.summaryRow}>
        <span role="status" aria-live="polite">
          총 {promotions.length}개의 식당 혜택
        </span>
        <span>유효기간이 지난 혜택은 자동으로 종료 표시돼요.</span>
      </div>

      {loadError ? (
        <Card padding="lg" className={styles.page}>
          <p role="alert" className={styles.errorText}>
            {loadError}
          </p>
          <div>
            <Button variant="secondary" onClick={triggerReload}>
              다시 시도
            </Button>
          </div>
        </Card>
      ) : loading ? (
        <div className={styles.grid} aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Card key={i} padding="md">
              <Skeleton width="100%" height={150} shape="rect" />
              <Skeleton width="45%" height={20} />
              <Skeleton width="80%" height={24} />
              <Skeleton width="100%" height={44} />
            </Card>
          ))}
        </div>
      ) : promotions.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            title="조건에 맞는 식당 혜택이 없어요"
            description="다른 지역이나 메뉴를 선택하거나 진행 중인 혜택 필터를 해제해 보세요."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setRegionQuery('')
                  setMenuFilter('')
                  setBenefitFilter('')
                  setActiveOnly(false)
                }}
              >
                전체 혜택 보기
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className={styles.grid}>
          {promotions.map((promo, index) => {
            const isClosed = promo.status === 'CLOSED'
            const canManage = Boolean(user && (promo.ownerId === user.id || isAdmin))
            const isExpired = promo.validUntil < toLocalDate(new Date())
            const dday = getDdayBadge(promo.validUntil, isClosed)
            const copied = copiedId === promo.id

            return (
              <Card
                key={promo.id}
                as="li"
                padding="none"
                style={{ animationDelay: `${Math.min(index * 45, 220)}ms` }}
                className={`${styles.card} ${isClosed ? styles.cardClosed : ''}`}
              >
                <div className={styles.artworkWrap}>
                  <CategoryArtwork category={promo.menuCategory} className={styles.artwork} />
                  <span className={`${styles.ddayPill} ${dday.urgent ? styles.ddayUrgent : ''}`}>{dday.label}</span>
                </div>

                <div className={styles.cardBody}>
                  <div className={styles.cardTop}>
                    <div className={styles.badges}>
                      <Badge variant={isClosed ? 'closed' : 'open'}>{isClosed ? '종료' : '진행 중'}</Badge>
                      <Badge variant="neutral">{BENEFIT_LABELS[promo.benefitType]}</Badge>
                      <Badge variant="pending">{promo.minParticipants}인 이상</Badge>
                      <Badge variant="neutral">{promo.menuCategory}</Badge>
                    </div>

                    <p className={styles.storeName}>
                      {promo.restaurantName} · {promo.region}
                    </p>
                    <h2 className={styles.benefitTitle}>{promo.benefitTitle}</h2>
                    {promo.benefitDetail && <p className={styles.benefitDetail}>{promo.benefitDetail}</p>}

                    <ul className={styles.metaList}>
                      <li className={styles.metaItem}>
                        <MapPin size={14} aria-hidden="true" className={styles.metaIcon} />
                        <span>{promo.address}</span>
                      </li>
                      <li className={styles.metaItem}>
                        <Calendar size={14} aria-hidden="true" className={styles.metaIcon} />
                        <span>{formatValidUntil(promo.validUntil)}</span>
                      </li>
                      {promo.contactPhone && (
                        <li className={styles.metaItem}>
                          <Phone size={14} aria-hidden="true" className={styles.metaIcon} />
                          <span>{promo.contactPhone}</span>
                        </li>
                      )}
                    </ul>

                    <p className={styles.usageGuide}>
                      <Ticket size={13} aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 6 }} />
                      {promo.usageGuide}
                    </p>
                  </div>

                  <div className={styles.cardActions}>
                    {!isClosed ? (
                      <>
                        <ButtonLink
                          to={buildMeetingLinkFromPromotion(promo)}
                          size="sm"
                          icon={<Plus size={16} aria-hidden="true" />}
                        >
                          이 식당 혜택으로 모임 만들기
                        </ButtonLink>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                          onClick={() => void handleCopyBenefit(promo)}
                        >
                          {copied ? '복사됨' : '혜택 복사'}
                        </Button>
                      </>
                    ) : (
                      <Badge variant="closed">종료된 혜택이에요</Badge>
                    )}

                    {canManage && (
                      <div className={styles.ownerActions}>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={<Pencil size={14} aria-hidden="true" />}
                          onClick={() => openEditModal(promo)}
                        >
                          수정
                        </Button>
                        {!isExpired && (
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<Tag size={14} aria-hidden="true" />}
                            onClick={() => void handleToggleStatus(promo)}
                          >
                            {promo.status === 'ACTIVE' ? '마감' : '재개'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </ul>
      )}

      <Modal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editing ? '식당 홍보 수정' : '식당 홍보 등록하기'}
        description="IEUM 모임 방문 고객에게 제공할 할인이나 단체 혜택을 등록해 주세요."
      >
        <form className={styles.form} onSubmit={handleSubmit} noValidate>
          {formError && (
            <p role="alert" className={styles.errorText}>
              {formError}
            </p>
          )}
          <div className={styles.pairs}>
            <Input
              id="promo-store"
              label="식당 이름"
              required
              maxLength={60}
              placeholder="예: 성수 연무장 돼지집"
              value={form.restaurantName}
              onChange={(e) => setForm((prev) => ({ ...prev, restaurantName: e.target.value }))}
            />
            <Select
              id="promo-menu"
              label="메뉴 카테고리"
              required
              options={FORM_MENU_OPTIONS}
              value={form.menuCategory}
              onChange={(e) => setForm((prev) => ({ ...prev, menuCategory: e.target.value as MenuCategory }))}
            />
          </div>

          <div className={styles.pairs}>
            <Input
              id="promo-region"
              label="지역"
              required
              maxLength={40}
              placeholder="예: 서울 성수"
              value={form.region}
              onChange={(e) => setForm((prev) => ({ ...prev, region: e.target.value }))}
            />
            <Input
              id="promo-address"
              label="상세 주소"
              required
              maxLength={120}
              placeholder="예: 서울 성동구 연무장길 41"
              value={form.address}
              onChange={(e) => setForm((prev) => ({ ...prev, address: e.target.value }))}
            />
          </div>

          <div className={styles.pairs}>
            <Select
              id="promo-type"
              label="혜택 유형"
              required
              options={FORM_BENEFIT_OPTIONS}
              value={form.benefitType}
              onChange={(e) => setForm((prev) => ({ ...prev, benefitType: e.target.value as PromotionBenefitType }))}
            />
            <Input
              id="promo-min"
              label="최소 방문 인원"
              required
              type="number"
              inputMode="numeric"
              min={2}
              max={10}
              step={1}
              value={form.minParticipants}
              onChange={(e) => setForm((prev) => ({ ...prev, minParticipants: e.target.value }))}
            />
          </div>

          <Input
            id="promo-title"
            label="혜택 제목"
            required
            maxLength={80}
            placeholder="예: 4인 이상 모임 방문 시 음료 2병 무료"
            value={form.benefitTitle}
            onChange={(e) => setForm((prev) => ({ ...prev, benefitTitle: e.target.value }))}
          />

          <Textarea
            id="promo-detail"
            label="혜택 상세 설명"
            maxLength={500}
            placeholder="적용 시간대, 메뉴 조건 등 자세한 내용을 적어 주세요."
            value={form.benefitDetail}
            onChange={(e) => setForm((prev) => ({ ...prev, benefitDetail: e.target.value }))}
          />

          <div className={styles.pairs}>
            <Input
              id="promo-valid"
              label="유효기간"
              required
              type="date"
              min={editing ? undefined : toLocalDate(new Date())}
              value={form.validUntil}
              onChange={(e) => setForm((prev) => ({ ...prev, validUntil: e.target.value }))}
            />
            <Input
              id="promo-phone"
              label="매장 연락처 (선택)"
              maxLength={30}
              placeholder="예: 02-462-1180"
              value={form.contactPhone}
              onChange={(e) => setForm((prev) => ({ ...prev, contactPhone: e.target.value }))}
            />
          </div>

          <Input
            id="promo-guide"
            label="사용 조건 / 인증 안내"
            maxLength={300}
            placeholder="결제 시 IEUM 모임 채팅방 화면을 제시해 주세요."
            value={form.usageGuide}
            onChange={(e) => setForm((prev) => ({ ...prev, usageGuide: e.target.value }))}
          />

          <div className={styles.modalActions}>
            <Button variant="secondary" onClick={() => setModalOpen(false)} disabled={submitting}>
              취소
            </Button>
            <Button type="submit" loading={submitting} loadingText="저장 중…">
              {editing ? '수정 저장' : '홍보 등록'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
