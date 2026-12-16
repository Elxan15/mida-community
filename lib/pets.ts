import AsyncStorage from '@react-native-async-storage/async-storage';
import { tr } from './i18n';
import { logQuiet } from './errors';

export type Species = 'dog' | 'cat' | 'bird' | 'fish' | 'rabbit' | 'turtle' | 'hamster' | 'other';
export type PetOwner = { id: string; name: string; avatar: string | null; verified?: boolean; building: string | null };

export type Pet = {
  id: number;
  name: string;
  species: Species;
  breed: string | null;
  sex: 'm' | 'f' | null;
  born: string | null;
  color: string | null;
  traits: string[];
  story: string | null;
  marks: string | null;
  photos: string[];
  hidden: boolean;
  created_at: string;
  building: string | null;
  owner: PetOwner;
  mine: boolean;
  likes: number;
  liked: boolean;
  views?: number;
  comments?: number;
  comments_off?: boolean;
  alert: number | null;
  star?: boolean;
  buddy?: boolean;
  chip?: string | null;
  vaccine_at?: string | null;
  mate?: { until: string; note: string | null; vax: boolean } | null;
};

export type Sighting = { id: number; body: string | null; photo: string | null; lat: number | null; lng: number | null; at: string; user: PetOwner };

export type PetAlert = {
  id: number;
  kind: 'lost' | 'found' | 'adopt';
  age_text?: string | null;
  pet_id: number | null;
  name: string | null;
  species: Species;
  breed: string | null;
  color: string | null;
  marks: string | null;
  photos: string[];
  body: string | null;
  seen_at: string | null;
  place_name: string | null;
  lat: number | null;
  lng: number | null;
  reward: number | null;
  status: 'pending' | 'active' | 'resolved' | 'rejected' | 'closed';
  admin_note: string | null;
  created_at: string;
  resolved_at: string | null;
  building: string | null;
  owner: PetOwner;
  mine: boolean;
  phone: string | null;
  sightings: number;
  finder: PetOwner | null;
  sightings_list?: Sighting[];
};

export const SPECIES: { key: Species; label: string; many: string; emoji: string; color: string }[] = [
  { key: 'dog', label: 'İt', many: 'it', emoji: '🐶', color: '#C47A2C' },
  { key: 'cat', label: 'Pişik', many: 'pişik', emoji: '🐱', color: '#D9731A' },
  { key: 'bird', label: 'Quş', many: 'quş', emoji: '🦜', color: '#1E7A4F' },
  { key: 'fish', label: 'Balıq', many: 'balıq', emoji: '🐠', color: '#2F6FED' },
  { key: 'rabbit', label: 'Dovşan', many: 'dovşan', emoji: '🐰', color: '#B0569B' },
  { key: 'turtle', label: 'Tısbağa', many: 'tısbağa', emoji: '🐢', color: '#4E8A3E' },
  { key: 'hamster', label: 'Hamster', many: 'hamster', emoji: '🐹', color: '#B8860B' },
  { key: 'other', label: 'Digər', many: 'digər', emoji: '🐾', color: '#7A4FD1' },
];
export const speciesOf = (k?: string | null) => SPECIES.find((x) => x.key === k) || SPECIES[SPECIES.length - 1];

export const TRAITS = ['Oynaq', 'Sakit', 'Uşaqlarla dost', 'Mehriban', 'Utancaq', 'Ağıllı', 'Qarınqulu', 'Tənbəl', 'Danışan', 'Gəzməyi sevir', 'Yad adamdan qorxur', 'Digər heyvanlarla dost'];

export const PET_ORANGE = '#E8963F';

/** «2 yaş 3 ay», «5 ay», «1 yaş» */
export function ageText(born?: string | null): string | null {
  if (!born) return null;
  const b = new Date(born);
  const n = new Date();
  let m = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth();
  if (m < 0) return null;
  if (m === 0) m = 1;
  const y = Math.floor(m / 12);
  const r = m % 12;
  if (!y) return `${r} ${tr('ay')}`;
  return r && y < 3 ? `${y} ${tr('yaş')} ${r} ${tr('ay')}` : `${y} ${tr('yaş')}`;
}

export const sexText = (s?: string | null) => (s === 'm' ? tr('Erkək') : s === 'f' ? tr('Dişi') : null);

/** «dünən 19:00», «bu gün 08:30», «3 dekabr» */
export function seenText(iso?: string | null) {
  if (!iso) return '';
  const d = new Date(iso);
  const t = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const days = Math.floor((new Date(t.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86400000);
  if (days === 0) return `${tr('bu gün')} ${hm}`;
  if (days === 1) return `${tr('dünən')} ${hm}`;
  if (days < 7) return `${days} ${tr('gün əvvəl')}`;
  return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export const alertTitle = (a: Pick<PetAlert, 'kind' | 'name' | 'species'>) =>
  a.kind === 'lost' ? `${tr('İtib')}: ${a.name || tr(speciesOf(a.species).label)}`
    : a.kind === 'adopt' ? `${tr('Yuva axtarır')}: ${a.name || tr(speciesOf(a.species).label)}`
      : `${tr('Tapılıb')}: ${tr(speciesOf(a.species).label).toLowerCase()}`;

// bir dəfəlik «evinizdə balaca sakin var?» təklifi
const ASK_KEY = 'mida.pets.asked';
export const petsAsked = () => AsyncStorage.getItem(ASK_KEY).then((v) => !!v).catch(() => true);
export const setPetsAsked = () => AsyncStorage.setItem(ASK_KEY, String(Date.now())).catch(logQuiet);

// ana səhifədə bağlanmış elanlar
const HIDE_KEY = 'mida.pets.hidden_alerts';
export async function hiddenAlerts(): Promise<number[]> {
  try { return JSON.parse((await AsyncStorage.getItem(HIDE_KEY)) || '[]'); } catch { return []; }
}
export async function hideAlert(id: number) {
  const list = (await hiddenAlerts()).filter((x) => x !== id).slice(-30);
  await AsyncStorage.setItem(HIDE_KEY, JSON.stringify([...list, id])).catch(logQuiet);
}

export const TOPICS: { key: string; label: string; emoji: string }[] = [
  { key: 'health', label: 'Sağlamlıq', emoji: '🩺' },
  { key: 'food', label: 'Qidalanma', emoji: '🍖' },
  { key: 'care', label: 'Baxım', emoji: '✂️' },
  { key: 'training', label: 'Tərbiyə', emoji: '🎓' },
  { key: 'vet', label: 'Baytar', emoji: '🏥' },
  { key: 'shop', label: 'Alış-veriş', emoji: '🛒' },
  { key: 'other', label: 'Digər', emoji: '💬' },
];
export const topicOf = (k?: string | null) => TOPICS.find((x) => x.key === k) || TOPICS[TOPICS.length - 1];

export type PetQ = { id: number; topic: string; species: Species | null; body: string; photo: string | null; created_at: string; user: PetOwner; mine: boolean; solved: boolean; answers: number;
  answers_list?: { id: number; body: string; created_at: string; user: PetOwner; mine: boolean; best: boolean; likes: number; liked: boolean }[] };
export type PetWalk = { id: number; species: Species; at: string; place_name: string; note: string | null; cancelled: boolean; user: PetOwner; mine: boolean;
  pets: { id: number; name: string; photo: string | null }[]; joined: boolean; people: PetOwner[] };
