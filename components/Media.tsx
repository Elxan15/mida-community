import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, FlatList, Image, PanResponder, Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Modal } from '@/components/SafeModal';
import * as ImageManipulator from 'expo-image-manipulator';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { pickImages, thumbOf, uploadImage, type Picked } from '@/lib/api';
import { C, R } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { useSigned } from '@/lib/privateMedia';

/** Tam ekran şəkil baxışı: kəsilmədən (contain), sürüşdürməklə keçid, iki barmaqla böyütmə */
export function ImageViewer({ urls, index = 0, visible, onClose }: { urls: string[]; index?: number; visible: boolean; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const [i, setI] = useState(index);
  const list = useRef<FlatList<string>>(null);
  useEffect(() => {
    if (visible) setI(index);
  }, [visible, index]);
  if (!visible) return null;
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} supportedOrientations={['portrait', 'landscape']} statusBarTranslucent>
      <SafeAreaProvider>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          <FlatList
            ref={list}
            data={urls}
            horizontal
            pagingEnabled
            initialScrollIndex={Math.min(index, Math.max(0, urls.length - 1))}
            getItemLayout={(_, n) => ({ length: width, offset: width * n, index: n })}
            keyExtractor={(u, n) => `${n}-${u}`}
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={(e) => setI(Math.round(e.nativeEvent.contentOffset.x / width))}
            renderItem={({ item }) => <ZoomImage uri={item} w={width} h={height} />}
          />
          <SafeAreaView edges={['top']} style={{ position: 'absolute', top: 0, left: 0, right: 0 }} pointerEvents="box-none">
            <View style={{ flexDirection: 'row', alignItems: 'center', padding: 12 }} pointerEvents="box-none">
              <Text style={{ color: '#fff', fontWeight: '800', flex: 1 }}>{urls.length > 1 ? `${i + 1} / ${urls.length}` : ''}</Text>
              <Pressable onPress={onClose} hitSlop={14} accessibilityLabel={tr('Bağla')} style={{ width: 42, height: 42, borderRadius: 21, backgroundColor: 'rgba(255,255,255,.18)', alignItems: 'center', justifyContent: 'center' }}>
                <Ionicons name="close" size={26} color="#fff" />
              </Pressable>
            </View>
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

function ZoomImage({ uri: raw, w, h }: { uri: string; w: number; h: number }) {
  const uri = useSigned(raw);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const img = <Image source={{ uri }} style={{ width: w, height: h }} resizeMode="contain" onLoadEnd={() => setLoading(false)} onError={() => setFailed(true)} />;
  return (
    <View style={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}>
      {Platform.OS === 'ios' ? (
        <ScrollView
          style={{ width: w, height: h }}
          contentContainerStyle={{ width: w, height: h, alignItems: 'center', justifyContent: 'center' }}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          bouncesZoom
        >
          {img}
        </ScrollView>
      ) : (
        img
      )}
      {loading && !failed ? <ActivityIndicator color="#fff" style={{ position: 'absolute' }} /> : null}
      {failed ? <Text style={{ color: '#fff', position: 'absolute' }}>{tr('Şəkil açılmadı')}</Text> : null}
    </View>
  );
}

/** Kiçik şəkillər cərgəsi — toxunanda tam ekran açılır */
export function Thumbs({ urls, size = 84, onRemove }: { urls: string[]; size?: number; onRemove?: (i: number) => void }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!urls.length) return null;
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {urls.map((u, i) => (
          <Pressable key={`${i}-${u}`} onPress={() => setOpen(i)} accessibilityLabel={`Şəkil ${i + 1}`}>
            <Thumb uri={u} size={size} />
            {onRemove ? (
              <Pressable onPress={() => onRemove(i)} hitSlop={10} style={{ position: 'absolute', top: -6, right: -6, backgroundColor: '#fff', borderRadius: 12 }} accessibilityLabel={tr('Şəkli sil')}>
                <Ionicons name="close-circle" size={24} color={C.red} />
              </Pressable>
            ) : null}
          </Pressable>
        ))}
      </View>
      <ImageViewer urls={urls} index={open ?? 0} visible={open != null} onClose={() => setOpen(null)} />
    </>
  );
}

