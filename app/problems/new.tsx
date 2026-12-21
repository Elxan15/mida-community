import { useState } from 'react';
import { Alert, Pressable, Text, View } from 'react-native';
import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Btn, Card, Chip, Field, Note, Photo, Screen, Segmented, s } from '@/components/ui';
import { BuildingPicker } from '@/components/BuildingPicker';
import { useAuth } from '@/lib/auth';
import { askPhoto, rpc } from '@/lib/api';
import { INCIDENT_KINDS, SCOPES, kindOf } from '@/lib/labels';
import { useGeo } from '@/lib/geo';
import { useLayout } from '@/lib/layout';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { EmergencyCard } from '@/components/Emergency';

export default function NewProblem() {
  const { profile, isAdmin } = useAuth();
  const g = useGeo();
  const L = useLayout();
  const params = useLocalSearchParams<{ building?: string; kind?: string }>();
  const pb = params.building ? Number(params.building) : null;
  const [kind, setKind] = useState<string>(params.kind || '');
  const [scope, setScope] = useState<'building' | 'area' | 'global'>('building');
  const [areaId, setAreaId] = useState<number | null>(pb ? g.buildings.find((b) => b.id === pb)?.area_id ?? null : profile?.area_id ?? null);
  const [buildingId, setBuildingId] = useState<number | null>(pb ?? profile?.building_id ?? null);
  const [title, setTitle] = useState('');
  const [weak, setWeak] = useState(false);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const t = L.tile(L.isTablet ? 130 : 100);

  const submit = async () => {
    if (!kind) return Alert.alert(tr('Problemin növünü seçin'));
    if (scope === 'building' && !buildingId) return Alert.alert(tr('Binanı seçin'));
    const util = ['su', 'isiq', 'qaz', 'istilik', 'internet'].includes(kind);
    if (/^\+?[0-9][0-9 ()-]{6,}$/.test(title.trim())) return Alert.alert(tr('Başlıqda telefon nömrəsi var — problemi sözlə yazın'));
    if (!util && title.trim().length < 4 && note.trim().length < 4) return Alert.alert(tr('Problemi qısaca yazın'), tr('Qonşular nə baş verdiyini bilsin — məs.: "Girişdə lampa yanmır"'));
    if (note.trim().length < 5 && kind === 'diger') return Alert.alert(tr('Ətraflı yazın ki, admin başa düşsün'));
    setBusy(true);
    try {
      const r = await rpc<{ id: number; merged: boolean }>('report_incident', {
        p_kind: kind, p_scope: scope, p_area: areaId, p_building: buildingId, p_title: title.trim() || (weak ? kindOf(kind).weak : '') || note.trim().split('\n')[0].slice(0, 90), p_note: note, p_photo: photo,
      });
      Alert.alert(
        r.merged ? 'Qeydə alındı' : 'Göndərildi',
        r.merged ? 'Bu problem artıq bildirilib — sizin səsiniz əlavə olundu.' : isAdmin ? 'Problem yaradıldı.' : 'Admin yoxlayıb təsdiqləyəndən sonra hamıya bildiriş gedəcək.',
      );
      router.replace(`/problems/${r.id}`);
    } catch (e) {
      Alert.alert(tr('Göndərilmədi'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Btn title={tr('Bildir — qonşular görsün')} kind="danger" icon="send" onPress={submit} loading={busy} />}>
      <Stack.Screen options={{ title: tr('Problem bildir') }} />
      <View>
        <Text style={[s.h1, { fontSize: 22 }]}>{tr('Nə baş verib?')}</Text>
        <Text style={s.muted}>{tr('1 dəqiqə · qonşular dərhal görəcək')}</Text>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {INCIDENT_KINDS.map((k) => {
          const on = kind === k.key;
          return (
            <Pressable
              key={k.key}
              onPress={() => setKind(k.key)}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              style={{ width: t.w, paddingVertical: 14, paddingHorizontal: 6, borderRadius: 20, alignItems: 'center', gap: 6, borderWidth: on ? 2.5 : 2, borderColor: on ? k.color : C.line, backgroundColor: on ? k.color + '1A' : '#fff' }}
            >
              <Ionicons name={k.icon} size={28} color={k.color} />
              <Text style={{ fontWeight: '800', color: C.ink, textAlign: 'center', fontSize: 13 }}>{k.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <EmergencyCard kind={kind} />
      {kindOf(kind).weak && kind !== 'diger' ? (
        <>
          <Text style={s.label}>{tr('Vəziyyət')}</Text>
          <Segmented value={weak ? 'weak' : 'down'} onChange={(v) => setWeak(v === 'weak')} items={[{ key: 'down', label: tr(kindOf(kind).down) }, { key: 'weak', label: tr(kindOf(kind).weak as string) }]} />
        </>
      ) : null}
      <Text style={s.label}>{tr('Harada?')}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SCOPES.map((x) => <Chip key={x.key} label={x.label} active={scope === x.key} onPress={() => setScope(x.key)} />)}
      </View>
      {scope !== 'global' ? (
        <Card>
          <BuildingPicker areaId={areaId} buildingId={scope === 'building' ? buildingId : null} onChange={(a, b) => { setAreaId(a); setBuildingId(b); }} allowAreaOnly={scope === 'area'} />
        </Card>
      ) : null}
      <Field label={['su', 'isiq', 'qaz', 'istilik', 'internet'].includes(kind) ? tr('Başlıq (istəyə görə)') : tr('Qısaca nə baş verib? *')} value={title} onChangeText={setTitle} placeholder={tr('Məs.: Girişdə lampa yanmır')} maxLength={120} textContentType="none" autoComplete="off" />
      <Field label={tr('Ətraflı')} value={note} onChangeText={setNote} multiline placeholder={tr('Nə vaxtdan, harada, necə?')} textContentType="none" autoComplete="off" />
      <Photo uri={photo} />
      <Btn title={photo ? tr('Şəkli dəyiş') : tr('Şəkil əlavə et')} kind="ghost" icon="camera" style={{ borderStyle: 'dashed', borderWidth: 2, backgroundColor: 'transparent' }} onPress={() => profile && askPhoto(profile.id, 'problem', setPhoto)} />
      <Note>{tr("Eyni problemi başqası da bildiribsə, avtomatik birləşir və sayğac artır. Admin təsdiqləyəndən sonra əlaqədar sakinlərə bildiriş gedir. ")}{g.areaName(areaId) ? '' : ''}</Note>
    </Screen>
  );
}
