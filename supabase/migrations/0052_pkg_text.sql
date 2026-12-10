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
