// Android build bitəndən sonra AAB-ni avtomatik Google Play-ə göndərir:
// hər iki qapalı test trekinə (Alpha + "Sakinler - acik qrup") qoyur və yoxlamaya göndərir.
// Heç bir paket tələb etmir (yalnız Node 18+). Açar: EAS mühit dəyişəni GOOGLE_PLAY_KEY (fayl).
import { tmpdir } from 'node:os';
import { createSign } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';

const PKG = 'com.midacommunity.app';
// PLAY_STATUS: 'draft' (default) — yüklənir, amma yoxlamaya göndərilmir; Play Console-da özünüz «Yayınla» basırsınız. 'completed' — dərhal göndərilir.
const STATUS = process.env.PLAY_STATUS || 'draft';
const TRACKS = (process.env.PLAY_TRACKS || 'alpha|Sakinler - acik qrup').split('|').map((s) => s.trim()).filter(Boolean);
const BUILD_ID = process.env.BUILD_ID;
const API = `https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${PKG}`;
const UPLOAD = `https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/${PKG}`;

const die = (m) => { console.error('❌ ' + m); process.exit(1); };

function loadKey() {
  const v = process.env.GOOGLE_PLAY_KEY;
  if (!v) die('GOOGLE_PLAY_KEY yoxdur (Expo/Codemagic mühit dəyişəni)');
  const txt = existsSync(v) ? readFileSync(v, 'utf8') : v;
  const k = JSON.parse(txt);
  if (!k.client_email || !k.private_key) die('GOOGLE_PLAY_KEY düzgün service account JSON deyil');
  return k;
}

async function token(key) {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', typ: 'JWT' });
  const body = b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const sig = createSign('RSA-SHA256').update(`${head}.${body}`).sign(key.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${body}.${sig}` }),
  });
  const j = await r.json();
  if (!j.access_token) die('Google girişi alınmadı: ' + JSON.stringify(j));
  return j.access_token;
}

async function call(tk, method, url, body, raw) {
  const r = await fetch(url, {
    method,
    headers: { Authorization: `Bearer ${tk}`, ...(raw ? { 'Content-Type': 'application/octet-stream' } : body ? { 'Content-Type': 'application/json' } : {}) },
    body: raw ? body : body ? JSON.stringify(body) : undefined,
  });
  const t = await r.text();
  if (!r.ok) die(`${method} ${url.replace(API, '').replace(UPLOAD, '')} → ${r.status}: ${t}`);
  return t ? JSON.parse(t) : {};
}

async function aabUrl() {
  if (process.env.AAB_PATH) return null;   // Codemagic: fayl artıq diskdədir
  if (process.env.AAB_URL) return process.env.AAB_URL;
  if (!BUILD_ID) die('BUILD_ID yoxdur');
  // 1) Expo API (layihə qovluğu lazım deyil)
  if (process.env.EXPO_TOKEN) {
    const r = await fetch('https://api.expo.dev/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${process.env.EXPO_TOKEN}` },
      body: JSON.stringify({ query: 'query($id: ID!) { builds { byId(buildId: $id) { artifacts { applicationArchiveUrl buildUrl } } } }', variables: { id: BUILD_ID } }),
    }).then((x) => x.json()).catch(() => null);
    const a = r?.data?.builds?.byId?.artifacts;
    const u = a?.applicationArchiveUrl || a?.buildUrl;
    if (u) return u;
  }
  // 2) eas-cli — layihədən kənar qovluqda (app config/plugin oxumasın)
  const out = execSync(`npx --yes eas-cli@latest build:view ${BUILD_ID} --json`, { encoding: 'utf8', maxBuffer: 20 << 20, cwd: tmpdir() });
  const j = JSON.parse(out.slice(out.indexOf('{')));
  const u = j?.artifacts?.applicationArchiveUrl || j?.artifacts?.buildUrl;
  if (!u) die('AAB linki tapılmadı');
  return u;
}

function notes() {
  const f = new URL('../store/release-notes-az.txt', import.meta.url);
  const t = existsSync(f) ? readFileSync(f, 'utf8').trim() : 'Yeniliklər və düzəlişlər.';
  return [{ language: 'az-AZ', text: t.slice(0, 500) }];
}

const key = loadKey();
const url = await aabUrl();
console.log('⬇️  AAB yüklənir…');
const aab = url ? Buffer.from(await (await fetch(url)).arrayBuffer()) : readFileSync(process.env.AAB_PATH);
console.log(`   ${(aab.length / 1048576).toFixed(1)} MB`);

const tk = await token(key);
const edit = await call(tk, 'POST', `${API}/edits`, {});
console.log('⬆️  Google Play-ə yüklənir…');
const bundle = await call(tk, 'POST', `${UPLOAD}/edits/${edit.id}/bundles?uploadType=media`, aab, true);
const code = String(bundle.versionCode);
console.log('   versionCode', code);

const all = (await call(tk, 'GET', `${API}/edits/${edit.id}/tracks`)).tracks || [];
console.log('   treklər:', all.map((t) => t.track).join(', '));
for (const want of TRACKS) {
  const tr = all.find((t) => t.track === want) || all.find((t) => t.track.toLowerCase() === want.toLowerCase());
  if (!tr) { console.warn(`⚠️  trek tapılmadı: ${want}`); continue; }
  await call(tk, 'PUT', `${API}/edits/${edit.id}/tracks/${encodeURIComponent(tr.track)}`, {
    track: tr.track, releases: [{ versionCodes: [code], status: STATUS, releaseNotes: notes() }],
  });
  console.log(`✅ ${tr.track} ← ${code}`);
}
await call(tk, 'POST', `${API}/edits/${edit.id}:commit`);
console.log('🚀 Göndərildi — Google yoxlamasına düşdü.');
