// Android ana ekran widgetləri (AppWidget) — əlavə paket olmadan, öz native kodumuzla:
// sakin (bina vəziyyəti), xidmət göstərən (sifarişlər), əmlakçı (elanlar) + "ana ekrana əlavə et" pəncərəsi
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod, AndroidConfig } = require('expo/config-plugins');

const SRC = path.join(__dirname, 'widget');
const RECEIVERS = [
  { name: '.MidaWidget', info: '@xml/mida_widget_info', action: 'com.midacommunity.app.WIDGET_REFRESH', label: 'MİDA İcma' },
  { name: '.MidaProWidget', info: '@xml/mida_pro_widget_info', action: 'com.midacommunity.app.WIDGET_REFRESH_PRO', label: 'MİDA · Sifarişlər' },
  { name: '.MidaEstateWidget', info: '@xml/mida_estate_widget_info', action: 'com.midacommunity.app.WIDGET_REFRESH_ESTATE', label: 'MİDA · Elanlarım' },
];

function withManifest(config) {
  return withAndroidManifest(config, (c) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    const names = RECEIVERS.map((r) => r.name);
    app.receiver = (app.receiver || []).filter((r) => !names.includes(r.$['android:name']));
    for (const r of RECEIVERS) {
      app.receiver.push({
        $: { 'android:name': r.name, 'android:exported': 'false', 'android:label': r.label },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.appwidget.action.APPWIDGET_UPDATE' } }, { $: { 'android:name': r.action } }] }],
        'meta-data': [{ $: { 'android:name': 'android.appwidget.provider', 'android:resource': r.info } }],
      });
    }
    app.activity = (app.activity || []).filter((a) => a.$['android:name'] !== '.MidaPinActivity');
    app.activity.push({
      $: {
        'android:name': '.MidaPinActivity',
        'android:exported': 'true',
        'android:theme': '@android:style/Theme.Translucent.NoTitleBar',
        'android:excludeFromRecents': 'true',
        'android:noHistory': 'true',
      },
      'intent-filter': [
        {
          action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
          category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }, { $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
          data: [{ $: { 'android:scheme': 'midawidget', 'android:host': 'pin' } }],
        },
      ],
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
      const put = (dir, name) => {
        fs.mkdirSync(dir, { recursive: true });
        fs.copyFileSync(path.join(SRC, name), path.join(dir, name));
      };
      for (const f of ['MidaWidget.java', 'MidaRoleWidget.java', 'MidaProWidget.java', 'MidaEstateWidget.java', 'MidaPinActivity.java']) put(javaDir, f);
      for (const f of ['mida_widget.xml', 'mida_role_widget.xml']) put(path.join(main, 'res', 'layout'), f);
      for (const f of ['mida_widget_info.xml', 'mida_pro_widget_info.xml', 'mida_estate_widget_info.xml']) put(path.join(main, 'res', 'xml'), f);
      for (const f of ['mida_widget_bg.xml', 'mida_widget_bg_alarm.xml', 'mida_widget_bg_ok.xml', 'mida_widget_bg_pro.xml', 'mida_widget_bg_estate.xml'])
        put(path.join(main, 'res', 'drawable'), f);
      const vals = path.join(main, 'res', 'values');
      fs.mkdirSync(vals, { recursive: true });
      fs.writeFileSync(
        path.join(vals, 'mida_widget_strings.xml'),
        '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n' +
          '  <string name="mida_widget_desc">Binanızda problem varmı — su, işıq, qaz</string>\n' +
          '  <string name="mida_pro_widget_desc">Yeni sorğular, bugünkü iş, reytinq</string>\n' +
          '  <string name="mida_estate_widget_desc">Aktiv elanlar, limit, baxış, VIP</string>\n' +
          '</resources>\n',
      );
      return c;
    },
  ]);
}

module.exports = function withMidaWidget(config) {
  return withFiles(withManifest(config));
};
