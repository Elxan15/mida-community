import { useEffect, useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { s } from './ui';

type B = { id: number; name: string; number: string | null };

/** Bina seçimi: düymə + axtarışlı siyahı */
export function BuildingPicker({
  complexId,
  value,
  onChange,
  label = 'Bina',
}: {
  complexId: number | null;
  value: string;
  onChange: (v: string) => void;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<B[]>([]);
  const [q, setQ] = useState('');

  useEffect(() => {
    if (!complexId) return;
    supabase
      .from('buildings')
      .select('id, name, number')
      .eq('complex_id', complexId)
      .order('sort_order')
      .then(({ data }) => {
        const rows = (data as B[]) || [];
        rows.sort((a, b) => (parseInt(a.number || '0', 10) || 0) - (parseInt(b.number || '0', 10) || 0));
        setList(rows);
      });
  }, [complexId]);

  const filtered = useMemo(
    () => list.filter((b) => !q || (b.number || '').includes(q) || b.name.toLowerCase().includes(q.toLowerCase())),
    [list, q],
  );

  return (
    <View style={{ gap: 6 }}>
      <Text style={s.label}>{label}</Text>
      <Pressable onPress={() => setOpen(true)} style={[s.input, { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }]}>
        <Text style={{ fontSize: 16, color: value ? C.ink : '#98A5A4' }}>{value ? `Bina ${value}` : 'Seçin'}</Text>
        <Ionicons name="chevron-down" size={18} color={C.muted} />
      </Pressable>
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
          <View style={{ padding: 16, gap: 12, flexDirection: 'row', alignItems: 'center' }}>
            <TextInput
              autoFocus
              value={q}
              onChangeText={setQ}
              placeholder="Bina nömrəsi"
              keyboardType="number-pad"
              style={[s.input, { flex: 1 }]}
              placeholderTextColor="#98A5A4"
            />
            <Pressable onPress={() => setOpen(false)} style={{ padding: 8 }}>
              <Text style={{ color: C.teal, fontWeight: '800', fontSize: 16 }}>Bağla</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 0, flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {filtered.map((b) => {
              const v = b.number || b.name;
              const active = v === value;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => {
                    onChange(v);
                    setOpen(false);
                  }}
                  style={{
                    width: 72,
                    height: 56,
                    borderRadius: 14,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: active ? C.teal : '#fff',
                    borderWidth: 1,
                    borderColor: active ? C.teal : C.line,
                  }}
                >
                  <Text style={{ fontSize: 18, fontWeight: '800', color: active ? '#fff' : C.ink }}>{v}</Text>
                </Pressable>
              );
            })}
            {!filtered.length ? <Text style={s.muted}>Bina tapılmadı. Nömrəni yazıb "Bağla" basın.</Text> : null}
          </ScrollView>
          {q && !filtered.some((b) => b.number === q) ? (
            <View style={s.footer}>
              <Pressable
                onPress={() => {
                  onChange(q);
                  setOpen(false);
                }}
                style={[s.btn, { backgroundColor: C.teal }]}
              >
                <Text style={[s.btnText, { color: '#fff' }]}>"{q}" kimi saxla</Text>
              </Pressable>
            </View>
          ) : null}
        </SafeAreaView>
      </Modal>
    </View>
  );
}

/** Kompleks siyahısı (hazırda 1, gələcəkdə Hövsan və s.) */
export function useComplexes() {
  const [list, setList] = useState<{ id: number; name: string }[]>([]);
  useEffect(() => {
    supabase
      .from('complexes')
      .select('id, name')
      .eq('is_active', true)
      .order('sort_order')
      .then(({ data }) => setList(data || []));
  }, []);
  return list;
}
