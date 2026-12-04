import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card } from '@/components/ui';
import { canPinWidget, getOffer, markOffer, pinWidget, snoozeOffer, widgetsSupported, type WidgetKind } from '@/lib/widget';
import { rpc } from '@/lib/api';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Profildə "Widget əlavə et" — hər kəsə öz roluna uyğun (yalnız Android) */
export function WidgetOffer({ isPro, force }: { isPro: boolean; force?: boolean }) {
  const [show, setShow] = useState(false);
  const [agent, setAgent] = useState(false);
  const [kind, setKind] = useState<WidgetKind>('home');

  useEffect(() => {
    if (!widgetsSupported) return;
    getOffer().then((o) => setShow(!!force || (!o.added && (!o.until || o.until < Date.now()))));
    rpc<{ agents?: boolean; me?: { status: string } | null }>('estate_settings')
      .then((e) => setAgent(!!e?.agents && e?.me?.status === 'active'))
      .catch(() => null);
  }, [force]);

  if (!widgetsSupported || !show) return null;
  const opts: { k: WidgetKind; t: string; sub: string; icon: keyof typeof Ionicons.glyphMap }[] = [
    { k: 'home', t: tr('Bina vəziyyəti'), sub: tr('Problem varmı — rəngdən bilinir'), icon: 'business' },
  ];
  if (isPro && canPinWidget) opts.push({ k: 'pro', t: tr('Sifarişlərim'), sub: tr('Yeni sorğular, bugünkü iş, reytinq'), icon: 'briefcase' });
  if (agent && canPinWidget) opts.push({ k: 'estate', t: tr('Elanlarım'), sub: tr('Aktiv elan, limit, baxış, VIP'), icon: 'home' });

  const add = () =>
    !canPinWidget
      ? Alert.alert(
          tr('iPhone-da widget belə əlavə olunur'),
          tr('1. Ana ekranda boş yerə basıb saxlayın.\n2. Yuxarı solda "Düzəliş et" → "Widget əlavə et".\n3. Axtarışda MİDA yazın, ölçünü seçin.\n4. Widgetə basıb saxlayın → "Widgeti redaktə et" → binanızı seçin.'),
          [{ text: tr('Başa düşdüm'), onPress: () => { markOffer({ added: true }); setShow(false); } }],
        )
      : pinWidget(kind)
      .then(() => setShow(false))
      .catch(() =>
        Alert.alert(tr('Widget əlavə et'), tr('Ana ekranda boş yerə basıb saxlayın → "Vidcetlər" → MİDA İcma seçin.')),
      );

  return (
    <Card style={{ backgroundColor: C.teal, gap: 10 }}>
      <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900' }}>{tr('Widget əlavə et')}</Text>
      <Text style={{ color: '#E4F0F1' }}>{tr('Lazım olanı ana ekranda görün — tətbiqi açmadan.')}</Text>
      {opts.map((o) => (
        <Pressable
          key={o.k}
          onPress={() => setKind(o.k)}
          accessibilityRole="radio"
          accessibilityState={{ selected: kind === o.k }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: kind === o.k ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.08)' }}
        >
          <Ionicons name={o.icon} size={20} color={C.yellow} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{o.t}</Text>
            <Text style={{ color: '#D8ECEE', fontSize: 12 }}>{o.sub}</Text>
          </View>
          <Ionicons name={kind === o.k ? 'radio-button-on' : 'radio-button-off'} size={20} color="#fff" />
        </Pressable>
      ))}
      <Btn title={canPinWidget ? tr('Ana ekrana əlavə et') : tr('Necə əlavə edim?')} kind="yellow" icon="add-circle" onPress={add} />
      {!force ? (
        <Pressable onPress={() => snoozeOffer().then(() => setShow(false))} style={{ alignSelf: 'center', padding: 6 }}>
          <Text style={{ color: '#D8ECEE', fontWeight: '700' }}>{tr('Sonra')}</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}
