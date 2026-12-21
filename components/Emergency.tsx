import { Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Təhlükəli hallar: səsvermə gözlənilmir — dərhal rəsmi xidmətə zəng (Azərbaycan nömrələri). */
const INFO: Record<string, { text: string; calls: [string, string][] }> = {
  qaz: { text: 'Qaz iyi gəlirsə: işığı yandırıb-söndürməyin, od yandırmayın, pəncərələri açın, binadan çıxın və qaz qəza xidmətinə zəng edin.', calls: [['104', 'Qaz qəza xidməti'], ['112', 'Fövqəladə hallar']] },
  lift: { text: 'Liftdə adam qalıbsa — özünüz qapını açmağa çalışmayın, dərhal zəng edin.', calls: [['112', 'Fövqəladə hallar']] },
  tehlukesizlik: { text: 'Həyat və ya əmlak üçün təhlükə varsa, əvvəlcə rəsmi xidmətə zəng edin.', calls: [['101', 'Yanğın'], ['102', 'Polis'], ['103', 'Təcili yardım']] },
};

export const isDangerKind = (k?: string | null) => !!k && !!INFO[k];

export function EmergencyCard({ kind }: { kind?: string | null }) {
  const it = kind ? INFO[kind] : null;
  if (!it) return null;
  return (
    <View style={{ backgroundColor: '#FDECEC', borderColor: '#F3B9B9', borderWidth: 1, borderRadius: 16, padding: 12, gap: 8 }} accessibilityRole="alert">
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <Ionicons name="warning" size={20} color={C.red} />
        <Text style={{ flex: 1, color: '#7A1F1F', fontWeight: '700' }}>{tr(it.text)}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {it.calls.map(([n, l]) => (
          <Pressable key={n} onPress={() => Linking.openURL(`tel:${n}`)} accessibilityRole="button" accessibilityLabel={`${tr(l)} ${n}`}
            style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: C.red, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8 }, pressed && { opacity: 0.85 }]}>
            <Ionicons name="call" size={16} color="#fff" />
            <Text style={{ color: '#fff', fontWeight: '900' }}>{n}</Text>
            <Text style={{ color: '#fff', fontWeight: '600', fontSize: 12.5 }}>{tr(l)}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}
