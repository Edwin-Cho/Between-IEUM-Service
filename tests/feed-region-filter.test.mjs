import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories.ts'
import { feedRegionFilter } from '../src/features/regions/feedRegionFilter.ts'
import { findRegionByName } from '../src/features/regions/regionCatalog.ts'
import rows from '../src/features/regions/regions.generated.json' with {type:'json'}

const code = name => {
  const region = findRegionByName(name)
  assert.ok(region, name)
  return region.code
}

test('official filtering includes district children, and a city includes separately coded districts', () => {
  const city = feedRegionFilter('경기 수원시')
  const district = feedRegionFilter('경기도 수원시 장안구')
  const child = code('경기도 수원시 장안구 정자동')
  const unrelated = code('경기도 성남시 분당구 정자동')
  assert.equal(city.matches(child,''), true)
  assert.equal(district.matches(child,''), true)
  assert.equal(district.matches(unrelated,'경기도 수원시 장안구 · 같은 이름'), false)
  assert.equal(district.matches(code('경기도 수원시'),'경기도 수원시 장안구'), false)
  assert.equal(city.matches(null,'경기 수원시 장안구 정자동 · 모임 장소'), true)
  assert.equal(district.matches(null,'정자동 · 장소'), false)
  assert.equal(district.matches(null,'부산 중구 · 경기도 수원시 장안구'), false)
  assert.equal(district.matches(null,'경기도 수원시 장안구역 · 장소'), false)
  const neighborhood=feedRegionFilter('경기 수원시 장안구 정자동')
  assert.equal(neighborhood.matches(child,'옛 장소 표기'), true)
  assert.equal(neighborhood.matches(unrelated,'경기 수원시 장안구 정자동'), false)
  assert.equal(neighborhood.matches(null,'경기 수원시 장안구 정자동 · 약속 장소'), true)
  assert.equal(neighborhood.matches(null,'경기 수원시 장안구 · 정자동에서 만나요'), false)
})

test('historical labels match the full displayed region rather than arbitrary venue substrings', () => {
  const legacy = feedRegionFilter('옛 동네')
  for(const location of ['옛 동네 · 실제 장소', ' 옛 동네  · 실제 장소', '옛  동네 만남 장소', '옛 동네'])
    assert.equal(legacy.matches(null,location),true,location)
  for(const location of ['같은 역 · 옛 동네', '옛 동네동 · 실제 장소', '옛 동네 북쪽 · 실제 장소'])
    assert.equal(legacy.matches(null,location),false,location)
  assert.equal(legacy.matches(code('서울 중구'),'옛 동네 · 실제 장소'),false)
  const short=feedRegionFilter('중구')
  assert.equal(short.matches(null,'중구 · 옛 모임'),true)
  assert.equal(short.matches(null,'서울 중구 모임'),false)
  const punct=feedRegionFilter('명소(별관), "A_B" 50%*')
  assert.equal(punct.matches(null,'명소(별관), "A_B" 50%* · 장소'),true)
  assert.equal(punct.matches(null,'명소별관, "AXB" 50 · 장소'),false)
  assert.equal(feedRegionFilter('   '),null)
  assert.equal(feedRegionFilter('가'.repeat(121)).matches(null,'가'.repeat(121)),false)
})

test('compact server code clauses and fully qualified membership agree for all 5,336 codes and 269 districts', () => {
  for(const [districtCode, districtName] of rows.filter(([c])=>c.endsWith('00000'))) {
    const predicate = feedRegionFilter(districtName)
    const prefixes = new Set([...predicate.or.matchAll(/region_code\.like\.(\d{5})\*/g)].map(m=>m[1]))
    assert.ok(prefixes.has(districtCode.slice(0,5)),districtName)
    for (const [candidate,name] of rows) {
      const expected=name===districtName||name.startsWith(districtName+' ')
      assert.equal(prefixes.has(candidate.slice(0,5)),expected, name+' vs '+districtName)
      assert.equal(predicate.matches(candidate,''),expected, name+' vs '+districtName)
    }
  }
})

test('Supabase SDK sends a single bounded, escaped server query and ANDs independent menu and keyword filters', async () => {
  const params=[]
  const client=createClient('https://ieum.invalid','fixture-publishable-key',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch: async request=>{
      const url=new URL(request instanceof Request?request.url:request)
      assert.equal(url.pathname,'/rest/v1/meetings')
      params.push(url.searchParams)
      return new Response('[]',{headers:{'Content-Type':'application/json'}})
    }},
  })
  const repo=createSupabaseRepositories(client)
  await repo.meetings.list({location:'부산광역시 중구',menuCategory:'기타',query:'비빔밥'})
  let p=params.at(-1)
  assert.equal(p.get('menu_category'),'eq.기타')
  assert.equal(p.getAll('or').length,2)
  assert.equal(p.getAll('or')[0],'('+feedRegionFilter('부산 중구').or+')')
  assert.match(p.getAll('or')[0],/region_code\.like\.26110\*/)
  assert.match(p.getAll('or')[0],/and\(region_code\.is\.null,location\.match\."/)
  assert.match(p.getAll('or')[1],/title\.ilike\./)
  const label='시장(동), "입구" 100%*'
  await repo.meetings.list({location:label})
  p=params.at(-1)
  assert.deepEqual([...p.keys()].sort(),['or','order','select'])
  const clause=p.get('or')
  const prefix='(and(region_code.is.null,location.match.'
  assert.ok(clause.startsWith(prefix)&&clause.endsWith('))'))
  const quoted=clause.slice(prefix.length,-2)
  const pattern=JSON.parse(quoted)
  const regex=new RegExp(pattern,'su')
  assert.equal(regex.test(label+' · 장소'),true)
  assert.equal(regex.test('시장동, "입구" 10050 · 장소'),false)
  assert.equal(params.length,2)
})
