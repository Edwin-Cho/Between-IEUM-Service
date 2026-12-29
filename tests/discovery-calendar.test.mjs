import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { dayOfWeek, fullDayLabel, localDayKey, monthSlots, stepDay, stepMonth, validCivilDate } from '../src/features/discovery/calendarModel.ts'
import { feedStatus } from '../src/features/discovery/feedStatus.ts'

test('day arithmetic, leap months, year navigation and out-of-range URLs', () => {
  assert.equal(stepMonth('2028-01-31',1),'2028-02-29')
  assert.equal(stepMonth('2027-01-31',1),'2027-02-28')
  assert.equal(stepMonth('2027-01-31',-1),'2026-12-31')
  assert.equal(stepMonth('2028-02-29',12),'2029-02-28')
  assert.equal(stepDay('2027-01-01',-1),'2026-12-31')
  assert.equal(stepDay('9999-12-31',1),'9999-12-31')
  assert.equal(stepDay('1000-01-01',-1),'1000-01-01')
  for (const value of ['', '2026-02-29', '2026-1-01', '2026-04-31', '2026-00-40','NaN-NaN-NaN']) assert.equal(validCivilDate(value),false)
  assert.equal(validCivilDate('2028-02-29'),true)
  assert.equal(fullDayLabel('2027-01-01'), '2027년 1월 1일 금요일')
})
test('month slots align each date to a weekday, without accidentally enabling padding slots', () => {
  for (const key of ['2026-02-01','2026-08-01','2028-02-29','9999-12-01']) {
    const slots = monthSlots(key)
    const active = slots.filter(Boolean)
    assert.equal(slots.length%7,0)
    assert.equal(slots.findIndex(Boolean),dayOfWeek(key.slice(0,8)+'01'))
    assert.equal(new Set(active).size,active.length)
    assert.ok(active.every((s)=>s.slice(0,7)===key.slice(0,7)))
  }
})
test('today follows meeting form and repository local date; URL keys are stable across DST and time zones', () => {
  assert.equal(localDayKey(new Date(2027,0,1,0,1)),'2027-01-01')
  for (const [tz,expected] of [['Asia/Seoul','2027-01-01'],['UTC','2026-12-31'],['America/Los_Angeles','2026-12-31']]) {
    const mod = new URL('../src/features/discovery/calendarModel.ts', import.meta.url).href
    const code = 'import {localDayKey, stepDay} from '+JSON.stringify(mod)+';console.log(localDayKey(new Date("2026-12-31T15:10:00Z"))+" "+stepDay("2026-03-08",1))'
    const child = spawnSync(process.execPath,['--input-type=module','-e',code],{env:{...process.env,TZ:tz},encoding:'utf8'})
    assert.equal(child.status,0,child.stderr)
    assert.equal(child.stdout.trim(),expected+' 2026-03-09')
  }
})
test('status pills agree with card status, capacity including host, and exact expiry', () => {
  const now = Date.parse('2026-12-26T12:00:00Z')
  const row = {status:'OPEN',meetAt:'2026-12-26T12:05:00Z',confirmedCount:1,maxParticipants:3}
  assert.equal(feedStatus(row,now),'OPEN')
  assert.equal(feedStatus({...row,confirmedCount:2},now),'FULL')
  assert.equal(feedStatus({...row,status:'CLOSED'},now),'CLOSED')
  assert.equal(feedStatus({...row,status:'FULL'},now),'FULL')
  assert.equal(feedStatus({...row,meetAt:new Date(now).toISOString(),confirmedCount:2},now),'CLOSED')
})
