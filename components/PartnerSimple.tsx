import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Modal } from '@/components/SafeModal';
import { Btn, Field, Note, Row, Screen, Segmented, s } from '@/components/ui';
import { TillQR } from '@/components/TillQR';
import { useAuth } from '@/lib/auth';
import { pickAndUpload, rpc, settings } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { call, whatsapp } from '@/lib/phone';
import { supabase } from '@/lib/supabase';
import { isFuture, money, timeStr, dateStr } from '@/lib/format';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import type { Place } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

export type PPlace = Place & { till_code?: string | null; flash_photo?: string | null; flash_pct?: number | null; partner_status?: string | null };
type Nums = { views: number; calls: number; routes: number; scans: number; served: number };
type Claim = { id: number; amount: number | null; at: string; name: string; building: string | null };
type Done = { to_pay: number; discount: number; earned: number; amount: number; name: string };

/** Sadə panel: 3 böyük düymə, kassa sorğuları, həftənin rəqəmləri. Qalan hər şey «Ətraflı ayarlar»da. */
export function PartnerSimple({ place, onSaved }: { place: PPlace; onSaved: () => void }) {
  const [wk, setWk] = useState<{ week: Nums; month: Nums } | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [done, setDone] = useState<Done | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [qr, setQr] = useState(false);
  const active = place.is_partner && (place.partner_status || 'active') === 'active';

  const loadClaims = useCallback(() => {
    if (!active) return;
    rpc<Claim[]>('till_pending', { p_place: place.id }).then((x) => setClaims(x || [])).catch(logQuiet);
  }, [place.id, active]);

  // ekran açıq olanda kassa sorğularını hər 6 saniyədən bir yoxla
  useFocusEffect(useCallback(() => {
    loadClaims();
    rpc<{ week: Nums; month: Nums }>('partner_week', { p_place: place.id }).then(setWk).catch(logQuiet);
    const t = setInterval(loadClaims, 6000);
    return () => clearInterval(t);
  }, [loadClaims, place.id]));

  const decide = async (c: Claim, ok: boolean) => {
    setBusy(c.id);
    try {
      const r = await rpc<Done & { ok: boolean }>('till_decide', { p_id: c.id, p_ok: ok });
      if (ok && r.ok) setDone(r);
      loadClaims();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
      loadClaims();
    } finally {
      setBusy(null);
    }
  };

  const help = async () => {
    const st = await settings().catch(() => ({} as Record<string, string>));
    const ph = st.admin_phone;
    const msg = `${tr('Salam! Partnyor panelində köməyə ehtiyacım var.')} (${place.name})`;
    if (ph) {
      return Alert.alert(tr('Kömək lazımdır'), tr('Adminlə necə əlaqə saxlayaq?'), [
        { text: 'WhatsApp', onPress: () => whatsapp(ph, msg) },
        { text: tr('Zəng'), onPress: () => call(ph) },
        { text: tr('Bağla'), style: 'cancel' },
      ]);
    }
    const { data } = await supabase.from('profiles').select('id').eq('role', 'superadmin').limit(1);
    const id = (data as { id: string }[] | null)?.[0]?.id;
    if (id) openChat(id).catch(() => Alert.alert(tr('Alınmadı')));
    else Alert.alert(tr('Kömək lazımdır'), tr('Profil → «Adminlə əlaqə» bölməsindən yazın.'));
  };

  const flashOn = !!place.flash_text && isFuture(place.flash_until);
  const w = wk?.week;

  return (
    <>
      <View style={{ backgroundColor: C.teal, borderRadius: 22, padding: 16, gap: 4 }}>
        <Text style={{ color: '#fff', fontSize: 21, fontWeight: '900' }} numberOfLines={2}>{place.name}</Text>
        <Text style={{ color: 'rgba(255,255,255,.9)' }}>{active ? tr('İcma partnyoru · aktiv') : tr('Partnyorluq aktiv deyil')}</Text>
      </View>

      {/* kassada QR-ı oxudan sakinlər — bir toxunuşla təsdiq */}
      {claims.map((c) => (
        <View key={c.id} style={{ backgroundColor: C.yellowSoft, borderRadius: 20, padding: 14, gap: 10, borderWidth: 2, borderColor: C.yellow }}>
          <Row>
            <Ionicons name="gift" size={28} color={C.teal} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '900', fontSize: 17, color: C.ink }}>{tr('Sakin endirim aldı')}</Text>
              <Text style={s.body}>{c.name}{c.building ? ` · ${c.building}` : ''} · {timeStr(c.at)}</Text>
            </View>
            <Text style={{ fontSize: 22, fontWeight: '900', color: C.ink }}>{c.amount ? money(Number(c.amount)) : '—'}</Text>
          </Row>
          <Row>
            <Btn title={tr('Təsdiqlə')} icon="checkmark" loading={busy === c.id} onPress={() => decide(c, true)} style={{ flex: 2 }} />
            <Btn title={tr('Rədd et')} kind="ghost" onPress={() => decide(c, false)} style={{ flex: 1 }} />
          </Row>
        </View>
      ))}
      {done ? (
        <Pressable onPress={() => setDone(null)} style={{ backgroundColor: C.greenSoft, borderRadius: 20, padding: 14, gap: 4, alignItems: 'center' }}>
          <Ionicons name="checkmark-circle" size={40} color={C.green} />
          <Text style={{ fontWeight: '800', color: C.ink }}>{done.name}</Text>
          {Number(done.amount) > 0 ? (
            <>
              <Text style={s.muted}>{tr('Müştəri ödəyir')}</Text>
              <Text style={{ fontSize: 34, fontWeight: '900', color: C.ink }}>{money(Number(done.to_pay))}</Text>
              {Number(done.discount) > 0 ? <Text style={{ color: C.green, fontWeight: '800' }}>{tr('Endirim')}: {money(Number(done.discount))}</Text> : null}
            </>
          ) : <Text style={{ color: C.green, fontWeight: '800' }}>{tr('İcma sakini təsdiqləndi')}</Text>}
          {Number(done.earned) > 0 ? <Text style={s.muted}>{tr('Sakinə bonus yazıldı')}: +{done.earned}</Text> : null}
          <Text style={[s.muted, { fontSize: 12 }]}>{tr('Bağlamaq üçün toxunun')}</Text>
        </Pressable>
      ) : null}

      <Big icon="scan" color={C.teal} label={tr('Kartı oxut')} sub={tr('Sakinin QR kartını oxudun — endirim avtomatik')}
        onPress={() => (place.card_on === false ? Alert.alert(tr('Sakin kartı bağlıdır'), tr('«Ətraflı ayarlar» → «Kart və bonus»-dan açın.')) : router.push({ pathname: '/scan', params: { mode: 'partner', place: String(place.id) } }))} />
      <Big icon="camera" color="#F2994A" label={tr('Bu günün təklifi')} sub={flashOn ? `${place.flash_text} · ${tr('qədər')} ${dateStr(place.flash_until!)} ${timeStr(place.flash_until!)}` : tr('Təklif çək: şəkil + endirim faizi')}
        onPress={() => (active ? setFlash(true) : Alert.alert(tr('Təklif yalnız aktiv partnyorlar üçündür')))} />
      <Big icon="bag-handle" color={C.green} label={tr('Sifarişlər')} sub={tr('Gələn sifarişlər və onların vəziyyəti')}
        onPress={() => router.push({ pathname: '/partner/orders', params: { place: String(place.id) } })} />

      {w ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 14, gap: 10 }}>
          <Text style={s.title}>{tr('Son 7 gün')}</Text>
          <View style={{ flexDirection: 'row' }}>
            <Num v={w.views} l={tr('sakin baxdı')} />
            <Num v={w.routes} l={tr('yol soruşdu')} />
            <Num v={w.calls} l={tr('zəng etdi')} />
            <Num v={w.scans} l={tr('kart oxundu')} />
          </View>
          <Text style={s.muted}>{tr('Son 30 gün')}: {wk!.month.views} {tr('sakin baxdı')} · {wk!.month.served} {tr('sakinə xidmət etdiniz')} · {wk!.month.scans} {tr('kart')}</Text>
        </View>
      ) : null}

      <Row>
        {active ? <Btn title={tr('Kassa QR-ı')} icon="qr-code" kind="soft" onPress={() => setQr(true)} style={{ flex: 1 }} /> : null}
        <Btn title={tr('Kömək lazımdır')} icon="help-buoy" kind="ghost" onPress={help} style={{ flex: 1 }} />
      </Row>

      <FlashSheet visible={flash} place={place} onClose={() => setFlash(false)} onSaved={onSaved} />
      <TillQR visible={qr} place={place} onClose={() => setQr(false)} onChanged={onSaved} />
    </>
  );
}

