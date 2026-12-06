import * as Expo from 'expo';

type Native = {
  isSupported(): boolean;
  upsert(p: { orderId: number; place: string; code: string; status: string; title: string; detail: string; step: number; etaAt: number }): Promise<boolean>;
  end(p: { orderId: number; status: string; title: string; detail: string }): Promise<void>;
};

/** iOS Live Activity modulu — köhnə iOS-da, Android-də və ya modul yoxdursa null (tətbiq dayanmır) */
function load(): Native | null {
  try {
    const req = (Expo as unknown as { requireOptionalNativeModule?: (n: string) => unknown }).requireOptionalNativeModule;
    return typeof req === 'function' ? ((req('MidaLive') as Native | null) ?? null) : null;
  } catch {
    return null;
  }
}
export const MidaLive = load();
