import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { KeyboardView } from '@/components/ui';
import { rpc } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { call } from '@/lib/phone';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Card = { type: 'place' | 'phone' | 'pro'; id: string; title: string; sub?: string; emoji?: string };
type Action = { label: string; route?: string; params?: Record<string, string>; rpc?: string; args?: Record<string, unknown>; ok?: string; ask?: string };
type Msg = { id: number; me: boolean; text: string; cards?: Card[]; actions?: Action[] };

const CHIPS = ['☀️ Bu günün xülasəsi', '💧 Su var?', '🔧 Usta lazımdır', '💊 Aptek', '🎁 Endirimlər', '📞 Qəza nömrələri'];
const ASK: Record<string, string> = { '☀️ Bu günün xülasəsi': 'xülasə', '💧 Su var?': 'su yoxdur', '🔧 Usta lazımdır': 'usta', '💊 Aptek': 'aptek', '🎁 Endirimlər': 'endirim', '📞 Qəza nömrələri': 'qəza nömrə' };

/** MİDA AI — API-siz ağıllı köməkçi (niyyət + axtarış + bilik bazası) */
export default function Ai() {
  const { profile } = useAuth();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const sv = useRef<ScrollView>(null);
  const seq = useRef(1);

  const ask = async (raw: string) => {
    const t = raw.trim();
    if (!t || busy) return;
    setText('');
    setMsgs((m) => [...m, { id: seq.current++, me: true, text: t }]);
    setBusy(true);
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
    ask('salam');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => { setTimeout(() => sv.current?.scrollToEnd({ animated: true }), 80); }, [msgs.length, busy]);

  const doAction = (a: Action) => {
    if (a.ask) return ask(a.ask);
    if (a.rpc) return rpc(a.rpc, a.args || {}).then(() => Alert.alert(a.ok || 'Hazırdır ✅')).catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
    if (a.route) router.push((a.params ? { pathname: a.route, params: a.params } : a.route) as never);
  };
  const openCard = (c: Card) => {
    if (c.type === 'place') router.push(`/place/${c.id}`);
    else if (c.type === 'pro') router.push(`/services/pro/${c.id}`);
    else if (c.sub) call(c.sub);
  };

  return (
    <KeyboardView>
      <Stack.Screen options={{ title: tr('MİDA AI') }} />
      <ScrollView ref={sv} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 14, gap: 10 }} keyboardShouldPersistTaps="handled">
        <View style={{ backgroundColor: C.teal, borderRadius: 20, padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 26 }}>🤖</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{tr('MİDA AI')}</Text>
            <Text style={{ color: '#D8F1EE', fontSize: 13 }}>{tr('Problem, usta, nömrə, endirim — sadəcə yazın')}</Text>
          </View>
        </View>
        {msgs.map((m) => (
          <View key={m.id} style={{ alignItems: m.me ? 'flex-end' : 'flex-start', gap: 6 }}>
            <View style={{ maxWidth: '88%', backgroundColor: m.me ? C.teal : '#fff', borderRadius: 18, borderBottomRightRadius: m.me ? 4 : 18, borderBottomLeftRadius: m.me ? 18 : 4, padding: 12, borderWidth: m.me ? 0 : 1, borderColor: C.line }}>
              <Text style={{ color: m.me ? '#fff' : C.ink, fontSize: 15, lineHeight: 21 }}>{m.text}</Text>
            </View>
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
        {busy ? <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}><ActivityIndicator color={C.teal} /><Text style={{ color: C.muted }}>{tr('MİDA AI düşünür…')}</Text></View> : null}
      </ScrollView>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, backgroundColor: C.bg }} contentContainerStyle={{ gap: 6, paddingHorizontal: 12, paddingBottom: 6 }} keyboardShouldPersistTaps="handled">
        {CHIPS.map((c) => (
          <Pressable key={c} onPress={() => ask(ASK[c] || c)} style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 }}>
            <Text style={{ color: C.ink, fontWeight: '700' }}>{c}</Text>
          </Pressable>
        ))}
      </ScrollView>
      <View style={{ flexDirection: 'row', gap: 8, padding: 10, backgroundColor: '#fff', borderTopWidth: 1, borderColor: C.line, alignItems: 'flex-end' }}>
        <TextInput
          value={text}
          onChangeText={setText}
          placeholder={`${profile?.full_name?.split(' ')[0] || ''}, nə lazımdır?`}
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
  );
}
