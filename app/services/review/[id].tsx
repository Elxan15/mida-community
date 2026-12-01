import { useState } from 'react';
import { Alert, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Btn, Chip, Field, Screen, StarPicker, s, goBack } from '@/components/ui';
import { rpc } from '@/lib/api';
import { PRICE_FAIR } from '@/lib/labels';

export default function ReviewScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [stars, setStars] = useState(0);
  const [price, setPrice] = useState<'ucuz' | 'normal' | 'baha'>('normal');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (!stars) return Alert.alert('Ulduz seçin');
    setBusy(true);
    try {
      await rpc('submit_service_review', { p_request: Number(id), p_stars: stars, p_price: price, p_comment: comment });
      Alert.alert('Təşəkkürlər! ⭐', '+5 bonus qazandınız');
      goBack();
    } catch (e) {
      Alert.alert('Alınmadı', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title="Göndər" onPress={submit} loading={busy} />}>
      <Stack.Screen options={{ title: 'Qiymətləndir' }} />
      <StarPicker label="Xidmətdən razı qaldınız?" value={stars} onChange={setStars} />
      <Text style={s.label}>Qiymət necə idi?</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {PRICE_FAIR.map((p) => <Chip key={p.key} label={p.label} active={price === p.key} onPress={() => setPrice(p.key)} />)}
      </View>
      <Field label="Şərh" value={comment} onChangeText={setComment} multiline placeholder="Digər sakinlər üçün təcrübənizi yazın" />
    </Screen>
  );
}
