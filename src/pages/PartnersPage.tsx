import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Calendar, Check, ChevronDown, Copy, X, MapPin, Pencil, Phone, Plus, Store, Tag, Ticket } from 'lucide-react'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CategoryArtwork,
  Chip,
  EmptyState,
  FilterSelect,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
} from '../components/ui'
import { useCurrentUser } from '../features/auth/useCurrentUser'
import { useMountedMutation } from '../features/auth/useMountedMutation'
import { buildMeetingLinkFromPromotion, DEFAULT_PROMOTION_GUIDE, formatPromotionMeetingNote, promotionToday } from '../features/partners/promotionMeeting'
import { dataSourceMode, repositories } from '../services'
import {
  MENU_CATEGORIES,
  PROMOTION_BENEFIT_TYPES,
  type AuthUser,
  type MenuCategory,
  type Profile,
  type PromotionBenefitType,
  type PromotionDraft,
  type RestaurantPromotion,
} from '../types/domain'
import { DemoPromotionGallery } from '../features/partners/DemoPromotionGallery'
import styles from '../features/partners/PartnersPage.module.css'

const BENEFIT_LABELS: Record<PromotionBenefitType, string> = {
  DISCOUNT: '할인율',
  FREEBIE: '무료 메뉴/음료',
  GROUP_SET: '단체 특전',
}

const MENU_OPTIONS = [
  ...MENU_CATEGORIES.map((c) => ({ value: c, label: c })),
]

const FORM_MENU_OPTIONS = MENU_CATEGORIES.map((c) => ({ value: c, label: c }))

const BENEFIT_FILTER_OPTIONS = [
  ...PROMOTION_BENEFIT_TYPES.map((value) => ({ value, label: BENEFIT_LABELS[value] })),
]

const FORM_BENEFIT_OPTIONS = PROMOTION_BENEFIT_TYPES.map((value) => ({ value, label: BENEFIT_LABELS[value] }))

function formatValidUntil(dateStr: string): string {
  return `${dateStr.replace(/-/g, '.')}까지`
}

function getDdayBadge(validUntil: string, isClosed: boolean): { label: string; urgent: boolean } {
  if (isClosed) return { label: '종료', urgent: false }
  const today = Date.parse(promotionToday())
  const target = Date.parse(validUntil)
  const diffDays = Math.round((target - today) / 86_400_000)
  if (diffDays < 0) return { label: '종료', urgent: false }
  if (diffDays === 0) return { label: '오늘 마감', urgent: true }
  return { label: `D-${diffDays}`, urgent: diffDays <= 5 }
}

function defaultValidUntil(): string {
  return promotionToday(new Date(Date.now() + 14 * 86_400_000))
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
    usageGuide: DEFAULT_PROMOTION_GUIDE,
    contactPhone: '',
  }
}

export default function PartnersPage() {
  const { user } = useCurrentUser()
  return <PartnersContent key={user?.id ?? 'visitor'} user={user} />
}

