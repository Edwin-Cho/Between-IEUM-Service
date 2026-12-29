import test from 'node:test'
import assert from 'node:assert/strict'
import { rankNearby, requestNearby } from '../src/features/recommend/nearbyModel.ts'

const center = { lat: 37.5, lng: 127 }
const row = (id, y, x='127') => ({id, place_name: 'fixture ' + id, road_address_name:'', address_name:'fixture address', category_name:'음식점 > 한식', y:String(y), x, place_url:'https://example.invalid'})
test('rank nearby FD6 results by measured radius, remove duplicates, cap 3; no raw coordinates or provider URLs escape', () => {
  const rows = [row('1',37.51),row('1',37.5005),row('2',38),row('3',37.501),row('x',37.5),row('4',37.502),row('5',37.503),row('6',''),row('7',37.5,'-200'),row('8',37.5,'NaN'),{...row('9',37.5),place_name:3}, {...row('10',37.5),x:'0x7f'}]
  const result = rankNearby(rows,center)
  assert.deepEqual(result.map(x=>x.id),['1','3','4'])
  assert.deepEqual(Object.keys(result[0]).sort(), ['address','cuisine','id','meters','name'])
  assert.equal(result[0].address,'fixture address')
  assert.ok(result.every(x=>x.meters > 0 && x.meters < 1500))
  assert.throws(()=>rankNearby([], {lat:91,lng:127}))
})
function sdk(cb) {
  return {LatLng:class {constructor(lat,lng){this.lat=lat;this.lng=lng}},services:{SortBy:{DISTANCE:'D'},Status:{OK:'OK',ERROR:'ERROR',ZERO_RESULT:'ZERO_RESULT'},Places:class{categorySearch(...args){ cb(...args) }}}}
}
test('issues only a distance-sorted 1.5km food request; zero and provider failure are separate', async () => {
  const signal = new AbortController().signal
  assert.deepEqual(await requestNearby(sdk((code,done,o) => {
    assert.equal(code,'FD6'); assert.equal(o.radius,1500);assert.equal(o.size,15);assert.equal(o.sort,'D')
    assert.equal(o.location.lat, center.lat); done([], 'ZERO_RESULT')
  }),center,signal),[])
  await assert.rejects(requestNearby(sdk((_c,done)=>done([], 'ERROR')),center,signal), /unavailable/)
})
test('cancelled and late responses cannot resurrect results', async () => {
  const controller=new AbortController()
  let late
  const pending=requestNearby(sdk((_c,done)=>{late=done}),center,controller.signal)
  controller.abort()
  late([row('1',37.5)],'OK')
  await assert.rejects(pending,/Cancelled/i)
  await assert.rejects(requestNearby(sdk(()=>assert.fail('aborted request sent')),center,controller.signal))
})
