import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, Chip, Input, Skeleton, useToast, type BadgeVariant } from '../../components/ui'
import { repositories } from '../../services'
import {
  MENU_CATEGORIES,
  type AuthUser,
  type Meeting,
  type MenuCategory,
  type ParticipantStatus,
  type Profile,
} from '../../types/domain'
import {
  BIO_MAX,
  NICKNAME_MAX,
  errorMessage,
  focusFirstError,
  validateProfile,
  type FieldErrors,
  type ProfileField,
} from './validation'
import { useDemoProfile } from './demo/useDemoProfile'
import { AvatarEditor } from './AvatarEditor'
import { ProfileAvatar } from './ProfileAvatar'
import { useMountedMutation } from './useMountedMutation'
import styles from './profile.module.css'

/** 로그아웃 시 기기에 남은 모집글 작성 초안(ieum.draft.*)을 정리합니다. */
function clearStoredDrafts() {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const key = sessionStorage.key(i)
      if (key?.startsWith('ieum.draft.')) sessionStorage.removeItem(key)
    }
  } catch {
    // sessionStorage를 사용할 수 없는 환경은 무시
  }
}

function formatJoinedMonth(iso: string) {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : `${date.getFullYear()}년 ${date.getMonth() + 1}월`
}

function formatMeetingDate(iso: string) {
  const date = new Date(iso)
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`
}

interface ProfileEditorProps {
  user: AuthUser
}

interface ProfileLoadState {
  attempt: number
  profile: Profile | null
  error: string
}

function FallbackHeading() {
  return (
    <div className={styles.bar}>
      <h1 className={styles.title}>프로필</h1>
    </div>
  )
}

/** 로그인 사용자의 프로필 조회 및 편집 컨테이너 */
export function ProfileEditor({ user }: ProfileEditorProps) {
  const [attempt, setAttempt] = useState(0)
  const [loadState, setLoadState] = useState<ProfileLoadState | null>(null)

  useEffect(() => {
    let active = true
    repositories.auth
      .getProfile(user.id)
      .then((profile) => {
        if (!active) return
        setLoadState({ attempt, profile, error: profile ? '' : '프로필 정보를 찾을 수 없어요.' })
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadState({ attempt, profile: null, error: errorMessage(error, '프로필을 불러오지 못했어요.') })
        }
      })
    return () => {
      active = false
    }
  }, [user.id, attempt])

  if (!loadState || loadState.attempt !== attempt) {
    return (
      <div className={styles.page}>
        <FallbackHeading />
        <Card as="section" padding="md" className={styles.card} aria-busy="true">
          <span className="visually-hidden">프로필을 불러오는 중</span>
          <div className={styles.loadingRow}>
            <Skeleton shape="circle" width={72} height={72} />
            <div className={styles.loadingText}>
              <Skeleton width="40%" />
              <Skeleton width="70%" />
            </div>
          </div>
        </Card>
        <div className={styles.cols}>
          <Card padding="md" className={styles.card} aria-hidden="true">
            <div className={styles.loadingText}>
              <Skeleton shape="rect" height={44} />
              <Skeleton shape="rect" height={44} />
              <Skeleton shape="rect" height={44} />
            </div>
          </Card>
          <Card padding="md" className={styles.card} aria-hidden="true">
            <div className={styles.loadingText}>
              <Skeleton width="60%" />
              <Skeleton width="80%" />
              <Skeleton width="70%" />
            </div>
          </Card>
        </div>
      </div>
    )
  }

  if (!loadState.profile) {
    return (
      <div className={styles.page}>
        <FallbackHeading />
        <Card as="section" padding="md" className={styles.card}>
          <div className={styles.errorBox}>
            <p role="alert" className={styles.errorText}>
              {loadState.error}
            </p>
            <Button variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
              다시 시도
            </Button>
          </div>
        </Card>
      </div>
    )
  }

  return <ProfileForm key={loadState.profile.id} user={user} profile={loadState.profile} />
}

const PROFILE_FIELD_ORDER: [ProfileField, string][] = [
  ['nickname', 'profile-nickname'],
  ['bio', 'profile-bio'],
]

const SAFETY_PROMISES = [
  '공개된 식당에서 만나요.',
  '비용은 각자 1/N로 나눠요.',
  '호스트가 승인한 사람만 참여해요.',
]

const HISTORY_LIMIT = 5

interface HistoryItem {
  meeting: Meeting
  label: string
  variant: BadgeVariant
}

type HistoryState =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; joinedCount: number; hostedCount: number; rows: HistoryItem[] }

function buildHistoryItem(
  meeting: Meeting,
  role: 'host' | 'joined',
  status: ParticipantStatus | null,
  nowMs: number,
): HistoryItem {
  if (Date.parse(meeting.meetAt) < nowMs) return { meeting, label: '완료', variant: 'closed' }
  if (role === 'host') return { meeting, label: '호스트', variant: 'neutral' }
  if (status === 'CONFIRMED') return { meeting, label: '참여 확정', variant: 'confirmed' }
  if (status === 'PENDING') return { meeting, label: '승인 대기', variant: 'pending' }
  return { meeting, label: '예정', variant: 'open' }
}

/** 호스트 중복을 제거하고 다가오는 약속을 우선 정렬해 최대 5건의 참여 상태를 조회합니다. */
async function fetchMeetingHistory(userId: string): Promise<HistoryState> {
  const { hosted, joined, myStatus } = await repositories.meetings.listMine(userId)
  const nowMs = Date.now()

  const hostedIdSet = new Set(hosted.map((meeting) => meeting.id))
  const joinedOnly = joined.filter((meeting) => !hostedIdSet.has(meeting.id))

  const prioritized = [...hosted, ...joinedOnly]
    .sort((a, b) => {
      const timeA = Date.parse(a.meetAt)
      const timeB = Date.parse(b.meetAt)
      if (timeA >= nowMs && timeB >= nowMs) return timeA - timeB
      return timeB - timeA
    })
    .slice(0, HISTORY_LIMIT)

  const rows = prioritized.map((meeting) => {
    if (hostedIdSet.has(meeting.id)) return buildHistoryItem(meeting, 'host', null, nowMs)
    const status = Date.parse(meeting.meetAt) >= nowMs ? myStatus[meeting.id] ?? null : null
    return buildHistoryItem(meeting, 'joined', status, nowMs)
  })

  return {
    state: 'ready',
    joinedCount: joinedOnly.length,
    hostedCount: hosted.length,
    rows,
  }
}

function ProfileForm({ user, profile }: { user: AuthUser; profile: Profile }) {
  const toast = useToast()
  const [savedProfile, setSavedProfile] = useState(profile)
  const [nickname, setNickname] = useState(profile.nickname)
  const [bio, setBio] = useState(profile.bio.replace(/\s*\n\s*/g, ' '))
  const [selectedCategories, setSelectedCategories] = useState<MenuCategory[]>(profile.preferredCategories)
  const [preferredArea, setPreferredArea] = useState(profile.preferredArea)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<ProfileField>>({})
  const [isSaving, setIsSaving] = useState(false)
  const [avatarBusy, setAvatarBusy] = useState(false)
  const avatarBusyRef = useRef(false)
  const mounted = useMountedMutation()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [history, setHistory] = useState<HistoryState>({ state: 'loading' })
  const localSettings = useDemoProfile(user.id)

  useEffect(() => {
    let active = true
    fetchMeetingHistory(user.id)
      .then((result) => {
        if (active) setHistory(result)
      })
      .catch((error: unknown) => {
        if (active) {
          setHistory({ state: 'error', message: errorMessage(error, '참여 기록을 불러오지 못했어요.') })
        }
      })
    return () => {
      active = false
    }
  }, [user.id])

  const handleToggleCategory = (category: MenuCategory) => {
    setSelectedCategories((prev) =>
      prev.includes(category) ? prev.filter((item) => item !== category) : [...prev, category],
    )
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSaving || isSigningOut || avatarBusyRef.current) return

    const nextErrors = validateProfile({ nickname, bio })
    setFieldErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors, PROFILE_FIELD_ORDER)
      return
    }
    if (!localSettings.save()) return

    setIsSaving(true)
    try {
      const updated = await repositories.auth.updateProfile(user.id, {
        nickname: nickname.trim(),
        bio: bio.trim(),
        preferredCategories: MENU_CATEGORIES.filter((item) => selectedCategories.includes(item)),
        preferredArea: preferredArea.trim(),
      })
      if (!mounted.current) return
      setSavedProfile(updated)
      setNickname(updated.nickname)
      setBio(updated.bio)
      setPreferredArea(updated.preferredArea)
      toast.show({ tone: 'success', message: '프로필을 저장했어요.' })
    } catch (error) {
      if (mounted.current) toast.show({ tone: 'error', message: errorMessage(error, '프로필을 저장하지 못했어요. 다시 시도해 주세요.') })
    } finally {
      if (mounted.current) setIsSaving(false)
    }
  }

  const handleSignOut = async () => {
    if (isSigningOut || isSaving || avatarBusyRef.current) return
    setIsSigningOut(true)
    try {
      await repositories.auth.signOut()
      clearStoredDrafts()
      toast.show({ tone: 'info', message: '로그아웃했어요.' })
    } catch (error) {
      toast.show({ tone: 'error', message: errorMessage(error, '로그아웃하지 못했어요. 다시 시도해 주세요.') })
      setIsSigningOut(false)
    }
  }

  const displayName = savedProfile.nickname.trim() || '닉네임 미설정'
  const joinedMonth = formatJoinedMonth(savedProfile.createdAt)
  const readyHistory = history.state === 'ready' ? history : null

  return (
    <div className={styles.page}>
      <div className={styles.bar}>
        <h1 className={styles.title}>{displayName} 회원님</h1>
        {joinedMonth && <span className={styles.since}>{joinedMonth} 가입</span>}
        <Button
          type="submit"
          form="profile-form"
          disabled={isSigningOut || avatarBusy}
          loading={isSaving}
          loadingText="저장 중…"
          className={styles.save}
        >
          정보 저장하기
        </Button>
      </div>

      <Card as="section" padding="md" className={`${styles.card} ${styles.member}`} aria-labelledby="member-name">
        <ProfileAvatar
          className={styles.avatar}
          name={savedProfile.nickname || user.email}
          avatarUrl={savedProfile.avatarUrl}
          alt="공개 프로필 사진"
        />
        <div className={styles.who}>
          <h2 id="member-name" className={styles.memberName}>
            {displayName}
          </h2>
          <p className={savedProfile.bio ? styles.memberBio : styles.memberBioEmpty}>
            {savedProfile.bio || '아직 소개가 없어요.'}
          </p>
          <p className={styles.memberMeta}>
            {savedProfile.preferredArea || '선호 지역 미설정'}
            {joinedMonth && ` · ${joinedMonth} 가입`}
          </p>
        </div>
        <dl className={styles.stats}>
          <div>
            <dt>참여한 모임</dt>
            <dd className="tabularNums">
              {readyHistory ? readyHistory.joinedCount : '–'}
              <small>회</small>
            </dd>
          </div>
          <div>
            <dt>신뢰 점수</dt>
            <dd className="tabularNums">
              {savedProfile.trustScore}
              <small>점</small>
            </dd>
          </div>
          <div>
            <dt>만든 모임</dt>
            <dd className="tabularNums">
              {readyHistory ? readyHistory.hostedCount : '–'}
              <small>개</small>
            </dd>
          </div>
          {localSettings.arrivalStat}
        </dl>
        <AvatarEditor
          userId={user.id}
          profile={savedProfile}
          disabled={isSaving || isSigningOut}
          onUpdated={(updated) => setSavedProfile((previous) => ({
            ...previous,
            avatarPath: updated.avatarPath,
            avatarUrl: updated.avatarUrl,
          }))}
          onBusyChange={(busy) => {
            avatarBusyRef.current = busy
            setAvatarBusy(busy)
          }}
        />
      </Card>

      <div className={styles.cols}>
        <Card as="section" padding="md" className={styles.card} aria-labelledby="account-title">
          <h2 id="account-title" className={styles.cardTitle}>
            계정 정보
          </h2>
          <form id="profile-form" className={styles.form} noValidate onSubmit={handleSubmit} aria-label="계정 정보 수정">
            <div className={styles.fields}>
              <Input
                id="profile-email"
                label="이메일"
                className={styles.readonly}
                type="email"
                readOnly
                value={user.email}
                hint="로그인 계정은 변경할 수 없어요."
              />
              <Input
                id="profile-nickname"
                label="닉네임"
                required
                autoComplete="nickname"
                maxLength={NICKNAME_MAX}
                value={nickname}
                error={fieldErrors.nickname}
                onChange={(e) => {
                  setNickname(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, nickname: undefined }))
                }}
              />
              <Input
                id="profile-area"
                label="선호 지역"
                placeholder="예: 서울 마포구"
                value={preferredArea}
                onChange={(e) => setPreferredArea(e.target.value)}
              />
              {localSettings.fields}
              <Input
                id="profile-bio"
                label="한 줄 소개"
                hint={`${bio.length}/${BIO_MAX}자`}
                maxLength={BIO_MAX}
                placeholder="좋아하는 음식이나 식사 스타일을 적어 주세요"
                value={bio}
                error={fieldErrors.bio}
                onChange={(e) => {
                  setBio(e.target.value)
                  setFieldErrors((prev) => ({ ...prev, bio: undefined }))
                }}
              />
            </div>
            <fieldset className={styles.fieldset}>
              <legend className={styles.legend}>
                선호 메뉴{' '}
                <span className={styles.legendHint}>
                  {selectedCategories.length > 0 ? `(${selectedCategories.length}개 선택됨)` : '(여러 개 선택 가능)'}
                </span>
              </legend>
              <div className={styles.chips}>
                {MENU_CATEGORIES.map((category) => (
                  <Chip
                    key={category}
                    pressed={selectedCategories.includes(category)}
                    onPressedChange={() => handleToggleCategory(category)}
                  >
                    {category}
                  </Chip>
                ))}
              </div>
            </fieldset>
          </form>

          <div className={styles.account}>
            <p className={styles.accountText}>로그아웃하면 이 기기에서 다시 로그인해야 해요.</p>
            <Button
              variant="secondary"
              disabled={isSaving || avatarBusy}
              loading={isSigningOut}
              loadingText="로그아웃 중…"
              onClick={handleSignOut}
            >
              로그아웃
            </Button>
          </div>
        </Card>

        <div className={styles.stack}>
          <Card as="section" padding="md" className={styles.card} aria-labelledby="history-title">
            <h2 id="history-title" className={styles.cardTitle}>
              내 모임 일정과 기록
            </h2>
            {history.state === 'loading' ? (
              <div className={styles.loadingText} aria-busy="true">
                <span className="visually-hidden">참여 기록을 불러오는 중</span>
                <Skeleton width="90%" />
                <Skeleton width="80%" />
                <Skeleton width="85%" />
              </div>
            ) : history.state === 'error' ? (
              <p role="alert" className={styles.errorText}>
                {history.message}
              </p>
            ) : history.rows.length === 0 ? (
              <div className={styles.empty}>
                <p>아직 참여하거나 만든 모임이 없어요.</p>
                <Link to="/" className={styles.emptyLink}>
                  모임 둘러보기
                </Link>
              </div>
            ) : (
              <ul className={styles.history}>
                {history.rows.map(({ meeting, label, variant }) => (
                  <li key={meeting.id}>
                    <time dateTime={meeting.meetAt} className={`${styles.historyDate} tabularNums`}>
                      {formatMeetingDate(meeting.meetAt)}
                    </time>
                    <Link to={`/meetings/${meeting.id}`} className={styles.historyTitle}>
                      {meeting.title}
                    </Link>
                    <Badge variant={variant} className={styles.historyBadge}>
                      {label}
                    </Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card as="section" padding="md" className={styles.card} aria-labelledby="promise-title">
            <h2 id="promise-title" className={styles.cardTitle}>
              안전한 모임을 위한 신뢰 약속
            </h2>
            <ul className={styles.promises}>
              {SAFETY_PROMISES.map((promise) => (
                <li key={promise}>{promise}</li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  )
}
