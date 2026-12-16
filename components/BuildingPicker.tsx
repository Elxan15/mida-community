import { useState } from 'react';
import { ActivityIndicator, Pressable, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import { Chip, Chips, s } from './ui';
import { tr } from '@/lib/i18n';

/** Ərazi (MİDA 1, MİDA 2, Kristal...) və bina seçimi */
export function BuildingPicker({
  areaId,
  buildingId,
  onChange,
  allowAreaOnly = false,
  manual,
  onManual,
}: {
  areaId: number | null;
  buildingId: number | null;
  onChange: (areaId: number | null, buildingId: number | null) => void;
  allowAreaOnly?: boolean;
  /** siyahıda olmayan bina üçün əl ilə yazılan ad (yalnız qeydiyyatda) */
  manual?: string | null;
  onManual?: (v: string | null) => void;
}) {
  const g = useGeo();
  const area = areaId ?? g.activeAreas[0]?.id ?? null;
  const list = g.buildings.filter((b) => b.area_id === area && b.is_active);
  // seçim edilibsə siyahı qapalı qalır — üstünə basanda açılır
  const [open, setOpen] = useState(!buildingId && manual == null);
  const selB = g.buildings.find((b) => b.id === buildingId);
  const selA = g.activeAreas.find((a) => a.id === area);
  if (!g.activeAreas.length) {
    return (
      <View style={{ gap: 10, alignItems: 'flex-start' }}>
        <Text style={s.label}>{tr('Ərazi')}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <ActivityIndicator color={C.teal} />
          <Text style={s.muted}>{tr('Ərazilər yüklənir… İnternet bağlantınızı yoxlayın.')}</Text>
        </View>
        <Pressable onPress={g.reload} style={{ paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1, borderColor: C.teal }}>
          <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Yenidən yüklə')}</Text>
        </Pressable>
      </View>
    );
  }
  if (!open && (selB || manual != null)) {
    return (
      <Pressable onPress={() => setOpen(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, paddingVertical: 12 }} accessibilityRole="button">
        <Ionicons name="business" size={20} color={C.teal} />
        <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{[selA?.name, selB ? `${tr('Bina')} ${selB.number || selB.name.replace('Bina ', '')}` : manual ? `${tr('Bina')} ${manual}` : null].filter(Boolean).join(' · ')}</Text>
        <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Dəyiş')}</Text>
      </Pressable>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Text style={s.label}>{tr('Ərazi')}</Text>
      <Chips>
        {g.activeAreas.map((a) => (
          <Chip key={a.id} label={a.name} active={a.id === area} onPress={() => onChange(a.id, null)} />
        ))}
      </Chips>
      <Text style={s.label}>{tr("Bina")}{allowAreaOnly ? tr(" (istəyə görə)") : ''}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {list.map((b) => {
          const on = b.id === buildingId;
          return (
            <Pressable
              key={b.id}
              onPress={() => { onManual?.(null); onChange(area, on && allowAreaOnly ? null : b.id); if (!(on && allowAreaOnly)) setOpen(false); }}
              style={{
                minWidth: 64,
                paddingHorizontal: 10,
                paddingVertical: 10,
                borderRadius: 12,
                borderWidth: 1,
                alignItems: 'center',
                borderColor: on ? C.teal : C.line,
                backgroundColor: on ? C.teal : '#fff',
              }}
              accessibilityState={{ selected: on }}
            >
              <Text style={{ fontWeight: '800', color: on ? '#fff' : C.ink }}>{b.number || b.name.replace('Bina ', '')}</Text>
            </Pressable>
          );
        })}
        {onManual ? (
          <Pressable
            onPress={() => { onChange(area, null); onManual(manual == null ? '' : null); }}
            style={{ paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: manual != null ? C.teal : C.line, backgroundColor: manual != null ? C.tealSoft : '#fff' }}
            accessibilityState={{ selected: manual != null }}
          >
            <Text style={{ fontWeight: '800', color: C.teal }}>{tr('Siyahıda yoxdur')}</Text>
          </Pressable>
        ) : null}
        {!list.length && !onManual ? <Text style={s.muted}>{tr('Bu ərazidə bina yoxdur')}</Text> : null}
      </View>
      {onManual && manual != null ? (
        <View style={{ gap: 6 }}>
          <Text style={s.label}>{tr('Binanızın nömrəsi')}</Text>
          <TextInput value={manual} onChangeText={onManual} placeholder={tr('Məs.: 3 və ya 12A')} placeholderTextColor="#98A5A4" style={s.input} maxLength={40} autoComplete="off" textContentType="none" />
          <Text style={s.muted}>{tr('Nömrə yazsanız, binanız seçdiyiniz əraziyə dərhal əlavə olunur və qonşularınız da onu seçə bilər. Başqa ad yazsanız, admin əlavə edəcək.')}</Text>
        </View>
      ) : null}
    </View>
  );
}
