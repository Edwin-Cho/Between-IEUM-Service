import { test, expect } from '@playwright/test'
import { fixturePin, fixtureSdk, stubKakao } from './kakao-sdk-fixture.mjs'

const sdkPattern = '**/v2/maps/sdk.js?*'
const nearbyTab = page => page.getByRole('tab',{name:'내 위치로 식당 찾기'})
async function arrangeGeo(page) {
  await page.addInitScript(() => {
    window.__testLocate = []
    Object.defineProperty(navigator, 'geolocation', { configurable:true, value:{
      getCurrentPosition(ok,err){window.__testLocate.push({ok,err})}
    } })
  })
}
async function allow(page) {
  await page.evaluate(({lat,lng})=>window.__testLocate.at(-1).ok({coords:{latitude:lat,longitude:lng}}),fixturePin)
}
async function open(page) {
  await page.goto('/recommend')
  await expect(nearbyTab(page)).toBeEnabled()
  await expect(nearbyTab(page)).toHaveAccessibleDescription(/카카오맵.*저장하지 않아요/)
}
async function assertPrivate(page) {
  const data = await page.evaluate(()=>{
    const urls=[location.href,...Array.from(document.links,a=>a.href)].map(href=>new URL(href))
    const decode=value=>{try{return decodeURIComponent(value.replaceAll('+',' '))}catch{return value}}
    return [...urls.flatMap(url=>[decode(url.href), ...url.searchParams.values()]),
      decode(JSON.stringify({...localStorage})),decode(JSON.stringify({...sessionStorage}))].join(' ')
  })
  for (const secret of [String(fixturePin.lat),String(fixturePin.lng),fixturePin.address,fixturePin.name]) expect(data).not.toContain(secret)
}
test('location is opt-in; denial can be retried, actual distance ranked result offers ID-only links', async ({page})=>{
  const scripts=[]
  page.on('request', r=>{if(r.url().includes('dapi.kakao.com'))scripts.push(r.url())})
  await stubKakao(page); await arrangeGeo(page); await open(page)
  expect(await page.evaluate(()=>window.__testLocate.length)).toBe(0)
  await nearbyTab(page).click()
  expect(await page.evaluate(()=>window.__testLocate.length)).toBe(1)
  await page.evaluate(()=>window.__testLocate.at(-1).err({code:1}))
  await expect(page.getByRole('status').filter({hasText:'위치 권한이 꺼져'})).toBeVisible()
  expect(scripts).toHaveLength(0)
  await nearbyTab(page).click(); await allow(page)
  const choices = page.getByRole('list',{name:'가까운 추천 식당'})
  await expect(choices.getByRole('heading',{name:fixturePin.name})).toBeVisible()
  await expect(choices.getByText(/직선거리 0m/)).toBeVisible()
  await expect(choices.getByRole('link',{name:/카카오맵에서 보기/})).toHaveAttribute('href','https://map.kakao.com/link/map/'+fixturePin.id)
  await expect(choices.getByRole('link',{name:'여기서 모임 만들기'})).toHaveAttribute('href','/meetings/new?from=restaurant&placeId='+fixturePin.id)
  await assertPrivate(page)
})
test('failure is not zero results; retry can recover without substitute content', async({page})=>{
  await stubKakao(page); await arrangeGeo(page)
  let attempts=0
  await page.route(sdkPattern,route=>{
    if(++attempts===1) return route.abort('failed')
    return route.fulfill({contentType:'application/javascript',body:fixtureSdk()+`
      const baseSearch=window.kakao.maps.services.Places.prototype.categorySearch;
      window.kakao.maps.services.Places.prototype.categorySearch=function(code,cb,opts){
        if(!window.__nextResult) {window.__nextResult=true; cb([], "ZERO_RESULT");}
        else baseSearch.call(this,code,cb,opts);
      };`})
  })
  await open(page); await nearbyTab(page).click(); await allow(page)
  await expect(page.getByText(/카카오맵 검색에 연결할 수 없어요/)).toBeVisible()
  await nearbyTab(page).click(); await allow(page)
  await expect(page.getByText(/추천할 식당을 찾지 못했어요/)).toBeVisible()
  await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
  await nearbyTab(page).click(); await allow(page)
  await expect(page.getByRole('heading',{name:fixturePin.name})).toBeVisible()
  await assertPrivate(page)
})
test('late geolocation after tab or route change never starts the SDK',async({page})=>{
  const scripts=[]
  page.on('request',r=>{if(r.url().includes('dapi.kakao.com'))scripts.push(r.url())})
  await stubKakao(page); await arrangeGeo(page); await open(page)
  await nearbyTab(page).click()
  await page.getByRole('tab',{name:'메뉴만 추천'}).click()
  await allow(page)
  await nearbyTab(page).click()
  await page.getByRole('link',{name:'모임 탐색',exact:true}).first().click()
  await allow(page)
  await page.getByRole('link',{name:'메뉴 추천',exact:true}).first().click()
  await page.getByRole('tab',{name:'메뉴만 추천'}).press('ArrowRight')
  await expect(nearbyTab(page)).toBeFocused()
  await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
  expect(scripts).toHaveLength(0)
})
test('cross-tab account change discards an in-flight Places result and previous location',async({context,page})=>{
  await stubKakao(page); await arrangeGeo(page)
  await page.route(sdkPattern,route=>route.fulfill({contentType:'application/javascript',body:fixtureSdk()+`
    const baseSearch=window.kakao.maps.services.Places.prototype.categorySearch;
    window.kakao.maps.services.Places.prototype.categorySearch=function(...args){window.__finishPlaces=()=>baseSearch.apply(this,args)};`}))
  await open(page); await nearbyTab(page).click(); await allow(page)
  await expect.poll(()=>page.evaluate(()=>typeof window.__finishPlaces)).toBe('function')
  const auth=await context.newPage()
  await auth.goto('/profile')
  await auth.getByRole('button',{name:'체험 계정으로 시작하기'}).click()
  await expect(auth.getByRole('button',{name:/로그아웃/})).toBeVisible()
  await expect(page.getByRole('button',{name:'검색 취소'})).toHaveCount(0)
  await page.evaluate(()=>window.__finishPlaces())
  await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
  await assertPrivate(page)
})

