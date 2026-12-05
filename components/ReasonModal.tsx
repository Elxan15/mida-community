import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, View } from 'react-native';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

const QUICK = ['Qaydalara uyğun deyil', 'Reklam / spam', 'Təkrar paylaşım', 'Yanlış bölmə', 'Məlumat natamamdır'];

export type ReasonAsk = { title: string; danger?: string; sub?: string; quick?: string[]; placeholder?: string; onDone: (reason: string) => void } | null;

/** Rədd / silmə səbəbi — iOS və Android-də eyni işləyən kiçik pəncərə. Səbəb müəllifə bildiriş kimi gedir. */
export function ReasonModal({ ask, onClose }: { ask: ReasonAsk; onClose: () => void }) {
  const [t, setT] = useState('');
  const close = () => { setT(''); onClose(); };
  return (
    <Modal visible={!!ask} transparent animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.35)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={close} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 12 }}>
          <Text style={{ fontSize: 17, fontWeight: '900', color: C.ink }}>{ask?.title}</Text>
          <Text style={{ color: C.muted, fontSize: 13 }}>{ask?.sub ?? tr('Səbəb müəllifə bildiriş kimi gedəcək (istəyə bağlı).')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(ask?.quick ?? QUICK).map((q) => (
              <Pressable key={q} onPress={() => setT(tr(q))} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 99, backgroundColor: t === tr(q) ? C.tealSoft : '#F3F1EA' }}>
                <Text style={{ fontSize: 12.5, fontWeight: '700', color: C.ink }}>{tr(q)}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={t}
            onChangeText={setT}
            placeholder={ask?.placeholder ?? tr('Səbəbi yazın…')}
            placeholderTextColor={C.muted}
            multiline
            style={{ minHeight: 70, borderWidth: 1, borderColor: C.line, borderRadius: 14, padding: 12, fontSize: 15, color: C.ink, textAlignVertical: 'top' }}
          />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Pressable onPress={close} style={{ flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F3F1EA' }}>
              <Text style={{ fontWeight: '900', color: C.ink }}>{tr('Ləğv et')}</Text>
            </Pressable>
            <Pressable
              onPress={() => { const r = t.trim(); const a = ask; close(); a?.onDone(r); }}
              style={{ flex: 1, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: C.red }}
            >
              <Text style={{ fontWeight: '900', color: '#fff' }}>{ask?.danger || tr('Təsdiqlə')}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
