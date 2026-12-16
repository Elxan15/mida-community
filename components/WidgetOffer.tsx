import { useEffect, useState } from 'react';
import { Alert, Pressable, Share, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Btn } from '@/components/ui';
import { addedKinds, canPinWidget, getOffer, markAdded, pinWidget, snoozeOffer, widgetCode, widgetsSupported, type WidgetKind } from '@/lib/widget';
import { rpc } from '@/lib/api';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { logQuiet } from '@/lib/errors';

type Opt = { k: WidgetKind; t: string; sub: string; icon: keyof typeof Ionicons.glyphMap; color: string };

/** Profildə "Widget əlavə et" — hər kəsə öz roluna uyğun (Android və iPhone) */
export function WidgetOffer({ isPro, force, onClose }: { isPro: boolean; force?: boolean; onClose?: () => void }) {
  const [offer, setOffer] = useState<{ until?: number; kinds: WidgetKind[] } | null>(null);
  const [agent, setAgent] = useState(false);
  const [kind, setKind] = useState<WidgetKind | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const [partner, setPartner] = useState(false);
  const { profile } = useAuth();

  useEffect(() => {
    if (!widgetsSupported) return;
    getOffer().then((o) => setOffer({ until: o.until, kinds: addedKinds(o) }));
    rpc<{ agents?: boolean; me?: { status: string } | null }>('estate_settings')
      .then((e) => setAgent(!!e?.agents && e?.me?.status === 'active'))
      .catch(logQuiet);
    if (profile?.id)
      supabase.from('places').select('id', { count: 'exact', head: true }).eq('owner_id', profile.id)
        .then(({ count }) => setPartner(!!count), () => null);
  }, [force, profile?.id]);

  const opts: Opt[] = [];
  if (isPro) opts.push({ k: 'pro', t: tr('Sifarişlərim'), sub: tr('Yeni sorğular, bugünkü iş, reytinq'), icon: 'briefcase', color: C.purple });
  if (agent) opts.push({ k: 'estate', t: tr('Elanlarım'), sub: tr('Aktiv elan, limit, baxış, VIP'), icon: 'home', color: C.blue });
  if (partner) opts.push({ k: 'partner', t: tr('Partnyor paneli'), sub: tr('Kartla gələnlər, baxış, zəng, rəylər'), icon: 'storefront', color: '#C26A1B' });
  opts.push({ k: 'home', t: tr('Bina vəziyyəti'), sub: tr('Problem varmı — rəngdən bilinir'), icon: 'business', color: C.green });
  opts.push({ k: 'quick', t: tr('Tez keçidlər'), sub: tr('Xidmət al, problem, kitabça, sakin kartı, asistan'), icon: 'flash', color: C.yellow });
  opts.push({ k: 'me', t: tr('Mənim'), sub: tr('Oxunmamış söhbətlər, sorğularım, bonus'), icon: 'person-circle', color: C.teal });
  opts.push({ k: 'news', t: tr('Elanlar'), sub: tr('Son elanlar və aktiv sorğu'), icon: 'megaphone', color: C.dark });

  const added = offer?.kinds || [];
  const pending = opts.filter((o) => !added.includes(o.k));
  const sel = kind || pending[0]?.k || opts[0].k;
  const role = sel === 'pro' || sel === 'estate' || sel === 'partner' || sel === 'me';

  useEffect(() => {
    if (!canPinWidget && role && !code) widgetCode().then(setCode);
  }, [role, code]);

  if (!widgetsSupported || !offer || hidden) return null;
  const snoozed = !!offer.until && offer.until > Date.now();
  // özü-özünə yalnız əsas widgetlər üçün təklif edir; qalanları "Widget əlavə et" düyməsindən
  if (!force && (snoozed || !pending.some((o) => ['home', 'pro', 'estate', 'partner'].includes(o.k)))) return null;

  const close = () => { setHidden(true); onClose?.(); };
  const done = () => markAdded(sel).then(() => setOffer({ ...offer, kinds: [...added, sel] }));

  const iosSteps = role
    ? tr('1. Aşağıdakı kodu köçürün.\n2. Ana ekranda boş yerə basıb saxlayın → "Düzəliş et" → "Widget əlavə et".\n3. MİDA yazın, "{0}" widgetini seçin.\n4. Widgetə basıb saxlayın → "Widgeti redaktə et" → Kod sahəsinə yapışdırın.').replace('{0}', sel === 'pro' ? tr('Xidmət göstərən') : sel === 'partner' ? tr('Partnyor') : sel === 'me' ? tr('Mənim') : tr('Əmlakçı'))
    : sel === 'quick'
    ? tr('1. Ana ekranda boş yerə basıb saxlayın.\n2. Yuxarı solda "Düzəliş et" → "Widget əlavə et".\n3. MİDA yazın, "Tez keçidlər" widgetini seçin (orta ölçü — 5 düymə).')
    : tr('1. Ana ekranda boş yerə basıb saxlayın.\n2. Yuxarı solda "Düzəliş et" → "Widget əlavə et".\n3. Axtarışda MİDA yazın, ölçünü seçin.\n4. Widgetə basıb saxlayın → "Widgeti redaktə et" → binanızı seçin.');

  const add = () =>
    !canPinWidget
      ? Alert.alert(tr('iPhone-da widget belə əlavə olunur'), iosSteps, [
          { text: tr('Sonra') },
          { text: tr('Əlavə etdim'), onPress: done },
        ])
      : pinWidget(sel)
          .then(() => setOffer({ ...offer, kinds: [...added, sel] }))
          .catch(() => Alert.alert(tr('Widget əlavə et'), tr('Ana ekranda boş yerə basıb saxlayın → "Vidcetlər" → MİDA İcma seçin.')));

  return (
    <View style={{ backgroundColor: C.dark, borderRadius: 24, padding: 16, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Ionicons name="apps" size={20} color={C.yellow} />
        <Text style={{ color: '#fff', fontSize: 17, fontWeight: '900', flex: 1 }}>{tr('Ana ekran widgeti')}</Text>
        {force ? (
          <Pressable onPress={close} hitSlop={10} accessibilityLabel={tr('Bağla')}>
            <Ionicons name="close" size={22} color="rgba(255,255,255,.7)" />
          </Pressable>
        ) : null}
      </View>
      <Text style={{ color: 'rgba(255,255,255,.75)' }}>{tr('Lazım olanı ana ekranda görün — tətbiqi açmadan.')}</Text>
      {opts.map((o) => {
        const on = sel === o.k;
        return (
          <Pressable
            key={o.k}
            onPress={() => setKind(o.k)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 16, backgroundColor: on ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)', borderWidth: 1.5, borderColor: on ? C.yellow : 'transparent' }}
          >
            <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: o.color, alignItems: 'center', justifyContent: 'center' }}>
              <Ionicons name={o.icon} size={19} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>{o.t}</Text>
              <Text style={{ color: 'rgba(255,255,255,.7)', fontSize: 12 }}>{added.includes(o.k) ? `✓ ${tr('əlavə olunub')}` : o.sub}</Text>
            </View>
            <Ionicons name={on ? 'radio-button-on' : 'radio-button-off'} size={20} color={on ? C.yellow : '#fff'} />
          </Pressable>
        );
      })}
      {!canPinWidget && role ? (
        <View style={{ backgroundColor: '#fff', borderRadius: 16, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.muted, fontSize: 12, fontWeight: '700' }}>{tr('Widget kodunuz')}</Text>
            <Text selectable style={{ color: C.ink, fontSize: 22, fontWeight: '900', letterSpacing: 3 }}>{code || '········'}</Text>
          </View>
          <Pressable
            disabled={!code}
            onPress={() => code && Share.share({ message: code })}
            style={{ backgroundColor: C.yellow, borderRadius: 12, paddingHorizontal: 12, minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: 6 }}
            accessibilityRole="button"
          >
            <Ionicons name="copy-outline" size={18} color={C.ink} />
            <Text style={{ color: C.ink, fontWeight: '900' }}>{tr('Köçür')}</Text>
          </Pressable>
        </View>
      ) : null}
      {!canPinWidget && role ? (
        <Text style={{ color: 'rgba(255,255,255,.6)', fontSize: 11.5 }}>{tr('Kodu heç kimə verməyin — widget sizin sifariş və elanlarınızı göstərir.')}</Text>
      ) : null}
      <Btn title={canPinWidget ? tr('Ana ekrana əlavə et') : tr('Necə əlavə edim?')} kind="yellow" icon="add-circle" onPress={add} />
      {!force ? (
        <Pressable onPress={() => snoozeOffer().then(close)} style={{ alignSelf: 'center', padding: 6 }}>
          <Text style={{ color: 'rgba(255,255,255,.7)', fontWeight: '700' }}>{tr('Sonra')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
