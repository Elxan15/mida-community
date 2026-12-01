import { useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MidaMap } from './MidaMap';
import { Btn, Row, s } from './ui';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';

/** Admin üçün: xəritəyə toxunub nöqtə seçmək */
export function MapPicker({ visible, initial, onClose, onPick }: { visible: boolean; initial?: { lat: number; lng: number } | null; onClose: () => void; onPick: (lat: number, lng: number) => void }) {
  const g = useGeo();
  const [pt, setPt] = useState<{ lat: number; lng: number } | null>(initial || null);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <View style={{ padding: 12, gap: 4 }}>
          <Text style={s.title}>Xəritədə yeri seçin</Text>
          <Text style={s.muted}>{pt ? `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}` : 'Xəritəyə toxunun'}</Text>
        </View>
        <View style={{ flex: 1 }}>
          {visible ? (
            <MidaMap
              areas={g.areas}
              buildings={g.buildings}
              places={[]}
              cats={g.placeCats}
              state={{ area: null, showBuildings: true, showPlaces: false, cats: [], utility: false, search: '' }}
              pickMode
              pickAt={pt}
              onPick={(lat, lng) => setPt({ lat, lng })}
            />
          ) : null}
        </View>
        <Row style={{ padding: 12 }}>
          <Btn title="Ləğv" kind="ghost" onPress={onClose} style={{ flex: 1 }} />
          <Btn title="Seç" disabled={!pt} onPress={() => { if (pt) onPick(pt.lat, pt.lng); onClose(); }} style={{ flex: 1 }} />
        </Row>
      </SafeAreaView>
    </Modal>
  );
}
