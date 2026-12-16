import { useState } from 'react';
import { ActivityIndicator, Alert, Image, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { KeyboardView, kbDoneProps } from '@/components/ui';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { rpc } from '@/lib/api';
import { getMyLocation, goTo } from '@/lib/location';
import { C } from '@/lib/theme';
import type { Msg } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { VoicePlayer } from './Voice';
import { MapPicker } from './MapPicker';
import { TimePick, hm } from './TimePick';
import { whenStr } from './ChatCards';
import { logQuiet } from '@/lib/errors';

/** Xəritə önizləməsi: pulsuz kafel (3×3), ortada sancaq — əlavə paket və açar lazım deyil */
export function MapPreview({ lat, lng, w = 230, h = 130, z = 16 }: { lat: number; lng: number; w?: number; h?: number; z?: number }) {
  const n = 2 ** z;
  const fx = ((lng + 180) / 360) * n;
  const r = (lat * Math.PI) / 180;
  const fy = ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n;
  const tx = Math.floor(fx), ty = Math.floor(fy);
  const px = (fx - tx + 1) * 256, py = (fy - ty + 1) * 256; // 3×3 şəbəkədə sancağın yeri
  const left = w / 2 - px, top = h / 2 - py;
  const tiles: { k: string; x: number; y: number; u: string }[] = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    tiles.push({ k: `${dx}${dy}`, x: (dx + 1) * 256, y: (dy + 1) * 256, u: `https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/${z}/${ty + dy}/${tx + dx}` });
  }
  return (
    <View style={{ width: w, height: h, overflow: 'hidden', borderRadius: 14, backgroundColor: '#E8EEEC' }}>
      <View style={{ position: 'absolute', left, top, width: 768, height: 768 }}>
        {tiles.map((t) => <Image key={t.k} source={{ uri: t.u }} style={{ position: 'absolute', left: t.x, top: t.y, width: 256, height: 256 }} />)}
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: w / 2 - 14, top: h / 2 - 32, alignItems: 'center' }}>
        <Ionicons name="location" size={30} color={C.red} />
      </View>
      <Text style={{ position: 'absolute', right: 4, bottom: 2, fontSize: 8, color: '#555' }}>© Esri · OSM</Text>
    </View>
  );
}

/** Məkan mesajı: xəritə + «Yol» düymələri */
export function LocationBubble({ lat, lng, mine, onLong }: { lat: number; lng: number; mine: boolean; onLong: () => void }) {
  return (
    <Pressable onLongPress={onLong} delayLongPress={300} onPress={() => goTo(lat, lng)} style={{ gap: 6 }} accessibilityLabel={tr('Məkan — yolu aç')}>
      <MapPreview lat={lat} lng={lng} />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable onPress={() => router.push({ pathname: '/ar', params: { lat: String(lat), lng: String(lng), name: tr('Məkan') } })} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: mine ? 'rgba(255,255,255,.18)' : C.tealSoft }}>
          <Ionicons name="camera" size={15} color={mine ? '#fff' : C.teal} />
          <Text style={{ color: mine ? '#fff' : C.teal, fontWeight: '800', fontSize: 12.5 }}>AR</Text>
        </Pressable>
        <Pressable onPress={() => goTo(lat, lng)} style={{ flex: 1.4, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: mine ? 'rgba(255,255,255,.18)' : C.tealSoft }}>
          <Ionicons name="navigate" size={15} color={mine ? '#fff' : C.teal} />
          <Text style={{ color: mine ? '#fff' : C.teal, fontWeight: '800', fontSize: 12.5 }}>{tr('Yol göstər')}</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}

/** Səsli mesaj: toxunanda pleyer açılır (WebView yalnız lazım olanda yüklənir) */
export function VoiceBubble({ m, mine }: { m: Msg; mine: boolean }) {
  const [open, setOpen] = useState(false);
  const url = m.meta?.url || '';
  if (open && url) return <View style={{ width: 230 }}><VoicePlayer url={url} dark={mine} /></View>;
  return (
    <Pressable onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 180 }} accessibilityLabel={tr('Səsli mesajı dinlə')}>
      <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: mine ? 'rgba(255,255,255,.22)' : C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name="play" size={20} color={mine ? '#fff' : C.teal} />
      </View>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        {[6, 12, 18, 10, 22, 14, 8, 16, 20, 9, 13, 7].map((hgt, i) => <View key={i} style={{ width: 3, height: hgt, borderRadius: 2, backgroundColor: mine ? 'rgba(255,255,255,.75)' : '#9FB9B7' }} />)}
      </View>
      <Text style={{ color: mine ? '#fff' : C.ink2, fontWeight: '800', fontSize: 12 }}>🎤{m.meta?.dur ? ` ${Math.round(Number(m.meta.dur))}s` : ''}</Text>
    </Pressable>
  );
}

const STEPS: { k: 'onway' | 'arrived' | 'done'; e: string; t: string }[] = [
  { k: 'onway', e: '🚗', t: 'Yola çıxdım' }, { k: 'arrived', e: '📍', t: 'Çatdım' }, { k: 'done', e: '✅', t: 'Bitdi' },
];

