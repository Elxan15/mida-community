import { useRef, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Field, Note, Photo, Screen, Toggle, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto } from '@/lib/api';
import { POST_KINDS, postKind } from '@/lib/labels';
import { modOn, useModules } from '@/lib/orders';
import { C } from '@/lib/theme';
import type { Post } from '@/lib/types';
import { tr } from '@/lib/i18n';

/** Hazır şablonlar — sakin boş səhifə qarşısında qalmasın */
const TEMPLATES: { key: string; e: string; label: string; kind: Post['kind']; title: string; body: string }[] = [
  { key: 'rent', e: '🏠', label: 'Kirayə', kind: 'fikir', title: 'Kirayə verilir: ', body: 'Neçə otaq: \nMərtəbə: \nQiymət (ay): \nNə vaxtdan: \nƏlaqə: ' },
  { key: 'sale', e: '🏷', label: 'Satış', kind: 'fikir', title: 'Satıram: ', body: 'Nə: \nVəziyyəti: \nQiymət: \nHaradan götürmək olar: ' },
  { key: 'lost', e: '🔎', label: 'İtən əşya', kind: 'itdi', title: 'İtib: ', body: 'Nə itib: \nHarada və nə vaxt: \nTapan zəng etsin və ya yazsın 🙏' },
  { key: 'gift', e: '🎁', label: 'Hədiyyə', kind: 'paylas', title: 'Hədiyyə: ', body: 'Nə: \nVəziyyəti: \nHaradan götürmək olar: ' },
];

const low = (t: string) => t.toLocaleLowerCase('az');
const has = (t: string, words: string[]) => words.some((w) => t.includes(w));
/** Mətn alqı-satqıya oxşayırmı: «satıram», «alıram», «kirayə»… → { deal, kind } */
function marketGuess(text: string): { deal: 'sale' | 'rent' | 'buy'; kind: 'estate' | 'auto' | 'part' | null } | null {
  const t = low(text);
  const deal = has(t, ['alıram', 'alırıq', 'alınır', 'almaq istəyirəm']) ? 'buy'
    : has(t, ['kirayə', 'kiraye', 'icarə', 'icare']) ? 'rent'
      : has(t, ['satıram', 'satılır', 'satiram', 'satilir', 'satırıq', 'satış']) ? 'sale' : null;
  if (!deal) return null;
  const kind = has(t, ['mənzil', 'menzil', 'otaq', 'kirayə', 'kiraye', 'həyət evi', 'torpaq', 'ofis', 'qaraj', 'obyekt', 'ev ']) ? 'estate'
    : has(t, ['təkər', 'teker', 'disk', 'akkumulyator', 'ehtiyat', 'şin', 'aksesuar']) ? 'part'
      : has(t, ['maşın', 'masin', 'avtomobil', 'avto', 'sedan', 'motor', 'probeq', ' km']) ? 'auto' : null;
  return { deal, kind };
}

