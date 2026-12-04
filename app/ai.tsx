import { useContext, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { HeaderHeightContext } from '@react-navigation/elements';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardView } from '@/components/ui';
import { rpc } from '@/lib/api';
import { call } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { DaySummary, type DaySum } from '@/components/DaySummary';

type Card = { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string; emoji?: string };
type Action = { label: string; route?: string; params?: Record<string, string>; rpc?: string; args?: Record<string, unknown>; ok?: string; ask?: string };
type Msg = { id: number; me: boolean; text: string; cards?: Card[]; actions?: Action[]; sum?: DaySum };

// Bir toxunuşla hazır suallar — yazmağa ehtiyac yoxdur
const QUICK: { e: string; t: string; q: string; c: string }[] = [
  { e: '☀️', t: 'Bu gün nə var?', q: 'xülasə', c: '#FFF4DD' },
  { e: '💧', t: 'Su var?', q: 'su', c: '#E3F0FD' },
  { e: '⚡', t: 'İşıq var?', q: 'işıq', c: '#FFF0E0' },
  { e: '🔥', t: 'Qaz var?', q: 'qaz', c: '#FDE8E8' },
  { e: '💊', t: 'Aptek', q: 'aptek', c: '#E6F6EF' },
  { e: '🛒', t: 'Market', q: 'market', c: '#EEF2FF' },
  { e: '🛠', t: 'Xidmət lazımdır', q: 'usta', c: '#E5F3F3' },
  { e: '🎁', t: 'Endirimlər', q: 'endirim', c: '#FBEAF3' },
  { e: '📞', t: 'Təcili nömrələr', q: 'nömrə qəza', c: '#F1F1F1' },
  { e: '🚗', t: 'Yolüstü', q: 'yolüstü', c: '#E8F0FE' },
];

