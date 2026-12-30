import { useId, useState } from 'react'
import { ChevronDown, MapPin } from 'lucide-react'
import { Button } from '../../components/ui'
import type { useHomeRegion } from './useHomeRegion'
import styles from './HomeFeed.module.css'

/** Opening this disclosure is never a location request. */
export function HomeRegionTools({ state }: { state: ReturnType<typeof useHomeRegion> }) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const noticeId = useId()
  const hasSettings = state.available || state.defaultEnabled
  return (
    <div className={styles.locationTools} role="group" aria-label="지역 기준">
      <div className={styles.locationStatus}>
        <MapPin size={15} aria-hidden="true" />
        <span role="status">{state.message}</span>
      </div>
      {hasSettings && <>
        <button type="button" className={styles.locationToggle}
          aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
          내 위치 설정 <ChevronDown size={15} aria-hidden="true" />
        </button>
        <div id={panelId} className={styles.locationPanel} hidden={!open}>
          <p id={noticeId} className={styles.locationNotice}>
            {state.available && '위치 좌표는 카카오에 보내 동네를 확인하고, 확인한 법정동 코드로 이음 서버에서 모임을 검색해요. 위치는 이 탭에서만 최대 5분 사용해요. '}
            기본값을 켜면 다음 방문에 이미 허용된 위치 권한만 사용해요.
          </p>
          <div className={styles.locationActions}>
            {state.available && <Button variant="secondary" size="sm" aria-describedby={noticeId}
              onClick={state.busy ? state.stopLocation : state.useLocation}>
              {state.busy ? '위치 확인 취소' : '내 위치 사용'}
            </Button>}
            <label className={styles.locationPreference}>
              <input type="checkbox" checked={state.defaultEnabled} aria-describedby={noticeId}
                onChange={event => state.chooseDefault(event.target.checked)} />
              내 위치를 기본으로 사용
            </label>
          </div>
        </div>
      </>}
    </div>
  )
}
