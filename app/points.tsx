import { Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Empty, Note, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { LEVELS, levelOf, type Trust } from '@/lib/trust';

type Log = { id: number; delta: number; reason: string; created_at: string };

/** Bonuslarım: səviyyə (Etibarlı qonşu), imkanlar, sorğu aç, tarixçə */
export default function Points() {
  const { profile, refresh } = useAuth();
  const { data: t } = useLoad(() => rpc<Trust>('my_trust').catch(() => null), [profile?.points]);
  const { data } = useLoad(async () => {
    refresh();
    const { data } = await supabase.from('points_log').select('*').eq('user_id', profile?.id || '').order('created_at', { ascending: false }).limit(100);
    return (data as Log[]) || [];
  });
  const pts = profile?.points || 0;
  const lv = levelOf(t?.level);
  const nextLv = t && t.level < 3 ? LEVELS[t.level + 1] : null;
  const pct = t && t.next ? Math.min(1, (t.earned - t.prev) / Math.max(1, t.next - t.prev)) : 1;
  const perks: { lv: number; text: string }[] = t ? [
    { lv: t.cfg.post_min, text: tr('İcmada yazdıqlarınız təsdiq gözləmədən dərhal çıxır') },
    { lv: t.cfg.poll_min, text: `${tr('Öz sorğunuzu açırsınız')} (${t.cfg.poll_cost} ${tr('bonus')})` },
    { lv: t.cfg.event_min, text: tr('Təklif etdiyiniz tədbir təsdiq gözləmədən yayımlanır') },
    { lv: 1, text: tr('Profilinizdə səviyyə nişanı görünür') },
  ].sort((a, b) => a.lv - b.lv) : [];

  return (
    <Screen>
      <Stack.Screen options={{ title: tr('Bonuslarım') }} />
      <View style={{ backgroundColor: lv.color, borderRadius: 24, padding: 18, gap: 8 }}>
        <Row>
          <Text style={{ fontSize: 34 }}>{lv.emoji}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,.85)', fontWeight: '800', fontSize: 12 }}>{tr('SƏVİYYƏNİZ')}</Text>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 21 }}>{tr(lv.name)}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>{pts}</Text>
            <Text style={{ color: 'rgba(255,255,255,.85)', fontSize: 12 }}>{tr('bonus')}</Text>
          </View>
        </Row>
        {nextLv && t?.next ? (
          <>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,.25)', overflow: 'hidden' }}>
              <View style={{ width: `${Math.round(pct * 100)}%`, height: '100%', backgroundColor: '#fff', borderRadius: 4 }} />
            </View>
            <Text style={{ color: 'rgba(255,255,255,.92)', fontSize: 12.5 }}>{nextLv.emoji} {tr(nextLv.name)}: {Math.max(0, t.next - t.earned)} {tr('bonus da qazanın')}</Text>
          </>
        ) : <Text style={{ color: 'rgba(255,255,255,.92)', fontSize: 12.5 }}>{tr('Ən yüksək səviyyədəsiniz 🎉')}</Text>}
      </View>

      {t ? (
        <Card>
          <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>🔓 {tr('Səviyyə imkanları')}</Text>
          {perks.map((p) => {
            const on = t.level >= p.lv;
            return (
              <Row key={p.text}>
                <Ionicons name={on ? 'checkmark-circle' : 'lock-closed'} size={18} color={on ? C.green : C.muted} />
                <Text style={{ flex: 1, color: on ? C.ink : C.muted }}>{p.text}</Text>
                {!on ? <Text style={{ fontSize: 11.5, fontWeight: '800', color: levelOf(p.lv).color }}>{levelOf(p.lv).emoji} {tr(levelOf(p.lv).name)}</Text> : null}
              </Row>
            );
          })}
          <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Səviyyə qazandığınız ümumi bonusla hesablanır — bonusu xərcləmək səviyyəni azaltmır.')}</Text>
        </Card>
      ) : null}

      <Pressable onPress={() => router.push('/poll/new')} style={({ pressed }) => [{ backgroundColor: '#fff', borderRadius: 18, borderWidth: 1, borderColor: C.line, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
        <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: C.purpleSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="stats-chart" size={22} color={C.purple} /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{tr('Sorğu aç')}</Text>
          <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr('Binanızdan və ya bütün kompleksdən fikir soruşun')}{t ? ` · ${t.cfg.poll_cost} ${tr('bonus')}` : ''}</Text>
        </View>
        {t && !t.can_poll ? <Ionicons name="lock-closed" size={18} color={C.muted} /> : <Ionicons name="chevron-forward" size={18} color={C.muted} />}
      </Pressable>

      <Note icon="gift-outline">
        {tr('Bonus necə qazanılır: təsdiqlənən problem bildirmək, qonşuya kömək etmək, xidmət alıb rəy yazmaq, itən heyvanı tapmağa kömək etmək, məsləhətinizin «kömək etdi» seçilməsi, partnyorlarda alış-veriş. Sakin kartı ilə bonus qəbul edən partnyorlarda da xərcləmək olar.')}
      </Note>
      {(data || []).map((l) => (
        <Row key={l.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{l.reason}</Text>
            <Text style={s.muted}>{ago(l.created_at)}</Text>
          </View>
          <Text style={{ fontWeight: '900', color: l.delta > 0 ? C.green : C.red, fontSize: 16 }}>{l.delta > 0 ? '+' : ''}{l.delta}</Text>
        </Row>
      ))}
      {data && !data.length ? <Empty icon="gift-outline" text={tr('Hələ bonus yoxdur')} /> : null}
      <Btn title={tr('Sakin kartı')} icon="qr-code" kind="ghost" onPress={() => router.push('/card')} />
    </Screen>
  );
}
