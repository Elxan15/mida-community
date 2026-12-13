import { forwardRef, type ReactNode, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { WebView } from 'react-native-webview';
import type { Area, Building, Incident, Place, PlaceCategory } from '@/lib/types';
import { Loading } from './ui';

export type MapState = {
  area: number | null; // null = Ümumi
  showBuildings: boolean;
  showPlaces: boolean;
  cats: string[]; // boş = hamısı
  utility: boolean; // kommunal rejimi: binalar su/işıq/qaz statusuna görə rənglənir
  search: string;
};

export type MapHandle = {
  focusPlace: (id: number) => void;
  focusBuilding: (id: number) => void;
  locate: () => void;
  setMe: (lat: number, lng: number, center?: boolean) => void;
  route: (from: { lat: number; lng: number }, to: { lat: number; lng: number }, mode: 'foot' | 'car') => void;
  clearRoute: () => void;
  setBase: (b: 'map' | 'sat') => void;
  undoDraw: () => void;
};
export type RouteInfo = { dist: number; dur: number; approx?: boolean } | { error: true };

type Props = {
  areas: Area[];
  buildings: Building[];
  places: Place[];
  cats: PlaceCategory[];
  incidents?: Incident[];
  myBuilding?: number | null;
  state: MapState;
  pickMode?: boolean;
  pickAt?: { lat: number; lng: number } | null;
  onPlace?: (id: number) => void;
  onBuilding?: (id: number) => void;
  onPick?: (lat: number, lng: number) => void;
  onRoute?: (r: RouteInfo) => void;
  drawMode?: boolean;
  drawPts?: [number, number][];
  onPoly?: (pts: [number, number][]) => void;
  onLong?: (lat: number, lng: number) => void;
  /** xəritə yüklənənə qədər fırlanan dairə əvəzinə göstəriləcək (məs. binalar siyahısı) */
  loadingView?: ReactNode;
};

const EMOJI: Record<string, string> = {
  medkit: '🏥', medical: '💊', restaurant: '🍽️', flower: '💐', cart: '🛒', school: '🎓', construct: '🔧', storefront: '🏪',
};

const HTML = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<link rel="stylesheet" href="https://unpkg.com/leaflet.markercluster@1.5.3/dist/MarkerCluster.css"/>
<style>
html,body,#m{margin:0;height:100%;background:#eef2f1;font-family:-apple-system,system-ui,Roboto,sans-serif}
.pin{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:17px;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.pin.feat{width:42px;height:42px;font-size:21px;border-color:#F2A93B}
.pin .star{position:absolute;top:-6px;right:-6px;background:#F2A93B;color:#14211F;border-radius:9px;font-size:10px;font-weight:900;padding:1px 4px;border:2px solid #fff}
.lbl{background:transparent;border:0;box-shadow:none;color:#14211F;font-weight:800;font-size:11px;text-shadow:0 0 3px #fff,0 0 3px #fff}
.lbl:before{display:none}
.alert{font-size:15px;text-shadow:0 0 4px #fff}
.cl{background:#0B4F55;color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:900;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.me{width:16px;height:16px;border-radius:50%;background:#2F6FED;border:3px solid #fff;box-shadow:0 0 0 6px rgba(47,111,237,.25)}
.pick{font-size:34px;line-height:34px}
.hot{animation:hot 1.6s ease-in-out infinite}@keyframes hot{0%,100%{fill-opacity:.55}50%{fill-opacity:.2}}
.bpin{min-width:30px;height:30px;padding:0 4px;box-sizing:border-box;border-radius:8px;border:2px solid #fff;color:#fff;font-weight:900;font-size:12px;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.35)}
.dst{width:22px;height:22px;border-radius:50%;background:#C8372D;border:4px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.4)}
</style></head><body><div id="m"></div>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script src="https://unpkg.com/leaflet.markercluster@1.5.3/dist/leaflet.markercluster.js"></script>
<script>
var RN=window.ReactNativeWebView, map=L.map('m',{zoomControl:false,attributionControl:true,maxZoom:20,minZoom:3}).setView([40.3730,49.7968],16);
// Açarsız xəritə: Esri küçə xəritəsi (açar tələb etmir, Android/iOS WebView-da işləyir).
// CARTO artıq "API KEY REQUIRED" plitəsi qaytarır; OSM bəzi Android WebView sorğularını bloklayır — ehtiyat kimi saxlanılır.
var baseMap=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:19,attribution:'© Esri, OpenStreetMap'}).addTo(map);
var baseAlt=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:20,maxNativeZoom:19,attribution:'© OpenStreetMap'});
var tileErr=0; baseMap.on('tileerror',function(){ if(++tileErr===6&&baseMap!==baseAlt){ baseAlt.addTo(map); baseAlt.bringToBack(); map.removeLayer(baseMap); baseMap=baseAlt; } });
var baseSat=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:18,attribution:'© Esri'});
var satLbl=L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:20,maxNativeZoom:18});
window.setBase=function(b){ if(b==='sat'){baseSat.addTo(map);satLbl.addTo(map);baseSat.bringToBack();map.removeLayer(baseMap)} else {baseMap.addTo(map);baseMap.bringToBack();map.removeLayer(baseSat);map.removeLayer(satLbl)} };
var routeL=null,dstM=null;
function hav(a,b){var R=6371000,r=Math.PI/180,dLa=(b[0]-a[0])*r,dLo=(b[1]-a[1])*r,x=Math.sin(dLa/2)*Math.sin(dLa/2)+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dLo/2)*Math.sin(dLo/2);return 2*R*Math.atan2(Math.sqrt(x),Math.sqrt(1-x))}
window.clearRoute=function(){ if(routeL){map.removeLayer(routeL);routeL=null} if(dstM){map.removeLayer(dstM);dstM=null} };
function showRoute(coords,dashed){ window.clearRoute();
 routeL=L.layerGroup([L.polyline(coords,{color:'#fff',weight:9,opacity:.9}),L.polyline(coords,{color:'#2F6FED',weight:5,dashArray:dashed?'8 8':null})]).addTo(map);
 dstM=L.marker(coords[coords.length-1],{icon:L.divIcon({html:'<div class="dst"></div>',className:'',iconSize:[22,22]})}).addTo(map);
 map.fitBounds(L.latLngBounds(coords),{padding:[60,60],maxZoom:18}); }
