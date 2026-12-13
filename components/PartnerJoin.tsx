import { Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Note, Title, s } from './ui';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import type { Package } from '@/lib/types';
import { tr } from '@/lib/i18n';

const BIZ: [IonName, string, string][] = [
  ['bag-handle-outline', 'Onlayn sifariş — 0% komissiya', 'Sakinlər menyunuzdan, yazı və ya səslə sifariş verir. Pul birbaşa sizə, aradan faiz tutulmur.'],
  ['business-outline', 'Hansı binadan sifariş gəlir', 'Binalar üzrə statistika və pik saatlar — reklamı və kuryeri ona görə planlayırsınız.'],
  ['bicycle-outline', 'Öz kuryeriniz, bir toxunuşla', 'Sifarişi WhatsApp ilə kuryerə göndərirsiniz: ünvan, məbləğ, «Çatdım» linki hazır. Təhvil 4 rəqəmli kodla.'],
  ['school-outline', 'Xidmət göstərirsinizsə', 'Kurs, təmir, gözəllik — öz səhifəniz, xidmət və qiymət siyahısı, «Müraciət et» düyməsi.'],
  ['people-outline', 'Hazır müştəri bazası', 'Kompleksdə yaşayan minlərlə sakin sizi xəritədə və "Partnyorlar" bölməsində tapır.'],
  ['options-outline', 'Qaydaları siz qoyursunuz', 'Endirim faizi, bonus qazanma və bonusla ödəniş qaydalarını özünüz seçir, istədiyiniz vaxt dəyişirsiniz.'],
  ['stats-chart-outline', 'Hər şey paneldə', 'Neçə nəfər obyektinizə baxdı, yol tapdı, zəng etdi, neçə alış oldu — hamısı rəqəmlərlə.'],
  ['repeat-outline', 'Müştəri geri qayıdır', 'Bonus toplayan sakin növbəti alışını yenə sizdə edir. Təkrar gələnləri paneldə görürsünüz.'],
  ['megaphone-outline', 'Birbaşa bildiriş', 'Plus və Premium paketlərdə aksiyanızı push bildirişlə bütün sakinlərə çatdırırsınız.'],
];
const RES: [IonName, string][] = [
  ['pricetag-outline', 'Hər alışda endirim — sakin kartını göstərmək kifayətdir'],
  ['gift-outline', 'Bonus toplanır, bonusla ödəniş edilir'],
  ['shield-checkmark-outline', 'Qonşuların tövsiyə etdiyi etibarlı yerlər'],
  ['bag-handle-outline', 'Tətbiqdən sifariş — qiymət sabit, təhvil kodla'],
];

export function PartnerJoin() {
  const L = useLayout();
  const { data: pkgs } = useLoad(async () => {
    const { data } = await supabase.from('partner_packages').select('*').eq('is_active', true).order('sort_order');
    return (data as Package[]) || [];
  });
  return (
    <>
      <View style={{ backgroundColor: C.teal, borderRadius: 24, padding: 20, gap: 10 }}>
        <Text style={{ color: C.yellow, fontWeight: '900', letterSpacing: 1 }}>{tr('İCMA PARTNYORU')}</Text>
        <Text style={{ color: '#fff', fontSize: 24, fontWeight: '900' }}>{tr('Sakinlərə dəstək olun — biznesiniz böyüsün')}</Text>
        <Text style={{ color: 'rgba(255,255,255,.9)', lineHeight: 20 }}>
          {tr('MIDA Community kompleksin sakinlərini yerli sahibkarlarla birləşdirir. Sakinlər yanındakı etibarlı yerləri tapır, endirim və bonus qazanır; siz isə hər gün yanınızdan keçən sakinlərə birbaşa çıxış əldə edirsiniz.')}
        </Text>
        <Btn title={tr('Müraciət et')} kind="yellow" icon="arrow-forward" onPress={() => router.push('/partner/apply')} />
      </View>

      <Title>{tr('Biznesiniz üçün')}</Title>
      {BIZ.map(([icon, t, d]) => (
        <View key={t} style={{ flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderRadius: 16, padding: 14 }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={icon} size={22} color={C.teal} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{tr(t)}</Text>
            <Text style={s.muted}>{tr(d)}</Text>
          </View>
        </View>
      ))}

      <Title>{tr('Sakinlər üçün')}</Title>
      <Card>
        {RES.map(([icon, t]) => (
          <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <Ionicons name={icon} size={20} color={C.green} />
            <Text style={[s.body, { flex: 1 }]}>{tr(t)}</Text>
          </View>
        ))}
      </Card>

      <Title>{tr('Necə işləyir?')}</Title>
      <Card>
        {['Müraciət edin: xəritədəki obyektinizi seçin və ya yenisini əlavə edin', 'Admin yoxlayır və təsdiqləyir', 'Sakin kartını telefonla oxudun — endirim, bonus və ödəniləcək məbləğ avtomatik hesablanır'].map((t, i) => (
          <View key={t} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: C.yellow, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontWeight: '900', color: C.ink }}>{i + 1}</Text>
            </View>
            <Text style={[s.body, { flex: 1 }]}>{tr(t)}</Text>
          </View>
        ))}
      </Card>

      <Title>{tr('Paketlər')}</Title>
      <View style={{ flexDirection: L.isTablet ? 'row' : 'column', gap: 12 }}>
        {(pkgs || []).map((p) => <PackageCard key={p.id} p={p} onPick={() => router.push({ pathname: '/partner/apply', params: { package: String(p.id) } })} />)}
      </View>
      <Note icon="information-circle-outline">{tr("MIDA Community sakinlərin icma platformasıdır, rəsmi dövlət proqramı deyil. Paket istənilən vaxt dəyişdirilə bilər.")}</Note>
    </>
  );
}

export function PackageCard({ p, onPick, active, cta = tr('Bu paketi seç') }: { p: Package; onPick?: () => void; active?: boolean; cta?: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#fff', borderRadius: 20, padding: 16, gap: 10, borderWidth: 2, borderColor: active ? p.color : '#E8EDEC' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ fontSize: 20, fontWeight: '900', color: p.color, flex: 1 }}>{p.name}</Text>
        {active ? <Ionicons name="checkmark-circle" size={22} color={p.color} /> : null}
      </View>
      {p.price_text?.trim() ? (
        <Text style={{ fontSize: 16, fontWeight: '900', color: C.ink }}>
          {p.price_text.trim()}
          {Number((p as Package & { duration_months?: number }).duration_months) > 1 ? <Text style={s.muted}> · {(p as Package & { duration_months?: number }).duration_months} {tr('ay')}</Text> : null}
        </Text>
      ) : null}
      {p.tagline ? <Text style={s.muted}>{tr(p.tagline)}</Text> : null}
      {p.features.map((f) => (
        <View key={f} style={{ flexDirection: 'row', gap: 8 }}>
          <Ionicons name="checkmark" size={18} color={p.color} />
          <Text style={[s.body, { flex: 1 }]}>{tr(f)}</Text>
        </View>
      ))}
      {onPick ? <Btn title={cta} kind={active ? 'primary' : 'soft'} onPress={onPick} /> : null}
    </View>
  );
}
