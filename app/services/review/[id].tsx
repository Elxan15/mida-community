import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Chip, Field, Screen, StarPicker, s, goBack } from '@/components/ui';
import { rpc } from '@/lib/api';
import { PRICE_FAIR } from '@/lib/labels';
import { tr } from '@/lib/i18n';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [stars, setStars] = useState(0);
  const [price, setPrice] = useState<'ucuz' | 'normal' | 'baha'>('normal');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!stars) return Alert.alert(tr('Ulduz seçin'));
    setBusy(true);
    try {
      await rpc('submit_service_review', { p_request: Number(id), p_stars: stars, p_price: price, p_comment: comment });
      Alert.alert(tr('Təşəkkürlər! ⭐'), tr('+5 bonus qazandınız'));
      goBack();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title={tr('Göndər')} onPress={submit} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Qiymətləndir') }} />
      <StarPicker label={tr('Xidmətdən razı qaldınız?')} value={stars} onChange={setStars} />
      <Text style={s.label}>{tr('Qiymət necə idi?')}</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {PRICE_FAIR.map((p) => <Chip key={p.key} label={p.label} active={price === p.key} onPress={() => setPrice(p.key)} />)}
      </View>
      <Field label={tr('Şərh')} value={comment} onChangeText={setComment} multiline placeholder={tr('Digər sakinlər üçün təcrübənizi yazın')} />
    </Screen>
  );
}
