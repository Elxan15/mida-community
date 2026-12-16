import { useEffect, useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Btn, Card, Empty, Field, Row, Screen, Segmented, Toggle, s } from '@/components/ui';
import { CategorySheet } from '@/components/CategorySheet';
import { useLoad } from '@/lib/hooks';
import { supabase } from '@/lib/supabase';
import { confirm, rpc } from '@/lib/api';
import { normalizePhone, prettyPhone } from '@/lib/phone';
import { ago } from '@/lib/format';
import { C } from '@/lib/theme';
import type { PhoneCategory, PhoneEntry, ServiceCategory } from '@/lib/types';
import { tr } from '@/lib/i18n';
import { AdminTabs } from '@/components/AdminTabs';
import { logQuiet } from '@/lib/errors';

type Sub = { id: number; user_id: string; name: string; phone: string; whatsapp: string | null; description: string | null; work_hours: string | null; category_id: number | null; new_category: string | null; created_at: string; votes?: number };
type Claim = { id: number; entry_id: number; user_id: string; phone_match: boolean; note: string | null; created_at: string };
type Tab = 'subs' | 'claims' | 'list';

export default function AdminPhonebook() {
  const params = useLocalSearchParams<{ edit?: string }>();
  const [tab, setTab] = useState<Tab>(params.edit ? 'list' : 'subs');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState<Partial<PhoneEntry> | null>(null);
  const { data, reload, refresh, refreshing } = useLoad(async () => {
    const [c, e, sc, subs, claims] = await Promise.all([
      supabase.from('phonebook_categories').select('*').order('sort_order').order('name'),
      supabase.from('phonebook').select('*').order('name'),
      supabase.from('service_categories').select('id, name').order('sort_order'),
      supabase.from('phonebook_submissions').select('*').eq('status', 'pending').order('created_at'),
      supabase.from('phonebook_claims').select('*').eq('status', 'pending').order('created_at'),
    ]);
    const sl = (subs.data as Sub[]) || [];
    const cl = (claims.data as Claim[]) || [];
    const uids = [...new Set([...sl.map((x) => x.user_id), ...cl.map((x) => x.user_id), ...((e.data as PhoneEntry[]) || []).map((x) => x.owner_id).filter(Boolean) as string[]])];
    const ppl = uids.length ? (await supabase.from('profiles').select('id, full_name, phone').in('id', uids)).data || [] : [];
    return {
      cats: (c.data as PhoneCategory[]) || [],
      items: (e.data as PhoneEntry[]) || [],
      svc: (sc.data as Pick<ServiceCategory, 'id' | 'name'>[]) || [],
      subs: sl,
      claims: cl,
      people: Object.fromEntries((ppl as { id: string; full_name: string; phone: string }[]).map((x) => [x.id, x])),
    };
  });
  useEffect(() => {
    if (params.edit && data && !edit) {
      const it = data.items.find((x) => x.id === Number(params.edit));
      if (it) setEdit(it);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.edit, data]);

  const list = (data?.items || []).filter((i) => !q.trim() || `${i.name} ${i.phone}`.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Screen onRefresh={refresh} refreshing={refreshing} footer={tab === 'list' && !edit ? <Btn title={tr('Yeni nömrə')} icon="add" onPress={() => setEdit({ is_active: true })} /> : undefined}>
      <Stack.Screen options={{ title: tr('Telefon kitabçası') }} />
      <AdminTabs group="kitabca" />
      <Segmented<Tab> value={tab} onChange={(t) => { setTab(t); setEdit(null); }} items={[
        { key: 'subs', label: `Təkliflər (${data?.subs.length ?? 0})` },
        { key: 'claims', label: `Sahiblik (${data?.claims.length ?? 0})` },
        { key: 'list', label: `Nömrələr (${data?.items.length ?? 0})` },
      ]} />

      {tab === 'subs' ? (
        <>
          {(data?.subs || []).map((x) => (
            <SubCard key={x.id} x={x} cats={data!.cats} items={data!.items} person={data!.people[x.user_id]} onDone={reload} />
          ))}
          {data && !data.subs.length ? <Empty icon="checkmark-done-outline" text={tr('Gözləyən təklif yoxdur')} /> : null}
        </>
      ) : tab === 'claims' ? (
        <>
          {(data?.claims || []).map((c) => (
            <ClaimCard key={c.id} c={c} entry={data!.items.find((i) => i.id === c.entry_id)} person={data!.people[c.user_id]} onDone={reload} />
          ))}
          {data && !data.claims.length ? <Empty icon="checkmark-done-outline" text={tr('Gözləyən sahiblik müraciəti yoxdur')} /> : null}
        </>
      ) : edit ? (
        <Editor edit={edit} setEdit={setEdit} cats={data?.cats || []} svc={data?.svc || []} owner={edit.owner_id ? data?.people[edit.owner_id] : undefined} onSaved={() => { setEdit(null); reload(); }} />
      ) : (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderRadius: 14, paddingHorizontal: 12, borderWidth: 1, borderColor: C.line }}>
            <Ionicons name="search" size={18} color={C.muted} />
            <TextInput value={q} onChangeText={setQ} placeholder={tr('Axtar')} placeholderTextColor="#98A5A4" style={{ flex: 1, fontSize: 16, paddingVertical: 11, color: C.ink }} />
          </View>
          {list.map((i) => (
            <Card key={i.id} onPress={() => setEdit(i)}>
              <Row>
                <View style={{ flex: 1 }}>
                  <Text style={s.title} numberOfLines={1}>{i.name}</Text>
                  <Text style={s.muted}>{prettyPhone(i.phone)} · {data?.cats.find((c) => c.id === i.category_id)?.name || 'kateqoriyasız'}{i.is_active ? '' : tr(" · gizli")}</Text>
                </View>
                {i.owner_id ? <Badge text={tr('Sahibli')} tone="green" /> : null}
                {i.service_category_id ? <Badge text={tr('Xidmətə bağlı')} tone="teal" /> : null}
              </Row>
            </Card>
          ))}
        </>
      )}
    </Screen>
  );
}

