import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Chip, Empty, Field, Loading, Row, Screen, s, goBack } from '@/components/ui';
import { ImageViewer } from '@/components/Media';
import { ListingShare } from '@/components/ListingShare';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { cleanStorage } from '@/lib/storageClean';
import { confirm, rpc, shareItem } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { DEALS, listingTitle, priceLine } from '@/lib/labels';
import { dateStr, isFuture, money } from '@/lib/format';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import type { Listing } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function ListingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin, profile } = useAuth();
  const L = useLayout();
  const [view, setView] = useState<number | null>(null);
  const [fav, setFav] = useState(false);
  const [views, setViews] = useState<number | null>(null);
  const [days, setDays] = useState(30);
  const [note, setNote] = useState('');
  const [shareOpen, setShareOpen] = useState(false);
  const { data: l, loading, reload } = useLoad(async () => {
    const { data } = await supabase.from('listings').select('*').eq('id', Number(id)).maybeSingle();
    return data as Listing | null;
  }, [id]);

  useEffect(() => {
    if (!profile || !id) return;
    supabase.from('listing_favorites').select('listing_id').eq('user_id', profile.id).eq('listing_id', Number(id)).maybeSingle().then(({ data }) => setFav(!!data));
    supabase.rpc('listing_view', { p_id: Number(id) }).then(({ data }) => typeof data === 'number' && setViews(data));
  }, [profile?.id, id]);

  if (loading) return <Loading />;
  if (!l) return <Screen><Stack.Screen options={{ title: tr('Elan') }} /><Empty text={tr('Elan tapılmadı və ya vaxtı bitib')} /></Screen>;
  const title = listingTitle(l);
  const mine = l.owner_id === profile?.id;
  const est = l.kind === 'estate' || !l.kind;
  const facts: [string, string | number | null][] = est
    ? [
        ['Növ', l.property_type], ['Otaq', l.rooms], ['Sahə', l.area ? `${l.area} ${l.property_type === 'torpaq' ? 'sot' : 'm²'}` : null],
        ['Mərtəbə', l.floor ? `${l.floor}/${l.floors_total || '?'}` : null], ['Yer', l.want_area], ['Bina', l.building],
        ...(l.deal === 'buy' ? [] : ([['Təmir', l.is_repaired ? 'Var' : 'Yoxdur'], ['Çıxarış', l.has_document ? 'Var' : 'Yoxdur']] as [string, string][])),
      ]
    : [
        ['Növ', l.property_type], ['Marka', l.brand], ['Model', l.model], ['İl', l.year],
        ['Yürüş', l.mileage != null ? `${l.mileage.toLocaleString()} km` : null], ['Yanacaq', l.fuel], ['Sürət qutusu', l.gearbox], ['Yer', l.building],
      ];
  facts.push(['Elan tarixi', dateStr(l.created_at)]);
  if (l.expires_at) facts.push(['Aktivdir', `${tr('qədər')} ${dateStr(l.expires_at)}`]);
  const gw = Math.min(L.width, 760);
  const dropped = l.price_old && l.price != null && l.price < l.price_old;

  const toggleFav = async () => {
    try {
      const on = await rpc<boolean>('listing_fav', { p_id: l.id });
      setFav(on);
      if (on) Alert.alert(tr('♥ Seçilmişlərə əlavə olundu'), tr('Qiymət düşəndə bildiriş alacaqsınız.'));
    } catch (e) {
      Alert.alert((e as Error).message);
    }
  };
  const admin = (action: string, extra: Record<string, unknown> = {}) =>
    rpc('admin_listing', { p_id: l.id, p_action: action, ...extra })
      .then(() => reload())
      .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  const openMap = () => {
    const url = Platform.OS === 'ios' ? `http://maps.apple.com/?ll=${l.lat},${l.lng}&q=${encodeURIComponent(title)}` : `geo:${l.lat},${l.lng}?q=${l.lat},${l.lng}(${encodeURIComponent(title)})`;
    Linking.openURL(url).catch(() => Linking.openURL(`https://maps.google.com/?q=${l.lat},${l.lng}`));
  };

  return (
    <Screen>
      <Stack.Screen
        options={{
          title: est ? tr("Əmlak") : 'Avto',
          headerRight: () => (
            <Pressable onPress={toggleFav} hitSlop={10} accessibilityLabel={fav ? tr("Seçilmişlərdən çıxar") : tr("Seçilmişlərə əlavə et")}>
              <Ionicons name={fav ? 'heart' : 'heart-outline'} size={24} color={fav ? C.red : C.ink} />
            </Pressable>
          ),
        }}
      />
      {l.status !== 'active' ? (
        <Card style={{ backgroundColor: l.status === 'pending' ? C.yellowSoft : C.redSoft }}>
          <Text style={{ fontWeight: '800', color: C.ink }}>
            {l.status === 'pending' ? tr("⏳ Admin təsdiqini gözləyir") : l.status === 'rejected' ? `❌ ${tr('Rədd edilib')}${l.reject_note ? `: ${l.reject_note}` : ''}` : tr("🔒 Elan bağlıdır")}
          </Text>
          {l.status === 'rejected' && mine ? <Text style={s.muted}>{tr('Düzəldib yadda saxlasanız, yenidən təsdiqə gedəcək.')}</Text> : null}
        </Card>
      ) : null}
      {l.photos?.length ? (
        <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -16 }}>
          {l.photos.map((u, i) => (
            <Pressable key={u} onPress={() => setView(i)} accessibilityLabel={tr('Şəkli tam ekranda aç')}>
              <Image source={{ uri: u }} style={{ width: gw, height: 280, backgroundColor: C.line }} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      <ImageViewer urls={l.photos || []} index={view ?? 0} visible={view != null} onClose={() => setView(null)} />
      <Card>
        <Row style={{ gap: 6, flexWrap: 'wrap' }}>
          <Badge text={DEALS.find((d) => d.key === l.deal)?.label || ''} tone={l.deal === 'buy' ? 'yellow' : 'teal'} />
          {isFuture(l.featured_until) || l.featured ? <Badge text={tr('VIP')} tone="yellow" /> : null}
          {l.from_owner && l.deal !== 'buy' ? <Badge text={tr('Sahibindən')} tone="green" /> : null}
          {dropped ? <Badge text={tr('📉 Qiymət düşdü')} tone="green" /> : null}
        </Row>
        <Row style={{ gap: 10, flexWrap: 'wrap' }}>
          <Text style={{ fontSize: 28, fontWeight: '900', color: C.teal }}>{priceLine(l)}</Text>
          {dropped ? <Text style={{ fontSize: 16, color: C.muted, textDecorationLine: 'line-through' }}>{money(l.price_old, l.currency)}</Text> : null}
        </Row>
        <Text style={[s.h1, { fontSize: 20 }]}>{title}</Text>
        <Row style={{ gap: 14 }}>
          <Text style={s.muted}>👁 {views ?? l.views ?? 0}{tr(" baxış")}</Text>
          <Text style={s.muted}>♥ {l.fav_count || 0}{tr(" seçib")}</Text>
        </Row>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {facts.filter((f) => f[1] != null && f[1] !== '').map(([k, v]) => (
            <View key={k} style={{ backgroundColor: C.bg, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={s.muted}>{k}</Text>
              <Text style={{ fontWeight: '800', color: C.ink }}>{String(v)}</Text>
            </View>
          ))}
        </View>
        {l.description ? <Text style={s.body}>{l.description}</Text> : null}
        {l.lat && l.lng ? <Btn title={tr('Xəritədə bax')} icon="map" kind="soft" onPress={openMap} /> : null}
      </Card>
      <Card style={{ borderWidth: 1, borderColor: C.tealSoft }}>
        <Row style={{ gap: 10 }}>
          <View style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="person" size={20} color={C.teal} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{l.contact_name || tr('Əlaqə')}</Text>
            <Text style={{ fontSize: 17, fontWeight: '800', color: C.ink }}>{prettyPhone(l.contact_phone)}</Text>
          </View>
        </Row>
        <Row>
          <Btn title={tr('Zəng')} icon="call" onPress={() => call(l.contact_phone)} style={{ flex: 1 }} />
          <Btn title={tr('WhatsApp')} icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(l.contact_phone, `Salam! MİDA Community-dəki elanınızla bağlı yazıram: ${title}`)} style={{ flex: 1 }} />
        </Row>
      </Card>
      <Pressable onPress={() => setShareOpen(true)} accessibilityLabel={tr('Paylaşım şəkli hazırla')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, backgroundColor: '#10201F' }}>
        <View style={{ width: 44, height: 44, borderRadius: 12, backgroundColor: '#FFC83D', alignItems: 'center', justifyContent: 'center' }}><Ionicons name="image" size={22} color="#10201F" /></View>
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '900', fontSize: 15.5 }}>📸 {tr('Instagram / WhatsApp üçün şəkil')}</Text>
          <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12.5 }}>{tr('Foto, qiymət, məlumat və əlaqə nömrəsi bir şəkildə')}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color="#FFC83D" />
      </Pressable>
      <Row>
        <Btn title={fav ? tr('Seçilib ♥') : tr('Seçilmişlərə')} kind={fav ? 'soft' : 'ghost'} icon={fav ? 'heart' : 'heart-outline'} onPress={toggleFav} style={{ flex: 1 }} />
        <Btn title={tr('Linki paylaş')} kind="soft" icon="share-social" onPress={() => shareItem(`${est ? '🏠' : '🚗'} ${title} — ${priceLine(l)}\n📞 ${prettyPhone(l.contact_phone)}`, `emlak/${l.id}`)} style={{ flex: 1 }} />
      </Row>
      <ListingShare visible={shareOpen} onClose={() => setShareOpen(false)} data={{
        id: l.id, title, price: priceLine(l), deal: DEALS.find((d) => d.key === l.deal)?.label || '', emoji: est ? '🏠' : '🚗',
        facts: facts.filter((f) => f[1] != null && f[1] !== '' && !['Elan tarixi', 'Aktivdir', 'Bina', 'Yer'].includes(f[0])).map(([k, v]) => (k === 'Otaq' ? `${v} ${tr('otaq')}` : k === 'Mərtəbə' ? `${v} ${tr('mərtəbə')}` : String(v))),
        place: [l.want_area, l.building].filter(Boolean).join(' · ') || null, phone: l.contact_phone, name: l.contact_name, photo: l.photos?.[0] || null,
        vip: !!(isFuture(l.featured_until) || l.featured) }} />
      {mine && !isAdmin ? (
        <Btn title={tr('Redaktə et')} icon="create" kind="ghost" onPress={() => router.push({ pathname: '/emlak/edit', params: { id: String(l.id) } })} />
      ) : null}
      {isAdmin ? (
        <Card style={{ backgroundColor: C.tealSoft }}>
          <Text style={[s.title, { color: C.teal }]}>{tr('Admin')}</Text>
          {l.status === 'pending' || l.status === 'rejected' || l.status === 'closed' ? (
            <>
              <Text style={s.label}>{tr('Neçə gün aktiv qalsın?')}</Text>
              <Row style={{ flexWrap: 'wrap', gap: 8 }}>
                {[7, 14, 30, 60].map((d) => <Chip key={d} label={`${d} ${tr('gün')}`} active={days === d} onPress={() => setDays(d)} />)}
              </Row>
              <Btn title={l.status === 'pending' ? tr("Təsdiqlə və dərc et") : tr("Yenidən aktiv et")} icon="checkmark-circle" onPress={() => admin('approve', { p_days: days })} />
            </>
          ) : (
            <Row>
              <Btn title={tr('+30 gün')} icon="time" kind="ghost" onPress={() => admin('extend', { p_days: 30 })} style={{ flex: 1 }} />
              <Btn title={tr('Gizlə')} icon="eye-off" kind="ghost" onPress={() => admin('hide')} style={{ flex: 1 }} />
            </Row>
          )}
          {l.status === 'pending' ? (
            <>
              <Field label={tr('Rədd səbəbi (istəyə görə)')} value={note} onChangeText={setNote} placeholder={tr('Məs.: şəkil aydın deyil')} />
              <Btn title={tr('Rədd et')} kind="danger" icon="close-circle" onPress={() => admin('reject', { p_note: note })} />
            </>
          ) : null}
          <Btn
            title={tr('Elan sahibinə WhatsApp')}
            icon="logo-whatsapp"
            kind="ghost"
            onPress={() => whatsapp(l.contact_phone, `Salam! MİDA Community-dən yazırıq. "${title}" elanınıza görə müraciət edirik.`)}
          />
          <Row>
            <Btn title={tr('Redaktə')} icon="create" kind="ghost" onPress={() => router.push({ pathname: '/emlak/edit', params: { id: String(l.id) } })} style={{ flex: 1 }} />
            <Btn
              title={tr('Sil')}
              kind="danger"
              icon="trash"
              onPress={() => confirm(tr('Elan silinsin?'), '', async () => {
                const { error } = await supabase.from('listings').delete().eq('id', l.id);
                if (error) return Alert.alert(error.message);
                cleanStorage(true);
                goBack();
              })}
              style={{ flex: 1 }}
            />
          </Row>
        </Card>
      ) : null}
    </Screen>
  );
}
