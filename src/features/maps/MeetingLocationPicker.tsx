import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { ExternalLink, MapPin, Search } from 'lucide-react'
import { Button, Input } from '../../components/ui'
import type { MeetingLocationPin } from '../../types/domain'
import {
  getKakaoMapKey,
  loadKakaoMapsSdk,
  type KakaoMapInstance,
  type KakaoMapMouseEvent,
  type KakaoMapsNamespace,
} from '../restaurants/kakaoMapLoader'
import {
  isKakaoPlaceId,
  makeManualPin,
  makePlaceLink,
  pinFromMapEvent,
  queryPlaceLinks,
  type PlaceLinkCandidate,
} from './meetingLocationSearch'
import styles from './MeetingLocationPicker.module.css'

export interface MeetingLocationPickerProps {
  value: MeetingLocationPin | null
  onChange: (pin: MeetingLocationPin | null) => void
  initialQuery?: string
  initialPlaceId?: string
  disabled?: boolean
}

type ManualPin = Extract<MeetingLocationPin, { kind: 'manual-pin' }>
type Mode = 'manual' | 'search'
type Connection = 'loading' | 'ready' | 'error'
const DEFAULT_CENTER = { lat: 37.5665, lng: 126.978 }

export function MeetingLocationPicker({
  value,
  onChange,
  initialQuery = '',
  initialPlaceId,
  disabled = false,
}: MeetingLocationPickerProps) {
  const panelId = useId()
  const queryId = useId()
  const key = getKakaoMapKey()
  const [mode, setMode] = useState<Mode | null>(null)
  const [connection, setConnection] = useState<Connection>('loading')
  const [sdk, setSdk] = useState<KakaoMapsNamespace | null>(null)
  const [point, setPoint] = useState<ManualPin | null>(null)
  const [mapError, setMapError] = useState(false)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<PlaceLinkCandidate[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchDone, setSearchDone] = useState(false)
  const [searchError, setSearchError] = useState('')
  const loadSequence = useRef(0)
  const searchRequest = useRef<AbortController | null>(null)
  const mapContainer = useRef<HTMLDivElement>(null)
  const mapRef = useRef<KakaoMapInstance | null>(null)
  const initialPoint = useRef<ManualPin | null>(null)

  useEffect(() => () => {
    loadSequence.current += 1
    searchRequest.current?.abort()
  }, [])

  function clearSearch() {
    searchRequest.current?.abort()
    searchRequest.current = null
    setResults([])
    setSelectedId('')
    setSearching(false)
    setSearchDone(false)
    setSearchError('')
  }

  function closePicker() {
    loadSequence.current += 1
    clearSearch()
    setQuery('')
    setPoint(null)
    setSdk(null)
    setMode(null)
  }

  function openPicker(next: Mode) {
    if (disabled || !key) return
    clearSearch()
    // Search data is never used to center the independent map or populate meeting text.
    initialPoint.current = next === 'manual' && value?.kind === 'manual-pin' ? value : null
    setPoint(initialPoint.current)
    setMapError(false)
    setQuery(next === 'search' ? initialQuery.slice(0, 120) : '')
    setConnection('loading')
    setMode(next)
    setSdk(null)
    const sequence = ++loadSequence.current
    void loadKakaoMapsSdk(key).then((maps) => {
      if (loadSequence.current !== sequence) return
      setSdk(maps)
      setConnection('ready')
    }).catch(() => {
      if (loadSequence.current !== sequence) return
      setConnection('error')
    })
  }

  const selectPoint = useCallback((event: KakaoMapMouseEvent) => {
    if (disabled) return
    const selected = pinFromMapEvent(event)
    if (selected?.kind === 'manual-pin') setPoint(selected)
  }, [disabled])

  // This map exists exclusively in manual mode. No Places or Geocoder calls can move it.
  useEffect(() => {
    if (mode !== 'manual' || connection !== 'ready' || !sdk || !mapContainer.current) return
    const container = mapContainer.current
    let failureTimer: number | undefined
    let map: KakaoMapInstance | null = null
    let resize: ResizeObserver | null = null
    try {
      const center = initialPoint.current ?? DEFAULT_CENTER
      map = new sdk.Map(container, { center: new sdk.LatLng(center.lat, center.lng), level: 4, keyboardShortcuts: true })
      mapRef.current = map
      sdk.event.addListener(map, 'click', selectPoint)
      if (typeof ResizeObserver !== 'undefined' && map.relayout) {
        resize = new ResizeObserver(() => map?.relayout?.())
        resize.observe(container)
      }
    } catch {
      failureTimer = window.setTimeout(() => setMapError(true), 0)
    }
    return () => {
      if (failureTimer !== undefined) window.clearTimeout(failureTimer)
      resize?.disconnect()
      if (map) sdk.event.removeListener(map, 'click', selectPoint)
      mapRef.current = null
      container.replaceChildren()
    }
  }, [mode, connection, sdk, selectPoint])

  useEffect(() => {
    if (mode !== 'manual' || !sdk || !mapRef.current || !point || mapError) return
    let failureTimer: number | undefined
    let marker: InstanceType<KakaoMapsNamespace['Marker']> | null = null
    try {
      const position = new sdk.LatLng(point.lat, point.lng)
      marker = new sdk.Marker({ map: mapRef.current, position, title: '선택한 지점' })
      mapRef.current.panTo(position)
    } catch {
      failureTimer = window.setTimeout(() => setMapError(true), 0)
    }
    return () => {
      if (failureTimer !== undefined) window.clearTimeout(failureTimer)
      marker?.setMap(null)
    }
  }, [mode, sdk, point, mapError, selectPoint])

  function selectCenter() {
    if (disabled || mapError) return
    const center = mapRef.current?.getCenter()
    if (!center) return
    const selected = makeManualPin(center.getLat(), center.getLng())
    if (selected?.kind === 'manual-pin') setPoint(selected)
  }

  function confirm(selected: MeetingLocationPin | null) {
    if (disabled || !selected) return
    // On confirm only the manual coordinates OR a canonical ID leaves this component.
    onChange(selected)
    closePicker()
  }

  async function search() {
    if (disabled || mode !== 'search' || !sdk || !query.trim() || searching) return
    clearSearch()
    const request = new AbortController()
    searchRequest.current = request
    setSearching(true)
    try {
      const candidates = await queryPlaceLinks(sdk, query, request.signal)
      if (request.signal.aborted || searchRequest.current !== request) return
      setResults(candidates)
      setSearchDone(true)
    } catch (error) {
      if (request.signal.aborted || searchRequest.current !== request) return
      setSearchError(error instanceof Error ? error.message : '장소 검색을 완료하지 못했어요.')
    } finally {
      if (searchRequest.current === request) {
        setSearching(false)
        searchRequest.current = null
      }
    }
  }

  return (
    <section className={styles.picker} aria-label="카카오 장소 연결">
      <div className={styles.intro}>
        <strong>카카오 지도 연결 (선택)</strong>
        <p>장소명과 상세 주소는 직접 알고 있는 공개 장소 정보를 입력해 주세요. 연결한 핀이나 장소 링크는 다른 이용자에게 공개됩니다. 장소 링크의 지도 표시에는 직접 입력한 지역·장소를 카카오 검색에 사용할 수 있어요.</p>
      </div>
      {value && (
        <div className={styles.saved} role="status">
          <MapPin size={17} aria-hidden="true" />
          {value.kind === 'manual-pin' ? (
            <div>
              <strong>직접 선택한 지도 핀이 연결되었어요.</strong>
              <span>위도 {value.lat.toFixed(6)}, 경도 {value.lng.toFixed(6)}</span>
            </div>
          ) : (
            <div>
              <strong>카카오 장소 링크가 연결되었어요.</strong>
              <a href={`https://place.map.kakao.com/${value.placeId}`} target="_blank" rel="noopener noreferrer">
                카카오 장소 확인 <ExternalLink size={13} aria-hidden="true" />
              </a>
            </div>
          )}
          <Button variant="ghost" size="sm" disabled={disabled} onClick={() => {
            closePicker()
            onChange(null)
          }}>
            장소 연결 해제
          </Button>
        </div>
      )}
      {!value && !mode && isKakaoPlaceId(initialPlaceId) && (
        <div className={styles.suggestion}>
          <p>맛집 탐방에서 선택한 카카오 장소 링크예요. 실제 모임 장소인지 확인해 주세요.</p>
          <a href={`https://place.map.kakao.com/${initialPlaceId}`} target="_blank" rel="noopener noreferrer">카카오 장소 확인</a>
          <Button variant="secondary" size="sm" disabled={disabled} onClick={() => confirm(makePlaceLink(initialPlaceId))}>
            이 장소 링크 확정
          </Button>
        </div>
      )}
      {!key && (
        <p className={styles.notice} role="status">
          지도 검색을 지금 사용할 수 없어요. 위 지역·장소를 직접 입력하면 모임을 등록할 수 있어요.
        </p>
      )}
      {key && !mode && (
        <div className={styles.actions}>
          {(!value || value.kind === 'manual-pin') && (
            <Button size="sm" variant="secondary" disabled={disabled} aria-expanded={false} aria-controls={panelId}
              icon={<MapPin size={16} aria-hidden="true" />} onClick={() => openPicker('manual')}>
              {value ? '지도 핀 다시 선택' : '지도에서 핀 선택'}
            </Button>
          )}
          {(!value || value.kind === 'place-link') && (
            <Button size="sm" variant="secondary" disabled={disabled} aria-expanded={false} aria-controls={panelId}
              icon={<Search size={16} aria-hidden="true" />} onClick={() => openPicker('search')}>
              카카오 장소 검색
            </Button>
          )}
        </div>
      )}
      {mode && (
        <div className={styles.panel} id={panelId}>
          <div className={styles.panelHeader}>
            <strong>{mode === 'manual' ? '지도에서 직접 위치 지정' : '카카오 장소 링크 검색'}</strong>
            <Button type="button" size="sm" variant="ghost" onClick={closePicker} disabled={disabled}>취소</Button>
          </div>
          {connection === 'loading' ? (
            <p role="status" className={styles.notice}>카카오 지도에 연결하고 있어요…</p>
          ) : connection === 'error' ? (
            <div className={styles.notice} role="alert">
              <p>카카오 지도를 사용할 수 없어요. 다시 연결하거나 기존 장소 입력으로 진행해 주세요.</p>
              <Button variant="secondary" size="sm" disabled={disabled} onClick={() => openPicker(mode)}>다시 연결</Button>
            </div>
          ) : mode === 'manual' ? (
            <>
              <p className={styles.help}>직접 알고 있는 위치를 지도에서 눌러 주세요. 장소 검색 결과를 좌표 핀으로 변환하지 않아요. 내 위치는 자동 조회하지 않아요.</p>
              <div className={styles.mapFrame} hidden={mapError}>
                <div className={styles.canvas} ref={mapContainer} role="region" tabIndex={0} aria-label="독립 위치 선택 지도" />
                {!mapError && <span className={styles.crosshair} aria-hidden="true">+</span>}
              </div>
              {mapError ? (
                <p role="alert" className={styles.notice}>지도를 표시하지 못했어요. 취소하고 다시 시도해 주세요.</p>
              ) : (
                <div className={styles.actions}>
                  <Button variant="secondary" size="sm" disabled={disabled} onClick={selectCenter}>지도 중심을 핀으로 선택</Button>
                  <span role="status" className={styles.help}>{point ? `선택 지점: ${point.lat.toFixed(6)}, ${point.lng.toFixed(6)}` : '아직 핀이 선택되지 않았어요.'}</span>
                </div>
              )}
              <Button fullWidth disabled={disabled || !point || mapError} onClick={() => confirm(point)}>
                이 지점으로 확정
              </Button>
            </>
          ) : (
            <>
              <p className={styles.help}>장소 검색: 카카오맵 오픈 API. 검색어는 카카오로 전송돼요. 장소명·주소는 검색 중에만 표시하고 연결 시 장소 ID만 보관합니다.</p>
              <div className={styles.searchRow}>
                <Input id={queryId} label="카카오 장소 검색어" value={query} maxLength={120}
                  onChange={(event) => { clearSearch(); setQuery(event.target.value) }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); void search() }
                  }}
                  disabled={disabled} placeholder="장소 이름 또는 주소" />
                <Button variant="secondary" size="sm" disabled={disabled || !query.trim() || searching}
                  loading={searching} onClick={() => void search()}>장소 검색</Button>
              </div>
              {searchError && <p role="alert" className={styles.notice}>{searchError}</p>}
              {searchDone && results.length === 0 && <p role="status" className={styles.help}>검색된 장소가 없어요. 다른 검색어를 입력해 주세요.</p>}
              {results.length > 0 && (
                <ul className={styles.resultList} aria-label="장소 검색 결과">
                  {results.map((item) => (
                    <li key={item.placeId}>
                      <button type="button" className={styles.result} disabled={disabled} aria-pressed={selectedId === item.placeId}
                        onClick={() => setSelectedId(item.placeId)}>
                        <strong>{item.name}</strong>
                        {item.address && <span>{item.address}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <Button fullWidth disabled={disabled || !selectedId || searching} onClick={() => confirm(makePlaceLink(selectedId))}>
                장소 링크 확정
              </Button>
            </>
          )}
        </div>
      )}
    </section>
  )
}
