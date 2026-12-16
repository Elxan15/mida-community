import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Text, View } from 'react-native';
import { reportError } from '@/lib/errors';
import type { ErrorBoundaryProps } from 'expo-router';
import { Btn } from './ui';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Ekran xəta verəndə tətbiq bağlanmasın — izahat və "yenidən cəhd" göstərilsin */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  useEffect(() => { reportError(error, true); }, [error]);
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, gap: 14, backgroundColor: C.bg }}>
      <Ionicons name="construct" size={44} color={C.teal} />
      <Text style={{ fontSize: 18, fontWeight: '900', color: C.ink, textAlign: 'center' }}>{tr('Bu bölmə açılmadı')}</Text>
      <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('İnterneti yoxlayıb yenidən cəhd edin. Problem təkrarlansa, adminə yazın.')}</Text>
      <Text style={{ color: '#A3AEAD', fontSize: 11, textAlign: 'center' }} numberOfLines={3}>{String(error?.message || '')}</Text>
      <Btn title={tr('Yenidən cəhd et')} icon="refresh" onPress={retry} />
    </View>
  );
}
