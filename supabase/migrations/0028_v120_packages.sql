-- 0028 · paket xüsusiyyətlərinə onlayn sifariş sətirləri
update partner_packages set features = features || array['Ayda 50 onlayn sifariş (0% komissiya)', 'Menyu, kuryer linki, təhvil kodu']
 where sort_order = (select min(sort_order) from partner_packages) and not ('Menyu, kuryer linki, təhvil kodu' = any(features));
update partner_packages set order_limit = null, features = features || array['Limitsiz onlayn sifariş', 'Səsli sifarişi karta çevirmə', 'Binalar üzrə sifariş statistikası']
 where sort_order > (select min(sort_order) from partner_packages) and not ('Limitsiz onlayn sifariş' = any(features));
