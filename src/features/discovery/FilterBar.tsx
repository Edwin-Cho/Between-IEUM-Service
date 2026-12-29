import { useId, useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { Button, Card, Input, FilterSelect, type SelectOption } from '../../components/ui'
import { DateCalendar } from './DateCalendar'
import styles from './FilterBar.module.css'

export type FilterKey = 'menu' | 'region' | 'date' | 'status'

export interface FilterBarProps {
  keyword: string
  values: Record<FilterKey, string>
  regionOptions: SelectOption[]
  today: string
  onKeywordChange: (value: string) => void
  onChange: (key: FilterKey, value: string) => void
}
export const KEYWORD_INPUT_ID = 'home-filter-q'

export function FilterBar({ keyword, values, regionOptions, today, onKeywordChange, onChange }: FilterBarProps) {
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const applied = Number(Boolean(values.region)) + Number(Boolean(values.date))
  const selected = [values.region, values.date].filter(Boolean).join(' · ')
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
        <FilterSelect id="home-filter-region" label="지역" placeholderOption="전체 지역" options={regionOptions} value={values.region}
          onValueChange={(value) => onChange('region', value)} />
        <DateCalendar value={values.date} today={today} onChange={(day) => onChange('date', day)} />
      </div>
    </Card>
  )
}
