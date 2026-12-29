import test from 'node:test'
import assert from 'node:assert/strict'
import { safeReferrerOrigin } from '../src/features/analytics/referrer.ts'

test('analytics attribution never retains referrer path, search data or hash', () => {
  assert.equal(safeReferrerOrigin('https://example.test/meetings/new?title=private&lat=37.1#secret'), 'https://example.test')
  assert.equal(safeReferrerOrigin('http://127.0.0.1:4189/restaurants?q=place'), 'http://127.0.0.1:4189')
  assert.equal(safeReferrerOrigin('file:///private'), null)
  assert.equal(safeReferrerOrigin(''), null)
  assert.equal(safeReferrerOrigin('not a URL'), null)
})
