import { useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';
import { Stack, useLocalSearchParams, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Empty, Loading, Note, Screen, Segmented, Title, s } from '@/components/ui';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { kindOf, downOf } from '@/lib/labels';
import { timeStr } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { appealText, hoursText, loadBuildingLive, type OutageHistory } from '@/lib/restore';
import { logQuiet } from '@/lib/errors';

type Range = 'month' | '90';

/**
 * Binanın kəsinti tarixçəsi: «Bu ay 12-ci binada su 3 dəfə kəsilib, cəmi 19 saat»
 * + «İdarəyə müraciət»: rəsmi nömrə (varsa) və hazır mesaj (bina, problem, neçə qonşu təsdiqləyib).
 * Parametrlər: b — bina (yoxdursa öz binam), inc — müraciət mətni bu problem üçün olsun.
 */
export default function BuildingHistory() {
  const q = useLocalSearchParams<{ b?: string; inc?: string }>();
  const [range, setRange] = useState<Range>('month');
  const b = q.b ? Number(q.b) : null;
  const { data, loading, refresh, refreshing } = useLoad(async () => {
    const [h, live] = await Promise.all([
      rpc<OutageHistory>('building_outage_history', { p_building: b, p_days: range === 'month' ? null : 90 }),
      b ? Promise.resolve(null) : loadBuildingLive(),
    ]);
    return { h, live };
  }, [b, range]);

  if (loading && !data) return <Loading />;
  const h = data?.h;
  if (!h?.building_id) {
    return (
      <Screen>
        <Stack.Screen options={{ title: tr('Binanın tarixçəsi') }} />
        <Empty icon="business-outline" text={tr('Binanız seçilməyib. Profildə binanızı seçin.')} />
        <Btn title={tr('Binamı seç')} icon="business" onPress={() => router.push('/profile-edit')} />
      </Screen>
    );
  }
  const where = range === 'month' ? tr('Bu ay') : tr('Son 90 gündə');
  const top = h.kinds[0];
  // müraciət hansı problem üçün: əvvəlcə açıq olan problem, yoxdursa ən çox kəsilən
  const liveTop = (data?.live?.items || []).find((i) => (q.inc ? i.id === Number(q.inc) : i.status === 'active' || i.status === 'pending'));
  const histInc = q.inc ? h.items.find((i) => i.id === Number(q.inc)) : null;
  const appealKind = liveTop?.kind || histInc?.kind || top?.kind || 'su';
  const kindStat = h.kinds.find((k) => k.kind === appealKind);
  const text = appealText({
    building: h.building, area: h.area, kind: appealKind, weak: liveTop?.weak ?? histInc?.weak,
    since: liveTop ? liveTop.created_at : histInc?.created_at,
    neighbours: liveTop ? Math.max(liveTop.same_building || 0, liveTop.confirm_count || 0) : histInc?.same_building || histInc?.confirm_count,
    monthN: kindStat?.n, monthMin: kindStat?.minutes,
  });
  const official = (h.phones || []).find((p) => p.kind === appealKind);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Binanın tarixçəsi') }} />
      <Segmented<Range> value={range} onChange={setRange} items={[{ key: 'month', label: tr('Bu ay') }, { key: '90', label: tr('90 gün') }]} />

      <View style={{ backgroundColor: top ? '#D9731A' : C.green, borderRadius: 26, padding: 18, gap: 6 }}>
        <Text style={{ color: 'rgba(255,255,255,.9)', fontWeight: '800', fontSize: 12.5 }}>🏢 {[h.area, h.building].filter(Boolean).join(' · ')}</Text>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 20, lineHeight: 26 }}>
          {top
            ? `${where} ${h.building}: ${tr(kindOf(top.kind).label).toLocaleLowerCase('az')} ${top.n} ${tr('dəfə kəsilib')}, ${tr('cəmi')} ${hoursText(top.minutes)}`
            : `${where} ${h.building}: ${tr('kəsinti olmayıb')} 🎉`}
        </Text>
        {h.total_n && h.kinds.length > 1 ? (
          <Text style={{ color: 'rgba(255,255,255,.92)' }}>{tr('Bütün kəsintilər')}: {h.total_n} · {hoursText(h.total_minutes || 0)}</Text>
        ) : null}
      </View>

      {h.kinds.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {h.kinds.map((k) => {
            const kk = kindOf(k.kind);
            return (
              <View key={k.kind} style={{ flexBasis: '47%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <Ionicons name={kk.icon} size={18} color={kk.color} />
                  <Text style={{ fontWeight: '800', color: C.ink }}>{tr(kk.label)}</Text>
                </View>
                <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{k.n} <Text style={{ fontSize: 13, color: C.muted, fontWeight: '700' }}>{tr('dəfə')}</Text></Text>
                <Text style={s.muted}>{tr('cəmi')} {hoursText(k.minutes)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}

      <Title>📨 {tr('İdarəyə müraciət')}</Title>
      <Card style={{ gap: 10 }}>
        <Text style={s.muted}>{tr('Hazır mətn — kopyalayın və ya birbaşa göndərin.')}</Text>
        <View style={{ backgroundColor: '#F7F5F0', borderRadius: 14, padding: 12 }}>
          <Text selectable style={{ color: C.ink, fontSize: 15, lineHeight: 21 }}>{text}</Text>
        </View>
        <Btn title={tr('Paylaş / kopyala')} icon="share-outline" kind="soft" onPress={() => Share.share({ message: text }).catch(logQuiet)} />
        {h.office?.phone ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn title={`${tr('Zəng et')}`} icon="call" onPress={() => call(h.office!.phone)} style={{ flex: 1 }} />
            <Btn title="WhatsApp" icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(h.office!.phone, text)} style={{ flex: 1 }} />
          </View>
        ) : null}
        {h.office?.phone ? <Text style={s.muted}>{h.office.name} · {prettyPhone(h.office.phone)}</Text> : null}
        {official ? (
          <Pressable onPress={() => call(official.phone)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }} accessibilityRole="button">
            <Ionicons name="call-outline" size={18} color={C.teal} />
            <Text style={{ flex: 1, color: C.ink, fontWeight: '700' }}>{official.name}</Text>
            <Text style={{ color: C.teal, fontWeight: '800' }}>{official.phone}</Text>
          </Pressable>
        ) : null}
        {!h.office?.phone && !official ? <Note icon="information-circle-outline">{tr('İdarənin rəsmi nömrəsi hələ əlavə olunmayıb — mətni paylaşıb özünüz göndərə bilərsiniz.')}</Note> : null}
      </Card>

      {h.items.length ? <Title>{tr('Kəsintilər')}</Title> : null}
      {h.items.map((i) => {
        const kk = kindOf(i.kind);
        return (
          <Pressable key={i.id} onPress={() => router.push(`/problems/${i.id}`)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderRadius: 16, padding: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: kk.color + '1F', alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={kk.icon} size={19} color={kk.color} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', color: C.ink }}>{tr(downOf(i.kind, i.weak))}{i.status === 'active' ? ` · ${tr('davam edir')}` : ''}</Text>
              <Text style={s.muted}>{timeStr(i.created_at)} · {hoursText(i.minutes)}{i.same_building ? ` · ${i.same_building} ${tr('qonşu')}` : ''}</Text>
            </View>
            <Ionicons name="chevron-forward" size={16} color={C.muted} />
          </Pressable>
        );
      })}
    </Screen>
  );
}
