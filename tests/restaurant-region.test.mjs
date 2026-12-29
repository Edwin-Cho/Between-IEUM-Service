import test from 'node:test'
import assert from 'node:assert/strict'
import { exactRegionCenter, sampleDistrictForRegion } from '../src/features/restaurants/restaurantRegion.ts'

const choice = { name: '부산광역시 해운대구 우동', code: '2635010500', level: 'neighborhood' }
const row = { address_type: 'REGION', address_name: '부산 해운대구 우동', x: '129.15', y: '35.16' }
test('only exact canonical region or code resolves, never a nearby road address', () => {
  assert.deepEqual(exactRegionCenter(choice, [row]), { lat: 35.16, lng: 129.15 })
  assert.equal(exactRegionCenter(choice, [{ ...row, address_type: 'REGION_ADDR' }]), null)
  assert.equal(exactRegionCenter(choice, [{ ...row, address_name: '부산 해운대구 좌동' }]), null)
  assert.equal(exactRegionCenter(choice, [{ ...row, address: { b_code: '1234567890' } }]), null)
  assert.equal(exactRegionCenter(choice, [{ ...row, y: ' ' }, { ...row, x: '180' }]), null)
})
test('sample districts never leak into unsupported regions/neighborhoods', () => {
  assert.equal(sampleDistrictForRegion('1168000000').id, 'gangnam')
  assert.equal(sampleDistrictForRegion('1120000000').id, 'seongsu')
  assert.equal(sampleDistrictForRegion('1168010100'), undefined)
  assert.equal(sampleDistrictForRegion('2635010500'), undefined)
})
