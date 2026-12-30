import { useId, type ReactNode } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { Button, Card, Input } from '../../components/ui'
import { RegionPicker } from '../regions/RegionPicker'
import { findRegionByName } from '../regions/regionCatalog'
import { DateCalendar } from './DateCalendar'
import styles from './FilterBar.module.css'

export type FilterKey = 'menu' | 'region' | 'date' | 'status'

export interface FilterBarProps {
  locationTools?: ReactNode
  keyword: string
  values: Record<FilterKey, string>
  regionNames: string[]
  today: string
  expanded: boolean
  onExpandedChange: (value: boolean) => void
  onRegionSearchEdit: () => void
  onKeywordChange: (value: string) => void
  onChange: (key: FilterKey, value: string) => void
}
export const KEYWORD_INPUT_ID = 'home-filter-q'

export function FilterBar({ locationTools, keyword, values, regionNames, today, expanded: open, onExpandedChange: setOpen, onRegionSearchEdit, onKeywordChange, onChange }: FilterBarProps) {
  const panelId = useId()
  const applied = Number(Boolean(values.region)) + Number(Boolean(values.date))
  const region = findRegionByName(values.region)
  const selected = [region?.name ?? values.region, values.date].filter(Boolean).join(' · ')
  return (
    <Card as="section" tone="plain" padding="none" className={styles.bar} aria-label="모임 필터">
      <Input id={KEYWORD_INPUT_ID} className={styles.keyword} label="모임 제목·소개 검색" hideLabel type="search"
        placeholder="모임 검색" leadingIcon={<Search size={16} aria-hidden="true" />} value={keyword}
        onChange={(e) => onKeywordChange(e.target.value)} />
      <Button variant="secondary" className={styles.toggle} icon={<SlidersHorizontal size={17} aria-hidden="true" />}
        aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(!open)}>
        지역·날짜{applied > 0 && <span className={styles.badge} aria-label={applied + '개 적용'}>{applied}</span>}
      </Button>
      {selected && !open && <span className={styles.summary}>선택한 조건: {selected}</span>}
      <div id={panelId} className={styles.selects + (open ? ' ' + styles.open : '')}>
        <RegionPicker id="home-filter-region" label="지역" value={region?.code ?? ''} clearOnEdit={false}
          onQueryEdit={onRegionSearchEdit}
          placeholder="전체 지역 · 구/동 검색" hint="지역명을 입력하고 목록에서 선택하면 적용돼요."
          browse={{ existingNames: regionNames, selectedName: values.region, onChooseLegacy: label => onChange('region', label) }}
          onChange={choice => onChange('region', choice?.name ?? '')} />
        <DateCalendar value={values.date} today={today} onChange={(day) => onChange('date', day)} />
      </div>
      {locationTools}
    </Card>
  )
}
