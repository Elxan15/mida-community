-- Paketlər: göstərilən qiymət admin yazır (boş = görünmür); özəlliklər yeni funksiyalara uyğun.
alter table partner_packages add column if not exists price_text text;

update partner_packages set tagline = 'Sakinlər sizi tapsın, sifariş versin', features = array[
  'Xəritədə obyektiniz və «İcma partnyoru» nişanı',
  'Mağaza səhifəsi: menyu, iş saatları, 3 şəkil',
  'Ayda 50 onlayn sifariş, 0% komissiya',
  'Öz kuryeriniz və 4 rəqəmli təhvil kodu',
  'Nağd və ya kartla ödəniş seçimi',
  'İşçi hesabları: telefon nömrəsi + kod',
  'Sakin kartı: endirim və bonus (istəsəniz bağlı saxlayın)',
  'Panel: baxış, zəng, sifariş sayları']
 where code = 'start';

update partner_packages set tagline = 'Daha çox sakinə görünün', features = array[
  'Başlanğıc paketindəki hər şey',
  'Limitsiz onlayn sifariş',
  'Xəritədə «Seçilmiş» pin və siyahıda ilk yerlər',
  'Ayda 2 push bildiriş bütün sakinlərə',
  'Ətraflı statistika: binalar, pik saatlar, təkrar müştərilər',
  'Səsli sifarişi karta çevirmə',
  '10 şəkil']
 where code = 'plus';

update partner_packages set tagline = 'Kompleksin ən görünən biznesi olun', features = array[
  'Plus paketindəki hər şey',
  'Ana səhifədə «Həftənin partnyoru»',
  'Ayda 6 push, ərazi və bina üzrə hədəfli göndərmə',
  'Aylıq hesabat və prioritet dəstək',
  '25 şəkil']
 where code = 'premium';

-- Partnyorlar səhifəsindəki «Qonşular birlikdə qazanır» bloku: default bağlı
insert into app_settings(key, value) values ('partners_banner', '0') on conflict (key) do nothing;

-- Şəxsi söhbət: qarşı tərəfin adı həmişə görünsün (people view yalnız aktivləri göstərir)
create or replace function public.chat_peer(p_conv bigint) returns json
language sql stable security definer set search_path = public as $$
  select json_build_object('id', o.id, 'full_name', o.full_name, 'avatar_url', o.avatar_url, 'verified', o.verified, 'verified_note', o.verified_note, 'is_pro', o.is_pro)
    from conversations c
    join profiles o on o.id = case when auth.uid() = c.a then c.b else c.a end
   where c.id = p_conv and auth.uid() in (c.a, c.b);
$$;
grant execute on function public.chat_peer(bigint) to authenticated;

-- Xidmət kateqoriyaları: sakin üçün ən vacibdən başlayaraq (adlara görə; siyahıda olmayanlar sona)
with ord(name, n) as (
  select x, i from unnest(array[
    'Santexnik','Elektrik','Kombi və kondisioner','Kombi və qızdırıcı ustası','Kondisioner ustası',
    'Məişət texnikası təmiri','Məişət texnikası','Qapı və qıfıl ustası','İnternet və Wi-Fi qurulması',
    'Ev təmizliyi','Təmizlik','Kamera və domofon','Mebel yığılması və təmiri','Mebel ustası',
    'Pəncərə və PVC ustası','Şüşə və güzgü','Yükdaşıma və köçmə','Yük daşıma',
    'Telefon təmiri','Kompüter və noutbuk təmiri','Kompüter və telefon','Peyk və TV quraşdırma',
    'Dayə və uşaq baxıcısı','Dayə və uşaq baxımı','Repetitor','Repetitor: riyaziyyat','Repetitor: xarici dil',
    'Repetitor: ibtidai sinif','Abituriyent hazırlığı','Xalça və mebel yuma','Pəncərə yuma',
    'Dezinfeksiya və həşərat','Tibb bacısı (evdə)','Yaşlılara qulluq','Bərbər','Qadın bərbəri və stilist',
    'Manikür və pedikür','Gözəllik','Kosmetoloq','Masaj','Boyaqçı və malyar','Kafel və laminat ustası',
    'Alçıpan və suvaq','Təmir və tikinti','Tam təmir (briqada)','Ağıllı ev sistemləri',
    'Ev heyvanlarına baxım','Ev heyvanları','Aşpaz və ev yeməkləri','Tort və şirniyyat',
    'Dərzi və paltar təmiri','Kuryer','Kuryer və çatdırılma','Avtomobil ustası','Təkər və vulkanizasiya',
    'Avtoyuma (evə gəlir)','Sürücü və taksi','Fitnes məşqçisi','Musiqi müəllimi','Rəsm və dizayn dərsləri',
    'Proqramlaşdırma dərsləri','Fotoqraf və video','Tədbir təşkili və dekor','Bağban və yaşıllaşdırma',
    'Hüquqşünas','Mühasib','Tərcüməçi'
  ]) with ordinality as t(x, i)
)
update service_categories c set sort_order = coalesce(o.n, 900 + c.id)
  from service_categories c2 left join ord o on o.name = c2.name
 where c2.id = c.id;