function SubCard({ x, cats, items, person, onDone }: { x: Sub; cats: PhoneCategory[]; items: PhoneEntry[]; person?: { full_name: string; phone: string }; onDone: () => void }) {
  const [cat, setCat] = useState<number | null>(x.category_id);
  const [catName, setCatName] = useState(x.new_category || '');
  const [name, setName] = useState(x.name);
  const [note, setNote] = useState('');
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const dup = items.find((i) => normalizePhone(i.phone) === normalizePhone(x.phone));
  const decide = async (ok: boolean) => {
    if (!ok && !note.trim()) return Alert.alert(tr('Rədd səbəbini yazın'), tr('İstifadəçiyə göndəriləcək.'));
    setBusy(true);
    try {
      await rpc('admin_decide_phone', { p_id: x.id, p_approve: ok, p_category: cat, p_category_name: cat ? null : catName, p_note: note, p_name: name });
      onDone();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Row>
        <Text style={[s.title, { flex: 1 }]}>{x.name}</Text>
        {x.new_category ? <Badge text={tr('Yeni kateqoriya')} tone="yellow" /> : null}
        {(x.votes || 1) > 1 ? <Badge text={`👥 ${x.votes} sakin təklif edib`} tone="teal" /> : null}
      </Row>
      <Text style={s.body}>{prettyPhone(x.phone)}{x.whatsapp ? ` · WA ${prettyPhone(x.whatsapp)}` : ''}</Text>
      {x.description ? <Text style={s.body}>{x.description}</Text> : null}
      {x.work_hours ? <Text style={s.muted}>🕒 {x.work_hours}</Text> : null}
      <Text style={s.muted}>{tr("Göndərən: ")}{person?.full_name || '—'} · {prettyPhone(person?.phone)} · {ago(x.created_at)}</Text>
      {dup ? <Text style={{ color: C.red, fontWeight: '800' }}>{tr("⚠️ Bu nömrə artıq var: ")}{dup.name}</Text> : null}

      <Field label={tr('Kitabçada görünəcək ad')} value={name} onChangeText={setName} />
      <Text style={s.label}>{tr('Kateqoriya')}</Text>
      <Pressable onPress={() => setSheet(true)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: C.bg, borderRadius: 12, padding: 12 }}>
        <Text style={{ flex: 1, fontWeight: '800', color: C.ink }}>{cat ? cats.find((c) => c.id === cat)?.name : catName ? `Yeni: ${catName}` : tr("Seçin")}</Text>
        <Ionicons name="chevron-down" size={16} color={C.muted} />
      </Pressable>
      {!cat ? <Field label={tr('Yeni kateqoriyanın adı (düzəldə bilərsiniz)')} value={catName} onChangeText={setCatName} /> : (
        <Text style={{ color: C.teal, fontWeight: '800' }} onPress={() => setCat(null)}>{tr("Mövcud kateqoriya əvəzinə yenisini yarat")}</Text>
      )}
      <Field label={tr('Qeyd / rədd səbəbi')} value={note} onChangeText={setNote} placeholder={tr('Rədd edəndə mütləqdir')} />
      <Row>
        <Btn title={tr('Təsdiqlə')} icon="checkmark" loading={busy} onPress={() => decide(true)} style={{ flex: 1 }} />
        <Btn title={tr('Rədd et')} kind="ghost" loading={busy} onPress={() => decide(false)} style={{ flex: 1 }} />
      </Row>
      <CategorySheet visible={sheet} title={tr('Mövcud kateqoriyaya birləşdir')} items={cats.map((c) => ({ id: c.id, name: c.name }))} value={cat} onPick={setCat} onClose={() => setSheet(false)} />
    </Card>
  );
}

