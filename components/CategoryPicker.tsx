import React, { useMemo, useState } from 'react';
import { ModalSafe } from '@/components/Sheet';
import { Alert, Pressable, SectionList, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { Btn, s } from './ui';
import { ion, proWord } from '@/lib/labels';
import { C, MAX_W } from '@/lib/theme';
import type { ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';

/** Xidmət sahələrini qruplar üzrə, axtarışla seçmək (yana sürüşdürmə yoxdur) */
export function CategoryPicker({
  cats,
  value,
  onChange,
  max = 3,
  label = 'Sahə seçin',
  trigger,
  counts,
}: {
  cats: ServiceCategory[];
  value: number[];
  onChange: (v: number[]) => void;
  max?: number;
  label?: string;
  /** öz düyməniz (məs. "Bütün xidmətlər" plitəsi) — verilsə, seçilmişlər siyahısı göstərilmir */
  trigger?: (open: () => void) => React.ReactNode;
  counts?: Record<number, number>;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const sections = useMemo(() => {
    const t = q.trim().toLowerCase();
    const groups = new Map<string, ServiceCategory[]>();
    cats.filter((c) => !t || c.name.toLowerCase().includes(t) || (c.grp || '').toLowerCase().includes(t)).forEach((c) => {
      const g = c.grp || 'Digər';
      groups.set(g, [...(groups.get(g) || []), c]);
    });
    const list = [...groups.entries()].map(([title, data]) => ({ title, data }));
    if (!counts) return list;
    // ustası olan növlər əvvəl: həm qrupların, həm qrup daxilində (sabit sıralama — qalanı adminin ardıcıllığı ilə)
    const has = (c: ServiceCategory) => (counts[c.id] ? 1 : 0);
    return list
      .map((g, i) => ({ ...g, i, data: g.data.map((c, j) => ({ c, j })).sort((a, b) => has(b.c) - has(a.c) || a.j - b.j).map((x) => x.c) }))
      .sort((a, b) => Number(b.data.some(has)) - Number(a.data.some(has)) || a.i - b.i)
      .map(({ title, data }) => ({ title, data }));
  }, [cats, q, counts]);

  const toggle = (id: number) => {
    if (max === 1) {
      onChange([id]);
      setOpen(false);
      return;
    }
    if (value.includes(id)) onChange(value.filter((x) => x !== id));
    else if (value.length >= max) Alert.alert(`${tr('Ən çoxu bu qədər sahə seçmək olar')}: ${max}`);
    else onChange([...value, id]);
  };
  const chosen = value.map((id) => cats.find((c) => c.id === id)).filter(Boolean) as ServiceCategory[];

  return (
    <View style={{ gap: 8 }}>
      {trigger ? trigger(() => setOpen(true)) : null}
      {trigger ? null : chosen.map((c) => (
        <View key={c.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.color + '14', borderRadius: 14, padding: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: c.color, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name={ion(c.icon, 'construct')} size={18} color="#fff" />
          </View>
          <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{c.name}</Text>
          {max > 1 ? (
            <Pressable onPress={() => toggle(c.id)} hitSlop={10}>
              <Ionicons name="close-circle" size={22} color={C.muted} />
            </Pressable>
          ) : null}
        </View>
      ))}
      {trigger ? null : <Btn title={chosen.length ? (max === 1 ? tr("Dəyiş") : `${tr('Sahə əlavə et')} (${chosen.length}/${max})`) : label} kind="ghost" icon="list" onPress={() => setOpen(true)} />}
      <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
        <ModalSafe>
          <View style={{ padding: 16, gap: 10, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[s.h1, { flex: 1, fontSize: 22 }]}>{label}</Text>
              <Pressable onPress={() => setOpen(false)} hitSlop={10}>
                <Ionicons name="close-circle" size={28} color={C.muted} />
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
              <Ionicons name="search" size={18} color={C.muted} />
              <TextInput value={q} onChangeText={setQ} placeholder={tr('Axtar: santexnik, repetitor, bərbər...')} placeholderTextColor="#98A5A4" style={{ flex: 1, paddingVertical: 12, color: C.ink }} returnKeyType="search" />
            </View>
            {max > 1 ? <Text style={s.muted}>{tr("Seçilib: ")}{value.length}/{max}</Text> : null}
          </View>
          <SectionList
            sections={sections}
            keyExtractor={(c) => String(c.id)}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 30, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}
            stickySectionHeadersEnabled={false}
            renderSectionHeader={({ section }) => <Text style={[s.label, { marginTop: 14, marginBottom: 6 }]}>{section.title}</Text>}
            renderItem={({ item: c }) => {
              const on = value.includes(c.id);
              return (
                <Pressable onPress={() => toggle(c.id)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: on ? c.color + '14' : '#fff', borderRadius: 14, padding: 12, marginBottom: 6, borderWidth: 1.5, borderColor: on ? c.color : 'transparent', opacity: pressed ? 0.8 : 1 })}>
                  <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: on ? c.color : c.color + '1F', alignItems: 'center', justifyContent: 'center' }}>
                    <Ionicons name={ion(c.icon, 'construct')} size={19} color={on ? '#fff' : c.color} />
                  </View>
                  <Text style={{ flex: 1, fontWeight: '700', color: C.ink }}>{c.name}</Text>
                  {counts ? <Text style={s.muted}>{counts[c.id] ? `${counts[c.id]} ${tr(proWord(c.grp))}` : tr('usta axtarılır')}</Text> : null}
                  <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={22} color={on ? c.color : C.line} />
                </Pressable>
              );
            }}
            ListEmptyComponent={<Text style={[s.muted, { textAlign: 'center', padding: 30 }]}>{tr('Tapılmadı')}</Text>}
          />
          {max > 1 ? (
            <View style={{ padding: 16, width: '100%', maxWidth: MAX_W, alignSelf: 'center' }}>
              <Btn title={tr('Hazır')} onPress={() => setOpen(false)} />
            </View>
          ) : null}
        </ModalSafe>
      </Modal>
    </View>
  );
}
