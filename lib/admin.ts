import { Alert, Share } from 'react-native';
import { prettyPhone, whatsapp } from './phone';

/** Yeni şifrəni admin WhatsApp ilə göndərir */
export function shareCreds(phone: string, password: string, name: string, isNew: boolean) {
  const text = isNew
    ? `Salam, ${name}! MIDA Community appında sizə xidmətçi hesabı açıldı.\nGiriş: ${prettyPhone(phone)}\nŞifrə: ${password}\nDaxil olandan sonra Profil → Şifrəni dəyiş.`
    : `Salam, ${name}! MIDA Community appı üçün yeni şifrəniz: ${password}\nDaxil olandan sonra Profil → Şifrəni dəyiş.`;
  Alert.alert(isNew ? 'Hesab açıldı ✅' : 'Yeni şifrə', `Şifrə: ${password}`, [
    { text: 'WhatsApp-da göndər', onPress: () => whatsapp(phone, text) },
    { text: 'Paylaş', onPress: () => Share.share({ message: text }) },
    { text: 'Bağla' },
  ]);
}
