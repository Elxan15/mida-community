import { useRef, type ReactNode } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { C } from '@/lib/theme';
import { logQuiet } from '@/lib/errors';

/** WhatsApp kimi: mesajı sağa sürüşdür → cavab ver. Şaquli sürüşdürməyə (siyahı) mane olmur. */
export function SwipeReply({ children, onReply, enabled = true }: { children: ReactNode; onReply: () => void; enabled?: boolean }) {
  const x = useRef(new Animated.Value(0)).current;
  const fired = useRef(false);
  const cb = useRef(onReply);
  cb.current = onReply;
  const TH = 64;
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onMoveShouldSetPanResponderCapture: (_, g) => g.dx > 18 && Math.abs(g.dx) > Math.abs(g.dy) * 2.5,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { fired.current = false; },
    onPanResponderMove: (_, g) => {
      const d = Math.max(0, Math.min(g.dx, 110));
      x.setValue(d < TH ? d : TH + (d - TH) * 0.35);
      if (d >= TH && !fired.current) { fired.current = true; Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(logQuiet); }
      if (d < TH) fired.current = false;
    },
    onPanResponderRelease: () => {
      if (fired.current) cb.current();
      fired.current = false;
      Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 6 }).start();
    },
    onPanResponderTerminate: () => { fired.current = false; Animated.spring(x, { toValue: 0, useNativeDriver: true }).start(); },
  })).current;
  if (!enabled) return <>{children}</>;
  const iconOpacity = x.interpolate({ inputRange: [10, TH], outputRange: [0, 1], extrapolate: 'clamp' });
  const iconScale = x.interpolate({ inputRange: [10, TH], outputRange: [0.5, 1], extrapolate: 'clamp' });
  return (
    <View>
      <Animated.View pointerEvents="none" style={{ position: 'absolute', left: 6, top: 0, bottom: 0, justifyContent: 'center', opacity: iconOpacity, transform: [{ scale: iconScale }] }}>
        <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(13,92,99,.12)', alignItems: 'center', justifyContent: 'center' }}>
          <Ionicons name="arrow-undo" size={17} color={C.teal} />
        </View>
      </Animated.View>
      <Animated.View style={{ transform: [{ translateX: x }] }} {...pan.panHandlers}>
        {children}
      </Animated.View>
    </View>
  );
}
