import { useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Btn } from '@/components/ui';
import { errText, supabase } from '@/lib/supabase';
import { notify } from '@/lib/api';
import { C } from '@/lib/theme';

export default function Scan() {
  const [perm, requestPerm] = useCameraPermissions();
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = useRef(false);

  const onScan = async ({ data }: { data: string }) => {
    if (busy.current || result) return;
    if (!data.startsWith('mida:')) return; // başqa QR-ləri saymır
    busy.current = true;
    const { data: res, error } = await supabase.rpc('scan_customer_qr', { p_qr: data });
    if (error) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setResult({ ok: false, text: errText(error) });
    } else {
      const r = res as { job_id: string; customer_name: string; building: string | null };
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      notify('job', r.job_id);
      setResult({ ok: true, text: `${r.customer_name || 'Sakin'}${r.building ? ` · Bina ${r.building}` : ''}\nMüştəriyə qiymətləndirmə bildirişi göndərildi.` });
    }
    busy.current = false;
  };

  if (!perm) return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  if (!perm.granted)
    return (
      <SafeAreaView style={{ flex: 1, padding: 24, gap: 16, justifyContent: 'center', backgroundColor: C.bg }}>
        <Text style={{ fontSize: 18, fontWeight: '800', textAlign: 'center' }}>QR oxumaq üçün kameraya icazə lazımdır</Text>
        <Btn title="İcazə ver" onPress={requestPerm} />
        <Btn title="Bağla" kind="ghost" onPress={() => router.back()} />
      </SafeAreaView>
    );

  return (
    <View style={{ flex: 1, backgroundColor: '#000' }}>
      <CameraView style={StyleSheet.absoluteFill} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }} onBarcodeScanned={result ? undefined : onScan} />
      <SafeAreaView style={{ flex: 1, justifyContent: 'space-between' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 16 }}>
          <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>Müştərinin Sakin Kartı</Text>
          <Pressable onPress={() => router.back()} accessibilityLabel="Bağla" style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(0,0,0,.5)', alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>
        <View style={{ alignSelf: 'center', width: 250, height: 250, borderRadius: 28, borderWidth: 4, borderColor: C.yellow }} />
        <View style={{ padding: 16 }}>
          {result ? (
            <View style={{ backgroundColor: '#fff', borderRadius: 20, padding: 18, gap: 12 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Ionicons name={result.ok ? 'checkmark-circle' : 'alert-circle'} size={30} color={result.ok ? C.green : C.red} />
                <Text style={{ fontSize: 18, fontWeight: '900' }}>{result.ok ? 'Qeydə alındı' : 'Alınmadı'}</Text>
              </View>
              <Text style={{ fontSize: 15, color: C.ink2 }}>{result.text}</Text>
              <Btn title="Yenisini oxut" kind="ghost" onPress={() => setResult(null)} />
              <Btn title="Hazır" onPress={() => router.back()} />
            </View>
          ) : (
            <Text style={{ color: '#fff', textAlign: 'center', fontSize: 15 }}>Müştəridən Profil → Sakin Kartı açmasını xahiş edin</Text>
          )}
        </View>
      </SafeAreaView>
    </View>
  );
}
