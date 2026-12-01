import { Alert } from 'react-native';
import { router } from 'expo-router';
import { rpc } from './api';

/** İstifadəçi ilə yazışmanı açır (yoxdursa yaradır) */
export async function openChat(userId: string) {
  try {
    const conv = await rpc<number>('start_chat', { p_user: userId });
    router.push(`/chat/${conv}`);
  } catch (e) {
    Alert.alert('Yazışma açılmadı', (e as Error).message);
  }
}
