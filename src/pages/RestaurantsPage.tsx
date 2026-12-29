import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Copy, ExternalLink, LocateFixed, MapPin, Phone, Plus, Search, Utensils } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, EmptyState, Input, Skeleton, useToast } from '../components/ui'
import { useSessionLocation } from '../features/location/useSessionLocation'
import { canUseLocation } from '../features/location/resolveCurrentDong'
import { sampleVenuePhoto } from '../features/discovery/studioSceneModel'
import { dataSourceMode } from '../services'
import type { MenuCategory } from '../types/domain'
import {
  buildMeetingLinkFromRestaurant,
  extractRegionFromAddress,
  distanceBetweenMeters,
  formatDistance,
  mapKakaoCategory,
  normalizeKakaoPlaceUrl,
  SEARCH_RADIUS_METERS,
  type RestaurantItem,
} from '../features/restaurants/categoryMap'
import {
  getKakaoMapKey,
  loadKakaoMapsSdk,
  type KakaoInfoWindowInstance,
  type KakaoMapInstance,
  type KakaoMapsNamespace,
  type KakaoMarkerInstance,
  type KakaoPlaceResult,
} from '../features/restaurants/kakaoMapLoader'
import { querySampleRestaurants } from '../features/restaurants/sampleRestaurants'
import { MenuChips } from '../features/discovery/MenuChips'
import { RegionPicker } from '../features/regions/RegionPicker'
import { findRegionByCode, type RegionChoice } from '../features/regions/regionCatalog'
import { exactRegionCenter, sampleDistrictForRegion } from '../features/restaurants/restaurantRegion'
import styles from '../features/restaurants/RestaurantsPage.module.css'

interface Coordinates {
  lat: number
  lng: number
  label: string
  districtId: string | null
}

interface RestaurantMapMarker {
  item: RestaurantItem
  marker: KakaoMarkerInstance
  click: () => void
}

interface KakaoSearchResult {
  scope: string
  key: string
  items: RestaurantItem[]
  error: string | null
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => {
    if (ch === '&') return '&amp;'
    if (ch === '<') return '&lt;'
    if (ch === '>') return '&gt;'
    if (ch === '"') return '&quot;'
    return '&#39;'
  })
}

/** 샘플 권역 핀 보드용 상대 좌표(15%~85% 범위 내 배치) */
function pinPositions(items: readonly RestaurantItem[], selectedId: string | null): { item: RestaurantItem; x: number; y: number }[] {
  const visible = items.slice(0, 6)
  const selected = items.find(item => item.id === selectedId)
  if (selected && !visible.some(item => item.id === selectedId)) visible.splice(5, 1, selected)
  if (visible.length === 0) return []
  const lats = visible.map((i) => i.lat)
  const lngs = visible.map((i) => i.lng)
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)
  const latSpan = maxLat - minLat
  const lngSpan = maxLng - minLng

  return visible.map((item, idx) => {
    const x = lngSpan > 0.0002 ? 18 + ((item.lng - minLng) / lngSpan) * 64 : 24 + ((idx * 23) % 52)
    const y = latSpan > 0.0002 ? 78 - ((item.lat - minLat) / latSpan) * 56 : 28 + ((idx * 19) % 48)
    return { item, x, y }
  })
}

