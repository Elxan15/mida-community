import { useContext, useEffect, useState } from 'react';
import { Modal as RNModal, type ModalProps } from 'react-native';
import { NavigationContext } from '@react-navigation/native';

/**
 * Ekran fokusdadırmı. Naviqasiyadan kənarda (məs. kök səviyyədə) həmişə true.
 * iOS-da başqa taba keçəndə açıq qalan şəffaf Modal ekranın üstündə görünməz qalır və toxunuşları udur —
 * ona görə pəncərə yalnız öz ekranı görünəndə açılır.
 */
export function useScreenFocused() {
  const nav = useContext(NavigationContext);
  const [focused, setFocused] = useState(() => (nav ? nav.isFocused() : true));
  useEffect(() => {
    if (!nav) return;
    setFocused(nav.isFocused());
    const a = nav.addListener('focus', () => setFocused(true));
    const b = nav.addListener('blur', () => setFocused(false));
    return () => { a(); b(); };
  }, [nav]);
  return focused;
}

/**
 * react-native Modal əvəzi: bağlı olanda ümumiyyətlə render olunmur (iOS-da gizli Modal qalıb toxunuşu bloklamasın),
 * ekran fokusdan çıxanda da gizlənir.
 */
export function Modal(p: ModalProps) {
  const focused = useScreenFocused();
  const show = p.visible !== false && focused;
  if (!show) return null;
  return <RNModal {...p} visible />;
}
