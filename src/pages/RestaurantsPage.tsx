import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Copy, ExternalLink, LocateFixed, MapPin, Phone, Plus, Search, Utensils } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, Chip, EmptyState, FilterSelect, Input, Skeleton, useToast } from '../components/ui'
import { sampleVenuePhoto } from '../features/discovery/studioSceneModel'
import { dataSourceMode } from '../services'
import { MENU_CATEGORIES, type MenuCategory } from '../types/domain'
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
import { querySampleRestaurants, SEOUL_DISTRICTS } from '../features/restaurants/sampleRestaurants'
import { FilterChoiceRail } from '../features/discovery/FilterChoiceRail'
import styles from '../features/restaurants/RestaurantsPage.module.css'

const DEFAULT_DISTRICT = SEOUL_DISTRICTS[0]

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
  const [coords, setCoords] = useState<Coordinates>({
    lat: DEFAULT_DISTRICT.lat,
    lng: DEFAULT_DISTRICT.lng,
    label: `${DEFAULT_DISTRICT.region} (${DEFAULT_DISTRICT.label}역 기준)`,
    districtId: DEFAULT_DISTRICT.id,
  })
  const [geoStatus, setGeoStatus] = useState('선택한 권역 반경 1.5km 이내')
  const [showMap, setShowMap] = useState(false)
  const [sdkAttempt, setSdkAttempt] = useState(0)
  const [searchAttempt, setSearchAttempt] = useState(0)
  const [mapError, setMapError] = useState(false)
  const locationRequest = useRef(0)
  const [locating, setLocating] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [submittedKeyword, setSubmittedKeyword] = useState('')
  const [category, setCategory] = useState<MenuCategory | ''>('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [sdkMode, setSdkMode] = useState<'loading' | 'kakao' | 'sample'>(() =>
    getKakaoMapKey() ? 'loading' : 'sample',
  )
  const [kakaoResult, setKakaoResult] = useState<KakaoSearchResult | null>(null)

  const kakaoRef = useRef<KakaoMapsNamespace | null>(null)
  const mapContainerRef = useRef<HTMLDivElement | null>(null)
  const mapInstanceRef = useRef<KakaoMapInstance | null>(null)
  const markersRef = useRef<RestaurantMapMarker[]>([])
  const infoWindowRef = useRef<KakaoInfoWindowInstance | null>(null)

  const requestMyLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('브라우저에서 위치 정보를 지원하지 않아 강남역 기준으로 보여 드려요.')
      return
    }
    const request = ++locationRequest.current
    setLocating(true)
    setGeoStatus('현재 위치를 확인하는 중이에요…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (request !== locationRequest.current) return
        setSelectedId(null)
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: '내 현재 위치 기준',
          districtId: null,
        })
        setGeoStatus('선택한 내 위치 기준 반경 1.5km 이내를 검색해요.')
        setLocating(false)
      },
      () => {
        if (request !== locationRequest.current) return
        setGeoStatus('내 위치를 사용할 수 없어요. 아래 권역을 선택해 주세요.')
        setLocating(false)
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 60_000 },
    )
  }, [])

  useEffect(() => () => { locationRequest.current += 1 }, [])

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

  const syncMarkers = useCallback((items: RestaurantItem[], center: Coordinates) => {
    const maps = kakaoRef.current
    const container = mapContainerRef.current
    if (!maps || !container) return

    const centerLatLng = new maps.LatLng(center.lat, center.lng)
    if (!mapInstanceRef.current) {
      mapInstanceRef.current = new maps.Map(container, { center: centerLatLng, level: 4 })
      infoWindowRef.current = new maps.InfoWindow({ content: '' })
    } else {
      mapInstanceRef.current.panTo(centerLatLng)
    }

    clearMarkers()

    const map = mapInstanceRef.current
    items.slice(0, 15).forEach((item) => {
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

  const sampleResults = useMemo(
    () =>
      dataSourceMode === 'mock' ? querySampleRestaurants({
        centerLat: coords.lat,
        centerLng: coords.lng,
        districtId: coords.districtId,
        keyword: submittedKeyword,
        category,
      }) : [],
    [coords.lat, coords.lng, coords.districtId, submittedKeyword, category],
  )

  const kakaoQueryKey = JSON.stringify([coords.lat, coords.lng, submittedKeyword, category, searchAttempt])

  useEffect(() => {
    if (sdkMode !== 'kakao' || !kakaoRef.current) return
    let active = true
    const maps = kakaoRef.current
    const searchWord = [submittedKeyword, category === '기타' ? '' : category].filter(Boolean).join(' ').trim()
    const fallback = () => {
      if (!active) return
      active = false
      window.clearTimeout(timeout)
      setKakaoResult({
        key: kakaoQueryKey,
        items: sampleResults,
        error: dataSourceMode === 'mock'
          ? '카카오 지도 검색을 사용할 수 없어 서울 샘플을 보여 드려요. 실제 식당 정보가 아니에요.'
          : '카카오 맛집 검색을 사용할 수 없어요. 다시 시도하거나 모임 장소를 직접 입력해 주세요.',
      })
    }
    const timeout = window.setTimeout(fallback, 10_000)

    const handleResponse = (data: KakaoPlaceResult[], status: string) => {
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
        active = false
        window.clearTimeout(timeout)
        setKakaoResult({ key: kakaoQueryKey, items: mapped.sort((a, b) => a.distanceMeters - b.distanceMeters), error: null })
      } else if (status === maps.services.Status.ZERO_RESULT) {
        active = false
        window.clearTimeout(timeout)
        setKakaoResult({ key: kakaoQueryKey, items: [], error: null })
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
  }, [sdkMode, coords, submittedKeyword, category, kakaoQueryKey, sampleResults])

  const searching = sdkMode === 'loading' || (sdkMode === 'kakao' && kakaoResult?.key !== kakaoQueryKey)
  const results = useMemo(
    () => (sdkMode === 'kakao' ? (kakaoResult?.key === kakaoQueryKey ? kakaoResult.items : []) : sampleResults),
    [sdkMode, kakaoResult, kakaoQueryKey, sampleResults],
  )
  const searchError = sdkMode === 'kakao' && kakaoResult?.key === kakaoQueryKey ? kakaoResult.error : null
  const searchUnavailable = sdkMode === 'sample' || Boolean(searchError)
  const usingSample = dataSourceMode === 'mock' && searchUnavailable
  const unavailable = dataSourceMode !== 'mock' && searchUnavailable
  const plottedPins = useMemo(() => pinPositions(results, selectedId), [results, selectedId])

  useEffect(() => {
    if (!showMap || sdkMode !== 'kakao' || searchError || searching || mapError) return
    let timer: number | undefined
    try {
      syncMarkers(results, coords)
    } catch {
      timer = window.setTimeout(() => setMapError(true), 0)
    }
    return () => {
      if (timer !== undefined) window.clearTimeout(timer)
      clearMarkers()
    }
  }, [showMap, sdkMode, searchError, searching, results, coords, syncMarkers, mapError, clearMarkers])

  useEffect(() => {
    if (!showMap || sdkMode !== 'kakao' || searchError || searching || mapError || !selectedId) return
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
  }, [showMap, sdkMode, searchError, searching, mapError, selectedId, results, coords])

  const setMapContainer = useCallback((container: HTMLDivElement | null) => {
    if (mapContainerRef.current !== container) {
      mapInstanceRef.current = null
      mapContainerRef.current = container
    }
  }, [])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSelectedId(null)
    setSubmittedKeyword(keyword.trim())
  }

  const handleSelectDistrict = (district: (typeof SEOUL_DISTRICTS)[number]) => {
    locationRequest.current += 1
    setLocating(false)
    setSelectedId(null)
    setCoords({
      lat: district.lat,
      lng: district.lng,
      label: `${district.region} (${district.label} 권역)`,
      districtId: district.id,
    })
    setGeoStatus(`${district.label} 권역 기준 반경 1.5km를 검색해요.`)
  }

  const handlePinSelect = focusRestaurantCard

  const handleShowOnMap = (item: RestaurantItem) => {
    setSelectedId(item.id)
    setMapError(false)
    setShowMap(true)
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

      {usingSample && (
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

      {searchError && (
        <div role="alert" className={styles.modeBanner}>
          <span>{searchError}</span>
          <Button size="sm" variant="secondary" onClick={() => setSearchAttempt((attempt) => attempt + 1)}>검색 다시 시도</Button>
        </div>
      )}


      <Card as="section" padding="md" className={styles.controls} aria-label="맛집 검색 필터">
        <div className={styles.locationRow}>
        <FilterSelect
          id="restaurant-district"
          label="검색 권역"
          options={[
            ...SEOUL_DISTRICTS.map((district) => ({ value: district.id, label: district.label + ' (' + district.region + ')' })),
            ...(coords.districtId === null ? [{ value: '', label: '내 위치' }] : []),
          ]}
          value={coords.districtId ?? ''}
          onValueChange={(value) => {
            const district = SEOUL_DISTRICTS.find((item) => item.id === value)
            if (district) handleSelectDistrict(district)
          }}
        />
        <Button
          variant="secondary"
          size="sm"
          icon={<LocateFixed size={16} aria-hidden="true" />}
          loading={locating}
          disabled={unavailable}
          loadingText="위치 확인 중…"
          onClick={requestMyLocation}
        >
          내 위치로 검색
        </Button>
        </div>
        <p className={styles.sampleMapMeta} role="status">{geoStatus}{getKakaoMapKey() && ' · 내 위치 선택 시 카카오 검색에 사용돼요.'}</p>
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

        <FilterChoiceRail className={styles.chipGroup} label="메뉴 카테고리 필터" value={category}>
          <span className={styles.groupLabel}>메뉴</span>
          <Chip size="sm" pressed={category === ''} onPressedChange={() => { setSelectedId(null); setCategory('') }}>
            전체
          </Chip>
          {MENU_CATEGORIES.map((item) => (
            <Chip
              key={item}
              size="sm"
              pressed={category === item}
              onPressedChange={(next) => { setSelectedId(null); setCategory(next ? item : '') }}
            >
              {item}
            </Chip>
          ))}
        </FilterChoiceRail>
        {keyword.trim() !== submittedKeyword && (
          <p className={styles.pendingQuery}>검색어를 바꿨어요. ‘검색’을 누르면 목록에 적용돼요.</p>
        )}
        <div className={styles.filterActions}>
        {!unavailable && <Button variant="ghost" size="sm" aria-expanded={showMap}
          onClick={() => { setMapError(false); setShowMap((open) => !open) }}
          icon={<MapPin size={16} aria-hidden="true" />}>
          {showMap ? '지도 숨기기' : '지도 보기 (선택 사항)'}
        </Button>}
        {(keyword || submittedKeyword || category) && (
          <Button variant="ghost" size="sm" onClick={handleResetFilters}>검색 필터 초기화</Button>
        )}
        </div>
      </Card>

      {showMap && !unavailable && (
        <Card as="section" id="restaurant-map-panel" tabIndex={-1} padding="none" className={styles.mapCard} aria-label="음식점 위치 지도">
        {sdkMode === 'loading' ? (
          <p className={styles.sampleMapMeta} role="status">지도를 연결하고 있어요.</p>
        ) : mapError && sdkMode === 'kakao' && !searchError ? (
          <div className={styles.modeBanner} role="alert">지도를 표시할 수 없어요. 음식점 목록은 그대로 이용할 수 있어요.</div>
        ) : sdkMode === 'kakao' && !searchError ? (
          <div ref={setMapContainer} className={styles.kakaoCanvas} aria-label="카카오맵 주변 음식점 지도" />
        ) : (
          <div className={styles.sampleMap}>
            <div className={styles.sampleMapTop}>
              <h2 className={styles.sampleMapTitle}>
                <MapPin size={20} aria-hidden="true" />
                <span>{coords.label}</span>
              </h2>
              <span className={styles.sampleMapMeta}>핀을 누르면 아래 식당 카드로 바로 이동해요</span>
            </div>

            {plottedPins.length > 0 && (
              <div className={styles.pinBoard} role="region" aria-label="권역 식당 위치 미리보기">
                <span className={styles.pinCenter} aria-hidden="true" />
                {plottedPins.map(({ item, x, y }) => {
                  const active = selectedId === item.id
                  return (
                    <button
                      key={item.id}
                      type="button"
                      style={{ left: `${x}%`, top: `${y}%` }}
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
      )}

      <section aria-labelledby="restaurant-results-title" className={styles.page} data-searching={searching ? 'true' : undefined}>
        <div className={styles.resultHeader}>
          <h2 id="restaurant-results-title" className={styles.sampleMapTitle}>
            <Utensils size={18} aria-hidden="true" />
            <span>추천 음식점 목록</span>
          </h2>
          <span className={styles.resultCount} role="status" aria-live="polite" aria-atomic="true">
            <span>{[category, submittedKeyword].filter(Boolean).join(' · ') || '전체 메뉴'} · </span>
            {searching ? '음식점을 찾는 중…' : unavailable ? '현재 검색 불가' : `총 ${results.length}곳`}
          </span>
        </div>

        {searching ? (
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
        ) : unavailable ? (
          <EmptyState
            title="맛집 검색을 사용할 수 없어요"
            description="카카오 지도 연결이 복구될 때까지 장소를 직접 입력해 모임을 만들 수 있어요."
            action={<ButtonLink to="/meetings/new">장소 직접 입력하기</ButtonLink>}
          />
        ) : results.length === 0 ? (
          <EmptyState
            title="조건에 맞는 식당을 찾지 못했어요"
            description={usingSample ? "선택한 위치에 체험용 예시가 없어요. 서울 권역을 선택하거나 필터를 초기화해 보세요." : "다른 키워드나 권역을 선택하거나 필터를 초기화해 보세요."}
            action={
              <Button variant="secondary" onClick={handleResetFilters}>
                필터 초기화
              </Button>
            }
          />
        ) : (
          <ul className={styles.grid}>
            {results.map((item) => {
              const highlighted = selectedId === item.id
              const copied = copiedId === item.id
              const venuePhoto = sampleVenuePhoto(dataSourceMode, usingSample, item.id)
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
                      {usingSample && <Badge variant="demo">체험용</Badge>}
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
                      {!usingSample && item.phone && (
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
                      to={buildMeetingLinkFromRestaurant(item, usingSample ? 'sample' : 'kakao')}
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
                    {usingSample && <Button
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