export default function RestaurantsPage() {
  const toast = useToast()
  const [sdkMode, setSdkMode] = useState<'loading' | 'kakao' | 'sample'>(() =>
    getKakaoMapKey() ? 'loading' : 'sample',
  )
  // Only the explicitly labelled offline demo has a sample starting district.
  const [region, setRegion] = useState<RegionChoice | null>(() =>
    dataSourceMode === 'mock' && !getKakaoMapKey() ? findRegionByCode('1168000000') : null)
  const location = useSessionLocation({ auto: sdkMode === 'kakao' && !region })
  const gps = useMemo<Coordinates | null>(() => location.point
    ? { ...location.point, label: '내 현재 위치 기준', districtId: null } : null, [location.point])
  const [regionRetry, setRegionRetry] = useState(0)
  const [resolved, setResolved] = useState<{ key: string; center: Coordinates | null } | null>(null)
  const locating = location.status === 'requesting'
  const geoStatus = locating ? '현재 위치를 확인하는 중이에요.'
    : location.status === 'denied' && !region ? '위치 사용이 허용되지 않았어요. 지역을 검색해 주세요.'
    : location.status === 'unavailable' && !region ? '위치를 확인할 수 없어요. 지역 검색은 계속 사용할 수 있어요.'
    : region ? region.name + ' 중심 반경 1.5km · 구/동 전체가 아닌 주변 검색이에요.'
    : gps ? '내 위치 중심 반경 1.5km · 가까운 순 최대 10곳'
    : '내 위치를 사용하거나 검색할 지역을 선택하세요.'
  const resultPanel = useRef<HTMLElement | null>(null)
  const reserveScroll = () => {
    // Keep the current viewport valid even if a long list becomes a single empty state.
    const el = resultPanel.current
    if (el) el.style.minHeight = Math.max(0, Math.ceil(window.innerHeight - el.getBoundingClientRect().top)) + 'px'
  }
  const [sdkAttempt, setSdkAttempt] = useState(0)
  const [searchAttempt, setSearchAttempt] = useState(0)
  const [mapError, setMapError] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [submittedKeyword, setSubmittedKeyword] = useState('')
  const [category, setCategory] = useState<MenuCategory | ''>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [kakaoResult, setKakaoResult] = useState<KakaoSearchResult | null>(null)

  const kakaoRef = useRef<KakaoMapsNamespace | null>(null)
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<KakaoMapInstance | null>(null)
  const mapCenterRef = useRef<string | null>(null)
  const markersRef = useRef<RestaurantMapMarker[]>([])
  const infoWindowRef = useRef<KakaoInfoWindowInstance | null>(null)

  const requestMyLocation = () => {
    if (!canUseLocation() || sdkMode !== 'kakao') return
    reserveScroll()
    setRegion(null)
    setSelectedId(null)
    location.request()
  }

  useEffect(() => {
    if (!getKakaoMapKey()) return
    let active = true
    loadKakaoMapsSdk()
      .then((maps) => {
        if (!active) return
        kakaoRef.current = maps
        setSdkMode('kakao')
      })
      .catch(() => {
        if (!active) return
        setSdkMode('sample')
      })
    return () => {
      active = false
    }
  }, [sdkAttempt])

  const focusRestaurantCard = useCallback((item: RestaurantItem) => {
    setSelectedId(item.id)
    window.requestAnimationFrame(() => {
      const card = document.getElementById(`restaurant-card-${item.id}`)
      card?.querySelector<HTMLElement>('[data-restaurant-map-button]')?.focus({ preventScroll: true })
      card?.scrollIntoView({
        block: 'nearest',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    })
  }, [])

  const clearMarkers = useCallback(() => {
    const maps = kakaoRef.current
    markersRef.current.forEach(({ marker, click }) => {
      maps?.event.removeListener(marker, 'click', click)
      marker.setMap(null)
    })
    markersRef.current = []
    infoWindowRef.current?.close()
    infoWindowRef.current = null
  }, [])

  const syncMarkers = useCallback((items: RestaurantItem[], center: Coordinates | null, resolvingRegion: boolean) => {
    const maps = kakaoRef.current
    const container = mapContainerRef.current
    if (!maps || !container) return

    // Neutral overview until the visitor chooses a search center. No nearby search at this point.
    const centerLatLng = center ? new maps.LatLng(center.lat, center.lng) : new maps.LatLng(36.3, 127.8)
    const centerKey = center ? center.lat + ',' + center.lng : 'overview'
    if (!mapInstanceRef.current) {
      mapCenterRef.current = centerKey
      mapInstanceRef.current = new maps.Map(container, { center: centerLatLng, level: center ? 4 : 12 })
      infoWindowRef.current = new maps.InfoWindow({ content: '' })
    } else if (!resolvingRegion && mapCenterRef.current !== centerKey) {
      // Filters update markers, not the user's current map pan/zoom.
      mapCenterRef.current = centerKey
      mapInstanceRef.current.setLevel(center ? 4 : 12)
      mapInstanceRef.current.panTo(centerLatLng)
    }

    clearMarkers()

    const map = mapInstanceRef.current
    items.forEach((item) => {
      const marker = new maps.Marker({
        map,
        position: new maps.LatLng(item.lat, item.lng),
        title: item.name,
      })
      const click = () => focusRestaurantCard(item)
      maps.event.addListener(marker, 'click', click)
      markersRef.current.push({ item, marker, click })
    })
  }, [clearMarkers, focusRestaurantCard])

  const resolutionKey = JSON.stringify([region?.code, regionRetry, sdkAttempt])
  useEffect(() => {
    const maps = kakaoRef.current
    if (sdkMode !== 'kakao' || !region || !maps) return
    let active = true
    const settle = (center: Coordinates | null) => {
      if (!active) return
      active = false
      window.clearTimeout(timer)
      setResolved({ key: resolutionKey, center })
    }
    const timer = window.setTimeout(() => settle(null), 7_000)
    try {
      new maps.services.Geocoder().addressSearch(region.name, (rows, status) => {
        if (!active) return
        const point = status === maps.services.Status.OK ? exactRegionCenter(region, rows) : null
        settle(point ? { ...point, label: region.name, districtId: null } : null)
      })
    } catch { queueMicrotask(() => settle(null)) }
    return () => { active = false; window.clearTimeout(timer) }
  }, [region, resolutionKey, sdkMode])

  const sampleCenter = useMemo<Coordinates | null>(() => {
    if (!region) return null
    const fixture = sampleDistrictForRegion(region.code)
    return fixture ? { lat: fixture.lat, lng: fixture.lng, label: fixture.region + ' · ' + fixture.label + ' 예시 권역', districtId: fixture.id } : null
  }, [region])
  const coords = sdkMode === 'kakao' ? (region ? (resolved?.key === resolutionKey ? resolved.center : null) : gps) : sampleCenter
  const resolving = sdkMode === 'kakao' && Boolean(region) && resolved?.key !== resolutionKey
  const regionError = sdkMode === 'kakao' && Boolean(region) && !resolving && !coords
  const sampleResults = useMemo(
    () => dataSourceMode === 'mock' && sampleCenter ? querySampleRestaurants({
      centerLat: sampleCenter.lat, centerLng: sampleCenter.lng, districtId: sampleCenter.districtId,
      keyword: submittedKeyword, category,
    }).slice(0, 10) : [], [sampleCenter, submittedKeyword, category],
  )

  const scope = JSON.stringify([region?.code, coords?.lat, coords?.lng])
  const kakaoQueryKey = JSON.stringify([scope, submittedKeyword, category, searchAttempt])

  useEffect(() => {
    if (sdkMode !== 'kakao' || !kakaoRef.current || !coords) return
    let active = true
    const maps = kakaoRef.current
    const distanceSort = () => [...collected.values()].sort((a, b) => a.distanceMeters - b.distanceMeters).slice(0, 10)
    const searchWord = [submittedKeyword, category === '기타' ? '' : category].filter(Boolean).join(' ').trim()
    const fallback = () => {
      if (!active) return
      active = false
      window.clearTimeout(timeout)
      setKakaoResult({
        key: kakaoQueryKey, scope,
        items: sampleResults,
        error: dataSourceMode === 'mock' && sampleCenter
          ? '카카오 검색이 연결되지 않았어요. 제공되는 예시는 실제 식당이 아니에요.'
          : '카카오 맛집 검색을 사용할 수 없어요. 다시 시도하거나 모임 장소를 직접 입력해 주세요.',
      })
    }
    const timeout = window.setTimeout(fallback, 10_000)

    const collected = new Map<string, RestaurantItem>()
    let pages = 0
    const handleResponse = (data: KakaoPlaceResult[], status: string, pagination?: { hasNextPage: boolean; nextPage(): void }) => {
      if (!active) return
      if (status === maps.services.Status.OK) {
        const mapped: RestaurantItem[] = data.flatMap((place) => {
          const addr = place.road_address_name || place.address_name
          if (!addr || !place.id || !place.place_name || !place.x?.trim() || !place.y?.trim()) return []
          const lat = Number(place.y)
          const lng = Number(place.x)
          if (!Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lng) || Math.abs(lng) > 180) return []
          const distanceMeters = distanceBetweenMeters(coords.lat, coords.lng, lat, lng)
          const mappedCategory = mapKakaoCategory(place.category_name, place.place_name)
          if (!Number.isFinite(distanceMeters) || distanceMeters > SEARCH_RADIUS_METERS ||
              (category && mappedCategory !== category)) return []
          return [{
            id: place.id,
            name: place.place_name,
            category: mappedCategory,
            rawCategory: place.category_name,
            roadAddress: addr,
            region: extractRegionFromAddress(addr),
            phone: place.phone?.trim() || null,
            distanceMeters,
            lat,
            lng,
            placeUrl: normalizeKakaoPlaceUrl(place.place_url) ?? '',
          }]
        })
        for (const item of mapped) collected.set(item.id, item)
        // The provider returns distance-ordered pages. Fetch more only if validation/category removes candidates.
        if (++pages < 3 && collected.size < 10 && pagination?.hasNextPage) {
          try { pagination.nextPage() } catch { fallback() }
          return
        }
        active = false
        window.clearTimeout(timeout)
        const items = distanceSort()
        setKakaoResult({ key: kakaoQueryKey, scope, items, error: null })
      } else if (status === maps.services.Status.ZERO_RESULT) {
        active = false
        window.clearTimeout(timeout)
        setKakaoResult({ key: kakaoQueryKey, scope, items: distanceSort(), error: null })
      } else {
        fallback()
      }
    }

    try {
      const places = new maps.services.Places()
      const searchOptions = {
        location: new maps.LatLng(coords.lat, coords.lng),
        radius: SEARCH_RADIUS_METERS,
        sort: maps.services.SortBy.DISTANCE,
        size: 15,
        category_group_code: 'FD6',
      }
      if (searchWord) {
        places.keywordSearch(searchWord, handleResponse, searchOptions)
      } else {
        places.categorySearch('FD6', handleResponse, searchOptions)
      }
    } catch {
      // Preserve the timeout fallback for a synchronous failure without a stuck loading state.
      window.clearTimeout(timeout)
      window.setTimeout(fallback, 0)
    }

    return () => {
      active = false
      window.clearTimeout(timeout)
    }
  }, [sdkMode, coords, submittedKeyword, category, kakaoQueryKey, scope, sampleResults, sampleCenter])

  const searching = sdkMode === 'loading' || resolving || (sdkMode === 'kakao' && !!coords && kakaoResult?.key !== kakaoQueryKey)
  const matched = sdkMode === 'kakao' && !regionError && kakaoResult?.key === kakaoQueryKey ? kakaoResult : null
  const searchError = matched?.error ?? null
  const searchUnavailable = sdkMode === 'sample' || Boolean(searchError)
  const usingSample = dataSourceMode === 'mock' && searchUnavailable && (sdkMode === 'sample' || !!sampleCenter)
  const unavailable = searchUnavailable && !usingSample
  const previous = searching && sdkMode === 'kakao' && kakaoResult?.scope === scope ? kakaoResult : null
  const displayingSample = previous ? (dataSourceMode === 'mock' && !!previous.error) : usingSample
  // Clear cross-center cached results (including their in-memory coordinate key).
  useEffect(() => {
    if (!kakaoResult || kakaoResult.scope === scope) return
    const stale = kakaoResult
    queueMicrotask(() => setKakaoResult(current => current === stale ? null : current))
  }, [scope, kakaoResult])
  const results = useMemo(
    () => previous?.items ?? matched?.items ?? (usingSample ? sampleResults : []),
    [previous, matched, usingSample, sampleResults],
  )
  const plottedPins = useMemo(() => pinPositions(results, selectedId), [results, selectedId])

  useEffect(() => {
    if (sdkMode !== 'kakao' || searchError || mapError) return
    let timer: number | undefined
    try {
      syncMarkers(searching ? [] : results, coords, resolving)
    } catch {
      timer = window.setTimeout(() => setMapError(true), 0)
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      clearMarkers()
    }
  }, [sdkMode, searchError, searching, resolving, results, coords, syncMarkers, mapError, clearMarkers])

  useEffect(() => {
    if (sdkMode !== 'kakao' || searchError || searching || mapError || !selectedId) return
    const maps = kakaoRef.current
    const map = mapInstanceRef.current
    const selected = markersRef.current.find(entry => entry.item.id === selectedId)
    if (!maps || !map || !selected) return
    try {
      map.panTo(new maps.LatLng(selected.item.lat, selected.item.lng))
      infoWindowRef.current?.close()
      const info = new maps.InfoWindow({
        content: `<div style="padding:6px 10px;font-size:12px;color:#1D1B19;white-space:nowrap;">${escapeHtml(selected.item.name)}</div>`,
      })
      infoWindowRef.current = info
      info.open(map, selected.marker)
    } catch {
      // Keep the real search list usable if a selected marker's presentation fails.
      infoWindowRef.current?.close()
    }
  }, [sdkMode, searchError, searching, mapError, selectedId, results, coords])

  const setMapContainer = useCallback((container: HTMLDivElement | null) => {
    if (mapContainerRef.current !== container) {
      mapCenterRef.current = null
      mapInstanceRef.current = null
      mapContainerRef.current = container
    }
  }, [])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    reserveScroll()
    setSelectedId(null)
    setSubmittedKeyword(keyword.trim())
  }

  const handleSelectRegion = (choice: RegionChoice | null) => {
    reserveScroll()
    location.clear()
    setSelectedId(null)
    setRegion(choice)
  }

  const handlePinSelect = focusRestaurantCard

  const handleShowOnMap = (item: RestaurantItem) => {
    setSelectedId(item.id)
    setMapError(false)
    window.requestAnimationFrame(() => {
      const panel = document.getElementById('restaurant-map-panel')
      panel?.focus({ preventScroll: true })
      panel?.scrollIntoView({
        block: 'start',
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    })
  }

  const handleCopyAddress = async (item: RestaurantItem) => {
    try {
      await navigator.clipboard.writeText(`${item.name} — ${item.roadAddress}`)
      setCopiedId(item.id)
      toast.show({ tone: 'success', message: '식당 이름과 주소를 복사했어요.' })
      window.setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800)
    } catch {
      toast.show({ tone: 'info', message: item.roadAddress })
    }
  }

  const handleResetFilters = () => {
    reserveScroll()
    setKeyword('')
    setSubmittedKeyword('')
    setCategory('')
    setSelectedId(null)
    document.getElementById('restaurant-keyword')?.focus({ preventScroll: true })
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h1 className={styles.title}>맛집 탐방</h1>
          <p className={styles.subtitle}>주변 식당을 찾아 모임을 열어 보세요. 실제 장소 정보는 직접 입력합니다.</p>
        </div>

      </header>

      {sdkMode === 'sample' && usingSample && (
        <div role="status" className={styles.modeBanner}>
          <span className={styles.bannerLead}>
            <Badge variant="demo">샘플 모드</Badge>
            <span>서울 5개 권역 예시 · 실제 정보 아님</span>
          </span>
          {sdkMode === 'sample' && getKakaoMapKey() && (
            <Button size="sm" variant="secondary" onClick={() => {
              setSdkMode('loading')
              setKakaoResult(null)
              setSdkAttempt((attempt) => attempt + 1)
            }}>
              지도 연결 다시 시도
            </Button>
          )}
        </div>
      )}

      {unavailable && sdkMode === 'sample' && (
        <div role="alert" className={styles.modeBanner}>
          <span>현재 카카오 맛집 검색을 이용할 수 없어요. 모임 장소는 직접 입력할 수 있어요.</span>
          {getKakaoMapKey() && <Button size="sm" variant="secondary" onClick={() => {
            setSdkMode('loading')
            setKakaoResult(null)
            setSdkAttempt((attempt) => attempt + 1)
          }}>지도 연결 다시 시도</Button>}
          <ButtonLink size="sm" to="/meetings/new">장소 직접 입력하기</ButtonLink>
        </div>
      )}

      <Card as="section" padding="md" className={styles.controls} aria-label="지도 검색 위치">
        <div className={styles.locationRow}>
        <RegionPicker id="restaurant-district" label="검색 권역" value={region?.code ?? ''}
          onChange={handleSelectRegion} onQueryEdit={location.cancel} clearOnEdit={false} placeholder={gps ? '내 현재 위치 기준' : '시·군·구 또는 읍·면·동 검색'} />
        <Button
          variant="secondary"
          size="sm"
          icon={<LocateFixed size={16} aria-hidden="true" />}
          loading={locating}
          disabled={sdkMode !== 'kakao' || !canUseLocation()}
          loadingText="위치 확인 중…"
          onClick={requestMyLocation}
        >
          내 위치로 검색
        </Button>
        </div>
        <p className={styles.sampleMapMeta} role="status">{geoStatus}</p>
        {(canUseLocation() && sdkMode === 'kakao' || location.defaultEnabled) && (
          <label className={styles.locationDefault}>
            <input type="checkbox" checked={location.defaultEnabled} onChange={e => {
              if (e.target.checked) { setRegion(null); setSelectedId(null) }
              location.setDefaultEnabled(e.target.checked)
            }} />
            내 위치를 기본으로 사용
          </label>
        )}
        <p className={styles.privacyNote}>{sdkMode === 'kakao'
          ? '내 위치를 선택하면 좌표를 카카오에 보내 동네와 주변 식당을 찾아요. 이 탭에서만 최대 5분 사용해요.'
          : '지도 미연결 시에는 기기 위치를 요청하지 않아요.'}
          {location.defaultEnabled && ' 다음 방문에는 브라우저 위치 권한이 이미 허용된 경우만 자동으로 사용해요.'}
          {(locating || gps) && <button type="button" onClick={location.clear}>{locating ? '취소' : '내 위치 지우기'}</button>}
        </p>
      </Card>

      <Card as="section" id="restaurant-map-panel" tabIndex={-1} padding="none" className={styles.mapCard} aria-label="음식점 위치 지도">
        {sdkMode === 'loading' ? (
          <p className={styles.mapWait} role="status">선택한 권역의 지도를 준비하고 있어요.</p>
        ) : unavailable || regionError || (sdkMode === 'sample' && !sampleCenter) ? (
          <p className={styles.mapWait}>{unavailable ? '카카오 지도를 이용할 수 없어요.' : regionError ? '선택한 지역의 지도 중심을 확인할 수 없어요.' : '이 지역에는 체험용 지도 예시가 없어요.'}</p>
        ) : mapError && sdkMode === 'kakao' && !searchError ? (
          <div className={styles.modeBanner} role="alert">지도를 표시할 수 없어요. 음식점 목록은 그대로 이용할 수 있어요.
            <Button variant="secondary" size="sm" onClick={() => setMapError(false)}>지도 다시 표시</Button>
          </div>
        ) : sdkMode === 'kakao' && !searchError ? (
          <>
            <p className={styles.mapCaption}><MapPin size={14} aria-hidden="true" />
              {resolving ? '선택한 지역의 지도 중심을 찾는 중' : region ? region.name + ' 중심 지도' : gps ? '내 위치 주변 지도' : '전국 지도 · 검색 위치 미선택'}
            </p>
            <div ref={setMapContainer} className={styles.kakaoCanvas} aria-label="카카오맵 주변 음식점 지도" />
          </>
        ) : (
          <div className={styles.sampleMap}>
            <div className={styles.sampleMapTop}>
              <h2 className={styles.sampleMapTitle}>
                <MapPin size={20} aria-hidden="true" />
                <span>{sampleCenter?.label ?? region?.name ?? '선택한 권역'}</span>
              </h2>
              <span className={styles.sampleMapMeta}>핀을 누르면 아래 식당 카드로 바로 이동해요</span>
            </div>

            {plottedPins.length === 0 ? <p className={styles.noPins}>조건에 맞는 예시 핀이 없어요.</p> : (
              <div className={styles.pinBoard} role="region" aria-label="권역 식당 위치 미리보기">
                <span className={styles.pinCenter} aria-hidden="true" />
                {plottedPins.map(({ item, x, y }) => {
                  const active = selectedId === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      style={{ left: `clamp(var(--pin-gutter), ${x}%, calc(100% - var(--pin-gutter)))`, top: `${y}%` }}
                      className={`${styles.pinButton} ${active ? styles.pinButtonActive : ''}`}
                      aria-pressed={active}
                      title={item.name}
                      onClick={() => handlePinSelect(item)}
                    >
                      <MapPin size={12} aria-hidden="true" />
                      <span>{item.name}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </Card>

      <Card as="section" padding="md" className={styles.controls} aria-label="맛집 검색 필터">
        <form className={styles.searchRow} onSubmit={handleSubmit}>
          <div className={styles.searchInputWrap}>
            <Input
              id="restaurant-keyword"
              label="메뉴 또는 식당 이름 검색"
              placeholder="예: 삼겹살, 전골, 파스타, 연무장"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <Button type="submit" variant="secondary" icon={<Search size={16} aria-hidden="true" />}>
              검색
            </Button>
          </div>
        </form>

        <MenuChips variant="restaurant" value={category} onChange={next => {
          reserveScroll(); setSelectedId(null); setCategory(next)
        }} />
        {keyword.trim() !== submittedKeyword && (
          <p className={styles.pendingQuery}>검색어를 바꿨어요. ‘검색’을 누르면 목록에 적용돼요.</p>
        )}
        <div className={styles.filterActions}>
        {(keyword || submittedKeyword || category) && (
          <Button variant="ghost" size="sm" onClick={handleResetFilters}>검색 필터 초기화</Button>
        )}
        </div>
      </Card>

      <section ref={resultPanel} aria-labelledby="restaurant-results-title" className={styles.results} data-searching={searching ? 'true' : undefined}>
        <div className={styles.resultHeader}>
          <h2 id="restaurant-results-title" className={styles.sampleMapTitle}>
            <Utensils size={18} aria-hidden="true" />
            <span>추천 음식점 목록</span>
          </h2>
          <span className={styles.resultCount} role="status" aria-live="polite" aria-atomic="true">
            <span>{[category, submittedKeyword].filter(Boolean).join(' · ') || '전체 메뉴'} · </span>
            {searching ? (previous ? '갱신 중 · 아래는 이전 결과예요' : '음식점을 찾는 중…') : regionError || unavailable ? '현재 검색 불가' : `총 ${results.length}곳`}
          </span>
        </div>
        {!searching && results.length > 0 && <p className={styles.sampleMapMeta}>{displayingSample ? '예시 권역' : region ? '선택한 지역 중심' : '내 위치'} 기준 직선거리순 · 반경 1.5km · 최대 10곳</p>}
        {searchError && <div role="alert" className={styles.modeBanner}>
          <span>{searchError}</span>
          <Button size="sm" variant="secondary" onClick={() => setSearchAttempt(attempt => attempt + 1)}>검색 다시 시도</Button>
        </div>}

        {regionError ? (
          <EmptyState title="선택한 지역 중심을 확인할 수 없어요" description="다른 지역을 선택하거나 다시 시도해 주세요. 다른 권역의 식당을 대신 표시하지 않아요."
            action={<Button variant="secondary" onClick={() => setRegionRetry(value => value + 1)}>지역 검색 다시 시도</Button>} />
        ) : searching && !previous ? (
          <div className={styles.grid} aria-busy="true">
            {[0, 1, 2].map((i) => (
              <Card key={i} padding="md">
                <Skeleton width="35%" height={20} />
                <Skeleton width="70%" height={24} />
                <Skeleton width="90%" height={16} />
                <Skeleton width="100%" height={44} />
              </Card>
            ))}
          </div>
        ) : previous && !previous.items.length ? (
          <p className={styles.sampleMapMeta}>새 검색 결과를 기다리고 있어요.</p>
        ) : unavailable ? (
          <EmptyState
            title="맛집 검색을 사용할 수 없어요"
            description="카카오 지도 연결이 복구될 때까지 장소를 직접 입력해 모임을 만들 수 있어요."
            action={<ButtonLink to="/meetings/new">장소 직접 입력하기</ButtonLink>}
          />
        ) : !region && !gps && sdkMode === 'kakao' ? (
          <EmptyState title="검색할 위치를 선택해 주세요" description="내 위치 또는 지역 중심에서 반경 1.5km 안의 식당을 가까운 순으로 최대 10곳까지 보여 드려요." />
        ) : results.length === 0 ? (
          <EmptyState
            title="조건에 맞는 식당을 찾지 못했어요"
            description={usingSample ? "이 권역이나 메뉴에 체험용 예시가 없어요. 예시는 서울 강남구·성동구·중구·마포구·서대문구에서만 제공해요." : "다른 키워드나 권역을 선택하거나 필터를 초기화해 보세요."}
            action={
              <Button variant="secondary" onClick={handleResetFilters}>
                필터 초기화
              </Button>
            }
          />
        ) : (
          <ul className={styles.grid} aria-busy={searching} aria-hidden={previous ? true : undefined} inert={previous ? true : undefined}>
            {results.map((item) => {
              const highlighted = selectedId === item.id
              const copied = copiedId === item.id
              const venuePhoto = sampleVenuePhoto(dataSourceMode, displayingSample, item.id)
              const safePlaceUrl = normalizeKakaoPlaceUrl(item.placeUrl)
              return (
                <Card
                  key={item.id}
                  id={`restaurant-card-${item.id}`}
                  as="li"
                  padding="md"
                  className={`${styles.card} ${highlighted ? styles.cardHighlighted : ''}`}
                >
                  {venuePhoto && <div className={styles.samplePhoto}>
                    <img src={venuePhoto} width={1400} height={800} alt="식당 실내 분위기 예시" loading="lazy" decoding="async" />
                    <span>AI 예시 · 실제 매장 아님</span>
                  </div>}
                  <div className={styles.cardTop}>
                    <div className={styles.cardBadges}>
                      <Badge variant="open">{item.category}</Badge>
                      {displayingSample && <Badge variant="demo">체험용</Badge>}
                      <span className={styles.distance}>
                        <MapPin size={14} aria-hidden="true" />
                        {formatDistance(item.distanceMeters)}
                      </span>
                    </div>
                    <h3 className={styles.placeName}>{item.name}</h3>
                    <ul className={styles.metaList}>
                      <li className={styles.metaItem}>
                        <MapPin size={14} aria-hidden="true" className={styles.metaIcon} />
                        <span>{item.roadAddress}</span>
                      </li>
                      {!displayingSample && item.phone && (
                        <li className={styles.metaItem}>
                          <Phone size={14} aria-hidden="true" className={styles.metaIcon} />
                          <span>{item.phone}</span>
                        </li>
                      )}
                    </ul>
                    {item.highlight && <p className={styles.highlight}>{item.highlight}</p>}
                  </div>

                  <div className={styles.cardActions}>
                    <ButtonLink
                      to={buildMeetingLinkFromRestaurant(item, displayingSample ? 'sample' : 'kakao')}
                      size="sm"
                      icon={<Plus size={16} aria-hidden="true" />}
                    >
                      이 식당으로 모임 만들기
                    </ButtonLink>
                    <Button
                      variant="ghost"
                      size="sm"
                      data-restaurant-map-button="true"
                      aria-current={highlighted ? 'location' : undefined}
                      icon={<MapPin size={14} aria-hidden="true" />}
                      onClick={() => handleShowOnMap(item)}
                    >
                      지도에서 보기
                    </Button>
                    {displayingSample && <Button
                      data-copied={copied ? 'true' : undefined}
                      variant="ghost"
                      size="sm"
                      icon={copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleCopyAddress(item)
                      }}
                    >
                      {copied ? '복사됨' : '주소 복사'}
                    </Button>}
                    {safePlaceUrl && <a
                      href={safePlaceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.extLink}
                      onClick={(e) => e.stopPropagation()}
                    >
                      카카오맵
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>}
                  </div>
                </Card>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
