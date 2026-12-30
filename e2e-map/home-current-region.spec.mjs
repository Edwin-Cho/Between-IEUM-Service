import { test, expect } from '@playwright/test'
import { fixtureSdk } from './kakao-sdk-fixture.mjs'
const gps={lat:37.56634123,lng:126.97812987}
const dong='서울특별시 중구 을지로1가'
async function install(page) {
  await page.addInitScript(()=>{
    window.qaHomeGPS={count:0}
    Object.defineProperty(navigator.geolocation,'getCurrentPosition',{value:(ok,fail)=>{
      window.qaHomeGPS.count++; window.qaHomeGPS.ok=ok; window.qaHomeGPS.fail=fail
    }})
  })
  await page.route(/https?:\/\/[^/]*kakao(?:cdn)?\.net\/|https?:\/\/[^/]*kakao\.com\//,route=>{
    const url=new URL(route.request().url())
    if(url.hostname!=='dapi.kakao.com'||url.pathname!=='/v2/maps/sdk.js')return route.abort()
    return route.fulfill({contentType:'application/javascript',body:fixtureSdk()+`
      window.qaRegionCalls = [];
      window.kakao.maps.services.Geocoder.prototype.coord2RegionCode=function(lng,lat,cb) {
        window.qaRegionCalls.push({lat,lng});
        window.qaRegionCallback=cb;
      };
    `})
  })
}
async function seed(page) {
  await page.goto('/')
  await expect(page.locator('main li:has(a[href^="/meetings/"])').first()).toBeVisible()
  await page.evaluate(()=>{
    const key='ieum.mock.db.v1',db=JSON.parse(localStorage.getItem(key)),template=db.meetings[0]
    db.meetings=[['local','서울특별시 중구 을지로1가 · 합성 장소','1114010400'],['remote','부산광역시 중구 동광동1가 · 합성 장소','2611011100']].map(([slug,location,regionCode])=>({
      ...template,id:'qa-home-location-'+slug,title:'QA '+slug,location,regionCode,status:'OPEN',
      meetAt:new Date(Date.now()+86400000).toISOString(),maxParticipants:8
    }))
    localStorage.setItem(key,JSON.stringify(db))
  })
  await page.goto('/')
}
async function openSettings(page) {
  const toggle=page.getByRole('button',{name:'내 위치 설정',exact:true})
  await expect(toggle).toHaveAttribute('aria-expanded','false')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-expanded','true')
}
const loc=page=>page.getByRole('button',{name:'내 위치 사용',exact:true})
const card=(page,slug)=>page.getByRole('link',{name:'QA '+slug+' 상세 보기',exact:true})
async function reply(page){
  await page.evaluate(point=>window.qaHomeGPS.ok({coords:{latitude:point.lat,longitude:point.lng}}),gps)
  await expect.poll(()=>page.evaluate(()=>window.qaRegionCalls?.length??0)).toBe(1)
  await page.evaluate(()=>window.qaRegionCallback([{region_type:'H',code:'1114055000'},{region_type:'B',code:'1114010400',address_name:'QA provider raw address'}],'OK'))
}
for(const width of [320,390,768,1440]){
  test('home explicit session GPS suggests exact official dong, manual selection overrides and no URL/storage disclosure at '+width+'px',async({page})=>{
    await page.setViewportSize({width,height:844})
    await install(page);await seed(page)
    const row=page.getByRole('group',{name:'지역 기준',exact:true})
    await expect(row.getByRole('button',{name:'내 위치 사용',exact:true})).toHaveCount(0)
    expect((await row.boundingBox()).height).toBeLessThanOrEqual(48)
    await openSettings(page)
    await expect(page.getByText(/카카오에 보내 동네를 확인/)).toBeVisible()
    await loc(page).focus();await page.keyboard.press('Tab')
    expect(await page.evaluate(()=>window.qaHomeGPS.count)).toBe(0)
    await loc(page).click()
    expect(await page.evaluate(()=>window.qaHomeGPS.count)).toBe(1)
    await reply(page)
    await expect(page.getByText('내 위치 기준 · '+dong,{exact:true})).toBeVisible()
    await expect(card(page,'local')).toBeVisible()
    await expect(card(page,'remote')).toHaveCount(0)
    expect(new URL(page.url()).searchParams.get('region')).toBeNull()
    expect(await page.evaluate(()=>JSON.stringify([location.href,localStorage,sessionStorage]))).not.toMatch(/37\.56634123|126\.97812987|QA provider raw address/)
    if(width<768)await page.getByRole('button',{name:/지역·날짜/}).click()
    const region=page.getByRole('combobox',{name:'지역',exact:true})
    await region.fill('부산 중구')
    await page.getByRole('option',{name:'부산광역시 중구',exact:true}).click()
    await expect(card(page,'remote')).toBeVisible()
    await expect(card(page,'local')).toHaveCount(0)
    expect(new URL(page.url()).searchParams.get('region')).toBe('부산광역시 중구')
  })
}
test('denial and a delayed GPS result after cancel preserve manual search',async({page})=>{
  await install(page);await seed(page);await page.goto('/?region='+encodeURIComponent('부산광역시 중구'))
  await expect(card(page,'remote')).toBeVisible()
  await openSettings(page)
  await loc(page).click()
  await page.evaluate(()=>window.qaHomeGPS.fail({code:1}))
  await expect(page.getByText(/위치를 확인하지 못했어요/)).toBeVisible()
  await expect(card(page,'remote')).toBeVisible()
  await loc(page).click()
  await page.getByRole('button',{name:'위치 확인 취소',exact:true}).click()
  await page.evaluate(point=>window.qaHomeGPS.ok({coords:{latitude:point.lat,longitude:point.lng}}),gps)
  expect(await page.evaluate(()=>window.qaRegionCalls?.length??0)).toBe(0)
  expect(new URL(page.url()).searchParams.get('region')).toBe('부산광역시 중구')
  await expect(card(page,'remote')).toBeVisible()
})

