import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { rpc } from '@/lib/api';
import { goTo } from '@/lib/location';
import { C } from '@/lib/theme';
import { tr, getLang } from '@/lib/i18n';
import type { MidaEvent } from '@/lib/events';
import { MapPreview } from './ChatExtras';

export type AttachItem = { icon: keyof typeof Ionicons.glyphMap; label: string; color: string; on: () => void; busy?: boolean };

/** WhatsApp üslubunda «+» paneli: rəngli dairəvi düymələr, 4 sütun */
export function AttachGrid({ items, extra, extraTitle }: { items: AttachItem[]; extra?: AttachItem[]; extraTitle?: string }) {
  const cell = (x: AttachItem) => (
    <Pressable key={x.label} onPress={x.on} style={({ pressed }) => ({ width: '25%', alignItems: 'center', gap: 7, paddingVertical: 8, opacity: pressed ? 0.6 : 1 })} accessibilityRole="button" accessibilityLabel={tr(x.label)}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: x.color, alignItems: 'center', justifyContent: 'center' }}>
        {x.busy ? <ActivityIndicator color="#fff" /> : <Ionicons name={x.icon} size={25} color="#fff" />}
      </View>
      <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, textAlign: 'center', paddingHorizontal: 2 }} numberOfLines={2}>{tr(x.label)}</Text>
    </Pressable>
  );
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{items.map(cell)}</View>
      {extra?.length ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
            <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
            <Text style={{ fontSize: 11, fontWeight: '900', color: C.muted, letterSpacing: 0.6 }}>{extraTitle || tr('ADMİN')}</Text>
            <View style={{ flex: 1, height: 1, backgroundColor: C.line }} />
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>{extra.map(cell)}</View>
        </>
      ) : null}
    </View>
  );
}

const MON_AZ = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avq', 'sen', 'okt', 'noy', 'dek'];
const MON_RU = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
const pad = (n: number) => String(n).padStart(2, '0');
export function evDate(iso: string) {
  const d = new Date(iso);
  return { day: String(d.getDate()), mon: (getLang() === 'ru' ? MON_RU : MON_AZ)[d.getMonth()], time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}

/** 📅 Tədbir seçmək (yaxınlaşan, təsdiqlənmiş tədbirlər) */
export function EventPicker({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (e: MidaEvent) => void }) {
  const [list, setList] = useState<MidaEvent[] | null>(null);
  useEffect(() => {
    if (!visible || list) return;
    rpc<MidaEvent[]>('events_upcoming', { p_limit: 30 }).then((x) => setList(x || [])).catch(() => setList([]));
  }, [visible, list]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.45)' }} />
      <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 16, paddingBottom: 34, gap: 10, maxHeight: '80%' }}>
        <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.line }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: '900', color: C.ink }}>{tr('Tədbiri müzakirəyə gətir')}</Text>
          <Pressable onPress={() => { onClose(); router.push('/events/new'); }} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: C.tealSoft, borderRadius: 99, paddingHorizontal: 10, paddingVertical: 6 }}>
            <Ionicons name="add" size={16} color={C.teal} /><Text style={{ color: C.teal, fontWeight: '900', fontSize: 12.5 }}>{tr('Yeni')}</Text>
          </Pressable>
        </View>
        {!list ? <ActivityIndicator color={C.teal} style={{ margin: 20 }} /> : !list.length ? (
          <View style={{ alignItems: 'center', padding: 20, gap: 6 }}>
            <Ionicons name="calendar" size={34} color={C.teal} />
            <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Yaxın günlərdə tədbir yoxdur. «Yeni» ilə özünüz təklif edin.')}</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={{ gap: 8 }}>
            {list.map((e) => {
              const d = evDate(e.starts_at);
              return (
                <Pressable key={e.id} onPress={() => onPick(e)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 16, backgroundColor: pressed ? C.bg : '#F8F7F3' })}>
                  <View style={{ width: 50, height: 54, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 19, fontWeight: '900', color: C.teal, lineHeight: 21 }}>{d.day}</Text>
                    <Text style={{ fontSize: 11, fontWeight: '800', color: C.muted }}>{d.mon}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }} numberOfLines={1}>{e.title}</Text>
                    <Text style={{ color: C.muted, fontSize: 12.5 }} numberOfLines={1}>{d.time} · 📍 {e.place_name}</Text>
                  </View>
                  <Ionicons name="send" size={18} color={C.teal} />
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      </View>
    </Modal>
  );
}

export type EventMeta = { event_id: number; title: string; at: string; end?: string | null; place?: string | null; lat?: number | null; lng?: number | null; img?: string | null; price?: number | string | null; going?: number };

