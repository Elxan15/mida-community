import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { kindOf, annKind } from '@/lib/labels';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export type DaySum = {
  building: string | null; area: string | null;
  mine: { id: number; kind: string; n: number; up: number; status: string; eta: string | null; at: string }[];
  fixed: { id: number; kind: string; at: string }[];
  around: { kind: string; b: number; n: number }[];
  ann: { id: number; title: string; kind: string; at: string }[];
  questions: { id: number; q: string; yes: number; no: number }[];
  help: { id: number; title: string; kind: string }[];
  polls: number;
};

/** "Bu gün nə var?" — sakit, minimal xülasə. Boş bölmələr göstərilmir. */
export function DaySummary({ d }: { d: DaySum }) {
  const empty = !d.mine.length && !d.fixed.length && !d.around.length && !d.ann.length && !d.questions.length && !d.help.length && !d.polls;
  return (
    <View style={{ width: '94%', backgroundColor: '#fff', borderRadius: 20, borderWidth: 1, borderColor: '#EEEAE1', overflow: 'hidden' }}>
      <View style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 8 }}>
        <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.4 }}>☀️ {tr('BU GÜN')}{d.building ? ` · ${d.area ? `${d.area}, ` : ''}${d.building}` : ''}</Text>
      </View>

      {/* binanın vəziyyəti — ən vacib */}
      {d.mine.length ? (
        d.mine.map((i) => {
          const k = kindOf(i.kind);
          return (
            <Line key={i.id} dot={i.up > 0 ? '#E0A100' : C.red} onPress={() => router.push(`/problems/${i.id}`)}
              title={tr(k.down)} sub={[`${i.n} ${tr('nəfər')}`, i.up > 0 ? `🟡 ${i.up} ${tr('"gəldi" deyir')}` : '', i.eta ? `⏱ ${i.eta}` : ''].filter(Boolean).join(' · ')} />
          );
        })
      ) : (
        <Line dot={C.green} title={tr('Binanızda problem yoxdur')} sub={tr('Su, işıq, qaz — qaydasındadır')} onPress={() => router.push('/problems')} />
      )}
      {d.fixed.length ? (
        <Line dot={C.green} title={`${tr('Düzəldi')}: ${d.fixed.map((f) => tr(kindOf(f.kind).label).toLowerCase()).join(', ')}`} sub={ago(d.fixed[0].at)} onPress={() => router.push('/problems')} />
      ) : null}
      {d.around.length ? (
        <Line icon="map-outline" title={tr('Başqa binalarda')} sub={d.around.slice(0, 3).map((a) => `${tr(kindOf(a.kind).down).toLowerCase()} · ${a.b}`).join('  ·  ')} onPress={() => router.push('/problems')} />
      ) : null}

      {d.ann.length ? <Head t={tr('Elanlar')} /> : null}
      {d.ann.map((a) => (
        <Line key={a.id} icon={annKind(a.kind).icon} title={a.title} sub={ago(a.at)} onPress={() => router.push('/elanlar')} />
      ))}

      {d.questions.length ? <Head t={tr('Binada soruşurlar')} /> : null}
      {d.questions.map((q) => (
        <Line key={q.id} icon="chatbubbles-outline" title={q.q} sub={`${tr('Hə')} ${q.yes} · ${tr('Yox')} ${q.no}`} onPress={() => router.push('/bq')} />
      ))}

      {d.help.length ? <Head t={tr('Qonşulara kömək')} /> : null}
      {d.help.map((p) => (
        <Line key={p.id} icon={p.kind === 'itdi' ? 'search-outline' : 'hand-left-outline'} title={p.title} onPress={() => router.push(`/community/${p.id}`)} />
      ))}

      {d.polls ? <Line icon="stats-chart-outline" title={`${d.polls} ${tr('sorğu səsinizi gözləyir')}`} onPress={() => router.push('/community')} /> : null}
      {empty ? <Text style={{ padding: 14, paddingTop: 0, color: C.muted }}>{tr('Hər şey sakitdir 🌿')}</Text> : null}
      <View style={{ height: 6 }} />
    </View>
  );
}

function Head({ t }: { t: string }) {
  return <Text style={{ paddingHorizontal: 14, paddingTop: 10, paddingBottom: 2, fontSize: 11.5, fontWeight: '900', color: C.muted, textTransform: 'uppercase', letterSpacing: 0.4 }}>{t}</Text>;
}

function Line({ title, sub, dot, icon, onPress }: { title: string; sub?: string; dot?: string; icon?: ComponentProps<typeof Ionicons>['name']; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 9 }, pressed && { backgroundColor: '#F7F5EF' }]}>
      {dot ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot, marginHorizontal: 4 }} /> : <Ionicons name={icon || 'ellipse-outline'} size={18} color={C.teal} />}
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '800', color: C.ink, fontSize: 14 }} numberOfLines={2}>{title}</Text>
        {sub ? <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <Ionicons name="chevron-forward" size={15} color="#B9C2C1" />
    </Pressable>
  );
}
