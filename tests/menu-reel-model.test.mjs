import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filterMenuCandidates, pickNextMenu } from '../src/features/recommend/menuCatalog.ts'
import { MENU_REEL_DURATION_MS, MENU_REEL_SETTLE_MS, MENU_REEL_TRAVEL_MS, planMenuDraw } from '../src/features/recommend/menuReelModel.ts'

const candidates = filterMenuCandidates({
  mealTime: 'DINNER', partySize: '3-4', budget: 'UNDER_15K', excludedCategories: ['삼겹살', '닭갈비'],
}).candidates

test('reel stops on the same eligible winner as the original draw, consuming one random value', () => {
  assert.ok(candidates.length > 1)
  const recent = [candidates[1].id]
  for (const value of [0, .25, .91, .9999]) {
    let calls = 0
    const expected = pickNextMenu(candidates, recent, () => value)
    const draw = planMenuDraw(candidates, recent, { sequence: 2, random: () => { calls++; return value } })
    assert.equal(calls, 1)
    assert.equal(draw.winner, expected)
    assert.equal(draw.reel.items[draw.reel.stopIndex], expected)
    assert.ok(draw.reel.items.every((item) => candidates.includes(item)))
    assert.ok(draw.reel.items.every((item, index, items) => index === 0 || item.id !== items[index - 1].id))
    assert.ok(draw.reel.startIndex > 0 && draw.reel.stopIndex < draw.reel.items.length - 1)
    assert.ok(draw.reel.stopIndex > draw.reel.startIndex)
  }
  assert.equal(MENU_REEL_DURATION_MS, MENU_REEL_TRAVEL_MS + MENU_REEL_SETTLE_MS)
  assert.ok(MENU_REEL_DURATION_MS >= 1500 && MENU_REEL_DURATION_MS <= 1800)
})

test('sequence changes visual order without changing the draw', () => {
  const a = planMenuDraw(candidates, [], { sequence: 0, random: () => .6 })
  const b = planMenuDraw(candidates, [], { sequence: 1, random: () => .6 })
  assert.equal(a.winner, b.winner)
  assert.deepEqual(a.reel, planMenuDraw(candidates, [], { sequence: 0, random: () => .6 }).reel)
  if (candidates.length > 2) assert.notDeepEqual(a.reel.items, b.reel.items)
})

test('reduced motion and singleton pool skip presentation, not winner rules', () => {
  const expected = pickNextMenu(candidates, [], () => .5)
  const draw = planMenuDraw(candidates, [], { reducedMotion: true, random: () => .5 })
  assert.equal(draw.winner, expected)
  assert.equal(draw.reel, null)
  assert.deepEqual(planMenuDraw([expected], [expected.id], { random: () => .5 }), { winner: expected, reel: null })
  assert.equal(planMenuDraw([], [], { random: () => { throw new Error('should not draw') } }), null)
})
