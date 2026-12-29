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

export interface KakaoPlacesSearchOptions {
  location?: KakaoLatLng
  radius?: number
  sort?: string
  size?: number
}

export interface KakaoPlacesService {
  keywordSearch(
    keyword: string,
    callback: (data: KakaoPlaceResult[], status: string) => void,
    options?: KakaoPlacesSearchOptions,
  ): void
  categorySearch(
    categoryCode: string,
    callback: (data: KakaoPlaceResult[], status: string) => void,
    options?: KakaoPlacesSearchOptions,
  ): void
}

export interface KakaoMapsNamespace {
  load(callback: () => void): void
  LatLng: new (lat: number, lng: number) => KakaoLatLng
  Map: new (container: HTMLElement, options: { center: KakaoLatLng; level: number }) => KakaoMapInstance
  Marker: new (options: { map?: KakaoMapInstance; position: KakaoLatLng; title?: string }) => KakaoMarkerInstance
  InfoWindow: new (options: { content: string }) => KakaoInfoWindowInstance
  event: {
    addListener(target: unknown, type: string, handler: () => void): void
  }
  services: {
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

export function getKakaoMapKey(): string {
  return import.meta.env.VITE_KAKAO_MAP_KEY?.trim() ?? ''
}

export function loadKakaoMapsSdk(): Promise<KakaoMapsNamespace> {
  const apiKey = getKakaoMapKey()
  if (!apiKey) {
    return Promise.reject(new Error('VITE_KAKAO_MAP_KEY is not configured'))
  }

  if (window.kakao?.maps?.services) {
    return Promise.resolve(window.kakao.maps)
  }

  if (loaderPromise) return loaderPromise

  loaderPromise = new Promise<KakaoMapsNamespace>((resolve, reject) => {
    const finish = () => {
      const maps = window.kakao?.maps
      if (!maps) {
        loaderPromise = null
        reject(new Error('Kakao Maps SDK namespace missing'))
        return
      }
      maps.load(() => {
        if (window.kakao?.maps?.services) resolve(window.kakao.maps)
        else {
          loaderPromise = null
          reject(new Error('Kakao Maps services library failed to initialize'))
        }
      })
    }

    const existing = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null
    if (existing) {
      if (window.kakao?.maps) {
        finish()
        return
      }
      existing.addEventListener('load', finish, { once: true })
      existing.addEventListener(
        'error',
        () => {
          loaderPromise = null
          reject(new Error('Kakao Maps SDK script failed to load'))
        },
        { once: true },
      )
      return
    }

    const script = document.createElement('script')
    script.id = SCRIPT_ID
    script.async = true
    script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(apiKey)}&libraries=services&autoload=false`
    script.addEventListener('load', finish, { once: true })
    script.addEventListener(
      'error',
      () => {
        loaderPromise = null
        reject(new Error('Kakao Maps SDK script failed to load'))
      },
      { once: true },
    )
    document.head.appendChild(script)
  })

  return loaderPromise
}
