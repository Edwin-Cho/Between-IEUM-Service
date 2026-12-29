import { useContext, useLayoutEffect, useRef, useState } from 'react'
import { UNSAFE_DataRouterContext, useLocation } from 'react-router-dom'
import { ArrowUpRight, LocateFixed, MapPin, Navigation } from 'lucide-react'
import { Button, ButtonLink, Card } from '../../components/ui'
import { getKakaoMapKey, loadKakaoMapsSdk } from '../restaurants/kakaoMapLoader'
import { formatDistance } from '../restaurants/categoryMap'
import { requestNearby, type NearbyChoice } from './nearbyModel'
import styles from './NearbyRecommendations.module.css'

type Phase = 'idle' | 'locating' | 'searching' | 'denied' | 'unavailable' | 'timeout' | 'failed' | 'empty' | 'done'
const messages: Record<Phase, string> = {
  idle: '위치를 허용하면 가까운 식당을 최대 3곳까지 보여드려요.',
  locating: '현재 위치를 확인하고 있어요. 브라우저의 위치 요청을 확인해 주세요.',
  searching: '카카오맵에서 가까운 식당을 찾고 있어요.',
  denied: '위치 권한이 꺼져 있어요. 브라우저의 사이트 설정에서 위치를 허용한 뒤 다시 시도해 주세요.',
  unavailable: '현재 위치를 확인할 수 없어요. 기기의 위치 설정을 확인하거나 위치 없이 메뉴를 골라 보세요.',
  timeout: '위치 확인 시간이 초과됐어요. 다시 시도하거나 위치 없이 메뉴를 골라 보세요.',
  failed: '지금은 카카오맵 검색에 연결할 수 없어요. 잠시 후 다시 시도해 주세요.',
  empty: '반경 1.5km 안에서 추천할 식당을 찾지 못했어요. 다른 위치에서 다시 시도할 수 있어요.',
  done: '가까운 순으로 골랐어요. 영업 여부와 이용 시간은 방문 전에 확인해 주세요.',
}

export function NearbyRecommendations({ onMenu }: { onMenu: () => void }) {
  const configured = Boolean(getKakaoMapKey())
  const [phase, setPhase] = useState<Phase>('idle')
  const [choices, setChoices] = useState<NearbyChoice[]>([])
  const current = useRef<AbortController | null>(null)
  const routeKey = useLocation().key
  // Data-router navigation begins before a React transition commits, leaving the
  // old panel mounted briefly. Read/subscribe to the router itself to cancel GPS
  // and SDK callbacks immediately, rather than relying on React cleanup alone.
  const router = useContext(UNSAFE_DataRouterContext)?.router
  const routeIsCurrent = () => router?.state.location.key === routeKey && router.state.navigation.state === 'idle'
  useLayoutEffect(() => {
    const abort = () => { current.current?.abort(); current.current = null }
    const unsubscribe = router?.subscribe(state => {
      if (state.location.key !== routeKey || state.navigation.state !== 'idle') {
        abort()
        setChoices([])
        setPhase('idle')
      }
    })
    return () => { unsubscribe?.(); abort() }
  }, [router, routeKey])
  const busy = phase === 'locating' || phase === 'searching'
  function start() {
    if (!configured || current.current || !routeIsCurrent()) return
    setChoices([])
    if (!navigator.geolocation || !window.isSecureContext) { setPhase('unavailable'); return }
    const token = new AbortController()
    current.current = token
    const active = () => current.current === token && !token.signal.aborted && routeIsCurrent()
    function finish(next: Phase, items: NearbyChoice[] = []) {
      if (!active()) return
      current.current = null
      setChoices(items)
      setPhase(next)
    }
    setPhase('locating')
    try {
      navigator.geolocation.getCurrentPosition(async ({ coords }) => {
        if (!active()) return
        setPhase('searching')
        try {
          const maps = await loadKakaoMapsSdk()
          if (!active()) return
          const items = await requestNearby(maps, { lat: coords.latitude, lng: coords.longitude }, token.signal)
          finish(items.length ? 'done' : 'empty', items)
        } catch { finish('failed') }
      }, error => finish(error.code === 1 ? 'denied' : error.code === 3 ? 'timeout' : 'unavailable'), {
        enableHighAccuracy: false, maximumAge: 0, timeout: 9000,
      })
    } catch { finish('unavailable') }
  }
  return (
    <Card as="section" padding="lg" className={styles.card} aria-labelledby="nearby-heading">
      <div className={styles.intro}>
        <span className={styles.symbol} aria-hidden="true"><Navigation size={25} /></span>
        <div><span className={styles.eyebrow}>카카오맵 · 반경 1.5km</span><h2 id="nearby-heading">내 주변 가게 추천</h2></div>
      </div>
      <p className={styles.privacy}>버튼을 누르고 위치를 허용하면 카카오맵에 현재 좌표를 보내 식당을 찾아요. 이음은 위치와 검색 결과를 저장하지 않아요.</p>
      <div className={styles.actions}>
        {configured && <Button onClick={start} loading={busy} loadingText={phase === 'locating' ? '위치 확인 중…' : '식당 찾는 중…'} icon={<LocateFixed size={17} />}>
          {phase === 'idle' ? '내 위치로 식당 추천받기' : '내 위치로 다시 찾기'}
        </Button>}
        <Button variant="secondary" onClick={onMenu}>위치 없이 메뉴 고르기</Button>
      </div>
      <p role="status" aria-live="polite" className={styles.message}>{configured ? messages[phase] : '이 환경에는 카카오맵이 연결되어 있지 않아 실제 주변 가게를 추천할 수 없어요. 위치 권한은 요청하지 않아요.'}</p>
      {choices.length > 0 && <ol className={styles.list} aria-label="가까운 추천 식당">
        {choices.map((item, i) => <li key={item.id} className={styles.place}>
          <span className={styles.rank} aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
          <div className={styles.placeBody}>
            <span className={styles.eyebrow}>{item.cuisine} · 직선거리 {formatDistance(item.meters)}</span>
            <h3>{item.name}</h3>
            {item.address && <p><MapPin size={14} aria-hidden="true" />{item.address}</p>}
            <div className={styles.placeLinks}>
              <a href={'https://map.kakao.com/link/map/' + item.id} target="_blank" rel="noopener noreferrer" aria-label={item.name + ' 카카오맵에서 보기 (새 창)'}>카카오맵에서 보기 <ArrowUpRight size={15} aria-hidden="true" /></a>
              <ButtonLink size="sm" variant="ghost" to={'/meetings/new?from=restaurant&placeId=' + item.id}>여기서 모임 만들기</ButtonLink>
            </div>
          </div>
        </li>)}
      </ol>}
    </Card>
  )
}
