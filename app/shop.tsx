import { useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Chip, Field, Loading, Row, Screen } from '@/components/ui';
import { Sheet } from '@/components/Sheet';
import { FramedAvatar } from '@/components/TrustBadge';
import { useLoad } from '@/lib/hooks';
import { rpc, thumbOf } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { FRAMES, levelOf, type MyShop, type ShopItem } from '@/lib/trust';
import { speciesOf, type Pet } from '@/lib/pets';
import { logQuiet } from '@/lib/errors';

const SECTIONS: { key: ShopItem['section']; title: string; sub: string }[] = [
  { key: 'look', title: '✨ Görünüş', sub: 'Profilinizi və heyvanınızı fərqləndirin' },
  { key: 'voice', title: '📣 Səsinizi çatdırın', sub: 'Vacib sözünüz hamıya çatsın' },
  { key: 'kind', title: '🤝 Qonşuluq', sub: 'Bonusla təşəkkür edin' },
];

type Ask = null | 'pet_star' | 'push_building' | 'pin_post' | 'incident_now' | 'gift';
type Person = { id: string; full_name: string; avatar_url: string | null };

/** 🛍 Bonus dükanı — bonusla bir dəfəlik alınan imkanlar */
export default function Shop() {
  const { profile, refresh } = useAuth();
  const { data: s, reload } = useLoad(() => rpc<MyShop>('my_shop'));
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  // seçimlər üçün siyahılar
  const [pets, setPets] = useState<Pet[]>([]);
  const [posts, setPosts] = useState<{ id: number; title: string | null; body: string | null; created_at: string }[]>([]);
  const [incs, setIncs] = useState<{ id: number; title: string | null; kind: string; created_at: string }[]>([]);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [to, setTo] = useState<Person | null>(null);
  const [amount, setAmount] = useState(50);

  if (!s) return <Screen><Stack.Screen options={{ title: tr('Bonus dükanı') }} /><Loading /></Screen>;
  const items = s.items || [];
  const lv = levelOf(s.level);
  const premium = s.premium_until && new Date(s.premium_until) > new Date();
  const priceOf = (k: string) => items.find((i) => i.key === k)?.price ?? 0;

  const buy = async (item: string, p: Record<string, unknown> = {}, okText?: string) => {
    setBusy(true);
    try {
      await rpc('shop_buy', { p_item: item, p });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(logQuiet);
      setAsk(null); setText(''); setTo(null);
      reload(); refresh();
      Alert.alert(tr('Hazırdır ✅'), okText || tr('Alış uğurla tamamlandı.'));
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally { setBusy(false); }
  };
  const confirmBuy = (it: ShopItem, ok?: string) =>
    Alert.alert(`${it.emoji} ${tr(it.title)}`, `${it.price} ${tr('bonus xərclənəcək. Davam edək?')}`, [{ text: tr('Xeyr') }, { text: tr('Al'), onPress: () => buy(it.key, {}, ok) }]);

  const open = async (it: ShopItem) => {
    Haptics.selectionAsync().catch(logQuiet);
    if (it.key.startsWith('frame_')) {
      if (s.owned_frames.includes(it.key)) {
        await rpc('set_frame', { p_frame: s.frame === it.key ? null : it.key }).catch(logQuiet);
        return reload();
      }
      return confirmBuy(it, tr('Çərçivə profil şəklinizə taxıldı.'));
    }
    if (it.key === 'premium' || it.key === 'skip_ticket') return confirmBuy(it, it.key === 'premium' ? tr('30 gün Premium aktivdir 💎') : tr('Növbəti icma yazınız təsdiqsiz çıxacaq 🎫'));
    if (it.key === 'poll') return router.push('/poll/new');
    if (it.key === 'pet_star') setPets((await rpc<Pet[]>('pets_mine').catch(() => [])) || []);
    if (it.key === 'pin_post') {
      const { data } = await supabase.from('posts').select('id, title, body, created_at').eq('author_id', profile?.id || '').eq('status', 'active').order('created_at', { ascending: false }).limit(10);
      setPosts((data as typeof posts) || []);
    }
    if (it.key === 'incident_now') {
      const { data } = await supabase.from('incidents').select('id, title, kind, created_at').eq('created_by', profile?.id || '').eq('status', 'pending').order('created_at', { ascending: false }).limit(10);
      setIncs((data as typeof incs) || []);
    }
    setAsk(it.key as Ask);
  };
  const search = async (v: string) => {
    setQ(v);
    if (v.trim().length < 2) return setPeople([]);
    const { data } = await supabase.from('people').select('id, full_name, avatar_url').ilike('full_name', `%${v.trim()}%`).neq('id', profile?.id || '').limit(8);
    setPeople((data as Person[]) || []);
  };

  const card = (it: ShopItem) => {
    const owned = it.key.startsWith('frame_') && s.owned_frames.includes(it.key);
    const worn = owned && s.frame === it.key;
    const f = FRAMES[it.key];
    const poor = it.price > s.points && !owned;
    const note = it.key === 'skip_ticket' && s.skip_tickets ? `${tr('Sizdə')}: ${s.skip_tickets}` : it.key === 'premium' && premium ? `${tr('Aktivdir')}: ${new Date(s.premium_until!).toLocaleDateString('az')}` : it.key === 'push_building' && s.pushed_today ? tr('Bu gün göndərilib') : null;
    return (
      <Pressable key={it.key} onPress={() => open(it)} style={({ pressed }) => [{ width: '48.5%', backgroundColor: '#fff', borderRadius: 20, borderWidth: worn ? 2 : 1, borderColor: worn ? C.green : C.line, padding: 12, gap: 6 }, pressed && { transform: [{ scale: 0.98 }] }]} accessibilityRole="button">
        <View style={{ height: 64, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: f ? f.a + '22' : it.key === 'premium' ? '#E8F4FF' : '#F6F3EC' }}>
          {f ? (
            <View style={{ padding: 3, borderRadius: 30, backgroundColor: f.a }}><View style={{ padding: 2, borderRadius: 27, backgroundColor: f.b }}><View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: '#fff' }} /></View></View>
          ) : <Text style={{ fontSize: 34 }}>{it.emoji}</Text>}
        </View>
        <Text style={{ fontWeight: '900', color: C.ink, fontSize: 14 }} numberOfLines={1}>{tr(it.title)}</Text>
        <Text style={{ color: C.muted, fontSize: 11.5, lineHeight: 15, minHeight: 45 }} numberOfLines={3}>{tr(it.sub)}</Text>
        {note ? <Text style={{ color: C.green, fontWeight: '800', fontSize: 11 }}>{note}</Text> : null}
        <View style={{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, backgroundColor: owned ? (worn ? C.greenSoft : C.tealSoft) : poor ? '#F1EEE7' : C.yellowSoft }}>
          <Text style={{ fontWeight: '900', fontSize: 12.5, color: owned ? (worn ? C.green : C.teal) : poor ? C.muted : '#8A5A00' }}>
            {owned ? (worn ? `✓ ${tr('Taxılıb')}` : tr('Tax')) : it.key === 'gift' ? tr('İstədiyin qədər') : `⭐ ${it.price}`}
          </Text>
        </View>
      </Pressable>
    );
  };

  return (
    <>
      <Stack.Screen options={{ title: tr('Bonus dükanı') }} />
      <Screen>
        <View style={{ backgroundColor: C.dark, borderRadius: 24, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <FramedAvatar name={profile?.full_name} url={profile?.avatar_url} size={56} look={{ frame: s.frame, premium: !!premium, level: s.level }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12, fontWeight: '800' }}>{lv.emoji} {tr(lv.name)}{premium ? tr(" · 💎 Premium") : ''}</Text>
            <Text style={{ color: '#fff', fontSize: 30, fontWeight: '900' }}>⭐ {s.points}</Text>
            <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12 }}>{tr('bonusunuz var')}</Text>
          </View>
          <Pressable onPress={() => router.push('/points')} hitSlop={8} accessibilityLabel={tr('Bonuslarım')}><Ionicons name="time-outline" size={24} color="#fff" /></Pressable>
        </View>

        {SECTIONS.map((sec) => {
          const list = items.filter((i) => i.section === sec.key);
          if (!list.length) return null;
          return (
            <View key={sec.key} style={{ gap: 8 }}>
              <View>
                <Text style={{ fontWeight: '900', fontSize: 18, color: C.ink }}>{tr(sec.title)}</Text>
                <Text style={{ color: C.muted, fontSize: 12.5 }}>{tr(sec.sub)}</Text>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between' }}>{list.map(card)}</View>
            </View>
          );
        })}

        {s.history.length ? (
          <View style={{ gap: 6 }}>
            <Text style={{ fontWeight: '900', fontSize: 16, color: C.ink }}>🧾 {tr('Alışlarım')}</Text>
            {s.history.slice(0, 8).map((h, i) => {
              const it = items.find((x) => x.key === h.item);
              return (
                <Row key={i} style={{ backgroundColor: '#fff', borderRadius: 12, padding: 10 }}>
                  <Text style={{ fontSize: 18 }}>{it?.emoji || '🛍'}</Text>
                  <Text style={{ flex: 1, color: C.ink, fontWeight: '700' }} numberOfLines={1}>{tr(it?.title || h.item)}</Text>
                  <Text style={{ color: C.muted, fontSize: 12 }}>{ago(h.at)}</Text>
                  <Text style={{ color: C.red, fontWeight: '900' }}>−{h.price}</Text>
                </Row>
              );
            })}
          </View>
        ) : null}
        <Text style={{ color: C.muted, fontSize: 12, textAlign: 'center' }}>{tr('Bonus xərcləmək titulunuzu azaltmır. Titul qazandığınız ümumi bonusla hesablanır.')}</Text>
      </Screen>

      {/* heyvana ulduz */}
      <Sheet visible={ask === 'pet_star'} onClose={() => setAsk(null)} title={`⭐ ${tr('Hansı heyvana?')}`} sub={`${priceOf('pet_star')} ${tr('bonus · 7 gün qalereyada ən yuxarıda')}`}>
        {pets.length ? pets.map((p) => (
          <Pressable key={p.id} onPress={() => buy('pet_star', { pet_id: p.id }, `${p.name} ${tr('7 gün ulduzlu olacaq ⭐')}`)} disabled={busy} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.8 }]}>
            <Image source={{ uri: thumbOf(p.photos[0]) }} style={{ width: 44, height: 44, borderRadius: 22 }} />
            <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{speciesOf(p.species).emoji} {p.name}</Text>
            <Text style={{ fontWeight: '900', color: '#8A5A00' }}>⭐ {priceOf('pet_star')}</Text>
          </Pressable>
        )) : <Btn title={tr('Əvvəlcə heyvanınızı əlavə edin')} icon="paw" onPress={() => { setAsk(null); router.push('/pets/new'); }} />}
      </Sheet>

      {/* binaya bildiriş */}
      <Sheet visible={ask === 'push_building'} onClose={() => setAsk(null)} title={`📣 ${tr('Binaya bildiriş')}`} sub={`${priceOf('push_building')} ${tr('bonus · binanızdakı hər kəsin telefonuna düşəcək · gündə 1 dəfə')}`}
        footer={<Btn title={`${tr('Göndər')} · ⭐ ${priceOf('push_building')}`} icon="megaphone" loading={busy} disabled={text.trim().length < 10} onPress={() => buy('push_building', { text }, tr('Mesajınız binaya göndərildi 📣'))} />}>
        <Field label={tr('Mesajınız')} value={text} onChangeText={setText} multiline maxLength={200} placeholder={tr('Məsələn: Sabah 10:00-da girişdə iclas var, hamınızı gözləyirik')} style={{ minHeight: 90, textAlignVertical: 'top' }} />
        <Text style={{ color: C.muted, fontSize: 12 }}>{text.length}/200 · {tr('Reklam və təhqir qadağandır — admin görür.')}</Text>
      </Sheet>

      {/* yazını yuxarıda saxla */}
      <Sheet visible={ask === 'pin_post'} onClose={() => setAsk(null)} title={`📌 ${tr('Hansı yazınız?')}`} sub={`${priceOf('pin_post')} ${tr('bonus · 24 saat lentin başında')}`}>
        {posts.length ? posts.map((p) => (
          <Pressable key={p.id} onPress={() => buy('pin_post', { post_id: p.id }, tr('Yazınız 24 saat yuxarıda qalacaq 📌'))} disabled={busy} style={({ pressed }) => [{ padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.line, gap: 2 }, pressed && { opacity: 0.8 }]}>
            <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={2}>{p.title || p.body}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{ago(p.created_at)}</Text>
          </Pressable>
        )) : <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Dərc olunmuş icma yazınız yoxdur.')}</Text>}
      </Sheet>

      {/* problemi dərhal təsdiqlə */}
      <Sheet visible={ask === 'incident_now'} onClose={() => setAsk(null)} title={`🚨 ${tr('Hansı problem?')}`} sub={`${priceOf('incident_now')} ${tr('bonus · qonşuları gözləmədən təsdiqlənir, hamıya bildiriş gedir. Yalan bildiriş üçün admin cəza verə bilər.')}`}>
        {incs.length ? incs.map((i) => (
          <Pressable key={i.id} onPress={() => buy('incident_now', { incident_id: i.id }, tr('Problem təsdiqləndi və hamıya bildiriş getdi 🚨'))} disabled={busy} style={({ pressed }) => [{ padding: 12, borderRadius: 14, borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.8 }]}>
            <Text style={{ fontWeight: '800', color: C.ink }}>{i.title || i.kind}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{ago(i.created_at)}</Text>
          </Pressable>
        )) : <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Təsdiq gözləyən probleminiz yoxdur. Əvvəlcə «Problem bildir»dən bildirin.')}</Text>}
      </Sheet>

      {/* qonşuya təşəkkür */}
      <Sheet visible={ask === 'gift'} onClose={() => { setAsk(null); setTo(null); }} title={`🙏 ${tr('Qonşuya təşəkkür')}`} sub={tr('Öz bonusunuzdan hədiyyə edin · gündə ən çoxu 1000')}
        footer={to ? <Btn title={`${to.full_name.split(' ')[0]} ${tr('üçün')} ⭐ ${amount} ${tr('göndər')}`} icon="heart" loading={busy} disabled={amount > s.points} onPress={() => buy('gift', { user_id: to.id, amount, note: text }, `${to.full_name.split(' ')[0]} ${tr('sizin hədiyyənizi aldı ❤️')}`)} /> : undefined}>
        {to ? (
          <>
            <Row>
              <Avatar name={to.full_name} url={to.avatar_url} size={40} />
              <Text style={{ flex: 1, fontWeight: '900', color: C.ink }}>{to.full_name}</Text>
              <Text onPress={() => setTo(null)} style={{ color: C.muted, fontWeight: '800' }}>{tr('Dəyiş')}</Text>
            </Row>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {[10, 50, 100, 200, 500].map((n) => <Chip key={n} label={`⭐ ${n}`} active={amount === n} onPress={() => setAmount(n)} />)}
            </View>
            <Field label={tr('Qeyd (könüllü)')} value={text} onChangeText={setText} maxLength={120} placeholder={tr('Kömək etdiyin üçün sağ ol!')} />
          </>
        ) : (
          <>
            <Field label={tr('Qonşunun adı')} value={q} onChangeText={search} placeholder={tr('Ən azı 2 hərf')} />
            {people.map((u) => (
              <Pressable key={u.id} onPress={() => setTo(u)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 12 }, pressed && { backgroundColor: C.bg }]}>
                <Avatar name={u.full_name} url={u.avatar_url} size={36} />
                <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{u.full_name}</Text>
              </Pressable>
            ))}
          </>
        )}
      </Sheet>
    </>
  );
}