function Big({ icon, color, label, sub, onPress }: { icon: IonName; color: string; label: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#fff', borderRadius: 22, padding: 16, minHeight: 84, borderWidth: 2, borderColor: color, opacity: pressed ? 0.8 : 1 })}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}>
        <Ionicons name={icon} size={28} color="#fff" />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink }}>{label}</Text>
        <Text style={s.muted} numberOfLines={2}>{sub}</Text>
      </View>
      <Ionicons name="chevron-forward" size={22} color={C.muted} />
    </Pressable>
  );
}

function Num({ v, l }: { v: number; l: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={{ fontSize: 24, fontWeight: '900', color: C.ink }}>{v}</Text>
      <Text style={{ fontSize: 11.5, color: C.muted, textAlign: 'center' }}>{l}</Text>
    </View>
  );
}

const PCTS = [10, 15, 20, 25, 30, 50];

/** 📷 Təklif çək: şəkil + böyük faiz + bu gün / bu həftə → flash təklif */
function FlashSheet({ visible, place, onClose, onSaved }: { visible: boolean; place: PPlace; onClose: () => void; onSaved: () => void }) {
  const { profile } = useAuth();
  const on = !!place.flash_text && isFuture(place.flash_until);
  const [photo, setPhoto] = useState<string | null>(null);
  const [pct, setPct] = useState<number | null>(20);
  const [text, setText] = useState('');
  const [when, setWhen] = useState<'today' | 'week'>('today');
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setPhoto(on ? place.flash_photo || null : null);
    setPct(on ? (place.flash_pct ? Number(place.flash_pct) : null) : 20);
    setText('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const shoot = async (cam: boolean) => {
    if (!profile) return;
    setUp(true);
    try {
      const u = await pickAndUpload(profile.id, 'place', cam);
      if (u) setPhoto(u);
    } catch (e) {
      Alert.alert(tr('Şəkil yüklənmədi'), (e as Error).message);
    } finally {
      setUp(false);
    }
  };
  const save = async (stop = false) => {
    if (!stop && !pct && text.trim().length < 4) return Alert.alert(tr('Endirim faizini seçin və ya təklifi yazın'));
    setBusy(true);
    try {
      await rpc('partner_flash', { p_place: place.id, p_text: text.trim() || null, p_pct: pct, p_photo: photo, p_days: stop ? -1 : when === 'today' ? 0 : 7 });
      Alert.alert(stop ? tr('Təklif dayandırıldı') : tr('Təklif yayımlandı'), stop ? '' : tr('Sakinlər "İcma partnyorları" səhifəsində ən yuxarıda görəcək.'));
      onSaved();
      onClose();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <Screen footer={<Row><Btn title={tr('Bağla')} kind="ghost" onPress={onClose} style={{ flex: 1 }} /><Btn title={tr('Yayımla')} icon="flame" loading={busy} onPress={() => save(false)} style={{ flex: 2 }} /></Row>}>
          <Text style={s.h1}>{tr('Təklif çək')}</Text>
          {on ? <Note icon="flame-outline">{tr('İndi aktivdir')}: {place.flash_text}</Note> : null}
          <Pressable onPress={() => shoot(true)} style={{ height: 200, borderRadius: 20, backgroundColor: '#FFF4E5', borderWidth: 2, borderColor: '#F2994A', borderStyle: photo ? 'solid' : 'dashed', overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
            {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} resizeMode="cover" /> : (
              <View style={{ alignItems: 'center', gap: 6 }}>
                <Ionicons name="camera" size={44} color="#F2994A" />
                <Text style={{ fontWeight: '800', color: '#B25A00' }}>{up ? tr('Yüklənir...') : tr('Məhsulun şəklini çəkin')}</Text>
              </View>
            )}
            {pct ? (
              <View style={{ position: 'absolute', top: 10, right: 10, backgroundColor: C.red, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4 }}>
                <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>−{pct}%</Text>
              </View>
            ) : null}
          </Pressable>
          <Row>
            <Btn title={tr('Kamera')} icon="camera" kind="soft" onPress={() => shoot(true)} style={{ flex: 1 }} />
            <Btn title={tr('Qalereya')} icon="images" kind="ghost" onPress={() => shoot(false)} style={{ flex: 1 }} />
          </Row>
          <Text style={s.label}>{tr('Endirim')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {PCTS.map((v) => (
              <Pressable key={v} onPress={() => setPct(pct === v ? null : v)}
                style={{ minWidth: 70, flexGrow: 1, paddingVertical: 12, borderRadius: 16, alignItems: 'center', backgroundColor: pct === v ? C.red : '#fff', borderWidth: 2, borderColor: pct === v ? C.red : C.line }}>
                <Text style={{ fontSize: 22, fontWeight: '900', color: pct === v ? '#fff' : C.ink }}>{v}%</Text>
              </Pressable>
            ))}
          </View>
          <Segmented value={when} onChange={setWhen} items={[{ key: 'today', label: tr('Bu gün') }, { key: 'week', label: tr('Bu həftə') }]} />
          <Field label={tr('Təklif mətni (istəyə görə)')} value={text} onChangeText={setText} maxLength={120}
            placeholder={pct ? `${when === 'today' ? tr('Bu gün') : tr('Bu həftə')} ${pct}% ${tr('endirim')}` : tr('Məs.: Bütün tortlara 20%')} />
          {on ? <Btn title={tr('Təklifi dayandır')} kind="danger" icon="stop-circle" loading={busy} onPress={() => save(true)} /> : null}
        </Screen>
      </SafeAreaView>
    </Modal>
  );
}

