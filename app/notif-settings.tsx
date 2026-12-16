import { useEffect, useState } from 'react';
import { Alert, Linking, Pressable, Switch, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Note, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { registerPush } from '@/lib/push';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { pad2 } from '@/components/TimePick';
import { logQuiet } from '@/lib/errors';

type Kind = { key: string; e: string; label: string; sub: string };
const GROUPS: { title: string; items: Kind[] }[] = [
  { title: 'BİNAM VƏ MƏN', items: [
    { key: 'problem', e: '⚠️', label: 'Problemlər', sub: 'Su, işıq, qaz kəsintiləri və şikayətlər' },
    { key: 'building', e: '🏢', label: 'Binamdakı suallar', sub: '«Su gəlir?» kimi qonşu sualları' },
    { key: 'reminder', e: '⏰', label: 'Xatırlatmalarım', sub: 'Öz xatırlatmalarınız, «su gələndə», izlədiyiniz problemlər' },
    { key: 'message', e: '💬', label: 'Mesajlar', sub: 'Yeni şəxsi mesajlar və sizi @ ilə çağıranda' },
    { key: 'hall', e: '🏘', label: 'İcma müzakirəsi', sub: 'Yeni mesajlar — 15 dəqiqədə ən çox bir dəfə' },
    { key: 'pets', e: '🐾', label: 'Balaca sakinlər', sub: 'Heyvanınızın xatırlatmaları, itən heyvan' },
  ] },
  { title: 'İCMA', items: [
    { key: 'elan', e: '📢', label: 'Elanlar', sub: 'Rəhbərlik və admin elanları' },
    { key: 'community', e: '🤝', label: 'İcma', sub: 'Fikirlər, köməklər, itmiş-tapılmış' },
    { key: 'poll', e: '🗳', label: 'Sorğular', sub: 'Yeni sorğu açılanda' },
    { key: 'service', e: '🛠', label: 'Xidmətlər', sub: 'Sifariş, təklif, vaxt dəyişikliyi' },
  ] },
  { title: 'TƏKLİFLƏR', items: [
    { key: 'estate', e: '🏠', label: 'Əmlak və avto elanları', sub: 'Yeni mənzil, kirayə, avtomobil' },
    { key: 'partner', e: '🎁', label: 'Partnyor aksiyaları', sub: 'Endirim və təkliflər' },
  ] },
];
const QUIET = [21, 22, 23, 0];
const WAKE = [6, 7, 8, 9];

/** Bildiriş ayarları: hansı mövzu gəlsin, səsli/səssiz, sakit saatlar, test bildirişi */
export default function NotifSettings() {
  const { profile, refresh } = useAuth();
  const { welcome } = useLocalSearchParams<{ welcome?: string }>();
  const [prefs, setPrefs] = useState<Record<string, unknown>>(profile?.notif_prefs || {});
  const [perm, setPerm] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  useEffect(() => { Notifications.getPermissionsAsync().then((p) => setPerm(p.status)).catch(logQuiet); }, []);
  // gündəlik xülasə — admin Avtomatlaşdırmada açanda görünür
  const [dg, setDg] = useState<{ on: boolean; hour: number; from: number; to: number } | null>(null);
  useEffect(() => {
    rpc<Record<string, unknown>>('auto_cfg')
      .then((c) => setDg({ on: c?.notif_digest === true, hour: Number(c?.notif_digest_hour) || 19, from: Number(c?.quiet_from ?? 23), to: Number(c?.quiet_to ?? 8) }))
      .catch(logQuiet);
  }, []);

  const save = async (next: Record<string, unknown>) => {
    setPrefs(next);
    const { error } = await supabase.from('profiles').update({ notif_prefs: next }).eq('id', profile!.id);
    if (error) Alert.alert(tr('Yadda saxlanmadı'), error.message);
    else refresh();
  };
  const set = (k: string, v: unknown) => { Haptics.selectionAsync().catch(logQuiet); save({ ...prefs, [k]: v }); };
  const on = (k: string) => prefs[k] !== false;
  const silent = (k: string) => prefs[`${k}:silent`] === true;
  const quiet = prefs.quiet === true;
  const qf = typeof prefs.quiet_from === 'number' ? (prefs.quiet_from as number) : 23;
  const qt = typeof prefs.quiet_to === 'number' ? (prefs.quiet_to as number) : 8;

  const test = async () => {
    setTesting(true);
    try {
      if (profile) await registerPush(profile.id);
      const r = await rpc<{ devices: number; again: boolean } | number>('notif_test');
      const n = typeof r === 'number' ? r : r.devices;
      const again = typeof r === 'object' && r.again;
      Alert.alert(
        again ? '' + tr('Bayaq göndərildi') : n ? '' + tr('Göndərildi') : tr('Telefon qeydiyyatda deyil'),
        n ? `${again ? tr('Test bildirişi bir neçə saniyə əvvəl göndərilib.') : tr('Bir neçə saniyəyə bildiriş gəlməlidir.')} ${tr('Qeydiyyatlı cihaz')}: ${n}.\n\n${tr('Gəlmirsə: telefonun Ayarlar → MİDA → Bildirişlər bölməsində icazəni və «Nişan (rəqəm)» seçimini açın, «Diqqət / Fokus» rejimini yoxlayın.')}`
          : tr('Bildirişlərə icazə verin və tətbiqi yenidən açın.'));
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setTesting(false); }
  };

  return (
    <Screen footer={welcome ? <Btn title={tr('Hazırdır, davam et')} icon="checkmark" onPress={() => router.replace('/(tabs)')} /> : undefined}>
      <Stack.Screen options={{ title: tr('Bildiriş ayarları') }} />
      {welcome ? (
        <Card>
          <Text style={[s.h1, { fontSize: 20 }]}>{tr('Hansı bildirişlər gəlsin?')}</Text>
          <Text style={s.muted}>{tr('Lazım olmayanları indi söndürün — sonra Profil → Bildiriş ayarlarından dəyişə bilərsiniz.')}</Text>
        </Card>
      ) : null}

      {perm && perm !== 'granted' ? (
        <Pressable onPress={() => Linking.openSettings()} style={{ backgroundColor: C.redSoft, borderRadius: 16, padding: 14, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Ionicons name="notifications-off" size={22} color={C.red} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '900', color: C.red }}>{tr('Telefonda bildirişlər bağlıdır')}</Text>
            <Text style={{ color: C.ink2, fontSize: 13 }}>{tr('Ayarlara keçib MİDA üçün icazə verin — yoxsa heç nə gəlməyəcək.')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={C.red} />
        </Pressable>
      ) : null}

      <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Mövzunu söndürün və ya 🔔/🔕 ilə səsli-səssiz seçin. Səssiz bildiriş yenə gəlir, sadəcə səs çıxarmır.')}</Text>

      {GROUPS.map((g) => (
        <View key={g.title} style={{ gap: 6 }}>
          <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{tr(g.title)}</Text>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            {g.items.map((k, i) => (
              <View key={k.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: '#F1EFE8', opacity: on(k.key) ? 1 : 0.55 }}>
                <Text style={{ fontSize: 20, width: 26, textAlign: 'center' }}>{k.e}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{tr(k.label)}</Text>
                  <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={2}>{tr(k.sub)}</Text>
                </View>
                {on(k.key) ? (
                  <Pressable onPress={() => set(`${k.key}:silent`, !silent(k.key))} hitSlop={8} accessibilityLabel={silent(k.key) ? tr('Səssiz') : tr('Səsli')}
                    style={{ width: 36, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: silent(k.key) ? '#F1EFE8' : C.tealSoft }}>
                    <Ionicons name={silent(k.key) ? 'notifications-off-outline' : 'volume-high-outline'} size={17} color={silent(k.key) ? C.muted : C.teal} />
                  </Pressable>
                ) : null}
                <Switch value={on(k.key)} onValueChange={(v) => set(k.key, v)} trackColor={{ true: C.teal }} />
              </View>
            ))}
          </Card>
        </View>
      ))}

      {dg?.on ? (
        <>
          <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{tr('XÜLASƏ VƏ GECƏ REJİMİ')}</Text>
          <Card style={{ gap: 0, paddingVertical: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
              <Text style={{ fontSize: 20, width: 26, textAlign: 'center' }}>🗞</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Gündəlik xülasə')}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{`${tr('İcma, sorğu, aksiya və elan bildirişləri gündə bir dəfə toplu gəlir')} (${pad2(dg.hour)}:00)`}</Text>
              </View>
              <Switch value={prefs.digest !== false} onValueChange={(v) => set('digest', v)} trackColor={{ true: C.teal }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: 1, borderColor: '#F1EFE8' }}>
              <Text style={{ fontSize: 20, width: 26, textAlign: 'center' }}>🌙</Text>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', color: C.ink }}>{`${tr('Gecə yalnız təcili')} (${pad2(dg.from)}:00–${pad2(dg.to)}:00)`}</Text>
                <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Qalanları səhər gəlir')}</Text>
              </View>
              <Switch value={prefs.night !== false} onValueChange={(v) => set('night', v)} trackColor={{ true: C.teal }} />
            </View>
          </Card>
          <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Su, işıq, qaz kəsintisi, şəxsi mesajlar, öz sifariş və sorğularınız həmişə dərhal gəlir. Bildirişlər siyahısında hər şey dərhal görünür.')}</Text>
        </>
      ) : null}

      <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{tr('SAKİT SAATLAR')}</Text>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Ionicons name="moon" size={20} color={C.teal} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{tr('Gecə səssiz')}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{quiet ? `${pad2(qf)}:00 – ${pad2(qt)}:00 ${tr('arası bildirişlər səssiz gəlir')}` : tr('Bildirişlər gəlir, amma səs çıxarmır')}</Text>
          </View>
          <Switch value={quiet} onValueChange={(v) => save({ ...prefs, quiet: v, quiet_from: qf, quiet_to: qt })} trackColor={{ true: C.teal }} />
        </View>
        {quiet ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ width: 70, color: C.ink2, fontWeight: '700' }}>{tr('Başlayır')}</Text>
              {QUIET.map((h) => <HourChip key={h} h={h} on={qf === h} onPress={() => set('quiet_from', h)} />)}
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text style={{ width: 70, color: C.ink2, fontWeight: '700' }}>{tr('Bitir')}</Text>
              {WAKE.map((h) => <HourChip key={h} h={h} on={qt === h} onPress={() => set('quiet_to', h)} />)}
            </View>
          </View>
        ) : null}
      </Card>

      <Btn title={tr('Test bildirişi göndər')} icon="paper-plane-outline" kind="soft" loading={testing} onPress={test} />
      <Btn title={tr('Xatırlatmalarım')} icon="alarm-outline" kind="ghost" onPress={() => router.push('/reminders')} />
      <Note icon="information-circle-outline">{tr('Bonus, əlaqə istəkləri və hesabınızla bağlı vacib bildirişlər həmişə gəlir.')}</Note>
    </Screen>
  );
}

function HourChip({ h, on, onPress }: { h: number; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ flex: 1, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.teal : '#F1EFE8' }}>
      <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink2, fontSize: 13 }}>{pad2(h)}:00</Text>
    </Pressable>
  );
}
