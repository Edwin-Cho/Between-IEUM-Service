import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import type { SelectOption } from './Input'
import styles from './FilterSelect.module.css'

export interface FilterSelectProps {
  id?: string
  label: string
  options: SelectOption[]
  value: string
  onValueChange: (value: string) => void
  /** Optional compact visual label; the selected option remains the accessible description. */
  triggerLabel?: string
  placeholderOption?: string
  className?: string
  disabled?: boolean
}

interface Placement {
  left: number
  width: number
  top: number
  maxHeight: number
  above: boolean
}

/* Keep the list out of disclosure/card clipping and within the visible viewport.
   Open upward near the bottom of a small screen rather than burying options under navigation. */
function measure(trigger: HTMLButtonElement): Placement | null {
  const r = trigger.getBoundingClientRect()
  const vv = window.visualViewport
  const top = (vv?.offsetTop ?? 0) + 8
  const left = (vv?.offsetLeft ?? 0) + 8
  const bottom = top + (vv?.height ?? document.documentElement.clientHeight) - 16
  const right = left + (vv?.width ?? document.documentElement.clientWidth) - 16
  const headerBottom = Math.max(top, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-offset')) || 0)
  const footerTop = innerWidth < 768 ? bottom - 64 : bottom
  const availableBelow = Math.max(0, footerTop - r.bottom - 6)
  const availableAbove = Math.max(0, r.top - headerBottom - 6)
  if (!r.width || getComputedStyle(trigger).visibility !== 'visible' || r.bottom <= headerBottom || r.top >= footerTop) return null
  const above = availableAbove > availableBelow && availableBelow < 240
  const height = Math.max(0, Math.min(280, above ? availableAbove : availableBelow))
  if (height < 44) return null
  const width = Math.min(Math.max(r.width, 184), right - left)
  return {
    left: Math.max(left, Math.min(r.left, right - width)),
    width,
    top: above ? r.top - 6 : r.bottom + 6,
    maxHeight: height,
    above,
  }
}

/**
 * Select-only combobox for high-frequency filter fields, not a replacement for
 * native form inputs. Arrow/Page/Home/End explore options without changing the
 * filter; Enter/Space or click applies; Escape cancels; Tab applies and exits.
 */
export function FilterSelect({ id: explicitId, label, options, value, onValueChange, triggerLabel, placeholderOption, className, disabled }: FilterSelectProps) {
  const generatedId = useId()
  const id = explicitId ?? generatedId
  const listId = id + '-options'
  const labelId = id + '-label'
  const choices = placeholderOption === undefined ? options : [{ value: '', label: placeholderOption }, ...options]
  const selected = choices.findIndex((option) => option.value === value)
  const [open, setOpen] = useState(false)
  const [activeValue, setActiveValue] = useState(value)
  const [placement, setPlacement] = useState<Placement | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const popup = useRef<HTMLDivElement>(null)
  const activeItem = useRef<HTMLDivElement>(null)
  const typeAhead = useRef({ text: '', timestamp: 0 })
  const activeIndex = Math.max(0, choices.findIndex((option) => option.value === activeValue))
  const visible = open && !!placement && !disabled && choices.length > 0
  const selectedOption = choices[selected]

  function start(index = Math.max(0, selected)) {
    if (!trigger.current || disabled || !choices.length) return
    const box = measure(trigger.current)
    if (!box) return
    typeAhead.current = { text: '', timestamp: 0 }
    setPlacement(box)
    setActiveValue(choices[index].value)
    setOpen(true)
  }

  function commit(index: number, restoreFocus = true) {
    const choice = choices[index]
    setOpen(false)
    if (choice && (restoreFocus || choice.value !== value)) onValueChange(choice.value)
    if (restoreFocus) trigger.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!visible) return
    const anchor = trigger.current
    if (!anchor) return
    const reposition = (event?: Event) => {
      if (event?.target instanceof Node && popup.current?.contains(event.target)) return
      const next = measure(anchor)
      if (next) setPlacement(next)
      else setOpen(false)
    }
    const outside = (event: Event) => {
      if (!(event.target instanceof Node) || anchor.contains(event.target) || popup.current?.contains(event.target)) return
      setOpen(false)
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('focusin', outside, true)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => reposition()) : null
    resize?.observe(anchor)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('focusin', outside, true)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      window.visualViewport?.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('scroll', reposition)
      resize?.disconnect()
    }
  }, [visible])

  useLayoutEffect(() => {
    const list = popup.current, item = activeItem.current
    if (!visible || !list || !item) return
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop - 4
    else if (item.offsetTop + item.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight + 4
    }
  }, [visible, activeIndex, placement?.maxHeight])

  function keyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const key = event.key
    const count = choices.length
    if (!count || disabled) return
    if (key === 'Tab') {
      if (visible) commit(activeIndex, false)
      return
    }
    if (key === 'Escape' && visible) {
      event.stopPropagation()
      event.preventDefault()
      setOpen(false)
      return
    }
    if (key === 'Enter' || key === ' ') {
      event.preventDefault()
      if (visible) commit(activeIndex)
      else start()
      return
    }
    const offsets: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, PageUp: -5, PageDown: 5 }
    if (Object.hasOwn(offsets, key) || key === 'Home' || key === 'End') {
      event.preventDefault()
      if (!visible) start(key === 'Home' ? 0 : key === 'End' ? count - 1 : Math.max(0, selected))
      else if (event.altKey && key === 'ArrowUp') commit(activeIndex)
      else {
        const index = key === 'Home' ? 0 : key === 'End' ? count - 1 : Math.max(0, Math.min(count - 1, activeIndex + offsets[key]))
        setActiveValue(choices[index].value)
      }
      return
    }
    if (key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
      const now = performance.now()
      const prefix = (now - typeAhead.current.timestamp > 650 ? '' : typeAhead.current.text) + key.toLocaleLowerCase()
      const match = choices.findIndex((option) => option.label.toLocaleLowerCase().startsWith(prefix))
      if (match >= 0) {
        event.preventDefault()
        if (!visible) start(match)
        else setActiveValue(choices[match].value)
      }
      typeAhead.current = { text: prefix, timestamp: now }
    }
  }

  const panelStyle = placement ? {
    left: placement.left, top: placement.top, width: placement.width,
    maxHeight: placement.maxHeight,
  } satisfies CSSProperties : undefined

  return <div className={[styles.field, className ?? ''].filter(Boolean).join(' ')}>
    <label id={labelId} htmlFor={id} className={styles.label}>{label}</label>
    <button type="button" ref={trigger} id={id} role="combobox" aria-labelledby={labelId}
      aria-haspopup="listbox" aria-controls={visible ? listId : undefined} aria-expanded={visible} aria-describedby={id + '-value'}
      aria-activedescendant={visible ? listId + '-' + activeIndex : undefined}
      disabled={disabled || choices.length === 0} data-selected={Boolean(selectedOption && (value !== '' || placeholderOption === undefined))}
      className={styles.control} onKeyDown={keyDown} onClick={() => visible ? setOpen(false) : start()}>
      <span id={triggerLabel === undefined ? id + '-value' : undefined} className={styles.value} key={value}>{triggerLabel ?? selectedOption?.label ?? '선택'}</span>
      {triggerLabel !== undefined && <span hidden id={id + '-value'}>현재 선택: {selectedOption?.label ?? '없음'}</span>}
      <ChevronDown aria-hidden="true" size={17} className={styles.chevron} />
    </button>
    {placement && createPortal(
      <div ref={popup} className={styles.popup} role="listbox" id={listId} aria-labelledby={labelId}
        aria-hidden={!visible || undefined} inert={!visible} data-open={visible} data-above={placement.above} style={panelStyle}>
        {choices.map((choice, index) => <div role="option" id={listId + '-' + index}
          key={choice.value} aria-selected={index === selected} data-active={index === activeIndex}
          ref={index === activeIndex ? activeItem : undefined} className={styles.option}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => commit(index)}>
          <span>{choice.label}</span>
          <Check className={styles.check} size={17} strokeWidth={2.5} aria-hidden="true" />
        </div>)}
      </div>, document.body)}
  </div>
}
