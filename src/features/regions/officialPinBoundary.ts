/** Offline only. Input is an independently selected public meeting pin, never a
 * search/reverse-geocode result. No network lookup, telemetry, or nearest guess.
 * Optional geometry is trusted project data reviewed at build time (see docs). */
import { findRegionByCode, type RegionChoice } from './regionCatalog'

type Point = {lat:number; lng:number}
type Ring = number[][]
type Feature = { bbox?:number[]; properties?:{code?:string}; geometry?:{type?:string; coordinates?:unknown} }
type Candidate = 'inside' | 'outside' | 'uncertain'
const margin = 0.0002 // conservative gap (~18–22 m in Korea), not a precision guarantee
const maxVertices = 1_000_000

function ringAt(ring:Ring, p:Point): Candidate {
  if (!Array.isArray(ring) || ring.length < 4 || ring.length > maxVertices) return 'uncertain'
  const first=ring[0], last=ring.at(-1)
  if (!Array.isArray(first) || !last || first[0]!==last[0] || first[1]!==last[1]) return 'uncertain'
  let inside=false
  for (let i=1;i<ring.length;i++) {
    const a=ring[i-1], b=ring[i]
    if (!Array.isArray(a)||!Array.isArray(b)||!a.slice(0,2).every(Number.isFinite)||!b.slice(0,2).every(Number.isFinite)
        ||a.length!==2||b.length!==2) return 'uncertain'
    const dx=b[0]-a[0], dy=b[1]-a[1], len=dx*dx+dy*dy
    const u=len===0?0:Math.max(0,Math.min(1,((p.lng-a[0])*dx+(p.lat-a[1])*dy)/len))
    if (Math.hypot(p.lng-a[0]-u*dx,p.lat-a[1]-u*dy)<=margin) return 'uncertain'
    if ((a[1]>p.lat)!==(b[1]>p.lat) && p.lng<a[0]+dx*(p.lat-a[1])/dy) inside=!inside
  }
  return inside?'inside':'outside'
}

function polygonAt(poly:Ring[], p:Point): Candidate {
  if (!Array.isArray(poly)||!poly.length) return 'uncertain'
  const outer=ringAt(poly[0],p)
  if (outer!=='inside') return outer
  for (const hole of poly.slice(1)) {
    const found=ringAt(hole,p)
    if (found==='uncertain') return found
    if (found==='inside') return 'outside'
  }
  return 'inside'
}

/** Only one unambiguous, current catalogue neighbourhood may be suggested.
 * Caller must validate source/licence/currency before bundling. An unknown code,
 * overlapping polygon, boundary or uncovered sea/island never becomes a guess. */
export function resolveBoundaryPoint(data:unknown,p:Point):RegionChoice|null {
  if (!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||p.lat<30||p.lat>40||p.lng<123||p.lng>133) return null
  const d=data as {type?:string;features?:Feature[]}|null
  if (d?.type!=='FeatureCollection'||!Array.isArray(d.features)||d.features.length>20000) return null
  let answer:RegionChoice|null=null
  for (const feature of d.features) {
    const b=feature?.bbox
    if (!Array.isArray(b)||b.length!==4||!b.every(Number.isFinite)||b[0]>b[2]||b[1]>b[3]) return null
    if (p.lng<b[0]-margin||p.lng>b[2]+margin||p.lat<b[1]-margin||p.lat>b[3]+margin) continue
    const g=feature.geometry
    const polys=g?.type==='Polygon'?[g.coordinates]:g?.type==='MultiPolygon'?g.coordinates:null
    if (!Array.isArray(polys)) return null
    for (const poly of polys) {
      const found=polygonAt(poly as Ring[],p)
      if (found==='uncertain') return null
      if (found==='inside') {
        const region=findRegionByCode(feature.properties?.code??'')
        if (!region || region.level!=='neighborhood' || (answer && answer.code!==region.code)) return null
        answer=region
      }
    }
  }
  return answer
}
