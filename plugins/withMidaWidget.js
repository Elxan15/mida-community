// Android ana ekran vidjeti (AppWidget) — əlavə paket olmadan, öz native kodumuzla
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const SRC = path.join(__dirname, 'widget');

function withManifest(config) {
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.receiver = (app.receiver || []).filter((r) => r.$['android:name'] !== '.MidaWidget');
    app.receiver.push({
      $: { 'android:name': '.MidaWidget', 'android:exported': 'false', 'android:label': 'MİDA İcma' },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }, { $: { 'android:name': 'com.midacommunity.app.WIDGET_REFRESH' } }] }],
      'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': '@xml/mida_widget_info' } }],
    });
    return c;
  });
}

function withFiles(config) {
  return withDangerousMod(config, [
    'android',
    async (c) => {
      const main = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main');
      const pkg = (c.android && c.android.package) || 'com.midacommunity.app';
      const javaDir = path.join(main, 'java', ...pkg.split('.'));
      const put = (dir, name, from) => {
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(path.join(SRC, from || name), path.join(dir, name));
      };
      put(javaDir, 'MidaWidget.java');
      put(path.join(main, 'res', 'layout'), 'mida_widget.xml');
      put(path.join(main, 'res', 'xml'), 'mida_widget_info.xml');
      put(path.join(main, 'res', 'drawable'), 'mida_widget_bg.xml');
      put(path.join(main, 'res', 'drawable'), 'mida_widget_bg_alarm.xml');
      const vals = path.join(main, 'res', 'values');
      fs.mkdirSync(vals, { recursive: true });
      fs.writeFileSync(
        path.join(vals, 'mida_widget_strings.xml'),
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n  <string name="mida_widget_desc">Binanızda su, işıq, qaz vəziyyəti və vacib elanlar</string>\n</resources>\n',
      );
      return c;
    },
  ]);
}

module.exports = function withMidaWidget(config) {
  return withFiles(withManifest(config));
};
