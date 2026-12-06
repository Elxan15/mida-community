// iOS ana ekran widgeti (WidgetKit) — əlavə paket olmadan: Xcode-a "MidaWidget" extension hədəfi əlavə edir.
// Bina widgetin öz ayarlarından seçilir (App Intents, iOS 17+), App Group lazım deyil.
const fs = require('fs');
const path = require('path');

const TARGET = 'MidaWidget';
const SRC = path.join(__dirname, 'ios-widget');
const FILES = ['MidaWidget.swift', 'MidaLive.swift'];
const TEAM = 'AHNNNYKC83';

/** Xcode layihəsinə extension hədəfini əlavə edir (test üçün ayrıca ixrac olunur) */
function addWidgetTarget(proj, { bundleId, version, buildNumber }) {
  if (proj.pbxTargetByName(TARGET)) return proj;
  // fayllar üçün qrup
  const group = proj.addPbxGroup([...FILES, 'Info.plist'], TARGET, TARGET);
  const mainGroup = proj.getFirstProject().firstProject.mainGroup;
  proj.addToPbxGroup(group.uuid, mainGroup);

  const target = proj.addTarget(TARGET, 'app_extension', TARGET, bundleId);
  proj.addBuildPhase(FILES, 'PBXSourcesBuildPhase', 'Sources', target.uuid);
  proj.addBuildPhase([], 'PBXResourcesBuildPhase', 'Resources', target.uuid);
  proj.addBuildPhase([], 'PBXFrameworksBuildPhase', 'Frameworks', target.uuid);

  // "Copy Files" fazasını düzgün "Embed App Extensions" et (dstSubfolderSpec 13 = PlugIns)
  const copy = proj.hash.project.objects.PBXCopyFilesBuildPhase || {};
  for (const k of Object.keys(copy)) {
    const ph = copy[k];
    if (typeof ph !== 'object' || !ph.files) continue;
    if (ph.files.some((f) => String(f.comment || '').includes(TARGET))) {
      ph.name = '"Embed App Extensions"';
      ph.dstSubfolderSpec = 13;
      ph.dstPath = '""';
    }
  }

  // əsas tətbiq widgeti qursun və içinə yerləşdirsin
  const objs = proj.hash.project.objects;
  objs.PBXTargetDependency = objs.PBXTargetDependency || {};
  objs.PBXContainerItemProxy = objs.PBXContainerItemProxy || {};
  proj.addTargetDependency(proj.getFirstTarget().uuid, [target.uuid]);

  // xcode kitabxanası bəzən "undefined" dəyərlər yazır — təmizlə
  for (const sec of ['PBXFileReference', 'PBXBuildFile']) {
    const o = objs[sec] || {};
    for (const k of Object.keys(o)) {
      if (typeof o[k] !== 'object') continue;
      for (const kk of Object.keys(o[k])) if (o[k][kk] === undefined || o[k][kk] === 'undefined') delete o[k][kk];
    }
  }
  // Info.plist resurs kimi kopyalanmasın
  const bf = objs.PBXBuildFile || {};
  for (const k of Object.keys(bf)) {
    if (typeof bf[k] === 'string' && bf[k] === 'Info.plist in Resources') {
      delete bf[k];
      delete bf[k.replace(/_comment$/, '')];
    }
  }

  const cfgList = proj.pbxXCConfigurationList()[target.pbxNativeTarget.buildConfigurationList];
  const all = proj.pbxXCBuildConfigurationSection();
  for (const ref of cfgList.buildConfigurations) {
    const bs = all[ref.value].buildSettings;
    Object.assign(bs, {
      INFOPLIST_FILE: `${TARGET}/Info.plist`,
      PRODUCT_BUNDLE_IDENTIFIER: bundleId,
      PRODUCT_NAME: '"$(TARGET_NAME)"',
      SWIFT_VERSION: '5.0',
      IPHONEOS_DEPLOYMENT_TARGET: '17.0',
      TARGETED_DEVICE_FAMILY: '"1,2"',
      SDKROOT: 'iphoneos',
      DEVELOPMENT_TEAM: TEAM,
      CODE_SIGN_STYLE: 'Manual',
      MARKETING_VERSION: version,
      CURRENT_PROJECT_VERSION: buildNumber,
      GENERATE_INFOPLIST_FILE: 'NO',
      SKIP_INSTALL: 'YES',
      CLANG_ENABLE_MODULES: 'YES',
      SWIFT_EMIT_LOC_STRINGS: 'YES',
      ASSETCATALOG_COMPILER_GLOBAL_ACCENT_COLOR_NAME: 'AccentColor',
      LD_RUNPATH_SEARCH_PATHS: '"$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks"',
    });
    delete bs.GCC_PREPROCESSOR_DEFINITIONS;
  }
  return proj;
}

function withIosWidget(config) {
  const { withXcodeProject, withDangerousMod } = require('expo/config-plugins');
  const bundleId = `${config.ios.bundleIdentifier}.widget`;
  config = withDangerousMod(config, [
    'ios',
    async (c) => {
      const dir = path.join(c.modRequest.platformProjectRoot, TARGET);
      fs.mkdirSync(dir, { recursive: true });
      for (const f of [...FILES, 'Info.plist']) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
      return c;
    },
  ]);
  config = withXcodeProject(config, (c) => {
    addWidgetTarget(c.modResults, { bundleId, version: c.version || '1.0.0', buildNumber: (c.ios && c.ios.buildNumber) || '1' });
    return c;
  });
  return config;
}

module.exports = withIosWidget;
module.exports.addWidgetTarget = addWidgetTarget;
