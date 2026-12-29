import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { MENU_CATALOG } from '../src/features/recommend/menuCatalog.ts'
import { MENU_SET_IDS, menuSetPhotoUrl } from '../src/features/recommend/menuSetPhotos.ts'

test('each recommendation set has one local, distinct photoreal image; never a category-level fallback', () => {
  assert.equal(MENU_CATALOG.length,16)
  assert.deepEqual(new Set(MENU_CATALOG.map(x=>x.id)),new Set(MENU_SET_IDS))
  const hashes=new Set()
  for(const {id,dishName} of MENU_CATALOG) {
    const url=menuSetPhotoUrl(id)
    assert.match(url,/^\/demo-media\/menu-sets\/rec-[a-z]+-[12]\.webp$/)
    const bytes=readFileSync(new URL('../public'+url,import.meta.url))
    assert.equal(bytes.toString('ascii',8,12),'WEBP',dishName)
    assert.equal(bytes.toString('ascii',0,4),'RIFF')
    hashes.add(createHash('sha256').update(bytes).digest('hex'))
  }
  assert.equal(hashes.size,MENU_CATALOG.length)
})
