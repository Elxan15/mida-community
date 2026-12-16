// Codemagic: expo prebuild-dən sonra android/app/build.gradle-a release imza konfiqurasiyası əlavə edir.
// Açarı Codemagic özü verir: CM_KEYSTORE_PATH, CM_KEYSTORE_PASSWORD, CM_KEY_ALIAS, CM_KEY_PASSWORD.
import { readFileSync, writeFileSync } from 'node:fs';
const f = 'android/app/build.gradle';
let s = readFileSync(f, 'utf8');
if (!s.includes('CM_KEYSTORE_PATH')) {
  s = s.replace(/signingConfigs\s*\{/, `signingConfigs {
        release {
            if (System.getenv("CM_KEYSTORE_PATH") != null) {
                storeFile file(System.getenv("CM_KEYSTORE_PATH"))
                storePassword System.getenv("CM_KEYSTORE_PASSWORD")
                keyAlias System.getenv("CM_KEY_ALIAS")
                keyPassword System.getenv("CM_KEY_PASSWORD") ?: System.getenv("CM_KEYSTORE_PASSWORD")
            }
        }`);
  // release buildType debug imzası əvəzinə release imzası ilə
  s = s.replace(/(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/, '$1signingConfig signingConfigs.release');
  writeFileSync(f, s);
}
console.log(s.includes('signingConfig signingConfigs.release') ? '✅ release imzası qoşuldu' : '❌ build.gradle dəyişmədi'); 
if (!s.includes('signingConfig signingConfigs.release')) process.exit(1);
