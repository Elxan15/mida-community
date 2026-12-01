import { useCallback, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Btn, Card, Chip, Field, Note, Row, Screen, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { INCIDENT_KINDS, ago, buildingLabel, kindOf } from '@/lib/labels';
import { notify, pickAndUpload } from '@/lib/api';
import { C } from '@/lib/theme';
import type { Incident } from '@/lib/types';

export default function Report() {
  const { profile } = useAuth();
  const [kind, setKind] = useState('su');
  const [scope, setScope] = useState<'building' | 'global'>('building');
  const [building, setBuilding] = useState(profile?.building || '');
  const [entrance, setEntrance] = useState(profile?.entrance || '');
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Incident[]>([]);

  const loadOpen = useCallback(async () => {
    if (!profile?.complex_id) return;
    const { data } = await supabase
      .from('incidents')
      .select('*')
      .eq('complex_id', profile.complex_id)
      .in('status', ['active', 'pending'])
      .order('created_at', { ascending: false })
      .limit(10);
    setOpen((data as Incident[]) || []);
  }, [profile?.complex_id]);

  useFocusEffect(
    useCallback(() => {
      loadOpen();
      setBuilding(profile?.building || '');
    }, [loadOpen, profile?.building]),
  );

  const confirm = async (id: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    const { error } = await supabase.rpc('confirm_incident', { p_id: id });
    if (error) return Alert.alert('Xəta', errText(error));
    loadOpen();
    Alert.alert('Təşəkkürlər', 'Sizin də problemdən təsirləndiyiniz qeyd olundu.');
  };

  const addPhoto = async () => {
    try {
      const url = await pickAndUpload(profile!.id, 'incident');
      if (url) setPhoto(url);
    } catch (e) {
      Alert.alert('Şəkil yüklənmədi', errText(e));
    }
  };

  const submit = async () => {
    if (scope === 'building' && !building) return Alert.alert('Bina seçin', 'Problem hansı binadadır?');
    if (kind === 'diger' && note.trim().length < 5) return Alert.alert('Qısa izah yazın', '"Digər" seçəndə problemi bir cümlə ilə yazın.');
    setBusy(true);
    const { data, error } = await supabase.rpc('report_incident', {
      p_kind: kind,
      p_scope: scope,
      p_building: building,
      p_entrance: entrance,
      p_note: note,
      p_photo: photo || '',
    });
    setBusy(false);
    if (error) return Alert.alert('Göndərilmədi', errText(error));
    const res = data as { id: number; merged: boolean };
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    if (!res.merged) notify('admin_new', 'incident');
    setNote('');
    setPhoto(null);
    Alert.alert(
      res.merged ? 'Artıq bildirilmişdi' : 'Göndərildi ✅',
      res.merged
        ? 'Bu problem artıq qeydə alınıb. Sizin də təsirləndiyiniz əlavə edildi.'
        : 'Admin yoxlayan kimi binanın bütün sakinlərinə bildiriş gedəcək.',
    );
    router.push(`/incident/${res.id}`);
  };

  const relevant = open.filter((i) => i.scope === 'global' || i.building === (building || profile?.building));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <Screen footer={<Btn title="Göndər" icon="send" onPress={submit} loading={busy} />}>
        <Text style={s.h1}>Problem bildir</Text>

        {relevant.length ? (
          <View style={{ gap: 8 }}>
            {relevant.map((i) => {
              const k = kindOf(i.kind);
              return (
                <Card key={i.id} style={{ backgroundColor: C.redSoft, borderWidth: 1, borderColor: '#F4C7C2' }}>
                  <Text style={{ fontSize: 11, fontWeight: '800', color: C.redDark, letterSpacing: 0.5 }}>ARTIQ BİLDİRİLİB</Text>
                  <Text style={{ fontWeight: '800', fontSize: 15 }}>
                    {k.down} · {i.scope === 'global' ? 'Bütün kompleks' : buildingLabel(i.building)}
                  </Text>
                  <Text style={s.muted}>
                    {i.confirm_count} sakin · {ago(i.created_at)}
                    {i.status === 'pending' ? ' · admin yoxlayır' : ''}
                  </Text>
                  <Btn title="Məndə də yoxdur (+1)" kind="danger" onPress={() => confirm(i.id)} />
                </Card>
              );
            })}
          </View>
        ) : null}

        <Text style={s.label}>Nə problemdir?</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {INCIDENT_KINDS.map((k) => {
            const on = kind === k.key;
            return (
              <Pressable
                key={k.key}
                onPress={() => setKind(k.key)}
                style={{
                  width: '31%',
                  flexGrow: 1,
                  alignItems: 'center',
                  gap: 6,
                  paddingVertical: 14,
                  borderRadius: 16,
                  backgroundColor: on ? C.tealSoft : '#fff',
                  borderWidth: on ? 2 : 1,
                  borderColor: on ? C.teal : C.line,
                }}
              >
                <Ionicons name={k.icon} size={24} color={on ? C.teal : C.ink} />
                <Text style={{ fontWeight: '800', color: on ? C.teal : C.ink }}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={s.label}>Kimə aiddir?</Text>
        <Row style={{ gap: 8 }}>
          <Chip label="Mənim binam" icon="business" active={scope === 'building'} onPress={() => setScope('building')} />
          <Chip label="Bütün kompleks" icon="globe" active={scope === 'global'} onPress={() => setScope('global')} />
        </Row>

        {scope === 'building' ? (
          <Row style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1 }}>
              <BuildingPicker complexId={profile?.complex_id || null} value={building} onChange={setBuilding} />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Giriş" value={entrance} onChangeText={setEntrance} keyboardType="number-pad" placeholder="—" />
            </View>
          </Row>
        ) : null}

        <Field label="Qeyd (istəyə bağlı)" value={note} onChangeText={setNote} placeholder="Məs.: səhərdən təzyiq zəif idi, indi tam kəsildi" multiline />

        {photo ? (
          <View>
            <Image source={{ uri: photo }} style={{ width: '100%', height: 180, borderRadius: 14 }} />
            <Text onPress={() => setPhoto(null)} style={{ color: C.redDark, fontWeight: '700', marginTop: 6 }}>Şəkli sil</Text>
          </View>
        ) : (
          <Btn title="Şəkil əlavə et" icon="camera" kind="soft" onPress={addPhoto} />
        )}

        <Note>
          Admin təsdiqindən sonra {scope === 'global' ? 'kompleksin bütün sakinlərinə' : `yalnız ${buildingLabel(building) || 'seçdiyiniz binanın'} sakinlərinə`} bildiriş gedir. Adınız heç yerdə göstərilmir.
        </Note>
      </Screen>
    </SafeAreaView>
  );
}
