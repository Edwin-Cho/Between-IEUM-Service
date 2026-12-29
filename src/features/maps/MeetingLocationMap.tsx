import { useEffect, useId, useRef, useState } from 'react'
import { ExternalLink, MapPin, Navigation } from 'lucide-react'
import { Badge } from '../../components/ui'
import type { MeetingLocationPin } from '../../types/domain'
import { parseMeetingLocationPin } from '../meetings/meetingLocationPin'
import {
  getKakaoMapKey, loadKakaoMapsSdk,
  type KakaoMapsNamespace, type KakaoMarkerInstance,
} from '../restaurants/kakaoMapLoader'
import { getLegacyLocationSearchLink, getMeetingLocationLinks, meetingLocationQuery } from './meetingLocationLinks'
import { findExactLivePlace, type LivePlace } from './livePlacePreview'
import styles from './MeetingLocationMap.module.css'

type MapStatus = 'loading' | 'ready' | 'unavailable' | 'not-found' | 'error'

function SavedPinPreview({ pin, query }: { pin: MeetingLocationPin; query: string }) {
  const lat = pin.kind === 'manual-pin' ? pin.lat : null
  const lng = pin.kind === 'manual-pin' ? pin.lng : null
  const placeId = pin.kind === 'place-link' ? pin.placeId : null
  const hostRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<MapStatus>(() => getKakaoMapKey() && (!placeId || query) ? 'loading' : 'unavailable')
  // A fresh Kakao response lives ONLY here for the currently displayed detail. Never persist or log it.
  const [livePlace, setLivePlace] = useState<LivePlace | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host || !getKakaoMapKey() || (placeId && !query)) return

    // Each effect owns its canvas and marker. A late SDK/search response after a route change
    // must never recreate the previous meeting's pin in the new meeting's map.
    let active = true
    let settled = false
    let marker: KakaoMarkerInstance | null = null
    let canvas: HTMLDivElement | null = null
    let observer: ResizeObserver | null = null
    let searchTimer: number | undefined

    const cleanup = () => {
      window.clearTimeout(searchTimer)
      observer?.disconnect()
      observer = null
      try { marker?.setMap(null) } catch { /* Keep removing our owned DOM on SDK failure. */ }
      marker = null
      canvas?.replaceChildren()
      canvas?.remove()
      canvas = null
    }

    const fail = (reason: 'not-found' | 'error') => {
      if (!active || settled) return
      settled = true
      cleanup()
      setStatus(reason)
    }

    const showPoint = (maps: KakaoMapsNamespace, latitude: number, longitude: number, place: LivePlace | null = null) => {
      if (!active || settled) return
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
          Math.abs(latitude) > 90 || Math.abs(longitude) > 180) {
        fail('not-found')
        return
      }

      settled = true
      window.clearTimeout(searchTimer)
      try {
        canvas = document.createElement('div')
        canvas.className = styles.canvas
        host.appendChild(canvas)

        const point = new maps.LatLng(latitude, longitude)
        const map = new maps.Map(canvas, { center: point, level: 3 })
        marker = new maps.Marker({ map, position: point, title: '모임 위치' })
        // A compact, fixed location preview shouldn't steal page scrolling or keyboard focus.
        map.setDraggable?.(false)
        map.setZoomable?.(false)
        map.setKeyboardShortcuts?.(false)

        if ('ResizeObserver' in window && map.relayout) {
          observer = new ResizeObserver(() => {
            if (!active) return
            try {
              map.relayout?.()
              map.setCenter(point)
            } catch {
              // The map is a convenience; the exact official links remain available.
            }
          })
          observer.observe(host)
        }

        setLivePlace(place)
        setStatus('ready')
      } catch {
        cleanup()
        setStatus('error')
      }
    }

    void loadKakaoMapsSdk().then((maps) => {
      if (!active) return
      try {
        if (lat !== null && lng !== null) {
          showPoint(maps, lat, lng)
          return
        }
        if (!placeId) {
          fail('not-found')
          return
        }

        // Kakao FAQ allows fresh lookup against independently authored text + saved place ID.
        // No fuzzy match, no retained provider response, no geolocation or guessed coordinate.
        const places = new maps.services.Places()
        searchTimer = window.setTimeout(() => fail('error'), 8_000)
        places.keywordSearch(query, (items, responseStatus) => {
          if (!active || settled) return
          if (responseStatus === maps.services.Status.ZERO_RESULT) {
            fail('not-found')
            return
          }
          if (responseStatus !== maps.services.Status.OK || !Array.isArray(items)) {
            fail('error')
            return
          }
          const match = findExactLivePlace(items, placeId)
          if (!match) {
            fail('not-found')
            return
          }
          const { lat: matchLat, lng: matchLng, name, address } = match
          showPoint(maps, matchLat, matchLng, { name, address })
        }, { size: 15 })
      } catch {
        fail('error')
      }
    }, () => fail('error'))

    return () => {
      active = false
      cleanup()
    }
  }, [lat, lng, placeId, query])

  const unavailable = status === 'unavailable' || status === 'not-found' || status === 'error'
  return (
    <>
      {livePlace && (
        <div className={styles.address}>
          {livePlace.name && <p className={styles.name}>{livePlace.name}</p>}
          {livePlace.address && <p className={styles.detail}>{livePlace.address}</p>}
          <p className={styles.detail}>장소 검색: 카카오맵 오픈 API (현재 검색 결과)</p>
        </div>
      )}
      <div hidden={unavailable} className={styles.preview}>
        <div
          ref={hostRef}
          className={styles.mapHost}
          role="region"
          aria-label="저장된 모임 위치 지도"
          aria-busy={status === 'loading' || undefined}
        />
        {status === 'loading' && (
          <p className={styles.loadingText} role="status">지도를 불러오는 중이에요…</p>
        )}
      </div>
      {unavailable && (
        <p className={styles.notice} role="status">
          {status === 'not-found'
            ? '저장된 장소와 일치하는 검색 결과를 찾지 못했어요. 아래 카카오맵 링크에서 장소를 확인해 주세요.'
            : '인앱 지도는 현재 표시할 수 없어요. 아래 카카오맵 버튼에서 저장된 위치를 확인할 수 있어요.'}
        </p>
      )}
    </>
  )
}

