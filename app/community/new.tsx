import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Field, Note, Photo, Screen, Toggle, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { askPhoto } from '@/lib/api';
import { POST_KINDS, postKind } from '@/lib/labels';
import { C } from '@/lib/theme';
import type { Post } from '@/lib/types';
import { tr } from '@/lib/i18n';

export default function NewPost() {
  const { profile, isAdmin } = useAuth();
  const [urgent, setUrgent] = useState(false);
  const params = useLocalSearchParams<{ kind?: string }>();
  const [kind, setKind] = useState<Post['kind']>((params.kind as Post['kind']) || 'fikir');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const k = postKind(kind);

  const submit = async () => {
    if (title.trim().length < 3) return Alert.alert(tr('Başlıq yazın'));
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
    <Screen footer={<Btn title={tr('Paylaş')} icon="send" onPress={submit} loading={busy} />}>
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
