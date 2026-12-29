import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, CheckCircle2, ChevronRight, Clock, Eye, Lock, MessageSquarePlus, Pencil, ShieldCheck } from 'lucide-react'
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  Chip,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
  useToast,
  type BadgeVariant,
} from '../components/ui'
import { useCurrentUser } from '../features/auth/useCurrentUser'
import { useMountedMutation } from '../features/auth/useMountedMutation'
import { dataSourceMode, repositories } from '../services'
import {
  INQUIRY_CATEGORIES,
  type Inquiry,
  type InquiryCategory,
  type InquiryStatus,
  type Profile,
  type AuthUser,
} from '../types/domain'
import { FilterChoiceRail } from '../features/discovery/FilterChoiceRail'
import styles from '../features/support/SupportPage.module.css'

const CATEGORY_LABELS: Record<InquiryCategory, string> = {
  SUGGESTION: '건의사항',
  BUG: '오류 제보',
  SAFETY: '안전/신고',
  PARTNER: '제휴 문의',
  ETC: '기타',
}

const CATEGORY_OPTIONS = INQUIRY_CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] }))

const STATUS_META: Record<InquiryStatus, { label: string; variant: BadgeVariant }> = {
  RECEIVED: { label: '접수됨', variant: 'neutral' },
  IN_REVIEW: { label: '검토 중', variant: 'pending' },
  ANSWERED: { label: '답변 완료', variant: 'open' },
}

const STATUS_STEPS: readonly { status: InquiryStatus; label: string; icon: typeof Clock }[] = [
  { status: 'RECEIVED', label: '접수됨', icon: Clock },
  { status: 'IN_REVIEW', label: '검토 중', icon: Eye },
  { status: 'ANSWERED', label: '답변 완료', icon: CheckCircle2 },
]

function statusStepIndex(status: InquiryStatus): number {
  return STATUS_STEPS.findIndex((s) => s.status === status)
}

const STATUS_OPTIONS: { value: InquiryStatus; label: string }[] = [
  { value: 'RECEIVED', label: '접수됨' },
  { value: 'IN_REVIEW', label: '검토 중' },
  { value: 'ANSWERED', label: '답변 완료' },
]

const dateTimeFormat = new Intl.DateTimeFormat('ko-KR', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
})

function formatDateTime(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? iso : dateTimeFormat.format(date)
}

function AdminReplyForm({
  inquiry,
  asAdmin,
  expectedUserId,
  onSaved,
}: {
  inquiry: Inquiry
  asAdmin: boolean
  expectedUserId: string
  onSaved: (updated: Inquiry) => void
}) {
  const toast = useToast()
  const mounted = useMountedMutation()
  const [replyStatus, setReplyStatus] = useState<InquiryStatus>(
    inquiry.status === 'RECEIVED' ? 'ANSWERED' : inquiry.status,
  )
  const [replyText, setReplyText] = useState(inquiry.adminReply ?? '')
  const [replySubmitting, setReplySubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (replySubmitting) return
    const trimmed = replyText.trim()
    if (replyStatus === 'ANSWERED' && !trimmed) {
      toast.show({ tone: 'error', message: '답변 완료로 저장하려면 공식 답변 내용을 입력해 주세요.' })
      return
    }
    setReplySubmitting(true)
    try {
      const updated = await repositories.support.reply(inquiry.id, replyStatus, trimmed || null, { asAdmin, expectedUserId })
      if (!mounted.current) return
      onSaved(updated)
      toast.show({ tone: 'success', message: dataSourceMode === 'mock' ? '시연용 답변과 상태를 저장했어요.' : '관리자 답변 및 상태를 저장했어요.' })
    } catch (error) {
      if (!mounted.current) return
      toast.show({
        tone: 'error',
        message: error instanceof Error && error.message ? error.message : '답변을 저장하지 못했어요.',
      })
    } finally {
      if (mounted.current) setReplySubmitting(false)
    }
  }

  return (
    <form className={styles.replyForm} onSubmit={handleSubmit}>
      <Select
        id="inquiry-admin-status"
        label="처리 상태 변경"
        options={STATUS_OPTIONS}
        value={replyStatus}
        onChange={(e) => setReplyStatus(e.target.value as InquiryStatus)}
      />
      <Textarea
        id="inquiry-admin-reply"
        label={dataSourceMode === 'mock' ? '시연용 답변' : '관리자 공식 답변'}
        maxLength={2000}
        hint={`${replyText.length}/2,000자`}
        placeholder={dataSourceMode === 'mock' ? '가상의 답변을 입력해 주세요.' : '사용자에게 전달할 공식 답변을 입력해 주세요.'}
        value={replyText}
        onChange={(e) => setReplyText(e.target.value)}
      />
      <div className={styles.actions}>
        <Button type="submit" loading={replySubmitting} loadingText="저장 중…">
          답변 및 상태 저장
        </Button>
      </div>
    </form>
  )
}

