import { useWindowDimensions } from 'react-native';
import { MAX_W } from './theme';

/** Telefon / planşet ölçüsünə görə sütun sayı və en */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const isTablet = Math.min(width, height) >= 600;
  const content = Math.min(width, MAX_W) - 32;
  const cols = (min: number) => Math.max(1, Math.floor((content + 10) / (min + 10)));
  const tile = (min: number) => {
    const n = cols(min);
    return { n, w: Math.floor((content - (n - 1) * 10) / n) };
  };
  return { width, height, isTablet, content, cols, tile, small: width < 360 };
}
