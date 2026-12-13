-- 0084: ustaya iş bildirişində düymələr və «İş» kanalı (0082-dən köçürülüb, 0083-dən sonra işləsin)
-- push_notification: data.act='job' olan bildirişə categoryId='job' (düymələr) və kanalı olan Android telefona channelId='job'.
-- Funksiyanın qalanına toxunulmur — yalnız iki kiçik əvəzləmə. Mətn tapılmasa (başqa miqrasiya dəyişibsə), xəbərdarlıq verib keçir.
do $$
declare d text; n text; a text; b text;
begin
  d := pg_get_functiondef('public.push_notification'::regproc);
  if position('''job''' in d) > 0 then return; end if;
  a := $x$'channelId', case when v_silent then 'silent' else 'default' end$x$;
  b := $x$when new.data->>'act' = 'rem' then jsonb_build_object('categoryId', 'rem')$x$;
  if position(a in d) = 0 or position(b in d) = 0 then
    raise warning '0084: push_notification gözlənilən mətndə deyil — iş düymələri/kanalı qoşulmadı';
    return;
  end if;
  n := replace(d, a, $x$'channelId', case when v_silent then 'silent' when new.data->>'act' = 'job' and push_tokens.job_ch then 'job' else 'default' end$x$);
  n := replace(n, b, b || $x$ when new.data->>'act' = 'job' then jsonb_build_object('categoryId', 'job')$x$);
  execute n;
end $$;

