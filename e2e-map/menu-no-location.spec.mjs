import {test,expect} from '@playwright/test'

test('configured SDK: menu draw, options, gallery and keyboard do not request location or load maps', async ({page}) => {
  const mapRequests=[]
  page.on('request', req => {if (new URL(req.url()).hostname==='dapi.kakao.com') mapRequests.push(req.url())})
  await page.route('https://dapi.kakao.com/**', r => r.abort())
  await page.addInitScript(() => {
    window.__menuGPS=0
    Object.defineProperty(navigator,'geolocation',{configurable:true,value:{
      getCurrentPosition(){window.__menuGPS++}, watchPosition(){window.__menuGPS++}
    }})
  })
  await page.emulateMedia({reducedMotion:'reduce'})
  await page.goto('/recommend')
  await expect(page.getByRole('heading',{name:'오늘의 메뉴 추천'})).toBeVisible()
  await expect(page.getByRole('tablist',{name:'추천 방식'})).toHaveCount(0)
  await expect(page.getByRole('button',{name:/내 위치|식당 찾기/})).toHaveCount(0)
  await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
  const discover=page.getByRole('link',{name:'맛집 탐방으로'})
  await discover.focus()
  await discover.press('ArrowRight')
  await expect(discover).toHaveAttribute('href','/restaurants')
  await page.getByRole('button',{name:'추천 조건 설정 (선택 사항)'}).click()
  await page.getByRole('group',{name:'1인 예산'}).getByRole('button').first().click()
  await page.getByRole('button',{name:'오늘의 메뉴 추천받기'}).click()
  await expect(page.getByTestId('menu-result')).toBeVisible()
  await page.getByRole('region',{name:'메뉴 사진첩'}).getByRole('button',{name:/메뉴 사진첩/}).click()
  expect(await page.evaluate(()=>window.__menuGPS)).toBe(0)
  expect(mapRequests).toEqual([])
})
