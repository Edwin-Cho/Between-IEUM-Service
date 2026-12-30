import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveBoundaryPoint } from '../src/features/regions/officialPinBoundary.ts'

// Artificial squares, not a real boundary source. Never bundled into the site.
const ring=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d],[a,b]]
const outer=ring(127,37,127.1,37.1), hole=ring(127.07,37.07,127.08,37.08)
const feature=(code,g={type:'Polygon',coordinates:[outer,hole]})=>({bbox:[127,37,127.1,37.1],properties:{code},geometry:g})
const a='1168010100', b='1168010300'
const inspect=(features,lng,lat)=>resolveBoundaryPoint({type:'FeatureCollection',features},{lat,lng})?.code??null
test('artificial polygon resolves only a single current neighbourhood; holes, border, nearby outside and overlapping areas fail closed',()=>{
  const f=feature(a)
  assert.equal(inspect([f],127.04,37.05),a)
  for(const [x,y] of [[127.075,37.075],[127,37.05],[127.0001,37.05],[126.99,37.1],[127,40.1]]) assert.equal(inspect([f],x,y),null)
  assert.equal(inspect([f,feature(b)],127.04,37.05),null)
  assert.equal(inspect([feature('9999999999')],127.04,37.05),null)
  assert.equal(inspect([feature('1168000000')],127.04,37.05),null)
  assert.equal(inspect([feature(a,{type:'Polygon',coordinates:[outer.slice(1)]})],127.04,37.05),null)
})
test('multiple polygon parts support an independent interior but never guess uncovered areas',()=>{
  const f=feature(a,{type:'MultiPolygon',coordinates:[[ring(127,37,127.03,37.03)],[ring(127.06,37.06,127.09,37.09)]]})
  assert.equal(inspect([f],127.075,37.075),a)
  assert.equal(inspect([f],127.05,37.05),null)
})
