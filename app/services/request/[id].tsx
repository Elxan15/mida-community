import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Avatar, Badge, Btn, Card, Empty, Field, Loading, Note, Photo, Row, Screen, StarPicker, Stars, Title, s, goBack } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc, shareItem } from '@/lib/api';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { REQUEST_STATUS } from '@/lib/labels';
import { ago, money } from '@/lib/format';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import type { Offer, Person, Pro, ServiceRequest } from '@/lib/types';

type Contact = { customer: { id: string; name: string; phone: string; building: string | null; apartment: string | null }; pro: { id: string; name: string; phone: string }; price: number | null };

export default function RequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile, pro, isAdmin } = useAuth();
  const g = useGeo();
  const [price, setPrice] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, loading, reload } = useLoad(async () => {
    const r = await supabase.from('service_requests').select('*').eq('id', Number(id)).maybeSingle();
    const req = r.data as ServiceRequest | null;
    if (!req) return null;
    const [offers, cat, rev] = await Promise.all([
      supabase.from('service_offers').select('*').eq('request_id', req.id).order('price', { ascending: true, nullsFirst: false }),
      supabase.from('service_categories').select('name').eq('id', req.category_id).maybeSingle(),
      supabase.from('service_reviews').select('id').eq('request_id', req.id).maybeSingle(),
    ]);
    const offs = (offers.data as Offer[]) || [];
    const ids = [req.customer_id, ...offs.map((o) => o.pro_id)];
    const [ppl, pros] = await Promise.all([
      supabase.from('people').select('*').in('id', ids),
      supabase.from('pros').select('*').in('user_id', offs.map((o) => o.pro_id)),
    ]);
    let contact: Contact | null = null;
    if (req.chosen_offer) contact = await rpc<Contact>('request_contact', { p_request: req.id }).catch(() => null);
    return {
      req,
      offers: offs,
      cat: (cat.data as { name: string } | null)?.name || '',
      reviewed: !!rev.data,
      people: Object.fromEntries(((ppl.data as Person[]) || []).map((p) => [p.id, p])),
      pros: Object.fromEntries(((pros.data as Pro[]) || []).map((p) => [p.user_id, p])),
      contact,
    };
  }, [id]);

  if (loading) return <Loading />;
  if (!data) return <Screen><Stack.Screen options={{ title: 'Sorğu' }} /><Empty text="Sorğu tapılmadı və ya sizə görünmür" /></Screen>;
  const { req, offers } = data;
  const isCustomer = req.customer_id === profile?.id;
  const myOffer = offers.find((o) => o.pro_id === profile?.id);
  const isChosenPro = !!myOffer && myOffer.id === req.chosen_offer;
  const st = REQUEST_STATUS[req.status];
  const customer = data.people[req.customer_id];

  const act = async (fn: () => Promise<unknown>, ok?: string) => {
    setBusy(true);
    try {
      await fn();
      if (ok) Alert.alert(ok);
      reload();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const sendOffer = () => {
    const p = price.replace(',', '.').trim();
    if (p && isNaN(Number(p))) return Alert.alert('Qiyməti rəqəmlə yazın');
    act(() => rpc('send_offer', { p_request: req.id, p_price: p ? Number(p) : null, p_note: note }), 'Təklifiniz göndərildi ✅');
  };

  return (
    <Screen onRefresh={reload}>
      <Stack.Screen options={{ title: data.cat || 'Sorğu' }} />
      <Card>
        <Row>
          <Badge text={st.label} tone={st.tone} />
          {req.verified ? <Badge text="QR ilə təsdiqlənib" tone="green" /> : null}
          <View style={{ flex: 1 }} />
          <Text style={s.muted}>{ago(req.created_at)}</Text>
        </Row>
        <Text style={[s.h1, { fontSize: 22 }]}>{req.title}</Text>
        {req.details ? <Text style={s.body}>{req.details}</Text> : null}
        <Photo uri={req.photo_url} h={220} />
        <Row style={{ flexWrap: 'wrap', gap: 8 }}>
          {req.when_text ? <Badge text={`🕒 ${req.when_text}`} tone="gray" /> : null}
          {req.budget ? <Badge text={`💰 ${req.budget}`} tone="gray" /> : null}
          {req.building_id ? <Badge text={`📍 ${g.fullName(req.building_id)}`} tone="gray" /> : req.area_id ? <Badge text={`📍 ${g.areaName(req.area_id)}`} tone="gray" /> : null}
        </Row>
        {!isCustomer && req.building_id ? (
          <Btn title="Binanı xəritədə gör / yol" kind="soft" icon="map" onPress={() => router.push({ pathname: '/(tabs)/map', params: { b: String(req.building_id) } })} />
        ) : null}
        {!isCustomer && customer ? <Text style={s.muted}>Sifarişçi: {customer.full_name}</Text> : null}
      </Card>

      {data.contact && (isCustomer || isChosenPro || isAdmin) ? (
        <Card style={{ backgroundColor: C.greenSoft }}>
          <Text style={s.title}>Razılaşma ✅</Text>
          {(() => {
            const other = isCustomer ? data.contact.pro : data.contact.customer;
            return (
              <>
                <Text style={s.body}>
                  {isCustomer ? 'Usta' : 'Müştəri'}: <Text style={{ fontWeight: '800' }}>{other.name}</Text> · {prettyPhone(other.phone)}
                </Text>
                {!isCustomer && (data.contact.customer.building || data.contact.customer.apartment) ? (
                  <Text style={s.body}>Ünvan: {req.building_id ? g.fullName(req.building_id) : data.contact.customer.building}{data.contact.customer.apartment ? `, mənzil ${data.contact.customer.apartment}` : ''}</Text>
                ) : null}
                {data.contact.price ? <Text style={s.body}>Razılaşdırılan qiymət: {money(data.contact.price)}</Text> : null}
                <Row>
                  <Btn title="Zəng" icon="call" onPress={() => call(other.phone)} style={{ flex: 1 }} />
                  <Btn title="WhatsApp" icon="logo-whatsapp" kind="ghost" onPress={() => whatsapp(other.phone, `Salam! MIDA Community: "${req.title}"`)} style={{ flex: 1 }} />
                </Row>
              </>
            );
          })()}
        </Card>
      ) : null}

      {isCustomer ? (
        <>
          {req.status === 'assigned' ? (
            <Card>
              <Text style={s.title}>İş bitəndə</Text>
              <Note icon="qr-code-outline">Ustaya Sakin kartınızın QR kodunu göstərin — o oxudanda iş avtomatik təsdiqlənir və qiymətləndirmə açılır.</Note>
              <Btn title="Sakin kartını göstər" icon="qr-code" onPress={() => router.push('/card')} />
              <Text style={s.muted}>Qiymətləndirmə yalnız QR ilə təsdiqlənmiş işdən sonra mümkündür — belə reytinq saxta ola bilməz.</Text>
            </Card>
          ) : null}
          {req.status === 'done' && req.verified && !data.reviewed ? (
            <Btn title="Xidməti qiymətləndir ⭐" kind="yellow" onPress={() => router.push(`/services/review/${req.id}`)} />
          ) : null}
          {req.status === 'open' ? (
            <>
              <Title>Təkliflər ({offers.filter((o) => o.status === 'sent').length})</Title>
              {offers.filter((o) => o.status === 'sent').map((o) => {
                const p = data.people[o.pro_id];
                const pr = data.pros[o.pro_id];
                return (
                  <Card key={o.id}>
                    <Row>
                      <Avatar name={p?.full_name} url={p?.avatar_url} />
                      <View style={{ flex: 1 }}>
                        <Text style={s.title} onPress={() => router.push(`/services/pro/${o.pro_id}`)}>{p?.full_name || 'Usta'} ›</Text>
                        <Row style={{ gap: 6 }}>
                          <Stars value={pr?.rating_avg || 0} />
                          <Text style={s.muted}>{pr?.rating_count ? Number(pr.rating_avg).toFixed(1) : 'yeni'} · {pr?.jobs_done || 0} iş</Text>
                        </Row>
                      </View>
                      <Text style={{ fontSize: 20, fontWeight: '900', color: C.teal }}>{o.price ? money(o.price) : 'Razılaşma'}</Text>
                    </Row>
                    {o.note ? <Text style={s.body}>“{o.note}”</Text> : null}
                    <Btn title="Bu təklifi qəbul et" loading={busy} onPress={() => confirm('Təklifi qəbul edirsiniz?', 'Digər təkliflər bağlanacaq, nömrələriniz qarşılıqlı açılacaq.', () => act(() => rpc('accept_offer', { p_offer: o.id })), 'Qəbul et', false)} />
                  </Card>
                );
              })}
              {!offers.filter((o) => o.status === 'sent').length ? <Empty icon="hourglass-outline" text="Ustalara bildiriş getdi. Təklif gələn kimi sizə bildiriş gələcək." /> : null}
            </>
          ) : null}
          {req.status === 'open' || req.status === 'assigned' ? (
            <Btn title="Sorğunu ləğv et" kind="ghost" icon="close-circle" onPress={() => confirm('Sorğunu ləğv edirsiniz?', '', () => act(() => rpc('cancel_request', { p_request: req.id })))} />
          ) : null}
          <Btn title="WhatsApp-da paylaş" kind="soft" icon="logo-whatsapp" onPress={() => shareItem(`🔧 ${data.cat} axtarıram: ${req.title}`, `services/request/${req.id}`, true)} />
        </>
      ) : pro?.status === 'approved' ? (
        <>
          {req.status === 'open' && (!myOffer || myOffer.status === 'sent') ? (
            <Card>
              <Text style={s.title}>{myOffer ? 'Təklifinizi yeniləyin' : 'Təklif verin'}</Text>
              {myOffer ? <Text style={s.muted}>Hazırkı təklif: {myOffer.price ? money(myOffer.price) : 'razılaşma ilə'}</Text> : null}
              <Field label="Qiymət (AZN)" value={price} onChangeText={setPrice} keyboardType="decimal-pad" placeholder="Məs.: 25 (boş = razılaşma ilə)" />
              <Field label="Qeyd" value={note} onChangeText={setNote} placeholder="Məs.: 1 saata gələ bilərəm, material daxil" multiline />
              <Btn title="Təklifi göndər" icon="send" loading={busy} onPress={sendOffer} />
              {!myOffer ? (
                <Btn title="Maraqlanmıram" kind="ghost" onPress={() => act(async () => { await rpc('decline_request', { p_request: req.id }); goBack(); })} />
              ) : null}
            </Card>
          ) : null}
          {myOffer?.status === 'rejected' ? <Note icon="close-circle-outline">Müştəri başqa təklifi seçdi.</Note> : null}
          {req.status !== 'done' && customer ? <CustomerRating id={req.customer_id} /> : null}
          {isChosenPro && req.status === 'assigned' ? (
            <Btn title="İş bitdi — müştərinin QR kartını oxut" icon="qr-code" kind="yellow" onPress={() => router.push({ pathname: '/scan', params: { mode: 'job' } })} />
          ) : null}
          {isChosenPro && req.status === 'done' && req.verified && req.pro_stars == null ? <RateCustomer id={req.id} onDone={reload} /> : null}
          {isChosenPro && req.pro_stars != null ? <Note icon="star-outline">Müştərini {req.pro_stars} ulduzla qiymətləndirdiniz.</Note> : null}
        </>
      ) : null}

      {isAdmin && !isCustomer ? (
        <Btn title="Admin: sorğunu ləğv et" kind="danger" onPress={() => confirm('Ləğv edilsin?', '', () => act(() => rpc('cancel_request', { p_request: req.id })))} />
      ) : null}
    </Screen>
  );
}

function CustomerRating({ id }: { id: string }) {
  const { data } = useLoad(() => rpc<{ avg: number; count: number }>('customer_rating', { p_user: id }), [id]);
  if (!data) return null;
  return (
    <Row style={{ backgroundColor: '#fff', borderRadius: 12, padding: 10 }}>
      <Text style={[s.body, { flex: 1 }]}>Müştəri reytinqi (ustaların rəyi)</Text>
      {data.count ? <><Stars value={Number(data.avg)} /><Text style={s.muted}>{Number(data.avg).toFixed(1)} · {data.count}</Text></> : <Text style={s.muted}>hələ yoxdur</Text>}
    </Row>
  );
}

function RateCustomer({ id, onDone }: { id: number; onDone: () => void }) {
  const [stars, setStars] = useState(0);
  const [c, setC] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <StarPicker label="Müştərini qiymətləndirin" value={stars} onChange={setStars} />
      <Field label="Qeyd (istəyə görə)" value={c} onChangeText={setC} />
      <Btn title="Göndər" disabled={!stars} loading={busy} onPress={async () => {
        setBusy(true);
        try {
          await rpc('rate_customer', { p_request: id, p_stars: stars, p_comment: c });
          onDone();
        } catch (e) {
          Alert.alert('Alınmadı', (e as Error).message);
        } finally {
          setBusy(false);
        }
      }} />
    </Card>
  );
}
