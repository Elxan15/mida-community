import { useEffect, useRef } from 'react';
import { Pressable, Share, Text, TextInput } from 'react-native';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Sheet } from './Sheet';
import { logQuiet } from '@/lib/errors';

/** 📋 Kopyala: mətn seçilmiş halda açılır — telefonun «Kopyala» menyusu ilə götürülür (əlavə modul tələb etmir) */
export function CopySheet({ text, onClose }: { text: string | null; onClose: () => void }) {
  const ref = useRef<TextInput>(null);
  useEffect(() => { if (text != null) { const t = setTimeout(() => ref.current?.focus(), 400); return () => clearTimeout(t); } }, [text]);
  return (
    <Sheet visible={text != null} onClose={onClose} title={`📋 ${tr('Kopyala')}`}>
      <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Mətn seçildi — üstündə çıxan «Kopyala» düyməsinə basın. Bir hissəsini istəyirsinizsə, basıb saxlayıb seçin.')}</Text>
      <TextInput ref={ref} value={text || ''} onChangeText={() => null} multiline selectTextOnFocus showSoftInputOnFocus={false}
        style={{ backgroundColor: C.bg, borderRadius: 14, padding: 12, fontSize: 16, color: C.ink, maxHeight: 260, textAlignVertical: 'top' }} />
      <Pressable onPress={() => { Share.share({ message: text || '' }).catch(logQuiet); }} style={{ paddingVertical: 10, alignItems: 'center' }}>
        <Text style={{ color: C.teal, fontWeight: '900' }}>📤 {tr('Və ya paylaş')}</Text>
      </Pressable>
    </Sheet>
  );
}
