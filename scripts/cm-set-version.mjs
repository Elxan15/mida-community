// Codemagic: build nömrəsini app.json-a yazır (prebuild-dən əvvəl). İstifadə: node scripts/cm-set-version.mjs ios 84 | android 75
import { readFileSync, writeFileSync } from 'node:fs';
const [platform, n] = process.argv.slice(2);
const a = JSON.parse(readFileSync('app.json', 'utf8'));
if (platform === 'ios') a.expo.ios = { ...a.expo.ios, buildNumber: String(n) };
else a.expo.android = { ...a.expo.android, versionCode: Number(n) };
writeFileSync('app.json', JSON.stringify(a, null, 2) + '\n');
console.log(platform, 'build nömrəsi →', n, '| versiya', a.expo.version);