export default function NewPost() {
  const { profile, isAdmin } = useAuth();
  const [urgent, setUrgent] = useState(false);
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<Post['kind']>((params.kind as Post['kind']) || 'fikir');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [noMarket, setNoMarket] = useState(false);
  const mods = useModules();
  const k = postKind(kind);

  const toMarket = (lk: 'estate' | 'auto' | 'part', deal: string) => {
    const d = lk === 'estate' ? deal : deal === 'rent' ? 'sale' : deal;
    router.replace({ pathname: '/emlak/edit', params: { kind: lk, deal: d, title: title.trim(), description: body.trim() } });
  };
  /** «Bunu Alqı-satqıya qoyaq?» — true qaytarırsa, sual göstərilib, göndərmə dayanır */
  const askMarket = () => {
    if (noMarket || kind === 'itdi' || kind === 'tapildi') return false;
    const g = marketGuess(`${title} ${body} `);
    if (!g) return false;
    const kinds = (['estate', 'auto', 'part'] as const).filter((x) => modOn(mods, x));
    if (!kinds.length) return false;
    const here = { text: tr('Xeyr, burada paylaş'), style: 'cancel' as const, onPress: () => { setNoMarket(true); setTimeout(() => submit(true), 0); } };
    const msg = tr('Alqı-satqıda elanı daha çox qonşu görür, qiymətə və binaya görə axtarır. Yazdıqlarınız forma köçürüləcək.');
    if (g.kind && kinds.includes(g.kind)) {
      Alert.alert(tr('Bunu Alqı-satqıya qoyaq?'), msg, [here, { text: tr('Bəli, elan aç'), onPress: () => toMarket(g.kind!, g.deal) }]);
    } else {
      Alert.alert(tr('Bunu Alqı-satqıya qoyaq?'), msg, [
        here,
        ...kinds.filter((x) => x !== 'part').slice(0, 2).map((x) => ({ text: x === 'estate' ? tr('Əmlak elanı') : tr('Avto elanı'), onPress: () => toMarket(x, g.deal) })),
      ]);
    }
    return true;
  };

  /** Yazılana görə daha uyğun bölmə: «Fikir»də qalıbsa, amma mətn «itib», «tapdım», «lazımdır»… deyirsə */
  const kindGuess = (): Post['kind'] | null => {
    if (kind !== 'fikir' || kindAsked.current) return null;
    const t = ` ${title} ${body} `.toLocaleLowerCase('az');
    const has = (ws: string[]) => ws.some((w) => t.includes(w));
    if (has(['itib', 'itirdim', 'itirmişəm', 'itkin', 'tapılmır'])) return 'itdi';
    if (has(['tapdım', 'tapmışam', 'tapılıb', 'kimindir', 'sahibi tapılsın'])) return 'tapildi';
    if (has(['hədiyyə', 'pulsuz verirəm', 'verirəm götürün', 'kimə lazımdırsa'])) return 'paylas';
    if (has(['lazımdır', 'kömək edin', 'kömək lazım', 'kimdə var', 'borc verə'])) return 'komek';
    return null;
  };
  // ref: Alert-dən sonra submit köhnə closure ilə çağırılır, state hələ yenilənməmiş olur
  const kindAsked = useRef(false);
  const phoneOk = useRef(false);

  const submit = async (skipAsk = false) => {
    if (title.trim().length < 3) return Alert.alert(tr('Başlıq yazın'));
    if (/^\+?[0-9][0-9 ()\-]{6,}$/.test(title.trim())) return Alert.alert(tr('Başlıqda telefon nömrəsi var'), tr('Klaviatura nömrənizi təklif edib. Başlığı sözlə yazın.'));
    const g = kindGuess();
    if (g) {
      const gl = postKind(g);
      Alert.alert(tr('Bölməni dəyişək?'), tr('Yazdığınız «{k}» bölməsinə daha uyğun görünür. Orada qonşulara bildiriş gedir.').replace('{k}', tr(gl.label)), [
        { text: tr('Xeyr, belə qalsın'), style: 'cancel', onPress: () => { kindAsked.current = true; setTimeout(() => submit(skipAsk), 0); } },
        { text: tr('Bəli, dəyiş'), onPress: () => { kindAsked.current = true; setKind(g); } },
      ]);
      return;
    }
    if (!phoneOk.current && /(\+?994|\b0)[\s\-()]*(\d[\s\-()]*){8,9}\b/.test(`${title} ${body}`)) {
      Alert.alert(tr('Nömrəniz hamıya görünəcək'), tr('Elanda telefon nömrəsi var. Qonşular sizə tətbiqdə də yaza bilər.'), [
        { text: tr('Düzəldim'), style: 'cancel' },
        { text: tr('Belə paylaş'), onPress: () => { phoneOk.current = true; setTimeout(() => submit(skipAsk), 0); } },
      ]);
      return;
    }
    if (!skipAsk && askMarket()) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('posts')
      .insert({ kind, title: title.trim(), body: body.trim() || null, photo_url: photo, author_id: profile!.id, ...(isAdmin && urgent ? { urgent: true } : {}) })
      .select('id, status')
      .single();
    setBusy(false);
    if (error) return Alert.alert(tr('Göndərilmədi'), error.message);
    const d = data as { id: number; status: string };
    if (d.status === 'pending') Alert.alert(tr('Göndərildi ✓'), tr('Admin baxandan sonra hamıya görünəcək. Nəticə barədə bildiriş alacaqsınız.'));
    router.replace(`/community/${d.id}`);
  };

  return (
    <Screen footer={<Btn title={tr('Paylaş')} icon="send" onPress={() => submit()} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Yeni paylaşım') }} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {POST_KINDS.map((x) => {
          const on = x.key === kind;
          return (
            <Pressable
              key={x.key}
              onPress={() => setKind(x.key)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 999, borderWidth: 1.5, borderColor: on ? x.color : C.line, backgroundColor: on ? x.color : '#fff' }}
            >
              <Ionicons name={x.icon} size={16} color={on ? '#fff' : x.color} />
              <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink }}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <Note icon="information-circle-outline">{k.hint}</Note>
      <View style={{ gap: 6 }}>
        <Text style={{ color: C.muted, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>{tr('HAZIR ŞABLONLAR')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {TEMPLATES.map((t) => (
            <Pressable
              key={t.key}
              onPress={() => {
                const fill = () => { setKind(t.kind); setTitle(tr(t.title)); setBody(tr(t.body)); setNoMarket(false); };
                if (title.trim() || body.trim()) Alert.alert(tr('Şablon yazılanı əvəz etsin?'), '', [{ text: tr('Xeyr'), style: 'cancel' }, { text: tr('Bəli'), onPress: fill }]);
                else fill();
              }}
              style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 38, borderRadius: 12, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line }, pressed && { opacity: 0.8 }]}
              accessibilityRole="button"
            >
              <Text>{t.e}</Text>
              <Text style={{ fontWeight: '800', color: C.ink }}>{tr(t.label)}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      <Field label={tr('Başlıq *')} value={title} onChangeText={setTitle} maxLength={120} placeholder={kind === 'komek' ? tr("Məs.: Akkumulyator kabeli lazımdır") : kind === 'paylas' ? tr("Məs.: Uşaq velosipedi hədiyyə") : kind === 'itdi' ? tr("Məs.: Açar dəsti itib") : tr("Məs.: Həyətə skamya qoyulsun")} />
      <Field label={tr('Ətraflı')} value={body} onChangeText={setBody} multiline placeholder={tr('Harada, nə vaxt, necə əlaqə saxlamaq olar...')} />
      <Photo uri={photo} />
      <Btn title={photo ? tr("Şəkli dəyiş") : tr("Şəkil əlavə et")} kind="ghost" icon="camera" onPress={() => profile && askPhoto(profile.id, 'post', setPhoto)} />
      {isAdmin ? (
        <View style={{ backgroundColor: urgent ? C.redSoft : '#F7F5F0', borderRadius: 16, paddingHorizontal: 12, paddingVertical: 4 }}>
          <Toggle label={`📣 ${tr('Vacib — hamıya bildiriş')}`} sub={tr('Bildiriş bütün sakinlərə gedir, İcma bildirişlərini söndürənlərə də. Yalnız həqiqətən vacib hallarda.')} value={urgent} onChange={setUrgent} />
        </View>
      ) : null}
      <Text style={s.muted}>{tr('Hörmətli olun. Admin qaydalara uyğun olmayan yazıları silə bilər.')}</Text>
    </Screen>
  );
}
