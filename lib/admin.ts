import { Alert, Share } from 'react-native';
import { prettyPhone, whatsapp } from './phone';

/** Admin yeni şifrəni WhatsApp ilə göndərir */
export function shareCreds(phone: string, password: string, name: string) {
  const text = `Salam, ${name}! MIDA Community tətbiqi üçün yeni şifrəniz: ${password}\nGiriş: ${prettyPhone(phone)}\nDaxil olandan sonra Profil → Şifrəni dəyiş.`;
  Alert.alert('Yeni şifrə', `Şifrə: ${password}`, [
    { text: 'WhatsApp-da göndər', onPress: () => whatsapp(phone, text) },
    { text: 'Paylaş', onPress: () => Share.share({ message: text }) },
    { text: 'Bağla' },
  ]);
}