/** Görüş kartı: yer + vaxt + qiymət → qarşı tərəf təsdiqləyir → «yola çıxdım», «çatdım», «bitdi» */
export function MeetBubble({ m, mine, onChanged }: { m: Msg; mine: boolean; onChanged: () => void }) {
  const st = m.meta?.status || 'pending';
  const step = m.meta?.step;
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet); onChanged(); }
    catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };
  const answer = (ok: boolean) => run(() => rpc('chat_card_answer', { p_msg: m.id, p_accept: ok, p_note: null }));
  const go = (s: string) => run(() => rpc('chat_meet_step', { p_msg: m.id, p_step: s }));
  const closed = step === 'done' || step === 'cancel' || st === 'declined';
  const idx = step ? STEPS.findIndex((x) => x.k === step) : -1;
  const next = !mine && st === 'accepted' && !closed ? STEPS[idx + 1] : null;
  const badge = st === 'declined' ? { t: tr('Qəbul edilmədi'), c: C.red, bg: '#FDECEC' }
    : step === 'cancel' ? { t: tr('Ləğv edildi'), c: C.red, bg: '#FDECEC' }
    : step === 'done' ? { t: tr('Başa çatdı'), c: C.green, bg: '#E8F5EE' }
    : step === 'arrived' ? { t: tr('Çatıb — gözləyir'), c: C.green, bg: '#E8F5EE' }
    : step === 'onway' ? { t: tr('Yoldadır'), c: '#1F5FD6', bg: '#E8F0FE' }
    : st === 'accepted' ? { t: tr('Təsdiqləndi'), c: C.green, bg: '#E8F5EE' }
    : { t: tr('Təsdiq gözlənilir'), c: '#9A6B00', bg: '#FFF6DC' };
  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <View style={{ width: 262, backgroundColor: '#fff', borderRadius: 18, borderWidth: 1.5, borderColor: mine ? C.teal : C.line, overflow: 'hidden' }}>
        {m.lat != null && m.lng != null ? (
          <Pressable onPress={() => goTo(m.lat!, m.lng!, tr('Görüş yeri'))}>
            <MapPreview lat={m.lat} lng={m.lng} w={262} h={120} />
          </Pressable>
        ) : null}
        <View style={{ padding: 12, gap: 6 }}>
          <Text style={{ fontSize: 11.5, fontWeight: '800', color: C.muted }}>📍 {tr('GÖRÜŞ')}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' }}>
            <Text style={{ fontSize: 17, fontWeight: '900', color: C.ink }}>{whenStr(m.meta?.at)}</Text>
            {m.meta?.price ? <Text style={{ fontSize: 17, fontWeight: '900', color: C.teal }}>· {m.meta.price} ₼</Text> : null}
          </View>
          {m.body ? <Text style={{ color: C.ink2 }}>{m.body}</Text> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ backgroundColor: badge.bg, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}>
              <Text style={{ color: badge.c, fontWeight: '800', fontSize: 11.5 }}>{badge.t}</Text>
            </View>
          </View>
          {m.lat != null && m.lng != null && !closed ? (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 2 }}>
              <Pressable onPress={() => router.push({ pathname: '/ar', params: { lat: String(m.lat), lng: String(m.lng), name: tr('Görüş yeri') } })} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: 11, backgroundColor: '#F3F1EA' }}>
                <Ionicons name="camera" size={15} color={C.ink} /><Text style={{ color: C.ink, fontWeight: '800', fontSize: 13 }}>AR</Text>
              </Pressable>
              <Pressable onPress={() => goTo(m.lat!, m.lng!, tr('Görüş yeri'))} style={{ flex: 2, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 38, borderRadius: 11, backgroundColor: C.tealSoft }}>
                <Ionicons name="navigate" size={15} color={C.teal} /><Text style={{ color: C.teal, fontWeight: '900', fontSize: 13 }}>{tr('Yol göstər')}</Text>
              </Pressable>
            </View>
          ) : null}
          {st === 'accepted' ? (
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {STEPS.map((x, i) => (
                <View key={x.k} style={{ flex: 1, alignItems: 'center', gap: 3 }}>
                  <View style={{ height: 4, alignSelf: 'stretch', borderRadius: 2, backgroundColor: i <= idx ? C.green : '#E6E3DA' }} />
                  <Text style={{ fontSize: 10.5, fontWeight: '800', color: i <= idx ? C.green : C.muted }}>{x.e} {tr(x.t)}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        {busy ? <ActivityIndicator color={C.teal} style={{ marginBottom: 10 }} /> : !mine && st === 'pending' ? (
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line }}>
            <Pressable onPress={() => answer(false)} style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.red, fontWeight: '900' }}>{tr('Rədd et')}</Text></Pressable>
            <View style={{ width: 1, backgroundColor: C.line }} />
            <Pressable onPress={() => answer(true)} style={{ flex: 1.3, minHeight: 46, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.green, fontWeight: '900' }}>✓ {tr('Təsdiqlə')}</Text></Pressable>
          </View>
        ) : next ? (
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line }}>
            <Pressable onPress={() => go(next.k)} style={{ flex: 1, minHeight: 48, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tealSoft }}>
              <Text style={{ color: C.teal, fontWeight: '900', fontSize: 15 }}>{next.e} {tr(next.t)}</Text>
            </Pressable>
          </View>
        ) : mine && !closed ? (
          <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line }}>
            {step === 'arrived' ? (
              <Pressable onPress={() => go('done')} style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.green, fontWeight: '900' }}>✅ {tr('Bitdi')}</Text></Pressable>
            ) : null}
            <Pressable onPress={() => Alert.alert(tr('Görüş ləğv edilsin?'), '', [{ text: tr('Xeyr'), style: 'cancel' }, { text: tr('Ləğv et'), style: 'destructive', onPress: () => go('cancel') }])}
              style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: C.muted, fontWeight: '800' }}>{tr('Ləğv et')}</Text></Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** Görüş təklif et: yer (mənim yerim / xəritə) + gün + saat + qiymət + qeyd */
