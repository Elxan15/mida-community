import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Empty, Loading, Screen, Stars, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { ago, money } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Admin: göstərilmiş xidmətlər hesabatı — kim kimə sorğu göndərib, kim götürüb, ulduz, qiymət; ustalara və kitabçaya zənglər */

type Item = { id: number; title: string; status: string; phase: string | null; created_at: string; updated_at: string; final_price: number | null; budget: string | null; offers_count: number; direct: boolean; category: string | null; customer_id: string; customer: string | null; pro_id: string | null; pro: string | null; stars: number | null; comment: string | null; price_fair: string | null };
type Call = { id: number; kind: 'call' | 'whatsapp' | 'chat'; created_at: string; caller_id: string; caller: string; pro_id: string; pro: string };
type ProRow = { id: string; name: string; done: number; offers: number; calls: number; rating: number | null; rating_count: number };
type Rep = { summary: { total: number; done: number; active: number; cancelled: number; revenue: number; stars: number | null; calls: number }; items: Item[]; calls: Call[]; pros: ProRow[] };
type PB = { total: number; top: { id: number; name: string; n: number; calls: number; wa: number }[]; recent: { id: number; kind: 'call' | 'whatsapp'; created_at: string; caller_id: string; caller: string; entry_id: number; entry: string }[] };

const ST: Record<string, { t: string; tone: 'green' | 'teal' | 'red' | 'yellow' | 'gray' }> = {
  done: { t: 'Tamamlanıb', tone: 'green' }, assigned: { t: 'İcrada', tone: 'teal' }, open: { t: 'Açıq', tone: 'yellow' }, cancelled: { t: 'Ləğv', tone: 'red' },
};
const KIND_IC = { call: 'call', whatsapp: 'logo-whatsapp', chat: 'chatbubble-ellipses' } as const;
const KIND_T = { call: 'zəng etdi', whatsapp: 'WhatsApp yazdı', chat: 'mesaj yazdı' } as const;

