import { useEffect, useState } from 'react';
import { Alert, PermissionsAndroid, Platform, Pressable, Text, View } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { decode } from 'base64-arraybuffer';
import { supabase } from '@/lib/supabase';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { chatPath, privateMediaOn, toPriv, useSigned } from '@/lib/privateMedia';

/**
 * Səs yazma — əlavə paket olmadan: WebView içində mikrofon (Web Audio) → WAV (16 kHz, mono).
 * WAV həm iPhone, həm Android-də eyni oxunur. Maks. 60 saniyə.
 * Göndərməzdən əvvəl dinləmək, silmək, yenidən yazmaq olur.
 */
const REC_HTML = (labels: Record<string, string>) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<style>
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}body{margin:0;font-family:-apple-system,system-ui,sans-serif;background:#fff;color:#14211F;display:flex;flex-direction:column;align-items:center;gap:16px;padding:18px 16px}
#t{font-size:42px;font-weight:800;font-variant-numeric:tabular-nums}#h{font-size:14px;color:#5B6B6A;text-align:center;min-height:20px}
#rec{width:96px;height:96px;border-radius:48px;border:0;background:#C8372D;color:#fff;font-size:15px;font-weight:800;box-shadow:0 6px 18px rgba(200,55,45,.35)}
#rec.on{background:#14211F;animation:p 1.2s infinite}@keyframes p{50%{transform:scale(1.06)}}
#wave{display:flex;gap:3px;align-items:center;height:40px}#wave span{width:4px;border-radius:2px;background:#0B4F55;height:6px;transition:height .1s}
audio{width:100%;display:none}.row{display:none;gap:10px;width:100%}.row button{flex:1;height:48px;border-radius:14px;border:0;font-size:15px;font-weight:800}
#del{background:#FDECEA;color:#C8372D}#again{background:#F1EFE9;color:#14211F}#send{background:#0B4F55;color:#fff;flex:1.4}
</style></head><body>
<div id="t">0:00</div><div id="wave"></div><div id="h">${labels.hint}</div>
<button id="rec">${labels.start}</button><audio id="a" controls></audio>
<div class="row" id="row"><button id="del">${labels.del}</button><button id="again">${labels.again}</button><button id="send">${labels.send}</button></div>
<script>
var W=document.getElementById('wave');for(var i=0;i<28;i++){W.appendChild(document.createElement('span'))}
var bars=W.children,ctx,src,proc,stream,chunks=[],rate=44100,t0=0,tick,b64=null,MAX=60;
function post(o){window.ReactNativeWebView.postMessage(JSON.stringify(o))}
function fmt(s){return Math.floor(s/60)+':'+('0'+Math.floor(s%60)).slice(-2)}
function stop(){if(!ctx)return;clearInterval(tick);try{proc.disconnect();src.disconnect()}catch(e){}stream.getTracks().forEach(function(t){t.stop()});
 var len=0;chunks.forEach(function(c){len+=c.length});var all=new Float32Array(len),o=0;chunks.forEach(function(c){all.set(c,o);o+=c.length});
 var r=16000,ratio=rate/r,n=Math.floor(all.length/ratio),pcm=new Int16Array(n);for(var i=0;i<n;i++){var v=all[Math.floor(i*ratio)];v=Math.max(-1,Math.min(1,v));pcm[i]=v<0?v*32768:v*32767}
 var buf=new ArrayBuffer(44+pcm.length*2),d=new DataView(buf);function w(p,s){for(var i=0;i<s.length;i++)d.setUint8(p+i,s.charCodeAt(i))}
 w(0,'RIFF');d.setUint32(4,36+pcm.length*2,true);w(8,'WAVE');w(12,'fmt ');d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,r,true);d.setUint32(28,r*2,true);d.setUint16(32,2,true);d.setUint16(34,16,true);w(36,'data');d.setUint32(40,pcm.length*2,true);
 for(var j=0;j<pcm.length;j++)d.setInt16(44+j*2,pcm[j],true);
 var blob=new Blob([buf],{type:'audio/wav'}),a=document.getElementById('a');a.src=URL.createObjectURL(blob);a.style.display='block';
 var fr=new FileReader();fr.onload=function(){b64=String(fr.result).split(',')[1]};fr.readAsDataURL(blob);
 ctx.close();ctx=null;var R=document.getElementById('rec');R.style.display='none';document.getElementById('row').style.display='flex';document.getElementById('h').textContent='${labels.listen}'}
function start(){navigator.mediaDevices.getUserMedia({audio:true}).then(function(s){stream=s;ctx=new (window.AudioContext||window.webkitAudioContext)();rate=ctx.sampleRate;
 src=ctx.createMediaStreamSource(s);proc=ctx.createScriptProcessor(4096,1,1);chunks=[];
 proc.onaudioprocess=function(e){var d=e.inputBuffer.getChannelData(0);chunks.push(new Float32Array(d));var m=0;for(var i=0;i<d.length;i+=64)m=Math.max(m,Math.abs(d[i]));
  for(var k=0;k<bars.length-1;k++)bars[k].style.height=bars[k+1].style.height;bars[bars.length-1].style.height=(6+Math.min(34,m*90))+'px'};
 src.connect(proc);proc.connect(ctx.destination);t0=Date.now();var R=document.getElementById('rec');R.classList.add('on');R.textContent='${labels.stop}';document.getElementById('h').textContent='${labels.speak}';
 tick=setInterval(function(){var s=(Date.now()-t0)/1000;document.getElementById('t').textContent=fmt(s);if(s>=MAX)stop()},200)}).catch(function(e){post({error:String(e&&e.message||e)})})}