/** MİDA Asistan — API-siz ağıllı köməkçi (niyyət + axtarış + bilik bazası) */
export default function Ai() {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sv = useRef<ScrollView>(null);
  const seq = useRef(1);
  const [menu, setMenu] = useState(true);
  const headerH = Number(useContext(HeaderHeightContext) ?? 0) || 0;

  const ask = async (raw: string, silent = false) => {
    const t = raw.trim();
    if (!t || busy) return;
    setText('');
    setMenu(false);
    if (!silent) setMsgs((m) => [...m, { id: seq.current++, me: true, text: t === 'xülasə' ? tr('Bu gün nə var?') : t }]);
    setBusy(true);
    // "Bu gün nə var?" — səliqəli xülasə kartı
    if (/^(xülasə|xulase|bu gün nə var\??|bugun ne var\??|bu gün|bugün)$/i.test(t)) {
      try {
        const d = await rpc<DaySum>('my_day_summary');
        Haptics.selectionAsync().catch(() => null);
        setMsgs((m) => [...m, { id: seq.current++, me: false, text: '', sum: d }]);
        setBusy(false);
        return;
      } catch {
        /* köhnə yol ilə davam */
      }
    }
    try {
      const r = await rpc<{ reply: string; cards: Card[]; actions: Action[] }>('ai_ask', { p_text: t });
      Haptics.selectionAsync().catch(() => null);
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: r.reply, cards: r.cards, actions: r.actions }]);
    } catch (e) {
      setMsgs((m) => [...m, { id: seq.current++, me: false, text: 'Bağlantı alınmadı. İnterneti yoxlayıb yenidən yazın.' }]);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    // açılanda yalnız salam + hazır suallar; xülasə istifadəçi basanda göstərilir
    ask('salam', true).then(() => setMenu(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80); }, [msgs.length, busy]);

  const doAction = (a: Action) => {
    if (a.ask) return ask(a.ask);
    if (a.rpc) return rpc(a.rpc, a.args || {}).then(() => Alert.alert(a.ok || 'Hazırdır ✅')).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
    if (a.route) router.push((a.params ? { pathname: a.route, params: a.params } : a.route) as never);
  };
  // mesajı sil (uzun bas) və ya bütün söhbəti təmizlə
  const removeMsg = (id: number) =>
    Alert.alert(tr('Mesaj silinsin?'), '', [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Sil'), style: 'destructive', onPress: () => setMsgs((m) => m.filter((x) => x.id !== id)) },
    ]);
  const clearAll = () =>
    Alert.alert(tr('Söhbət təmizlənsin?'), tr('Bütün mesajlar silinəcək.'), [
      { text: tr('Ləğv et'), style: 'cancel' },
      { text: tr('Təmizlə'), style: 'destructive', onPress: () => { setMsgs([]); setMenu(true); } },
    ]);
  const openCard = (c: Card) => {
    if (c.type === 'place') router.push(`/place/${c.id}`);
    else if (c.type === 'pro') router.push(`/services/pro/${c.id}`);
    else if (c.sub) call(c.sub);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['bottom']}>
    <KeyboardView offset={headerH}>
      <Stack.Screen
        options={{
          title: tr('MİDA Asistan'),
          headerRight: () =>
            msgs.length > 1 ? (
              <Pressable onPress={clearAll} hitSlop={10} accessibilityLabel={tr('Söhbəti təmizlə')} style={{ paddingHorizontal: 6 }}>
                <Ionicons name="trash-outline" size={21} color={C.ink} />
              </Pressable>
            ) : null,
        }}
      />
      <ScrollView ref={sv} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 4 }}>
          <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: C.teal, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="sparkles" size={21} color={C.yellow} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, fontWeight: '900', fontSize: 16 }}>{tr('MİDA Asistan')}</Text>
            <Text style={{ color: C.muted, fontSize: 12 }}>{tr('Bir toxunuşla soruşun · mesajı silmək üçün üzərinə basıb saxlayın')}</Text>
          </View>
        </View>
        {msgs.map((m) => (
          <View key={m.id} style={{ alignItems: m.me ? 'flex-end' : 'flex-start', gap: 6 }}>
            {m.sum ? <DaySummary d={m.sum} /> : null}
            {m.text ? (
            <Pressable onLongPress={() => removeMsg(m.id)} delayLongPress={350} style={{ maxWidth: '88%', backgroundColor: m.me ? C.dark : '#fff', borderRadius: 20, borderBottomRightRadius: m.me ? 6 : 20, borderBottomLeftRadius: m.me ? 20 : 6, padding: 13, borderWidth: m.me ? 0 : 1, borderColor: '#EEEAE1' }}>
              <Text style={{ color: m.me ? '#fff' : C.ink, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
            </Pressable>
            ) : null}
            {m.cards?.map((c) => (
              <Pressable key={c.type + c.id} onPress={() => openCard(c)} style={{ width: '88%', backgroundColor: '#fff', borderRadius: 14, padding: 12, flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: C.line }}>
                <Text style={{ fontSize: 22 }}>{c.emoji || '•'}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '800', color: C.ink }} numberOfLines={1}>{c.title}</Text>
                  {c.sub ? <Text style={{ color: C.muted }} numberOfLines={1}>{c.sub}</Text> : null}
                </View>
                <Ionicons name={c.type === 'phone' ? 'call' : 'chevron-forward'} size={18} color={C.teal} />
              </Pressable>
            ))}
            {m.actions?.length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, maxWidth: '92%' }}>
                {m.actions.map((a) => (
                  <Pressable key={a.label} onPress={() => doAction(a)} style={{ backgroundColor: C.tealSoft, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }}>
                    <Text style={{ color: C.teal, fontWeight: '800' }}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
          </View>
        ))}
        {busy ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color={C.teal} /><Text style={{ color: C.muted }}>{tr('MİDA Asistan düşünür…')}</Text></View> : null}
        {menu && !busy ? (
          <View style={{ gap: 8, marginTop: 4 }}>
            <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{tr('HAZIR SUALLAR')}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {QUICK.map((x) => (
                <Pressable
                  key={x.q}
                  onPress={() => ask(x.q)}
                  style={({ pressed }) => [{ width: '48.5%', backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#EEEAE1', paddingVertical: 11, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }, pressed && { backgroundColor: x.c }]}
                  accessibilityRole="button"
                >
                  <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: x.c, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 17 }}>{x.e}</Text></View>
                  <Text style={{ flex: 1, color: C.ink, fontWeight: '800', fontSize: 13.5 }} numberOfLines={2}>{tr(x.t)}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : !busy && msgs.length > 1 ? (
          <Pressable onPress={() => setMenu(true)} style={{ alignSelf: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' }}>
            <Text style={{ color: C.teal, fontWeight: '800' }}>＋ {tr('Başqa sual')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, alignItems: 'flex-end' }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={tr('Sualınızı yazın…')}
          placeholderTextColor="#98A5A4"
          multiline
          onSubmitEditing={() => ask(text)}
          style={{ flex: 1, maxHeight: 110, backgroundColor: C.bg, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: C.ink }}
        />
        <Pressable onPress={() => ask(text)} disabled={!text.trim() || busy} style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: text.trim() ? C.teal : C.line, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={tr('Göndər')}>
          <Ionicons name="arrow-up" size={22} color="#fff" />
        </Pressable>
      </View>
    </KeyboardView>
    </SafeAreaView>
  );
}