const MOCK_NOTICE = '체험용 게시판이에요. 작성 내용은 이 브라우저에만 저장되며 IEUM에 접수되지 않아요. 실제 개인정보·신고 내용은 입력하지 마세요.'

export default function SupportPage() {
  const { user, loading: authLoading } = useCurrentUser()
  return <SupportContent key={user?.id ?? 'visitor'} user={user} authLoading={authLoading} />
}

function SupportContent({ user, authLoading }: { user: AuthUser | null; authLoading: boolean }) {
  const toast = useToast()
  const mounted = useMountedMutation()

  const [profileEntry, setProfileEntry] = useState<{ userId: string; profile: Profile | null } | null>(null)
  const [demoAdmin, setDemoAdmin] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const [listState, setListState] = useState<{
    key: string
    items: Inquiry[]
    error: string | null
  } | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [statusFilter, setStatusFilter] = useState<InquiryStatus | ''>('')
  const [showMobileDetail, setShowMobileDetail] = useState(false)

  const [formOpen, setFormOpen] = useState(false)
  const [editingInquiry, setEditingInquiry] = useState<Inquiry | null>(null)
  const [category, setCategory] = useState<InquiryCategory>('SUGGESTION')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const isMock = dataSourceMode === 'mock'
  const profile = user && profileEntry?.userId === user.id ? profileEntry.profile : null
  const isAdmin = profile?.role === 'ADMIN' || (isMock && demoAdmin)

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

  const requestKey = user ? `${user.id}|${isMock && demoAdmin ? 'admin' : 'user'}|${reloadTick}` : ''

  useEffect(() => {
    if (!user) return
    let active = true
    repositories.support
      .list({ asAdmin: isMock && demoAdmin })
      .then((items) => {
        if (active) setListState({ key: requestKey, items, error: null })
      })
      .catch((error: unknown) => {
        const message =
          error instanceof Error && error.message ? error.message : '문의 목록을 불러오지 못했어요.'
        if (active) setListState({ key: requestKey, items: [], error: message })
      })
    return () => {
      active = false
    }
  }, [user, isMock, demoAdmin, requestKey])

  const triggerReload = useCallback(() => setReloadTick((n) => n + 1), [])
  const loading = Boolean(user) && listState?.key !== requestKey
  const inquiries = user && listState?.key === requestKey ? listState.items : []
  const loadError = user && listState?.key === requestKey ? listState.error : null
  const filteredInquiries = statusFilter ? inquiries.filter(item => item.status === statusFilter) : inquiries
  const selected = filteredInquiries.find((item) => item.id === selectedId) ?? filteredInquiries[0] ?? null
  const statusCounts = {
    RECEIVED: inquiries.filter(item => item.status === 'RECEIVED').length,
    IN_REVIEW: inquiries.filter(item => item.status === 'IN_REVIEW').length,
    ANSWERED: inquiries.filter(item => item.status === 'ANSWERED').length,
  }
  const changeStatusFilter = (status: InquiryStatus | '') => {
    setStatusFilter(status)
    setSelectedId(null)
    setShowMobileDetail(false)
  }
  const completedFields = Number(title.trim().length >= 2 && title.trim().length <= 80)
    + Number(content.trim().length >= 10 && content.trim().length <= 2000)
  const activeInquiryId = selected?.id
  useEffect(() => {
    if (!showMobileDetail || !activeInquiryId || !window.matchMedia('(max-width: 899px)').matches) return
    const frame = requestAnimationFrame(() => {
      const heading = document.getElementById('inquiry-detail-title')
      heading?.focus({ preventScroll: true })
      heading?.scrollIntoView({ block: 'start', behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [showMobileDetail, activeInquiryId])

  const openCreateModal = () => {
    setEditingInquiry(null)
    setCategory('SUGGESTION')
    setTitle('')
    setContent('')
    setFormError(null)
    setFormOpen(true)
  }

  const openEditModal = (inquiry: Inquiry) => {
    setEditingInquiry(inquiry)
    setCategory(inquiry.category)
    setTitle(inquiry.title)
    setContent(inquiry.content)
    setFormError(null)
    setFormOpen(true)
  }

  const handleSubmitForm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (submitting || !user) return
    const expectedUserId = user.id
    const trimmedTitle = title.trim()
    const trimmedContent = content.trim()
    if (trimmedTitle.length < 2 || trimmedTitle.length > 80) {
      setFormError('제목은 2~80자 사이로 입력해 주세요.')
      return
    }
    if (trimmedContent.length < 10 || trimmedContent.length > 2000) {
      setFormError('내용은 10~2,000자 사이로 입력해 주세요.')
      return
    }

    setSubmitting(true)
    setFormError(null)
    try {
      const saved = editingInquiry
        ? await repositories.support.update(editingInquiry.id, { category, title: trimmedTitle, content: trimmedContent }, { expectedUserId })
        : await repositories.support.create({ category, title: trimmedTitle, content: trimmedContent }, { expectedUserId })
      if (!mounted.current) return
      setFormOpen(false)
      setStatusFilter('')
      setShowMobileDetail(true)
      setSelectedId(saved.id)
      triggerReload()
      toast.show({
        tone: 'success',
        message: isMock ? '시연용 문의를 이 브라우저에 저장했어요.' : editingInquiry ? '문의 내용을 수정했어요.' : '문의를 접수했어요.',
      })
    } catch (error) {
      if (mounted.current) setFormError(error instanceof Error && error.message ? error.message : '문의를 저장하지 못했어요.')
    } finally {
      if (mounted.current) setSubmitting(false)
    }
  }

  const handleReplySaved = (updated: Inquiry) => {
    if (!mounted.current) return
    setStatusFilter('')
    setSelectedId(updated.id)
    setListState((prev) =>
      prev && prev.key === requestKey
        ? { ...prev, items: prev.items.map((item) => (item.id === updated.id ? updated : item)) }
        : prev,
    )
  }

  if (authLoading) {
    return (
      <div className={styles.page} aria-busy="true">
        <Skeleton width="35%" height={28} />
        <Skeleton width="100%" height={220} />
      </div>
    )
  }

  if (!user) {
    return (
      <div className={styles.page}>
        <header className={styles.headerCopy}>
          <h1 className={styles.title}>고객 소통 창구</h1>
          <p className={styles.subtitle}>
            <Lock size={15} aria-hidden="true" />
            <span>{isMock ? '고객지원 기능 체험' : '작성한 건의와 문의는 작성자 본인과 관리자만 확인할 수 있어요.'}</span>
          </p>
        </header>
        {isMock && <p role="note" className={styles.demoNotice}>{MOCK_NOTICE}</p>}
        <Card padding="lg">
          <EmptyState
            title={isMock ? '로그인 후 문의 기능을 시연할 수 있어요' : '로그인 후 이용할 수 있는 비공개 게시판이에요'}
            description={isMock ? '체험 계정에서 가상의 문의를 작성하고 답변 화면을 확인해 보세요.' : '타인의 문의는 보이지 않으며, 로그인하면 본인 문의 작성과 관리자 답변 확인이 가능해요.'}
            action={<ButtonLink to="/profile?redirect=%2Fsupport">로그인하고 문의하기</ButtonLink>}
          />
        </Card>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h1 className={styles.title}>고객 소통 창구</h1>
          <p className={styles.subtitle}>
            <Lock size={15} aria-hidden="true" />
            <span>{isMock ? '고객지원 기능 체험' : '작성한 건의와 문의는 작성자 본인과 관리자만 확인할 수 있어요.'}</span>
          </p>
        </div>

        <div className={styles.headerActions}>
          {isMock && (
            <Chip
              size="sm"
              pressed={demoAdmin}
              onPressedChange={(next) => { setDemoAdmin(next); changeStatusFilter('') }}
              aria-label="Mock 모드에서 관리자 답변 화면 시연 전환"
            >
              관리자 모드로 답변 시연
            </Chip>
          )}
          <Button onClick={openCreateModal} icon={<MessageSquarePlus size={18} aria-hidden="true" />}>
            새 문의 작성
          </Button>
        </div>
      </header>

      {isMock && <p role="note" className={styles.demoNotice}>{MOCK_NOTICE}</p>}

      {isAdmin && (
        <div role="status" className={styles.adminBanner}>
          <span className={styles.subtitle}>
            <ShieldCheck size={16} aria-hidden="true" />
            <span>{isMock ? '관리자 화면 시연: 본인 체험 글과 고정 가상 예시만 표시돼요. 실제 운영 문의나 답변이 아니에요.' : '관리자 보기: 전체 회원의 문의를 확인하고 상태 변경 및 공식 답변을 남길 수 있어요.'}</span>
          </span>
          <Badge variant="confirmed">{isMock ? 'DEMO' : 'ADMIN'}</Badge>
        </div>
      )}

      {loadError ? (
        <Card padding="lg" className={styles.detail}>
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
        <div className={styles.layout} aria-busy="true">
          <Card padding="md">
            <Skeleton width="40%" height={20} />
            <Skeleton width="85%" height={22} />
            <Skeleton width="60%" height={16} />
          </Card>
          <Card padding="lg">
            <Skeleton width="50%" height={26} />
            <Skeleton width="100%" height={120} />
          </Card>
        </div>
      ) : inquiries.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            title="아직 작성한 문의가 없어요"
            description={isMock ? '가상의 문의로 작성 기능을 체험해 보세요.' : '서비스 건의사항, 오류 제보, 제휴 문의를 남겨 주시면 운영팀이 확인 후 답변해 드려요.'}
            action={
              <Button onClick={openCreateModal} icon={<MessageSquarePlus size={18} aria-hidden="true" />}>
                첫 문의 작성하기
              </Button>
            }
          />
        </Card>
      ) : (
        <div className={styles.layout}>
          <section aria-label="문의 목록" className={`${styles.listPane} ${showMobileDetail ? styles.mobileListHidden : ''}`}>
            <FilterChoiceRail className={styles.statusFilterRow} label="문의 처리 상태 필터" value={statusFilter}>
              <Chip pressed={statusFilter === ''} onPressedChange={() => changeStatusFilter('')} size="sm">전체 {inquiries.length}</Chip>
              {STATUS_STEPS.map(({ status, label }) => (
                <Chip key={status} size="sm" pressed={statusFilter === status} onPressedChange={(pressed) => changeStatusFilter(pressed ? status : '')}>
                  {label} {statusCounts[status]}
                </Chip>
              ))}
            </FilterChoiceRail>
            <p className={styles.listCount} role="status" aria-atomic="true">
              {statusFilter ? STATUS_META[statusFilter].label : '전체'} · 문의 {filteredInquiries.length}건
            </p>
            {filteredInquiries.length === 0 ? (
              <Card padding="md" className={styles.filteredEmpty}>
                <p>이 처리 단계에 해당하는 문의가 없어요.</p>
                <Button size="sm" variant="secondary" onClick={() => changeStatusFilter('')}>전체 문의 보기</Button>
              </Card>
            ) : <ul className={styles.list}>
              {filteredInquiries.map((item) => {
                const statusInfo = STATUS_META[item.status]
                const isSelected = selected?.id === item.id
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={`${styles.listItem} ${isSelected ? styles.listItemSelected : ''}`}
                      aria-current={isSelected ? 'true' : undefined}
                      id={`inquiry-entry-${item.id}`}
                      onClick={() => { setSelectedId(item.id); setShowMobileDetail(true) }}
                    >
                      <div className={styles.itemTop}>
                        <span className={styles.itemBadges}>
                          <Badge variant={statusInfo.variant}>{statusInfo.label}</Badge>
                          <Badge variant="neutral">{CATEGORY_LABELS[item.category]}</Badge>
                        </span>
                        <span className={styles.itemDate}>{formatDateTime(item.createdAt)}</span>
                      </div>
                      <span className={styles.itemTitle}>{item.title}</span>
                      <span className={styles.itemMeta}>
                        <span>{isAdmin ? `작성자: ${item.authorNickname}` : isMock ? '체험용 문의' : '본인 비공개 문의'}</span>
                        <ChevronRight size={16} aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>}
          </section>

          {selected && (
            <Card
              key={selected.id}
              as="article"
              padding="lg"
              className={`${styles.detail} ${!showMobileDetail ? styles.mobileDetailHidden : ''}`}
              aria-labelledby="inquiry-detail-title"
            >
              <div className={styles.mobileBack}>
                <Button variant="ghost" size="sm" icon={<ArrowLeft size={16} aria-hidden="true" />} onClick={() => { setShowMobileDetail(false); requestAnimationFrame(() => document.getElementById(`inquiry-entry-${selected.id}`)?.focus()) }}>문의 목록</Button>
              </div>
              <div className={styles.detailHeader}>
                <div className={styles.itemTop}>
                  <span className={styles.itemBadges}>
                    <Badge variant={STATUS_META[selected.status].variant}>{STATUS_META[selected.status].label}</Badge>
                    <Badge variant="neutral">{CATEGORY_LABELS[selected.category]}</Badge>
                  </span>
                  {selected.authorId === user.id && selected.status === 'RECEIVED' && !selected.adminReply && (
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={<Pencil size={15} aria-hidden="true" />}
                      onClick={() => openEditModal(selected)}
                    >
                      수정
                    </Button>
                  )}
                </div>
                <h2 id="inquiry-detail-title" tabIndex={-1} className={styles.detailTitle}>
                  {selected.title}
                </h2>
                <span className={styles.itemDate}>
                  작성자 {selected.authorNickname} · {formatDateTime(selected.createdAt)}
                </span>
              </div>

              <ol className={styles.stepper} aria-label="문의 처리 단계">
                {STATUS_STEPS.map(({ status, label, icon: StepIcon }, idx) => {
                  const currentIdx = statusStepIndex(selected.status)
                  const done = idx <= currentIdx
                  const isAnswered = selected.status === 'ANSWERED' && done
                  return (
                    <li
                      key={status}
                      className={`${styles.stepItem} ${done ? styles.stepDone : ''} ${isAnswered ? styles.stepAnswered : ''}`}
                      aria-current={idx === currentIdx ? 'step' : undefined}
                    >
                      <span className={styles.stepTrack} aria-hidden="true">
                        <span className={styles.stepFill} />
                      </span>
                      <span className={styles.stepLabel}>
                        <StepIcon size={13} aria-hidden="true" />
                        <span>{label}</span>
                      </span>
                    </li>
                  )
                })}
              </ol>

              <p className={styles.detailBody}>{selected.content}</p>

              {selected.adminReply && (
                <section className={styles.replyCard} aria-label="관리자 공식 답변">
                  <div className={styles.replyHeader}>
                    <span>{isMock ? '체험용 가상 답변' : 'IEUM 운영팀 공식 답변'}</span>
                    {selected.repliedAt && <span className={styles.itemDate}>{formatDateTime(selected.repliedAt)}</span>}
                  </div>
                  <p className={styles.detailBody}>{selected.adminReply}</p>
                </section>
              )}

              {isAdmin && (
                <AdminReplyForm
                  key={`${selected.id}:${selected.updatedAt}`}
                  inquiry={selected}
                  asAdmin={isMock && demoAdmin}
                  expectedUserId={user.id}
                  onSaved={handleReplySaved}
                />
              )}
            </Card>
          )}
        </div>
      )}

      <Modal
        open={formOpen}
        onClose={() => !submitting && setFormOpen(false)}
        title={editingInquiry ? '문의 수정' : '새 문의 작성'}
        description={isMock ? MOCK_NOTICE : '작성하신 내용은 본인과 IEUM 관리자만 열람할 수 있어요.'}
      >
        <form className={styles.form} onSubmit={handleSubmitForm} noValidate>
          <div className={styles.composeProgress} role="status">
            <span>필수 항목 작성 {completedFields}/2</span>
            <div className={styles.composeTrack} aria-hidden="true"><span style={{ width: `${completedFields * 50}%` }} /></div>
          </div>
          {formError && (
            <p role="alert" className={styles.errorText}>
              {formError}
            </p>
          )}
          <Select
            id="support-category"
            label="문의 유형"
            required
            options={CATEGORY_OPTIONS}
            value={category}
            onChange={(e) => setCategory(e.target.value as InquiryCategory)}
          />
          <Input
            id="support-title"
            label="제목"
            required
            maxLength={80}
            hint={`2~80자 (${title.length}/80)`}
            placeholder="문의 제목을 간략히 적어 주세요."
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Textarea
            id="support-content"
            label="내용"
            required
            maxLength={2000}
            hint={`10~2,000자 (${content.length}/2,000)`}
            placeholder="구체적인 상황이나 제안을 적어 주시면 더 정확히 도와드릴 수 있어요."
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
          <div className={styles.actions}>
            <Button variant="secondary" onClick={() => setFormOpen(false)} disabled={submitting}>
              취소
            </Button>
            <Button type="submit" loading={submitting} loadingText="저장 중…">
              {editingInquiry ? '수정 저장' : '문의 등록'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
