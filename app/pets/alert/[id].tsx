import { useEffect, useState } from 'react';
import { call } from '@/lib/phone';
import { Alert, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Field, Loading, Row, Screen } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { ImageViewer, Thumb } from '@/components/Media';
import { ReasonModal, type ReasonAsk } from '@/components/ReasonModal';
import { useLoad } from '@/lib/hooks';
import { askPhoto, confirm, rpc, shareItem } from '@/lib/api';
import { getMyLocation } from '@/lib/location';
import { openChat } from '@/lib/chat';
import { useAuth } from '@/lib/auth';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { PET_ORANGE, alertTitle, seenText, speciesOf, type PetAlert } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

const mapUrl = (lat: number, lng: number) => `https://maps.google.com/?q=${lat},${lng}`;

/** İtən / tapılan heyvan: məlumat, «Gördüm» qeydləri, sahibi üçün «Tapıldı!» */
export default function AlertPage() {
  const { id, seen } = useLocalSearchParams<{ id: string; seen?: string }>();
  const { profile, isAdmin } = useAuth();
  const { data: a, reload } = useLoad(() => rpc<PetAlert>('pet_alert_get', { p_id: Number(id) }), [id]);
  const [sawOpen, setSawOpen] = useState(false);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [loc, setLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [foundOpen, setFoundOpen] = useState(false);
  const [reject, setReject] = useState<ReasonAsk>(null);
  const [view, setView] = useState<{ urls: string[]; i: number } | null>(null);

  useEffect(() => { if (seen && a?.status === 'active' && !a.mine) setSawOpen(true); }, [seen, a?.status, a?.mine]);
  if (!a) return <Screen><Stack.Screen options={{ title: tr('Balaca sakin') }} /><Loading /></Screen>;

  const lost = a.kind === 'lost';
  const adopt = a.kind === 'adopt';
  const sp = speciesOf(a.species);
  const color = lost ? C.red : adopt ? C.green : PET_ORANGE;
  const sightings = a.sightings_list || [];
  const finders = [...new Map(sightings.filter((s) => s.user && s.user.id !== profile?.id).map((s) => [s.user.id, s.user])).values()];

  const sendSaw = async () => {
    setBusy(true);
    try {
      await rpc('pet_sighting_add', { p_alert: a.id, p_body: note, p_photo: photo, p_lat: loc?.lat ?? null, p_lng: loc?.lng ?? null });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      setSawOpen(false); setNote(''); setPhoto(null); setLoc(null);
      Alert.alert(tr('Təşəkkürlər! ❤️'), lost ? tr('Sahibinə dərhal xəbər getdi.') : tr('Elanı verən qonşuya xəbər getdi.'));
      reload();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally { setBusy(false); }
  };
  const resolve = (finder: string | null) => {
    setFoundOpen(false);
    rpc('pet_alert_resolve', { p_id: a.id, p_finder: finder }).then(() => {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      Alert.alert('🎉 ' + tr('Nə gözəl xəbər!'), adopt ? tr('Qonşulara «yuva tapdı» xəbəri getdi.') : tr('Bütün qonşulara «tapıldı» xəbəri getdi. Kömək edənə bonus verildi.'));
      reload();
    }).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };

  return (
    <>
      <Stack.Screen options={{ title: adopt ? tr('Yuva axtarır') : lost ? tr('İtib') : tr('Tapılıb') }} />
      <Screen footer={a.status === 'active' && !a.mine ? (
        <Row style={{ gap: 8 }}>
          <Btn title={adopt ? `🏡 ${tr('Götürmək istəyirəm')}` : lost ? `👀 ${tr('Gördüm')}` : `🙋 ${tr('Bu mənimdir / tanıyıram')}`} kind={lost ? 'danger' : 'primary'} onPress={() => setSawOpen(true)} style={{ flex: 2 }} />
          <Btn title={tr('Paylaş')} icon="share-social" kind="ghost" onPress={() => shareItem(`${adopt ? tr("🏡 Yuva axtarır") : lost ? tr("🚨 İtib") : tr("🐾 Tapılıb")}: ${a.name || sp.label} — ${a.place_name}`, `pets/alert/${a.id}`, true)} style={{ flex: 1 }} />
        </Row>
      ) : a.status === 'active' && a.mine ? (
        <Btn title={`🎉 ${adopt ? tr('Yuva tapdı!') : lost ? tr('Tapıldı!') : tr('Sahibi tapıldı!')}`} kind="primary" onPress={() => (finders.length ? setFoundOpen(true) : confirm(tr('Elan bağlansın?'), adopt ? tr('Qonşulara «yuva tapdı» xəbəri gedəcək.') : tr('Hamıya «tapıldı» xəbəri gedəcək.'), () => resolve(null), tr('Bəli'), false))} />
      ) : undefined}>
        {a.status === 'pending' ? (
          <Card style={{ backgroundColor: C.yellowSoft }}>
            <Text style={{ fontWeight: '900', color: '#9A6B00' }}>⏳ {tr('Admin təsdiqini gözləyir')}</Text>
            <Text style={{ color: C.ink2, fontSize: 13 }}>{tr('Təsdiqlənən kimi bütün kompleksə bildiriş gedəcək.')}</Text>
            {isAdmin ? (
              <Row style={{ gap: 8 }}>
                <Btn title={tr('Təsdiqlə və göndər')} icon="checkmark" onPress={() => rpc('admin_pet_alert_review', { p_id: a.id, p_action: 'approve' }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message))} style={{ flex: 2 }} />
                <Btn title={tr('Rədd et')} kind="ghost" onPress={() => setReject({ title: tr('Elan rədd edilsin?'), danger: tr('Rədd et'), quick: ['Şəkil aydın deyil', 'Təkrar elan', 'Heyvan elanı deyil'], onDone: (r) => rpc('admin_pet_alert_review', { p_id: a.id, p_action: 'reject', p_note: r || tr('Qəbul olunmadı') }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)) })} style={{ flex: 1 }} />
              </Row>
            ) : null}
          </Card>
        ) : a.status === 'resolved' ? (
          <Card style={{ backgroundColor: C.greenSoft }}>
            <Text style={{ fontWeight: '900', color: C.green, fontSize: 17 }}>🎉 {adopt ? `${a.name || tr('Balaca dost')} ${tr('yuva tapdı!')}` : lost ? `${a.name || tr('Balaca sakin')} ${tr('tapıldı!')}` : tr('Sahibi tapıldı!')}</Text>
            <Text style={{ color: C.ink2 }}>{a.finder ? (adopt ? `${tr('Yeni ailəsi')}: ${a.finder.name} 🏡` : `${tr('Qəhrəman')}: ${a.finder.name} 🏅`) : tr('Kömək edən hər kəsə təşəkkürlər ❤️')}</Text>
          </Card>
        ) : a.status === 'rejected' || a.status === 'closed' ? (
          <Card style={{ backgroundColor: C.sand }}>
            <Text style={{ fontWeight: '900', color: C.ink }}>{a.status === 'rejected' ? tr('Qəbul olunmadı') : tr('Elan bağlanıb')}</Text>
            {a.admin_note ? <Text style={{ color: C.ink2 }}>{a.admin_note}</Text> : null}
          </Card>
        ) : null}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {a.photos.map((u, i) => (
            <Pressable key={u} onPress={() => setView({ urls: a.photos, i })}>
              <Image source={{ uri: u }} style={{ width: a.photos.length > 1 ? 260 : 340, height: 260, borderRadius: 20, backgroundColor: '#EFE7DA' }} />
            </Pressable>
          ))}
        </ScrollView>

        <View style={{ gap: 2 }}>
          <Text style={{ color, fontWeight: '900', fontSize: 12.5 }}>{adopt ? '🏡 ' + tr('YUVA AXTARIR') : lost ? '🚨 ' + tr('MİDA-NIN BALACA SAKİNİ İTİB') : '🐾 ' + tr('SAHİBSİZ HEYVAN TAPILIB')}</Text>
          <Text style={{ fontSize: 26, fontWeight: '900', color: C.ink }}>{alertTitle(a)}</Text>
          <Text style={{ color: C.muted }}>{[`${sp.emoji} ${tr(sp.label)}`, a.breed, a.color, a.age_text].filter(Boolean).join(' · ')}</Text>
        </View>

        <Card>
          {a.place_name ? <Row><Ionicons name="location" size={18} color={color} /><Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{a.place_name}</Text>
            {a.lat && a.lng ? <Text onPress={() => Linking.openURL(mapUrl(a.lat!, a.lng!))} style={{ color: C.teal, fontWeight: '800' }}>{tr('Xəritə')}</Text> : null}</Row> : null}
          {adopt ? null : <Row><Ionicons name="time" size={18} color={color} /><Text style={{ flex: 1, color: C.ink }}>{lost ? tr('Son görülüb') : tr('Tapılıb')}: {seenText(a.seen_at)}</Text></Row>}
          {a.marks ? <Row><Ionicons name="finger-print" size={18} color={color} /><Text style={{ flex: 1, color: C.ink }}>{a.marks}</Text></Row> : null}
          {a.reward ? <Row><Text style={{ fontSize: 16 }}>🎁</Text><Text style={{ flex: 1, color: C.ink, fontWeight: '900' }}>{tr('Mükafat')}: {Number(a.reward)} ₼</Text></Row> : null}
          {a.body ? <Text style={{ color: C.ink2, lineHeight: 20 }}>{a.body}</Text> : null}
        </Card>

        <Card>
          <Row>
            <Avatar name={a.owner?.name} url={a.owner?.avatar} size={44} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: C.muted, fontSize: 12 }}>{lost ? tr('Sahibi') : adopt ? tr('Elanı verən') : tr('Tapan qonşu')}</Text>
              <Text style={{ fontWeight: '900', color: C.ink }}>{a.owner?.name}{a.owner?.building ? ` · ${a.owner.building}` : ''}</Text>
            </View>
            {!a.mine && a.owner ? <Pressable onPress={() => openChat(a.owner.id)} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Yaz')}><Ionicons name="chatbubble" size={18} color={C.teal} /></Pressable> : null}
            {!a.mine && a.phone ? <Pressable onPress={() => call(a.phone)} hitSlop={6} style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: C.greenSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Zəng et')}><Ionicons name="call" size={18} color={C.green} /></Pressable> : null}
          </Row>
        </Card>

        {sightings.length ? (
          <Card>
            <Text style={{ fontWeight: '900', color: C.ink, fontSize: 16 }}>{adopt ? `🏡 ${tr('Götürmək istəyənlər')}` : `👀 ${tr('Qonşuların qeydləri')}`} ({sightings.length})</Text>
            {sightings.map((s) => (
              <Row key={s.id} style={{ alignItems: 'flex-start' }}>
                <Avatar name={s.user?.name} url={s.user?.avatar} size={34} />
                <View style={{ flex: 1, gap: 3 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }}>{s.user?.name?.split(' ')[0] || tr('Qonşu')} <Text style={{ color: C.muted, fontWeight: '600', fontSize: 12 }}>· {ago(s.at)}</Text></Text>
                  {s.body ? <Text style={{ color: C.ink2 }}>{s.body}</Text> : null}
                  {s.photo ? <Pressable onPress={() => setView({ urls: [s.photo!], i: 0 })}><Thumb uri={s.photo} w={140} h={100} /></Pressable> : null}
                  {s.lat && s.lng ? <Text onPress={() => Linking.openURL(mapUrl(s.lat!, s.lng!))} style={{ color: C.teal, fontWeight: '800', fontSize: 12.5 }}>📍 {tr('Xəritədə bax')}</Text> : null}
                </View>
              </Row>
            ))}
          </Card>
        ) : a.status === 'active' ? <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Hələ heç kim görməyib. Paylaşın — nə qədər çox göz olsa, bir o qədər tez tapılar.')}</Text> : null}

        {(a.mine || isAdmin) && (a.status === 'active' || a.status === 'pending') ? (
          <Btn title={tr('Elanı bağla')} kind="ghost" icon="close-circle-outline" onPress={() => confirm(tr('Elan bağlansın?'), tr('Elan ana səhifədən və qalereyadan götürüləcək.'), () => rpc('pet_alert_close', { p_id: a.id }).then(reload).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)))} />
        ) : null}
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>{tr('Elan verilib')}: {ago(a.created_at)}</Text>
      </Screen>

      <Sheet visible={sawOpen} onClose={() => setSawOpen(false)} title={adopt ? `🏡 ${tr('Götürmək istəyirəm')}` : lost ? `👀 ${tr('Gördüm')}` : tr('Sahibinə yaz')} sub={adopt ? tr('Özünüz haqqında bir neçə söz yazın — elanı verən qonşuya xəbər gedəcək, sonra mesajla danışarsınız.') : lost ? tr('Harada və nə vaxt gördünüz? Sahibinə dərhal xəbər gedəcək.') : tr('Heyvanı tanıyırsınızsa yazın — tapan qonşuya xəbər gedəcək.')}
        footer={<Btn title={tr('Göndər')} icon="paper-plane" kind={lost ? 'danger' : 'primary'} loading={busy} onPress={sendSaw} />}>
        <Field label={tr('Qeyd')} value={note} onChangeText={setNote} multiline maxLength={300} placeholder={adopt ? tr('Evimizdə həyət var, uşaqlar heyvanı çox sevir…') : lost ? tr('10 dəq əvvəl 3-cü binanın arxasında idi…') : tr('Bu bizim qonşunun itidir…')} style={{ minHeight: 70, textAlignVertical: 'top' }} />
        <Row style={{ gap: 8 }}>
          <Btn title={loc ? `✓ ${tr('Yerim əlavə olundu')}` : tr('Olduğum yer')} icon="locate" kind={loc ? 'soft' : 'ghost'} onPress={() => getMyLocation().then((l) => l ? setLoc({ lat: l.lat, lng: l.lng }) : null)} style={{ flex: 1 }} />
          <Btn title={photo ? `✓ ${tr('Şəkil')}` : tr('Şəkil')} icon="camera" kind={photo ? 'soft' : 'ghost'} onPress={() => profile && askPhoto(profile.id, 'pets', setPhoto)} style={{ flex: 1 }} />
        </Row>
      </Sheet>

      <Sheet visible={foundOpen} onClose={() => setFoundOpen(false)} title={adopt ? `🏡 ${tr('Kim götürdü?')}` : `🎉 ${tr('Kim kömək etdi?')}`} sub={adopt ? tr('Yeni ailəyə təbrik gedəcək.') : tr('Tapmağa kömək edən qonşuya +30 bonus və təşəkkür gedəcək.')}>
        {finders.map((u) => (
          <Pressable key={u.id} onPress={() => resolve(u.id)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.8 }]}>
            <Avatar name={u.name} url={u.avatar} size={38} />
            <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{u.name}</Text>
            <Text style={{ fontSize: 18 }}>🏅</Text>
          </Pressable>
        ))}
        <Btn title={adopt ? tr('Tanışıma verdim') : tr('Özüm tapdım')} kind="ghost" onPress={() => resolve(null)} />
      </Sheet>
      <ReasonModal ask={reject} onClose={() => setReject(null)} />
      {view ? <ImageViewer urls={view.urls} index={view.i} visible onClose={() => setView(null)} /> : null}
    </>
  );
}
