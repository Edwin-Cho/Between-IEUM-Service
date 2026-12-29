// A deterministic test-only Kakao Maps JS SDK contract fixture. Never bundled into the app.
export const fixturePin = { lat: 37.5001, lng: 127.0392, name: 'QA 지도 식당', address: '서울 강남구 테스트로 1', id: '765432101' }
export const clickPin = { lat: 37.5012, lng: 127.0383, address: '서울 강남구 테스트로 2' }

export function fixtureSdk() {
  const search = fixturePin
  const clicked = clickPin
  return `(() => {
  const search = ${JSON.stringify(search)}, clicked = ${JSON.stringify(clicked)};
  const mapListeners = new WeakMap(); window.__qaKakaoCalls={keyword:0,category:0,geocode:0};
  class LatLng {
    constructor(lat,lng){ this.lat=lat; this.lng=lng; }
    getLat(){ return this.lat; }
    getLng(){ return this.lng; }
  }
  class LatLngBounds {
    constructor(){ this.points=[]; }
    extend(point){ this.points.push(point); }
  }
  class Map {
    constructor(container,options){ this.container=container; this.center=options.center;
      this.level=options.level; container.dataset.qaMap='true';
      container.addEventListener('click',()=> {
        const handlers=mapListeners.get(this)?.get('click')||[];
        handlers.forEach(handler=>handler({latLng:new LatLng(clicked.lat,clicked.lng)}));
      });
      this.setCenter(this.center);
    }
    setCenter(point){this.center=point;this.container.dataset.qaCenterLat=String(point.getLat());this.container.dataset.qaCenterLng=String(point.getLng());}
    getCenter(){return this.center;}
    setLevel(level){this.level=level;}
    getLevel(){return this.level;}
    panTo(point){this.setCenter(point);}
    setBounds(bounds){if(bounds.points.length)this.setCenter(bounds.points[0]);}
    relayout(){}
    setDraggable(){}
    setZoomable(){}
  }
  class Marker {
    constructor(options){this.position=options.position;this.map=null;if(options.map)this.setMap(options.map);}
    setMap(map){if(this.map?.container){delete this.map.container.dataset.qaMarkerLat;delete this.map.container.dataset.qaMarkerLng;}
      this.map=map;if(map)this.paint();}
    setPosition(point){this.position=point;this.paint();}
    getPosition(){return this.position;}
    paint(){if(this.map?.container){this.map.container.dataset.qaMarkerLat=String(this.position.getLat());this.map.container.dataset.qaMarkerLng=String(this.position.getLng());}}
  }
  class InfoWindow {open(){} close(){} setContent(){}}
  class Places {keywordSearch(query,cb){window.__qaKakaoCalls.keyword++;queueMicrotask(()=>cb([{id:window.__qaKakaoMismatch ? "999999999" : search.id,place_name:search.name,road_address_name:search.address,address_name:search.address,category_name:'음식점 > 한식',phone:'',x:String(search.lng),y:String(search.lat),place_url:'https://place.map.kakao.com/'+search.id,distance:''}], 'OK',{hasNextPage:false}));}
    categorySearch(query,cb){window.__qaKakaoCalls.category++;this.keywordSearch(query,cb);}}
  class Geocoder {coord2Address(lng,lat,cb){window.__qaKakaoCalls.geocode++;queueMicrotask(()=>cb([{address:{address_name:clicked.address},road_address:{address_name:clicked.address,building_name:''}}], 'OK'));}
    addressSearch(query,cb){window.__qaKakaoCalls.geocode++;
      if(query==='서울특별시 강남구') return queueMicrotask(()=>cb([{address_name:query,address_type:'REGION',x:String(search.lng),y:String(search.lat),address:{b_code:'1168000000'}}], 'OK'));
      queueMicrotask(()=>cb([{address_name:search.address,x:String(search.lng),y:String(search.lat),road_address:{address_name:search.address},address:{address_name:search.address}}], 'OK'));}}
  window.kakao={maps:{load:cb=>queueMicrotask(cb),Map,Marker,InfoWindow,LatLng,LatLngBounds,
    event:{addListener(target,type,handler){let events=mapListeners.get(target);if(!events){events=new globalThis.Map();mapListeners.set(target,events);}events.set(type,[...(events.get(type)||[]),handler]);},removeListener(target,type,handler){const events=mapListeners.get(target);if(events)events.set(type,(events.get(type)||[]).filter(x=>x!==handler));}},
    services:{Places,Geocoder,Status:{OK:'OK',ZERO_RESULT:'ZERO_RESULT',ERROR:'ERROR'},SortBy:{DISTANCE:'DISTANCE',ACCURACY:'ACCURACY'}}}};
  })();`;
}

export async function stubKakao(page, { fail = false } = {}) {
  // Intercept the SDK itself and disallow all other Kakao-origin HTTP traffic.
  await page.route(/https?:\/\/[^/]*kakao(?:cdn)?\.net\/|https?:\/\/[^/]*kakao\.com\//, route => {
    const url = new URL(route.request().url())
    if (url.hostname === 'dapi.kakao.com' && url.pathname === '/v2/maps/sdk.js') {
      return fail ? route.abort('failed') : route.fulfill({ contentType: 'application/javascript', body: fixtureSdk() })
    }
    return route.abort('blockedbyclient')
  })
}
