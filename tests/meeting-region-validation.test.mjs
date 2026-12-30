import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EMPTY_VALUES, meetingRegionFields, validateMeetingForm, valuesFromMeeting, valuesToDraft, prefillFromSearchParams } from '../src/features/meetings/meetingFormModel.ts'
import { findRegionByName } from '../src/features/regions/regionCatalog.ts'
import rows from '../src/features/regions/regions.generated.json' with { type:'json' }

const valid={...EMPTY_VALUES,title:'실제 모임',menuCategory:'기타',menuName:'부타동',...meetingRegionFields('서울 강남구'),place:'공개 장소',date:'2031-01-03',time:'12:00'}
const now=new Date(2031,0,1)
test('official district or neighborhood selected by code can store user-authored specific place and menu',()=>{
  assert.deepEqual(validateMeetingForm(valid,{now}),{})
  const draft=valuesToDraft(valid)
  assert.equal(draft.regionCode,'1168000000')
  assert.equal(draft.location,'서울특별시 강남구 · 공개 장소')
  assert.equal(draft.menuName,'부타동')
})
test('new records never accept text-only, unknown codes or mismatched code and known name',()=>{
  for(const value of [
    {...valid,regionCode:''},
    {...valid,regionCode:'9999999999'},
    {...valid,region:'서울특별시 성동구'},
    {...valid,region:'임의 장소'},
  ]){
    assert.ok(validateMeetingForm(value,{now}).region)
    assert.throws(()=>valuesToDraft(value),/공식 지역/)
  }
  const injected=prefillFromSearchParams(new URLSearchParams({from:'recommend',title:'fixture',region:'임의 장소'}))
  assert.equal(injected.values.region,'')
  assert.equal(injected.values.regionCode,'')
})
test('legacy location is preserved byte for byte for unrelated edit, but changes require a selection',()=>{
  const old={...valuesToDraft(valid),regionCode:null,location:'옛날 주소 표현 · 2층 입구',hostId:'legacy',id:'legacy'}
  const legacy=valuesFromMeeting(old)
  assert.equal(legacy.regionCode,'')
  assert.deepEqual(validateMeetingForm(legacy,{now,legacyLocation:old.location}),{})
  assert.equal(valuesToDraft({...legacy,title:'수정'},null,old.location).location,old.location)
  assert.ok(validateMeetingForm({...legacy,place:'다른 장소'},{now,legacyLocation:old.location}).region)
})
test('DB 009 whitelist is generated from the exact bundled official rows',()=>{
  const sql=readFileSync(new URL('../supabase/migrations/009_meeting_region.sql', import.meta.url),'utf8').replaceAll('\r\n','\n')
  const seed=sql.split('insert into public.meeting_region_catalog(code,name) values\n')[1].split(';\n')[0]
  const db=[...seed.matchAll(/\('([0-9]{10})','((?:[^']|'')*)'\)/g)].map(([,code,name])=>[code,name.replaceAll("''","'")])
  assert.deepEqual(db,rows)
  assert.equal(findRegionByName('임의 장소'),null)
})

test('region-only canonical location roundtrips a full dong and optional user-chosen pin',()=>{
  const input={...valid,...meetingRegionFields('서울특별시 강남구 역삼동'),place:'  '}
  const pin={provider:'kakao',kind:'manual-pin',lat:37.5,lng:127.04}
  assert.deepEqual(validateMeetingForm(input,{now,locationPin:pin}),{})
  const draft=valuesToDraft(input,pin)
  assert.equal(draft.location,'서울특별시 강남구 역삼동')
  assert.deepEqual(draft.locationPin,pin)
  const again=valuesFromMeeting(draft)
  assert.equal(again.regionCode,input.regionCode)
  assert.equal(again.place,'')
  assert.equal(valuesToDraft(again,pin).location,draft.location)
})
