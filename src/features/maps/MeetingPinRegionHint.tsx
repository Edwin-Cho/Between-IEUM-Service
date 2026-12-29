import { useEffect, useState } from 'react'
import { Button } from '../../components/ui'
import type { RegionChoice } from '../regions/regionCatalog'
import { resolveBoundaryPoint } from '../regions/officialPinBoundary'
import styles from './MeetingLocationPicker.module.css'

// Optional, licensed, independently sourced build-time input. No fixture ships.
// Even when configured, only a fixed local chunk is fetched, never coordinates.
const sources=Object.values(import.meta.glob('../regions/licensed/meeting-boundaries-*.json',{import:'default'}))

export function MeetingPinRegionHint({lat,lng,selected,disabled,onSelect}:{
  lat:number; lng:number; selected:string; disabled:boolean; onSelect:(choice:RegionChoice)=>void
}) {
  const [match,setMatch]=useState<RegionChoice|null>(null)
  const [checked,setChecked]=useState(sources.length!==1)
  useEffect(()=>{
    let current=true
    if (sources.length===1) {
      void sources[0]().then(data=>resolveBoundaryPoint(data,{lat,lng})).then(choice=>{
        if (current) {setMatch(choice);setChecked(true)}
      }).catch(()=>{if(current)setChecked(true)})
    }
    return ()=>{current=false}
  },[lat,lng])
  if (!checked) return <p role="status" className={styles.help}>핀과 공식 지역 경계를 대조하고 있어요…</p>
  if (!match) return <p role="status" className={styles.help}>이 핀의 지역을 자동 확인할 수 없어요. 아래에서 구·동을 직접 검색해 주세요.</p>
  return <div className={styles.suggestion}><p role="status">지도 핀 기준 공식 지역: {match.name}</p>
    {selected!==match.code && <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={()=>onSelect(match)}>이 지역으로 설정</Button>}</div>
}