update service_categories set sort_order = 999 where name = 'Digər';

-- «Vacib — hamıya bildiriş» işləmirdi: 0042 canlı bazada icra olunmamışdı. Sütun + guard (0044 versiyası + urgent) + post_created
alter table posts add column if not exists urgent boolean not null default false;
create or replace function public.guard_post() returns trigger
language plpgsql security definer set search_path = public as $$
declare me profiles;
begin
  if tg_op = 'INSERT' then
    if not public.is_admin() and not public.is_sys() then
      select * into me from profiles where id = auth.uid();
      new.author_id := auth.uid(); new.pinned := false; new.helper_id := null;
      new.likes_count := 0; new.comments_count := 0;
      new.status := case when public.auto_on('post_approval') then 'pending' else 'active' end;
      -- bonus dükanından alınmış «təsdiqsiz paylaşım» bileti
      if new.status = 'pending' and coalesce(me.skip_tickets, 0) > 0 then
        perform public.sys_on();
        update profiles set skip_tickets = skip_tickets - 1 where id = me.id;
        new.status := 'active';
      end if;
      new.mod_note := null; new.reviewed_by := null; new.reviewed_at := null; new.urgent := false;
      new.area_id := coalesce(new.area_id, me.area_id); new.building_id := coalesce(new.building_id, me.building_id);
      -- mağaza yoxlama hesabı: yazısı heç vaxt avtomatik dərc olunmur
      if me.is_demo then new.status := 'pending'; end if;
    end if;
  else
    if not public.is_admin() and not public.is_sys() then
      new.author_id := old.author_id; new.pinned := old.pinned; new.helper_id := old.helper_id;
      new.likes_count := old.likes_count; new.comments_count := old.comments_count; new.kind := old.kind;
      new.mod_note := old.mod_note; new.reviewed_by := old.reviewed_by; new.reviewed_at := old.reviewed_at;
      new.pinned_until := old.pinned_until; new.urgent := old.urgent;
      if new.status in ('hidden', 'active') and old.status in ('hidden', 'pending') then new.status := old.status; end if;
      if new.status = 'hidden' then new.status := old.status; end if;
    end if;
    new.updated_at := now();
  end if;
  return new;
end $$;
create or replace function public.post_created() returns trigger
language plpgsql security definer set search_path = public as $$
declare v uuid[]; v_cx int; v_who text; v_title text; v_body text;
begin
  if new.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and old.status is not distinct from new.status then return null; end if;
  if tg_op = 'UPDATE' and old.status <> 'pending' then return null; end if;
  select complex_id into v_cx from profiles where id = new.author_id;
  v_who := coalesce(public.first_name_of(new.author_id), 'Qonşunuz');
  v := array(select id from profiles where status = 'active' and id <> new.author_id
              and (v_cx is null or complex_id is null or complex_id = v_cx)
              and (new.urgent or new.kind <> 'komek' or new.area_id is null or area_id = new.area_id));
  v_title := case when new.urgent then '📣 Vacib: ' || coalesce(nullif(new.title, ''), 'icma elanı') else case new.kind
    when 'komek' then '🤝 Qonşuya kömək lazımdır'
    when 'itdi' then '🔎 İtib: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'tapildi' then '✅ Tapılıb: ' || coalesce(nullif(new.title, ''), 'əşya')
    when 'paylas' then '🎁 ' || v_who || ' paylaşma rəfinə qoydu'
    else '💬 ' || v_who || ' icmada yazdı' end end;
  v_body := left(coalesce(case when new.kind in ('itdi', 'tapildi') or new.urgent then nullif(new.body, '') end,
                          nullif(new.title, ''), new.body, ''), 180);
  perform public.notify_users(v, v_title, v_body, jsonb_build_object('screen', 'post', 'id', new.id, 'cat', case when new.urgent then 'system' else 'community' end));
  return null;
end $$;
