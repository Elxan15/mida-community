-- 0087: mesajlar telefonda bildiriş kimi yox, «Mesajlar» kanalı ilə gəlsin (Android).
-- push_notification: cat 'message' (şəxsi) və 'hall' (icma müzakirəsi) → channelId 'messages'.
-- Yalnız yeni tətbiqi olan telefona (push_tokens.job_ch = true, v1.35+; «Mesajlar» kanalı v1.28-dən var) —
-- köhnə versiyada naməlum kanal bildirişi itirməsin. Funksiyanın qalanına toxunulmur — bir kiçik əvəzləmə.
do $$
declare d text; a text;
begin
  d := pg_get_functiondef('public.push_notification'::regproc);
  if position('''messages''' in d) > 0 then return; end if;
  a := $x$when new.data->>'act' = 'job' and push_tokens.job_ch then 'job' else 'default' end$x$;
  if position(a in d) = 0 then
    raise warning '0087: push_notification gözlənilən mətndə deyil — mesaj kanalı qoşulmadı';
    return;
  end if;
  execute replace(d, a, $x$when new.data->>'act' = 'job' and push_tokens.job_ch then 'job' when v_cat in ('message', 'hall') and push_tokens.job_ch then 'messages' else 'default' end$x$);
end $$;
