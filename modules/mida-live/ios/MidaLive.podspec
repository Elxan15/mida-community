Pod::Spec.new do |s|
  s.name           = 'MidaLive'
  s.version        = '1.0.0'
  s.summary        = 'MIDA canlı sifariş (Live Activity)'
  s.description    = 'Kilid ekranında və Dynamic Island-da aktiv sifarişi göstərir'
  s.author         = 'MIDA'
  s.homepage       = 'https://midasakinleri.com'
  s.license        = { :type => 'MIT' }
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files = "**/*.{h,m,mm,swift}"
end