window.route=function(a,b,mode){
 window.setMe(a[0],a[1],false);
 var path='/route/v1/driving/'+a[1]+','+a[0]+';'+b[1]+','+b[0]+'?overview=full&geometries=geojson';
 var urls=mode==='foot'?['https://routing.openstreetmap.de/routed-foot'+path]:['https://routing.openstreetmap.de/routed-car'+path,'https://router.project-osrm.org'+path];
 function tryN(i){ if(i>=urls.length){ var d=hav(a,b); showRoute([a,b],true); post({t:'route',dist:d,dur:d/(mode==='foot'?1.3:8),approx:true}); return }
  fetch(urls[i]).then(function(r){return r.json()}).then(function(j){ var rt=j&&j.routes&&j.routes[0]; if(!rt)throw 0;
   var c=rt.geometry.coordinates.map(function(p){return[p[1],p[0]]}); c.unshift(a); c.push(b); showRoute(c,false);
   post({t:'route',dist:rt.distance,dur:rt.duration}) }).catch(function(){tryN(i+1)}) }
 tryN(0) };
var D=null,S=null,gB=L.layerGroup().addTo(map),gA=L.layerGroup().addTo(map),gP=L.markerClusterGroup({showCoverageOnHover:false,maxClusterRadius:38,
 iconCreateFunction:function(c){var n=c.getChildCount();return L.divIcon({html:'<div class="cl" style="width:38px;height:38px">'+n+'</div>',className:'',iconSize:[38,38]})}}).addTo(map);
