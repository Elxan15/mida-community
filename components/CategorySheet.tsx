import { useMemo, useState, type ReactNode } from 'react';
import { FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

export type SheetItem = { id: number; name: string; count?: number };

/** Axtarışlı kateqoriya siyahısı (tam ekran) — uzun siyahı səhifənin sürüşməsinə mane olmur */
export function CategorySheet({
  visible, title, items, value, onPick, onClose, allLabel, footer,
}: {
  visible: boolean;
  title: string;
  items: SheetItem[];
  value: number | null;
  onPick: (id: number | null) => void;
  onClose: () => void;
  allLabel?: string;
  footer?: ReactNode;
}) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const t = q.trim().toLocaleLowerCase('az');
    return items.filter((i) => !t || i.name.toLocaleLowerCase('az').includes(t));
  }, [items, q]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom']}>
          <View style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: 10 }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '900', color: C.ink }}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={26} color={C.ink} /></Pressable>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, marginHorizontal: 14, borderWidth: 1, borderColor: C.line }}>
            <Ionicons name="search" size={18} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={tr('Kateqoriya axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} autoCorrect={false} />
            {q ? <Pressable onPress={() => setQ('')} hitSlop={8}><Ionicons name="close-circle" size={18} color={C.muted} /></Pressable> : null}
          </View>
          <FlatList
            data={list}
            keyExtractor={(i) => String(i.id)}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 14, gap: 6 }}
            ListHeaderComponent={allLabel && !q ? <Row label={allLabel} active={value == null} onPress={() => { onPick(null); onClose(); }} /> : null}
            renderItem={({ item }) => <Row label={item.name} count={item.count} active={value === item.id} onPress={() => { onPick(item.id); onClose(); }} />}
            ListEmptyComponent={<Text style={{ color: C.muted, textAlign: 'center', marginTop: 20 }}>{tr('Tapılmadı')}</Text>}
            ListFooterComponent={footer ? <View style={{ marginTop: 10 }}>{footer}</View> : null}
          />
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

function Row({ label, count, active, onPress }: { label: string; count?: number; active: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: active ? C.tealSoft : '#fff', borderRadius: 12, padding: 14, opacity: pressed ? 0.8 : 1, borderWidth: active ? 1.5 : 0, borderColor: C.teal })}>
      <Text style={{ flex: 1, fontWeight: active ? '900' : '700', color: C.ink }}>{label}</Text>
      {count != null ? <Text style={{ color: C.muted }}>{count}</Text> : null}
      {active ? <Ionicons name="checkmark-circle" size={20} color={C.teal} /> : null}
    </Pressable>
  );
}
