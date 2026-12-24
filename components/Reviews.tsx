import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Avatar, Btn, Card, Field, Row, Title, s } from './ui';
import { NameTag } from './Thread';
import { useLoad } from '@/lib/hooks';
import { confirm, rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type R = {
  avg: number | null; count: number; can_review: boolean; resident_ok?: boolean; mine: { stars: number; body: string | null } | null;
  items: { id: number; stars: number; body: string | null; reply: string | null; at: string; user_id: string; name: string; avatar: string | null; title: string | null }[];
};

export function Stars({ n, size = 16, onPick }: { n: number; size?: number; onPick?: (v: number) => void }) {
  return (
    <Row style={{ gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} disabled={!onPick} onPress={() => onPick?.(i)} hitSlop={6} accessibilityLabel={`${i} ulduz`}>
          <Ionicons name={i <= Math.round(n) ? 'star' : 'star-outline'} size={size} color="#E0A100" />
        </Pressable>
      ))}
    </Row>
  );
}

/** Məkan rəyləri — 1–5 ulduz + bir sətir; yalnız təsdiqlənmiş sakin, hər məkana bir rəy (dəyişmək olar) */
export function PlaceReviews({ placeId, owner, autoOpen }: { placeId: number; owner: boolean; autoOpen?: boolean }) {
  const { profile } = useAuth();
  const { data, reload } = useLoad(() => rpc<R>('place_reviews_list', { p_place: placeId }), [placeId]);
  const [open, setOpen] = useState(!!autoOpen);
  const [stars, setStars] = useState(0);
  const [body, setBody] = useState('');
  const [reply, setReply] = useState<Record<number, string>>({});
  if (!data) return null;
  const send = () => {
    if (!stars) return Alert.alert(tr('Ulduz seçin'));
    rpc('review_place', { p_place: placeId, p_stars: stars, p_body: body })
      .then(() => { setOpen(false); Alert.alert(tr('Təşəkkürlər'), tr('Rəyiniz qonşulara kömək edəcək.')); reload(); })
      .catch((e) => Alert.alert(tr('Alınmadı'), (e as Error).message));
  };
  return (
    <View style={{ gap: 10 }}>
      <Title>{tr("Rəylər ")}{data.count ? `· ${Number(data.avg).toFixed(1)} ★ (${data.count})` : ''}</Title>
      {Number(data.avg) >= 4.5 && data.count >= 5 ? <Text style={{ color: C.green, fontWeight: '900' }}>{tr('MİDA sakinlərinin seçimi')}</Text> : null}
      {!owner && data.can_review && !open ? (
        <Btn title={data.mine ? tr("Rəyimi dəyiş") : tr("Rəy yaz")} kind="ghost" onPress={() => { setOpen(true); setStars(data.mine?.stars || 0); setBody(data.mine?.body || ''); }} />
      ) : null}
      {!owner && data.mine && !open && profile ? (
        <Btn title={tr('Rəyimi sil')} kind="ghost" onPress={() => confirm(tr('Silinsin?'), '', async () => {
          const { error } = await supabase.from('place_reviews').delete().eq('place_id', placeId).eq('user_id', profile.id);
          if (error) Alert.alert(tr('Alınmadı'), error.message); else reload();
        })} />
      ) : null}
      {!owner && !data.can_review && data.resident_ok === false ? <Text style={s.muted}>{tr('Qiymət vermək üçün hesabınız təsdiqlənməlidir (admin ünvanınızı yoxlayır).')}</Text> : null}
      {open ? (
        <Card>
          <Text style={s.title}>{tr('Necə idi?')}</Text>
          <Stars n={stars} size={34} onPick={setStars} />
          <Field label={tr('Bir sətirlə (istəyə görə)')} value={body} onChangeText={setBody} maxLength={160} placeholder={tr('Xidmət, qiymət, münasibət...')} />
          <Row>
            <Btn title={tr('Göndər')} onPress={send} style={{ flex: 2 }} />
            <Btn title={tr('Bağla')} kind="ghost" onPress={() => setOpen(false)} style={{ flex: 1 }} />
          </Row>
        </Card>
      ) : null}
      {data.items.map((r) => (
        <Card key={r.id}>
          <Row>
            <Avatar name={r.name} url={r.avatar} size={34} />
            <View style={{ flex: 1 }}>
              <NameTag id={r.user_id} name={r.name} title={r.title} size={14} />
              <Row style={{ gap: 8 }}><Stars n={r.stars} size={14} /><Text style={s.muted}>{ago(r.at)}</Text></Row>
            </View>
          </Row>
          {r.body ? <Text style={s.body}>{r.body}</Text> : null}
          {r.reply ? (
            <View style={{ backgroundColor: C.tealSoft, borderRadius: 12, padding: 10 }}>
              <Text style={{ fontWeight: '800', color: C.teal }}>{tr('Partnyorun cavabı')}</Text>
              <Text style={s.body}>{r.reply}</Text>
            </View>
          ) : owner ? (
            <Row>
              <Field label="" value={reply[r.id] || ''} onChangeText={(v) => setReply({ ...reply, [r.id]: v })} placeholder={tr('Cavab yazın...')} style={{ flex: 1 }} />
              <Btn title={tr('Cavab')} onPress={() => rpc('reply_review', { p_id: r.id, p_reply: reply[r.id] || '' }).then(reload).catch((e) => Alert.alert((e as Error).message))} />
            </Row>
          ) : null}
        </Card>
      ))}
      {!data.items.length ? <Text style={s.muted}>{tr('Hələ rəy yoxdur.')}</Text> : null}
    </View>
  );
}
