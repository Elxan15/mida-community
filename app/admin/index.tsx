import { useCallback, useState } from 'react';
import { Alert, Image, Pressable, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Badge, Btn, Card, Chips, Chip, Empty, IconBox, Row, Screen, Stars, s } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { adminUsers, notify } from '@/lib/api';
import { call, prettyPhone } from '@/lib/phone';
import { shareCreds } from '@/lib/admin';
import { STATUS_LABEL, ago, buildingLabel, kindOf, money } from '@/lib/labels';
import { C } from '@/lib/theme';
import type { Incident, Listing } from '@/lib/types';

type Tab = 'inc' | 'prov' | 'list' | 'pw' | 'rev';

export default function AdminHome() {
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<Tab>('inc');
  const [inc, setInc] = useState<Incident[]>([]);
  const [prov, setProv] = useState<any[]>([]);
  const [lists, setLists] = useState<Listing[]>([]);
  const [pw, setPw] = useState<{ id: number; phone: string; full_name: string | null; note: string | null; created_at: string }[]>([]);
  const [revs, setRevs] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [a, b, c, d, e] = await Promise.all([
      supabase.from('incidents').select('*').in('status', ['pending', 'active']).order('status', { ascending: false }).order('created_at', { ascending: false }),
      supabase.from('providers').select('*, categories(name)').eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('listings').select('*').eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('password_requests').select('*').eq('status', 'new').order('created_at', { ascending: false }),
      supabase.from('reviews').select('id, overall, comment, status, created_at, providers(name)').order('created_at', { ascending: false }).limit(30),
    ]);
    setInc((a.data as Incident[]) || []);
    setProv(b.data || []);
    setLists((c.data as Listing[]) || []);
    setPw((d.data as typeof pw) || []);
    setRevs(e.data || []);
    setLoading(false);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!isAdmin) return <Empty icon="lock-closed" text="Bu bölmə yalnız adminlər üçündür." />;

  const pendingInc = inc.filter((i) => i.status === 'pending').length;
  const tabs: { k: Tab; label: string; n: number }[] = [
    { k: 'inc', label: 'Problemlər', n: pendingInc },
    { k: 'prov', label: 'Xidmətçilər', n: prov.length },
    { k: 'list', label: 'Əmlak', n: lists.length },
    { k: 'pw', label: 'Şifrə', n: pw.length },
    { k: 'rev', label: 'Rəylər', n: 0 },
  ];

  const setProvider = async (p: any, status: string) => {
    const { error } = await supabase.from('providers').update({ status }).eq('id', p.id);
    if (error) return Alert.alert('Xəta', errText(error));
    notify('provider_status', p.id);
    load();
  };

  const openAccount = async (p: any) => {
    try {
      const r = await adminUsers<{ phone: string; password: string }>({ action: 'create_user', phone: p.phone, full_name: p.name, provider_id: p.id });
      shareCreds(r.phone, r.password, p.name, true);
      load();
    } catch (e) {
      Alert.alert('Hesab açılmadı', errText(e));
    }
  };

  const setListing = async (l: Listing, patch: Partial<Listing>) => {
    const { error } = await supabase.from('listings').update(patch).eq('id', l.id);
    if (error) return Alert.alert('Xəta', errText(error));
    if (patch.status) notify('listing_status', l.id);
    load();
  };

  const resetPw = async (r: (typeof pw)[number]) => {
    const { data: u } = await supabase.from('profiles').select('id, full_name, building').eq('phone', r.phone).maybeSingle();
    if (!u) {
      Alert.alert('Tapılmadı', `${prettyPhone(r.phone)} nömrəsi ilə qeydiyyat yoxdur.`, [
        { text: 'Bağla' },
        { text: 'Müraciəti sil', style: 'destructive', onPress: async () => { await supabase.from('password_requests').update({ status: 'rejected' }).eq('id', r.id); load(); } },
      ]);
      return;
    }
    Alert.alert('Şifrəni sıfırla', `${u.full_name} · ${buildingLabel(u.building)}\nZəng edib şəxsiyyəti yoxladınız?`, [
      { text: 'Ləğv' },
      {
        text: 'Sıfırla',
        onPress: async () => {
          try {
            const res = await adminUsers<{ password: string }>({ action: 'reset_password', user_id: u.id, request_id: r.id });
            shareCreds(r.phone, res.password, u.full_name, false);
            load();
          } catch (e) {
            Alert.alert('Alınmadı', errText(e));
          }
        },
      },
    ]);
  };

  return (
    <Screen refreshing={loading} onRefresh={load}>
      <Row style={{ gap: 10 }}>
        <Btn title="Duyuru göndər" icon="megaphone" kind="yellow" onPress={() => router.push('/admin/announce')} style={{ flex: 1 }} />
        <Btn title="İstifadəçilər" icon="people" kind="ghost" onPress={() => router.push('/admin/users')} style={{ flex: 1 }} />
      </Row>
      <Chips>
        {tabs.map((t) => (
          <Chip key={t.k} label={t.n ? `${t.label} · ${t.n}` : t.label} active={tab === t.k} onPress={() => setTab(t.k)} />
        ))}
      </Chips>

      {tab === 'inc' &&
        (inc.length ? (
          inc.map((i) => {
            const k = kindOf(i.kind);
            return (
              <Card key={i.id} onPress={() => router.push(`/admin/incident/${i.id}`)} style={i.status === 'pending' ? { borderWidth: 2, borderColor: C.red } : undefined}>
                <Row>
                  <IconBox name={k.icon} bg={i.status === 'pending' ? C.red : C.yellow} color="#fff" />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '800', fontSize: 15 }}>
                      {k.down} · {i.scope === 'global' ? 'Bütün kompleks' : buildingLabel(i.building)}
                    </Text>
                    <Text style={s.muted}>
                      {i.confirm_count} müraciət · {ago(i.created_at)}
                      {i.restored_count ? ` · ${i.restored_count} "gəldi" deyir` : ''}
                    </Text>
                  </View>
                  <Badge text={i.status === 'pending' ? 'YENİ' : 'AKTİV'} tone={i.status === 'pending' ? 'red' : 'yellow'} />
                </Row>
              </Card>
            );
          })
        ) : (
          <Empty icon="checkmark-done" text="Açıq problem yoxdur." />
        ))}

      {tab === 'prov' &&
        (prov.length ? (
          prov.map((p) => (
            <Card key={p.id}>
              <Row style={{ alignItems: 'flex-start' }}>
                {p.photo_url ? <Image source={{ uri: p.photo_url }} style={{ width: 52, height: 52, borderRadius: 14 }} /> : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontWeight: '800', fontSize: 16 }}>{p.name}</Text>
                  <Text style={s.muted}>{p.categories?.name} · {prettyPhone(p.phone)}</Text>
                  {p.admin_note ? <Badge text={p.admin_note} tone="yellow" /> : null}
                </View>
              </Row>
              <Text style={s.body}>{p.description}</Text>
              <Text style={s.muted}>
                {[p.price_from ? `${money(p.price_from)}${p.price_to ? ' – ' + money(p.price_to) : ''}` : null, p.work_hours, p.service_area].filter(Boolean).join(' · ')}
              </Text>
              <Row style={{ gap: 8 }}>
                <Btn title="Zəng" icon="call" kind="soft" onPress={() => call(p.phone)} style={{ flex: 1, minHeight: 42 }} />
                <Btn title="Təsdiqlə" icon="checkmark" onPress={() => setProvider(p, 'approved')} style={{ flex: 1, minHeight: 42 }} />
              </Row>
              <Row style={{ gap: 8 }}>
                <Btn title="Təsdiq + hesab aç" kind="yellow" onPress={async () => { await setProvider(p, 'approved'); openAccount(p); }} style={{ flex: 1, minHeight: 42 }} />
                <Btn title="Rədd" kind="ghost" onPress={() => setProvider(p, 'rejected')} style={{ minHeight: 42 }} />
              </Row>
            </Card>
          ))
        ) : (
          <Empty icon="construct-outline" text="Təsdiq gözləyən xidmətçi yoxdur." />
        ))}

      {tab === 'list' &&
        (lists.length ? (
          lists.map((l) => (
            <Card key={l.id}>
              {l.photos?.[0] ? <Image source={{ uri: l.photos[0] }} style={{ width: '100%', height: 150, borderRadius: 12 }} /> : null}
              <Text style={{ fontWeight: '900', fontSize: 17 }}>{money(l.price, l.currency)} · {l.rooms} otaq · {buildingLabel(l.building)}</Text>
              <Text style={s.muted}>{l.contact_name} · {prettyPhone(l.contact_phone)} · {l.photos.length} şəkil</Text>
              {l.description ? <Text style={s.body} numberOfLines={3}>{l.description}</Text> : null}
              <Row style={{ gap: 8 }}>
                <Btn title="Yayımla" icon="checkmark" onPress={() => setListing(l, { status: 'active' } as Partial<Listing>)} style={{ flex: 1, minHeight: 42 }} />
                <Btn title="VIP" kind="yellow" onPress={() => setListing(l, { status: 'active', featured: true } as Partial<Listing>)} style={{ minHeight: 42 }} />
                <Btn title="Rədd" kind="ghost" onPress={() => setListing(l, { status: 'rejected' } as Partial<Listing>)} style={{ minHeight: 42 }} />
              </Row>
            </Card>
          ))
        ) : (
          <Empty icon="home-outline" text="Təsdiq gözləyən elan yoxdur." />
        ))}

      {tab === 'pw' &&
        (pw.length ? (
          pw.map((r) => (
            <Card key={r.id}>
              <Text style={{ fontWeight: '800', fontSize: 16 }}>{r.full_name || 'Ad yazılmayıb'}</Text>
              <Text style={s.muted}>{prettyPhone(r.phone)} · {ago(r.created_at)}</Text>
              {r.note ? <Text style={s.body}>{r.note}</Text> : null}
              <Row style={{ gap: 8 }}>
                <Btn title="Zəng et" icon="call" kind="soft" onPress={() => call(r.phone)} style={{ flex: 1, minHeight: 42 }} />
                <Btn title="Şifrəni sıfırla" icon="key" onPress={() => resetPw(r)} style={{ flex: 1, minHeight: 42 }} />
              </Row>
            </Card>
          ))
        ) : (
          <Empty icon="key-outline" text="Şifrə müraciəti yoxdur." />
        ))}

      {tab === 'rev' &&
        revs.map((r) => (
          <Card key={r.id}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={{ fontWeight: '800' }}>{r.providers?.name}</Text>
              <Stars value={Number(r.overall)} />
            </Row>
            {r.comment ? <Text style={s.body}>{r.comment}</Text> : null}
            <Row style={{ justifyContent: 'space-between' }}>
              <Text style={s.muted}>{ago(r.created_at)} · {STATUS_LABEL[r.status] || (r.status === 'published' ? 'Yayımda' : r.status)}</Text>
              <Pressable
                onPress={async () => {
                  const { error } = await supabase.rpc('admin_set_review', { p_id: r.id, p_status: r.status === 'published' ? 'hidden' : 'published' });
                  if (error) Alert.alert('Xəta', errText(error));
                  load();
                }}
              >
                <Text style={{ color: r.status === 'published' ? C.redDark : C.teal, fontWeight: '800' }}>{r.status === 'published' ? 'Gizlət' : 'Göstər'}</Text>
              </Pressable>
            </Row>
          </Card>
        ))}
    </Screen>
  );
}

