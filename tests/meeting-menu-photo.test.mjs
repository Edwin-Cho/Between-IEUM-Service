import test from 'node:test'
import assert from 'node:assert/strict'
import { readMenuPhoto, menuNameValue, isMenuPhotoPath, newMenuPhotoPath, menuPhotoMockUrl, isMenuPhotoMockUrl } from '../src/features/meetings/menuPhotoImage.ts'
import { createMenuIngress } from '../supabase/functions/meeting-menu-photo/ingress.ts'
import { createMockRepositories } from '../src/mocks/mockRepositories.ts'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories.ts'

// Real encoded 512×384 flat teal pixels (FFmpeg libwebp lossless), no source photo or metadata.
const bytes = Buffer.from('UklGRiYAAABXRUJQVlA4TBkAAAAv/8FfAAdQwChg/yMXEf0PA5Ak//8XiYgAAA==','base64')
const blob = new Blob([bytes],{type:'image/webp'})
const host='11111111-1111-4111-8111-000000000001'
const other=host.slice(0,-1)+'2'
const room='22222222-2222-4222-8222-000000000001'
const key=newMenuPhotoPath(host,room)
const draft = {title:'Synthetic meeting',menuCategory:'기타',location:'Synthetic location',meetAt:'2035-01-01T06:00:00Z',maxParticipants:3,description:'fixture'}
test('photo contract requires matching static raster, size, host and room; names use Unicode code points', async()=>{
  const ok=await readMenuPhoto(blob)
  assert.ok(isMenuPhotoMockUrl(menuPhotoMockUrl(ok)))
  assert.ok(isMenuPhotoPath(key,host,room))
  assert.ok(!isMenuPhotoPath(key,other,room))
  assert.ok(!isMenuPhotoPath(key,host,room.slice(0,-1)+'9'))
  for(const invalid of [new Blob([bytes],{type:'text/plain'}),new Blob([new Uint8Array(524289)],{type:'image/webp'}),new Blob([bytes.subarray(0,16)],{type:'image/webp'})])
    await assert.rejects(readMenuPhoto(invalid))
  assert.equal(menuNameValue('  새우 완탕면  '),'새우 완탕면')
  assert.equal(menuNameValue(' '),null)
  assert.equal([...menuNameValue('🍜'.repeat(60))].length,60)
  assert.throws(()=>menuNameValue('🍜'.repeat(61)))
  assert.throws(()=>menuNameValue('음식\n사진'))
})
test('Edge ingress checks auth, stream limits, exact bytes and quota BEFORE immutable upload', async()=>{
  const env={url:'https://fixture.invalid',anonKey:'anon-fixture',serviceKey:'server-fixture'}
  const req=(body=bytes,extra={})=> new Request('https://example.invalid',{method:'POST',headers:{
    authorization:'Bearer user-fixture','content-type':'image/webp','x-meeting-id':room,'x-photo-name':key.split('/')[2],...extra},body})
  let authorize=true,quota=true,stored=0
  const handle=createMenuIngress(env, async(url,init)=>{
    if(url.endsWith('/auth/v1/user')) return Response.json({id:host},{status:authorize?200:401})
    if(url.endsWith('/ieum_register_menu_photo')) {
      assert.equal(stored,1);assert.equal(init.headers.Authorization,'Bearer server-fixture')
      assert.deepEqual(JSON.parse(init.body),{p_host:host,p_meeting_id:room,p_name:key.split('/')[2]})
      return Response.json(true)
    }
    if(url.includes('/rpc/')) {
      assert.equal(init.headers.Authorization,'Bearer user-fixture')
      assert.equal(JSON.parse(init.body).p_meeting_id,room)
      return Response.json(quota)
    }
    assert.equal(url,env.url+'/storage/v1/object/meeting-menu-photos/'+key)
    assert.equal(init.headers['x-upsert'],'false')
    assert.deepEqual(Buffer.from(init.body),bytes)
    assert.equal(init.headers.Authorization,'Bearer server-fixture')
    stored++;return Response.json({Key:key})
  })
  assert.equal((await handle(req(undefined,{authorization:''}))).status,401)
  authorize=false;assert.equal((await handle(req())).status,401);authorize=true
  assert.equal((await handle(req(bytes,{ 'content-type':'image/jpeg' }))).status,415)
  assert.equal((await handle(req(Buffer.alloc(524289)))).status,413)
  assert.equal((await handle(req(Buffer.from('unrelated data')))).status,422)
  const wrongDims=Buffer.from(bytes);wrongDims[21]^=1
  assert.equal((await handle(req(wrongDims))).status,422)
  quota=false;assert.equal((await handle(req())).status,403);quota=true
  assert.equal(stored,0)
  const response=await handle(req());assert.equal(response.status,201);assert.equal((await response.json()).path,key);assert.equal(stored,1)
})
test('mock meeting create, reload, preserve, replace, remove, invalid and non-owner', async()=>{
  class Memory extends Map {
    getItem(k){return this.get(k)??null} setItem(k,v){this.set(k,String(v))} removeItem(k){this.delete(k)}
    get length(){return this.size} key(i){return [...this.keys()][i]??null}
  }
  const desc=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const local = new Memory();Object.defineProperty(globalThis,'localStorage',{value:local,configurable:true})
  try {
    const repos=createMockRepositories(), u=await repos.auth.signInDemo()
    const created=await repos.meetings.create(u.id,{...draft,menuName:'완탕면',menuPhoto:blob})
    assert.ok(isMenuPhotoMockUrl(created.menuPhotoUrl));assert.ok(isMenuPhotoPath(created.menuPhotoPath,u.id,created.id))
    const loaded=await createMockRepositories().meetings.getById(created.id);assert.equal(loaded.menuName,'완탕면')
    assert.deepEqual((await repos.meetings.list({query:'완탕면'})).map(m=>m.id),[created.id])
    assert.equal((await repos.meetings.update(created.id,draft)).menuPhotoPath,created.menuPhotoPath)
    const replaced=await repos.meetings.update(created.id,{...draft,menuPhoto:blob})
    assert.notEqual(replaced.menuPhotoPath,created.menuPhotoPath)
    await assert.rejects(repos.meetings.update(created.id,{...draft,menuPhoto:new Blob(['not raster'])}))
    await assert.rejects(repos.meetings.create(u.id,{...draft,regionCode:'unknown region'}))
    local.setItem('ieum.mock.currentUserId','user-jiwoo')
    await assert.rejects(repos.meetings.update(created.id,{...draft,menuPhoto:null}))
    local.setItem('ieum.mock.currentUserId',u.id)
    assert.equal((await repos.meetings.update(created.id,{...draft,menuPhoto:null})).menuPhotoUrl,null)
  } finally {if(desc) Object.defineProperty(globalThis,'localStorage',desc);else delete globalThis.localStorage}
})

