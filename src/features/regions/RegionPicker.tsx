import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Check, Search } from 'lucide-react'
import { findRegionByCode, findRegionByName, searchRegions, type RegionChoice } from './regionCatalog'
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
  /** A typed edit is not a selection; filters can cancel a pending external lookup. */
  onQueryEdit?: () => void
  /** Read-only discovery filters, not writable meeting locations. Existing
   * free-form regions can be selected, but arbitrary typed text never commits. */
  browse?: {
    existingNames: readonly string[]
    selectedName: string
    onChooseLegacy: (label: string) => void
  }
}
type PickerItem =
  | { kind: 'all'; key: string; name: string }
  | { kind: 'official'; key: string; name: string; region: RegionChoice }
  | { kind: 'legacy'; key: string; name: string }
const officialItem = (region: RegionChoice): PickerItem => ({
  kind: 'official', key: 'official:' + region.code, name: region.name, region,
})
const searchText = (v: string) => v.normalize('NFC').toLocaleLowerCase('ko').trim().replace(/\s+/gu, ' ')

function feedItems(query: string, existingNames: readonly string[], appliedName: string): PickerItem[] {
  const q = searchText(query)
  const result: PickerItem[] = q ? [] : [{ kind: 'all', key: 'all:', name: '전체 지역' }]
  const seen = new Set<string>()
  const add = (item: PickerItem) => {
    if (!seen.has(item.key)) { seen.add(item.key); result.push(item) }
  }
  // For a blank search, show regions that actually have meetings first.
  // For a named search, the national catalogue has priority over free-form labels.
  if (q) searchRegions(q).forEach(region => add(officialItem(region)))
  if (!q && appliedName) {
    const current = findRegionByName(appliedName)
    if (current) add(officialItem(current))
    else if (existingNames.includes(appliedName)) add({ kind: 'legacy', key: 'legacy:' + appliedName, name: appliedName })
  }
  let added = 0
  for (const name of existingNames) {
    if (added >= 8) break
    if (!name) continue
    const region = findRegionByName(name)
    if (region) {
      if (!q) { add(officialItem(region)); added++ }
      continue
    }
    const label = searchText(name)
    if (!q || q.split(' ').every(word => label.includes(word))) {
      add({ kind: 'legacy', key: 'legacy:' + name, name }); added++
    }
  }
  if (!q) searchRegions('').forEach(region => add(officialItem(region)))
  return result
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

/** A query is not a selection. Form fields invalidate the old code on edit;
 * discovery filters keep the committed region until an explicit selection. */
export function RegionPicker({ value, onChange, label, id: explicitId, disabled, required,
  browse, onQueryEdit, clearOnEdit = true, placeholder = '시·군·구 또는 읍·면·동 검색', hint = '지역명을 검색한 뒤 목록에서 선택해 주세요.', error }: RegionPickerProps) {
  const generated = useId(), id = explicitId ?? generated, listId = id + '-list'
  const [editing, setEditing] = useState(false)
  const [query, setQuery] = useState('')
  const [typed, setTyped] = useState(false)
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const [position, setPosition] = useState<Placement | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const activeOption = useRef<HTMLDivElement>(null)
  const selected = findRegionByCode(value)
  const selectedName = selected?.name ?? browse?.selectedName ?? ''
  const sourceNames = browse?.existingNames
  const choices = useMemo(() => sourceNames
    ? feedItems(typed ? query : '', sourceNames, selectedName)
    : searchRegions(query).map(officialItem), [query, typed, sourceNames, selectedName])
  const active = choices.findIndex(item => item.key === activeKey)
  const open = editing && !!position && !disabled
  const itemId = (index: number) => listId + '-' + index

  function start() {
    if (!input.current || disabled) return
    setPosition(measure(input.current)); setQuery(selectedName); setTyped(false); setActiveKey(null); setEditing(true)
  }
  function choose(item: PickerItem) {
    if (item.kind === 'official') onChange(item.region)
    else if (item.kind === 'legacy') browse?.onChooseLegacy(item.name)
    else onChange(null)
    setEditing(false); setActiveKey(null)
    // On touch, relinquish the virtual keyboard so the filtered cards are visible.
    if (browse && window.matchMedia('(pointer: coarse)').matches) input.current?.blur()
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
      const next = Math.max(0, Math.min(choices.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)))
      setActiveKey(choices[next]?.key ?? null)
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
        value={editing && !disabled ? query : selectedName}
        data-applied={browse && selectedName ? true : undefined}
        onFocus={e => { start(); e.currentTarget.select() }} onClick={() => { if (!editing) start() }}
        onBlur={() => setEditing(false)} onKeyDown={onKeys}
        onChange={e => {
          // An external location store may re-render synchronously during cancellation.
          // Capture the authored input before notifying the other control.
          const nextQuery = e.currentTarget.value
          onQueryEdit?.()
          // A legacy row can have a stored region string but no current code.
          // Notify on its first edit too: an attempted replacement is not an unchanged legacy value.
          if (clearOnEdit && (value || !query || !editing)) onChange(null)
          setQuery(nextQuery); setTyped(true); setActiveKey(null); setEditing(true)
          if (input.current) setPosition(measure(input.current))
        }} />
      {browse && selectedName && <button type="button" className={styles.clear} aria-label="지역 필터 해제"
        title="전체 지역으로" onClick={event => {
          // The clear button disappears. Preserve keyboard focus without scrolling or reopening the list.
          if (event.detail === 0) input.current?.focus({ preventScroll: true })
          onChange(null); setQuery(''); setTyped(false); setEditing(false); setActiveKey(null)
        }}>
        <span aria-hidden="true">×</span>
      </button>}
    </div>
    {hint && <span id={id + '-hint'} className={browse ? 'visually-hidden' : field.hint}>{hint}</span>}
    {error && <span id={id + '-error'} className={field.error}>{error}</span>}
    {open && position && createPortal(<div ref={list} role="listbox" id={listId} aria-labelledby={id + '-label'}
      className={dropdown.popup} data-open={true} data-above={position.above} style={position.style}>
      {browse && hint && <div aria-hidden="true" className={styles.pickerHint}>{hint}</div>}
      {choices.map((item, i) => <div key={item.key} id={itemId(i)} role="option"
        aria-label={item.name} aria-selected={item.kind === 'all' ? !selectedName
          : item.kind === 'legacy' ? !selected && selectedName === item.name : value === item.region.code}
        className={dropdown.option} data-active={active === i} ref={active === i ? activeOption : undefined}
        onMouseDown={e => e.preventDefault()} onClick={() => choose(item)}>
        <span>{item.name}{item.kind === 'legacy' && <small className={styles.legacy}>기존 모임 지역</small>}</span><Check size={16} aria-hidden="true" className={dropdown.check} />
      </div>)}
      {!choices.length && <div role="option" aria-selected={false} aria-disabled="true" className={styles.empty}>{browse ? '일치하는 지역이 없어요.' : '일치하는 법정 지역이 없어요.'}</div>}
    </div>, document.body)}
  </div>
}
