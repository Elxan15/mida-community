-- Asistan: «Salam, mənə usta lazımdır» salamlaşma kimi yox, müraciət kimi başa düşülsün.
-- Əvvəldəki salam sözləri, ardınca əsl söz varsa, niyyət axtarışından çıxarılır. Tək «salam» yenə salamdır.
CREATE OR REPLACE FUNCTION public.ai_q(p text)
 RETURNS text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public'
AS $function$
declare t text; w text; o text := ''; ws text[]; i int := 1; n int; m jsonb := '{
  "slm":"salam","slam":"salam","salm":"salam","sallam":"salam","selam":"salam","salamlar":"salam",
  "ncsn":"necesen","necsn":"necesen","nesesen":"necesen","nesen":"necesen","necesn":"necesen","nasilsin":"necesen",
  "tsk":"tesekkur","tsekkur":"tesekkur","tesekur":"tesekkur","saol":"sagol",
  "harda":"harada","hardadi":"harada","hardadir":"harada","haradadi":"harada","haradadir":"harada","hardasi":"harada",
  "bugun":"bu gun","nevaxt":"ne vaxt","isig":"isiq","gaz":"qaz","problemi":"problem","problem":"problem",
  "ishiq":"isiq","sual":"sual","wifi":"internet","vay":"vay"
}'::jsonb;
  greet text[] := array['salam','aleykum','eleykum','privet','привет','салам','hey','hi','hello','zdravstvuyte','здравствуйте'];
  filler text[] := array['dost','dostum','qardas','qardasim','eziz','ezizim','can','canim','xanim','bey','ay','elxan','leyla','eflatun','baba','nene'];
begin
  t := public.ai_norm(p);
  t := regexp_replace(t, '([a-zа-яё])\1{2,}', '\1', 'g');   -- "salaaam" → "salam"
  ws := array(select coalesce(m ->> x, x) from unnest(regexp_split_to_array(trim(t), '\s+')) x where x <> '');
  n := coalesce(array_length(ws, 1), 0);
  -- əvvəldəki salamları keç; ardınca müraciət sözü varsa, salamı at
  while i <= n and ws[i] = any(greet) loop i := i + 1; end loop;
  if i > 1 and i <= n and exists (select 1 from unnest(ws[i:n]) x where not x = any(filler)) then
    ws := ws[i:n];
  end if;
  foreach w in array ws loop
    o := o || ' ' || w;
  end loop;
  return ' ' || trim(o) || ' ';
end $function$;
