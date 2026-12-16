import { type ReactNode, useRef, useState } from 'react';
import { Animated, PanResponder, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { logQuiet } from '@/lib/errors';

/**
 * Basıb saxla → sürüşdür → burax. Kitabxanasız, sadə sıralama siyahısı.
 * Sətirlər eyni hündürlükdədir (ilk sətirdən ölçülür). Sürüşdürərkən səhifə sürüşmür.
 */
export function DragList<T>({ items, keyOf, render, onMove, onDrag, gap = 8 }: {
  items: T[];
  keyOf: (t: T) => string;
  render: (t: T, i: number, h: { active: boolean; start: () => void; end: () => void }) => ReactNode;
  onMove: (from: number, to: number) => void;
  onDrag?: (on: boolean) => void;
  gap?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const step = useRef(64);
  const activeRef = useRef<number | null>(null);
  const hoverRef = useRef<number | null>(null);
  const moved = useRef(false);
  const dy = useRef(new Animated.Value(0)).current;
  const count = useRef(items.length);
  count.current = items.length;

  const finish = (commit: boolean) => {
    const a = activeRef.current, h = hoverRef.current;
    activeRef.current = null; hoverRef.current = null; moved.current = false;
    dy.setValue(0);
    setActive(null); setHover(null); onDrag?.(false);
    if (commit && a != null && h != null && a !== h) { onMove(a, h); Haptics.selectionAsync().catch(logQuiet); }
  };

  const pan = useRef(PanResponder.create({
    onStartShouldSetPanResponderCapture: () => activeRef.current != null,
    onMoveShouldSetPanResponderCapture: () => activeRef.current != null,
    onMoveShouldSetPanResponder: () => activeRef.current != null,
    onPanResponderTerminationRequest: () => false,
    onShouldBlockNativeResponder: () => true,
    onPanResponderMove: (_, g) => {
      const a = activeRef.current;
      if (a == null) return;
      moved.current = true;
      dy.setValue(g.dy);
      const to = Math.max(0, Math.min(count.current - 1, a + Math.round(g.dy / step.current)));
      if (to !== hoverRef.current) { hoverRef.current = to; setHover(to); Haptics.selectionAsync().catch(logQuiet); }
    },
    onPanResponderRelease: () => finish(true),
    onPanResponderTerminate: () => finish(true),
  })).current;

  const start = (i: number) => {
    activeRef.current = i; hoverRef.current = i; moved.current = false;
    dy.setValue(0);
    setActive(i); setHover(i); onDrag?.(true);
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(logQuiet);
  };
  // barmaq tərpənmədən qaldırılsa — ləğv
  const end = () => { if (!moved.current && activeRef.current != null) finish(false); };

  return (
    <View {...pan.panHandlers} style={{ gap }}>
      {items.map((t, i) => {
        const isActive = active === i;
        let shift = 0;
        if (active != null && hover != null && !isActive) {
          if (active < hover && i > active && i <= hover) shift = -step.current;
          if (active > hover && i < active && i >= hover) shift = step.current;
        }
        return (
          <Animated.View
            key={keyOf(t)}
            onLayout={i === 0 ? (e) => { step.current = e.nativeEvent.layout.height + gap; } : undefined}
            style={isActive
              ? { zIndex: 10, elevation: 8, transform: [{ translateY: dy }, { scale: 1.02 }], shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } }
              : { transform: [{ translateY: shift }] }}
          >
            {render(t, i, { active: isActive, start: () => start(i), end })}
          </Animated.View>
        );
      })}
    </View>
  );
}
