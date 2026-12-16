import { useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Loading, Row, Screen } from '@/components/ui';
import { ImageViewer } from '@/components/Media';
import { VerifiedTick } from '@/components/Verified';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc, shareItem } from '@/lib/api';
import { openChat } from '@/lib/chat';
import { useAuth } from '@/lib/auth';
import { MAX_W, C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { ageText, sexText, speciesOf, type Pet } from '@/lib/pets';
import { PetComments, PetCounts, PetOwnerStats, usePetView } from '@/components/PetSocial';
import { logQuiet } from '@/lib/errors';

/** Heyvanın profili: şəkillər, ad, cins, yaş, xarakter, hekayə, sahibi */
export default function PetProfile() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { isAdmin } = useAuth();
  const { width } = useWindowDimensions();
  const W = Math.min(width, MAX_W);
  const { data: p, reload } = useLoad(() => rpc<Pet>('pet_get', { p_id: Number(id) }), [id]);
  const [view, setView] = useState<number | null>(null);
  const [page, setPage] = useState(0);
  usePetView(Number(id) || null);
  if (!p) return <Screen><Stack.Screen options={{ title: tr('Balaca sakin') }} /><Loading /></Screen>;
  const sp = speciesOf(p.species);
  const like = () => {
    Haptics.selectionAsync().catch(logQuiet);
    rpc('pet_like', { p_id: p.id, p_on: !p.liked }).then(reload).catch(logQuiet);
  };
  const facts = [
    [tr('Növ'), `${sp.emoji} ${tr(sp.label)}`],
    p.breed ? [tr('Cins'), p.breed] : null,
    ageText(p.born) ? [tr('Yaş'), ageText(p.born)!] : null,
    sexText(p.sex) ? [tr('Cinsiyyət'), sexText(p.sex)!] : null,
    p.color ? [tr('Rəng'), p.color] : null,
  ].filter(Boolean) as [string, string][];

  return (
    <>
      <Stack.Screen options={{ title: p.name, headerRight: () => (p.mine || isAdmin ? <Text onPress={() => router.push(`/pets/new?id=${p.id}`)} style={{ color: C.teal, fontWeight: '800' }}>{tr('Düzəlt')}</Text> : null) }} />
      <Screen padded={false}>
        <View>
          <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false} onMomentumScrollEnd={(e) => setPage(Math.round(e.nativeEvent.contentOffset.x / W))}>
            {p.photos.map((u, i) => (
              <Pressable key={u} onPress={() => setView(i)}>
                <Image source={{ uri: u }} style={{ width: W, height: W * 0.95, backgroundColor: '#EFE7DA' }} />
              </Pressable>
            ))}
          </ScrollView>
          {p.photos.length > 1 ? (
            <View style={{ position: 'absolute', bottom: 12, alignSelf: 'center', flexDirection: 'row', gap: 5 }}>
              {p.photos.map((_, i) => <View key={i} style={{ width: i === page ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === page ? '#fff' : 'rgba(255,255,255,.55)' }} />)}
            </View>
          ) : null}
          {p.alert ? (
            <Pressable onPress={() => router.push(`/pets/alert/${p.alert}`)} style={{ position: 'absolute', top: 12, left: 12, backgroundColor: C.red, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6 }}>
              <Text style={{ color: '#fff', fontWeight: '900' }}>🚨 {tr('İtib — kömək edin')}</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={{ padding: 16, gap: 12 }}>
          <Row>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink, letterSpacing: -0.5 }}>{p.name}</Text>
              <Text style={{ color: C.muted }}>{[p.breed || tr(sp.label), ageText(p.born), p.building].filter(Boolean).join(' · ')}</Text>
              <View style={{ marginTop: 6 }}><PetCounts p={p} /></View>
            </View>
            <Pressable onPress={like} disabled={p.mine} style={({ pressed }) => [{ alignItems: 'center', justifyContent: 'center', width: 64, height: 56, borderRadius: 18, backgroundColor: p.liked ? C.redSoft : '#fff', borderWidth: 1, borderColor: p.liked ? '#F3C9C3' : C.line }, pressed && { opacity: 0.8 }]} accessibilityLabel={tr('Bəyən')}>
              <Ionicons name={p.liked || (p.mine && p.likes) ? 'heart' : 'heart-outline'} size={24} color={C.red} />
              <Text style={{ fontWeight: '900', fontSize: 12, color: C.ink }}>{p.mine ? `${p.likes} ${tr('bəyənib')}` : p.likes}</Text>
            </Pressable>
          </Row>

          {p.traits.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {p.traits.map((t) => <View key={t} style={{ backgroundColor: '#FFF1E2', borderRadius: 20, paddingHorizontal: 11, paddingVertical: 6 }}><Text style={{ color: '#A55C12', fontWeight: '800', fontSize: 12.5 }}>{tr(t)}</Text></View>)}
            </View>
          ) : null}

          {p.mine ? <PetOwnerStats p={p} onChanged={reload} /> : null}

          <Card>
            {facts.map(([k, v]) => (
              <Row key={k}><Text style={{ color: C.muted, width: 92 }}>{k}</Text><Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{v}</Text></Row>
            ))}
            {p.marks ? <Row><Text style={{ color: C.muted, width: 92 }}>{tr('Fərqli nişanı')}</Text><Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{p.marks}</Text></Row> : null}
          </Card>

          {p.mate ? (
            <Card style={{ backgroundColor: '#FCE8F0' }}>
              <Row style={{ gap: 6 }}>
                <Ionicons name="heart" size={18} color="#D6457A" />
                <Text style={{ fontWeight: '900', color: '#D6457A', fontSize: 15 }}>{tr('Cüt axtarır')}</Text>
                {p.mate.vax ? <Text style={{ color: C.green, fontWeight: '800', fontSize: 12 }}>· {tr('peyvəndli')}</Text> : null}
              </Row>
              {p.mate.note ? <Text style={{ color: C.ink2 }}>{p.mate.note}</Text> : null}
            </Card>
          ) : null}

          {p.story ? (
            <Card>
              <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>📖 {tr('Hekayəsi')}</Text>
              <Text style={{ color: C.ink2, fontSize: 15, lineHeight: 22 }}>{p.story}</Text>
            </Card>
          ) : null}

          {(p.mine || isAdmin) && (p.chip || p.vaccine_at) ? (
            <Card style={{ backgroundColor: C.tealSoft }}>
              <Text style={{ fontWeight: '900', color: C.teal }}>🔒 {tr('Yalnız siz görürsünüz')}</Text>
              {p.chip ? <Text style={{ color: C.ink }}>{tr('Çip')}: {p.chip}</Text> : null}
              {p.vaccine_at ? <Text style={{ color: C.ink }}>{tr('Son peyvənd')}: {new Date(p.vaccine_at).toLocaleDateString('az')}</Text> : null}
            </Card>
          ) : null}

          <Card onPress={() => router.push(`/user/${p.owner.id}`)}>
            <Row>
              <Avatar name={p.owner.name} url={p.owner.avatar} size={46} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Sahibi')}</Text>
                <Row style={{ gap: 4 }}><Text style={{ fontWeight: '900', color: C.ink, fontSize: 15 }}>{p.owner.name}</Text><VerifiedTick on={p.owner.verified} /></Row>
                {p.owner.building ? <Text style={{ color: C.muted, fontSize: 12 }}>🏢 {p.owner.building}</Text> : null}
              </View>
              {!p.mine ? <Btn title={tr('Yaz')} icon="chatbubble" kind="soft" onPress={() => openChat(p.owner.id)} /> : null}
            </Row>
          </Card>

          <PetComments p={p} onChanged={reload} />

          {p.mine ? (
            <Btn title={p.buddy ? `✓ ${p.name} ${tr('asistanınızdır — söhbətə keç')}` : `🐾 ${p.name} ${tr('asistanım olsun')}`} kind={p.buddy ? 'ghost' : 'soft'}
              onPress={() => (p.buddy ? router.push('/ai') : rpc('buddy_set', { p_pet: p.id }).then(() => router.push('/ai')).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)))} />
          ) : null}
          {p.mine && !p.mate && p.species !== 'fish' ? <Btn title={`💞 ${tr('Cüt axtarıram')}`} kind="ghost" onPress={() => router.push('/pets?tab=mate')} /> : null}
          {p.mine ? <Btn title={`⏰ ${tr('Qayğı vaxtları və xatırlatmalar')}`} kind="ghost" onPress={() => router.push(`/pets/care?id=${p.id}`)} /> : null}
          {p.mine ? (
            p.alert ? (
              <Btn title={tr('İtki elanına bax')} icon="alert-circle" kind="danger" onPress={() => router.push(`/pets/alert/${p.alert}`)} />
            ) : (
              <Btn title={`🚨 ${p.name} ${tr('itib — hamıya xəbər ver')}`} kind="danger" onPress={() => router.push(`/pets/alert/new?pet=${p.id}`)} />
            )
          ) : null}
          <Btn title={tr('Paylaş')} icon="share-outline" kind="ghost" onPress={() => shareItem(`${sp.emoji} ${p.name} — MİDA-nın balaca sakini`, `pets/${p.id}`)} />
          {p.mine || isAdmin ? (
            <Btn title={tr('Sil')} icon="trash-outline" kind="ghost" onPress={() => confirm(tr('Silinsin?'), `${p.name} ${tr('qalereyadan silinəcək. Şəkillər də silinir.')}`, () => rpc('pet_delete', { p_id: p.id }).then(() => router.back()).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message)), tr('Sil'))} />
          ) : null}
          <View style={{ height: 20 }} />
        </View>
      </Screen>
      {view != null ? <ImageViewer urls={p.photos} index={view} visible onClose={() => setView(null)} /> : null}
    </>
  );
}

