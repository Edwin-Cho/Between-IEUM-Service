import { test, expect } from '@playwright/test'
import { stubKakao, clickPin, fixturePin } from './kakao-sdk-fixture.mjs'

test('saved pins and place references keep official links through SDK failure and fit small screens', async ({ page }) => {
  await stubKakao(page, { fail: true })
  await page.goto('/')
  await expect(page.locator('main a[href="/meetings/meeting-1"]')).toBeVisible()
  await page.evaluate(({ point, id }) => {
    const db = JSON.parse(localStorage.getItem('ieum.mock.db.v1'))
    db.meetings.find(m => m.id === 'meeting-1').locationPin = { provider: 'kakao', kind: 'manual-pin', lat: point.lat, lng: point.lng }
    db.meetings.find(m => m.id === 'meeting-2').locationPin = { provider: 'kakao', kind: 'place-link', placeId: id }
    localStorage.setItem('ieum.mock.db.v1', JSON.stringify(db))
  }, { point: clickPin, id: fixturePin.id })

  for (const width of [360, 390, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await page.goto('/meetings/meeting-1')
    const section = page.getByRole('region', { name: '모임 위치', exact: true })
    await expect(section.getByText('인앱 지도는 현재 표시할 수 없어요.', { exact: false })).toBeVisible()
    await expect(section.locator('[data-qa-marker-lat]')).toHaveCount(0)
    const mapLink = section.getByRole('link', { name: '카카오맵 크게 보기 (새 창)', exact: true })
    const routeLink = section.getByRole('link', { name: '길찾기 (새 창)', exact: true })
    await expect(mapLink).toHaveAttribute('href', 'https://map.kakao.com/link/map/' + clickPin.lat + ',' + clickPin.lng)
    await expect(routeLink).toHaveAttribute('href', 'https://map.kakao.com/link/to/' + encodeURIComponent('모임 장소') + ',' + clickPin.lat + ',' + clickPin.lng)
    for (const link of [mapLink, routeLink]) {
      await link.scrollIntoViewIfNeeded()
      const box = await link.boundingBox()
      expect(box.height).toBeGreaterThanOrEqual(44)
      expect(box.width).toBeGreaterThanOrEqual(44)
      expect(box.x).toBeGreaterThanOrEqual(0)
      expect(box.x + box.width).toBeLessThanOrEqual(width)
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer')
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
  }

  await page.goto('/meetings/meeting-2')
  const linked = page.getByRole('region', { name: '모임 위치', exact: true })
  await expect(linked.getByText('카카오맵 장소 연결', { exact: true })).toBeVisible()
  await expect(linked.getByText('인앱 지도는 현재 표시할 수 없어요.', { exact: false })).toBeVisible()
  await expect(linked.getByRole('link', { name: '카카오맵에서 정확한 장소 보기 (새 창)' })).toHaveAttribute('href', 'https://map.kakao.com/link/map/' + fixturePin.id)
  await expect(linked.getByRole('link', { name: '길찾기 (새 창)' })).toHaveAttribute('href', 'https://map.kakao.com/link/to/' + fixturePin.id)
  await expect(linked.locator('[data-qa-marker-lat]')).toHaveCount(0)

  await page.goto('/meetings/meeting-3')
  const legacy = page.getByRole('region', { name: '모임 위치', exact: true })
  await expect(legacy.getByText('지도 위치 미지정', { exact: true })).toBeVisible()
  await expect(legacy.getByRole('link', { name: /주소 검색/ })).toHaveAttribute('href', /^https:\/\/map\.kakao\.com\/link\/search\//)
  await expect(legacy.locator('[data-qa-marker-lat]')).toHaveCount(0)
})