function ClaimCard({ c, entry, person, onDone }: { c: Claim; entry?: PhoneEntry; person?: { full_name: string; phone: string }; onDone: () => void }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const decide = async (ok: boolean) => {
    setBusy(true);
    try {
      await rpc('admin_decide_claim', { p_id: c.id, p_approve: ok, p_note: note });
      onDone();
    } catch (e) {
      Alert.alert(tr('Alınmadı'), (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card>
      <Text style={s.title}>{entry?.name || `#${c.entry_id}`}</Text>
      <Text style={s.body}>{tr("Kitabçadakı nömrə: ")}{prettyPhone(entry?.phone)}</Text>
      <Text style={s.body}>{tr("Müraciət edən: ")}<Text style={{ fontWeight: '800' }}>{person?.full_name}</Text> · {prettyPhone(person?.phone)}</Text>
      <Badge text={c.phone_match ? tr("Nömrə uyğundur ✅") : tr("Nömrə uyğun deyil — zəng edib yoxlayın")} tone={c.phone_match ? 'green' : 'red'} />
      {c.note ? <Text style={s.body}>“{c.note}”</Text> : null}
      <Field label={tr('Qeyd')} value={note} onChangeText={setNote} placeholder={tr('Rədd edəndə səbəb')} />
      <Row>
        <Btn title={tr('Sahibə bağla')} icon="checkmark" loading={busy} onPress={() => decide(true)} style={{ flex: 1 }} />
        <Btn title={tr('Rədd et')} kind="ghost" loading={busy} onPress={() => decide(false)} style={{ flex: 1 }} />
      </Row>
    </Card>
  );
}

function Editor({ edit, setEdit, cats, svc, owner, onSaved }: {
  edit: Partial<PhoneEntry>; setEdit: (e: Partial<PhoneEntry> | null) => void; cats: PhoneCategory[]; svc: Pick<ServiceCategory, 'id' | 'name'>[];
  owner?: { full_name: string; phone: string }; onSaved: () => void;
}) {
  const [catSheet, setCatSheet] = useState(false);
  const [svcSheet, setSvcSheet] = useState(false);
  const save = async () => {
    if (!edit?.name?.trim() || !edit.phone?.trim()) return Alert.alert(tr('Ad və nömrə mütləqdir'));
    const row = {
      name: edit.name.trim(), phone: normalizePhone(edit.phone), phone2: edit.phone2 ? normalizePhone(edit.phone2) : null,
      whatsapp: edit.whatsapp ? normalizePhone(edit.whatsapp) : null, description: edit.description || null, work_hours: edit.work_hours || null,
      category_id: edit.category_id ?? null, is_active: edit.is_active ?? true, service_category_id: edit.service_category_id ?? null,
    };
    const { error } = edit.id ? await supabase.from('phonebook').update(row).eq('id', edit.id) : await supabase.from('phonebook').insert(row);
    if (error) return Alert.alert(tr('Alınmadı'), error.message);
    rpc('admin_log_user', { p_action: edit.id ? 'phonebook_edit' : 'phonebook_add', p_user: null, p_note: row.name }).catch(logQuiet);
    onSaved();
  };
  return (
    <Card>
      <Field label={tr('Ad *')} value={edit.name || ''} onChangeText={(t) => setEdit({ ...edit, name: t })} />
      <Field label={tr('Telefon *')} value={edit.phone ? prettyPhone(edit.phone) : ''} onChangeText={(t) => setEdit({ ...edit, phone: t })} keyboardType="phone-pad" />
      <Field label={tr('Telefon 2')} value={edit.phone2 || ''} onChangeText={(t) => setEdit({ ...edit, phone2: t })} keyboardType="phone-pad" />
      <Field label={tr('WhatsApp')} value={edit.whatsapp || ''} onChangeText={(t) => setEdit({ ...edit, whatsapp: t })} keyboardType="phone-pad" />
      <Field label={tr('Təsvir')} value={edit.description || ''} onChangeText={(t) => setEdit({ ...edit, description: t })} multiline />
      <Field label={tr('İş saatları')} value={edit.work_hours || ''} onChangeText={(t) => setEdit({ ...edit, work_hours: t })} />
      <Text style={s.label}>{tr('Kitabça kateqoriyası')}</Text>
      <Btn title={cats.find((c) => c.id === edit.category_id)?.name || 'Seçin'} kind="ghost" icon="pricetag-outline" onPress={() => setCatSheet(true)} />
      <Text style={s.label}>{tr('Xidmət bölməsinə bağla')}</Text>
      <Row>
        <Btn title={svc.find((c) => c.id === edit.service_category_id)?.name || 'Bağlı deyil'} kind="ghost" icon="briefcase-outline" onPress={() => setSvcSheet(true)} style={{ flex: 1 }} />
        {edit.service_category_id ? <Btn title={tr('Ayır')} kind="ghost" onPress={() => setEdit({ ...edit, service_category_id: null })} /> : null}
      </Row>
      <Text style={s.hint}>{tr('Bağlananda nömrənin səhifəsində "Bu xidmət üçün sorğu göndər" düyməsi çıxır. Sahibi xidmət göstərən olarsa, birbaşa onun profilinə keçid görünür.')}</Text>
      {owner ? <Text style={s.body}>Sahibi: <Text style={{ fontWeight: '800' }}>{owner.full_name}</Text> · {prettyPhone(owner.phone)}</Text> : null}
      {edit.owner_id ? <Btn title={tr('Sahibliyi ləğv et')} kind="ghost" onPress={() => setEdit({ ...edit, owner_id: null })} /> : null}
      <Toggle label={tr('Aktiv')} value={edit.is_active ?? true} onChange={(v) => setEdit({ ...edit, is_active: v })} />
      <Row>
        <Btn title={tr('Yadda saxla')} onPress={async () => {
          if (edit.id && edit.owner_id === null) await supabase.from('phonebook').update({ owner_id: null }).eq('id', edit.id);
          save();
        }} style={{ flex: 1 }} />
        <Btn title={tr('Ləğv')} kind="ghost" onPress={() => setEdit(null)} style={{ flex: 1 }} />
      </Row>
      {edit.id ? <Btn title={tr('Sil')} kind="danger" onPress={() => confirm(tr('Silinsin?'), edit.name || '', async () => { await supabase.from('phonebook').delete().eq('id', edit.id!); onSaved(); })} /> : null}
      <CategorySheet visible={catSheet} title={tr('Kitabça kateqoriyası')} items={cats.map((c) => ({ id: c.id, name: c.name }))} value={edit.category_id ?? null} onPick={(v) => setEdit({ ...edit, category_id: v })} onClose={() => setCatSheet(false)} />
      <CategorySheet visible={svcSheet} title={tr('Xidmət növü')} items={svc.map((c) => ({ id: c.id, name: c.name }))} value={edit.service_category_id ?? null} onPick={(v) => setEdit({ ...edit, service_category_id: v })} onClose={() => setSvcSheet(false)} allLabel="Bağlı deyil" />
    </Card>
  );
}
