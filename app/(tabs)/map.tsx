import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Chip, Chips, Loading, Row, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { call } from '@/lib/phone';
import { C, shadow } from '@/lib/theme';

type Place = { id: number; name: string; category: string; description: string | null; phone: string | null; hours: string | null; lat: number; lng: number };
type Cat = { slug: string; name: string; color: string };
type Building = { id: number; name: string; number: string | null; polygon: [number, number][] | null; center_lat: number | null; center_lng: number | null };
type Area = { id: number; name: string; color: string; boundary: [number, number][] | null };

export default function MapTab() {
  const { profile } = useAuth();
  const [data, setData] = useState<{ places: Place[]; cats: Cat[]; buildings: Building[]; areas: Area[]; center: [number, number]; zoom: number } | null>(null);
  const [filter, setFilter] = useState<string | null>(null);
  const [sel, setSel] = useState<Place | null>(null);

  const load = useCallback(async () => {
    const cid = profile?.complex_id || 1;
    const [c, p, pc, b, a] = await Promise.all([
      supabase.from('complexes').select('center_lat,center_lng,zoom').eq('id', cid).single(),
      supabase.from('places').select('id,name,category,description,phone,hours,lat,lng').eq('complex_id', cid).eq('is_active', true),
      supabase.from('place_categories').select('slug,name,color').order('sort_order'),
      supabase.from('buildings').select('id,name,number,polygon,center_lat,center_lng').eq('complex_id', cid),
      supabase.from('areas').select('id,name,color,boundary').eq('complex_id', cid),
    ]);
    setData({
      places: (p.data as Place[]) || [],
      cats: (pc.data as Cat[]) || [],
      buildings: (b.data as Building[]) || [],
      areas: (a.data as Area[]) || [],
      center: [c.data?.center_lat || 40.3735, c.data?.center_lng || 49.7965],
      zoom: c.data?.zoom || 16,
    });
  }, [profile?.complex_id]);

  useEffect(() => {
    load();
  }, [load]);

  const html = useMemo(() => {
    if (!data) return '';
    const places = data.places.filter((p) => !filter || p.category === filter);
    const colors = Object.fromEntries(data.cats.map((c) => [c.slug, c.color]));
    const payload = JSON.stringify({ ...data, places, colors, mine: profile?.building || '' }).replace(/</g, '\\u003c');
    return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"/>
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<style>html,body,#m{margin:0;height:100%;font-family:-apple-system,Roboto,sans-serif}
.lbl{background:none;border:none;box-shadow:none;font-weight:800;font-size:11px;color:#10201F;text-shadow:0 0 3px #fff,0 0 3px #fff}
.pin{width:26px;height:26px;border-radius:50%;border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35)}</style></head>
<body><div id="m"></div><script>
var D=${payload};
var map=L.map('m',{zoomControl:false}).setView(D.center,D.zoom);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(map);
D.areas.forEach(function(a){if(a.boundary)L.polygon(a.boundary,{color:a.color,weight:2,fillOpacity:.05}).addTo(map);});
D.buildings.forEach(function(b){if(!b.polygon)return;var me=b.number===D.mine;
 var pg=L.polygon(b.polygon,{color:me?'#C8372D':'#0D5C63',weight:me?3:1,fillColor:me?'#C8372D':'#0D5C63',fillOpacity:me?.35:.15}).addTo(map);
 pg.bindTooltip(b.number||b.name,{permanent:true,direction:'center',className:'lbl'});});
D.places.forEach(function(p){var c=D.colors[p.category]||'#607D8B';
 var icon=L.divIcon({className:'',html:'<div class="pin" style="background:'+c+'"></div>',iconSize:[26,26],iconAnchor:[13,13]});
 L.marker([p.lat,p.lng],{icon:icon}).addTo(map).on('click',function(){window.ReactNativeWebView.postMessage(JSON.stringify({id:p.id}));});});
</script></body></html>`;
  }, [data, filter, profile?.building]);

  if (!data) return <Loading />;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <View style={{ padding: 16, paddingBottom: 10, gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text style={s.h1}>Xəritə</Text>
          <Text style={s.muted}>{data.places.length} obyekt</Text>
        </Row>
        <Chips>
          <Chip label="Hamısı" active={!filter} onPress={() => setFilter(null)} />
          {data.cats.map((c) => (
            <Chip key={c.slug} label={c.name} active={filter === c.slug} onPress={() => setFilter(c.slug)} />
          ))}
        </Chips>
      </View>
      <View style={{ flex: 1 }}>
        <WebView
          originWhitelist={['*']}
          source={{ html }}
          onMessage={(e) => {
            try {
              const { id } = JSON.parse(e.nativeEvent.data);
              setSel(data.places.find((p) => p.id === id) || null);
            } catch {}
          }}
        />
        {sel ? (
          <View style={{ position: 'absolute', left: 12, right: 12, bottom: 12, backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 8, ...shadow }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 16 }}>{sel.name}</Text>
                <Text style={s.muted}>{data.cats.find((c) => c.slug === sel.category)?.name}</Text>
                {sel.hours ? <Text style={s.muted}>{sel.hours}</Text> : null}
                {sel.description ? <Text style={[s.body, { fontSize: 14 }]}>{sel.description}</Text> : null}
              </View>
              <Pressable onPress={() => setSel(null)} hitSlop={10} accessibilityLabel="Bağla">
                <Ionicons name="close" size={22} color={C.muted} />
              </Pressable>
            </Row>
            {sel.phone ? <Btn title="Zəng et" icon="call" onPress={() => call(sel.phone)} /> : null}
          </View>
        ) : null}
      </View>
    </SafeAreaView>
  );
}
