import { beforeEach, afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { createMockRepositories } from '../src/mocks/mockRepositories.ts'
import { createSupabaseRepositories } from '../src/services/supabase/supabaseRepositories.ts'
import { AVATAR_MAX_BYTES, isAvatarPathForUser, isStaticAvatarWebp, readAvatarBlob, stripCanvasWebpColorProfile } from '../src/features/auth/profileAvatarData.ts'

// Actual synthetic flat-colour static 256x256 WebP generated with ffmpeg.
// No user's/private photographs are used.
const synthetic = 'UklGRsIAAABXRUJQVlA4ILYAAADwEACdASoAAQABPpFIoU0lpCMiICgAsBIJaW7hdrEbQAoMdOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtk5D32ych77ZOQ99snIe+2TkPfbJyHvtWAA/v+cIL//9zgf/7OB//s4H8df/4dubIt5LqT7d+BAAAAAAAAAAA=='
const transparent = 'UklGRmAAAABXRUJQVlA4WAoAAAAQAAAADwAADwAAQUxQSAoAAAABB9C/iAhERP8DVlA4IDAAAADQAQCdASoQABAAAgA0JaACdLoB+AADsAD+8MQL/yC5YXXI1/8gP+QH/ID/+PIAAAA='
const bytes = () => Uint8Array.from(Buffer.from(synthetic,'base64'))
const webp = () => new Blob([bytes()], { type:'image/webp' })

test('valid synthetic WebPs pass; MIME spoof, trailing payload, metadata, and dimensions fail', async () => {
  assert.equal((await readAvatarBlob(webp())).length,202)
  assert.equal(isStaticAvatarWebp(Uint8Array.from(Buffer.from(transparent,'base64'))),true)
  await assert.rejects(readAvatarBlob(new Blob([bytes()],{type:'image/jpeg'})))
  await assert.rejects(readAvatarBlob(new Blob([new Uint8Array(AVATAR_MAX_BYTES+1)],{type:'image/webp'})))
  await assert.rejects(readAvatarBlob(new Blob(['fake data but correct MIME'],{type:'image/webp'})))
  const trailing = Uint8Array.from([...bytes(),1])
  assert.equal(isStaticAvatarWebp(trailing),false)
  const metadata = new Uint8Array(bytes().length+10)
  metadata.set(bytes()); metadata.set([69,88,73,70,2,0,0,0,1,2],bytes().length) // EXIF
  new DataView(metadata.buffer).setUint32(4,metadata.length-8,true)
  assert.equal(isStaticAvatarWebp(metadata),false)
  const oversize = bytes()
  new DataView(oversize.buffer).setUint16(26,513,true) // VP8 frame width
  assert.equal(isStaticAvatarWebp(oversize),false)
})

class MemoryStorage {
  #items = new Map()
  get length() { return this.#items.size }
  key(index) { return [...this.#items.keys()][index] ?? null }
  getItem(key) { return this.#items.get(key) ?? null }
  setItem(key,value) { this.#items.set(key,String(value)) }
  removeItem(key) { this.#items.delete(key) }
}
const originals=new Map()
let local
beforeEach(()=>{
  local=new MemoryStorage()
  for(const [name,value] of Object.entries({localStorage:local,sessionStorage:new MemoryStorage(),window:new EventTarget()})){
    originals.set(name,Object.getOwnPropertyDescriptor(globalThis,name))
    Object.defineProperty(globalThis,name,{value,configurable:true})
  }
})
afterEach(()=>{
  for(const [name,desc] of originals){
    if(desc)Object.defineProperty(globalThis,name,desc)
    else delete globalThis[name]
  }
})

test('mock stores one sanitized local avatar per account, reloads, replaces and removes',async()=>{
  const repos=createMockRepositories()
  const actor=await repos.auth.signInDemo()
  const first=await repos.auth.updateAvatar(actor.id,webp())
  assert.ok(isAvatarPathForUser(first.avatarPath,actor.id))
  assert.equal(first.avatarUrl,'data:image/webp;base64,'+synthetic)
  assert.equal((await createMockRepositories().auth.getProfile(actor.id)).avatarPath,first.avatarPath)
  const replacement=await repos.auth.updateAvatar(actor.id,webp())
  assert.notEqual(replacement.avatarPath,first.avatarPath)
  assert.equal(local.getItem('ieum.mock.db.v1').includes(first.avatarPath),false)
  local.setItem('ieum.mock.currentUserId','user-jiwoo')
  await assert.rejects(repos.auth.updateAvatar(actor.id,webp()))
  await assert.rejects(repos.auth.removeAvatar(actor.id))
  await assert.rejects(repos.auth.updateProfile(actor.id,{nickname:'Foreign edit'}))
  assert.equal((await repos.auth.getProfile(actor.id)).avatarPath,replacement.avatarPath)
  await repos.auth.updateProfile('user-jiwoo',{nickname:'Mock peer',avatarUrl:'https://example.invalid',role:'ADMIN'})
  const peer=await repos.auth.getProfile('user-jiwoo')
  assert.equal(peer.avatarUrl,null)
  assert.notEqual(peer.role,'ADMIN')
  local.setItem('ieum.mock.currentUserId',actor.id)
  const removed=await repos.auth.removeAvatar(actor.id)
  assert.equal(removed.avatarPath,null);assert.equal(removed.avatarUrl,null)
  assert.equal((await createMockRepositories().auth.getProfile(actor.id)).avatarPath,null)
  assert.ok(!local.getItem('ieum.mock.db.v1').includes(synthetic))
})

const me='11111111-1111-4111-8111-000000000001'
const other='11111111-1111-4111-8111-000000000002'
const old=me+'/avatar-11111111-1111-4111-8111-111111111111.webp'
function fakeSupabase(mode='ok'){
  const state={actor:me, mode, row:{id:me,nickname:'Fixture',bio:'',preferred_categories:[],preferred_area:'',
    trust_score:50,role:'USER',created_at:'2026-01-01T00:00:00Z',avatar_path:old},
    files:new Map([[old,webp()]]), events:[], readFail:false}
  const bucket={
    getPublicUrl(path){return{data:{publicUrl:'https://fixture.invalid/storage/v1/object/public/avatars/'+path}}},
    async upload(path,blob,opts){
      state.events.push(['upload',path,opts])
      state.files.set(path,blob)
      return{data:{path},error:null}
    },
    async remove(paths){
      state.events.push(['remove',paths[0],state.row.avatar_path])
      if(state.mode==='cleanup-fail'||paths.some(p=>p===state.row.avatar_path))return{data:null,error:new Error('not deleted')}
      paths.forEach(p=>state.files.delete(p));return{data:[],error:null}
    },
    async exists(path){return{data:state.files.has(path),error:null}}
  }
  const client={
    auth:{async getUser(){return{data:{user:{id:state.actor}},error:null}}},
    storage:{from(name){assert.equal(name,'avatars');return bucket}},
    from(table){
      assert.equal(table,'profiles')
      const conditions={};let patch
      return {
        select(){return this},eq(k,v){conditions[k]=v;return this},is(k,v){conditions[k]=v;return this},
        update(v){patch=v;return this},
        async maybeSingle(){
          if(!patch){
            if(state.readFail)throw Error('transport read failed')
            return{data:{...state.row},error:null}
          }
          state.events.push(['patch',patch.avatar_path,conditions.avatar_path])
          if(state.mode==='fail-before')return{data:null,error:new Error('update rejected')}
          if(state.mode==='cas-race'){
            const next=me+'/avatar-22222222-2222-4222-8222-222222222222.webp'
            state.files.set(next,webp());state.row.avatar_path=next;state.mode='ok'
          }
          if(Object.entries(conditions).some(([k,v])=>state.row[k]!==v))return{data:null,error:null}
          Object.assign(state.row,patch)
          if(state.mode==='ambiguous-commit'||state.mode==='uncertain'){
            if(state.mode==='uncertain')state.readFail=true
            throw Error('transport failed after write')
          }
          return{data:{...state.row},error:null}
        },
      }
    }
  }
  return {state,repos:createSupabaseRepositories(client)}
}

test('Supabase avatar replacement uses owner-scoped unique path, CAS and link-before-delete',async()=>{
  const {state,repos}=fakeSupabase()
  const profile=await repos.auth.updateAvatar(me,webp())
  assert.ok(isAvatarPathForUser(profile.avatarPath,me))
  assert.equal(profile.avatarPath,state.row.avatar_path)
  assert.equal(profile.avatarUrl,'https://fixture.invalid/storage/v1/object/public/avatars/'+profile.avatarPath)
  assert.equal(state.files.has(old),false)
  assert.equal(state.files.has(profile.avatarPath),true)
  assert.equal(profile.avatarCleanupWarning,undefined)
  assert.equal(state.events[0][2].upsert,false)
  assert.equal(state.events.find(e=>e[0]==='patch')[2],old)
  assert.equal(state.events.find(e=>e[0]==='remove')[2],profile.avatarPath)
  const removed=await repos.auth.removeAvatar(me)
  assert.equal(removed.avatarPath,null)
  assert.equal(state.files.size,0)
  assert.equal(state.events.at(-1)[2],null)
})

test('failed DB update deletes only unlinked new upload; concurrent winner is preserved',async()=>{
  for(const mode of ['fail-before','cas-race']){
    const {state,repos}=fakeSupabase(mode)
    await assert.rejects(repos.auth.updateAvatar(me,webp()))
    const uploaded=state.events.find(e=>e[0]==='upload')[1]
    assert.ok(!state.files.has(uploaded))
    assert.ok(state.files.has(state.row.avatar_path))
    assert.ok(state.files.has(old))
  }
})

test('ambiguous post-commit result rereads before cleanup; unverifiable state retains possible link',async()=>{
  const verified=fakeSupabase('ambiguous-commit')
  const profile=await verified.repos.auth.updateAvatar(me,webp())
  assert.equal(profile.avatarPath,verified.state.row.avatar_path)
  assert.ok(verified.state.files.has(profile.avatarPath))
  assert.ok(!verified.state.files.has(old))
  const unknown=fakeSupabase('uncertain')
  await assert.rejects(unknown.repos.auth.updateAvatar(me,webp()),/여부를 확인하지 못했/)
  assert.ok(unknown.state.files.has(unknown.state.row.avatar_path))
  assert.equal(unknown.state.events.some(e=>e[0]==='remove'),false)
})

test('old file cleanup failure returns explicit partial-success warning after replace or unlink',async()=>{
  const changed=fakeSupabase('cleanup-fail')
  const profile=await changed.repos.auth.updateAvatar(me,webp())
  assert.notEqual(profile.avatarPath,old)
  assert.ok(profile.avatarCleanupWarning)
  assert.equal(changed.state.files.has(old),true)
  const removed=fakeSupabase('cleanup-fail')
  const unlinked=await removed.repos.auth.removeAvatar(me)
  assert.equal(unlinked.avatarPath,null)
  assert.ok(unlinked.avatarCleanupWarning)
  assert.equal(removed.state.files.has(old),true)
})

test('cross-account and malformed avatar writes cannot reach Supabase storage',async()=>{
  const {state,repos}=fakeSupabase()
  state.actor=other
  await assert.rejects(repos.auth.updateAvatar(me,webp()))
  await assert.rejects(repos.auth.removeAvatar(me))
  assert.equal(state.events.length,0)
  state.actor=me
  await assert.rejects(repos.auth.updateAvatar(me,new Blob(['bad bytes'],{type:'image/webp'})))
  assert.equal(state.events.length,0)
  state.row.avatar_path=other+'/avatar-11111111-1111-4111-8111-111111111111.webp'
  const p=await repos.auth.getProfile(me)
  assert.equal(p.avatarPath,null);assert.equal(p.avatarUrl,null)
})

test('remove only encoder ICC profile from fresh WebP, preserving strict static/metadata checks', async () => {
  // Model Chrome's VP8X+ICCP+VP8 canvas output around the actual synthetic VP8.
  const original=bytes()
  const icc=new Uint8Array(128)
  new DataView(icc.buffer).setUint32(0,icc.length,false)
  icc.set([82,71,66,32],16) // RGB
  icc.set([97,99,115,112],36) // acsp
  const extended=Uint8Array.from([86,80,56,88,10,0,0,0,0x20,0,0,0,255,0,0,255,0,0])
  const iccChunk=Uint8Array.from([73,67,67,80,128,0,0,0,...icc])
  const raw=Uint8Array.from([...original.subarray(0,12),...extended,...iccChunk,...original.subarray(12)])
  new DataView(raw.buffer).setUint32(4,raw.length-8,true)
  const blob=new Blob([raw],{type:'image/webp'})
  assert.equal(isStaticAvatarWebp(raw),false) // repository still refuses ICCP directly
  const cleaned=await stripCanvasWebpColorProfile(blob)
  const clean=new Uint8Array(await cleaned.arrayBuffer())
  assert.equal(isStaticAvatarWebp(clean),true)
  assert.equal(Buffer.from(clean).includes(Buffer.from('ICCP')),false)
  assert.equal(clean[20],0)
  assert.deepEqual(clean.subarray(30),original.subarray(12)) // compressed raster is unchanged

  const extra=Uint8Array.from([...raw,69,88,73,70,2,0,0,0,1,2])
  new DataView(extra.buffer).setUint32(4,extra.length-8,true)
  await assert.rejects(stripCanvasWebpColorProfile(new Blob([extra],{type:'image/webp'})))
  const animated=raw.slice()
  animated[20] |= 0x02
  await assert.rejects(stripCanvasWebpColorProfile(new Blob([animated],{type:'image/webp'})))
})
