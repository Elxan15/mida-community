import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PushNudge, pushNudgeDue } from './PushNudge';
import { WhatsNew, whatsNewDue } from './WhatsNew';
import { TourCard, tourDue } from './TourCard';
import { PetPrompt, petPromptDue } from './PetBits';
import { AsstPick, asstPickDue } from './AsstPick';
import { logQuiet } from '@/lib/errors';

/** Ana səhifədə gündə ən çox BİR pəncərə/təklif.
 *  Növbə (vaciblik sırası ilə): bələdçi seçimi (ilk giriş) → bildirişlər bağlıdır → tur → Yeniliklər → «evinizdə heyvan var?».
 *  Bu gün hansının seçildiyi telefonda saxlanılır: bağlanandan sonra həmin gün başqası çıxmır, qalanları sonrakı günlərə qalır. */
const KEY = 'mida.home.popday';
type PopId = 'asst' | 'push' | 'tour' | 'new' | 'pet';
type Day = { day: string; id: PopId | null; queue?: PopId[] };

const today = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

async function pickToday(cands: { id: PopId; due: () => Promise<boolean> }[]): Promise<PopId | null> {
  const raw = await AsyncStorage.getItem(KEY).catch(logQuiet);
  const st: Day | null = raw ? (() => { try { return JSON.parse(raw) as Day; } catch { return null; } })() : null;
  if (st?.day === today() && st.id) {
    // bu günün pəncərəsi artıq seçilib — hələ bağlanmayıbsa yenə göstər, bağlanıbsa bu gün başqası yoxdur
    const c = cands.find((x) => x.id === st.id);
    return c && (await c.due().catch(() => false)) ? st.id : null;
  }
  const due: PopId[] = [];
  for (const c of cands) if (await c.due().catch(() => false)) due.push(c.id);
  if (!due.length) return null; // bu gün heç nə lazım deyil — günü «xərcləmirik»
  AsyncStorage.setItem(KEY, JSON.stringify({ day: today(), id: due[0], queue: due.slice(1) } as Day)).catch(logQuiet);
  return due[0];
}

export function HomePopups({ userId, createdAt, petsOn, hasChar = true }: { userId?: string | null; createdAt?: string | null; petsOn: boolean; hasChar?: boolean }) {
  const [pick, setPick] = useState<PopId | null>(null);
  useEffect(() => {
    if (!userId) return;
    let alive = true;
    const oldEnough = !!createdAt && Date.now() - new Date(createdAt).getTime() > 3 * 86400000;
    pickToday([
      { id: 'asst', due: () => asstPickDue(hasChar) }, // ilk girişdə — bələdçi seçimi
      { id: 'push', due: pushNudgeDue },
      { id: 'tour', due: tourDue },
      { id: 'new', due: () => whatsNewDue(createdAt) },
      { id: 'pet', due: () => (petsOn && oldEnough ? petPromptDue() : Promise.resolve(false)) },
    ]).then((id) => { if (alive) setPick(id); });
    return () => { alive = false; };
  }, [userId, createdAt, petsOn]);
  if (pick === 'asst') return <AsstPick />;
  if (pick === 'push') return <PushNudge />;
  if (pick === 'tour') return <TourCard />;
  if (pick === 'new') return <WhatsNew />;
  return <PetPrompt enabled={pick === 'pet'} />;
}