/** Kiçik nüsxəni göstərir, yoxdursa orijinala keçir */
export function Thumb({ uri, size, w, h, radius = 12 }: { uri: string; size?: number; w?: number | `${number}%`; h?: number; radius?: number }) {
  const [full, setFull] = useState(false);
  useEffect(() => setFull(false), [uri]);
  const small = useSigned(thumbOf(uri));
  const big = useSigned(full ? uri : null);
  const src = full ? big : small;
  return (
    <Image
      source={src ? { uri: src } : undefined}
      onError={() => { if (!full && thumbOf(uri) !== uri) setFull(true); }}
      style={{ width: w ?? size, height: h ?? size, borderRadius: radius, backgroundColor: '#E6EBEA' }}
      resizeMode="cover"
    />
  );
}

type Up = { key: string; local: Picked; url?: string; err?: string };

/** Əsas şəkil üçün kadr: şəkli yuxarı-aşağı (və ya sağa-sola) sürüşdürüb kvadrat çərçivəni seçmək */
export function FrameSheet({ pick, onDone }: { pick: Picked | null; onDone: (p: Picked | null) => void }) {
  const { width } = useWindowDimensions();
  const S = Math.min(width - 32, 380);
  const [img, setImg] = useState<{ uri: string; w: number; h: number } | null>(null);
  const [off, setOff] = useState({ x: 0, y: 0 });
  const [busy, setBusy] = useState(false);
  const st = useRef({ x: 0, y: 0, maxX: 0, maxY: 0 });
  useEffect(() => {
    setImg(null);
    if (!pick) return;
    // EXIF fırlanmasını düzəltmək üçün bir dəfə normallaşdırırıq — ölçülər düzgün olsun
    ImageManipulator.manipulateAsync(pick.uri, [], { compress: 1, format: ImageManipulator.SaveFormat.JPEG })
      .then((r) => {
        const sc = S / Math.min(r.width, r.height);
        const maxX = r.width * sc - S, maxY = r.height * sc - S;
        st.current = { x: maxX / 2, y: maxY / 2, maxX, maxY };
        setOff({ x: maxX / 2, y: maxY / 2 });
        setImg({ uri: r.uri, w: r.width, h: r.height });
      })
      .catch(() => onDone(pick));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick?.uri]);
  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: () => true,
    onPanResponderMove: (_, g) => {
      const c = st.current;
      setOff({ x: Math.max(0, Math.min(c.maxX, c.x - g.dx)), y: Math.max(0, Math.min(c.maxY, c.y - g.dy)) });
    },
    onPanResponderRelease: (_, g) => {
      const c = st.current;
      c.x = Math.max(0, Math.min(c.maxX, c.x - g.dx)); c.y = Math.max(0, Math.min(c.maxY, c.y - g.dy));
    },
  })).current;
  const done = async () => {
    if (!img) return;
    setBusy(true);
    try {
      const sc = S / Math.min(img.w, img.h);
      const side = Math.floor(Math.min(img.w, img.h));
      const r = await ImageManipulator.manipulateAsync(img.uri, [{ crop: {
        originX: Math.max(0, Math.min(img.w - side, Math.round(off.x / sc))),
        originY: Math.max(0, Math.min(img.h - side, Math.round(off.y / sc))), width: side, height: side } }],
        { compress: 1, format: ImageManipulator.SaveFormat.JPEG });
      onDone({ uri: r.uri, width: r.width, height: r.height });
    } catch { onDone(pick); } finally { setBusy(false); }
  };
  const sc = img ? S / Math.min(img.w, img.h) : 1;
  const vertical = img ? img.h > img.w : true;
  return (
    <Modal visible={!!pick} animationType="fade" onRequestClose={() => onDone(pick)} statusBarTranslucent>
      <View style={{ flex: 1, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 16 }}>
        <Text style={{ color: '#fff', fontWeight: '900', fontSize: 18 }}>{tr('Əsas şəkli yerləşdir')}</Text>
        <Text style={{ color: '#C9CFCE', textAlign: 'center' }}>{vertical ? tr('Şəkli barmağınla yuxarı-aşağı sürüşdür — çərçivədə görünən hissə əsas şəkil olacaq') : tr('Şəkli barmağınla sağa-sola sürüşdür — çərçivədə görünən hissə əsas şəkil olacaq')}</Text>
        <View {...pan.panHandlers} style={{ width: S, height: S, overflow: 'hidden', borderRadius: 18, backgroundColor: '#222', borderWidth: 2, borderColor: '#fff' }}>
          {img ? (
            <Image source={{ uri: img.uri }} style={{ position: 'absolute', width: img.w * sc, height: img.h * sc, left: -off.x, top: -off.y }} />
          ) : <ActivityIndicator color="#fff" style={{ marginTop: S / 2 - 10 }} />}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 10 }}>
            <View style={{ backgroundColor: 'rgba(0,0,0,.45)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <Ionicons name={vertical ? 'swap-vertical' : 'swap-horizontal'} size={15} color="#fff" />
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 12 }}>{tr('Sürüşdür')}</Text>
            </View>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 10, width: S }}>
          <Pressable onPress={() => onDone(pick)} style={{ flex: 1, height: 50, borderRadius: 14, borderWidth: 1, borderColor: '#555', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{tr('Olduğu kimi')}</Text>
          </Pressable>
          <Pressable onPress={done} disabled={!img || busy} style={{ flex: 1.4, height: 50, borderRadius: 14, backgroundColor: '#E8963F', alignItems: 'center', justifyContent: 'center', opacity: !img || busy ? 0.6 : 1 }}>
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: '#fff', fontWeight: '900' }}>{tr('Hazırdır')}</Text>}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** Çoxlu şəkil seçimi: sıxma, yükləmə vəziyyəti, xətada yenidən cəhd */
export function PhotoField({
  userId, folder, value, onChange, max = 6, label = 'Şəkillər', onBusy, frameFirst,
}: {
  frameFirst?: boolean;
  userId: string;
  folder: string;
  value: string[];
  onChange: (v: string[]) => void;
  max?: number;
  label?: string;
  onBusy?: (b: boolean) => void;
}) {
  const [ups, setUps] = useState<Up[]>([]);
  const [framing, setFraming] = useState<{ p: Picked; resolve: (p: Picked | null) => void } | null>(null);
  const valRef = useRef(value);
  valRef.current = value;
  const busy = ups.some((u) => !u.url && !u.err);
  useEffect(() => onBusy?.(busy), [busy, onBusy]);

  const run = async (u: Up) => {
    setUps((x) => x.map((y) => (y.key === u.key ? { ...y, err: undefined } : y)));
    try {
      const url = await uploadImage(userId, folder, u.local);
      setUps((x) => x.filter((y) => y.key !== u.key));
      onChange([...valRef.current, url]);
    } catch (e) {
      setUps((x) => x.map((y) => (y.key === u.key ? { ...y, err: (e as Error).message || 'Alınmadı' } : y)));
    }
  };
  const add = async (camera: boolean) => {
    const left = max - value.length - ups.length;
    if (left <= 0) return Alert.alert(`${tr('Ən çoxu')} ${max} ${tr('şəkil')}`);
    const picked = await pickImages(left, camera).catch(() => [] as Picked[]);
    // əsas (birinci) şəkil üçün kadr seçimi
    if (frameFirst && picked.length && !valRef.current.length && !ups.length) {
      const f = await new Promise<Picked | null>((resolve) => setFraming({ p: picked[0], resolve }));
      setFraming(null);
      if (f) picked[0] = f;
    }
    const items = picked.map((p, i) => ({ key: `${Date.now()}-${i}`, local: p }));
    setUps((x) => [...x, ...items]);
    for (const it of items) await run(it);
  };
  const ask = () =>
    Alert.alert(label, '', [
      { text: tr('Kamera'), onPress: () => add(true) },
      { text: tr('Qalereya'), onPress: () => add(false) },
      { text: tr('Bağla'), style: 'cancel' },
    ]);

  return (
    <View style={{ gap: 8 }}>
      <Text style={{ fontWeight: '800', color: C.ink2 }}>{label} ({value.length}/{max})</Text>
      {framing ? <FrameSheet pick={framing.p} onDone={(x) => framing.resolve(x)} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Thumbs urls={value} size={78} onRemove={(i) => onChange(value.filter((_, n) => n !== i))} />
        {ups.map((u) => (
          <Pressable key={u.key} onPress={() => u.err && run(u)} style={{ width: 78, height: 78 }} accessibilityLabel={u.err ? tr("Yenidən yüklə") : tr("Yüklənir")}>
            <Image source={{ uri: u.local.uri }} style={{ width: 78, height: 78, borderRadius: 12, opacity: 0.45 }} />
            <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
              {u.err ? (
                <>
                  <Ionicons name="refresh-circle" size={30} color={C.red} />
                  <Text style={{ fontSize: 10, fontWeight: '800', color: C.red }}>{tr('Təkrar')}</Text>
                </>
              ) : (
                <ActivityIndicator color={C.teal} />
              )}
            </View>
          </Pressable>
        ))}
        {value.length + ups.length < max ? (
          <Pressable onPress={ask} style={{ width: 78, height: 78, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: C.teal, alignItems: 'center', justifyContent: 'center', backgroundColor: C.tealSoft }} accessibilityLabel={tr('Şəkil əlavə et')}>
            <Ionicons name="camera" size={24} color={C.teal} />
            <Text style={{ fontSize: 11, color: C.teal, fontWeight: '800' }}>{tr('Əlavə et')}</Text>
          </Pressable>
        ) : null}
      </View>
      {busy ? <Text style={{ color: C.muted, fontSize: 12 }}>{tr("Yüklənir: ")}{ups.filter((u) => !u.url && !u.err).length}{tr(" şəkil · sıxılaraq göndərilir")}</Text> : null}
      {ups.some((u) => u.err) ? <Text style={{ color: C.red, fontSize: 12 }}>{tr('Bəzi şəkillər yüklənmədi — üstünə toxunub yenidən cəhd edin.')}</Text> : null}
    </View>
  );
}

/** Tək şəkil (elan, bildiriş və s.) — kəsilmədən, toxunanda tam ekran */
export function ZoomablePhoto({ uri, ratio = 16 / 9 }: { uri: string; ratio?: number }) {
  const [open, setOpen] = useState(false);
  const [ar, setAr] = useState(ratio);
  useEffect(() => {
    Image.getSize(uri, (w, h) => w && h && setAr(Math.max(0.6, Math.min(2.2, w / h))), () => null);
  }, [uri]);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityLabel={tr('Şəkli böyüt')}>
        <Image source={{ uri }} style={{ width: '100%', aspectRatio: ar, borderRadius: R.m, backgroundColor: '#EEF1F0' }} resizeMode="contain" />
        <View style={{ position: 'absolute', right: 8, bottom: 8, backgroundColor: 'rgba(0,0,0,.45)', borderRadius: 14, padding: 5 }}>
          <Ionicons name="expand" size={16} color="#fff" />
        </View>
      </Pressable>
      <ImageViewer urls={[uri]} visible={open} onClose={() => setOpen(false)} />
    </>
  );
}
