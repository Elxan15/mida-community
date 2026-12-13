import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { getMyLocation } from '@/lib/location';
import { MidaMap, type MapHandle } from './MidaMap';
import { Btn, Row, s } from './ui';
import { useGeo } from '@/lib/geo';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

type Pt = { lat: number; lng: number };

/** Xəritəyə toxunub nöqtə seçmək və ya binanın künclərini toxunaraq formasını çəkmək */
export function MapPicker({
  visible,
  initial,
  onClose,
  onPick,
  poly,
  initialPoly,
  onPoly,
}: {
  visible: boolean;
  initial?: Pt | null;
  onClose: () => void;
  onPick?: (lat: number, lng: number) => void;
  poly?: boolean;
  initialPoly?: [number, number][] | null;
  onPoly?: (pts: [number, number][]) => void;
}) {
  const g = useGeo();
  const map = useRef<MapHandle>(null);
  const [pt, setPt] = useState<Pt | null>(initial || null);
  const [pts, setPts] = useState<[number, number][]>(initialPoly || []);
  const [locating, setLocating] = useState(false);
  // hər açılışda başlanğıc nöqtəyə qayıt (əvvəlki seçim "ilişib" qalmasın)
  useEffect(() => {
    if (visible) {
      setPt(initial || null);
      setPts(initialPoly || []);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const myLoc = async () => {
    setLocating(true);
    const me = await getMyLocation();
    setLocating(false);
    if (me) setPt(me);
  };
  const done = () => {
    if (poly) {
      if (pts.length >= 3) onPoly?.(pts);
    } else if (pt) onPick?.(pt.lat, pt.lng);
    onClose();
  };
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="fullScreen">
      <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom', 'left', 'right']}>
        <View style={{ padding: 12, gap: 4 }}>
          <Text style={s.title}>{poly ? tr("Binanın formasını çəkin") : tr("Xəritədə yeri seçin")}</Text>
          <Text style={s.muted}>
            {poly
              ? pts.length < 3
                ? `${tr('Binanın künclərinə ardıcıl toxunun')} (${pts.length}/3+)`
                : `${pts.length} ${tr('künc · hazırdırsa «Saxla» basın')}`
              : pt
                ? `${pt.lat.toFixed(6)}, ${pt.lng.toFixed(6)}`
                : tr("Xəritəyə toxunun")}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          {visible ? (
            <MidaMap
              ref={map}
              areas={g.areas}
              buildings={g.buildings}
              places={[]}
              cats={g.placeCats}
              state={{ area: null, showBuildings: true, showPlaces: false, cats: [], utility: false, search: '' }}
              pickMode={!poly}
              pickAt={poly ? null : pt}
              onPick={(lat, lng) => setPt({ lat, lng })}
              drawMode={!!poly}
              drawPts={pts}
              onPoly={setPts}
            />
          ) : null}
        </View>
        <Row style={{ padding: 12, flexWrap: 'wrap' }}>
          <Btn title={tr('Ləğv')} kind="ghost" onPress={onClose} style={{ flex: 1 }} />
          {!poly ? <Btn title={tr('Mənim yerim')} kind="ghost" icon="navigate" loading={locating} onPress={myLoc} style={{ flex: 1 }} /> : null}
          {poly ? <Btn title={tr('Geri al')} kind="ghost" icon="arrow-undo" disabled={!pts.length} onPress={() => map.current?.undoDraw()} style={{ flex: 1 }} /> : null}
          <Btn title={poly ? tr("Saxla") : tr("Seç")} disabled={poly ? pts.length < 3 : !pt} onPress={done} style={{ flex: 1 }} />
        </Row>
      </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}
