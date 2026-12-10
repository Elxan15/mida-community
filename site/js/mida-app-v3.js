/* MİDA — tətbiqi yükləməyə dəvət (iOS / Android). Saytın başqa fayllarına toxunmur:
   öz üslubunu və pəncərəsini özü yaradır. window.MidaApp.open() ilə də açılır.
   v3.1 (2026-12-10): Android — Gmail göndər → gözlə → «Tester ol və yüklə»; canlı telefon və bildiriş effektləri. */
(function () {
  if (window.MidaApp) return;
  var IOS = 'https://apps.apple.com/app/id6841148154';
  var OPTIN = 'https://play.google.com/apps/testing/com.midacommunity.app';
  var API = 'https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/android_tester_join';
  var PKEY = 'sb_publishable_5lf1SoK6PwNuLH1GcGC72g_G3kKxDuL';
  var OPEN_API = 'https://badlevhydnbrtzjwwjao.supabase.co/rest/v1/rpc/tester_signup_open';
  var signupOpen = true; // admin paneldən bağlana bilər (app_settings.tester_signup)
  var KEY = 'mida_app_promo';
  // GATE: sayt göstərilmir — yalnız tətbiqi yükləmə ekranı (admin üçün: ?sayt=1)
  var GATE = true;
  var ua = navigator.userAgent || '';
  var isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isAnd = /Android/i.test(ua);
  var st = {};
  try { st = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { st = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }

  var css = '' +
    '.mdp-fab{position:fixed;right:16px;bottom:calc(84px + env(safe-area-inset-bottom));z-index:99998;display:flex;align-items:center;gap:8px;padding:12px 16px 12px 12px;border-radius:999px;border:0;cursor:pointer;' +
    'background:linear-gradient(135deg,#0D5C63,#14857F);color:#fff;font:800 15px/1 Nunito,system-ui,sans-serif;box-shadow:0 10px 30px rgba(13,92,99,.45);animation:mdpIn .6s cubic-bezier(.2,1.4,.4,1) both}' +
    '.mdp-fab b{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:#FFC83D;color:#10201F;font-size:16px;animation:mdpBob 2.4s ease-in-out infinite}' +
    '.mdp-fab:after{content:"";position:absolute;inset:-4px;border-radius:999px;border:2px solid rgba(20,133,127,.5);animation:mdpRing 2.4s ease-out infinite}' +
    '.mdp-wrap{position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-end;justify-content:center;background:rgba(10,24,23,.55);backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px);animation:mdpFade .25s ease both}' +
    '@media(min-width:720px){.mdp-wrap{align-items:center}}' +
    '.mdp-gate{background:linear-gradient(160deg,#0B4C52,#0D5C63 45%,#14857F);backdrop-filter:none;-webkit-backdrop-filter:none;align-items:center;padding:12px;overflow:hidden}' +
    '.mdp-gate .mdp{border-radius:28px;max-height:calc(100vh - 24px)}.mdp-gate .mdp-hero{border-radius:28px 28px 0 0}.mdp-gate .mdp-x{display:none}' +
    '.mdp-bg{position:absolute;inset:0;pointer-events:none;overflow:hidden}' +
    '.mdp-bg span{position:absolute;bottom:-60px;font-size:26px;opacity:.0;animation:mdpRise linear infinite}' +
    '.mdp{position:relative;width:100%;max-width:440px;max-height:92vh;overflow:auto;background:#FBFAF6;border-radius:28px 28px 0 0;font-family:Nunito,system-ui,sans-serif;color:#10201F;animation:mdpUp .45s cubic-bezier(.2,1.2,.4,1) both;padding-bottom:env(safe-area-inset-bottom);box-shadow:0 30px 80px rgba(0,0,0,.35)}' +
    '@media(min-width:720px){.mdp{border-radius:28px}}' +
    '.mdp-hero{position:relative;overflow:hidden;padding:24px 22px 22px;min-height:210px;background:linear-gradient(160deg,#0D5C63 0%,#14857F 60%,#1FA463 100%);background-size:160% 160%;animation:mdpGrad 8s ease-in-out infinite;color:#fff;border-radius:28px 28px 0 0}' +
    '.mdp-hero h3{position:relative;margin:10px 0 6px;font-size:25px;font-weight:900;line-height:1.15;letter-spacing:-.4px;max-width:62%}' +
    '.mdp-hero p{position:relative;margin:0;opacity:.92;font-size:14.5px;line-height:1.45;max-width:60%}' +
    '.mdp-hero.sm h3,.mdp-hero.sm p{max-width:none}.mdp-hero.sm{min-height:0}' +
    '.mdp-x{position:absolute;top:12px;right:12px;width:36px;height:36px;border-radius:50%;border:0;background:rgba(255,255,255,.18);color:#fff;font-size:20px;cursor:pointer;z-index:3}' +
    '.mdp-phone{position:absolute;right:14px;top:22px;width:118px;height:206px;border-radius:24px;background:#10201F;border:4px solid rgba(255,255,255,.28);transform:rotate(8deg);animation:mdpFloat 5s ease-in-out infinite;box-shadow:0 18px 40px rgba(0,0,0,.3);overflow:hidden}' +
    '.mdp-scr{position:absolute;inset:6px;border-radius:17px;background:#F5F3EE;overflow:hidden}' +
    '.mdp-scr i{position:absolute;left:8px;right:8px;height:9px;border-radius:5px;background:#E2DED4}' +
    '.mdp-scr i:nth-child(1){top:30px;right:40px;background:#0D5C63}.mdp-scr i:nth-child(2){top:48px}.mdp-scr i:nth-child(3){top:62px;right:30px}' +
    '.mdp-scr em{position:absolute;left:8px;width:42px;height:34px;border-radius:9px;animation:mdpPop .5s cubic-bezier(.2,1.4,.4,1) both}' +
    '.mdp-scr em:nth-of-type(1){top:84px;background:#FBE3E1}.mdp-scr em:nth-of-type(2){top:84px;left:56px;background:#FFF1D6}.mdp-scr em:nth-of-type(3){top:124px;background:#E4F0F1}.mdp-scr em:nth-of-type(4){top:124px;left:56px;background:#EFE8FB}' +
    '.mdp-toast{position:absolute;left:5px;right:5px;top:-60px;background:#fff;color:#10201F;border-radius:11px;padding:5px 6px;font-size:8.5px;font-weight:800;line-height:1.25;box-shadow:0 6px 14px rgba(0,0,0,.25);transition:top .55s cubic-bezier(.2,1.4,.4,1);z-index:2}' +
    '.mdp-toast.on{top:8px}.mdp-toast span{display:block;font-weight:600;color:#5B6B6A}' +
    '.mdp-badge{position:relative;display:inline-flex;align-items:center;gap:6px;padding:6px 11px;border-radius:999px;background:rgba(255,255,255,.16);font-weight:800;font-size:12.5px}' +
    '.mdp-live{display:inline-block;width:8px;height:8px;border-radius:50%;background:#7CE0B0;box-shadow:0 0 0 0 rgba(124,224,176,.8);animation:mdpLive 1.6s infinite}' +
    '.mdp-feat{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:16px 18px 6px}' +
    '.mdp-feat div{position:relative;overflow:hidden;background:#fff;border:1px solid #ECE8DF;border-radius:16px;padding:10px 11px;font-size:13px;font-weight:700;line-height:1.3;animation:mdpPop .5s cubic-bezier(.2,1.4,.4,1) both;transition:transform .15s}' +
    '.mdp-feat div:active{transform:scale(.96)}' +
    '.mdp-feat div:after{content:"";position:absolute;top:0;left:-60%;width:40%;height:100%;background:linear-gradient(90deg,transparent,rgba(255,255,255,.8),transparent);animation:mdpGlint 5s ease-in-out infinite}' +
    '.mdp-feat span{display:block;font-size:20px;margin-bottom:3px}' +
    '.mdp-body{padding:12px 18px 20px}' +
    '.mdp-q{font-weight:900;font-size:16px;margin:4px 2px 10px}' +
    '.mdp-pick{display:grid;grid-template-columns:1fr 1fr;gap:10px}' +
    '.mdp-btn{display:flex;align-items:center;justify-content:center;gap:9px;min-height:56px;padding:12px 14px;border-radius:18px;border:0;cursor:pointer;font:900 16px/1.1 Nunito,system-ui,sans-serif;text-decoration:none;transition:transform .12s}' +
    '.mdp-btn:active{transform:scale(.97)}.mdp-btn[disabled]{opacity:.6}' +
    '.mdp-ios{background:#10201F;color:#fff}.mdp-and{background:#1FA463;color:#fff}.mdp-main{background:#0D5C63;color:#fff;width:100%}.mdp-gold{background:#FFC83D;color:#10201F;width:100%;box-shadow:0 8px 22px rgba(255,200,61,.45);animation:mdpPulse 2.2s ease-in-out infinite}.mdp-ghost{background:#EEF2F1;color:#10201F;width:100%;margin-top:8px}' +
    '.mdp-btn svg{width:22px;height:22px;fill:currentColor}' +
    '.mdp-rec{outline:3px solid #FFC83D;outline-offset:2px}' +
    '.mdp-note{margin:10px 2px 0;color:#5B6B6A;font-size:12.5px;line-height:1.45;text-align:center}' +
    '.mdp-prog{height:10px;border-radius:99px;background:#E3EAE8;overflow:hidden;margin:4px 0 14px}' +
    '.mdp-prog i{display:block;height:100%;width:0;border-radius:99px;background:linear-gradient(90deg,#14857F,#1FA463,#FFC83D);background-size:200% 100%;transition:width .6s ease;animation:mdpShine 2s linear infinite}' +
    '.mdp-steps{display:flex;flex-direction:column;gap:10px}' +
    '.mdp-step{display:flex;gap:12px;align-items:flex-start;background:#fff;border:1.5px solid #ECE8DF;border-radius:18px;padding:12px;transition:all .3s}' +
    '.mdp-step.on{border-color:#14857F;box-shadow:0 6px 18px rgba(13,92,99,.12)}.mdp-step.ok{opacity:.7}' +
    '.mdp-n{flex:none;display:grid;place-items:center;width:32px;height:32px;border-radius:50%;background:#EEF2F1;font-weight:900}' +
    '.mdp-step.on .mdp-n{background:#0D5C63;color:#fff}.mdp-step.ok .mdp-n{background:#1FA463;color:#fff}' +
    '.mdp-step h4{margin:2px 0 3px;font-size:15.5px;font-weight:900}.mdp-step p{margin:0 0 8px;font-size:13px;color:#5B6B6A;line-height:1.4}' +
    '.mdp-step .mdp-btn{min-height:48px;font-size:15px;border-radius:14px;width:100%}' +
    '.mdp-in{width:100%;height:50px;border:2px solid #E3DED3;border-radius:14px;padding:0 13px;font:700 16px Nunito,system-ui,sans-serif;background:#FAFAF7;outline:none;margin-bottom:8px;color:#10201F}' +
    '.mdp-in:focus{border-color:#14857F;background:#fff}' +
    '.mdp-err{color:#C8372D;font-size:13px;font-weight:800;margin:-2px 0 8px}' +
    '.mdp-wait{display:flex;gap:12px;align-items:center;background:#FFF7E6;border:2px solid #FFC83D;border-radius:16px;padding:12px;margin:2px 0 10px}' +
    '.mdp-glass{flex:none;font-size:30px;animation:mdpFlip 2.4s ease-in-out infinite}' +
    '.mdp-wait b{display:block;font-size:14.5px}.mdp-wait span{font-size:12.5px;color:#6B5A2E;line-height:1.4}' +
    '.mdp-conf{position:absolute;top:-10px;width:8px;height:14px;border-radius:2px;animation:mdpConf 1.6s ease-in forwards;z-index:5}' +
    '@keyframes mdpIn{from{opacity:0;transform:translateY(30px) scale(.8)}}@keyframes mdpFade{from{opacity:0}}' +
    '@keyframes mdpUp{from{transform:translateY(60px);opacity:0}}@keyframes mdpPop{from{transform:scale(.6);opacity:0}}' +
    '@keyframes mdpBob{50%{transform:translateY(-3px) rotate(-8deg)}}@keyframes mdpRing{0%{transform:scale(1);opacity:.8}100%{transform:scale(1.25);opacity:0}}' +
    '@keyframes mdpFloat{50%{transform:rotate(4deg) translateY(-8px)}}@keyframes mdpGrad{50%{background-position:100% 100%}}' +
    '@keyframes mdpShine{to{background-position:-200% 0}}@keyframes mdpConf{to{transform:translateY(480px) rotate(540deg);opacity:0}}' +
    '@keyframes mdpRise{0%{transform:translateY(0) rotate(0);opacity:0}10%{opacity:.35}90%{opacity:.25}100%{transform:translateY(-110vh) rotate(40deg);opacity:0}}' +
    '@keyframes mdpLive{70%{box-shadow:0 0 0 7px rgba(124,224,176,0)}100%{box-shadow:0 0 0 0 rgba(124,224,176,0)}}' +
    '@keyframes mdpGlint{0%,70%{left:-60%}100%{left:130%}}@keyframes mdpPulse{50%{transform:scale(1.03)}}' +
    '@keyframes mdpFlip{0%,40%{transform:rotate(0)}50%,90%{transform:rotate(180deg)}100%{transform:rotate(360deg)}}' +
    '@media (prefers-reduced-motion:reduce){.mdp-wrap *{animation:none!important}}';

  var APPLE = '<svg viewBox="0 0 24 24"><path d="M16.4 12.6c0-2.5 2-3.7 2.1-3.8-1.2-1.7-3-1.9-3.6-2-1.5-.2-3 .9-3.8.9-.8 0-2-.9-3.3-.9-1.7 0-3.3 1-4.2 2.5-1.8 3.1-.5 7.7 1.3 10.2.9 1.2 1.9 2.6 3.2 2.6 1.3-.1 1.8-.8 3.3-.8 1.6 0 2 .8 3.3.8 1.4 0 2.3-1.3 3.1-2.5 1-1.4 1.4-2.8 1.4-2.9-.1 0-2.8-1.1-2.8-4.1zM13.9 5.1c.7-.9 1.2-2 1-3.1-1 0-2.2.7-2.9 1.5-.6.7-1.2 1.9-1 3 1.1.1 2.2-.6 2.9-1.4z"/></svg>';
  var DROID = '<svg viewBox="0 0 24 24"><path d="M17.5 9.3l1.7-2.9c.1-.2 0-.4-.2-.5s-.4 0-.5.2l-1.7 3A10.6 10.6 0 0 0 12 8.2c-1.7 0-3.3.3-4.8.9l-1.7-3c-.1-.2-.3-.3-.5-.2s-.3.3-.2.5l1.7 2.9C3.6 10.8 1.8 13.5 1.5 16.7h21c-.3-3.2-2.1-5.9-5-7.4zM7 14.1a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8zm10 0a.9.9 0 1 1 0-1.8.9.9 0 0 1 0 1.8z"/></svg>';

  function el(h) { var d = document.createElement('div'); d.innerHTML = h.trim(); return d.firstChild; }
  function esc(s) { return String(s || '').replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function track(ev) { try { if (window.gtag) gtag('event', ev); } catch (e) {} }
  // Statistika: hər cihazdan hər hadisə yalnız 1 dəfə göndərilir (server də IP ilə təkrarı süzür)
  function stat(ev) {
    try {
      st.sent = st.sent || {}; if (st.sent[ev] || st.bypass) return;
      st.sent[ev] = 1; save();
      var b = 'e=' + encodeURIComponent(ev);
      if (navigator.sendBeacon) navigator.sendBeacon('/app-stat.php', new Blob([b], { type: 'application/x-www-form-urlencoded' }));
      else fetch('/app-stat.php', { method: 'POST', body: b, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, keepalive: true });
    } catch (e) {}
  }

  var wrap = null, toastTimer = null;
  function close() { if (wrap) { wrap.remove(); wrap = null; } clearInterval(toastTimer); document.documentElement.style.overflow = ''; }

  // canlı telefon: bildirişlər növbə ilə düşür
  var NOTES = [['💧 Su gəldi', 'MİDA 2 · qonşular təsdiqlədi'], ['💬 Leyla yazdı', 'Kimdə su var?'], ['🛵 Sifariş yoldadır', 'Market · 15 dəq'], ['🎉 Sabah bayram', 'Həyətdə, 16:00'], ['📣 Vacib elan', 'Lift təmiri 10:00']];
  function phone() {
    return '<div class="mdp-phone"><div class="mdp-scr"><div class="mdp-toast"></div><i></i><i></i><i></i><em></em><em style="animation-delay:.15s"></em><em style="animation-delay:.3s"></em><em style="animation-delay:.45s"></em></div></div>';
  }
  function runToasts() {
    clearInterval(toastTimer);
    var k = 0;
    function next() {
      var t = wrap && wrap.querySelector('.mdp-toast');
      if (!t) return clearInterval(toastTimer);
      t.classList.remove('on');
      setTimeout(function () { t.innerHTML = NOTES[k][0] + '<span>' + NOTES[k][1] + '</span>'; t.classList.add('on'); k = (k + 1) % NOTES.length; }, 350);
    }
    next(); toastTimer = setInterval(next, 2600);
  }
  // fonda üzən simvollar
  function bubbles() {
    var e = ['💧', '⚡', '💬', '🏠', '🛍', '🎉', '🐾', '🔑'], h = '';
    for (var i = 0; i < 14; i++) h += '<span style="left:' + (Math.random() * 100).toFixed(1) + '%;animation-duration:' + (9 + Math.random() * 9).toFixed(1) + 's;animation-delay:-' + (Math.random() * 12).toFixed(1) + 's;font-size:' + (18 + Math.random() * 16).toFixed(0) + 'px">' + e[i % e.length] + '</span>';
    return '<div class="mdp-bg">' + h + '</div>';
  }

  function hero() {
    return '<div class="mdp-hero"><button class="mdp-x" aria-label="Bağla">×</button>' + phone() +
      '<span class="mdp-badge"><i class="mdp-live"></i> Canlı · qonşular artıq burada</span>' +
      '<h3>Binanızın bütün həyatı bir tətbiqdə</h3>' +
      '<p>Su-işıq xəbərləri, icma söhbəti, ustalar, endirimlər — hamısı cibinizdə.</p></div>';
  }
  function feats() {
    var f = [['💧', 'Su, işıq, qaz gələndə dərhal xəbər'], ['💬', 'İcma söhbəti — bütün qonşular'], ['🛠', 'Etibarlı usta və mütəxəssislər'], ['🛍', 'Partnyor endirimi və çatdırılma'], ['🏠', 'Alqı-satqı, kirayə elanları'], ['🎉', 'Tədbirlər və balaca sakinlər']];
    return '<div class="mdp-feat">' + f.map(function (x, i) { return '<div style="animation-delay:' + (0.07 * i + 0.15) + 's"><span>' + x[0] + '</span>' + x[1] + '</div>'; }).join('') + '</div>';
  }

  function pickView() {
    return hero() + feats() + '<div class="mdp-body"><div class="mdp-q">Telefonunuz hansıdır?</div><div class="mdp-pick">' +
      '<a class="mdp-btn mdp-ios' + (isIOS ? ' mdp-rec' : '') + '" href="' + IOS + '" target="_blank" rel="noopener" data-ev="ios">' + APPLE + 'iPhone</a>' +
      '<button class="mdp-btn mdp-and' + (isAnd ? ' mdp-rec' : '') + '" data-go="android" data-ev="android">' + DROID + 'Android</button></div>' +
      '<p class="mdp-note">Pulsuzdur. Qeydiyyat telefon nömrəsi ilə — bir dəqiqə çəkir.</p></div>';
  }

  function ago(t) {
    var m = Math.round((Date.now() - (t || Date.now())) / 60000);
    return m < 1 ? 'indicə' : m < 60 ? m + ' dəq əvvəl' : Math.floor(m / 60) + ' saat əvvəl';
  }

  // Android: 1) Gmail göndər  2) gözlə  3) «Tester ol və yüklə»
  function closedView() {
    return '<div class="mdp-hero sm" style="padding-bottom:18px"><button class="mdp-x" aria-label="Bağla">×</button><span class="mdp-badge">' + DROID.replace('<svg', '<svg style="width:15px;height:15px;fill:#fff"') + ' Android</span>' +
      '<h3>Tezliklə Play Store-da</h3><p>Android test qeydiyyatı hazırda bağlıdır. Tətbiq tezliklə Google Play-də hamıya açılacaq.</p></div>' +
      '<div class="mdp-body"><div class="mdp-wait"><div class="mdp-glass">⏳</div><div><b>Artıq qeydiyyatdan keçmisinizsə</b><span>aşağıdakı düymə ilə yükləyə bilərsiniz.</span></div></div>' +
      '<a class="mdp-btn mdp-gold" href="' + OPTIN + '" target="_blank" rel="noopener">🧪 Tester ol və yüklə</a>' +
      '<button class="mdp-btn mdp-ghost" data-go="pick">← Geri</button></div>';
  }

  function androidView() {
    if (!signupOpen && !st.astep) return closedView();
    var s = st.astep || 0, pct = [8, 55, 100][Math.min(s, 2)];
    function step(n, t, d, inner) {
      var cls = s > n ? 'ok' : s === n ? 'on' : '';
      return '<div class="mdp-step ' + cls + '"><div class="mdp-n">' + (s > n ? '✓' : n + 1) + '</div><div style="flex:1"><h4>' + t + '</h4><p>' + d + '</p>' + (s === n ? inner : '') + '</div></div>';
    }
    return '<div class="mdp-hero sm" style="padding-bottom:18px"><button class="mdp-x" aria-label="Bağla">×</button><span class="mdp-badge">' + DROID.replace('<svg', '<svg style="width:15px;height:15px;fill:#fff"') + ' Android</span>' +
      '<h3>2 addımda yükləyin</h3><p>Android versiyası hələ Google Play-də test mərhələsindədir, axtarışda çıxmır. Gmail-inizi göndərin — sizi siyahıya əlavə edək.</p></div>' +
      '<div class="mdp-body"><div class="mdp-prog"><i style="width:' + pct + '%"></i></div><div class="mdp-steps">' +
      step(0, 'Gmail ünvanınızı göndərin', 'Play Store-a <b>hansı Gmail</b> ilə girmisinizsə, həmin ünvanı yazın.',
        '<form id="mdp-f"><input class="mdp-in" id="mdp-email" type="email" inputmode="email" autocapitalize="none" autocorrect="off" placeholder="adiniz@gmail.com" required>' +
        '<input class="mdp-in" id="mdp-phone" type="tel" inputmode="tel" placeholder="Telefon (WhatsApp): 050 123 45 67" required>' +
        '<input class="mdp-in" id="mdp-name" type="text" placeholder="Adınız, binanız (istəyə bağlı)"><div class="mdp-err" id="mdp-err"></div>' +
        '<button class="mdp-btn mdp-main" id="mdp-send" type="submit">📩 Göndər</button></form>') +
      step(1, 'Gözləyin, sonra «Tester ol» və yükləyin', 'Admin sizi əlavə edir, Google-un tanıması <b>bir neçə saat</b> çəkə bilər.',
        '<div class="mdp-wait"><div class="mdp-glass">⏳</div><div><b>' + esc(st.email || '') + ' göndərildi · ' + ago(st.sentAt) + '</b><span>Dərhal açılmasa narahat olmayın — bir az sonra yenidən bu səhifəyə girib düyməni basın.</span></div></div>' +
        '<a class="mdp-btn mdp-gold" href="' + OPTIN + '" target="_blank" rel="noopener" data-anext="2" data-ev="and_optin">🧪 Tester ol və yüklə</a>' +
        '<p class="mdp-note" style="text-align:left">Açılan səhifədə əvvəl <b>«Tester ol / Become a tester»</b>, sonra <b>«Google Play-də yüklə»</b> basın.</p>' +
        '<button class="mdp-btn mdp-ghost" data-areset="1" style="min-height:40px;font-size:13.5px">Başqa Gmail göndər</button>') +
      '</div>' + (s >= 2 ? '<p class="mdp-note" style="font-size:14px;color:#0D5C63;font-weight:800">🎉 Təbriklər! Tətbiqi açın və telefon nömrənizlə daxil olun.<br><span style="font-weight:600;color:#5B6B6A">Play Store «tapılmadı» yazırsa — bir neçə saat sonra yenidən yoxlayın.</span></p><a class="mdp-btn mdp-gold" style="margin-top:8px" href="' + OPTIN + '" target="_blank" rel="noopener">Yenidən aç</a>' : '') +
      '<button class="mdp-btn mdp-ghost" data-go="pick">← Geri</button>' +
      '<p class="mdp-note">Play Store-da eyni Gmail hesabı seçilməlidir. Tətbiqi yükləyəndən sonra silməyin — test bitəndə hamıya açılacaq 🙏</p></div>';
  }

  function bindForm() {
    var f = document.getElementById('mdp-f');
    if (!f) return;
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = document.getElementById('mdp-email').value.trim().toLowerCase();
      var nm = document.getElementById('mdp-name').value.trim();
      var ph = document.getElementById('mdp-phone').value.replace(/\D/g, '');
      var er = document.getElementById('mdp-err'), b = document.getElementById('mdp-send');
      if (!/^[a-z0-9._%+-]+@(gmail|googlemail)\.com$/.test(em)) { er.textContent = 'Yalnız Gmail ünvanı yazın (məs.: adiniz@gmail.com)'; return; }
      if (ph.length < 9) { er.textContent = 'Telefon nömrənizi yazın (məs.: 050 123 45 67) — lazım olsa sizinlə əlaqə saxlayaq'; return; }
      er.textContent = ''; b.disabled = true; b.textContent = 'Göndərilir…';
      fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PKEY, Authorization: 'Bearer ' + PKEY }, body: JSON.stringify({ p_email: em, p_name: nm || null, p_phone: ph }) })
        .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error((j && j.message) || 'Xəta'); return j; }); })
        .then(function () {
          st.astep = 1; st.email = em; st.sentAt = Date.now(); save(); stat('and_email'); track('app_promo_and_email');
          render('android'); confetti(wrap.querySelector('.mdp'));
        })
        .catch(function (x) { er.textContent = 'Göndərilmədi: ' + x.message; b.disabled = false; b.textContent = '📩 Göndər'; });
    });
  }

  function confetti(box) {
    var c = ['#FFC83D', '#1FA463', '#14857F', '#E8963F', '#2F6FED'];
    for (var i = 0; i < 30; i++) {
      var p = document.createElement('i'); p.className = 'mdp-conf';
      p.style.left = Math.random() * 100 + '%'; p.style.background = c[i % 5]; p.style.animationDelay = Math.random() * 0.4 + 's';
      box.appendChild(p); setTimeout(function (x) { return function () { x.remove(); }; }(p), 2200);
    }
  }

  function render(view) {
    var box = wrap.querySelector('.mdp');
    box.innerHTML = view === 'android' ? androidView() : pickView();
    if (view === 'android') bindForm(); else runToasts();
    box.scrollTop = 0;
  }

  function open(view) {
    if (wrap) return;
    document.documentElement.style.overflow = 'hidden';
    wrap = el('<div class="mdp-wrap' + (GATE ? ' mdp-gate' : '') + '" role="dialog" aria-modal="true" aria-label="MİDA tətbiqini yüklə">' + (GATE ? bubbles() : '') + '<div class="mdp"></div></div>');
    document.body.appendChild(wrap);
    render(view || (st.astep ? 'android' : 'pick'));
    stat('view');
    wrap.addEventListener('click', function (e) {
      var t = e.target;
      if (!GATE && (t === wrap || (t.closest && t.closest('.mdp-x')))) { st.closedAt = Date.now(); save(); close(); return; }
      var a = t.closest ? t.closest('[data-go],[data-anext],[data-ev],[data-areset]') : null;
      if (!a) return;
      if (a.getAttribute('data-ev')) { track('app_promo_' + a.getAttribute('data-ev')); stat(a.getAttribute('data-ev')); }
      if (a.getAttribute('data-go')) { render(a.getAttribute('data-go')); return; }
      if (a.getAttribute('data-areset')) { st.astep = 0; save(); render('android'); return; }
      var n = a.getAttribute('data-anext');
      if (n) { st.astep = Math.max(st.astep || 0, +n); save(); setTimeout(function () { if (wrap) { render('android'); confetti(wrap.querySelector('.mdp')); } }, 500); }
      if (a.classList.contains('mdp-ios')) { st.done = 'ios'; save(); }
    });
  }

  function fab() {
    if (document.querySelector('.mdp-fab')) return;
    var b = el('<button class="mdp-fab" aria-label="Tətbiqi yüklə"><b>📲</b>Tətbiqi yüklə</button>');
    b.addEventListener('click', function () { track('app_promo_fab'); open(); });
    document.body.appendChild(b);
  }

  function init() {
    var s = document.createElement('style'); s.textContent = css; document.head.appendChild(s);
    window.MidaApp = { open: open, close: close };
    // admin açarı: qeydiyyat bağlıdırsa Android-də forma göstərilmir
    try {
      fetch(OPEN_API, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: PKEY, Authorization: 'Bearer ' + PKEY }, body: '{}' })
        .then(function (r) { return r.ok ? r.json() : true; }).then(function (v) { signupOpen = v !== false; }).catch(function () {});
    } catch (e) {}
    if (/^\/(admin|k)(\/|$)/.test(location.pathname)) return;
    if (/[?&]sayt=1\b/.test(location.search)) { st.bypass = true; save(); }
    if (/[?&]sayt=0\b/.test(location.search)) { delete st.bypass; save(); }
    if (GATE && !st.bypass) { open(); return; }
    if (/[?&]app=1\b/.test(location.search) || document.body.hasAttribute('data-app-page')) { open(); return; }
    fab();
    // ilk dəfə gələnə 2.5 san sonra özü göstər; bağlayıbsa 5 gün narahat etmə
    var quiet = st.closedAt && Date.now() - st.closedAt < 5 * 864e5;
    if (!quiet && !st.done) setTimeout(function () { if (!wrap) open(); }, 2500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
