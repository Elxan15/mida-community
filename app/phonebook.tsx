import { useMemo, useState } from 'react';
import { SectionList, Text, TextInput, View, Pressable } from 'react-native';
import { Stack, router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Chip, Chips, Empty, Loading, Row, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { call, prettyPhone, whatsapp } from '@/lib/phone';
import { shareItem } from '@/lib/api';
import { C, MAX_W } from '@/lib/theme';
import type { PhoneCategory, PhoneEntry } from '@/lib/types';

export default function Phonebook() {
  const { isAdmin } = useAuth();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<number | null>(null);
  const { data, loading } = useLoad(async () => {
    const [c, e] = await Promise.all([
      supabase.from('phonebook_categories').select('*').order('sort_order').order('name'),
      supabase.from('phonebook').select('*').eq('is_active', true).order('sort_order').order('name'),
    ]);
    return { cats: (c.data as PhoneCategory[]) || [], items: (e.data as PhoneEntry[]) || [] };
  });

  const sections = useMemo(() => {
    const term = q.trim().toLowerCase();
    const items = (data?.items || []).filter(
      (i) => (!cat || i.category_id === cat) && (!term || `${i.name} ${i.description || ''} ${i.phone}`.toLowerCase().includes(term)),
    );
    return (data?.cats || [])
      .map((c) => ({ title: c.name, id: c.id, data: items.filter((i) => i.category_id === c.id) }))
      .filter((s2) => s2.data.length);
  }, [data, q, cat]);

  if (loading) return <Loading />;
  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen
        options={{
          title: 'Telefon kitabçası',
          headerRight: isAdmin ? () => <Ionicons name="create-outline" size={24} color={C.teal} onPress={() => router.push('/admin/phonebook')} /> : undefined,
        }}
      />
      <View style={{ padding: 16, paddingBottom: 6, gap: 10, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
          <Ionicons name="search" size={18} color={C.muted} />
          <TextInput value={q} onChangeText={setQ} placeholder="Ad, xidmət və ya nömrə axtar" placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
        </View>
        <Chips>
          <Chip label="Hamısı" active={!cat} onPress={() => setCat(null)} />
          {(data?.cats || []).filter((c) => data?.items.some((i) => i.category_id === c.id)).map((c) => (
            <Chip key={c.id} label={c.name} active={cat === c.id} onPress={() => setCat(cat === c.id ? null : c.id)} />
          ))}
        </Chips>
      </View>
      <SectionList
        key={`${cat ?? 'all'}`}
        sections={sections}
        keyExtractor={(i) => String(i.id)}
        stickySectionHeadersEnabled
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
        renderSectionHeader={({ section }) => (
          <Text style={{ backgroundColor: C.bg, paddingVertical: 8, fontWeight: '900', color: C.teal, fontSize: 13 }}>{section.title.toUpperCase()}</Text>
        )}
        renderItem={({ item: i }) => (
          <View style={{ backgroundColor: '#fff', borderRadius: 14, padding: 12, marginBottom: 8, gap: 4 }}>
            <Row>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '800', fontSize: 15, color: C.ink }}>{i.name}</Text>
                <Text style={{ color: C.ink2 }}>{prettyPhone(i.phone)}{i.phone2 ? ` · ${prettyPhone(i.phone2)}` : ''}</Text>
                {i.description ? <Text style={s.muted} numberOfLines={2}>{i.description}</Text> : null}
                {i.work_hours ? <Text style={s.muted}>🕒 {i.work_hours}</Text> : null}
              </View>
              <Pressable onPress={() => call(i.phone)} style={pb.btn} accessibilityLabel={`${i.name} zəng`}>
                <Ionicons name="call" size={18} color="#fff" />
              </Pressable>
              <Pressable onPress={() => whatsapp(i.whatsapp || i.phone)} style={[pb.btn, { backgroundColor: '#25D366' }]} accessibilityLabel="WhatsApp">
                <Ionicons name="logo-whatsapp" size={18} color="#fff" />
              </Pressable>
              <Pressable onPress={() => shareItem(`📞 ${i.name}: ${prettyPhone(i.phone)}`)} style={[pb.btn, { backgroundColor: C.tealSoft }]} accessibilityLabel="Paylaş">
                <Ionicons name="share-social" size={18} color={C.teal} />
              </Pressable>
            </Row>
          </View>
        )}
        ListEmptyComponent={<Empty icon="call-outline" text="Heç nə tapılmadı" />}
      />
    </View>
  );
}

const pb = { btn: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.teal, alignItems: 'center' as const, justifyContent: 'center' as const } };
