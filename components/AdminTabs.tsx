import { Pressable, ScrollView, Text } from 'react-native';
import { router, usePathname } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/lib/auth';
import { C } from '@/lib/theme';
import type { IonName } from '@/lib/labels';
import { tr } from '@/lib/i18n';

type Tab = { to: string; label: string; icon: IonName; superOnly?: boolean };

/** Eyni işi görən admin bölmələri bir yerdə: yuxarıda tablar, keçid ekranı əvəz edir (geri düyməsi admin panelinə qayıdır) */
export const ADMIN_TAB_GROUPS: Record<string, Tab[]> = {
  jurnal: [
    { to: '/admin/activity', label: 'Jurnal', icon: 'pulse' },
    { to: '/admin/journal', label: 'Silinənlər', icon: 'arrow-undo', superOnly: true },
    { to: '/admin/moderation', label: 'Şikayətlər', icon: 'flag' },
    { to: '/admin/archive', label: 'Problem arxivi', icon: 'archive' },
    { to: '/admin/automation', label: 'Avtomat', icon: 'flash' },
  ],
  kitabca: [
    { to: '/admin/phonebook', label: 'Nömrələr', icon: 'book' },
    { to: '/admin/pb-quality', label: 'Keyfiyyət', icon: 'checkmark-done' },
    { to: '/admin/services-report?tab=pb', label: 'Zənglər', icon: 'call' },
  ],
  partnyor: [
    { to: '/admin/partners', label: 'Partnyorlar', icon: 'ribbon' },
    { to: '/admin/places', label: 'Obyektlər', icon: 'storefront' },
  ],
  erazi: [
    { to: '/admin/complexes', label: 'Komplekslər', icon: 'globe' },
    { to: '/admin/areas', label: 'Ərazilər', icon: 'map' },
    { to: '/admin/buildings', label: 'Binalar', icon: 'business' },
  ],
  asistan: [
    { to: '/admin/ai', label: 'Asistan', icon: 'sparkles' },
    { to: '/admin/teach', label: 'Öyrət', icon: 'school' },
  ],
  bonus: [
    { to: '/admin/trust', label: 'Titullar', icon: 'ribbon' },
    { to: '/admin/shop', label: 'Dükan', icon: 'storefront' },
  ],
  gonder: [
    { to: '/admin/push', label: 'Bildiriş', icon: 'paper-plane' },
    { to: '/admin/announce', label: 'Elan', icon: 'megaphone' },
    { to: '/admin/features', label: 'İmkanı tanıt', icon: 'sparkles' },
  ],
  statistika: [
    { to: '/admin/week', label: 'Bu həftə', icon: 'calendar' },
    { to: '/admin/usage', label: 'Statistika', icon: 'analytics' },
    { to: '/admin/reports', label: 'Hesabatlar', icon: 'document-text' },
    { to: '/admin/errors', label: 'Xətalar', icon: 'bug' },
  ],
};

export function AdminTabs({ group }: { group: keyof typeof ADMIN_TAB_GROUPS }) {
  const { isSuper } = useAuth();
  const path = usePathname();
  const tabs = ADMIN_TAB_GROUPS[group].filter((t) => !t.superOnly || isSuper);
  if (tabs.length < 2) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 2 }} style={{ flexGrow: 0 }}>
      {tabs.map((t) => {
        const on = path === t.to.split('?')[0];
        return (
          <Pressable
            key={t.to}
            onPress={() => (on ? undefined : router.replace(t.to as never))}
            style={({ pressed }) => [
              { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, minHeight: 38, borderRadius: 12, borderWidth: 1.5 },
              on ? { backgroundColor: C.dark, borderColor: C.dark } : { backgroundColor: '#fff', borderColor: C.line },
              pressed && { opacity: 0.85 },
            ]}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
          >
            <Ionicons name={t.icon} size={15} color={on ? C.yellow : C.ink} />
            <Text style={{ fontWeight: '800', fontSize: 13, color: on ? '#fff' : C.ink }}>{tr(t.label)}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
