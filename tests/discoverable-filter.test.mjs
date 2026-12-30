import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories.ts'

test('only public discovery pushes closed and past filters to the real Supabase SDK query', async()=>{
  const calls=[]
  const client=createClient('https://ieum.invalid','fixture-publishable-key',{
    auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
    global:{fetch:async request=>{
      const url=new URL(request instanceof Request?request.url:request)
      assert.equal(url.pathname,'/rest/v1/meetings')
      calls.push(url.searchParams)
      return new Response('[]',{headers:{'Content-Type':'application/json'}})
    }}
  })
  const repo=createSupabaseRepositories(client)
  const before=Date.now()
  await repo.meetings.list({discoverableOnly:true,location:'서울특별시 중구'})
  const after=Date.now()
  assert.equal(calls[0].get('status'),'neq.CLOSED')
  const time=Date.parse(calls[0].get('meet_at').slice(3))
  assert.ok(time>=before && time<=after)
  assert.ok(calls[0].get('meet_at').startsWith('gt.'))
  assert.ok(calls[0].get('or').includes('region_code'))
  await repo.meetings.list()
  assert.equal(calls[1].has('status'),false)
  assert.equal(calls[1].has('meet_at'),false)
})
