import { test, expect } from '@playwright/test'
const card = (page, slug) => page.getByRole('link',{name:'QA '+slug+' 상세 보기',exact:true})
async function seed(page) {
  await page.goto('/')
  await expect(page.getByRole('heading',{name:'모임 둘러보기',exact:true})).toBeVisible()
  await expect(page.locator('main li:has(a[href^="/meetings/"])').first()).toBeVisible()
  await page.evaluate(() => {
    const key='ieum.mock.db.v1', db=JSON.parse(localStorage.getItem(key)), template=db.meetings[0]
    const future=new Date(Date.now()+86400000).toISOString(), past=new Date(Date.now()-60000).toISOString()
    db.meetings=[['open','OPEN',future],['full','FULL',future],['closed','CLOSED',future],['expired','OPEN',past]].map(([slug,status,meetAt])=>({
      ...template,id:'qa-home-'+slug,title:'QA '+slug,status,meetAt,maxParticipants:8,
      location:'서울 중구 · 합성 장소',regionCode:null
    }))
    localStorage.setItem(key,JSON.stringify(db))
  })
}
for (const width of [320,390,768,1440]) {
  test('public home defaults open and ended records stay saved, not displayed at '+width+'px',async({page})=>{
    await page.setViewportSize({width,height:844})
    await seed(page); await page.goto('/')
    const states=page.getByRole('group',{name:'모집 상태'})
    await expect(states.getByRole('button',{name:'모집 중',exact:true})).toHaveAttribute('aria-pressed','true')
    await expect(states.getByRole('button',{name:'모집 종료',exact:true})).toHaveCount(0)
    await expect(card(page,'open')).toBeVisible()
    for(const slug of ['full','closed','expired']) await expect(card(page,slug)).toHaveCount(0)
    await states.getByRole('button',{name:'정원 마감',exact:true}).click()
    await expect(card(page,'full')).toBeVisible()
    for(const slug of ['open','closed','expired']) await expect(card(page,slug)).toHaveCount(0)
    await page.goto('/?status=CLOSED')
    await expect(card(page,'open')).toBeVisible()
    await expect(card(page,'closed')).toHaveCount(0)
    expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('ieum.mock.db.v1')).meetings.length)).toBe(4)
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1)
  })
}
test('without a map key home never requests GPS and the search route remains available',async({page})=>{
  await page.addInitScript(()=>{window.qaGPS=0;Object.defineProperty(navigator.geolocation,'getCurrentPosition',{value:()=>{window.qaGPS++}})})
  await page.goto('/')
  await expect(page.getByText('현재 위치 확인을 사용할 수 없어요. 지역명을 검색해 주세요.')).toBeVisible()
  await expect(page.getByRole('button',{name:'내 위치 사용',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:/지역·날짜/}).click()
  await page.getByRole('combobox',{name:'지역',exact:true}).fill('서울 중구')
  await expect(page.getByRole('option',{name:'서울특별시 중구',exact:true})).toBeVisible()
  expect(await page.evaluate(()=>window.qaGPS)).toBe(0)
})
