import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Avatar } from './ui';

/** 🛠 Söhbətdə xidmət göstərəni kontakt kartı kimi paylaşmaq (şəxsi yazışma + icma) */

export type ProLite = { user_id: string; name: string; avatar: string | null; title: string | null; cats: string; rating: number; count: number };
/** Mesajdakı kart məlumatı (server doldurur — saxta kart olmasın) */
export type ProMeta = { user_id: string; name: string; avatar?: string | null; title?: string | null; cats?: string | null; rating?: number | null; count?: number | null; jobs?: number | null; verified?: boolean };

let cache: { at: number; list: ProLite[] } | null = null;
async function loadPros(): Promise<ProLite[]> {
  if (cache && Date.now() - cache.at < 600000) return cache.list;
  const [pr, pc, sc] = await Promise.all([
    supabase.from('pros').select('user_id, title, rating_avg, rating_count').eq('status', 'approved'),
    supabase.from('pro_categories').select('user_id, category_id, is_active'),
    supabase.from('service_categories').select('id, name, sort_order').order('sort_order'),
  ]);
  if (pr.error) throw pr.error;
  const pros = (pr.data as { user_id: string; title: string | null; rating_avg: number; rating_count: number }[]) || [];
  const ids = pros.map((p) => p.user_id);
  const ppl = ids.length ? await supabase.from('people').select('id, full_name, avatar_url').in('id', ids) : { data: [] };
  const names = new Map(((ppl.data as { id: string; full_name: string; avatar_url: string | null }[]) || []).map((p) => [p.id, p]));
  const catName = new Map(((sc.data as { id: number; name: string }[]) || []).map((c) => [c.id, c.name]));
  const catsOf = new Map<string, string[]>();
  for (const r of ((pc.data as { user_id: string; category_id: number; is_active: boolean | null }[]) || [])) {
    if (r.is_active === false) continue;
    const n = catName.get(r.category_id);
    if (n) catsOf.set(r.user_id, [...(catsOf.get(r.user_id) || []), n]);
  }
  const list = pros.filter((p) => names.has(p.user_id)).map((p) => ({
    user_id: p.user_id, name: names.get(p.user_id)!.full_name || '—', avatar: names.get(p.user_id)!.avatar_url, title: p.title,
    cats: (catsOf.get(p.user_id) || []).map((c) => tr(c)).join(', '), rating: Number(p.rating_avg) || 0, count: p.rating_count || 0,
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'az'));
  cache = { at: Date.now(), list };
  return list;
}

/** Xidmət göstərənlər siyahısı — ad, xidmət və ya kateqoriya ilə axtarış */
export function ProList({ q, onPick }: { q: string; onPick: (p: ProLite) => void }) {
  const [list, setList] = useState<ProLite[] | null>(cache?.list ?? null);
  const [err, setErr] = useState(false);
  useEffect(() => { loadPros().then(setList).catch(() => setErr(true)); }, []);
  const shown = useMemo(() => {
    const s = q.trim().toLocaleLowerCase('az');
    return (list || []).filter((p) => !s || `${p.name} ${p.title || ''} ${p.cats}`.toLocaleLowerCase('az').includes(s));
  }, [list, q]);
  if (err) return <Text style={{ color: C.red, textAlign: 'center', padding: 12 }}>{tr('Yüklənmədi — interneti yoxlayın')}</Text>;
  if (!list) return <ActivityIndicator color={C.teal} style={{ padding: 24 }} />;
  if (!shown.length) return <Text style={{ color: C.muted, textAlign: 'center', padding: 16 }}>{tr('Heç nə tapılmadı')}</Text>;
  return (
    <>
      {shown.slice(0, 80).map((p) => (
        <Pressable key={p.user_id} onPress={() => onPick(p)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 14, backgroundColor: pressed ? C.tealSoft : '#fff', borderWidth: 1, borderColor: C.line })}>
          <Avatar name={p.name} url={p.avatar} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{p.name}</Text>
            <Text style={{ color: C.teal, fontSize: 12.5, fontWeight: '700' }} numberOfLines={1}>{p.title || p.cats || tr('Xidmət göstərən')}</Text>
            {p.title && p.cats ? <Text style={{ color: C.muted, fontSize: 12 }} numberOfLines={1}>{p.cats}</Text> : null}
          </View>
          {p.count ? <Text style={{ color: C.ink, fontWeight: '800', fontSize: 12.5 }}>⭐ {p.rating.toFixed(1)}</Text> : null}
          <Ionicons name="paper-plane" size={18} color={C.teal} />
        </Pressable>
      ))}
    </>
  );
}

/** Mesajdakı kontakt kartı: avatar, ad soyad, xidmət, reytinq → toxunanda profil */
export function ProCard({ meta, mine, onLong }: { meta: ProMeta; mine?: boolean; onLong?: () => void }) {
  const fg = mine ? '#fff' : C.ink;
  const sub = mine ? 'rgba(255,255,255,.85)' : C.teal;
  const btn = mine ? 'rgba(255,255,255,.18)' : C.tealSoft;
  const btnFg = mine ? '#fff' : C.teal;
  const open = () => router.push(`/services/pro/${meta.user_id}`);
  const service = meta.title || meta.cats;
  return (
    <Pressable onPress={open} onLongPress={onLong} delayLongPress={300} style={{ width: 236, gap: 10 }} accessibilityLabel={`${tr('Xidmət göstərən')}: ${meta.name}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingTop: 4 }}>
        <Avatar name={meta.name} url={meta.avatar} size={48} color={mine ? '#0A4A50' : C.teal} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <Text style={{ color: fg, fontWeight: '900', fontSize: 15.5, flexShrink: 1 }} numberOfLines={2}>{meta.name}</Text>
            {meta.verified ? <Ionicons name="checkmark-circle" size={15} color={mine ? '#fff' : C.blue} /> : null}
          </View>
          {service ? <Text style={{ color: sub, fontSize: 13, fontWeight: '800' }} numberOfLines={2}>🛠 {service}</Text> : null}
        </View>
      </View>
      {meta.title && meta.cats ? <Text style={{ color: mine ? 'rgba(255,255,255,.8)' : C.muted, fontSize: 12.5, paddingHorizontal: 4 }} numberOfLines={2}>{meta.cats}</Text> : null}
      {meta.count ? (
        <Text style={{ color: mine ? '#fff' : C.ink, fontSize: 12.5, fontWeight: '700', paddingHorizontal: 4 }}>
          ⭐ {Number(meta.rating || 0).toFixed(1)} · {meta.count} {tr('rəy')}{meta.jobs ? ` · ${meta.jobs} ${tr('iş')}` : ''}
        </Text>
      ) : null}
      <Pressable onPress={open} style={{ flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', minHeight: 36, borderRadius: 10, backgroundColor: btn }}>
        <Ionicons name="person-circle" size={16} color={btnFg} />
        <Text style={{ color: btnFg, fontWeight: '800', fontSize: 13 }}>{tr('Profilə bax')}</Text>
      </Pressable>
    </Pressable>
  );
}