/** 📅 Tədbir kartı (icma və söhbətlərdə) */
export function EventCard({ meta, mine, note }: { meta: EventMeta; mine?: boolean; note?: string | null }) {
  const d = evDate(meta.at);
  const price = Number(meta.price || 0);
  const fg = mine ? '#fff' : C.ink;
  const sub = mine ? 'rgba(255,255,255,.8)' : C.muted;
  const btn = mine ? 'rgba(255,255,255,.18)' : C.tealSoft;
  const btnFg = mine ? '#fff' : C.teal;
  return (
    <View style={{ width: 250, gap: 8 }}>
      <Pressable onPress={() => router.push(`/events/${meta.event_id}`)} style={{ borderRadius: 14, overflow: 'hidden', backgroundColor: mine ? 'rgba(255,255,255,.12)' : '#F8F7F3' }}>
        {meta.img ? <Image source={{ uri: meta.img }} style={{ width: '100%', height: 110 }} resizeMode="cover" /> : null}
        <View style={{ flexDirection: 'row', gap: 10, padding: 10, alignItems: 'center' }}>
          <View style={{ width: 46, height: 50, borderRadius: 11, backgroundColor: mine ? '#fff' : C.teal, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 18, fontWeight: '900', color: mine ? C.teal : '#fff', lineHeight: 20 }}>{d.day}</Text>
            <Text style={{ fontSize: 10.5, fontWeight: '800', color: mine ? C.teal : 'rgba(255,255,255,.85)' }}>{d.mon}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 10.5, fontWeight: '900', color: sub, letterSpacing: 0.5 }}>{tr('TƏDBİR')}</Text>
            <Text style={{ fontWeight: '900', color: fg, fontSize: 15 }} numberOfLines={2}>{meta.title}</Text>
            <Text style={{ color: sub, fontSize: 12 }} numberOfLines={1}>{d.time}{meta.place ? ` · ${meta.place}` : ''}</Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 10, paddingBottom: 10 }}>
          <View style={{ backgroundColor: mine ? 'rgba(255,255,255,.18)' : '#fff', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3 }}>
            <Text style={{ fontSize: 11.5, fontWeight: '800', color: price ? (mine ? '#fff' : C.ink) : (mine ? '#C9F5DC' : C.green) }}>{price ? `${price} ₼` : tr('Pulsuz')}</Text>
          </View>
          {meta.going ? (
            <View style={{ backgroundColor: mine ? 'rgba(255,255,255,.18)' : '#fff', borderRadius: 99, paddingHorizontal: 8, paddingVertical: 3 }}>
              <Text style={{ fontSize: 11.5, fontWeight: '800', color: fg }}>{meta.going} {tr('gedir')}</Text>
            </View>
          ) : null}
        </View>
      </Pressable>
      {note ? <Text style={{ color: fg, fontSize: 15.5, lineHeight: 21 }}>{note}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable onPress={() => router.push(`/events/${meta.event_id}`)} style={{ flex: 1.3, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }}>
          <Ionicons name="checkmark-circle" size={15} color={btnFg} /><Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>{tr('Gedirəm')}</Text>
        </Pressable>
        {meta.lat != null && meta.lng != null ? (
          <Pressable onPress={() => goTo(meta.lat!, meta.lng!, meta.place || meta.title)} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }}>
            <Ionicons name="navigate" size={15} color={btnFg} /><Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>{tr('Yol')}</Text>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

/** 📍 İcmada məkan kartı: xəritə + qeyd + AR / Yol göstər */
export function HallLocation({ lat, lng, label, note, mine }: { lat: number; lng: number; label?: string | null; note?: string | null; mine?: boolean }) {
  const fg = mine ? '#fff' : C.ink;
  const btn = mine ? 'rgba(255,255,255,.18)' : C.tealSoft;
  const btnFg = mine ? '#fff' : C.teal;
  const name = label || tr('Məkan');
  return (
    <View style={{ width: 250, gap: 8 }}>
      <Pressable onPress={() => goTo(lat, lng, name)} style={{ borderRadius: 14, overflow: 'hidden' }}>
        <MapPreview lat={lat} lng={lng} w={250} h={130} />
      </Pressable>
      <Text style={{ color: fg, fontWeight: '900', fontSize: 14 }} numberOfLines={1}>{name}</Text>
      {note ? <Text style={{ color: fg, fontSize: 15.5, lineHeight: 21 }}>{note}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable onPress={() => router.push({ pathname: '/ar', params: { lat: String(lat), lng: String(lng), name } })} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }}>
          <Ionicons name="camera" size={15} color={btnFg} /><Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>AR</Text>
        </Pressable>
        <Pressable onPress={() => goTo(lat, lng, name)} style={{ flex: 1.5, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 34, borderRadius: 10, backgroundColor: btn }}>
          <Ionicons name="navigate" size={15} color={btnFg} /><Text style={{ color: btnFg, fontWeight: '800', fontSize: 12.5 }}>{tr('Yol göstər')}</Text>
        </Pressable>
      </View>
    </View>
  );
}
