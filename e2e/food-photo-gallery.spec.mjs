import { expect, test } from '@playwright/test'

test('menu gallery discloses AI examples, loads four distinct dishes per cuisine, and stays out of nearby results', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto('/recommend')
  const gallery = page.getByRole('region', { name: '메뉴 사진첩' })
  const toggle = gallery.getByRole('button', { name: /메뉴 사진첩/ })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await expect(gallery.locator('li')).toHaveCount(0)
  await toggle.press('Enter')
  await expect(gallery.getByText(/실제 식당에서 찍은 사진이나 카카오맵 검색 결과가 아니에요/)).toBeVisible()
  const seen = new Set()
  for (const cuisine of ['한식', '일식', '중식', '양식', '분식', '디저트']) {
    await gallery.getByRole('button', { name: cuisine, exact: true }).click()
    const group = gallery.getByRole('list', { name: `${cuisine} 메뉴 예시` })
    const photos = group.locator('img')
    await expect(photos).toHaveCount(4)
    await expect.poll(() => photos.evaluateAll(imgs => imgs.every(img => img.complete && img.naturalWidth > 0))).toBe(true)
    for (const url of await photos.evaluateAll(imgs => imgs.map(img => new URL(img.src).pathname))) {
      expect(url).toMatch(/^\/demo-media\/food\/[a-z-]+\.webp$/)
      expect(seen.has(url)).toBe(false)
      seen.add(url)
    }
    expect((await group.locator('figcaption').allTextContents()).every(Boolean)).toBe(true)
  }
  expect(seen.size).toBe(24)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('link', { name: '맛집 탐방으로', exact: true }).click()
  await expect(page).toHaveURL(/\/restaurants$/)
  await expect(page.locator('img[src^="/demo-media/food/"],img[src^="/demo-media/menu-sets/"]')).toHaveCount(0)
})

const categories = [
  ['삼겹살','samgyeop'], ['닭갈비','dakgalbi'], ['전골','jeongol'], ['보쌈','bossam'],
  ['일식','japanese'], ['중식','chinese'], ['양식','western'], ['기타','etc'],
]

for (const [category,slug] of categories) {
  test(`${category} recommendation uses both exact set photos on reel and result`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await page.goto('/recommend')
    await page.getByRole('button', { name: '추천 조건 설정 (선택 사항)' }).click()
    await page.getByRole('group',{ name:'함께할 인원' }).getByRole('button',{name:'3~4명',exact:true}).click()
    const exclusions = page.getByRole('group', { name: '제외할 메뉴' })
    for (const [other] of categories) if (other !== category) {
      await exclusions.getByRole('button',{name:other,exact:true}).click()
    }

    await page.getByRole('button',{name:'오늘의 메뉴 추천받기'}).click()
    const reel=page.getByTestId('menu-reel')
    const url=id=>`/demo-media/menu-sets/${id}.webp`
    const ids=[`rec-${slug}-1`,`rec-${slug}-2`]
    const mapping=await reel.locator('[data-menu-id]').evaluateAll(tiles=>tiles.map(tile=>({
      id:tile.dataset.menuId,src:tile.querySelector('img')?.getAttribute('src'),
      caption:tile.querySelector('figcaption')?.textContent,
    })))
    expect(mapping.length).toBeGreaterThan(1)
    expect(new Set(mapping.map(x=>x.id))).toEqual(new Set(ids))
    expect(mapping.every(x=>x.src===url(x.id)&&x.caption==='AI 예시 이미지')).toBe(true)

    const result=page.getByTestId('menu-result')
    const verify=async()=>{
      await expect(result).toBeVisible()
      const id=await result.getAttribute('data-menu-id')
      expect(ids).toContain(id)
      const photo=result.locator('img')
      await expect(photo).toHaveAttribute('src',url(id))
      await expect(result.locator('figcaption')).toHaveText('AI 예시 이미지')
      await expect.poll(()=>photo.evaluate(n=>n.complete && n.naturalWidth>0)).toBe(true)
      const box=await photo.boundingBox()
      expect(Math.abs(box.width/box.height-4/3)).toBeLessThan(.02)
      return id
    }
    const first=await verify()
    await page.emulateMedia({reducedMotion:'reduce'})
    await page.getByRole('button',{name:'다른 메뉴 다시 뽑기'}).click()
    expect(await verify()).not.toBe(first)
    await page.getByRole('link', { name: '맛집 탐방으로', exact: true }).click()
    await expect(page).toHaveURL(/\/restaurants$/)
    await expect(page.locator('img[src^="/demo-media/menu-sets/"]')).toHaveCount(0)
  })
}
