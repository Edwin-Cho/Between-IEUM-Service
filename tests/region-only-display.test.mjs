import assert from 'node:assert/strict'
import { test } from 'node:test'
import { regionOf, placeOf } from '../src/features/discovery/format.ts'

test('region-only meetings display the entire legal neighborhood without inventing a place',()=>{
  const name='경기도 성남시 분당구 정자동'
  assert.equal(regionOf(name),'경기 성남시 분당구 정자동')
  assert.equal(placeOf(name),name)
  assert.equal(regionOf(name+' · 공개 장소'),'경기 성남시 분당구 정자동')
  assert.equal(placeOf(name+' · 공개 장소'),'공개 장소')
  assert.equal(regionOf('옛 마을 · 식당'),'옛 마을')
  assert.equal(placeOf('옛 마을 · 식당'),'식당')
})