function fixture() {
  const state={actor:host,row:null,files:new Set(),writes:0,deleted:[],mode:'ok'}
  const client={
    auth:{async getUser(){return {data:{user:{id:state.actor}},error:null}}},
    functions:{async invoke(name,options){
      assert.equal(name,'meeting-menu-photo')
      if(options.headers['x-photo-action']==='remove') {
        const k=state.actor+'/'+options.headers['x-meeting-id']+'/'+options.headers['x-photo-name']
        assert.notEqual(k,state.row?.menu_photo_path);state.deleted.push(k)
        if(state.mode==='cleanup-fail') return {error:{context:{status:502}}}
        state.files.delete(k);return {data:{removed:true},error:null}
      }
      await readMenuPhoto(options.body)
      const path=state.actor+'/'+options.headers['x-meeting-id']+'/'+options.headers['x-photo-name']
      if(state.mode==='edge-down') return {data:null,error:{context:{status:404}}}
      state.files.add(path)
      return {data:{path},error:null}
    }},
    storage:{from(bucket){assert.equal(bucket,'meeting-menu-photos');return {
      getPublicUrl(k){return {data:{publicUrl:'https://fixture.invalid/storage/'+k}}},
      async remove(keys){for(const k of keys){
        assert.notEqual(k,state.row?.menu_photo_path);state.deleted.push(k)
        if(state.mode==='cleanup-fail') return {error:{message:'fixture unavailable'}}
        state.files.delete(k)
      }return {error:null}},
      async exists(k){return {data:state.files.has(k)}}
    }}},
    from(table){
      if(table==='meeting_participants') return {select(){return this},eq(){return this},async in(){return {data:[],error:null}}}
      assert.equal(table,'meetings')
      let operation='read',patch;const filters=[]
      const query={select(){return query},eq(k,v){filters.push([k,v]);return query},is(k,v){filters.push([k,v]);return query},
        insert(p){operation='insert';patch=p;return query},update(p){operation='update';patch=p;return query},
        async maybeSingle(){
          if(operation==='read')return {data:state.row?{...state.row}:null,error:null}
          if(operation==='update' && state.mode==='concurrent') {
            state.row.menu_photo_path=newMenuPhotoPath(host,state.row.id);state.files.add(state.row.menu_photo_path)
          }
          if(operation==='update' && filters.some(([k,v])=>state.row?.[k]!==v))return {data:null,error:null}
          state.writes++;state.row={...state.row,created_at:'2030-01-01',status:'OPEN',...patch}
          if(state.mode==='lost-ack') throw new Error('fixture response lost')
          return {data:{...state.row},error:null}
        },async single(){return query.maybeSingle()}}
      return query
    }}
  return {state,repos:createSupabaseRepositories(client)}
}
test('Supabase create publishes validated host+meeting photo, then CAS replace and remove clean only detached objects',async()=>{
  const {state,repos}=fixture()
  const first=await repos.meetings.create(host,{...draft,menuName:'새우 완탕면',menuPhoto:blob})
  assert.ok(first.menuPhotoUrl.endsWith(first.menuPhotoPath))
  assert.equal(first.menuName,'새우 완탕면');assert.ok(isMenuPhotoPath(first.menuPhotoPath,host,first.id))
  const replaced=await repos.meetings.update(first.id,{...draft,menuPhoto:blob})
  assert.deepEqual(state.deleted,[first.menuPhotoPath]);assert.ok(state.files.has(replaced.menuPhotoPath))
  const removed=await repos.meetings.update(first.id,{...draft,menuPhoto:null})
  assert.equal(removed.menuPhotoUrl,null);assert.equal(state.files.size,0)
})
test('failed Edge ingress/non-host do not write DB; ambiguous response is reconciled without deleting live image',async()=>{
  const {state,repos}=fixture();state.mode='edge-down'
  await assert.rejects(repos.meetings.create(host,{...draft,menuPhoto:blob}),/배포/)
  assert.equal(state.writes,0);assert.equal(state.deleted.length,0)
  state.mode='lost-ack'
  const first=await repos.meetings.create(host,{...draft,menuPhoto:blob})
  assert.ok(state.files.has(first.menuPhotoPath));assert.equal(state.writes,1)
  state.actor=other;await assert.rejects(repos.meetings.update(first.id,{...draft,menuPhoto:blob}),/호스트/)
  assert.equal(state.files.size,1);assert.equal(state.writes,1)
})
test('concurrent CAS winner stays live; warning distinguishes old-file cleanup from failed save',async()=>{
  const {state,repos}=fixture()
  const first=await repos.meetings.create(host,{...draft,menuPhoto:blob})
  state.mode='concurrent';await assert.rejects(repos.meetings.update(first.id,{...draft,menuPhoto:blob}))
  assert.ok(state.files.has(state.row.menu_photo_path));assert.equal(state.writes,1)
  state.mode='cleanup-fail'
  const updated=await repos.meetings.update(first.id,{...draft,menuPhoto:blob})
  assert.match(updated.menuPhotoCleanupWarning,/저장됐지만/);assert.equal(updated.menuPhotoPath,state.row.menu_photo_path)
})

