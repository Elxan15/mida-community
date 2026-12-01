import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Badge, Btn, Card, Empty, Field, Note, Photo, Row, Screen, Title, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { askPhoto, settings } from '@/lib/api';
import { timeStr, isFuture, dateStr, money } from '@/lib/format';
import { whatsapp } from '@/lib/phone';
import { C } from '@/lib/theme';
import type { Place } from '@/lib/types';

type Scan = { id: number; place_id: number; amount: number | null; points: number; created_at: string; user_id: string };

export default function Partner() {
  const { profile } = useAuth();
  const { data, reload } = useLoad(async () => {
    const [pl, sc] = await Promise.all([
      supabase.from('places').select('*').eq('owner_id', profile?.id || ''),
      supabase.from('card_scans').select('*').eq('scanner_id', profile?.id || '').eq('kind', 'partner').order('created_at', { ascending: false }).limit(50),
    ]);
    return { places: (pl.data as Place[]) || [], scans: (sc.data as Scan[]) || [] };
  });
  const today = (data?.scans || []).filter((x) => new Date(x.created_at).toDateString() === new Date().toDateString());
  const month = (data?.scans || []).filter((x) => new Date(x.created_at).getMonth() === new Date().getMonth());

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: 'Partnyor paneli' }} />
      {!data?.places.length ? (
        <>
          <Empty icon="storefront-outline" text="Hesabınıza hələ obyekt bağlanmayıb." />
          <Btn title="Adminə yaz" icon="logo-whatsapp" onPress={async () => whatsapp((await settings()).admin_phone, `Salam! Obyektimi MIDA Community-də hesabıma bağlamaq istəyirəm. Ad: ${profile?.full_name}`)} />
        </>
      ) : (
        <>
          <Btn title="Sakin kartını oxut" icon="scan" kind="yellow" onPress={() => router.push({ pathname: '/scan', params: { mode: 'partner' } })} />
          <Row>
            <Card style={{ flex: 1, alignItems: 'center' }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{today.length}</Text><Text style={s.muted}>bu gün</Text></Card>
            <Card style={{ flex: 1, alignItems: 'center' }}><Text style={{ fontSize: 24, fontWeight: '900' }}>{month.length}</Text><Text style={s.muted}>bu ay</Text></Card>
            <Card style={{ flex: 1, alignItems: 'center' }}><Text style={{ fontSize: 20, fontWeight: '900' }}>{money(month.reduce((a, x) => a + Number(x.amount || 0), 0))}</Text><Text style={s.muted}>ay dövriyyə</Text></Card>
          </Row>
          {data.places.map((p) => <PlaceEditor key={p.id} p={p} onSaved={reload} />)}
          <Title>Son oxutmalar</Title>
          {data.scans.slice(0, 20).map((x) => (
            <Row key={x.id} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 10 }}>
              <Text style={{ flex: 1, color: C.ink }}>{data.places.find((p) => p.id === x.place_id)?.name}</Text>
              {x.amount ? <Text style={{ fontWeight: '800' }}>{money(x.amount)}</Text> : null}
              <Text style={s.muted}>{timeStr(x.created_at)}</Text>
            </Row>
          ))}
          {!data.scans.length ? <Text style={s.muted}>Hələ kart oxudulmayıb</Text> : null}
        </>
      )}
      <Note icon="megaphone-outline">“Seçilmiş partnyor” statusu ilə obyektiniz xəritədə böyük, ana səhifədə ilk görünür. Ətraflı üçün adminlə əlaqə saxlayın.</Note>
    </Screen>
  );
}

function PlaceEditor({ p, onSaved }: { p: Place; onSaved: () => void }) {
  const { profile } = useAuth();
  const [disc, setDisc] = useState(p.discount_text || '');
  const [desc, setDesc] = useState(p.description || '');
  const [hours, setHours] = useState(p.hours || '');
  const [phone, setPhone] = useState(p.phone || '');
  const [wa, setWa] = useState(p.whatsapp || '');
  const [ig, setIg] = useState(p.instagram || '');
  const [photos, setPhotos] = useState<string[]>(p.photos || []);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await supabase
      .from('places')
      .update({ discount_text: disc.trim() || null, description: desc.trim() || null, hours: hours.trim() || null, phone: phone.trim() || null, whatsapp: wa.trim() || null, instagram: ig.trim() || null, photos })
      .eq('id', p.id);
    setBusy(false);
    if (error) Alert.alert('Alınmadı', error.message);
    else {
      Alert.alert('Yadda saxlandı ✅');
      onSaved();
    }
  };
  return (
    <Card>
      <Row>
        <Text style={[s.title, { flex: 1 }]}>{p.name}</Text>
        {isFuture(p.featured_until) ? <Badge text={`⭐ ${dateStr(p.featured_until)}-dək`} tone="yellow" /> : null}
      </Row>
      <Field label="Sakinlərə endirim" value={disc} onChangeText={setDisc} placeholder="Məs.: MİDA sakinlərinə 10% endirim" />
      <Field label="Təsvir" value={desc} onChangeText={setDesc} multiline />
      <Field label="İş saatları" value={hours} onChangeText={setHours} placeholder="09:00–23:00" />
      <Field label="Telefon" value={phone} onChangeText={setPhone} keyboardType="phone-pad" />
      <Field label="WhatsApp" value={wa} onChangeText={setWa} keyboardType="phone-pad" />
      <Field label="Instagram" value={ig} onChangeText={setIg} placeholder="@ad" autoCapitalize="none" />
      {photos.map((u) => (
        <View key={u} style={{ gap: 4 }}>
          <Photo uri={u} h={140} />
          <Text style={{ color: C.red, fontWeight: '700' }} onPress={() => setPhotos(photos.filter((x) => x !== u))}>Şəkli sil</Text>
        </View>
      ))}
      <Btn title="Şəkil əlavə et" kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'place', (u) => setPhotos([...photos, u]))} />
      <Btn title="Yadda saxla" onPress={save} loading={busy} />
    </Card>
  );
}
