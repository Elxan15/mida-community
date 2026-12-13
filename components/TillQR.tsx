import { useRef, useState } from 'react';
import { Alert, Platform, Pressable, Share, Text, View } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Modal } from '@/components/SafeModal';
import { Btn, Note, Row, s } from '@/components/ui';
import { confirm, rpc } from '@/lib/api';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Kassa QR-ı: sakin öz telefonu ilə oxudur → partnyora «Sakin endirim aldı» gəlir → bir toxunuşla təsdiq */
export const tillLink = (placeId: number, code: string) => `midacommunity://till/${placeId}?c=${code}`;

/** QR-dan obyekt və kodu çıxarır (həm tətbiq linki, həm sadə mətn) */
export function parseTill(data: string): { id: number; code: string } | null {
  const m = /till\/(\d+)\?c=([a-z0-9]+)/i.exec(data || '');
  return m ? { id: Number(m[1]), code: m[2] } : null;
}

type QRRef = { toDataURL: (cb: (b64: string) => void) => void };

export function TillQR({ visible, place, onClose, onChanged }: {
  visible: boolean; place: { id: number; name: string; till_code?: string | null; discount_percent?: number | null }; onClose: () => void; onChanged?: () => void;
}) {
  const L = useLayout();
  const ref = useRef<QRRef | null>(null);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const c = code || place.till_code || '';
  const size = Math.min(L.width - 96, 300);

  const save = () => {
    if (!ref.current) return;
    setBusy(true);
    ref.current.toDataURL(async (b64) => {
      try {
        const f = `${FileSystem.cacheDirectory}MIDA-kassa-${place.id}.png`;
        await FileSystem.writeAsStringAsync(f, b64, { encoding: FileSystem.EncodingType.Base64 });
        if (Platform.OS === 'ios') {
          // paylaşma pəncərəsində «Çap et» də var
          await Share.share({ url: f, message: `${place.name} — ${tr('MİDA sakinləri üçün endirim QR-ı')}` });
        } else {
          const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
          if (!perm.granted) return;
          const uri = await FileSystem.StorageAccessFramework.createFileAsync(perm.directoryUri, `MIDA-kassa-${place.id}`, 'image/png');
          await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
          Alert.alert('✅ ' + tr('Şəkil yadda saxlanıldı'), tr('Qalereyadan çap edib kassanın yanına qoyun.'));
        }
      } catch (e) {
        Alert.alert(tr('Alınmadı'), (e as Error).message);
      } finally {
        setBusy(false);
      }
    });
  };

  const renew = () => confirm(tr('Yeni QR yaradılsın?'), tr('Köhnə çap olunmuş QR artıq işləməyəcək. Yenisini çap etməlisiniz.'), async () => {
    try {
      setCode(await rpc<string>('till_new_code', { p_place: place.id }));
      onChanged?.();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    }
  });

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ padding: 16, gap: 14, flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
          <Row>
            <Text style={[s.h1, { flex: 1 }]}>{tr('Kassa QR-ı')}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={28} color={C.ink} /></Pressable>
          </Row>
          <View style={{ backgroundColor: '#fff', borderRadius: 24, padding: 18, alignItems: 'center', gap: 10, borderWidth: 3, borderColor: C.teal }}>
            <Text style={{ color: C.teal, fontWeight: '900', letterSpacing: 1 }}>{tr('MİDA SAKİNLƏRİ')}</Text>
            <Text style={{ fontSize: 20, fontWeight: '900', color: C.ink, textAlign: 'center' }}>{place.name}</Text>
            {c ? <QRCode value={tillLink(place.id, c)} size={size} getRef={(r: unknown) => { ref.current = r as QRRef; }} quietZone={12} /> : null}
            <Text style={{ fontWeight: '800', color: C.ink, textAlign: 'center' }}>
              {Number(place.discount_percent) > 0 ? `${tr('Sakinlərə')} ${Number(place.discount_percent)}% ${tr('endirim')} — ` : ''}{tr('telefonunuzla oxudun')}
            </Text>
          </View>
          <Note icon="information-circle-outline">{tr('Çap edib kassanın yanına qoyun. Sakin tətbiqdə QR-ı oxudur, məbləği yazır — sizə bildiriş gəlir, bir toxunuşla təsdiqləyirsiniz. Endirim yalnız təsdiqlənmiş sakinlərə verilir.')}</Note>
          <Btn title={Platform.OS === 'ios' ? tr('Paylaş / çap et') : tr('Şəkil kimi yadda saxla')} icon={Platform.OS === 'ios' ? 'share-outline' : 'download-outline'} loading={busy} onPress={save} />
          <Btn title={tr('Yeni QR yarat')} kind="ghost" icon="refresh" onPress={renew} />
        </View>
      </SafeAreaView>
    </Modal>
  );
}
