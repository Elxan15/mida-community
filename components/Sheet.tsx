import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { Modal } from '@/components/SafeModal';
import { KeyboardDone, KeyboardView } from '@/components/ui';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, MAX_W } from '@/lib/theme';
import { tr } from '@/lib/i18n';

/**
 * Aşağıdan açılan pəncərə — istənilən ekranda (kiçik telefon, planşet, klaviatura açıq) tam görünür:
 * hündürlük ekranın 90%-i ilə məhdud, məzmun sürüşür, düymələr təhlükəsiz sahədən yuxarıda qalır.
 */
export function Sheet({
  visible, onClose, title, sub, children, footer,
}: { visible: boolean; onClose: () => void; title?: string; sub?: string; children: ReactNode; footer?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardView style={{ flex: 1 }}>
        <View style={{ flex: 1, backgroundColor: 'rgba(16,32,31,.5)', justifyContent: 'flex-end' }}>
          <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel={tr('Bağla')} />
          <View style={{ backgroundColor: '#fff', borderTopLeftRadius: 26, borderTopRightRadius: 26, width: '100%', maxWidth: MAX_W, alignSelf: 'center', maxHeight: height * 0.9 - insets.top }}>
            <View style={{ paddingHorizontal: 16, paddingTop: 10, gap: 4 }}>
              <View style={{ width: 40, height: 5, borderRadius: 3, backgroundColor: C.line, alignSelf: 'center', marginBottom: 6 }} />
              {title ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text style={{ flex: 1, fontSize: 19, fontWeight: '900', color: C.ink }}>{title}</Text>
                  <Pressable onPress={onClose} hitSlop={10} accessibilityLabel={tr('Bağla')}><Ionicons name="close-circle" size={28} color={C.muted} /></Pressable>
                </View>
              ) : null}
              {sub ? <Text style={{ color: C.muted, fontSize: 13 }}>{sub}</Text> : null}
            </View>
            <ScrollView contentContainerStyle={{ padding: 16, gap: 10 }} keyboardShouldPersistTaps="handled" bounces={false}>
              {children}
            </ScrollView>
            {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: Math.max(insets.bottom, 12) + 4, gap: 8, borderTopWidth: 1, borderTopColor: C.line }}>{footer}</View> : <View style={{ height: Math.max(insets.bottom, 8) }} />}
          </View>
        </View>
      </KeyboardView>
      <KeyboardDone />
    </Modal>
  );
}

/** Tam ekran (pageSheet) pəncərə üçün təhlükəsiz sahə — Android-də Modal içində status bar altına girməsin */
export function ModalSafe({ children }: { children: ReactNode }) {
  return (
    <SafeAreaProvider>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }} edges={['top', 'bottom', 'left', 'right']}>{children}</SafeAreaView>
    </SafeAreaProvider>
  );
}
