import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BRAND_HERO, STORY_PHOTOS, sampleVenuePhoto, seedMeetingPhoto } from '../src/features/discovery/studioSceneModel.ts'

test('only explicitly known mock records receive synthetic imagery', () => {
  for (const [mode, isSample, id] of [['supabase', true, 'sample-gn-1'], ['mock', false, 'sample-gn-1'], ['mock', true, 'unknown']]) {
    assert.equal(sampleVenuePhoto(mode, isSample, id), null)
  }
  assert.equal(seedMeetingPhoto('supabase','meeting-1','삼겹살'), null)
  assert.equal(seedMeetingPhoto('mock','new-meeting','삼겹살'), null)
  assert.equal(seedMeetingPhoto('mock','meeting-1','일식'), null)
  assert.match(seedMeetingPhoto('mock','meeting-1','삼겹살').src,/samgyeopsal.webp$/)
})

test('all 15 Studio visuals resolve to locally bundled WebPs', () => {
  const scenes = new Set([BRAND_HERO, ...STORY_PHOTOS.map(p => p.src)])
  for (const district of ['gn', 'ss', 'ej', 'hd', 'sc']) {
    for (let n=1; n<=3; n++) scenes.add(sampleVenuePhoto('mock',true,`sample-${district}-${n}`))
  }
  assert.equal(scenes.size,15)
  for (const src of scenes) {
    assert.match(src,/^\/demo-media\/studio\/[a-z-]+-\d\d\.webp$/)
    assert.equal(readFileSync(new URL('../public'+src,import.meta.url)).toString('ascii',8,12),'WEBP')
  }
})
