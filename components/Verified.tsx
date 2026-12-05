import { Alert, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { tr } from '@/lib/i18n';

export const BLUE = '#1D9BF0';

/** Mavi tik — admin tərəfindən təsdiqlənmiş etibarlı şəxs. Toxunanda izah açılır. */
export function VerifiedTick({ on, note, size = 16, name }: { on?: boolean | null; note?: string | null; size?: number; name?: string | null }) {
  if (!on) return null;
  const show = () =>
    Alert.alert(
      `☑️ ${tr('Etibarlı şəxs')}`,
      `${name ? `${name} — ` : ''}${tr('MİDA admini bu şəxsin kimliyini yoxlayıb və etibarlı kimi təsdiqləyib.')}${note ? `\n\n${note}` : ''}`,
    );
  return (
    <Pressable onPress={show} hitSlop={8} accessibilityRole="button" accessibilityLabel={tr('Etibarlı şəxs')}>
      <Ionicons name="checkmark-circle" size={size} color={BLUE} />
    </Pressable>
  );
}