export function MeetSheet({ visible, onClose, onSend }: { visible: boolean; onClose: () => void;
  onSend: (p: { lat: number; lng: number; at: string; price: string; note: string }) => Promise<void> }) {
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [map, setMap] = useState(false);
  const [day, setDay] = useState(0);
  const now = new Date();
  const [h, setH] = useState(Math.min(23, now.getHours() + 1));
  const [mi, setMi] = useState(0);
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const days = [0, 1, 2, 3, 4, 5, 6].map((d) => { const x = new Date(); x.setDate(x.getDate() + d); return x; });
  const DOW = ['B.', 'B.e', 'Ç.a', 'Ç', 'C.a', 'C', 'Ş'];
  const mine = async () => { const l = await getMyLocation(); if (l) setLoc(l); };
  const send = async () => {
    if (!loc) return Alert.alert(tr('Yeri seçin'), tr('«Mənim yerim» və ya «Xəritədə seç» basın.'));
    const at = new Date(days[day]); at.setHours(h, mi, 0, 0);
    if (at.getTime() < Date.now() - 5 * 60e3) return Alert.alert(tr('Keçmiş vaxt seçilib'));
    setBusy(true);
    try { await onSend({ ...loc, at: at.toISOString(), price: price.replace(',', '.').trim(), note: note.trim() }); setLoc(null); setPrice(''); setNote(''); onClose(); }
    catch (e) { Alert.alert(tr('Göndərilmədi'), (e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardView style={{ flex: 1 }}>
        <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.45)' }} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, maxHeight: '88%' }}>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            <Text style={{ fontSize: 18, fontWeight: '900', color: C.ink }}>📍 {tr('Görüş təklif et')}</Text>
            <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Yer, vaxt və qiyməti göndərin. Qarşı tərəf təsdiqləyəndən sonra «Yola çıxdım» və «Çatdım» qeyd edə biləcək.')}</Text>
            {loc ? <MapPreview lat={loc.lat} lng={loc.lng} w={330} h={130} /> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={mine} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: C.tealSoft, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="navigate" size={16} color={C.teal} /><Text style={{ color: C.teal, fontWeight: '900' }}>{tr('Mənim yerim')}</Text>
              </Pressable>
              <Pressable onPress={() => setMap(true)} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: '#F3F1EA', flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="map" size={16} color={C.ink} /><Text style={{ color: C.ink, fontWeight: '900' }}>{tr('Xəritədə seç')}</Text>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {days.map((d, i) => (
                <Pressable key={i} onPress={() => setDay(i)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: day === i ? C.teal : '#F1EFE8' }}>
                  <Text style={{ fontWeight: '800', color: day === i ? '#fff' : C.ink2 }}>{i === 0 ? tr('Bu gün') : i === 1 ? tr('Sabah') : `${tr(DOW[d.getDay()])} ${d.getDate()}`}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <TimePick h={h} m={mi} onChange={(a, b) => { setH(a); setMi(b); }} quick={[9, 12, 15, 18, 20]} />
            <TextInput value={price} onChangeText={setPrice} {...kbDoneProps} keyboardType="decimal-pad" placeholder={tr('Qiymət ₼ (istəyə görə)')} placeholderTextColor="#98A5A4"
              style={{ minHeight: 46, borderRadius: 12, backgroundColor: C.bg, paddingHorizontal: 14, fontSize: 16, color: C.ink }} />
            <TextInput value={note} onChangeText={setNote} placeholder={tr('Qeyd: məs. «binanın qarşısında»')} placeholderTextColor="#98A5A4" maxLength={300}
              style={{ minHeight: 46, borderRadius: 12, backgroundColor: C.bg, paddingHorizontal: 14, fontSize: 16, color: C.ink }} />
            <Pressable onPress={send} disabled={busy} style={{ minHeight: 50, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.6 : 1 }}>
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>{tr('Göndər')} · {hm(h, mi)}</Text>}
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardView>
      <MapPicker visible={map} onClose={() => setMap(false)} onPick={(lat, lng) => { setLoc({ lat, lng }); setMap(false); }} />
    </Modal>
  );
}
