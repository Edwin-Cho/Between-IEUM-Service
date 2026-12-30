import { test, expect } from '@playwright/test'
import { fixtureSdk } from './kakao-sdk-fixture.mjs'

const gps = { lat: 35.1667, lng: 129.1643 }
async function install(page) {
  await page.addInitScript(() => {
    window.testGPS = { count: 0 }
    Object.defineProperty(navigator.geolocation, 'getCurrentPosition', { value: (ok, fail) => {
      window.testGPS.count++; window.testGPS.ok = ok; window.testGPS.fail = fail
    } })
  })
  await page.route(/https?:\/\/[^/]*kakao(?:cdn)?\.net\/|https?:\/\/[^/]*kakao\.com\//, route => {
    const url = new URL(route.request().url())
    if (url.hostname !== 'dapi.kakao.com' || url.pathname !== '/v2/maps/sdk.js') return route.abort()
    return route.fulfill({ contentType:'text/javascript', body:fixtureSdk() + `
      window.qaDistances=[];
      window.kakao.maps.services.Places = class {
        categorySearch(_, callback, opts) {
          const lat=opts.location.getLat(), lng=opts.location.getLng(); window.qaDistances.push([lat,lng,opts.sort])
          const food = n => ({id:String(100+n),x:String(lng),y:String(lat+n*0.0002),road_address_name:'QA 합성 주소',
            place_name:'시험 식당 '+n,category_name:'음식점 > 한식',place_url:'',phone:''})
          queueMicrotask(()=>callback([food(90),food(10),food(10),...Array.from({length:11},(_,i)=>food(11-i))],'OK'))
        }
        keywordSearch(_, callback, opts) { this.categorySearch('',callback,opts) }
      };
    ` })
  })
}
const gpsButton = page => page.getByRole('button', {name:'내 위치로 검색',exact:true})
async function chooseGangnam(page) {
  await page.getByRole('combobox',{name:'검색 권역'}).fill('강남구')
  await page.getByRole('option',{name:'서울특별시 강남구',exact:true}).click()
}
for (const width of [320, 360, 390, 430, 768, 1440]) {
  test(`always-visible map, no implicit location, bounded visible filter pills at ${width}px`, async ({page}) => {
    await page.setViewportSize({width,height:844}); await install(page); await page.goto('/restaurants')
    const map=page.locator('#restaurant-map-panel [data-qa-map]')
    await expect(map).toBeVisible()
    if (width < 768) expect((await map.boundingBox()).y).toBeLessThan(844-64)
    await expect(page.getByRole('heading',{name:'검색할 위치를 선택해 주세요'})).toBeVisible()
    await gpsButton(page).focus(); await page.keyboard.press('Tab')
    expect(await page.evaluate(()=>[window.testGPS.count,window.qaDistances.length])).toEqual([0,0])
    await expect(page.getByRole('button',{name:/지도 숨기기/})).toHaveCount(0)
    const layout = await page.getByRole('group',{name:'메뉴 카테고리 필터'}).evaluate(el=>({
      over:document.documentElement.scrollWidth-innerWidth,
      railOverflow:el.scrollWidth-el.clientWidth,
      rows:new Set([...el.querySelectorAll('button')].map(button=>Math.round(button.getBoundingClientRect().top))).size,
      visible:[...el.querySelectorAll('button')].every(button=>{const r=button.getBoundingClientRect();return r.left>=0 && r.right<=innerWidth+1 && r.width>0})
    }))
    expect(layout.over).toBeLessThanOrEqual(1); expect(layout.visible).toBe(true)
    expect(layout.railOverflow).toBeLessThanOrEqual(1); expect(layout.rows).toBe(1)
    if(width < 768){
      await page.getByRole('group',{name:'메뉴 카테고리 필터'}).getByRole('combobox',{name:'전체 메뉴'}).click()
      await expect(page.getByRole('option',{name:'기타',exact:true})).toBeVisible()
      await page.keyboard.press('Escape')
    }
  })
}
test('explicit GPS centers map and ranks ten unique in-range places, without persistent traces',async({page})=>{
  await install(page); await page.goto('/restaurants'); await gpsButton(page).click()
  expect(await page.evaluate(()=>window.testGPS.count)).toBe(1)
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  const cards=page.locator('li[id^="restaurant-card-"]')
  await expect(cards).toHaveCount(10)
  expect(await cards.locator('h3').allTextContents()).toEqual(Array.from({length:10},(_,i)=>'시험 식당 '+(i+1)))
  expect(await page.evaluate(()=>window.qaDistances)).toEqual([[gps.lat,gps.lng,'DISTANCE']])
  await expect(page.locator('#restaurant-map-panel [data-qa-map]')).toHaveAttribute('data-qa-center-lat',String(gps.lat))
  await expect(page.getByText('내 위치 기준 직선거리순 · 반경 1.5km · 최대 10곳')).toBeVisible()
  expect(await page.evaluate(()=> JSON.stringify([location.href,localStorage,sessionStorage]))).not.toMatch(/35\.1667|129\.1643|시험 식당/)
  await page.getByRole('button',{name:'내 위치 지우기'}).click()
  await expect(cards).toHaveCount(0)
  await expect(page.locator('#restaurant-map-panel [data-qa-map]')).toHaveAttribute('data-qa-center-lat','36.3')
})
test('manual region and denial take precedence over delayed GPS; manual results labelled relative to region',async({page})=>{
  await install(page); await page.goto('/restaurants'); await gpsButton(page).click()
  await page.evaluate(()=>window.testGPS.fail({code:1}))
  await expect(page.getByText(/위치 사용이 허용되지 않았어요/)).toBeVisible()
  await gpsButton(page).click(); await chooseGangnam(page)
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  expect(await page.evaluate(()=>window.qaDistances)).toEqual([[37.5001,127.0392,'DISTANCE']])
  await expect(page.getByText('선택한 지역 중심 기준 직선거리순 · 반경 1.5km · 최대 10곳')).toBeVisible()
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(10)
})

