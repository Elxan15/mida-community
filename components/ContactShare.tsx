import { useEffect, useMemo, useState } from 'react';
import { call } from '@/lib/phone';
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';
import { Avatar } from './ui';

/** 📇 Telefonun kontaktlarından nömrə göndərmək (şəxsi yazışma + icma) */

export type PhoneContact = { key: string; name: string; phone: string; label?: string };
export type ContactMeta = { name?: string | null; phone: string; note?: string | null };

let cache: PhoneContact[] | null = null;

/** Telefondakı kontaktlar — axtarışla; icazə verilməsə izah edir */
export function PhoneContactList({ q, onPick }: { q: string; onPick: (c: PhoneContact) => void }) {
  const [list, setList] = useState<PhoneContact[] | null>(cache);
  const [denied, setDenied] = useState(false);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (cache) return;
    (async () => {
      try {
        const perm = await Contacts.requestPermissionsAsync();
        if (perm?.status !== 'granted') return setDenied(true);
        const { data } = await Contacts.getContactsAsync({ fields: [Contacts.Fields.PhoneNumbers], sort: Contacts.SortTypes?.FirstName });
        const out: PhoneContact[] = [];
        for (const c of (data || []) as { id: string; name?: string; firstName?: string; lastName?: string; phoneNumbers?: { number?: string; label?: string }[] }[]) {
          const name = (c.name || [c.firstName, c.lastName].filter(Boolean).join(' ')).trim();
          const seen = new Set<string>();
          for (const p of c.phoneNumbers || []) {
            const num = (p.number || '').trim();
            const digits = num.replace(/\D/g, '');
            if (digits.length < 5 || seen.has(digits)) continue;
            seen.add(digits);
            out.push({ key: `${c.id}-${digits}`, name: name || num, phone: num, label: p.label });
          }
        }
        cache = out;
        setList(out);
      } catch {
        setErr(true);
      }
    })();
  }, []);
  const shown = useMemo(() => {
    const s = q.trim().toLocaleLowerCase('az');
    const d = q.replace(/\D/g, '');
    return (list || []).filter((c) => !s || c.name.toLocaleLowerCase('az').includes(s) || (d.length >= 3 && c.phone.replace(/\D/g, '').includes(d)));
  }, [list, q]);

  if (denied)
    return (
      <View style={{ alignItems: 'center', gap: 8, padding: 16 }}>
        <Ionicons name="lock-closed-outline" size={28} color={C.muted} />
        <Text style={{ color: C.muted, textAlign: 'center' }}>{tr('Kontaktlara icazə verilməyib. Telefonun ayarlarında MİDA üçün «Kontaktlar»ı açın.')}</Text>
        <Pressable onPress={() => Linking.openSettings()} style={{ paddingHorizontal: 16, minHeight: 44, borderRadius: 12, backgroundColor: C.tealSoft, alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button">
          <Text style={{ color: C.teal, fontWeight: '800' }}>{tr('Ayarları aç')}</Text>
        </Pressable>
      </View>
    );
  if (err) return <Text style={{ color: C.red, textAlign: 'center', padding: 12 }}>{tr('Kontaktlar oxunmadı')}</Text>;
  if (!list) return <ActivityIndicator color={C.teal} style={{ padding: 24 }} />;
  if (!shown.length) return <Text style={{ color: C.muted, textAlign: 'center', padding: 16 }}>{tr('Heç nə tapılmadı')}</Text>;
  return (
    <>
      {shown.slice(0, 120).map((c) => (
        <Pressable key={c.key} onPress={() => onPick(c)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 8, borderRadius: 14, backgroundColor: pressed ? C.tealSoft : '#fff', borderWidth: 1, borderColor: C.line })} accessibilityRole="button" accessibilityLabel={`${c.name} ${c.phone}`}>
          <Avatar name={c.name} size={44} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.ink, fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{c.name}</Text>
            <Text style={{ color: C.muted, fontSize: 13 }} numberOfLines={1}>{c.phone}{c.label ? ` · ${c.label}` : ''}</Text>
          </View>
          <Ionicons name="paper-plane" size={18} color={C.teal} />
        </Pressable>
      ))}
    </>
  );
}

const digitsOf = (p: string) => p.replace(/[^\d+]/g, '');

/** Mesajdakı kontakt kartı: ad, nömrə + «Zəng» və «WhatsApp» */
export function ContactCard({ meta, mine, onLong }: { meta: ContactMeta; mine?: boolean; onLong?: () => void }) {
  const fg = mine ? '#fff' : C.ink;
  const sub = mine ? 'rgba(255,255,255,.85)' : C.muted;
  const btn = mine ? 'rgba(255,255,255,.18)' : C.tealSoft;
  const btnFg = mine ? '#fff' : C.teal;
  const ph = digitsOf(meta.phone);
  const wa = ph.replace(/^\+/, '').replace(/^0(?=\d{9}$)/, '994');
  return (
    <Pressable onLongPress={onLong} delayLongPress={300} style={{ width: 236, gap: 10 }} accessibilityLabel={`${tr('Kontakt')}: ${meta.name || meta.phone}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingTop: 4 }}>
        <Avatar name={meta.name || '#'} size={46} color={mine ? '#0A4A50' : C.teal} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: fg, fontWeight: '900', fontSize: 15.5 }} numberOfLines={2}>{meta.name || tr('Kontakt')}</Text>
          <Text style={{ color: sub, fontSize: 14, fontWeight: '700' }} selectable>{meta.phone}</Text>
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Pressable onPress={() => call(ph)} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 36, borderRadius: 10, backgroundColor: btn }} accessibilityRole="button">
          <Ionicons name="call" size={14} color={btnFg} />
          <Text style={{ color: btnFg, fontWeight: '800', fontSize: 13 }}>{tr('Zəng')}</Text>
        </Pressable>
        <Pressable onPress={() => Linking.openURL(`https://wa.me/${wa.replace(/\D/g, '')}`)} style={{ flex: 1, flexDirection: 'row', gap: 5, alignItems: 'center', justifyContent: 'center', minHeight: 36, borderRadius: 10, backgroundColor: btn }} accessibilityRole="button">
          <Ionicons name="logo-whatsapp" size={14} color={btnFg} />
          <Text style={{ color: btnFg, fontWeight: '800', fontSize: 13 }}>WhatsApp</Text>
        </Pressable>
      </View>
    </Pressable>
  );
}
