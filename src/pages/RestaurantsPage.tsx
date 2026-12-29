import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Check, Copy, ExternalLink, LocateFixed, MapPin, Phone, Plus, Search, Utensils } from 'lucide-react'
import { Badge, Button, ButtonLink, Card, Chip, EmptyState, Input, Skeleton, useToast } from '../components/ui'
import { MENU_CATEGORIES, type MenuCategory } from '../types/domain'
import {
  buildMeetingLinkFromRestaurant,
  extractRegionFromAddress,
  formatDistance,
  mapKakaoCategory,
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
import styles from '../features/restaurants/RestaurantsPage.module.css'

const DEFAULT_DISTRICT = SEOUL_DISTRICTS[0]

interface Coordinates {
  lat: number
  lng: number
  label: string
  districtId: string | null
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
function pinPositions(items: readonly RestaurantItem[]): { item: RestaurantItem; x: number; y: number }[] {
  const visible = items.slice(0, 6)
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
  const [geoStatus, setGeoStatus] = useState<string>('현재 위치를 확인하거나 서울 주요 권역을 선택해 보세요.')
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
  const markersRef = useRef<KakaoMarkerInstance[]>([])
  const infoWindowRef = useRef<KakaoInfoWindowInstance | null>(null)

  const requestMyLocation = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setGeoStatus('브라우저에서 위치 정보를 지원하지 않아 강남역 기준으로 보여 드려요.')
      return
    }
    setLocating(true)
    setGeoStatus('현재 위치를 확인하는 중이에요…')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: '내 현재 위치 기준',
          districtId: null,
        })
        setGeoStatus('현재 위치 기준으로 반경 1.5km 음식점을 찾아요.')
        setLocating(false)
      },
      () => {
        setGeoStatus('위치 권한을 사용할 수 없어 서울 권역 기준으로 보여 드려요.')
        setLocating(false)
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 60_000 },
    )
  }, [])

  useEffect(() => {
    if (!('geolocation' in navigator)) return
    let active = true
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!active) return
        setCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: '내 현재 위치 기준',
          districtId: null,
        })
        setGeoStatus('현재 위치 기준으로 반경 1.5km 음식점을 찾아요.')
      },
      () => {
        if (!active) return
        setGeoStatus('위치 권한을 사용할 수 없어 서울 권역 기준으로 보여 드려요.')
      },
      { enableHighAccuracy: false, timeout: 5000, maximumAge: 60_000 },
    )
    return () => {
      active = false
    }
  }, [])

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

    markersRef.current.forEach((m) => m.setMap(null))
    markersRef.current = []
    infoWindowRef.current?.close()

    const map = mapInstanceRef.current
    items.slice(0, 15).forEach((item) => {
      const marker = new maps.Marker({
        map,
        position: new maps.LatLng(item.lat, item.lng),
        title: item.name,
      })
      maps.event.addListener(marker, 'click', () => {
        setSelectedId(item.id)
        const iw = new maps.InfoWindow({
          content: `<div style="padding:6px 10px;font-size:12px;color:#1D1B19;white-space:nowrap;">${escapeHtml(item.name)}</div>`,
        })
        infoWindowRef.current?.close()
        infoWindowRef.current = iw
        iw.open(map, marker)
      })
      markersRef.current.push(marker)
    })
  }, [])

  const sampleResults = useMemo(
    () =>
      querySampleRestaurants({
        centerLat: coords.lat,
        centerLng: coords.lng,
        districtId: coords.districtId,
        keyword: submittedKeyword,
        category,
      }),
    [coords.lat, coords.lng, coords.districtId, submittedKeyword, category],
  )

  const kakaoQueryKey = `${coords.lat}:${coords.lng}:${submittedKeyword}:${category}`

  useEffect(() => {
    if (sdkMode !== 'kakao' || !kakaoRef.current) return
    let active = true
    const maps = kakaoRef.current
    const places = new maps.services.Places()
    const location = new maps.LatLng(coords.lat, coords.lng)
    const searchWord = [submittedKeyword, category].filter(Boolean).join(' ').trim()

    const handleResponse = (data: KakaoPlaceResult[], status: string) => {
      if (!active) return
      if (status === maps.services.Status.OK) {
        const mapped: RestaurantItem[] = data
          .map((place) => {
            const addr = place.road_address_name || place.address_name
            return {
              id: place.id,
              name: place.place_name,
              category: mapKakaoCategory(place.category_name, place.place_name),
              rawCategory: place.category_name,
              roadAddress: addr,
              region: extractRegionFromAddress(addr),
              phone: place.phone?.trim() || null,
              distanceMeters: Number(place.distance) || 0,
              lat: Number(place.y),
              lng: Number(place.x),
              placeUrl: place.place_url,
            }
          })
          .filter((item) => !category || item.category === category)
        setKakaoResult({ key: kakaoQueryKey, items: mapped, error: null })
        syncMarkers(mapped, coords)
      } else if (status === maps.services.Status.ZERO_RESULT) {
        setKakaoResult({ key: kakaoQueryKey, items: [], error: null })
        syncMarkers([], coords)
      } else {
        setKakaoResult({
          key: kakaoQueryKey,
          items: sampleResults,
          error: '카카오맵 검색 중 문제가 생겨 샘플 맛집 목록으로 보여 드려요.',
        })
      }
    }

    const searchOptions = {
      location,
      radius: 1500,
      sort: maps.services.SortBy.DISTANCE,
      size: 15,
    }

    if (searchWord) {
      places.keywordSearch(searchWord, handleResponse, searchOptions)
    } else {
      places.categorySearch('FD6', handleResponse, searchOptions)
    }

    return () => {
      active = false
    }
  }, [sdkMode, coords, submittedKeyword, category, kakaoQueryKey, sampleResults, syncMarkers])

  const searching = sdkMode === 'loading' || (sdkMode === 'kakao' && kakaoResult?.key !== kakaoQueryKey)
  const results = useMemo(
    () => (sdkMode === 'kakao' ? (kakaoResult?.key === kakaoQueryKey ? kakaoResult.items : []) : sampleResults),
    [sdkMode, kakaoResult, kakaoQueryKey, sampleResults],
  )
  const searchError = sdkMode === 'kakao' && kakaoResult?.key === kakaoQueryKey ? kakaoResult.error : null
  const plottedPins = useMemo(() => pinPositions(results), [results])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmittedKeyword(keyword.trim())
  }

  const handleSelectDistrict = (district: (typeof SEOUL_DISTRICTS)[number]) => {
    setSelectedId(null)
    setCoords({
      lat: district.lat,
      lng: district.lng,
      label: `${district.region} (${district.label} 권역)`,
      districtId: district.id,
    })
    setGeoStatus(`${district.label} 권역 인기 식당을 거리순으로 보여 드려요.`)
  }

  const handlePinSelect = (item: RestaurantItem) => {
    setSelectedId(item.id)
    const cardEl = document.getElementById(`restaurant-card-${item.id}`)
    cardEl?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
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
  }

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div className={styles.headerCopy}>
          <h1 className={styles.title}>맛집 탐방</h1>
          <p className={styles.subtitle}>내 주변이나 서울 주요 권역의 식당을 찾고, 마음에 드는 곳으로 바로 모임을 열어요.</p>
        </div>
        <Button
          variant="secondary"
          size="sm"
          icon={<LocateFixed size={16} aria-hidden="true" />}
          loading={locating}
          loadingText="위치 확인 중…"
          onClick={requestMyLocation}
        >
          내 위치 다시 찾기
        </Button>
      </header>

      {sdkMode === 'sample' && (
        <div role="status" className={styles.modeBanner}>
          <span className={styles.bannerLead}>
            <Badge variant="demo">샘플 모드</Badge>
            <span>샘플 맛집 모드 (VITE_KAKAO_MAP_KEY 설정 시 실제 카카오맵 연동)</span>
          </span>
          <span className={styles.sampleMapMeta}>{geoStatus}</span>
        </div>
      )}

      {searchError && (
        <div role="alert" className={styles.modeBanner}>
          <span>{searchError}</span>
        </div>
      )}

      <Card as="section" padding="none" className={styles.mapCard} aria-label="주변 맛집 지도 및 권역 선택">
        {sdkMode === 'kakao' ? (
          <div ref={mapContainerRef} className={styles.kakaoCanvas} aria-label="카카오맵 주변 음식점 지도" />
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
                      onClick={() => handlePinSelect(item)}
                    >
                      <MapPin size={12} aria-hidden="true" />
                      <span>{item.name}</span>
                    </button>
                  )
                })}
              </div>
            )}

            <div className={styles.districtGrid} role="group" aria-label="서울 주요 권역 빠른 선택">
              {SEOUL_DISTRICTS.map((district) => {
                const active = coords.districtId === district.id
                return (
                  <button
                    key={district.id}
                    type="button"
                    aria-pressed={active}
                    className={`${styles.districtCard} ${active ? styles.districtCardActive : ''}`}
                    onClick={() => handleSelectDistrict(district)}
                  >
                    <span className={styles.districtName}>{district.label}</span>
                    <span className={styles.districtDesc}>{district.summary}</span>
                  </button>
                )
              })}
            </div>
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

        <div className={styles.chipGroup} role="group" aria-label="메뉴 카테고리 필터">
          <span className={styles.groupLabel}>메뉴</span>
          <Chip size="sm" pressed={category === ''} onPressedChange={() => setCategory('')}>
            전체
          </Chip>
          {MENU_CATEGORIES.map((item) => (
            <Chip
              key={item}
              size="sm"
              pressed={category === item}
              onPressedChange={(next) => setCategory(next ? item : '')}
            >
              {item}
            </Chip>
          ))}
        </div>
      </Card>

      <section aria-labelledby="restaurant-results-title" className={styles.page}>
        <div className={styles.resultHeader}>
          <h2 id="restaurant-results-title" className={styles.sampleMapTitle}>
            <Utensils size={18} aria-hidden="true" />
            <span>추천 음식점 목록</span>
          </h2>
          <span className={styles.resultCount} role="status" aria-live="polite">
            총 {results.length}곳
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
        ) : results.length === 0 ? (
          <EmptyState
            title="조건에 맞는 식당을 찾지 못했어요"
            description="다른 키워드나 권역을 선택하거나 필터를 초기화해 보세요."
            action={
              <Button variant="secondary" onClick={handleResetFilters}>
                필터 초기화
              </Button>
            }
          />
        ) : (
          <ul className={styles.grid}>
            {results.map((item, index) => {
              const highlighted = selectedId === item.id
              const copied = copiedId === item.id
              return (
                <Card
                  key={item.id}
                  id={`restaurant-card-${item.id}`}
                  as="li"
                  padding="md"
                  style={{ animationDelay: `${Math.min(index * 40, 200)}ms` }}
                  className={`${styles.card} ${highlighted ? styles.cardHighlighted : ''}`}
                  onClick={() => setSelectedId(item.id)}
                >
                  <div className={styles.cardTop}>
                    <div className={styles.cardBadges}>
                      <Badge variant="open">{item.category}</Badge>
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
                      {item.phone && (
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
                      to={buildMeetingLinkFromRestaurant(item)}
                      size="sm"
                      icon={<Plus size={16} aria-hidden="true" />}
                    >
                      이 식당으로 모임 만들기
                    </ButtonLink>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon={copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                      onClick={(e) => {
                        e.stopPropagation()
                        void handleCopyAddress(item)
                      }}
                    >
                      {copied ? '복사됨' : '주소 복사'}
                    </Button>
                    <a
                      href={item.placeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={styles.extLink}
                      onClick={(e) => e.stopPropagation()}
                    >
                      카카오맵
                      <ExternalLink size={14} aria-hidden="true" />
                    </a>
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