test('completed GPS expires and later responses after cancel or navigating away cannot launch a query',async({page})=>{
  await page.clock.install()
  await install(page); await page.goto('/restaurants'); await gpsButton(page).click()
  await page.getByRole('button',{name:'취소',exact:true}).click()
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  expect(await page.evaluate(()=>window.qaDistances)).toEqual([])
  await gpsButton(page).click()
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(10)
  await page.clock.fastForward(5*60_000+1)
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(0)
  await gpsButton(page).click()
  await page.locator('a[href="/"]:visible').first().click()
  await expect(page).toHaveURL(/\/$/)
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  expect(await page.evaluate(()=>window.qaDistances.length)).toBe(1)
})

test('account change in another tab clears this tab’s completed location and restaurant list',async({page,context})=>{
  await install(page); await page.goto('/restaurants'); await page.getByRole('checkbox',{name:'내 위치를 기본으로 사용'}).check()
  expect(await page.evaluate(()=>localStorage.getItem('ieum.location.default.v1'))).toBe('true')
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(10)
  const other = await context.newPage()
  await other.goto('/profile')
  await other.getByRole('button',{name:'체험 계정으로 시작하기',exact:true}).click()
  await expect(other.getByRole('button',{name:/로그아웃/})).toBeVisible()
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(0)
  await expect(page.getByRole('heading',{name:'검색할 위치를 선택해 주세요'})).toBeVisible()
  expect(await page.evaluate(()=>localStorage.getItem('ieum.location.default.v1'))).toBeNull()
  await expect(page.getByRole('checkbox',{name:'내 위치를 기본으로 사용'})).not.toBeChecked()
  await other.close()
})

async function browserPermission(page, state) {
  await page.addInitScript(mockState => {
    window.grantChecks=0
    const original=navigator.permissions.query.bind(navigator.permissions)
    Object.defineProperty(navigator.permissions,'query',{ value: options => {
      if (options.name !== 'geolocation') return original(options)
      window.grantChecks++
      if (mockState==='deferred') return new Promise(resolve=>{window.finishPermission=resolve})
      if (mockState==='unsupported') return Promise.reject(Error('not supported'))
      return Promise.resolve({state:mockState})
    }})
  }, state)
}