export function MeetingLocationMap({ locationPin, location }: { locationPin: unknown; location: string }) {
  const titleId = useId()
  const pin = parseMeetingLocationPin(locationPin)
  const links = getMeetingLocationLinks(pin)
  const query = pin?.kind === 'place-link' ? meetingLocationQuery(location) : ''
  const searchUrl = !pin ? getLegacyLocationSearchLink(location) : null

  return (
    <section className={styles.section} aria-labelledby={titleId}>
      <div className={styles.heading}>
        <h2 id={titleId} className={styles.title}>
          <MapPin size={20} aria-hidden="true" /> 모임 위치
        </h2>
        <Badge variant={pin ? 'confirmed' : 'neutral'}>
          {pin?.kind === 'manual-pin' ? '지도 위치 지정' : pin?.kind === 'place-link' ? '카카오맵 장소 연결' : '지도 위치 미지정'}
        </Badge>
      </div>

      <p className={styles.name}>{location || '등록된 장소 정보가 없어요.'}</p>
      {pin && links ? (
        <>
          {pin.kind === 'place-link' && (
            <p className={styles.detail}>등록된 공개 장소 텍스트로 카카오맵을 다시 조회해 연결된 장소만 표시해요.</p>
          )}
          <SavedPinPreview
            key={pin.kind === 'manual-pin' ? `pin:${pin.lat},${pin.lng}` : `place:${pin.placeId}:${query}`}
            pin={pin}
            query={query}
          />
          <div className={styles.actions}>
            <a
              href={links.map}
              target="_blank"
              rel="noopener noreferrer"
              className={styles.action}
              aria-label={pin.kind === 'place-link' ? '카카오맵에서 정확한 장소 보기 (새 창)' : '카카오맵 크게 보기 (새 창)'}
            >
              <ExternalLink size={16} aria-hidden="true" />
              {pin.kind === 'place-link' ? '카카오맵에서 정확한 장소 보기' : '카카오맵 크게 보기'}
            </a>
            <a href={links.directions} target="_blank" rel="noopener noreferrer" className={`${styles.action} ${styles.primary}`} aria-label="길찾기 (새 창)">
              <Navigation size={16} aria-hidden="true" /> 길찾기
            </a>
          </div>
        </>
      ) : (
        <>
          <p className={styles.notice}>호스트가 지도에서 위치를 지정하지 않았어요. 장소를 직접 확인해 주세요.</p>
          {searchUrl && (
            <a href={searchUrl} target="_blank" rel="noopener noreferrer" className={styles.action} aria-label="카카오맵 주소 검색 (지정 핀 없음, 새 창)">
              <ExternalLink size={16} aria-hidden="true" /> 카카오맵 주소 검색 (핀 미지정)
            </a>
          )}
        </>
      )}
    </section>
  )
}