var pm={},bm={},pickM=null,meM=null,labs=[];
// bina yazıları üst-üstə düşməsin: 16-dan kiçik miqyasda yalnız problemli/öz binası; üst-üstə düşəndə vaciblər qalır
function declutter(){ var z=map.getZoom(), boxes=[];
 labs.sort(function(a,b){return b.pri-a.pri});
 labs.forEach(function(o){ var t=o.l.getTooltip&&o.l.getTooltip(), el=t&&t.getElement&&t.getElement(); if(!el)return;
  if(z<16&&!o.pri){el.style.visibility='hidden';return}
  el.style.visibility='visible'; var r=el.getBoundingClientRect(); if(!r.width)return;
  var hit=boxes.some(function(b){return !(r.right+2<b.left||r.left-2>b.right||r.bottom+1<b.top||r.top-1>b.bottom)});
  if(hit&&o.pri<2)el.style.visibility='hidden'; else boxes.push(r) }) }
map.on('zoomend moveend',function(){setTimeout(function(){try{declutter()}catch(e){}},0)});
function post(o){RN&&RN.postMessage(JSON.stringify(o))}
function esc(s){return String(s||'').replace(/[&<>]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;'}[c]})}
function draw(fit){
 if(!D||!S)return; gB.clearLayers();gA.clearLayers();gP.clearLayers();pm={};bm={};labs=[];
 var bounds=[], q=(S.search||'').toLowerCase().trim();
 D.areas.forEach(function(a){ if(!a.boundary||!a.is_active)return; if(S.area&&S.area!==a.id)return;
  var l=L.polygon(a.boundary,{color:a.color||'#C8372D',weight:2,dashArray:'7 6',fill:false,interactive:false}).addTo(gA); bounds.push(l.getBounds()); });
 var down={};(D.incidents||[]).forEach(function(i){ if(i.status!=='active'&&i.status!=='pending')return;
  D.buildings.forEach(function(b){ if(i.scope==='global'||(i.scope==='area'&&b.area_id===i.area_id)||(i.scope==='building'&&b.id===i.building_id)){(down[b.id]=down[b.id]||[]).push(i.kind)} }); });
 if(S.showBuildings||S.utility) D.buildings.forEach(function(b){
  if(!b.is_active)return; if(S.area&&S.area!==b.area_id)return;
  if(!b.polygon||!b.polygon.length){ if(b.center_lat==null)return;
   var arx=D.areas.find(function(a){return a.id===b.area_id})||{}, minex=b.id===D.my, kx=down[b.id];
   var cx=kx?'#C8372D':S.utility?'#1E7A4F':(minex?'#F2A93B':(arx.color||'#5b9bd5'));
   var mk=L.marker([b.center_lat,b.center_lng],{icon:L.divIcon({html:'<div class="bpin" style="background:'+cx+'">'+esc(b.number||b.name.replace('Bina ',''))+(kx?' ⚠️':'')+'</div>',className:'',iconSize:[30,30],iconAnchor:[15,15]})}).addTo(gB);
   mk.on('click',function(){post({t:'building',id:b.id})}); bm[b.id]=mk; return; }
  var ar=D.areas.find(function(a){return a.id===b.area_id})||{}, mine=b.id===D.my, k=down[b.id];
  var col=k?'#C8372D':S.utility?'#1E7A4F':(mine?'#F2A93B':(ar.color||'#5b9bd5'));
  var l=L.polygon(b.polygon,{color:col,weight:(mine||k)?3:1.5,fillColor:col,fillOpacity:(S.utility||k)?0.5:(mine?0.55:0.3),className:k?'hot':''}).addTo(gB);
  l.on('click',function(){post({t:'building',id:b.id})}); bm[b.id]=l;
  var lab=(b.number||b.name.replace('Bina ',''))+(k?' '+k.map(function(x){return{su:'💧',isiq:'⚡',qaz:'🔥'}[x]||'⚠️'}).join(''):'');
  l.bindTooltip(lab,{permanent:true,direction:'center',className:'lbl'}); labs.push({l:l,pri:(k?2:0)+(mine?1:0)});
 });
 if(S.showPlaces&&!S.utility) D.places.forEach(function(p){
  if(!p.is_active)return; if(S.area&&p.area_id&&S.area!==p.area_id)return;
  if(S.cats.length&&S.cats.indexOf(p.category)<0)return;
  if(q&&(p.name+' '+(p.description||'')).toLowerCase().indexOf(q)<0)return;
  var c=D.cats.find(function(x){return x.slug===p.category})||{color:'#607D8B',icon:'storefront'};
  var feat=p.featured_until&&new Date(p.featured_until)>new Date();
  var html='<div class="pin'+(feat?' feat':'')+'" style="background:'+c.color+'">'+(D.emoji[c.icon]||'📍')+(p.is_partner?'<span class="star">%</span>':'')+'</div>';
  var s=feat?42:34, m=L.marker([p.lat,p.lng],{icon:L.divIcon({html:html,className:'',iconSize:[s,s],iconAnchor:[s/2,s/2]}),zIndexOffset:feat?1000:0});
  m.on('click',function(){post({t:'place',id:p.id})}); m.addTo(gP); pm[p.id]=m;
 });
 if(fit){ var all=bounds.reduce(function(acc,b){return acc?acc.extend(b):L.latLngBounds(b.getSouthWest(),b.getNorthEast())},null);
  if(all)map.fitBounds(all,{padding:[24,24]}); }
 setTimeout(function(){try{declutter()}catch(e){}},60);
}
function safe(f){try{f()}catch(e){post({t:'err',m:String(e&&e.message||e)})}}
window.setData=function(d){D=d;safe(function(){draw(true)})};
window.setState=function(s,fit){var f=fit||!S||S.area!==s.area;S=s;safe(function(){draw(f)})};
window.focusPlace=function(id){var m=pm[id];if(m){gP.zoomToShowLayer(m,function(){map.setView(m.getLatLng(),19)})}};
window.focusBuilding=function(id){var l=bm[id];if(!l)return; if(l.getBounds)map.fitBounds(l.getBounds(),{maxZoom:19}); else map.setView(l.getLatLng(),19)};
window.setPick=function(on,lat,lng,center){ if(lat!=null&&pickM){pickM.setLatLng([lat,lng])} else { if(pickM){map.removeLayer(pickM);pickM=null}
 if(lat!=null){pickM=L.marker([lat,lng],{icon:L.divIcon({html:'<div class="pick">📍</div>',className:'',iconSize:[34,34],iconAnchor:[17,34]})}).addTo(map)} }
 if(lat!=null&&on&&center!==false)map.setView([lat,lng],Math.max(map.getZoom(),17))
 window.picking=on };
window.setMe=function(lat,lng,center){ if(meM)map.removeLayer(meM); meM=L.marker([lat,lng],{icon:L.divIcon({html:'<div class="me"></div>',className:'',iconSize:[16,16]}),zIndexOffset:2000}).addTo(map); if(center)map.setView([lat,lng],17) };
window.locate=function(){ map.locate({setView:true,maxZoom:18}) };
map.on('locationfound',function(e){ window.setMe(e.latlng.lat,e.latlng.lng,false) });
var drawPts=[],drawL=null;
function redraw(){ if(drawL){map.removeLayer(drawL);drawL=null} if(!drawPts.length)return;
 var ls=[L.polygon(drawPts,{color:'#C8372D',weight:2,fillOpacity:.25})];
 drawPts.forEach(function(p){ls.push(L.circleMarker(p,{radius:6,color:'#C8372D',weight:2,fillColor:'#fff',fillOpacity:1}))});
 drawL=L.layerGroup(ls).addTo(map); }
window.setDraw=function(on,pts){ window.drawing=on; drawPts=pts||[]; redraw(); if(on&&drawPts.length)map.fitBounds(L.latLngBounds(drawPts),{maxZoom:19,padding:[40,40]}) };
window.undoDraw=function(){ drawPts.pop(); redraw(); post({t:'poly',pts:drawPts}) };
map.on('click',function(e){
 if(window.drawing){ drawPts.push([+e.latlng.lat.toFixed(7),+e.latlng.lng.toFixed(7)]); redraw(); post({t:'poly',pts:drawPts}); return }
 if(window.picking){ window.setPick(true,e.latlng.lat,e.latlng.lng,false); post({t:'pick',lat:e.latlng.lat,lng:e.latlng.lng}) } });
map.on('contextmenu',function(e){ if(!window.picking&&!window.drawing) post({t:'long',lat:e.latlng.lat,lng:e.latlng.lng}) });
post({t:'ready'});
</script></body></html>`;

export const MidaMap = forwardRef<MapHandle, Props>(function MidaMap(p, ref) {
  const web = useRef<WebView>(null);
  const [ready, setReady] = useState(false);
  const [gen, setGen] = useState(0);
  const lastTap = useRef<string>('');
  const js = useCallback((code: string) => web.current?.injectJavaScript(`${code};true;`), []);

  const data = useMemo(
    () =>
      JSON.stringify({
        areas: p.areas,
        buildings: p.buildings,
        places: p.places,
        cats: p.cats,
        incidents: p.incidents || [],
        my: p.myBuilding || null,
        emoji: EMOJI,
      }),
    [p.areas, p.buildings, p.places, p.cats, p.incidents, p.myBuilding],
  );

  useEffect(() => {
    if (ready) js(`setData(${data});setState(${JSON.stringify(p.state)},true)`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, data]);

  useEffect(() => {
    if (ready) js(`setState(${JSON.stringify(p.state)})`);
  }, [ready, p.state, js]);

  useEffect(() => {
    if (ready) js(`setPick(${!!p.pickMode},${p.pickAt ? p.pickAt.lat : 'null'},${p.pickAt ? p.pickAt.lng : 'null'})`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, p.pickMode]);

  // nöqtə kənardan dəyişəndə (məs. "Mənim yerim") marker oraya keçsin; istifadəçinin öz toxunuşunda xəritə tərpənməsin
  useEffect(() => {
    if (!ready || !p.pickMode || !p.pickAt) return;
    const k = `${p.pickAt.lat},${p.pickAt.lng}`;
    if (k === lastTap.current) return;
    js(`setPick(true,${p.pickAt.lat},${p.pickAt.lng},true)`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, p.pickAt?.lat, p.pickAt?.lng]);

  useEffect(() => {
    if (ready && p.drawMode !== undefined) js(`setDraw(${!!p.drawMode},${JSON.stringify(p.drawPts || [])})`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, p.drawMode]);

  useImperativeHandle(ref, () => ({
    focusPlace: (id) => js(`focusPlace(${id})`),
    focusBuilding: (id) => js(`focusBuilding(${id})`),
    locate: () => js('locate()'),
    setMe: (lat, lng, center = true) => js(`setMe(${lat},${lng},${center})`),
    route: (a, b, mode) => js(`route([${a.lat},${a.lng}],[${b.lat},${b.lng}],'${mode}')`),
    clearRoute: () => js('clearRoute()'),
    setBase: (b) => js(`setBase('${b}')`),
    undoDraw: () => js('undoDraw()'),
  }));

  return (
    <View style={{ flex: 1 }}>
      <WebView
        key={gen}
        ref={web}
        originWhitelist={['*']}
        source={{ html: HTML, baseUrl: 'https://midasakinleri.com' }}
        javaScriptEnabled
        domStorageEnabled
        geolocationEnabled
        setSupportMultipleWindows={false}
        style={{ flex: 1, backgroundColor: '#eef2f1' }}
        // yaddaş azalanda WebView prosesi dayanırsa tətbiq çökməsin — xəritəni yenidən yüklə
        onContentProcessDidTerminate={() => { setReady(false); setGen((x) => x + 1); }}
        onRenderProcessGone={() => { setReady(false); setGen((x) => x + 1); }}
        onError={() => setReady(true)}
        onMessage={(e) => {
          try {
            const m = JSON.parse(e.nativeEvent.data);
            if (m.t === 'ready') setReady(true);
            else if (m.t === 'place') p.onPlace?.(m.id);
            else if (m.t === 'building') p.onBuilding?.(m.id);
            else if (m.t === 'pick') {
              lastTap.current = `${m.lat},${m.lng}`;
              p.onPick?.(m.lat, m.lng);
            }
            else if (m.t === 'route') p.onRoute?.({ dist: m.dist, dur: m.dur, approx: m.approx });
            else if (m.t === 'poly') p.onPoly?.(m.pts);
            else if (m.t === 'long') p.onLong?.(m.lat, m.lng);
          } catch {
            /* boş */
          }
        }}
      />
      {!ready ? (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: p.loadingView ? '#F7F2EA' : undefined }}>
          {p.loadingView ?? <Loading />}
        </View>
      ) : null}
    </View>
  );
});
