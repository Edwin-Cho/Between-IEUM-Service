/**
 * Kakao Maps JavaScript SDK 동적 로더 (클라이언트 키 전용).
 * VITE_KAKAO_MAP_KEY 가 비어 있거나 로드에 실패하면 reject 하여
 * 맛집 탐방 화면이 샘플 서울 맛집 모드로 자동 폴백하도록 합니다.
 */

export interface KakaoLatLng {
  getLat(): number
  getLng(): number
}

export interface KakaoMapInstance {
  setCenter(latlng: KakaoLatLng): void
  setLevel(level: number): void
  panTo(latlng: KakaoLatLng): void
  getCenter(): KakaoLatLng
  relayout?(): void
  setDraggable?(draggable: boolean): void
  setZoomable?(zoomable: boolean): void
  setKeyboardShortcuts?(enabled: boolean): void
}

export interface KakaoMapMouseEvent {
  latLng: KakaoLatLng
}

export interface KakaoMarkerInstance {
  setMap(map: KakaoMapInstance | null): void
}

export interface KakaoInfoWindowInstance {
  open(map: KakaoMapInstance, marker?: KakaoMarkerInstance): void
  close(): void
}

export interface KakaoPlaceResult {
  id: string
  place_name: string
  category_name: string
  phone: string
  address_name: string
  road_address_name: string
  x: string // longitude
  y: string // latitude
  place_url: string
  distance: string
}

export interface KakaoRegionAddress {
  address_type?: string
  address_name?: string
  address?: { address_name?: string; b_code?: string } | null
  x: string
  y: string
}

export interface KakaoPlacesSearchOptions {
  location?: KakaoLatLng
  radius?: number
  sort?: string
  size?: number
  category_group_code?: string
}

export interface KakaoPlacesService {
  keywordSearch(
    keyword: string,
    callback: (data: KakaoPlaceResult[], status: string, pagination?: { hasNextPage: boolean; nextPage(): void }) => void,
    options?: KakaoPlacesSearchOptions,
  ): void
  categorySearch(
    categoryCode: string,
    callback: (data: KakaoPlaceResult[], status: string, pagination?: { hasNextPage: boolean; nextPage(): void }) => void,
    options?: KakaoPlacesSearchOptions,
  ): void
}

export interface KakaoMapsNamespace {
  load(callback: () => void): void
  LatLng: new (lat: number, lng: number) => KakaoLatLng
  Map: new (container: HTMLElement, options: { center: KakaoLatLng; level: number; keyboardShortcuts?: boolean }) => KakaoMapInstance
  Marker: new (options: { map?: KakaoMapInstance; position: KakaoLatLng; title?: string }) => KakaoMarkerInstance
  InfoWindow: new (options: { content: string }) => KakaoInfoWindowInstance
  event: {
    addListener(target: unknown, type: string, handler: (event: KakaoMapMouseEvent) => void): void
    removeListener(target: unknown, type: string, handler: (event: KakaoMapMouseEvent) => void): void
  }
  services: {
    Geocoder: new () => {
      coord2RegionCode(lng: number, lat: number, callback: (rows: { region_type: string; code: string }[], status: string) => void): void
      addressSearch(query: string, callback: (rows: KakaoRegionAddress[], status: string) => void): void
    }
    Places: new () => KakaoPlacesService
    Status: {
      OK: string
      ZERO_RESULT: string
      ERROR: string
    }
    SortBy: {
      DISTANCE: string
      ACCURACY: string
    }
  }
}

declare global {
  interface Window {
    kakao?: {
      maps?: KakaoMapsNamespace
    }
  }
}

const SCRIPT_ID = 'ieum-kakao-maps-sdk'
let loaderPromise: Promise<KakaoMapsNamespace> | null = null
let retryFailedScript = false

export function getKakaoMapKey(): string {
  return import.meta.env.VITE_KAKAO_MAP_KEY?.trim() ?? ''
}

export function loadKakaoMapsSdk(
  apiKey = getKakaoMapKey(),
  timeoutMs = 12_000,
): Promise<KakaoMapsNamespace> {
  if (!apiKey) return Promise.reject(new Error('Kakao Maps key is not configured'))
  if (loaderPromise) return loaderPromise

  // Always wait for maps.load, even if a script already created the namespace.
  // Remove failed/expired tags so remounting starts a fresh attempt.
  const pending = new Promise<KakaoMapsNamespace>((resolve, reject) => {
    let settled = false
    let script: HTMLScriptElement | null = null
    const cleanup = () => {
      window.clearTimeout(timeout)
      script?.removeEventListener('load', finish)
      script?.removeEventListener('error', onError)
    }
    const fail = (message: string) => {
      if (settled) return
      settled = true
      cleanup()
      script?.remove()
      retryFailedScript = true
      reject(new Error(message))
    }
    const onError = () => fail('Kakao Maps SDK script failed to load')
    const finish = () => {
      if (settled) return
      try {
        const maps = window.kakao?.maps
        if (!maps) return fail('Kakao Maps SDK namespace missing')
        maps.load(() => {
          if (settled) return
          const loaded = window.kakao?.maps
          if (!loaded?.services || !loaded.Map || !loaded.LatLng) {
            return fail('Kakao Maps services library failed to initialize')
          }
          settled = true
          retryFailedScript = false
          cleanup()
          resolve(loaded)
        })
      } catch {
        fail('Kakao Maps SDK initialization failed')
      }
    }

    const timeout = window.setTimeout(() => fail('Kakao Maps SDK timed out'), timeoutMs)
    script = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    if (window.kakao?.maps && !retryFailedScript) {
      finish()
      return
    }
    if (script) script.remove()
    script = document.createElement('script')
    script.id = SCRIPT_ID
    script.async = true
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(apiKey)}&libraries=services&autoload=false`
    script.addEventListener('load', finish, { once: true })
    script.addEventListener('error', onError, { once: true })
    document.head.appendChild(script)
  })
  loaderPromise = pending
  // Reset only failed attempts; keep successful promise for route remounts.
  void pending.catch(() => {
    if (loaderPromise === pending) loaderPromise = null
  })
  return pending
}
