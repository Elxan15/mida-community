import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Chats from '../chats';
import { C } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Alt menyuda "Mesajlar" — söhbətlər bir toxunuşda */
export default function MessagesTab() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <Text style={{ fontSize: 26, fontWeight: '900', color: C.ink, paddingHorizontal: 16, paddingTop: 8 }}>{tr('Mesajlar')}</Text>
      <Chats />
    </SafeAreaView>
  );
}
