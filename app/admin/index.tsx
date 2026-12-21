import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, ListRow, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useLayout } from '@/lib/layout';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';
import { AdminMfaGate } from '@/components/AdminMfa';

type Counts = { pros: number; partners: number; phones: number; claims: number; reports: number; incidents: number; requests: number; auto_today?: number; events?: number; complaints?: number; auto_blocked?: number; pet_alerts?: number };
type Item = [IonName, string, string, string, number?];
type Health = { dau: number; wau: number; mau: number; ret7: number | null; new7: number; errors24: number; fatal24: number; ai_open: number; req_stale: number; devices: number };

export default function AdminHome() {
  return <AdminMfaGate><AdminHomeInner /></AdminMfaGate>;
}

function AdminHomeInner() {
  const { isAdmin, isSuper } = useAuth();
  const L = useLayout();
  const [q, setQ] = useState('');
  const { data: st, refresh, refreshing } = useLoad(() => rpc<Record<string, number>>('admin_stats'));
  const { data: c } = useLoad(() => rpc<Counts>('admin_counts').catch(logQuiet));
  const { data: h } = useLoad(() => rpc<Health>('admin_health').catch(logQuiet));
  const { data: v17 } = useLoad(() => rpc<{ listings: number; places: number }>('admin_pending_v17').catch(logQuiet));
  const { data: testersN } = useLoad(async () => ((await rpc<{ added_at: string | null }[]>('admin_android_testers').catch(() => [])) || []).filter((x) => !x.added_at).length);
  const { data: postsN } = useLoad(async () => (await supabase.from('posts').select('id', { count: 'exact', head: true }).eq('status', 'pending')).count || 0);
  const geo = useGeo();
  const noLoc = geo.buildings.filter((b) => b.center_lat == null && !b.polygon?.length).length;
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
      ['calendar', 'Bu həftə', 'Aktiv sakinlər, cavabsız usta sorğuları və asistan sualları, partnyor müraciətləri, yeni problemlər — bir ekranda', '/admin/week'],
      ['analytics', 'Statistika', 'Bu həftə · gündəlik istifadə · hesabatlar · tətbiq xətaları', '/admin/usage'],
      ['phone-portrait', 'Versiyalar', 'Kim hansı versiyadadır — iPhone və Android, kim yeniləməyib', '/admin/versions'],
      ['shield-checkmark', 'İki addımlı giriş', 'Admin panelinə girişdə autentifikator kodu — şifrə oğurlansa da panel açılmır', '/admin/mfa'],
      ['game-controller', 'Turlar', 'Tam tur və hər imkanın mini turu: önizlə, seçdiyinə göndər, statistika', '/admin/tour'],
      ['chatbubbles', 'İcma müzakirəsi', 'Aç/bağla, link qadağası, söz növbəsi, açar sözlər, şikayətlər, susdurulanlar, mövzu statistikası', '/admin/hall'],
      ['options', 'İdarə mərkəzi', 'Hər bölməni aç / yalnız admin / bağla: sifariş, əmlak, avto, xidmət, icma, yolüstü…', '/admin/modules'],
    ]],
    ['Gözləyən işlər', [
      ['alert-circle', 'Problemlər', 'Kim, necə, nə vaxt göndərib — təsdiqlə, həll et, zəng et, yaz', '/admin/problems', c?.incidents ?? st?.incidents_pending],
      ['checkmark-done', 'Təsdiq gözləyənlər', 'Yeni sakin, paylaşım, elan, usta, tədbir, kitabça uyğunluğu, problem, obyekt, şifrə', '/admin/approvals', (c?.events || 0) + (c?.pet_alerts || 0) + (postsN || 0) + (v17?.listings || 0) + (v17?.places || 0) + (c?.pros ?? st?.pros_pending ?? 0) + (c?.incidents ?? st?.incidents_pending ?? 0) + (st?.password_requests || 0) + (st?.residents_pending || 0) + (c?.partners || 0) + (c?.phones || 0) + (c?.claims || 0)],
      ['logo-android', 'Android testerlər', 'Saytdan gələn Gmail-lər: kopyala, Play Console-a əlavə et; qeydiyyatı aç/bağla', '/admin/testers'],
      ['call', 'Telefon kitabçası', 'Təkliflər, nömrələr · keyfiyyət · kimə zəng edilir', '/admin/phonebook', (c?.phones || 0) + (c?.claims || 0)],
      ['pulse', 'Admin jurnalı', 'Adminlər və sakinlər nə etdi: sifariş, xidmət, problem, şikayət, silinənlər, avtomat — bir yerdə', '/admin/activity', c?.reports],
    ]],
    ['İstifadəçilər və əlaqə', [
      ['people', 'İstifadəçilər', 'Mavi tik, şifrə sıfırla, blokla, rol ver', '/admin/users'],
      ['ribbon', 'Bonus', 'Titullar, ən çox bonus qazananlar · bonus dükanı', '/admin/trust'],
      ['warning', 'Xidmət göstərənə şikayətlər', 'Sakin şikayətləri, avtomatik bloklananlar, hədd', '/admin/complaints', (c?.complaints || 0) + (c?.auto_blocked || 0)],
      ['paper-plane', 'Göndər', 'Bildiriş · elan · imkanı tanıt — hamıya, əraziyə, binaya', '/admin/push'],
      ['balloon', 'Tədbir və əyləncə', 'Təqvim, rəsmi tədbir yarat, təkliflər', '/events'],
      ['paw', 'Balaca sakinlər', 'Heyvan qalereyası, itən/tapılan elanları', '/pets'],
      ['stats-chart', 'Sorğular', 'Sakinlərdən səs topla', '/admin/polls'],
    ]],
    ['Xəritə və obyektlər', [
      ['business', 'Ərazi və binalar', 'Komplekslər · ərazilər · binalar, xəritədə yeri və konturu', '/admin/buildings', noLoc || undefined],
      ['ribbon', 'Partnyorlar və obyektlər', 'Müraciətlər, dayandır, bərpa et, paketlər · obyektlər, endirim', '/admin/partners', c?.partners],
    ]],
    ['Məzmun və ayarlar', [
      ['pricetags', 'Kateqoriyalar', 'Xidmət, obyekt, kitabça — sıra və görünmə', '/admin/categories'],
      ['home', 'Əmlak elanları', 'Bütün elanlar, əlavə et', '/emlak'],
      ['business', 'Əmlak idarəsi', 'Sakinlərə aç/bağla, əmlakçı partnyorlar, limit', '/admin/estate'],
      ['bag-handle', 'Onlayn sifariş', 'Hamısında aç/bağla, səs, çatdırılma, partnyor açarları, gecikən sifarişlər', '/admin/orders'],
      ['document-text', 'Xidmət hesabatı', 'Göstərilmiş xidmətlər: kim kimə sorğu göndərib, kim edib, ulduz, qiymət; ustalara və kitabçaya zənglər', '/admin/services-report'],
      ['images', 'Fayl yaddaşı', 'İstifadəsiz şəkilləri təmizlə', '/admin/storage'],
      ['sparkles', 'MİDA Asistan', 'Köməkçi, bilik bazası, gecə növbətçisi, moderator · asistanı öyrət', '/admin/ai'],
      ['flash', 'Avtomatlaşdırma', 'Avtomatik qərarlar — aç/bağla, hədlər, jurnal', '/admin/automation', c?.auto_today],
      ['settings', 'Parametrlər', 'Əlaqə nömrəsi, paylaşma mətni', '/admin/settings'],
    ]],
  ];
  // 6 əsas istiqamət (bütün bölmələr qalır, yalnız yerləri dəyişir)
  const all = sections.flatMap(([, items]) => items);
  const pick = (...routes: string[]) => routes.map((r) => all.find((x) => x[3] === r)).filter(Boolean) as Item[];
  const groups: [string, Item[]][] = [
    ['Ümumi idarəetmə', pick(...(q.trim() ? ['/admin/activity'] : []), '/admin/week', '/admin/modules', '/admin/settings', '/admin/announce', '/admin/push', '/admin/tour')],
    ['Binalar və kommunal problemlər', pick('/admin/problems', '/admin/buildings')],
    ['Sakinlər və moderasiya', pick('/admin/users', '/admin/moderation', '/admin/complaints', '/admin/hall', '/admin/polls', '/admin/phonebook', '/admin/categories', '/events', '/pets', '/admin/trust', '/admin/testers')],
    ['Ustalar, sifarişlər və partnyorlar', pick('/admin/services-report', '/admin/orders', '/admin/partners', '/emlak', '/admin/estate')],
    ['Asistan və avtomatlaşdırma', pick('/admin/ai', '/admin/automation')],
    ['Audit və texniki nəzarət', pick('/admin/usage', '/admin/errors', '/admin/versions', '/admin/mfa', '/admin/storage')],
  ];
  // heç bir bölmə itməsin: qruplara düşməyənlər «Digər»ə
  const placed = new Set(groups.flatMap(([, it]) => it.map((x) => x[3] + x[1])));
  const restItems = all.filter((x) => !placed.has(x[3] + x[1]) && x[3] !== '/admin/approvals' && x[3] !== '/admin/activity');
  if (restItems.length) groups.push(['Digər', restItems]);
  const approvalsBadge = all.find((x) => x[3] === '/admin/approvals')?.[4] || 0;
  const pending: [IonName, string, number, string, string][] = [
    ['checkmark-done', 'Təsdiqlər', approvalsBadge, '/admin/approvals', C.green],
    ['warning', 'Şikayətlər', (c?.complaints || 0) + (c?.auto_blocked || 0), '/admin/complaints', C.red],
    ['flag', 'Moderasiya', c?.reports || 0, '/admin/moderation', C.purple],
    ['logo-android', 'Testerlər', testersN || 0, '/admin/testers', C.blue],
  ];
  const term = q.trim().toLocaleLowerCase('az');
  const filtered = groups
    .map(([h, items]) => [h, items.filter(([, title, sub]) => !term || `${title} ${sub}`.toLocaleLowerCase('az').includes(term))] as [string, Item[]])
    .filter(([, items]) => items.length);

  return (
    <Screen onRefresh={refresh} refreshing={refreshing}>
      <Stack.Screen options={{ title: tr('Admin paneli') }} />
      {!term ? (
        <>
          <Pressable onPress={() => router.push('/admin/activity')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.dark, borderRadius: 18, padding: 14 }, pressed && { opacity: 0.9 }]} accessibilityRole="button">
            <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="pulse" size={22} color={C.dark} /></View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: '#fff', fontSize: 16 }}>{tr('Admin jurnalı')}</Text>
              <Text style={{ color: '#fff', opacity: 0.75, fontSize: 12.5 }} numberOfLines={2}>{tr('Adminlər və sakinlər nə etdi: sifariş, xidmət, problem, şikayət, silinənlər — hamısı bir yerdə')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={C.yellow} />
          </Pressable>
          {h ? (
            <>
              <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.5 }}>{tr('SİSTEMİN VƏZİYYƏTİ')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {([
                  [tr('Bu gün aktiv'), h.dau, `${tr('həftə')} ${h.wau} · ${tr('ay')} ${h.mau}`, '/admin/usage', C.teal],
                  [tr('Geri qayıdanlar'), h.ret7 == null ? '—' : `${h.ret7}%`, `+${h.new7} ${tr('yeni, 7 gün')}`, '/admin/usage', C.teal],
                  [tr('Xətalar (24 saat)'), h.errors24, h.fatal24 ? `${h.fatal24} ${tr('çökmə')}` : tr('çökmə yoxdur'), '/admin/errors', h.fatal24 ? C.red : h.errors24 ? C.warn : C.teal],
                  [tr('Cavabsız asistan sualı'), h.ai_open, tr('asistanı öyrət'), '/admin/ai', h.ai_open ? C.warn : C.teal],
                  [tr('24 saatdan çox cavabsız sorğu'), h.req_stale, tr('xidmət sorğuları'), '/admin/services-report', h.req_stale ? C.red : C.teal],
                  [tr('Bildiriş alan cihaz'), h.devices, tr('son 60 gün'), '/admin/push', C.teal],
                ] as [string, number | string, string, string, string][]).map(([t1, n, sub, to, col]) => (
                  <Pressable key={t1} onPress={() => router.push(to as never)} style={({ pressed }) => [{ flexBasis: '48%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, gap: 4 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${t1} ${n}`}>
                    <Text style={{ fontWeight: '900', color: col, fontSize: 21 }}>{n}</Text>
                    <Text style={{ fontWeight: '800', color: C.ink, fontSize: 13 }}>{t1}</Text>
                    <Text style={{ color: C.muted, fontSize: 11.5 }} numberOfLines={1}>{sub}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.5 }}>{tr('GÖZLƏYƏN İŞLƏR')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {pending.map(([icon, title, n, to, color]) => (
              <Pressable key={to} onPress={() => router.push(to as never)} style={({ pressed }) => [{ flexBasis: '48%', flexGrow: 1, backgroundColor: '#fff', borderRadius: 18, padding: 12, gap: 8 }, pressed && { opacity: 0.85 }]} accessibilityRole="button" accessibilityLabel={`${tr(title)} ${n}`}>
                <View style={{ width: 36, height: 36, borderRadius: 11, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}><Ionicons name={icon} size={18} color={color} /></View>
                <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
                  <Text style={{ fontWeight: '800', color: C.ink, fontSize: 14 }}>{tr(title)}</Text>
                  <Text style={{ fontWeight: '900', color: n ? color : C.muted, fontSize: 21 }}>{n}</Text>
                </View>
              </Pressable>
            ))}
          </View>
          <Pressable onPress={() => router.push('/admin/week')} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: C.tealSoft, borderRadius: 16, padding: 12 }, pressed && { opacity: 0.85 }]} accessibilityRole="button">
            <Ionicons name="calendar" size={20} color={C.teal} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', color: C.teal }}>{tr('Bu həftə')}</Text>
              <Text style={[s.muted, { fontSize: 12 }]} numberOfLines={1}>{tr('Aktiv sakinlər, cavabsız sorğular, gözləyən müraciətlər')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={C.teal} />
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable onPress={() => router.push('/admin/announce')} style={{ flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button"><Text style={{ color: '#fff', fontWeight: '800' }}>{tr('Elan yaz')}</Text></Pressable>
            <Pressable onPress={() => router.push('/admin/push')} style={{ flex: 1, minHeight: 46, borderRadius: 14, backgroundColor: C.dark, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button"><Text style={{ color: '#fff', fontWeight: '800' }}>{tr('Bildiriş göndər')}</Text></Pressable>
          </View>
          {/* statistika — kompakt, 3 sütun */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', backgroundColor: '#fff', borderRadius: 18, paddingVertical: 6 }}>
            {stats.map(([k, v, sub]) => (
              <View key={k} style={{ width: '33.33%', paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center' }}>
                <Text style={{ fontSize: 19, fontWeight: '900', color: C.ink }}>{v ?? '—'}</Text>
                <Text style={{ fontWeight: '700', color: C.ink2, fontSize: 12 }} numberOfLines={1}>{tr(k)}</Text>
                <Text style={[s.muted, { fontSize: 10.5 }]} numberOfLines={1}>{sub}</Text>
              </View>
            ))}
          </View>
        </>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
        <Ionicons name="search" size={18} color={C.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder={tr('Bölmə axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
      </View>
      {filtered.map(([h, items]) => (
        <View key={h} style={{ gap: 6 }}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: C.muted, letterSpacing: 0.5, marginTop: 4 }}>{tr(h).toLocaleUpperCase('az')}</Text>
          {/* axtarışda — izahlı sətir; adi baxışda — iki sütun, sürüşmədən */}
          {term ? (
            <Card style={{ gap: 0 }}>
              {items.map(([icon, title, sub, to, badge]) => (
                <ListRow key={to + title} icon={icon} title={tr(title)} sub={tr(sub)} badge={badge || undefined} onPress={() => router.push(to as never)} />
              ))}
            </Card>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {items.map(([icon, title, , to, badge]) => (
                <Pressable key={to + title} onPress={() => router.push(to as never)} style={({ pressed }) => [{ flexBasis: '48%', flexGrow: 1, minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#fff' }, pressed && { opacity: 0.8 }]} accessibilityRole="button">
                  <Ionicons name={icon} size={17} color={C.teal} />
                  <Text style={{ flex: 1, color: C.ink, fontWeight: '700', fontSize: 13 }} numberOfLines={2}>{tr(title)}</Text>
                  {badge ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><Text style={{ color: '#fff', fontSize: 11, fontWeight: '900' }}>{badge}</Text></View> : null}
                </Pressable>
              ))}
            </View>
          )}
        </View>
      ))}
      <Row><Text style={s.muted}>{tr('Admin hər problemi, yazını, şərhi, elanı redaktə edə və silə bilər — həmin səhifədə admin düymələri görünür. Vacib əməliyyatlar tarixçədə qeyd olunur.')}</Text></Row>
    </Screen>
  );
}
