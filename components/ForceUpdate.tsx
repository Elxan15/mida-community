import { useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform, Text, View } from 'react-native';
import { Btn } from '@/components/ui';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { APP_ID, checkUpdate, myVersion, type UpdateInfo } from '@/lib/appVersion';
import { logQuiet } from '@/lib/errors';

/** Mağazada daha yeni versiya varsa bütün ekranı bağlayan «Tətbiqi yeniləyin» pərdəsi.
 *  Açılışda və tətbiqə hər qayıdanda (ən çox 10 dəqiqədən bir) yoxlanır. */
export function ForceUpdate() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const last = useRef(0);
  useEffect(() => {
    const run = () => {
      if (Date.now() - last.current < 10 * 60 * 1000) return;
      last.current = Date.now();
      checkUpdate().then(setInfo, () => null);
    };
    run();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') run(); });
    return () => sub.remove();
  }, []);
  if (!info?.need) return null;
  const open = async () => {
    const fallback = Platform.OS === 'android' ? `market://details?id=${APP_ID}` : 'https://apps.apple.com/';
    try {
      await Linking.openURL(Platform.OS === 'android' ? `market://details?id=${APP_ID}` : info.url);
    } catch {
      Linking.openURL(info.url || fallback).catch(logQuiet);
    }
  };
  return (
    <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', padding: 32, gap: 14, backgroundColor: C.bg, zIndex: 999, elevation: 999 }}>
      <Text style={{ fontSize: 52 }}>🚀</Text>
      <Text style={{ fontSize: 20, fontWeight: '800', textAlign: 'center', color: C.ink }}>{tr('Tətbiqin yeni versiyası çıxıb')}</Text>
      <Text style={{ color: C.muted, textAlign: 'center', fontSize: 15 }}>
        {tr('Davam etmək üçün tətbiqi yeniləyin. Yeni versiyada düzəlişlər və yeni bölmələr var.')}
      </Text>
      <Text style={{ color: C.muted, fontSize: 13 }}>{tr('Sizdəki versiya')}: {myVersion()}{info.latest ? `  →  ${info.latest}` : ''}</Text>
      <Btn title={Platform.OS === 'ios' ? tr('App Store-da yenilə') : tr('Google Play-də yenilə')} icon="download-outline" onPress={open} />
    </View>
  );
}