test('location preference is off initially, saves only a boolean, and reacquires once on a granted return visit',async({page})=>{
  await browserPermission(page,'granted'); await install(page); await page.goto('/restaurants')
  const toggle=page.getByRole('checkbox',{name:'내 위치를 기본으로 사용'})
  await expect(toggle).not.toBeChecked()
  expect(await page.evaluate(()=>[window.grantChecks,window.testGPS.count])).toEqual([0,0])
  await toggle.check()
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(10)
  expect(await page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).filter(([k])=>k.includes('location'))))).toEqual({'ieum.location.default.v1':'true'})
  await page.reload()
  await expect.poll(()=>page.evaluate(()=>window.testGPS.count)).toBe(1)
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(10)
  await toggle.uncheck()
  await expect(page.locator('li[id^="restaurant-card-"]')).toHaveCount(0)
  expect(await page.evaluate(()=>localStorage.getItem('ieum.location.default.v1'))).toBeNull()
  await page.reload(); await expect(toggle).not.toBeChecked()
  expect(await page.evaluate(()=>[window.grantChecks,window.testGPS.count])).toEqual([0,0])
})

for(const permission of ['prompt','denied','unsupported']) test(`remembered default never requests GPS when permission is ${permission}`,async({page})=>{
  await browserPermission(page,permission); await install(page)
  await page.addInitScript(()=>localStorage.setItem('ieum.location.default.v1','true'))
  await page.goto('/restaurants')
  await expect(page.getByRole('checkbox',{name:'내 위치를 기본으로 사용'})).toBeChecked()
  await expect.poll(()=>page.evaluate(()=>window.grantChecks)).toBeGreaterThan(0)
  await gpsButton(page).focus(); await page.keyboard.press('Tab')
  expect(await page.evaluate(()=>[window.testGPS.count,window.qaDistances.length])).toEqual([0,0])
})

test('a manual area chosen during a delayed granted check takes precedence without starting GPS',async({page})=>{
  await browserPermission(page,'deferred'); await install(page)
  await page.addInitScript(()=>localStorage.setItem('ieum.location.default.v1','true'))
  await page.goto('/restaurants')
  await expect.poll(()=>page.evaluate(()=>typeof window.finishPermission)).toBe('function')
  await chooseGangnam(page)
  await page.evaluate(()=>window.finishPermission({state:'granted'}))
  await expect(page.getByText('선택한 지역 중심 기준 직선거리순 · 반경 1.5km · 최대 10곳')).toBeVisible()
  expect(await page.evaluate(()=>window.testGPS.count)).toBe(0)
})


test('granted return-visit GPS does not reacquire after TTL when home feed filters change the URL',async({page})=>{
  await page.clock.install()
  await browserPermission(page,'granted'); await install(page)
  await page.addInitScript(()=>localStorage.setItem('ieum.location.default.v1','true'))
  // Home shares the same hook; the test need not invent a provider-resolved dong.
  await page.goto('/')
  await expect.poll(()=>page.evaluate(()=>window.testGPS.count)).toBe(1)
  await page.evaluate(g=>window.testGPS.ok({coords:{latitude:g.lat,longitude:g.lng}}),gps)
  await page.clock.fastForward(5*60_000+10)
  const rail=page.getByRole('group',{name:'메뉴 빠르게 고르기'})
  await rail.getByRole('button',{name:'삼겹살',exact:true}).click()
  await expect.poll(()=>new URL(page.url()).searchParams.get('menu')).toBe('삼겹살')
  expect(await page.evaluate(()=>window.testGPS.count)).toBe(1)
  await rail.getByRole('button',{name:'전체',exact:true}).click()
  expect(await page.evaluate(()=>window.testGPS.count)).toBe(1)
  // The compact home region disclosure requires a deliberate second action;
  // expanding settings exposes consent but must not trigger GPS by itself.
  const regionSettings=page.getByRole('group',{name:'지역 기준',exact:true})
  const disclosure=regionSettings.getByRole('button',{name:'내 위치 설정',exact:true})
  await expect(disclosure).toHaveAttribute('aria-expanded','false')
  await disclosure.click()
  await expect(disclosure).toHaveAttribute('aria-expanded','true')
  await expect(regionSettings.getByText(/카카오에 보내 동네를 확인/)).toBeVisible()
  expect(await page.evaluate(()=>window.testGPS.count)).toBe(1)
  await regionSettings.getByRole('button',{name:'내 위치 사용',exact:true}).click()
  expect(await page.evaluate(()=>window.testGPS.count)).toBe(2)
})
