import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { rpc } from '@/lib/api';
import { getMyLocation, openNavigation } from '@/lib/location';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import type { Pro } from '@/lib/types';
import { MapPreview } from './ChatExtras';
import { MapPicker } from './MapPicker';
import { Btn, Card, Field } from './ui';

/** 📍 Xidmət göstərənin iş yeri: «evdə işləyirəm» və ya «binanın altında» — müştəri yolu və AR ilə tapır */

function NavRow({ lat, lng, name }: { lat: number; lng: number; name: string }) {
  const b = { flex: 1, flexDirection: 'row' as const, gap: 6, alignItems: 'center' as const, justifyContent: 'center' as const, minHeight: 40, borderRadius: 12, backgroundColor: C.tealSoft };
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Pressable onPress={() => openNavigation({ lat, lng }, 'foot', name)} style={b}><Ionicons name="walk" size={16} color={C.teal} /><Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Piyada')}</Text></Pressable>
      <Pressable onPress={() => openNavigation({ lat, lng }, 'car', name)} style={b}><Ionicons name="car" size={16} color={C.teal} /><Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Maşınla')}</Text></Pressable>
      <Pressable onPress={() => router.push({ pathname: '/ar', params: { lat: String(lat), lng: String(lng), name } })} style={b}><Ionicons name="camera" size={16} color={C.teal} /><Text style={{ color: C.teal, fontWeight: '800' }}>AR</Text></Pressable>
    </View>
  );
}

/** Profildə: xəritə + qeyd + Yol / AR */
export function ProPlaceView({ pro, name }: { pro: Pro; name: string }) {
  if (pro.work_lat == null || pro.work_lng == null) return null;
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="location" size={18} color={C.teal} />
        <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink, flex: 1 }}>{tr('İş yeri')}</Text>
      </View>
      {pro.work_note ? <Text style={{ color: C.ink2, fontSize: 15 }}>{pro.work_note}</Text> : null}
      <Pressable onPress={() => openNavigation({ lat: pro.work_lat!, lng: pro.work_lng! }, 'foot', name)} style={{ alignSelf: 'stretch' }}>
        <MapPreview lat={pro.work_lat} lng={pro.work_lng} w={320} h={140} z={17} />
      </Pressable>
      <NavRow lat={pro.work_lat} lng={pro.work_lng} name={name} />
    </Card>
  );
}

/** Paneldə: iş yerini qeyd et / dəyiş */
export function ProPlaceEditor({ pro, onSaved }: { pro: Pro; onSaved: () => void }) {
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(pro.work_lat != null && pro.work_lng != null ? { lat: pro.work_lat, lng: pro.work_lng } : null);
  const [note, setNote] = useState(pro.work_note || '');
  const [map, setMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const here = async () => {
    setBusy(true);
    try { const l = await getMyLocation(); if (l) setPt({ lat: l.lat, lng: l.lng }); } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const save = async (clear = false) => {
    setBusy(true);
    try {
      await rpc('pro_set_place', clear ? { p_lat: null, p_lng: null, p_note: null } : { p_lat: pt?.lat ?? null, p_lng: pt?.lng ?? null, p_note: note });
      if (clear) { setPt(null); setNote(''); }
      onSaved();
      Alert.alert(clear ? tr('İş yeri silindi') : tr('Yadda saxlandı'), clear ? '' : tr('Müştərilər profilinizdə yolu və AR ilə yerinizi görəcək.'));
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="location" size={18} color={C.teal} />
        <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink, flex: 1 }}>{tr('İş yerim')}</Text>
      </View>
      <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Evdə, binanın altında və ya emalatxanada işləyirsinizsə, yerinizi qeyd edin — müştəri sizi xəritə və AR ilə asan tapsın.')}</Text>
      {pt ? <MapPreview lat={pt.lat} lng={pt.lng} w={320} h={130} z={17} /> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn title={tr('Mənim yerim')} icon="navigate" kind="soft" loading={busy && !pt} onPress={here} style={{ flex: 1 }} />
        <Btn title={tr('Xəritədə seç')} icon="map" kind="soft" onPress={() => setMap(true)} style={{ flex: 1 }} />
      </View>
      <Field label={tr('Qeyd')} value={note} onChangeText={setNote} maxLength={160} placeholder={tr('Məs.: 5-ci bina, 1-ci mərtəbə, 12-ci mənzil')} />
      <Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy && !!pt} onPress={() => (pt ? save() : Alert.alert(tr('Əvvəlcə yeri seçin')))} />
      {pro.work_lat != null ? <Btn title={tr('İş yerini sil')} kind="ghost" icon="trash-outline" onPress={() => save(true)} /> : null}
      <MapPicker visible={map} initial={pt} onClose={() => setMap(false)} onPick={(lat, lng) => { setPt({ lat, lng }); setMap(false); }} />
    </Card>
  );
}