test('Edge cleanup retires as the user before physical removal; linked/unknown never reach Storage; failure stays retryable',async()=>{
  const env={url:'https://fixture.invalid',anonKey:'public-fixture',serviceKey:'sb_secret_fixture'}
  const req=()=>new Request('https://fixture.invalid',{method:'POST',headers:{authorization:'Bearer user-fixture',
    'x-photo-action':'remove','x-meeting-id':room,'x-photo-name':key.split('/')[2]}})
  let result='linked', storageDeletes=0, absent=false, infoStatus=200
  const handle=createMenuIngress(env,async(url,init)=>{
    if(url.endsWith('/auth/v1/user')) return Response.json({id:host})
    if(url.endsWith('/ieum_retire_menu_photo')) {
      assert.equal(init.headers.Authorization,'Bearer user-fixture')
      assert.deepEqual(JSON.parse(init.body),{p_meeting_id:room,p_name:key.split('/')[2]})
      return Response.json(result)
    }
    assert.equal(init.headers.apikey,'sb_secret_fixture');assert.equal(init.headers.Authorization,undefined)
    if(init.method==='DELETE') {
      assert.equal(result,'retired');assert.deepEqual(JSON.parse(init.body),{prefixes:[key]});storageDeletes++
      return Response.json([])
    }
    assert.equal(url,env.url+'/storage/v1/object/info/meeting-menu-photos/'+key)
    return Response.json(absent?{code:'NoSuchKey'}:{},{status:infoStatus})
  })
  assert.equal((await handle(req())).status,409)
  result='missing';assert.equal((await handle(req())).status,409)
  assert.equal(storageDeletes,0)
  result='retired';assert.equal((await handle(req())).status,502)
  absent=true;infoStatus=500;assert.equal((await handle(req())).status,502)
  infoStatus=404;const done=await handle(req());assert.equal(done.status,200);assert.equal((await done.json()).removed,true)
})
