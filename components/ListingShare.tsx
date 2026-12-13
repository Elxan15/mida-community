import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, Share, Text, View, useWindowDimensions } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { WebView } from 'react-native-webview';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { prettyPhone } from '@/lib/phone';

export type ShareData = {
  id: number; title: string; price: string; deal: string; emoji: string;
  facts: string[]; place: string | null; phone: string; name: string | null; photo: string | null; vip: boolean;
};

/** Elan üçün Instagram/WhatsApp ölçülü (1080×1350) paylaşım şəkli: foto, qiymət, xüsusiyyətlər və əlaqə nömrəsi.
 *  Əlavə paket olmadan — WebView içindəki canvas-da çəkilir, JPEG kimi telefona yazılır. */
const HTML = (d: ShareData, img: string | null) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>html,body{margin:0;background:#EEF2F1}canvas{width:100%;height:auto;display:block}</style></head><body><canvas id="c" width="1080" height="1350"></canvas>
<script>
var D=${JSON.stringify(d)}, IMG=${JSON.stringify(img)};
var c=document.getElementById('c'),x=c.getContext('2d');
function rr(X,Y,W,H,R){x.beginPath();x.moveTo(X+R,Y);x.arcTo(X+W,Y,X+W,Y+H,R);x.arcTo(X+W,Y+H,X,Y+H,R);x.arcTo(X,Y+H,X,Y,R);x.arcTo(X,Y,X+W,Y,R);x.closePath()}
function wrap(t,X,Y,maxW,lh,maxL){var w=t.split(' '),l='',n=0;for(var i=0;i<w.length;i++){var tt=l?l+' '+w[i]:w[i];if(x.measureText(tt).width>maxW&&l){x.fillText(l,X,Y);Y+=lh;n++;l=w[i];if(n>=maxL-1){var rest=w.slice(i).join(' ');while(x.measureText(rest+'…').width>maxW&&rest.length)rest=rest.slice(0,-1);x.fillText(rest+(rest.length<w.slice(i).join(' ').length?'…':''),X,Y);return Y+lh}}else l=tt}x.fillText(l,X,Y);return Y+lh}
function draw(im){
 x.fillStyle='#ffffff';x.fillRect(0,0,1080,1350);
 var PH=760;
 if(im){var s=Math.max(1080/im.width,PH/im.height),w=im.width*s,h=im.height*s;x.save();x.beginPath();x.rect(0,0,1080,PH);x.clip();x.drawImage(im,(1080-w)/2,(PH-h)/2,w,h);x.restore();}
 else{x.fillStyle='#0B4F55';x.fillRect(0,0,1080,PH);x.font='220px sans-serif';x.textAlign='center';x.fillText(D.emoji,540,460);x.textAlign='left'}
 // yuxarı etiketlər
 x.font='800 40px -apple-system,Roboto,sans-serif';
 var tag=D.deal;var tw=x.measureText(tag).width+56;x.fillStyle='#0B4F55';rr(40,40,tw,76,38);x.fill();x.fillStyle='#fff';x.fillText(tag,68,93);
 if(D.vip){x.fillStyle='#FFC83D';rr(60+tw,40,140,76,38);x.fill();x.fillStyle='#14211F';x.fillText('VIP',94+tw,93)}
 // qiymət lenti
 x.fillStyle='#14211F';rr(40,PH-70,1000,140,34);x.fill();
 x.fillStyle='#FFC83D';x.font='900 78px -apple-system,Roboto,sans-serif';x.fillText(D.price,80,PH+28);
 // başlıq
 x.fillStyle='#14211F';x.font='900 56px -apple-system,Roboto,sans-serif';var y=wrap(D.title,48,PH+150,984,66,2);
 // xüsusiyyətlər
 x.font='700 38px -apple-system,Roboto,sans-serif';var X=48;y+=4;
 for(var i=0;i<D.facts.length&&i<4;i++){var t=D.facts[i],w=x.measureText(t).width+44;if(X+w>1032){X=48;y+=74}x.fillStyle='#EEF2F1';rr(X,y-46,w,64,20);x.fill();x.fillStyle='#14211F';x.fillText(t,X+22,y);X+=w+14}
 if(D.place){y+=70;x.fillStyle='#5B6B6A';x.font='600 36px -apple-system,Roboto,sans-serif';wrap('📍 '+D.place,48,y,984,44,1)}
 // əlaqə
 var cy=1350-200;x.fillStyle='#E5F3F3';rr(40,cy,1000,150,34);x.fill();
 x.fillStyle='#0B4F55';x.font='900 62px -apple-system,Roboto,sans-serif';x.fillText('📞 '+D.phone,80,cy+78);
 x.fillStyle='#3E5352';x.font='600 34px -apple-system,Roboto,sans-serif';x.fillText((D.name?D.name+' · ':'')+'MİDA Sakinləri',80,cy+124);
 window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({ready:true}));
}
window.getJpeg=function(){try{window.ReactNativeWebView.postMessage(JSON.stringify({jpeg:c.toDataURL('image/jpeg',0.9).split(',')[1]}))}catch(e){window.ReactNativeWebView.postMessage(JSON.stringify({error:String(e)}))}};
if(IMG){var im=new Image();im.onload=function(){draw(im)};im.onerror=function(){draw(null)};im.src='data:image/jpeg;base64,'+IMG}else draw(null);
</script></body></html>`;

export function ListingShare({ data, visible, onClose }: { data: ShareData; visible: boolean; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const web = useRef<WebView>(null);
  const [img, setImg] = useState<string | null | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const pending = useRef<((b64: string) => void) | null>(null);
  const W = Math.min(width - 32, 420);

  // elanın ilk şəklini yerli fayla endirib base64 kimi ötürürük (canvas «çirklənməsin»)
  useEffect(() => {
    if (!visible) { setReady(false); return; }
    if (img !== undefined) return;
    (async () => {
      if (!data.photo) return setImg(null);
      try {
        const f = `${FileSystem.cacheDirectory}share-src-${data.id}.jpg`;
        await FileSystem.downloadAsync(data.photo, f);
        setImg(await FileSystem.readAsStringAsync(f, { encoding: FileSystem.EncodingType.Base64 }));
      } catch { setImg(null); }
    })();
  }, [visible, data.photo, data.id, img]);

  const getFile = () => new Promise<string>((resolve, reject) => {
    pending.current = async (b64) => {
      try {
        const f = `${FileSystem.cacheDirectory}MIDA-elan-${data.id}.jpg`;
        await FileSystem.writeAsStringAsync(f, b64, { encoding: FileSystem.EncodingType.Base64 });
        resolve(f);
      } catch (e) { reject(e); }
    };
    web.current?.injectJavaScript('window.getJpeg();true;');
  });

  const text = `${data.emoji} ${data.title}\n💰 ${data.price}\n📞 ${data.phone}${data.name ? ` (${data.name})` : ''}\n\n📲 midacommunity://emlak/${data.id}\n🌐 https://midasakinleri.com`;

  const shareImage = async () => {
    setBusy(true);
    try {
      const f = await getFile();
      if (Platform.OS === 'ios') {
        await Share.share({ url: f, message: text });
      } else {
        // Android: şəkli seçdiyiniz qovluğa (məs. Pictures) yazırıq — sonra Instagram/WhatsApp-da qalereyadan seçilir
        const perm = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!perm.granted) return;
        const b64 = await FileSystem.readAsStringAsync(f, { encoding: FileSystem.EncodingType.Base64 });
        const uri = await FileSystem.StorageAccessFramework.createFileAsync(perm.directoryUri, `MIDA-elan-${data.id}-${Date.now()}`, 'image/jpeg');
        await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
        Alert.alert('✅ ' + tr('Şəkil yadda saxlanıldı'), tr('Instagram və ya WhatsApp-da qalereyadan seçib paylaşa bilərsiniz. Mətni də göndərmək üçün «Mətni paylaş» basın.'));
      }
    } catch (e) { Alert.alert(tr('Alınmadı'), (e as Error).message); } finally { setBusy(false); }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} presentationStyle="pageSheet">
      <View style={{ flex: 1, backgroundColor: '#EEF2F1', paddingTop: 16, alignItems: 'center', gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', width: W }}>
          <Text style={{ flex: 1, fontSize: 18, fontWeight: '900', color: C.ink }}>📸 {tr('Paylaşım şəkli')}</Text>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={26} color={C.ink} /></Pressable>
        </View>
        <View style={{ width: W, height: W * 1.25, borderRadius: 18, overflow: 'hidden', backgroundColor: '#fff' }}>
          {img === undefined ? <ActivityIndicator color={C.teal} style={{ marginTop: W * 0.55 }} /> : (
            <WebView ref={web} originWhitelist={['*']} source={{ html: HTML({ ...data, phone: prettyPhone(data.phone) || data.phone }, img) }} scrollEnabled={false}
              onMessage={(e) => {
                try {
                  const m = JSON.parse(e.nativeEvent.data);
                  if (m.ready) setReady(true);
                  if (m.jpeg && pending.current) { const fn = pending.current; pending.current = null; fn(m.jpeg); }
                  if (m.error) { setBusy(false); Alert.alert(tr('Alınmadı'), m.error); }
                } catch { /* */ }
              }} style={{ backgroundColor: 'transparent' }} />
          )}
        </View>
        <Text style={{ color: C.muted, fontSize: 12.5, width: W, textAlign: 'center' }}>{tr('Instagram post və WhatsApp status üçün hazır ölçü (1080×1350). Əlaqə nömrəsi şəklin üstündədir.')}</Text>
        <View style={{ flexDirection: 'row', gap: 8, width: W }}>
          <Pressable onPress={shareImage} disabled={!ready || busy} style={{ flex: 1.4, minHeight: 50, borderRadius: 14, backgroundColor: C.teal, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center', opacity: !ready || busy ? 0.6 : 1 }}>
            {busy ? <ActivityIndicator color="#fff" /> : <><Ionicons name={Platform.OS === 'ios' ? 'share-outline' : 'download-outline'} size={18} color="#fff" /><Text style={{ color: '#fff', fontWeight: '900' }}>{Platform.OS === 'ios' ? tr('Şəkli paylaş') : tr('Şəkli yadda saxla')}</Text></>}
          </Pressable>
          <Pressable onPress={() => Share.share({ message: text })} style={{ flex: 1, minHeight: 50, borderRadius: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: C.line, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="logo-whatsapp" size={18} color="#25D366" /><Text style={{ color: C.ink, fontWeight: '900' }}>{tr('Mətni paylaş')}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