function Seg<T extends string | number>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: '#fff', borderRadius: 14, padding: 4, gap: 4 }}>
      {items.map(([k, l]) => (
        <Pressable key={String(k)} onPress={() => onChange(k)} style={{ flex: 1, minHeight: 38, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: value === k ? C.teal : 'transparent' }} accessibilityRole="button" accessibilityState={{ selected: value === k }}>
          <Text style={{ color: value === k ? '#fff' : C.ink, fontWeight: '800', fontSize: 13 }} numberOfLines={1}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const Name = ({ id, name, color = C.teal }: { id?: string | null; name?: string | null; color?: string }) =>
  id ? <Text onPress={() => router.push(`/user/${id}`)} style={{ color, fontWeight: '800' }}>{name || '—'}</Text> : <Text style={{ color: C.muted }}>—</Text>;

export default function ServicesReport() {
  const [days, setDays] = useState(30);
  const qp = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'jobs' | 'calls' | 'pros' | 'pb'>(qp.tab === 'pb' ? 'pb' : 'jobs');
  const [st, setSt] = useState<'all' | 'done' | 'active' | 'cancelled'>('all');
  const { data, loading, refresh, refreshing } = useLoad(() => rpc<Rep>('admin_service_report', { p_days: days }), [days]);
  const pb = useLoad(() => rpc<PB>('admin_phonebook_report', { p_days: days }), [days]);
  const sum = data?.summary;
  const items = (data?.items || []).filter((x) => st === 'all' || (st === 'active' ? ['open', 'assigned'].includes(x.status) : x.status === st));

  return (
    <Screen onRefresh={() => { refresh(); pb.reload(); }} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Xidmət hesabatı') }} />
      <Seg value={days} onChange={setDays} items={[[7, tr('7 gün')], [30, tr('30 gün')], [3650, tr('Hamısı')]]} />

      {/* xülasə — 3 sütun */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#fff', borderRadius: 18, paddingVertical: 6 }}>
        {([
          [String(sum?.total ?? '—'), tr('sorğu'), C.ink], [String(sum?.done ?? '—'), tr('tamamlanıb'), C.green], [String(sum?.active ?? '—'), tr('aktiv'), C.teal],
          [sum ? money(sum.revenue) : '—', tr('cəmi məbləğ'), C.ink], [sum?.stars != null ? `★ ${sum.stars}` : '—', tr('orta ulduz'), '#B7791F'], [String((sum?.calls ?? 0) + (pb.data?.total ?? 0)), tr('zəng / yazış'), C.blue],
        ] as const).map(([v, l, col]) => (
          <View key={l} style={{ width: '33.33%', alignItems: 'center', paddingVertical: 8 }}>
            <Text style={{ fontSize: 18, fontWeight: '900', color: col }} numberOfLines={1}>{v}</Text>
            <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>{l}</Text>
          </View>
        ))}
      </View>

      <Seg value={tab} onChange={setTab} items={[['jobs', tr('Xidmətlər')], ['calls', tr('Zənglər')], ['pros', tr('Ustalar')], ['pb', tr('Kitabça')]]} />

      {loading && !data ? <Loading /> : null}

      {tab === 'jobs' ? (
        <>
          <Seg value={st} onChange={setSt} items={[['all', tr('Hamısı')], ['done', tr('Bitib')], ['active', tr('Aktiv')], ['cancelled', tr('Ləğv')]]} />
          {items.map((x) => {
            const b = ST[x.status] || { t: x.status, tone: 'gray' as const };
            return (
              <Pressable key={x.id} onPress={() => router.push(`/services/request/${x.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 6 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{x.title}</Text>
                  <Badge text={tr(b.t)} tone={b.tone} />
                </View>
                <Text style={s.muted} numberOfLines={1}>{x.category || '—'} · {ago(x.created_at)}{x.direct ? ` · ${tr('birbaşa ustaya')}` : x.offers_count ? ` · ${x.offers_count} ${tr('təklif')}` : ''}</Text>
                <Text style={{ color: C.ink, fontSize: 14 }}>
                  <Name id={x.customer_id} name={x.customer} color={C.ink} /> <Text style={{ color: C.muted }}>→</Text> <Name id={x.pro_id} name={x.pro} />
                </Text>
                {x.final_price != null || x.stars != null ? (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    {x.final_price != null ? <Text style={{ fontWeight: '900', color: C.green }}>{money(x.final_price)}</Text> : null}
                    {x.stars != null ? <Stars value={x.stars} /> : null}
                    {x.price_fair ? <Text style={s.muted}>{x.price_fair}</Text> : null}
                  </View>
                ) : null}
                {x.comment ? <Text style={{ color: C.ink2, fontStyle: 'italic' }} numberOfLines={3}>«{x.comment}»</Text> : null}
              </Pressable>
            );
          })}
          {data && !items.length ? <Empty icon="document-text-outline" text={tr('Bu dövrdə xidmət yoxdur')} /> : null}
        </>
      ) : null}

      {tab === 'calls' ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' }}>
          {(data?.calls || []).map((k, i) => (
            <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i ? 1 : 0, borderColor: C.line }}>
              <Ionicons name={KIND_IC[k.kind]} size={18} color={k.kind === 'whatsapp' ? '#25D366' : C.teal} />
              <Text style={{ flex: 1, fontSize: 14 }}>
                <Name id={k.caller_id} name={k.caller} color={C.ink} /> <Text style={{ color: C.muted }}>{tr(KIND_T[k.kind])}</Text> <Name id={k.pro_id} name={k.pro} />
              </Text>
              <Text style={s.muted}>{ago(k.created_at)}</Text>
            </View>
          ))}
          {data && !data.calls.length ? <Empty icon="call-outline" text={tr('Bu dövrdə ustalara zəng və ya yazışma qeyd olunmayıb')} /> : null}
        </View>
      ) : null}

      {tab === 'pros' ? (
        <>
          {(data?.pros || []).map((p) => (
            <Pressable key={p.id} onPress={() => router.push(`/services/pro/${p.id}`)} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, padding: 14, gap: 8 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[s.title, { flex: 1 }]} numberOfLines={1}>{p.name}</Text>
                {p.rating_count ? <Text style={{ color: '#B7791F', fontWeight: '900' }}>★ {Number(p.rating).toFixed(1)} <Text style={s.muted}>({p.rating_count})</Text></Text> : null}
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {([[p.done, tr('iş bitib'), C.green], [p.offers, tr('təklif'), C.teal], [p.calls, tr('zəng / yazış'), C.blue]] as const).map(([n, l, col]) => (
                  <View key={l} style={{ flex: 1, backgroundColor: C.bg, borderRadius: 12, paddingVertical: 8, alignItems: 'center' }}>
                    <Text style={{ fontWeight: '900', color: col, fontSize: 16 }}>{n}</Text>
                    <Text style={[s.muted, { fontSize: 11.5 }]} numberOfLines={1}>{l}</Text>
                  </View>
                ))}
              </View>
            </Pressable>
          ))}
          {data && !data.pros.length ? <Empty icon="people-outline" text={tr('Bu dövrdə fəal usta yoxdur')} /> : null}
        </>
      ) : null}

      {tab === 'pb' ? (
        <>
          <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.5 }}>{tr('ƏN ÇOX ZƏNG EDİLƏNLƏR')}</Text>
          <View style={{ backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' }}>
            {(pb.data?.top || []).map((e, i) => (
              <Pressable key={e.id} onPress={() => router.push(`/phonebook-entry?id=${e.id}` as never)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i ? 1 : 0, borderColor: C.line }} accessibilityRole="button">
                <Text style={{ width: 22, fontWeight: '900', color: C.muted }}>{i + 1}</Text>
                <Text style={[s.title, { flex: 1, fontSize: 14.5 }]} numberOfLines={1}>{e.name}</Text>
                <Text style={s.muted}><Ionicons name="call" size={12} color={C.teal} /> {e.calls}   <Ionicons name="logo-whatsapp" size={12} color="#25D366" /> {e.wa}</Text>
              </Pressable>
            ))}
            {pb.data && !pb.data.top.length ? <Empty icon="book-outline" text={tr('Bu dövrdə kitabçadan zəng qeyd olunmayıb')} /> : null}
          </View>
          {pb.data?.recent.length ? <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.5 }}>{tr('SON ZƏNGLƏR')}</Text> : null}
          <View style={{ backgroundColor: '#fff', borderRadius: 18, overflow: 'hidden' }}>
            {(pb.data?.recent || []).map((k, i) => (
              <View key={k.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderTopWidth: i ? 1 : 0, borderColor: C.line }}>
                <Ionicons name={KIND_IC[k.kind]} size={18} color={k.kind === 'whatsapp' ? '#25D366' : C.teal} />
                <Text style={{ flex: 1, fontSize: 14 }}>
                  <Name id={k.caller_id} name={k.caller} color={C.ink} /> <Text style={{ color: C.muted }}>{tr(KIND_T[k.kind])}</Text> <Text style={{ fontWeight: '800' }}>{k.entry}</Text>
                </Text>
                <Text style={s.muted}>{ago(k.created_at)}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
      <Text style={[s.muted, { fontSize: 12, textAlign: 'center' }]}>{tr('Zənglər «Zəng» və «WhatsApp» düymələri basılanda qeyd olunur (bu versiyadan sonra).')}</Text>
    </Screen>
  );
}
