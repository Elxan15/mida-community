import { Text, View } from 'react-native';
import { C } from '@/lib/theme';

const n = (x: number) => (x > 99 ? '99+' : String(x));

/** Mesajlar ikonunun üstündə iki ayrı rəqəm: şəxsi mesajlar — qırmızı (yuxarıda), icma müzakirəsi — yaşıl (aşağıda) */
export function MsgBadges({ personal, hall, ring = '#fff' }: { personal: number; hall: number; ring?: string }) {
  return (
    <>
      {personal ? (
        <View style={{ position: 'absolute', top: 2, right: 2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: C.red, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: ring }}>
          <Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '900' }}>{n(personal)}</Text>
        </View>
      ) : null}
      {hall ? (
        <View style={{ position: 'absolute', bottom: 2, right: 2, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: '#1FA463', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3, borderWidth: 1.5, borderColor: ring }}>
          <Text style={{ color: '#fff', fontSize: 9.5, fontWeight: '900' }}>{n(hall)}</Text>
        </View>
      ) : null}
    </>
  );
}