test('lazy route transition cancels GPS before its old page unmounts',async({page})=>{
  const scripts=[]
  let routeRequested=false
  let releaseRoute
  const waitForRelease=new Promise(resolve=>{releaseRoute=resolve})
  page.on('request',r=>{if(r.url().includes('dapi.kakao.com'))scripts.push(r.url())})
  await stubKakao(page); await arrangeGeo(page)
  await page.route(/\/src\/pages\/MatchesPage\.tsx(?:\?|$)/,async route=>{
    routeRequested=true
    await waitForRelease
    await route.continue()
  })
  await open(page); await nearbyTab(page).click()
  try {
    const navigate=page.getByRole('link',{name:'내 모임',exact:true}).first().click()
    await expect.poll(()=>routeRequested).toBe(true)
    // The lazy module is blocked, so React retains the previous screen.
    await allow(page)
    expect(scripts).toHaveLength(0)
    releaseRoute()
    await navigate
    await expect(page).toHaveURL(/\/matches$/)
  } finally {releaseRoute()}
  expect(scripts).toHaveLength(0)
})
test('SDK initialization completing after navigation sends no Places request',async({page})=>{
  let sdkRequested=false
  let releaseSdk
  const waitForRelease=new Promise(resolve=>{releaseSdk=resolve})
  await stubKakao(page); await arrangeGeo(page)
  await page.route(sdkPattern,async route=>{
    sdkRequested=true
    await waitForRelease
    return route.fulfill({contentType:'application/javascript',body:fixtureSdk()})
  })
  await open(page)
  try {
    await nearbyTab(page).click(); await allow(page)
    await expect.poll(()=>sdkRequested).toBe(true)
    await page.getByRole('link',{name:'모임 탐색',exact:true}).first().click()
    await expect(page).toHaveURL(/\/$/)
    releaseSdk()
    await expect.poll(()=>page.evaluate(()=>Boolean(window.__qaKakaoCalls))).toBe(true)
    expect(await page.evaluate(()=>window.__qaKakaoCalls.category)).toBe(0)
    await page.getByRole('link',{name:'메뉴 추천',exact:true}).first().click()
    await page.getByRole('tab',{name:'메뉴만 추천'}).press('ArrowRight')
    await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
    expect(await page.evaluate(()=>window.__qaKakaoCalls.category)).toBe(0)
  } finally {releaseSdk()}
})

for (const width of [390, 1440]) {
  test(`one explicit action searches; previewing and cancelling never sends late coordinates (${width}px)`,async({page})=>{
    await page.setViewportSize({width,height:900})
    const scripts=[]
    page.on('request',r=>{if(r.url().includes('dapi.kakao.com'))scripts.push(r.url())})
    await stubKakao(page); await arrangeGeo(page); await open(page)
    const nearby=nearbyTab(page)
    await expect(page.getByText(/누르고 위치를 허용하면 현재 좌표를 카카오맵에/)).toBeVisible()
    await expect(page.getByRole('button',{name:'위치 없이 메뉴 고르기'})).toHaveCount(0)
    await page.getByRole('tab',{name:'메뉴만 추천'}).press('ArrowRight')
    await expect(nearby).toBeFocused()
    expect(await page.evaluate(()=>window.__testLocate.length)).toBe(0)
    await nearby.press('Enter')
    // Repeat while GPS is pending: exactly one request, no SDK before consent.
    await nearby.press('Space')
    expect(await page.evaluate(()=>window.__testLocate.length)).toBe(1)
    expect(scripts).toHaveLength(0)
    await page.getByRole('button',{name:'검색 취소'}).click()
    await allow(page)
    expect(scripts).toHaveLength(0)
    await expect(page.getByRole('list',{name:'가까운 추천 식당'})).toHaveCount(0)
    await nearby.click()
    expect(await page.evaluate(()=>window.__testLocate.length)).toBe(2)
    await allow(page)
    await expect(page.getByRole('heading',{name:fixturePin.name})).toBeVisible()
    expect(await page.evaluate(()=>window.__qaKakaoCalls.category)).toBe(1)
    await assertPrivate(page)
  })
}
