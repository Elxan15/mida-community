import { Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Chats from '../chats';
import { C, T } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/** Alt menyuda "Mesajlar" — söhbətlər bir toxunuşda */
export default function MessagesTab() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top']}>
      <Text style={[T.h1, { paddingHorizontal: 16, paddingTop: 8 }]}>{tr('Mesajlar')}</Text>
      <Chats />
    </SafeAreaView>
  );
}
