import { useState } from 'react';
import { Alert, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Field, Note, Screen, Title, Toggle, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { MapPicker } from '@/components/MapPicker';
import { useGeo } from '@/lib/geo';
import { centerOf } from '@/lib/location';
import { nav, useAuth } from '@/lib/auth';
import { errText } from '@/lib/supabase';
import { rpc } from '@/lib/api';
import { isValidPhone } from '@/lib/phone';
import { C, T } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import { getLang, tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

/** Nömrə maskası: «+994 50 123 45 67». 050…, 50…, +994… — hamısı eyni görünüşə düşür */
function maskPhone(next: string, prev: string) {
  let d = next.replace(/\D/g, '');
  const pd = prev.replace(/\D/g, '');
  // boşluğu silməyə çalışanda rəqəmlər dəyişmir — sonuncu rəqəmi silirik
  if (next.length < prev.length && d === pd) d = d.slice(0, -1);
  if (d.startsWith('994')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  d = d.slice(0, 9);
  if (!d) return '';
  const parts = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return `+994 ${parts.join(' ')}`;
}

/** Nöqtə binanın konturunun içindədirsə — o bina; deyilsə 150 m-ə qədər ən yaxın bina */
function buildingAt(bs: { id: number; area_id: number | null; is_active: boolean; polygon: [number, number][] | null; center_lat: number | null; center_lng: number | null }[], lat: number, lng: number) {
  const inside = (poly: [number, number][]) => {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const [yi, xi] = poly[i]; const [yj, xj] = poly[j];
      if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c;
    }
    return c;
  };
  const act = bs.filter((b) => b.is_active !== false);
  const hit = act.find((b) => b.polygon && b.polygon.length > 2 && inside(b.polygon));
  if (hit) return hit;
  let best: (typeof act)[number] | null = null; let bd = Infinity;
  for (const b of act) {
    const c = centerOf(b); if (!c) continue;
    const dy = (c.lat - lat) * 111320; const dx = (c.lng - lng) * 111320 * Math.cos((lat * Math.PI) / 180);
    const d = Math.hypot(dx, dy);
    if (d < bd) { bd = d; best = b; }
  }
  return bd <= 150 ? best : null;
}

function RoleCard({ icon, title, sub, on, onPress }: { icon: IonName; title: string; sub: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      style={{ flexDirection: 'row', gap: 12, alignItems: 'center', padding: 14, borderRadius: 16, borderWidth: 2, borderColor: on ? C.teal : C.line, backgroundColor: on ? C.tealSoft : '#fff' }}
    >
      <Ionicons name={icon} size={26} color={on ? C.teal : C.muted} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', fontSize: 17, color: C.ink }}>{title}</Text>
        <Text style={s.muted}>{sub}</Text>
      </View>
      <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? C.teal : '#A9B5B4'} />
    </Pressable>
  );
}

export default function Register() {
  const { signUp } = useAuth();
  const [step, setStep] = useState(0);
  const [first, setFirst] = useState('');
  const [last, setLast] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [username, setUsername] = useState('');
  const [manual, setManual] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [resident, setResident] = useState(true);
  const [pro, setPro] = useState(false);
  const [owner, setOwner] = useState(false);
  const [areaId, setAreaId] = useState<number | null>(null);
  const [buildingId, setBuildingId] = useState<number | null>(null);
  const [apt, setApt] = useState('');
  const [hidePhone, setHidePhone] = useState(false);
  const [hideAddr, setHideAddr] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [mapOpen, setMapOpen] = useState(false);
  const g = useGeo();

  const fail = (m: string) => {
    setErr(tr(m));
    Alert.alert(tr('Diqqət'), tr(m));
  };
  const next = async () => {
    setErr('');
    if (step === 0) {
      if (first.trim().length < 2 || last.trim().length < 2) return fail('Ad və soyad mütləqdir');
      const u0 = username.trim().replace(/^@/, '');
      if (u0 && !/^[a-zA-Z0-9_.]{3,20}$/.test(u0)) return fail('İstifadəçi adı 3–20 simvol: hərf, rəqəm, _ və . ola bilər');
    }
    if (step === 1) {
      if (!isValidPhone(phone)) return fail('Telefon nömrəsini düzgün yazın, məs.: +994 50 123 45 67');
      if (password.length < 8) return fail('Şifrə ən azı 8 simvol olmalıdır');
      if (password !== password2) return fail('Şifrələr uyğun gəlmir. Eyni şifrəni iki dəfə yazın.');
      const u = username.trim().replace(/^@/, '');
      setChecking(true);
      try {
        const [exists, free] = await Promise.all([
          rpc<boolean>('phone_exists', { p_phone: phone }),
          u ? rpc<boolean>('username_available', { p_name: u }) : Promise.resolve(true),
        ]);
        if (exists) return fail('Bu nömrə ilə artıq hesab var. "Daxil ol" bölməsindən girin və ya şifrəni bərpa edin.');
        if (!free) { setStep(0); return fail(`@${u} ` + tr('artıq tutulub, başqa ad seçin')); }
      } catch {
        // yoxlama alınmasa da davam et — qeydiyyat zamanı yenə yoxlanılacaq
      } finally {
        setChecking(false);
      }
    }
    if (step === 2 && !resident && !pro && !owner) return fail('Ən azı birini seçin');
    if (step === 3 && resident && !buildingId && !(manual && manual.trim().length >= 2)) return fail('Binanızı seçin və ya "Siyahıda yoxdur" basıb adını yazın');
    setStep(step + 1);
  };

  const submit = async () => {
    setErr('');
    setBusy(true);
    try {
      nav.afterSignup = pro ? '/services/pro-setup' : '/notif-settings?welcome=1';
      await signUp({
        full_name: `${first.trim()} ${last.trim()}`,
        phone,
        password,
        area_id: areaId,
        building_id: buildingId,
        apartment: apt.trim(),
        is_resident: resident,
        is_owner: owner,
        hide_phone: hidePhone,
        hide_address: hideAddr,
        username: username.trim().replace(/^@/, ''),
        building_text: !buildingId && manual ? manual.trim() : '',
        lang: getLang(),
      });
    } catch (e) {
      fail(errText(e));
    } finally {
      setBusy(false);
    }
  };

  const steps = ['Ad', 'Telefon', 'Kimsiniz', 'Ünvan', 'Gizlilik'];
  const last3 = step === 4;

  return (
    <>
      <Screen
        footer={
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {step > 0 ? <Btn title={tr('Geri')} kind="ghost" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
            <Btn title={last3 ? tr("Qeydiyyatı bitir") : tr("Növbəti")} icon={last3 ? 'checkmark' : 'arrow-forward'} onPress={last3 ? submit : next} loading={busy || checking} style={{ flex: 2 }} />
          </View>
        }
      >
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {steps.map((t, i) => (
            <View key={t} style={{ flex: 1, gap: 4 }}>
              <View style={{ height: 5, borderRadius: 3, backgroundColor: i <= step ? C.teal : C.line }} />
              <Text style={{ fontSize: 12, fontWeight: '600', color: i <= step ? C.teal : C.muted }} numberOfLines={1} maxFontSizeMultiplier={1.2}>{tr(t)}</Text>
            </View>
          ))}
        </View>

        {step === 0 ? (
          <>
            <Title>{tr('Sizi tanıyaq')}</Title>
            <Field label={tr('Ad *')} value={first} onChangeText={setFirst} placeholder={tr('Ad')} autoComplete="given-name" />
            <Field label={tr('Soyad *')} value={last} onChangeText={setLast} placeholder={tr('Soyad')} autoComplete="family-name" />
            <Field label={tr('İstifadəçi adı (istəyə görə)')} value={username} onChangeText={setUsername} autoCapitalize="none" placeholder={tr('@istifadeci_adi')} />
          </>
        ) : null}

        {step === 1 ? (
          <>
            <Title>{tr('Telefon və şifrə')}</Title>
            <Text style={s.muted}>{tr('Bu nömrə və şifrə ilə daxil olacaqsınız')}</Text>
            <Field label={tr('Telefon *')} value={phone} onChangeText={(v) => setPhone(maskPhone(v, phone))} keyboardType="phone-pad" placeholder="+994 50 123 45 67" autoComplete="tel" maxLength={17} />
            <Field label={tr('Şifrə *')} value={password} onChangeText={setPassword} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder={tr('ən azı 8 simvol')} />
            {/* qayda səhvdən əvvəl görünür: yazdıqca yaşıl olur */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: -4 }}>
              <Ionicons name={password.length >= 8 ? 'checkmark-circle' : 'ellipse-outline'} size={16} color={password.length >= 8 ? C.ok : C.muted} />
              <Text style={[T.small, password.length >= 8 && { color: C.ok }]}>{tr('Ən azı 8 simvol')}{password && password.length < 8 ? ` · ${password.length}/8` : ''}</Text>
            </View>
            <Field label={tr('Şifrəni təkrarla *')} value={password2} onChangeText={setPassword2} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder={tr('eyni şifrə')} />
            {password2 && password !== password2 ? <Text style={{ color: C.redDark, fontWeight: '700' }}>{tr('Şifrələr uyğun gəlmir')}</Text> : null}
          </>
        ) : null}

        {step === 2 ? (
          <>
            <Title>{tr('Tətbiqdən necə istifadə edəcəksiniz?')}</Title>
            <Text style={s.muted}>{tr('Bir neçəsini birlikdə seçə bilərsiniz')}</Text>
            <RoleCard icon="home" title={tr('MİDA sakiniyəm')} sub={tr('Problem bildirmək, xidmət axtarmaq, endirimlər')} on={resident} onPress={() => setResident(!resident)} />
            <RoleCard icon="construct" title={tr('Xidmət göstərirəm')} sub={tr('Usta, müəllim, dayə, təmizlik... Sifarişlər sizə gəlsin')} on={pro} onPress={() => setPro(!pro)} />
            <RoleCard icon="storefront" title={tr('Obyekt sahibiyəm')} sub={tr('Dükan, kafe, aptek — endirim təklif edin, müştəri qazanın')} on={owner} onPress={() => setOwner(!owner)} />
            {pro ? <Note icon="information-circle-outline">{tr("Qeydiyyatdan sonra hansı işləri gördüyünüzü seçəcəksiniz. Admin təsdiqindən sonra sifarişlər sizə gələcək.")}</Note> : null}
            {owner ? <Note icon="information-circle-outline">{tr("Obyektiniz admin tərəfindən hesabınıza bağlanacaq. Qeydiyyatdan sonra adminə yazın.")}</Note> : null}
          </>
        ) : null}

        {step === 3 ? (
          <>
            <Title>{tr('Harada yaşayırsınız?')}</Title>
            {!resident ? <Text style={s.muted}>{tr('Sakin deyilsinizsə bu addımı keçə bilərsiniz.')}</Text> : null}
            <Card>
              <BuildingPicker areaId={areaId} buildingId={buildingId} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} manual={manual} onManual={setManual} />
            </Card>
            {/* binanızı tanımırsınızsa — xəritədə toxunun, ən yaxın bina seçilsin */}
            <Btn title={tr('Xəritədə göstər')} kind="ghost" icon="map-outline" onPress={() => setMapOpen(true)} />
            <MapPicker visible={mapOpen} onClose={() => setMapOpen(false)} onPick={(lat, lng) => {
              const b = buildingAt(g.buildings, lat, lng);
              if (!b) { Alert.alert(tr('Bina tapılmadı'), tr('Binanın üstünə toxunun və ya siyahıdan seçin.')); return; }
              setManual(null); setAreaId(b.area_id); setBuildingId(b.id);
              Alert.alert(tr('Bina seçildi'), g.fullName(b.id));
            }} />
            <Field label={tr('Mənzil (istəyə görə)')} value={apt} onChangeText={setApt} keyboardType="number-pad" placeholder="45" />
          </>
        ) : null}

        {step === 4 ? (
          <>
            <Title>{tr('Gizlilik')}</Title>
            <Card>
              <Toggle label={tr('Telefon nömrəmi gizlət')} sub={tr('Digər istifadəçilər görməyəcək. Admin və razılaşdığınız mütəxəssis/müştəri görəcək.')} value={hidePhone} onChange={setHidePhone} />
              <Toggle label={tr('Ünvanımı gizlət')} sub={tr('Bina və mənzil yalnız adminə və sifariş verdiyiniz şəxsə görünəcək.')} value={hideAddr} onChange={setHideAddr} />
            </Card>
            <Note>{tr("Ad və soyad hamıya görünür. Bu ayarları sonra Profil bölməsindən dəyişə bilərsiniz.")}</Note>
            <Text style={{ color: C.muted, fontSize: 13, lineHeight: 19 }}>
              {tr('«Qeydiyyatı bitir» basmaqla')}{' '}
              <Text onPress={() => Linking.openURL('https://midasakinleri.com/privacy.html').catch(logQuiet)} style={{ color: C.teal, fontWeight: '700', textDecorationLine: 'underline' }} accessibilityRole="link">{tr('Məxfilik siyasəti')}</Text>
              {' '}{tr('ilə tanış olduğunuzu təsdiq edirsiniz.')}
            </Text>
          </>
        ) : null}

        {err ? <Text style={{ color: C.redDark, fontWeight: '700' }}>{err}</Text> : null}
      </Screen>
    </>
  );
}
