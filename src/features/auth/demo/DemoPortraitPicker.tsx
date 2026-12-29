import { useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { DEMO_PORTRAITS } from './demoPortraits'
import styles from './DemoPortraitPicker.module.css'

export function DemoPortraitPicker({ disabled, onChoose }: { disabled: boolean; onChoose: (number: string) => void }) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  return (
    <div className={styles.picker}>
      <button type="button" ref={trigger} className={styles.toggle} disabled={disabled}
        aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
        체험용 프로필 사진 고르기
        <ChevronDown size={16} aria-hidden="true" className={open ? styles.rotated : undefined} />
      </button>
      <div id={panel} hidden={!open}>
        {open && (
          <>
            <p className={styles.note}>실제 회원이 아닌 AI로 만든 예시 사진이에요. 마음에 드는 사진을 골라 미리 보세요.</p>
            <div className={styles.grid}>
              {DEMO_PORTRAITS.map(({ number, url }) => (
                <button type="button" className={styles.sample} disabled={disabled} key={number}
                  aria-label={`예시 사진 ${number} 미리보기`}
                  onClick={() => {
                    setOpen(false)
                    trigger.current?.focus()
                    onChoose(number)
                  }}>
                  <img src={url} width="64" height="64" alt="" loading="lazy" decoding="async" />
                  <span>{number}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
