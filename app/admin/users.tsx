import { useEffect, useState } from 'react';
import { Alert, Text, TextInput, View } from 'react-native';
import { Badge, Btn, Card, Empty, Field, Row, Screen, s } from '@/components/ui';
import { useAuth, type Profile } from '@/lib/auth';
import { errText, supabase } from '@/lib/supabase';
import { adminUsers } from '@/lib/api';
import { shareCreds } from '@/lib/admin';
import { call, normalizePhone, prettyPhone } from '@/lib/phone';
import { buildingLabel } from '@/lib/labels';
import { C } from '@/lib/theme';

const ROLE: Record<string, string> = { resident: 'Sakin', provider: 'Xidmətçi', admin: 'Admin', superadmin: 'Baş admin' };

export default function Users() {
  const { profile: me } = useAuth();
  const [q, setQ] = useState('');
  const [list, setList] = useState<Profile[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [linkId, setLinkId] = useState('');
  const [tick, setTick] = useState(0);
  const [counts, setCounts] = useState<{ total: number; providers: number } | null>(null);

  useEffect(() => {
    Promise.all([
      supabase.from('profiles').select('id', { count: 'exact', head: true }),
      supabase.from('profiles').select('id', { count: 'exact', head: true }).not('provider_id', 'is', null),
    ]).then(([a, b]) => setCounts({ total: a.count || 0, providers: b.count || 0 }));
  }, []);

  useEffect(() => {
    const t = setTimeout(async () => {
      let req = supabase.from('profiles').select('*').order('created_at', { ascending: false }).limit(50);
      const term = q.trim();
      if (term) {
        const digits = term.replace(/\D/g, '');
        if (digits.length >= 3) req = req.like('phone', `%${digits.length >= 9 ? normalizePhone(digits).slice(3) : digits}%`);
        else req = req.ilike('full_name', `%${term.replace(/[%,()]/g, ' ')}%`);
      }
      const { data } = await req;
      setList((data as Profile[]) || []);
    }, 300);
    return () => clearTimeout(t);
  }, [q, tick]);

  const reload = () => setTick((x) => x + 1);

  const act = async (body: Record<string, unknown>, ok: string) => {
    try {
      await adminUsers(body);
      Alert.alert(ok);
      reload();
    } catch (e) {
      Alert.alert('Alınmadı', errText(e));
    }
  };

  const link = async (u: Profile) => {
    const pid = Number(linkId);
    if (!pid) return Alert.alert('Xidmətçinin ID-sini yazın', 'Kataloqda profil səhifəsinin ünvanındakı nömrə');
    const { error } = await supabase.rpc('admin_link_provider', { p_user: u.id, p_provider: pid });
    if (error) return Alert.alert('Xəta', errText(error));
    Alert.alert('Bağlandı ✅', 'İstifadəçi indi Xidmətçi panelindən QR oxuda bilər.');
    setLinkId('');
  };

  return (
    <Screen>
      {counts ? (
        <Text style={s.muted}>
          Cəmi {counts.total} istifadəçi · {counts.providers} xidmətçi hesabı
        </Text>
      ) : null}
      <TextInput value={q} onChangeText={setQ} placeholder="Ad və ya telefon ilə axtar" placeholderTextColor="#98A5A4" style={s.input} />
      {list.map((u) => (
        <Card key={u.id} onPress={() => setOpen(open === u.id ? null : u.id)}>
          <Row style={{ justifyContent: 'space-between' }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '800', fontSize: 15 }}>{u.full_name || '—'}</Text>
              <Text style={s.muted}>
                {prettyPhone(u.phone)} · {buildingLabel(u.building)}
                {u.apartment ? `, m. ${u.apartment}` : ''}
              </Text>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Badge text={ROLE[u.role]} tone={u.role === 'resident' ? 'gray' : 'teal'} />
              {u.status === 'blocked' ? <Badge text="BLOKLANIB" tone="red" /> : null}
            </View>
          </Row>
          {open === u.id ? (
            <View style={{ gap: 8, marginTop: 6 }}>
              <Row style={{ gap: 8 }}>
                <Btn title="Zəng" icon="call" kind="soft" onPress={() => call(u.phone)} style={{ flex: 1, minHeight: 42 }} />
                <Btn
                  title="Yeni şifrə"
                  icon="key"
                  onPress={async () => {
                    try {
                      const r = await adminUsers<{ password: string }>({ action: 'reset_password', user_id: u.id });
                      shareCreds(u.phone, r.password, u.full_name, false);
                    } catch (e) {
                      Alert.alert('Alınmadı', errText(e));
                    }
                  }}
                  style={{ flex: 1, minHeight: 42 }}
                />
              </Row>
              <Row style={{ gap: 8 }}>
                <Btn
                  title={u.status === 'blocked' ? 'Blokdan çıxar' : 'Blokla'}
                  kind="ghost"
                  onPress={() => act({ action: 'set_status', user_id: u.id, status: u.status === 'blocked' ? 'active' : 'blocked' }, 'Status dəyişdi')}
                  style={{ flex: 1, minHeight: 42 }}
                />
                {me?.role === 'superadmin' && u.id !== me.id ? (
                  <Btn
                    title={u.role === 'admin' ? 'Adminlikdən çıxar' : 'Admin et'}
                    kind="yellow"
                    onPress={() => act({ action: 'set_role', user_id: u.id, role: u.role === 'admin' ? 'resident' : 'admin' }, 'Rol dəyişdi')}
                    style={{ flex: 1, minHeight: 42 }}
                  />
                ) : null}
              </Row>
              <Row style={{ alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}>
                  <Field label="Xidmətçi profilinə bağla (ID)" value={linkId} onChangeText={setLinkId} keyboardType="number-pad" placeholder={u.provider_id ? `İndi: ${u.provider_id}` : 'məs. 125'} />
                </View>
                <Btn title="Bağla" onPress={() => link(u)} style={{ minHeight: 48 }} />
              </Row>
            </View>
          ) : null}
        </Card>
      ))}
      {!list.length ? <Empty icon="people-outline" text="Heç kim tapılmadı." /> : null}
      <Text style={[s.hint, { color: C.muted }]}>Usta üçün yeni hesabı "Admin → Xidmətçilər → Təsdiq + hesab aç" ilə açın.</Text>
    </Screen>
  );
}
