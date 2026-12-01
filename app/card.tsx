import { useCallback, useState } from 'react';
import { Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import QRCode from 'react-native-qrcode-svg';
import { Badge, Card, Row, Screen, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { supabase } from '@/lib/supabase';
import { buildingLabel } from '@/lib/labels';
import { C } from '@/lib/theme';

type Partner = { id: number; name: string; discount_text: string; categories: { name: string } | null };

export default function CardScreen() {
  const { profile, refresh } = useAuth();
  const [partners, setPartners] = useState<Partner[]>([]);

  useFocusEffect(
    useCallback(() => {
      refresh();
      supabase
        .from('providers')
        .select('id,name,discount_text,categories(name)')
        .eq('status', 'approved')
        .not('discount_text', 'is', null)
        .limit(50)
        .then(({ data }) => setPartners((data as unknown as Partner[]) || []));
    }, [refresh]),
  );

  if (!profile) return null;

  return (
    <Screen>
      <View style={{ backgroundColor: C.teal, borderRadius: 24, padding: 20, gap: 16, overflow: 'hidden' }}>
        <View style={{ position: 'absolute', right: -40, top: -40, width: 160, height: 160, borderRadius: 80, backgroundColor: 'rgba(242,181,68,.18)' }} />
        <Row style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <View>
            <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 12, letterSpacing: 1 }}>MIDA COMMUNITY</Text>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900', marginTop: 4 }}>{profile.full_name}</Text>
            <Text style={{ color: 'rgba(255,255,255,.85)' }}>{buildingLabel(profile.building)}</Text>
          </View>
          <View style={{ backgroundColor: C.yellow, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
            <Text style={{ fontWeight: '800', fontSize: 11 }}>Sakin</Text>
          </View>
        </Row>
        <View style={{ backgroundColor: '#fff', borderRadius: 18, padding: 16, alignSelf: 'center', alignItems: 'center', gap: 8 }}>
          <QRCode value={`mida:${profile.qr_secret}`} size={200} color={C.ink} backgroundColor="#fff" />
          <Text style={[s.muted, { fontSize: 12 }]}>Xidmətçi bu kodu oxudur</Text>
        </View>
        <Row style={{ justifyContent: 'space-between', backgroundColor: 'rgba(255,255,255,.12)', borderRadius: 14, padding: 12 }}>
          <View>
            <Text style={{ color: 'rgba(255,255,255,.8)', fontSize: 12 }}>Qonşu xalı</Text>
            <Text style={{ color: '#fff', fontSize: 20, fontWeight: '900' }}>{profile.points}</Text>
          </View>
          <Text style={{ color: 'rgba(255,255,255,.9)', fontSize: 12, textAlign: 'right' }}>
            "Gəldi" bildirdin: +10{'\n'}Rəy yazdın: +5
          </Text>
        </Row>
      </View>

      <Card>
        <Text style={s.label}>Necə işləyir?</Text>
        <Text style={s.body}>1. Usta, müəllim və ya obyektdən xidmət alanda bu QR-i göstərin.</Text>
        <Text style={s.body}>2. Onlar appda oxudan kimi sizə "qiymətləndirin" bildirişi gəlir.</Text>
        <Text style={s.body}>3. Partnyor obyektlərdə eyni QR ilə endirim alırsınız.</Text>
      </Card>

      <Text style={[s.title, { marginTop: 4 }]}>Endirim verən partnyorlar</Text>
      {partners.map((p) => (
        <Card key={p.id} onPress={() => router.push(`/provider/${p.id}`)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 15 }}>{p.name}</Text>
              <Text style={s.muted}>{p.categories?.name}</Text>
            </View>
            <Badge text={p.discount_text} tone="green" />
          </Row>
        </Card>
      ))}
      {!partners.length ? <Text style={s.muted}>Partnyorlar tezliklə əlavə olunacaq.</Text> : null}
    </Screen>
  );
}
