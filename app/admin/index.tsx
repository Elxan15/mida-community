import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, ListRow, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type Counts = { pros: number; partners: number; phones: number; claims: number; reports: number; incidents: number; requests: number; auto_today?: number; events?: number; complaints?: number; auto_blocked?: number; pet_alerts?: number };
type Item = [IonName, string, string, string, number?];

export default function AdminHome() {
  const { isAdmin, isSuper } = useAuth();
  const L = useLayout();
  const [q, setQ] = useState('');
  const { data: st, refresh, refreshing } = useLoad(() => rpc<Record<string, number>>('admin_stats'));
  const { data: c } = useLoad(() => rpc<Counts>('admin_counts').catch(() => null));
  const { data: v17 } = useLoad(() => rpc<{ listings: number; places: number }>('admin_pending_v17').catch(() => null));
  const { data: postsN } = useLoad(async () => (await supabase.from('posts').select('id', { count: 'exact', head: true }).eq('status', 'pending')).count || 0);
  if (!isAdmin) return <Screen><Text>{tr('İcazə yoxdur')}</Text></Screen>;
  const t = L.tile(L.isTablet ? 150 : 100);
  const stats: [string, number | undefined, string][] = [
    ['İstifadəçi', st?.users, `+${st?.users_week ?? 0} bu həftə`],
    ['Xidmət göstərən', st?.pros, `${c?.pros ?? st?.pros_pending ?? 0} gözləyir`],
    ['Aktiv problem', st?.incidents_active, `${st?.incidents_pending ?? 0} təsdiq gözləyir`],
    ['Aktiv sifariş', c?.requests ?? st?.requests_open, `${st?.requests_done ?? 0} tamamlanıb`],
    ['Kart oxutma', st?.scans_today, `bu ay ${st?.scans_month ?? 0}`],
    ['Bonus cəmi', st?.points_total, 'bütün sakinlər'],
  ];
  const sections: [string, Item[]][] = [
    ['İdarə', [
      ['analytics', 'Statistika', 'Bu gün neçə nəfər açıb, neçə dəfə, təkrar gələnlər, bölmələr, bildirişlər', '/admin/usage'],
      ['bug', 'Tətbiq xətaları', 'Çökmələr və açılmayan ekranlar — avtomatik', '/admin/errors'],
      ['game-controller', 'Tanışlıq turu', 'Yeni sakinlərə interaktiv tur: önizlə, söndür/yandır, köhnələrə göndər', '/admin/tour'],
      ['chatbubbles', 'İcma müzakirəsi', 'Aç/bağla, link qadağası, söz növbəsi, açar sözlər, şikayətlər, susdurulanlar, mövzu statistikası', '/admin/hall'],
      ['options', 'İdarə mərkəzi', 'Hər bölməni aç / yalnız admin / bağla: sifariş, əmlak, avto, xidmət, icma, yolüstü…', '/admin/modules'],
    ]],
    ['Gözləyən işlər', [
      ['checkmark-done', 'Təsdiq gözləyənlər', 'Paylaşım, elan, usta, tədbir, kitabça uyğunluğu, problem, obyekt, şifrə', '/admin/approvals', (c?.events || 0) + (c?.pet_alerts || 0) + (postsN || 0) + (v17?.listings || 0) + (v17?.places || 0) + (c?.pros ?? st?.pros_pending ?? 0) + (c?.incidents ?? st?.incidents_pending ?? 0) + (st?.password_requests || 0) + (c?.partners || 0) + (c?.phones || 0) + (c?.claims || 0)],
      ['logo-android', 'Android testerlər', 'Saytdan gələn Gmail-lər: kopyala, Play Console-a əlavə et; qeydiyyatı aç/bağla', '/admin/testers'],
      ['ribbon', 'Partnyorluq müraciətləri', 'Yeni, baxılır, məlumat istənib', '/admin/partners', c?.partners],
      ['call', 'Kitabça təklifləri', 'Yeni nömrə, kateqoriya, sahiblik', '/admin/phonebook', (c?.phones || 0) + (c?.claims || 0)],
      ['flag', 'Şikayətlər və tarixçə', 'Mesaj şikayətləri, admin əməliyyatları', '/admin/moderation', c?.reports],
      ['pulse', 'Kim nə etdi', 'Bütün fəaliyyət: bildirdi, soruşdu, yazdı, göndərdi', '/admin/activity'],
      ['archive', 'Problem arxivi', 'Silinən problemlər — geri qaytar', '/admin/archive'],
      ...(isSuper ? [['time', 'Adminlərin jurnalı', 'Kim nə etdi, nə sildi — geri qaytar', '/admin/journal'] as Item] : []),
    ]],
    ['İstifadəçilər və əlaqə', [
      ['people', 'İstifadəçilər', 'Mavi tik, şifrə sıfırla, blokla, rol ver', '/admin/users'],
      ['ribbon', 'Titullar və bonus', 'Titul hədləri, ən çox bonus qazananlar', '/admin/trust'],
      ['storefront', 'Bonus dükanı', 'Qiymətlər, aç/bağla, son alışlar', '/admin/shop'],
      ['warning', 'Xidmət göstərənə şikayətlər', 'Sakin şikayətləri, avtomatik bloklananlar, hədd', '/admin/complaints', (c?.complaints || 0) + (c?.auto_blocked || 0)],
      ['paper-plane', 'Bildiriş göndər', 'Hamıya, əraziyə, binaya, xidmət göstərənlərə', '/admin/push'],
      ['megaphone', 'Elan yaz', 'Push ilə birlikdə', '/admin/announce'],
      ['balloon', 'Tədbir və əyləncə', 'Təqvim, rəsmi tədbir yarat, təkliflər', '/events'],
      ['paw', 'Balaca sakinlər', 'Heyvan qalereyası, itən/tapılan elanları', '/pets'],
      ['stats-chart', 'Sorğular', 'Sakinlərdən səs topla', '/admin/polls'],
    ]],
    ['Xəritə və obyektlər', [
      ['map', 'Ərazilər (tablar)', 'MİDA 1, MİDA 2, Kristal...', '/admin/areas'],
      ['business', 'Binalar', 'Ad, nömrə, giriş, mərtəbə, xəritədə yeri', '/admin/buildings'],
      ['globe', 'Komplekslər', 'MİDA Yasamal, MİDA Hövsan...', '/admin/complexes'],
      ['storefront', 'Obyektlər', 'Endirim, sahib, seçilmiş status', '/admin/places'],
      ['ribbon-outline', 'İcma partnyorları', 'Dayandır, bərpa et, müddət, paketlər', '/admin/partners'],
    ]],
    ['Məzmun və ayarlar', [
      ['pricetags', 'Kateqoriyalar', 'Xidmət, obyekt, kitabça — sıra və görünmə', '/admin/categories'],
      ['book', 'Telefon kitabçası', 'Nömrələr, xidmətə bağlama', '/admin/phonebook'],
      ['home', 'Əmlak elanları', 'Bütün elanlar, əlavə et', '/emlak'],
      ['business', 'Əmlak idarəsi', 'Sakinlərə aç/bağla, əmlakçı partnyorlar, limit', '/admin/estate'],
      ['bag-handle', 'Onlayn sifariş', 'Hamısında aç/bağla, səs, çatdırılma, partnyor açarları, gecikən sifarişlər', '/admin/orders'],
      ['analytics', 'Hesabatlar', 'QR istifadəsi, bonuslar, reytinq', '/admin/reports'],
      ['images', 'Fayl yaddaşı', 'İstifadəsiz şəkilləri təmizlə', '/admin/storage'],
      ['sparkles', 'MİDA Asistan', 'Köməkçi, bilik bazası, gecə növbətçisi, moderator', '/admin/ai'],
      ['flash', 'Avtomatlaşdırma', 'Avtomatik qərarlar — aç/bağla, hədlər, jurnal', '/admin/automation', c?.auto_today],
      ['settings', 'Parametrlər', 'Əlaqə nömrəsi, paylaşma mətni', '/admin/settings'],
    ]],
  ];
  const term = q.trim().toLocaleLowerCase('az');
  const filtered = sections
    .map(([h, items]) => [h, items.filter(([, title, sub]) => !term || `${title} ${sub}`.toLocaleLowerCase('az').includes(term))] as [string, Item[]])
    .filter(([, items]) => items.length);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Admin paneli') }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {stats.map(([k, v, sub]) => (
          <Card key={k} style={{ width: t.w, gap: 2 }}>
            <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{v ?? '—'}</Text>
            <Text style={{ fontWeight: '800', color: C.ink2 }} numberOfLines={1}>{k}</Text>
            <Text style={s.muted} numberOfLines={1}>{sub}</Text>
          </Card>
        ))}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Bölmə axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
      </View>
      {filtered.map(([h, items]) => (
        <View key={h} style={{ gap: 8 }}>
          <Title>{h}</Title>
          <Card style={{ gap: 0 }}>
            {items.map(([icon, title, sub, to, badge]) => (
              <ListRow key={to + title} icon={icon} title={title} sub={sub} badge={badge || undefined} onPress={() => router.push(to as never)} />
            ))}
          </Card>
        </View>
      ))}
      <Row><Text style={s.muted}>{tr('Admin hər problemi, yazını, şərhi, elanı redaktə edə və silə bilər — həmin səhifədə admin düymələri görünür. Vacib əməliyyatlar tarixçədə qeyd olunur.')}</Text></Row>
    </Screen>
  );
}
