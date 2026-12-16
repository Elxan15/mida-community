import AsyncStorage from '@react-native-async-storage/async-storage';
import { logQuiet } from './errors';

/** bölməyə son baxış vaxtı (məs. «Balaca sakinlər» — yeni sakin sayğacı üçün) */
const K = (k: string) => `mida.seen.${k}`;
export const getSeen = (k: string) => AsyncStorage.getItem(K(k)).catch(() => null);
export const setSeen = (k: string) => { AsyncStorage.setItem(K(k), new Date().toISOString()).catch(logQuiet); };
