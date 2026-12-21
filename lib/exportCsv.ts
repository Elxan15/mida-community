import { Platform, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';

/** Cədvəli CSV kimi paylaş (Excel, Google Sheets, Numbers açır). iPhone-da fayl, Android-də mətn kimi. */
export async function exportCsv(name: string, rows: (string | number | boolean | null | undefined)[][]) {
  const esc = (v: unknown) => {
    const t = v == null ? '' : String(v);
    return /[",;\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  // Excel Azərbaycan hərflərini düzgün açsın deyə BOM
  const csv = '\uFEFF' + rows.map((r) => r.map(esc).join(',')).join('\n');
  if (Platform.OS === 'ios' && FileSystem.cacheDirectory) {
    const uri = `${FileSystem.cacheDirectory}${name}.csv`;
    await FileSystem.writeAsStringAsync(uri, csv, { encoding: FileSystem.EncodingType.UTF8 });
    await Share.share({ url: uri, title: name });
  } else {
    await Share.share({ message: csv, title: name });
  }
}
