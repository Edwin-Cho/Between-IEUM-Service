import { useId, useState } from 'react'
import { Search, SlidersHorizontal } from 'lucide-react'
import { Button, Card, Input, Select, type SelectOption } from '../../components/ui'
import { MENU_CATEGORIES } from '../../types/domain'
import { STATUS_OPTIONS } from './format'
import styles from './FilterBar.module.css'

export type FilterKey = 'menu' | 'region' | 'date' | 'status'

export interface FilterBarProps {
  keyword: string
  values: Record<FilterKey, string>
  regionOptions: SelectOption[]
  dateOptions: SelectOption[]
  onKeywordChange: (value: string) => void
  onChange: (key: FilterKey, value: string) => void
}

const MENU_OPTIONS = MENU_CATEGORIES.map((c) => ({ value: c, label: c }))

export const KEYWORD_INPUT_ID = 'home-filter-q'

export function FilterBar({ keyword, values, regionOptions, dateOptions, onKeywordChange, onChange }: FilterBarProps) {
  // 768px 미만에서만 쓰는 접힘 토글 (768px+ 에서는 CSS 로 항상 펼침, 토글 숨김)
  const [open, setOpen] = useState(false)
  const panelId = useId()
  const applied = (Object.keys(values) as FilterKey[]).filter((key) => values[key] !== '').length

  return (
    <Card as="section" tone="plain" padding="none" className={styles.bar} aria-label="모임 필터">
      <Input
        id={KEYWORD_INPUT_ID}
        className={styles.keyword}
        label="모임 제목·소개 검색"
        hideLabel
        type="search"
        placeholder="모임 검색"
        leadingIcon={<Search size={16} aria-hidden="true" />}
        value={keyword}
        onChange={(e) => onKeywordChange(e.target.value)}
      />
      <Button
        variant="secondary"
        className={styles.toggle}
        icon={<SlidersHorizontal size={18} aria-hidden="true" />}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((v) => !v)}
      >
        {applied > 0 ? `필터 (${applied})` : '필터'}
      </Button>
      <div id={panelId} className={`${styles.selects} ${open ? styles.open : ''}`}>
        <Select
          label="메뉴"
          placeholderOption="전체 메뉴"
          options={MENU_OPTIONS}
          value={values.menu}
          onChange={(e) => onChange('menu', e.target.value)}
        />
        <Select
          label="지역"
          placeholderOption="전체 지역"
          options={regionOptions}
          value={values.region}
          onChange={(e) => onChange('region', e.target.value)}
        />
        <Select
          label="날짜"
          placeholderOption="모든 날짜"
          options={dateOptions}
          value={values.date}
          onChange={(e) => onChange('date', e.target.value)}
        />
        <Select
          label="모집 상태"
          placeholderOption="전체 상태"
          options={STATUS_OPTIONS}
          value={values.status}
          onChange={(e) => onChange('status', e.target.value)}
        />
      </div>
    </Card>
  )
}