document.getElementById('rec').onclick=function(){ctx?stop():start()};
document.getElementById('again').onclick=function(){b64=null;document.getElementById('a').style.display='none';document.getElementById('row').style.display='none';var R=document.getElementById('rec');R.style.display='block';R.classList.remove('on');R.textContent='${labels.start}';document.getElementById('t').textContent='0:00';start()};
document.getElementById('del').onclick=function(){post({cancel:1})};
document.getElementById('send').onclick=function(){if(b64)post({wav:b64,sec:Math.round((Date.now()-t0)/1000)})};
</script></body></html>`;

async function micAllowed() {
  if (Platform.OS !== 'android') return true;
  const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO);
  return r === PermissionsAndroid.RESULTS.GRANTED;
}

export function VoiceRecorder({ visible, userId, onClose, onDone, title, conv }: {
  visible: boolean; userId: string; onClose: () => void; onDone: (url: string) => void; title?: string; conv?: number;
}) {
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    if (!visible) { setOk(null); return; }
    micAllowed().then(setOk).catch(() => setOk(false));
  }, [visible]);
  const html = REC_HTML({
    hint: tr('Düyməyə basın və danışın (maks. 60 san)'), start: tr('Yaz'), stop: tr('Dayan'), speak: tr('Danışın… bitəndə «Dayan» basın'),
    listen: tr('Dinləyin — sonra göndərin'), del: tr('Sil'), again: tr('Yenidən'), send: tr('Göndər'),
  });
  const onMsg = async (raw: string) => {
    let m: { wav?: string; cancel?: number; error?: string } = {};
    try { m = JSON.parse(raw); } catch { return; }
    if (m.cancel) return onClose();
    if (m.error) {
      Alert.alert(tr('Mikrofon açılmadı'), tr('Parametrlərdə MİDA üçün mikrofona icazə verin.'));
      return onClose();
    }
    if (m.wav) {
      setBusy(true);
      try {
        const name = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}.wav`;
        // şəxsi söhbət: qapalı yaddaş (admin rejimi açıbsa)
        if (conv != null && (await privateMediaOn())) {
          const path = chatPath(conv, userId, name);
          const { error } = await supabase.storage.from('chat').upload(path, decode(m.wav), { contentType: 'audio/wav', upsert: false });
          if (error) throw error;
          onDone(toPriv(path));
        } else {
          const path = `${userId}/voice/${name}`;
          const { error } = await supabase.storage.from('uploads').upload(path, decode(m.wav), { contentType: 'audio/wav', upsert: false });
          if (error) throw error;
          onDone(supabase.storage.from('uploads').getPublicUrl(path).data.publicUrl);
        }
      } catch (e) {
        Alert.alert(tr('Səs göndərilmədi'), (e as Error).message);
      } finally {
        setBusy(false);
      }
    }
  };
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,.4)', justifyContent: 'flex-end' }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingTop: 14, paddingBottom: 26 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18 }}>
            <Text style={{ flex: 1, fontSize: 18, fontWeight: '900', color: C.ink }}>{title || tr('Səsli sifariş')}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close" size={24} color={C.muted} /></Pressable>
          </View>
          <View style={{ height: 330 }}>
            {ok === false ? (
              <Text style={{ padding: 20, color: C.muted, textAlign: 'center' }}>{tr('Mikrofona icazə verilmədi. Parametrlərdən icazə verin.')}</Text>
            ) : ok ? (
              <WebView
                source={{ html, baseUrl: 'https://midasakinleri.com' }}
                originWhitelist={['*']}
                onMessage={(e) => onMsg(e.nativeEvent.data)}
                mediaCapturePermissionGrantType="grant"
                allowsInlineMediaPlayback
                mediaPlaybackRequiresUserAction={false}
                javaScriptEnabled
                scrollEnabled={false}
                style={{ backgroundColor: '#fff' }}
              />
            ) : null}
          </View>
          {busy ? <Text style={{ textAlign: 'center', color: C.teal, fontWeight: '800' }}>{tr('Göndərilir…')}</Text> : null}
        </View>
      </View>
    </Modal>
  );
}

/** Səsi dinləmək — kiçik oynadıcı (WAV, hər iki platformada) */
export function VoicePlayer({ url: raw, onPlay, dark }: { url: string; onPlay?: () => void; dark?: boolean }) {
  const url = useSigned(raw);
  const html = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;background:${dark ? '#14211F' : '#F3F1EA'}}audio{width:100%;height:44px;display:block}</style></head>
<body><audio controls preload="metadata" src="${url.replace(/"/g, '')}" onplay="window.ReactNativeWebView.postMessage('play')"></audio></body></html>`;
  return (
    <View style={{ height: 48, borderRadius: 14, overflow: 'hidden', backgroundColor: dark ? C.dark : '#F3F1EA' }}>
      <WebView source={{ html, baseUrl: 'https://midasakinleri.com' }} originWhitelist={['*']} scrollEnabled={false}
        allowsInlineMediaPlayback mediaPlaybackRequiresUserAction={false} onMessage={() => onPlay?.()} style={{ backgroundColor: 'transparent' }} />
    </View>
  );
}
