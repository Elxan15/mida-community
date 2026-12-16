import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { Btn, Card, Field, Note, Row, Screen, Title, Toggle, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';

type Cfg = Record<string, boolean | number | string>;
type Log = { id: number; rule: string; ref: string | null; note: string | null; created_at: string };

type Item =
  | { key: string; type: 'bool'; label: string; sub: string }
  | { key: string; type: 'num'; label: string; sub: string; min: number; max: number; step?: number; unit: string; dep?: string }
  | { key: string; type: 'text'; label: string; sub: string; placeholder?: string; phone?: boolean };

const GROUPS: { title: string; icon: string; items: Item[] }[] = [
  {
    title: tr('Problemlər'), icon: '⚡',
    items: [
      { key: 'incident_auto_activate', type: 'bool', label: tr('Avtomatik təsdiq'), sub: tr('Kifayət qədər sakin eyni problemi bildirəndə admin gözləmədən aktiv olur') },
      { key: 'incident_confirm_threshold', type: 'num', label: tr('Neçə bildirişdə təsdiqlənsin'), sub: tr('1 nəfər — siqnal, bu say — təsdiqli'), min: 2, max: 10, unit: 'nəfər', dep: 'incident_auto_activate' },
      { key: 'incident_mass_threshold', type: 'num', label: tr('Kütləvi hədd'), sub: tr('Bu qədər bildiriş olanda problem "kütləvi" sayılır və ən yuxarıya çıxır'), min: 3, max: 50, unit: 'nəfər' },
      { key: 'incident_mass_notify', type: 'bool', label: tr('Kütləvi olanda bildiriş'), sub: tr('Problem kütləvi olanda həmin bina/ərazi sakinlərinə push gedir') },
      { key: 'incident_cluster', type: 'bool', label: tr('Binalar üzrə birləşmə'), sub: tr('Eyni ərazidə bir neçə binada eyni problem — tək "kütləvi" kart kimi göstərilir') },
      { key: 'incident_cluster_min', type: 'num', label: tr('Neçə binada olsa kütləvi'), sub: tr('Məs.: MİDA 1-də 2 binada su yoxdursa'), min: 2, max: 10, unit: 'bina', dep: 'incident_cluster' },
      { key: 'incident_cluster_notify_area', type: 'bool', label: tr('Ərazi sakinlərinə xəbər'), sub: tr('Kütləvi klaster yarananda bütün ərazi sakinlərinə bildiriş (12 saatda 1 dəfə)'), },
      { key: 'incident_auto_restore', type: 'bool', label: tr('"Gəldi" deyəndə binanı yaşıllaşdır'), sub: tr('Hər bina ayrıca: kifayət qədər qonşu "gəldi" desə və onlar "hələ yox" deyənlərdən çox olsa — bina yaşıl olur') },
      { key: 'incident_restore_min', type: 'num', label: tr('Yaşıl üçün neçə "gəldi" lazımdır'), sub: tr('Bir binada bu qədər sakin "gəldi" desə bina yaşıllaşır'), min: 1, max: 10, unit: 'nəfər', dep: 'incident_auto_restore' },
      { key: 'incident_restore_reporter', type: 'bool', label: tr('Bildirən + 1 qonşu kifayətdir'), sub: tr('Problemi bildirən özü "gəldi" desə və daha 1 qonşu təsdiqləsə — bina yaşıllaşır (yuxarıdakı saydan asılı olmayaraq)') },
      { key: 'incident_resolved_notify', type: 'bool', label: tr('"Gəldi" olanda bildirənlərə xəbər'), sub: tr('Qonşular "gəldi" deyib problem bağlananda "Məndə də" deyən sakinlərə bildiriş gedir') },
      { key: 'incident_restore_solo_min', type: 'num', label: tr('Kiçik bina qaydası'), sub: tr('1 nəfər "gəldi" dedi və bu müddətdə heç kim "hələ yox" demədi — bina yaşıllaşır'), min: 15, max: 240, step: 15, unit: 'dəq', dep: 'incident_auto_restore' },
      { key: 'incident_admin_silence_hours', type: 'num', label: tr('Admin "bərpa olundu" deyəndən sonra'), sub: tr('Sakinlərə "Gəldi?" sualı gedir; bu müddətdə heç kim "yox" deməyən bina avtomatik yaşıl olur'), min: 1, max: 12, step: 1, unit: 'saat', dep: 'incident_auto_restore' },
      { key: 'incident_green_hours', type: 'num', label: tr('Yaşıl bina neçə saat görünsün'), sub: tr('Yaşıllaşan bina kartda bu qədər qalır; bütün binalar yaşıl olanda elan arxivə düşür'), min: 1, max: 24, step: 1, unit: 'saat' },
      { key: 'quiet_from', type: 'num', label: tr('Gecə rejimi başlanğıcı'), sub: tr('Bu saatdan səhərə qədər "Gəldi?" / "Hələ də var?" sualları göndərilmir'), min: 0, max: 23, step: 1, unit: 'saat' },
      { key: 'quiet_to', type: 'num', label: tr('Gecə rejimi sonu'), sub: tr('Gecə saxlanılan suallar bu saatdan sonra göndərilir'), min: 0, max: 23, step: 1, unit: 'saat' },
      { key: 'incident_auto_close', type: 'bool', label: tr('Köhnə problemləri bağla'), sub: tr('Uzun müddət yeni bildiriş gəlməyən aktiv problem bağlanır (admin vaxt yazıbsa toxunulmur)') },
      { key: 'incident_close_hours', type: 'num', label: tr('Problem neçə saat aktiv qalsın'), sub: tr('Son "Məndə də"-dən sonra bu qədər yeni bildiriş gəlməsə problem bağlanıb arxivə düşür'), min: 4, max: 168, step: 4, unit: 'saat', dep: 'incident_auto_close' },
      { key: 'incident_fade_hours', type: 'num', label: tr('Neçə saatdan sonra solsun'), sub: tr('Yeni "Məndə də var" gəlməsə problem solğun görünür, "Hələ də var?" soruşulur'), min: 2, max: 48, step: 1, unit: 'saat' },
      { key: 'incident_merge_dupes', type: 'bool', label: tr('Təkrar problemləri birləşdir'), sub: tr('Eyni binada eyni problem iki dəfə açılıbsa — avtomatik bir problemdə birləşir, səslər itmir') },
      { key: 'incident_still_ask', type: 'bool', label: tr('"Hələ də var?" soruş'), sub: tr('Problem solmağa başlayanda bildirənlərə bir dəfə push: hələ varsa təsdiqləsinlər, gəlibsə "Gəldi" desinlər') },
      { key: 'incident_archive_old', type: 'bool', label: tr('Köhnə problemləri arxivlə'), sub: tr('Arxivdə vaxtı keçən həll olunmuş problemlər avtomatik gizlənir (admin arxivində qalır)') },
      { key: 'incident_archive_days', type: 'num', label: tr('Arxivdə neçə gün görünsün'), sub: tr('Həll olunan problemlər hamıya açıq arxivdə bu qədər gün qalır, sonra gizlənir'), min: 3, max: 365, step: 1, unit: 'gün' },
      { key: 'incident_pending_expire_hours', type: 'num', label: tr('Siqnalın ömrü'), sub: tr('Təsdiq toplamayan tək bildiriş bu müddətdən sonra sönür'), min: 2, max: 72, step: 2, unit: 'saat' },
    ],
  },
  {
    title: tr('Bildirişlər'), icon: '🔔',
    items: [
      { key: 'notif_digest', type: 'bool', label: tr('Gündəlik xülasə və gecə rejimi'), sub: tr('Təcili olmayan bildirişlər (icma, sorğu, aksiya, əmlak elanı) telefona gün ərzində bir dəfə toplu gedir; gecə (sakit saatlarda) yalnız təcili olanlar gəlir. Su/işıq/qaz, mesajlar, sifariş və sorğular həmişə dərhal gedir. Bildirişlər siyahısında hər şey dərhal görünür. Sakin öz ayarlarında söndürə bilər') },
      { key: 'notif_digest_hour', type: 'num', label: tr('Xülasə saatı'), sub: tr('Bakı vaxtı ilə'), min: 8, max: 22, step: 1, unit: 'saat', dep: 'notif_digest' },
      { key: 'req_bq_forward', type: 'bool', label: tr('Cavabsız sorğu «Binamdan soruş»a'), sub: tr('24 saatda təklif gəlməyən usta sorğusu binanın «Binamdan soruş» bölməsinə düşür, qonşulara və sakinə bildiriş gedir') },
      { key: 'req_pro_renudge', type: 'bool', label: tr('Cavabsız sorğu: ustalara təkrar xəbər'), sub: tr('12 saatda təklif gəlməyən sorğu haqqında həmin növdəki ustalara bir dəfə yenə bildiriş gedir (rədd edənlərə getmir)') },
      { key: 'req_admin_alert', type: 'bool', label: tr('Cavabsız sorğu: adminə xəbər'), sub: tr('24 saatda təklif gəlməyən sorğu haqqında adminlərə bir dəfə bildiriş gedir') },
      { key: 'review_nudge', type: 'bool', label: tr('Rəy xatırlatması'), sub: tr('Usta işi bitəndən 1 gün sonra sakinə bir dəfə «Xidmət necə idi?» bildirişi gedir') },
      { key: 'partner_weekly', type: 'bool', label: tr('Partnyora həftəlik nəticə'), sub: tr('Hər bazar ertəsi saat 10:00-da partnyora: neçə sakin baxdı, zəng etdi, yol soruşdu, kart oxundu') },
      { key: 'partner_remind', type: 'bool', label: tr('Partnyor xatırlatmaları'), sub: tr('Paket bitməzdən 7 gün əvvəl partnyora və adminə, 48 saat baxılmayan müraciət üçün adminə xatırlatma') },
    ],
  },
  {
    title: tr('İdarəyə müraciət'), icon: '📨',
    items: [
      { key: 'office_name', type: 'text', label: tr('İdarənin adı'), sub: tr('Sakinlərin «İdarəyə müraciət» düyməsində görünür'), placeholder: 'MİDA idarəsi' },
      { key: 'office_phone', type: 'text', label: tr('İdarənin rəsmi nömrəsi'), sub: tr('Boş qalsa, sakin yalnız hazır mətni paylaşa bilir'), placeholder: '+994 12 000 00 00', phone: true },
    ],
  },
  {
    title: tr('İcma'), icon: '💬',
    items: [
      { key: 'post_approval', type: 'bool', label: tr('Paylaşımlar admin təsdiqi ilə'), sub: tr('Sakinin paylaşımı əvvəlcə "Təsdiq gözləyənlər"ə düşür; dərc edəndə, rədd edəndə və ya siləndə müəllifə səbəbi ilə bildiriş gedir') },
    ],
  },
  {
    title: tr('Etibarlı sakinlər — avtomatik dərc'), icon: '🛡',
    items: [
      { key: 'trusted_auto', type: 'bool', label: tr('Etibarlı sakinlər admin gözləmədən dərc etsin'), sub: tr('Hesabı 30 gündən köhnə, əvvəlki paylaşımları təsdiqlənmiş və son 90 gündə rədd almamış sakin') },
      { key: 'trusted_min', type: 'num', label: tr('Neçə təsdiqlənmiş işi olsun'), sub: tr('Paylaşım, elan, tədbir, heyvan elanı — cəmi'), min: 1, max: 20, unit: 'iş', dep: 'trusted_auto' },
      { key: 'trusted_posts', type: 'bool', label: tr('İcma paylaşımları'), sub: tr('Etibarlı sakinin paylaşımı dərhal dərc olunur') },
      { key: 'trusted_listings', type: 'bool', label: tr('Alqı-satqı elanları'), sub: tr('30 günlük dərc olunur') },
      { key: 'trusted_events', type: 'bool', label: tr('Tədbirlər'), sub: tr('Rəsmi tədbirlər yenə də admin təsdiqi ilə') },
      { key: 'trusted_pets', type: 'bool', label: tr('İtən/tapılan heyvan'), sub: tr('Təcilidir — dərhal bütün kompleksə bildiriş gedir') },
      { key: 'trusted_help', type: 'bool', label: tr('Heyvanlar üçün kömək istəyi'), sub: tr('«Yardım et» bölməsində dərhal görünür') },
    ],
  },
  {
    title: tr('Hesablar'), icon: '🔑',
    items: [
      { key: 'resident_review', type: 'bool', label: tr('Yeni sakinləri admin təsdiqləsin'), sub: tr('Yeni qeydiyyatın sakin kartı və bütün kompleksə problem yazması «Təsdiq gözləyir → Sakin»-dən təsdiqlənənə qədər bağlı olur. Mövcud sakinlərə təsir etmir') },
      { key: 'password_auto', type: 'bool', label: tr('Şifrə bərpası avtomatik'), sub: tr('Sakinin telefonunda tətbiq varsa yeni şifrə ona bildiriş kimi gedir. Adminlərə aid deyil. Hamısı jurnalda görünür') },
    ],
  },
  {
    title: tr('Telefon kitabçası'), icon: '📒',
    items: [
      { key: 'phonebook_auto_merge', type: 'bool', label: tr('Eyni nömrəni birləşdir'), sub: tr('Kitabçada olan və ya yoxlanılan nömrə təkrar təklif olunanda xəta yox — səs kimi əlavə olunur') },
      { key: 'phonebook_auto_approve', type: 'bool', label: tr('Səslə avtomatik əlavə'), sub: tr('Eyni nömrəni bir neçə sakin təklif edəndə admin gözləmədən kitabçaya düşür') },
      { key: 'phonebook_approve_votes', type: 'num', label: tr('Neçə sakin təklif etsin'), sub: tr('Kateqoriyası seçilmiş olmalıdır'), min: 2, max: 10, unit: 'sakin', dep: 'phonebook_auto_approve' },
    ],
  },
  {
    title: tr('Partnyorlar'), icon: '🤝',
    items: [
      { key: 'flash_max_hours', type: 'num', label: tr('Flash təklifin maks. müddəti'), sub: tr('Partnyorun "bu gün xüsusi" təklifi ən çox bu qədər görünür'), min: 2, max: 72, step: 2, unit: 'saat' },
    ],
  },
];

const RULE: Record<string, string> = {
  incident_activate: '⚡ Problem avtomatik təsdiqləndi', incident_mass: '🔴 Problem kütləvi oldu', incident_cluster: '🔴 Binalar üzrə kütləvi',
  incident_restored: '✅ Qonşular həll olunduğunu dedi', incident_merge: '🔗 Təkrar problemlər birləşdirildi', incident_still_ask: '❓ "Hələ də var?" soruşuldu', incident_archive_old: '🗄 Köhnə problemlər arxivləndi', incident_close: '🕒 Köhnə problemlər bağlandı', incident_expire: '💤 Siqnallar söndü', incident_reopen: '🔴 Bina yenidən qırmızı oldu',
  trusted_post: '🛡 Etibarlı sakinin paylaşımı dərc olundu', trusted_listing: '🛡 Etibarlı sakinin elanı dərc olundu', trusted_event: '🛡 Etibarlı sakinin tədbiri yayımlandı',
  trusted_pet: '🛡 Heyvan elanı dərhal yayımlandı', trusted_help: '🛡 Kömək istəyi açıldı',
  phonebook_merge: '📒 Nömrə birləşdirildi', password_auto: '🔑 Şifrə avtomatik göndərildi', phonebook_vote: '👥 Nömrəyə səs əlavə olundu', phonebook_approve: '✅ Nömrə avtomatik əlavə olundu',
};

export default function Automation() {
  const { isAdmin } = useAuth();
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showLog, setShowLog] = useState(false);
  const { data: log, refresh, refreshing } = useLoad(async () => ((await supabase.from('automation_log').select('*').order('created_at', { ascending: false }).limit(40)).data as Log[]) || []);
  // yeni qaydaların susmaya görə dəyərləri (server də eyni cür oxuyur)
  const DEF: Cfg = { trusted_auto: false, trusted_min: 3, trusted_posts: true, trusted_listings: true, trusted_events: true, trusted_pets: true, trusted_help: true };
  useEffect(() => { rpc<Cfg>('auto_cfg').then((c) => setCfg({ ...DEF, ...c })).catch((e) => Alert.alert(tr('Yüklənmədi'), e.message)); }, []);
  if (!isAdmin) return <Screen><Text>{tr('İcazə yoxdur')}</Text></Screen>;

  const set = (k: string, v: boolean | number | string) => { setCfg((c) => ({ ...(c || {}), [k]: v })); setDirty(true); };
  const save = async () => {
    setBusy(true);
    try {
      setCfg(await rpc<Cfg>('admin_set_automation', { p_cfg: cfg }));
      setDirty(false);
      Alert.alert(tr('Yadda saxlandı ✅'), tr('Qaydalar dərhal işə düşdü.'));
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={dirty ? <Btn title={tr('Yadda saxla')} icon="checkmark" loading={busy} onPress={save} /> : undefined}>
      <Stack.Screen options={{ title: tr('Avtomatlaşdırma') }} />
      <AdminTabs group="jurnal" />
      <Note icon="flash-outline">{tr("Tətbiq bu qaydalarla özü qərar verir. İstənilən qaydanı söndürə bilərsiniz — onda həmin iş yenə admin təsdiqinə düşür. Edilən hər avtomatik addım aşağıdakı jurnalda görünür.")}</Note>
      {!cfg ? <Text style={s.muted}>{tr('Yüklənir…')}</Text> : GROUPS.map((g) => (
        <View key={g.title} style={{ gap: 8 }}>
          <Title>{g.icon} {g.title}</Title>
          <Card style={{ gap: 4 }}>
            {g.items.map((it) => {
              if (it.type === 'bool') return <Toggle key={it.key} label={it.label} sub={it.sub} value={!!cfg[it.key]} onChange={(v) => set(it.key, v)} />;
              if (it.type === 'text') return (
                <View key={it.key} style={{ paddingVertical: 6, gap: 2 }}>
                  <Field label={it.label} hint={it.sub} value={String(cfg[it.key] ?? '')} onChangeText={(v) => set(it.key, v)} placeholder={it.placeholder} keyboardType={it.phone ? 'phone-pad' : 'default'} />
                </View>
              );
              const off = it.dep ? !cfg[it.dep] : false;
              const v = Number(cfg[it.key] || it.min);
              const step = it.step || 1;
              return (
                <View key={it.key} style={{ paddingVertical: 8, gap: 6, opacity: off ? 0.4 : 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{it.label}</Text>
                  <Text style={s.muted}>{it.sub}</Text>
                  <Row style={{ gap: 10 }}>
                    <Stepper label="−" disabled={off || v <= it.min} onPress={() => set(it.key, Math.max(it.min, v - step))} />
                    <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink, minWidth: 90, textAlign: 'center' }}>{v} {it.unit}</Text>
                    <Stepper label="+" disabled={off || v >= it.max} onPress={() => set(it.key, Math.min(it.max, v + step))} />
                  </Row>
                </View>
              );
            })}
          </Card>
        </View>
      ))}
      <Pressable onPress={() => setShowLog(!showLog)} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 6 }} accessibilityRole="button">
        <Title>{tr('Son avtomatik əməliyyatlar')} {log?.length ? `(${log.length})` : ''}</Title>
        <Text style={{ color: C.teal, fontWeight: '800' }}>{showLog ? tr('Gizlət') : tr('Göstər')}</Text>
      </Pressable>
      {showLog ? <Card style={{ gap: 6 }}>
        {(log || []).map((l) => (
          <View key={l.id} style={{ gap: 1 }}>
            <Text style={{ fontWeight: '700', color: C.ink }}>{RULE[l.rule] || l.rule}</Text>
            <Text style={s.muted}>{l.note ? `${l.note} · ` : ''}{ago(l.created_at)}</Text>
          </View>
        ))}
        {log && !log.length ? <Text style={s.muted}>{tr('Hələ avtomatik əməliyyat olmayıb')}</Text> : null}
      </Card> : null}
    </Screen>
  );
}

function Stepper({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => ({ width: 48, height: 44, borderRadius: 12, backgroundColor: disabled ? C.line : C.tealSoft, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Text style={{ fontSize: 24, fontWeight: '900', color: C.teal }}>{label}</Text>
    </Pressable>
  );
}