for (const permission of ['granted','prompt','denied']) {
  test('home auto location on revisit requires preference and already granted permission: '+permission,async({page})=>{
    await page.addInitScript(state=>{
      if(!sessionStorage.getItem('qa-home-pref-fixture')) {
        localStorage.setItem('ieum.location.default.v1','true')
        sessionStorage.setItem('qa-home-pref-fixture','1')
      }
      window.qaPermissionQueries=0
      Object.defineProperty(navigator,'permissions',{value:{query:async()=>{window.qaPermissionQueries++;return {state}}}})
    },permission)
    await install(page);await page.goto('/')
    await openSettings(page)
    await expect(page.getByRole('checkbox',{name:'내 위치를 기본으로 사용',exact:true})).toBeChecked()
    // React StrictMode replays mount effects in the development build. The permission query is read-only;
    // it must occur, but actual GPS may be requested only once on a granted return visit.
    await expect.poll(()=>page.evaluate(()=>window.qaPermissionQueries)).toBeGreaterThan(0)
    await expect.poll(()=>page.evaluate(()=>window.qaHomeGPS.count)).toBe(permission==='granted'?1:0)
    if(permission==='granted'){
      await reply(page)
      await expect(page.getByText('내 위치 기준 · '+dong,{exact:true})).toBeVisible()
    }
    expect(new URL(page.url()).searchParams.get('region')).toBeNull()
    expect(await page.evaluate(()=>window.qaPermissionQueries)).toBeLessThanOrEqual(2)
    await loc(page).focus();await page.keyboard.press('Tab')
    expect(await page.evaluate(()=>window.qaHomeGPS.count)).toBe(permission==='granted'?1:0)
    await page.getByRole('checkbox',{name:'내 위치를 기본으로 사용',exact:true}).uncheck()
    expect(await page.evaluate(()=>localStorage.getItem('ieum.location.default.v1'))).toBeNull()
  })
}
test('typing another region cancels pending GPS without committing the typed text or late coordinates',async({page})=>{
  await install(page);await seed(page)
  await openSettings(page)
  await loc(page).click()
  await page.getByRole('button',{name:/지역·날짜/}).click()
  const input=page.getByRole('combobox',{name:'지역',exact:true})
  await input.fill('부산 중구')
  await expect(page.getByRole('option',{name:'부산광역시 중구',exact:true})).toBeVisible()
  await page.evaluate(point=>window.qaHomeGPS.ok({coords:{latitude:point.lat,longitude:point.lng}}),gps)
  expect(await page.evaluate(()=>window.qaRegionCalls?.length??0)).toBe(0)
  expect(new URL(page.url()).searchParams.get('region')).toBeNull()
  await expect(card(page,'local')).toBeVisible()
  await expect(card(page,'remote')).toBeVisible()
  await page.getByRole('option',{name:'부산광역시 중구',exact:true}).click()
  await expect(card(page,'remote')).toBeVisible()
  await expect(card(page,'local')).toHaveCount(0)
})