function PartnersContent({ user }: { user: AuthUser | null }) {
  const toast = useToast()
  const mounted = useMountedMutation()

  const [profileEntry, setProfileEntry] = useState<{ userId: string; profile: Profile | null } | null>(null)
  const [regionQuery, setRegionQuery] = useState('')
  const [menuFilter, setMenuFilter] = useState<MenuCategory | ''>('')
  const [benefitFilter, setBenefitFilter] = useState<PromotionBenefitType | ''>('')
  const [activeOnly, setActiveOnly] = useState(true)
  const [moreFilters, setMoreFilters] = useState(false)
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
  const [pendingStatusId, setPendingStatusId] = useState<string | null>(null)
  const [statusTarget, setStatusTarget] = useState<RestaurantPromotion | null>(null)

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
  const appliedCount = Number(Boolean(regionQuery.trim())) + Number(Boolean(menuFilter)) + Number(Boolean(benefitFilter)) + Number(!activeOnly)
  const focusSearch = () => document.getElementById('partner-region')?.focus({ preventScroll: true })
  const resetFilters = () => {
    setRegionQuery('')
    setMenuFilter('')
    setBenefitFilter('')
    setActiveOnly(true)
    focusSearch()
  }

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
    if (submitting || !user) return
    const expectedUserId = user.id
    const minCount = Number(form.minParticipants)
    const today = promotionToday()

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
      usageGuide: form.usageGuide.trim() || DEFAULT_PROMOTION_GUIDE,
      contactPhone: form.contactPhone.trim() || null,
    }

    setSubmitting(true)
    setFormError(null)
    try {
      if (editing) {
        await repositories.partners.update(editing.id, payload, { expectedUserId })
        if (!mounted.current) return
        toast.show({ tone: 'success', message: '식당 홍보 정보를 수정했어요.' })
      } else {
        await repositories.partners.create(payload, { expectedUserId })
        if (!mounted.current) return
        toast.show({ tone: 'success', message: dataSourceMode === 'mock' ? '체험용 홍보를 이 브라우저에 저장했어요.' : '미확인 홍보가 공개 목록에 등록됐어요.' })
      }
      setModalOpen(false)
      triggerReload()
    } catch (error) {
      if (mounted.current) setFormError(error instanceof Error && error.message ? error.message : '홍보를 저장하지 못했어요.')
    } finally {
      if (mounted.current) setSubmitting(false)
    }
  }

  const handleToggleStatus = async (promo: RestaurantPromotion) => {
    if (!user || pendingStatusId) return
    const nextStatus = promo.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE'
    setPendingStatusId(promo.id)
    try {
      const saved = await repositories.partners.setStatus(promo.id, nextStatus, { expectedUserId: user.id })
      if (!mounted.current) return
      toast.show({
        tone: 'success',
        message: saved.status === 'CLOSED' ? '홍보가 종료 상태예요.' : '홍보를 다시 열었어요.',
      })
      setStatusTarget(null)
      triggerReload()
      window.requestAnimationFrame(focusSearch)
    } catch (error) {
      if (mounted.current) toast.show({
        tone: 'error',
        message: error instanceof Error && error.message ? error.message : '상태를 변경하지 못했어요.',
      })
    } finally {
      if (mounted.current) setPendingStatusId(null)
    }
  }

  const handleCopyBenefit = async (promo: RestaurantPromotion) => {
    const summary = `${promo.restaurantName} (${promo.region})\n${formatPromotionMeetingNote(promo)}`
    try {
      await navigator.clipboard.writeText(summary)
      if (!mounted.current) return
      setCopiedId(promo.id)
      toast.show({ tone: 'success', message: '식당 혜택 안내를 복사했어요.' })
      window.setTimeout(() => { if (mounted.current) setCopiedId((prev) => (prev === promo.id ? null : prev)) }, 1800)
    } catch {
      if (mounted.current) toast.show({ tone: 'info', message: promo.benefitTitle })
    }
  }

  const isAdmin = profile?.role === 'ADMIN'

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h1 className={styles.title}>식당 홍보</h1>
          <p className={styles.subtitle}>이용자가 등록한 단체 할인·혜택이에요. IEUM이 인증한 제휴가 아니며 방문 전 매장에 직접 확인해 주세요.</p>
          {dataSourceMode === 'mock' && <p className={styles.demoNotice}>체험용 가상 혜택이에요. 실제 매장에 방문하거나 연락하지 마세요.</p>}
        </div>

        {user ? (
          <Button variant="secondary" onClick={openCreateModal} icon={<Store size={18} aria-hidden="true" />}>
            매장 홍보 등록하기
          </Button>
        ) : (
          <ButtonLink to="/profile?redirect=%2Fpartners" variant="secondary" icon={<Store size={18} aria-hidden="true" />}>
            로그인하고 홍보 등록
          </ButtonLink>
        )}
      </header>

      <Card as="section" padding="md" className={styles.filters} aria-label="식당 홍보 필터">
        <div className={styles.filterSearch}>
          <Input
            id="partner-region"
            label="지역·매장명 검색"
            placeholder="예: 성수, 강남, 을지로, 홍대"
            value={regionQuery}
            onChange={(e) => setRegionQuery(e.target.value)}
          />
          <Button variant="secondary" size="sm" className={styles.filterToggle} aria-expanded={moreFilters} aria-controls="partner-extra-filters" onClick={() => setMoreFilters((shown) => !shown)} icon={<ChevronDown className={styles.filterChevron} size={16} aria-hidden="true" />}>{moreFilters ? '닫기' : appliedCount ? `필터 (${appliedCount})` : '필터'}</Button>
        </div>
        <div id="partner-extra-filters" className={`${styles.filterExtras} ${!moreFilters ? styles.filterExtrasCollapsed : ''}`}>
          <div className={styles.filterClip}>
            <div className={styles.filterBody}>
              <div className={styles.filterRow}>
                <FilterSelect
                  id="partner-menu"
                  label="메뉴 카테고리"
                  placeholderOption="전체 메뉴"
                  options={MENU_OPTIONS}
                  value={menuFilter}
                  onValueChange={(value) => setMenuFilter(value as MenuCategory | '')}
                />
                <FilterSelect
                  id="partner-benefit"
                  label="혜택 유형"
                  placeholderOption="전체 혜택"
                  options={BENEFIT_FILTER_OPTIONS}
                  value={benefitFilter}
                  onValueChange={(value) => setBenefitFilter(value as PromotionBenefitType | '')}
                />
              </div>
              {user && (
                <div className={styles.chipRow}>
                  <span className={styles.filterLabel}>상태</span>
                  <Chip size="sm" pressed={!activeOnly} onPressedChange={(showClosed) => setActiveOnly(!showClosed)}>
                    {isAdmin ? '종료 혜택 포함(관리용)' : '종료된 내 홍보도 보기'}
                  </Chip>
                </div>
              )}
            </div>
          </div>
        </div>
        {appliedCount > 0 && (
          <div className={styles.activeFilters} role="group" aria-label="적용된 홍보 필터">
            {regionQuery.trim() && <button type="button" className={styles.filterToken} aria-label="지역·매장명 필터 해제"
              onClick={() => { setRegionQuery(''); focusSearch() }}>
              {regionQuery.trim()} <X size={13} aria-hidden="true" />
            </button>}
            {menuFilter && <button key={menuFilter} type="button" className={styles.filterToken} aria-label="메뉴 필터 해제"
              onClick={() => { setMenuFilter(''); focusSearch() }}>
              {menuFilter} <X size={13} aria-hidden="true" />
            </button>}
            {benefitFilter && <button key={benefitFilter} type="button" className={styles.filterToken} aria-label="혜택 유형 필터 해제"
              onClick={() => { setBenefitFilter(''); focusSearch() }}>
              {BENEFIT_LABELS[benefitFilter]} <X size={13} aria-hidden="true" />
            </button>}
            {!activeOnly && <button type="button" className={styles.filterToken} aria-label="종료 혜택 포함 필터 해제"
              onClick={() => { setActiveOnly(true); focusSearch() }}>
              종료 포함 <X size={13} aria-hidden="true" />
            </button>}
            <Button variant="ghost" size="sm" onClick={resetFilters}>필터 초기화</Button>
          </div>
        )}
      </Card>

      <div className={styles.summaryRow} data-loading={loading ? 'true' : undefined}>
        <span role="status" aria-live="polite" aria-atomic="true">
          {appliedCount > 0 ? `필터 ${appliedCount}개 · ` : '필터 없음 · '}
          {loading ? '조건에 맞는 혜택을 찾는 중…' : loadError ? '목록을 불러오지 못했어요' : `총 ${promotions.length}개의 식당 혜택`}
        </span>
        <span>유효기간은 한국 시간 기준이에요.</span>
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
              <Skeleton width="65%" height={24} shape="rect" />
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
            description="다른 지역이나 메뉴를 선택하거나 필터를 초기화해 보세요."
            action={
              <Button
                variant="secondary"
                onClick={resetFilters}
              >
                진행 중인 혜택 전체 보기
              </Button>
            }
          />
        </Card>
      ) : (
        <ul className={styles.grid}>
          {promotions.map((promo) => {
            const isExpired = promo.validUntil < promotionToday()
            const isClosed = promo.status === 'CLOSED' || isExpired
            const canManage = Boolean(user && (promo.ownerId === user.id || isAdmin))
            const dday = getDdayBadge(promo.validUntil, isClosed)
            const copied = copiedId === promo.id

            return (
              <Card
                key={promo.id}
                as="li"
                padding="none"
                className={`${styles.card} ${isClosed ? styles.cardClosed : ''}`}
              >
                <div className={styles.cardBody}>
                  <div className={styles.cardTop}>
                    <div className={styles.cardHeading}>
                      <div className={styles.benefitCopy}>
                        <div className={styles.badges}>
                          <Badge variant={isClosed ? 'closed' : 'open'}>{isClosed ? '종료' : '진행 중'}</Badge>
                          <Badge variant="neutral">{dataSourceMode === 'mock' ? '가상 예시' : '미확인'}</Badge>
                        </div>
                        <h2 className={styles.benefitTitle}>{promo.benefitTitle}</h2>
                        <p className={styles.storeName}>{promo.restaurantName} · {promo.region}</p>
                      </div>
                      <CategoryArtwork category={promo.menuCategory} className={styles.artwork} />
                    </div>
                    <div className={styles.badges}>
                      <Badge variant="pending">{promo.minParticipants}인 이상</Badge>
                      <Badge variant="neutral">{BENEFIT_LABELS[promo.benefitType]}</Badge>
                      <span className={`${styles.ddayPill} ${dday.urgent ? styles.ddayUrgent : ''}`}>{dday.label}</span>
                    </div>
                    <div className={styles.metaItem}>
                      <Calendar size={14} aria-hidden="true" className={styles.metaIcon} />
                      <span>{formatValidUntil(promo.validUntil)}</span>
                    </div>
                  </div>

                  <div className={styles.cardActions}>
                    {!isClosed ? (
                      <>
                        <ButtonLink
                          to={buildMeetingLinkFromPromotion(promo)}
                          size="sm"
                          icon={<Plus size={16} aria-hidden="true" />}
                        >
                          이 식당으로 모임 만들기
                        </ButtonLink>
                        <Button
                          variant="ghost"
                          size="sm"
                          icon={copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                          data-copied={copied ? 'true' : undefined}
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
                            disabled={pendingStatusId !== null}
                            onClick={() => setStatusTarget(promo)}
                          >
                            {promo.status === 'ACTIVE' ? '마감' : '재개'}
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                  <details className={styles.details}>
                    <summary>
                      <span>매장 위치·혜택 조건 보기</span>
                      <ChevronDown size={17} aria-hidden="true" />
                    </summary>
                    <div className={styles.detailsBody}>
                    {promo.benefitDetail && <p className={styles.benefitDetail}>{promo.benefitDetail}</p>}
                    <ul className={styles.metaList}>
                      <li className={styles.metaItem}><MapPin size={14} aria-hidden="true" className={styles.metaIcon} /><span>{promo.address}</span></li>
                      {promo.contactPhone && <li className={styles.metaItem}><Phone size={14} aria-hidden="true" className={styles.metaIcon} /><span>등록된 미확인 연락처: {promo.contactPhone}</span></li>}
                    </ul>
                    <p className={styles.usageGuide}><Ticket size={13} aria-hidden="true" /> 등록자가 제공한 조건: {promo.usageGuide}</p>
                    <p className={styles.safeContact}>매장 공식 연락처로 조건을 재확인하세요. 채팅방 내용·참가자 개인정보를 보여주지 마세요.</p>
                    </div>
                  </details>
                </div>
              </Card>
            )
          })}
        </ul>
      )}

      <DemoPromotionGallery initialExpanded={dataSourceMode !== 'mock'} filter={{ region: regionQuery.trim() || undefined, menuCategory: menuFilter || undefined, benefitType: benefitFilter || undefined, activeOnly }} />

      <Modal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editing ? '식당 홍보 수정' : '식당 홍보 등록하기'}
        description={dataSourceMode === 'mock' ? '체험용 가상 데이터만 입력해 주세요. 실제 매장이나 연락처 정보를 입력하지 마세요.' : '등록 내용은 공개되며 IEUM 인증이 아니에요. 매장 홍보 권한을 갖고 있고 공개에 동의한 정보만 입력해 주세요.'}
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
              min={editing ? undefined : promotionToday()}
              value={form.validUntil}
              onChange={(e) => setForm((prev) => ({ ...prev, validUntil: e.target.value }))}
            />
            <Input
              id="promo-phone"
              label="공개된 매장 업무용 연락처 (선택)"
              hint="개인 휴대전화 등 비공개 번호는 입력하지 마세요."
              maxLength={30}
              placeholder="예: 02-462-1180"
              value={form.contactPhone}
              onChange={(e) => setForm((prev) => ({ ...prev, contactPhone: e.target.value }))}
            />
          </div>

          <Input
            id="promo-guide"
            label="매장 이용 조건"
            hint="채팅방 화면·참가자 개인정보 공개를 요구하지 마세요."
            maxLength={300}
            placeholder={DEFAULT_PROMOTION_GUIDE}
            value={form.usageGuide}
            onChange={(e) => setForm((prev) => ({ ...prev, usageGuide: e.target.value }))}
          />

          <section className={styles.preview} aria-label="홍보 내용 미리보기">
            <span className={styles.filterLabel}>등록 내용 미리보기 (아직 공개되지 않았어요)</span>
            <div className={styles.previewLayout}>
              <div className={styles.benefitCopy}>
                <strong>{form.benefitTitle.trim() || '혜택 제목을 입력해 주세요'}</strong>
                <span>{form.restaurantName.trim() || '식당 이름'} · {form.region.trim() || '지역'}</span>
                <div className={styles.badges}>
                  <Badge variant="neutral">{BENEFIT_LABELS[form.benefitType]}</Badge>
                  {form.minParticipants && <Badge variant="pending">{form.minParticipants}인 이상</Badge>}
                </div>
                {form.validUntil && <span>{formatValidUntil(form.validUntil)}</span>}
              </div>
              <CategoryArtwork category={form.menuCategory} className={styles.previewArtwork} />
            </div>
          </section>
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

      <Modal
        open={statusTarget !== null}
        onClose={() => { if (!pendingStatusId) setStatusTarget(null) }}
        title={statusTarget?.status === 'ACTIVE' ? '홍보를 마감할까요?' : '홍보를 다시 열까요?'}
        description={statusTarget?.status === 'ACTIVE'
          ? '마감하면 진행 중 혜택 목록에서 숨겨져요. 유효기간 안에는 다시 열 수 있어요.'
          : '재개하면 유효기간 내 혜택이 공개 목록에 다시 표시돼요.'}
        footer={<>
          <Button variant="secondary" disabled={pendingStatusId !== null} onClick={() => setStatusTarget(null)}>취소</Button>
          <Button variant={statusTarget?.status === 'ACTIVE' ? 'danger' : 'primary'}
            loading={pendingStatusId !== null} loadingText="변경 중…"
            onClick={() => { if (statusTarget) void handleToggleStatus(statusTarget) }}>
            {statusTarget?.status === 'ACTIVE' ? '마감 확정' : '재개 확정'}
          </Button>
        </>}
      >
        {statusTarget && <div className={styles.confirmSummary}>
          <strong>{statusTarget.benefitTitle}</strong>
          <span>{statusTarget.restaurantName} · {statusTarget.region}</span>
        </div>}
      </Modal>
    </div>
  )
}
