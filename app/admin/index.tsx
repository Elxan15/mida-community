import { Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Card, ListRow, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';

export default function AdminHome() {
  const { isAdmin } = useAuth();
  const L = useLayout();
  const { data: st, refresh, refreshing } = useLoad(() => rpc<Record<string, number>>('admin_stats'));
  const { data: po } = useLoad(() => rpc<{ pending: number }>('admin_partner_overview').catch(() => ({ pending: 0 })));
  const pendingPartners = po?.pending || 0;
  if (!isAdmin) return <Screen><Text>İcazə yoxdur</Text></Screen>;
  const t = L.tile(L.isTablet ? 150 : 100);
  const stats: [string, number | undefined, string][] = [
    ['İstifadəçi', st?.users, `+${st?.users_week ?? 0} bu həftə`],
    ['Usta', st?.pros, `${st?.pros_pending ?? 0} gözləyir`],
    ['Aktiv problem', st?.incidents_active, `${st?.incidents_pending ?? 0} təsdiq gözləyir`],
    ['Açıq sorğu', st?.requests_open, `${st?.requests_done ?? 0} tamamlanıb`],
    ['Kart oxutma', st?.scans_today, `bu ay ${st?.scans_month ?? 0}`],
    ['Bonus cəmi', st?.points_total, 'bütün sakinlər'],
  ];
  const menu: [IonName, string, string, string, number?][] = [
    ['checkmark-done', 'Təsdiq gözləyənlər', 'Ustalar, problemlər, şifrə sorğuları', '/admin/approvals', (st?.pros_pending || 0) + (st?.incidents_pending || 0) + (st?.password_requests || 0)],
    ['people', 'İstifadəçilər', 'Şifrə sıfırla, blokla, rol ver', '/admin/users'],
    ['paper-plane', 'Bildiriş göndər', 'Hamıya, əraziyə, binaya, ustalara', '/admin/push'],
    ['megaphone', 'Elan yaz', 'Push ilə birlikdə', '/admin/announce'],
    ['stats-chart', 'Sorğular', 'Sakinlərdən səs topla', '/admin/polls'],
    ['map', 'Ərazilər (tablar)', 'MİDA 1, MİDA 2, Kristal...', '/admin/areas'],
    ['business', 'Binalar', 'Ad, nömrə, forma, xəritədə yeri', '/admin/buildings'],
    ['globe', 'Komplekslər', 'MİDA Yasamal, MİDA Hövsan...', '/admin/complexes'],
    ['ribbon', 'İcma partnyorları', 'Müraciətlər, paketlər, statistika', '/admin/partners', pendingPartners],
    ['storefront', 'Obyektlər', 'Endirim, sahib, seçilmiş status', '/admin/places'],
    ['pricetags', 'Kateqoriyalar', 'Xidmət, obyekt, kitabça', '/admin/categories'],
    ['call', 'Telefon kitabçası', 'Nömrələri idarə et', '/admin/phonebook'],
    ['home', 'Əmlak elanları', 'Yalnız admin verir', '/emlak'],
    ['analytics', 'Hesabatlar', 'QR istifadəsi, bonuslar, reytinq', '/admin/reports'],
    ['images', 'Fayl yaddaşı', 'İstifadəsiz şəkilləri təmizlə', '/admin/storage'],
    ['settings', 'Parametrlər', 'Əlaqə nömrəsi, paylaşma mətni', '/admin/settings'],
  ];
  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: 'Admin paneli' }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {stats.map(([k, v, sub]) => (
          <Card key={k} style={{ width: t.w, gap: 2 }}>
            <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{v ?? '—'}</Text>
            <Text style={{ fontWeight: '800', color: C.ink2 }}>{k}</Text>
            <Text style={s.muted}>{sub}</Text>
          </Card>
        ))}
      </View>
      <Title>İdarəetmə</Title>
      <Card style={{ gap: 0 }}>
        {menu.map(([icon, title, sub, to, badge]) => (
          <ListRow key={to} icon={icon} title={title} sub={sub} badge={badge} onPress={() => router.push(to as never)} />
        ))}
      </Card>
      <Row><Text style={s.muted}>Admin hər problemi, yazını, şərhi, elanı redaktə edə və silə bilər — həmin səhifədə admin düymələri görünür.</Text></Row>
    </Screen>
  );
}
