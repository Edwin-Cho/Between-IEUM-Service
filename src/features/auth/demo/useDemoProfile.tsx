import { useState } from 'react'
import { Input, Select } from '../../../components/ui'
import {
  DEMO_NOTE,
  NOTIFY_OPTIONS,
  SHOW_DEMO_DATA,
  demoArrival,
  loadDemoProfile,
  phoneError,
  saveDemoProfile,
  type NotifySetting,
} from './index'
import styles from './demo.module.css'

const PHONE_INPUT_ID = 'profile-phone'

/** 프로필 화면의 로컬 부가 설정(연락처·알림·평균 도착 지표)을 관리하는 훅 */
export function useDemoProfile(userId: string) {
  const [initial] = useState(() => SHOW_DEMO_DATA ? loadDemoProfile(userId) : { phone: '', notify: 'off' as const })
  const [phone, setPhone] = useState(initial.phone)
  const [notify, setNotify] = useState<NotifySetting>(initial.notify)
  const [phoneValidationError, setPhoneValidationError] = useState<string>()

  if (!SHOW_DEMO_DATA) return { fields: null, arrivalStat: null, save: () => true }

  const save = (): boolean => {
    const nextError = phoneError(phone)
    setPhoneValidationError(nextError)
    if (nextError) {
      document.getElementById(PHONE_INPUT_ID)?.focus()
      return false
    }
    saveDemoProfile(userId, { phone: phone.trim(), notify })
    return true
  }

  const fields = (
    <>
      <Input
        id={PHONE_INPUT_ID}
        label="휴대폰"
        type="tel"
        inputMode="tel"
        autoComplete="off"
        className={styles.field}
        value={phone}
        error={phoneValidationError}
        hint={DEMO_NOTE}
        onChange={(e) => {
          setPhone(e.target.value)
          setPhoneValidationError(undefined)
        }}
      />
      <Select
        id="profile-notify"
        label="알림 설정"
        className={styles.field}
        options={[...NOTIFY_OPTIONS]}
        value={notify}
        hint={DEMO_NOTE}
        onChange={(e) => setNotify(e.target.value as NotifySetting)}
      />
    </>
  )

  const arrival = demoArrival(userId)
  const arrivalStat = (
    <div className={styles.stat}>
      <dt>평균 도착 시간</dt>
      <dd className="tabularNums">
        {arrival.minutes}
        <small>{arrival.unit}</small>
      </dd>
      <dd className={styles.statNote}>로컬 기준</dd>
    </div>
  )

  return { fields, arrivalStat, save }
}
