import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, Search } from 'lucide-react'
import { findRegionByCode, searchRegions, type RegionChoice } from './regionCatalog'
import field from '../../components/ui/Field.module.css'
import dropdown from '../../components/ui/FilterSelect.module.css'
import styles from './RegionPicker.module.css'

interface RegionPickerProps {
  value: string
  onChange: (region: RegionChoice | null) => void
  label: string
  id?: string
  disabled?: boolean
  required?: boolean
  /** Search filters can keep the last applied region until a new choice commits. */
  clearOnEdit?: boolean
  placeholder?: string
  hint?: string
  error?: string
}
interface Placement { above: boolean; style: CSSProperties }
function measure(input: HTMLInputElement): Placement | null {
  const rect = input.getBoundingClientRect(), view = window.visualViewport
  const left = (view?.offsetLeft ?? 0) + 8, top = (view?.offsetTop ?? 0) + 8
  const right = left + (view?.width ?? window.innerWidth) - 16
  const bottom = top + (view?.height ?? window.innerHeight) - 16
  const header = Math.max(top, parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-offset')) || 0)
  const footer = bottom - (window.innerWidth < 768 ? 64 : 0)
  const below = footer - rect.bottom - 4, above = rect.top - header - 4
  if (!rect.width || rect.bottom < header || rect.top > footer) return null
  const up = below < 220 && above > below
  const maxHeight = Math.min(280, up ? above : below)
  if (maxHeight < 44) return null
  const width = Math.min(Math.max(180, rect.width), right - left)
  return { above: up, style: { width, maxHeight, left: Math.max(left, Math.min(rect.left, right - width)), top: up ? rect.top - 4 : rect.bottom + 4 } }
}

/** The searchable text is not the form value. Editing invalidates the previous
 * code; only clicking an official option or accepting it by keyboard commits. */
export function RegionPicker({ value, onChange, label, id: explicitId, disabled, required,
  clearOnEdit = true, placeholder = '시·군·구 또는 읍·면·동 검색', hint = '지역명을 검색한 뒤 목록에서 선택해 주세요.', error }: RegionPickerProps) {
  const generated = useId(), id = explicitId ?? generated, listId = id + '-list'
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const [position, setPosition] = useState<Placement | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const activeOption = useRef<HTMLDivElement>(null)
  const selected = findRegionByCode(value)
  const choices = useMemo(() => searchRegions(query), [query])
  const open = editing && !!position && !disabled
  const itemId = (index: number) => listId + '-' + index

  function start() {
    if (!input.current || disabled) return
    setPosition(measure(input.current)); setQuery(selected?.name ?? ''); setActive(-1); setEditing(true)
  }
  function choose(region: RegionChoice) {
    onChange(region); setEditing(false); setActive(-1)
  }

  useEffect(() => {
    if (!editing || disabled) return
    const anchor = input.current
    if (!anchor) return
    const reposition = (event?: Event) => {
      if (event?.target instanceof Node && list.current?.contains(event.target)) return
      setPosition(measure(anchor))
    }
    const outside = (event: Event) => {
      if (event.target instanceof Node && event.target !== anchor && !list.current?.contains(event.target)) setEditing(false)
    }
    document.addEventListener('pointerdown', outside, true)
    window.addEventListener('resize', reposition)
    window.addEventListener('scroll', reposition, true)
    window.visualViewport?.addEventListener('resize', reposition)
    window.visualViewport?.addEventListener('scroll', reposition)
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => reposition()) : null
    ro?.observe(anchor)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      window.removeEventListener('resize', reposition)
      window.removeEventListener('scroll', reposition, true)
      window.visualViewport?.removeEventListener('resize', reposition)
      window.visualViewport?.removeEventListener('scroll', reposition)
      ro?.disconnect()
    }
  }, [editing, disabled])

  useLayoutEffect(() => {
    const menu = list.current, option = activeOption.current
    if (!open || !menu || !option) return
    if (option.offsetTop < menu.scrollTop) menu.scrollTop = option.offsetTop
    else if (option.offsetTop + option.offsetHeight > menu.scrollTop + menu.clientHeight)
      menu.scrollTop = option.offsetTop + option.offsetHeight - menu.clientHeight
  }, [open, active])

  function onKeys(e: KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      if (!editing) { start(); return }
      setActive(a => choices.length ? Math.max(0, Math.min(choices.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))) : -1)
    } else if (e.key === 'Enter' && editing) {
      e.preventDefault()
      if (open && active >= 0 && choices[active]) choose(choices[active])
    } else if (e.key === 'Escape' && editing) {
      e.preventDefault(); e.stopPropagation(); setEditing(false)
    }
  }
  const describe = [hint && id + '-hint', error && id + '-error'].filter(Boolean).join(' ') || undefined

  return <div className={field.field}>
    <label id={id + '-label'} htmlFor={id} className={field.label}>{label}{required && <span aria-hidden="true" className={field.required}> *</span>}</label>
    <div className={styles.inputWrap}>
      <Search aria-hidden="true" size={17} className={styles.icon} />
      <input id={id} ref={input} type="text" role="combobox" autoComplete="off" maxLength={100}
        aria-autocomplete="list" aria-haspopup="listbox" aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 && choices[active] ? itemId(active) : undefined}
        aria-required={required || undefined} aria-invalid={!!error || undefined} aria-describedby={describe}
        disabled={disabled} className={field.control + ' ' + styles.input} placeholder={placeholder}
        value={editing && !disabled ? query : selected?.name ?? ''}
        onFocus={e => { start(); e.currentTarget.select() }} onClick={() => { if (!editing) start() }}
        onBlur={() => setEditing(false)} onKeyDown={onKeys}
        onChange={e => {
          // A legacy row can have a stored region string but no current code.
          // Notify on its first edit too: an attempted replacement is not an unchanged legacy value.
          if (clearOnEdit && (value || !query || !editing)) onChange(null)
          setQuery(e.target.value); setActive(-1); setEditing(true)
          if (input.current) setPosition(measure(input.current))
        }} />
    </div>
    {hint && <span id={id + '-hint'} className={field.hint}>{hint}</span>}
    {error && <span id={id + '-error'} className={field.error}>{error}</span>}
    {open && position && createPortal(<div ref={list} role="listbox" id={listId} aria-labelledby={id + '-label'}
      className={dropdown.popup} data-open={true} data-above={position.above} style={position.style}>
      {choices.map((region, i) => <div key={region.code} id={itemId(i)} role="option"
        aria-label={region.name} aria-selected={value === region.code}
        className={dropdown.option} data-active={active === i} ref={active === i ? activeOption : undefined}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(region)}>
        <span>{region.name}</span><Check size={16} aria-hidden="true" className={dropdown.check} />
      </div>)}
      {!choices.length && <div role="option" aria-selected={false} aria-disabled="true" className={styles.empty}>일치하는 법정 지역이 없어요.</div>}
    </div>, document.body)}
  </div>
}
