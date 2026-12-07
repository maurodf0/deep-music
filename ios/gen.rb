#!/usr/bin/env ruby
# Genera ios/DeepMusic.xcodeproj. Uso (da ios/): ruby gen.rb
# Prerequisiti: vendor/nm-ios (nodejs-mobile), Resources/{engine,web} (vedi build.sh).
require 'xcodeproj'
require 'fileutils'
root = File.expand_path('..', __dir__)
ver = File.read("#{root}/android/app/build.gradle.kts")[/versionName = "([^"]+)"/, 1]
Dir.chdir(File.expand_path(__dir__))
FileUtils.rm_rf('DeepMusic.xcodeproj')
proj = Xcodeproj::Project.new('DeepMusic.xcodeproj')
t = proj.new_target(:application, 'DeepMusic', :ios, '15.0')

src = proj.main_group.new_group('Sources', 'Sources')
shared = src.new_file('LiveShared.swift')
t.add_file_references([src.new_file('AppDelegate.swift'), src.new_file('LiveNowPlaying.swift'), shared])

# estensione dei widget: attività dal vivo (schermata di blocco e Dynamic Island)
live = proj.new_target(:app_extension, 'DeepLive', :ios, '16.1')
lg = proj.main_group.new_group('Live', 'Live')
live.add_file_references([lg.new_file('DeepLive.swift'), shared])
t.add_dependency(live)
plug = t.new_copy_files_build_phase('Embed App Extensions')
plug.symbol_dst_subfolder_spec = :plug_ins
pf = plug.add_file_reference(live.product_reference)
pf.settings = { 'ATTRIBUTES' => %w[RemoveHeadersOnCopy] }

%w[engine web].each do |d|
  r = proj.main_group.new_reference("Resources/#{d}")
  r.last_known_file_type = 'folder'
  t.resources_build_phase.add_file_reference(r)
end
assets = proj.main_group.new_reference('Assets.xcassets')
t.resources_build_phase.add_file_reference(assets)

fw = proj.frameworks_group.new_reference('vendor/nm-ios/NodeMobile.xcframework')
fw.last_known_file_type = 'wrapper.xcframework'
t.frameworks_build_phase.add_file_reference(fw)
embed = t.new_copy_files_build_phase('Embed Frameworks')
embed.symbol_dst_subfolder_spec = :frameworks
bf = embed.add_file_reference(fw)
bf.settings = { 'ATTRIBUTES' => %w[CodeSignOnCopy RemoveHeadersOnCopy] }

File.write('Info.plist', <<~PLIST)
  <?xml version="1.0" encoding="UTF-8"?>
  <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
  <plist version="1.0"><dict>
    <key>CFBundleDevelopmentRegion</key><string>it</string>
    <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
    <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
    <key>CFBundleName</key><string>Deep Music</string>
    <key>CFBundleDisplayName</key><string>Deep Music</string>
    <key>CFBundlePackageType</key><string>APPL</string>
    <key>CFBundleShortVersionString</key><string>#{ver}</string>
    <key>CFBundleVersion</key><string>#{ver}</string>
    <key>LSRequiresIPhoneOS</key><true/>
    <key>UILaunchScreen</key><dict><key>UIColorName</key><string></string></dict>
    <key>UIRequiredDeviceCapabilities</key><array><string>arm64</string></array>
    <key>UISupportedInterfaceOrientations</key><array><string>UIInterfaceOrientationPortrait</string></array>
    <key>UIBackgroundModes</key><array><string>audio</string></array>
    <key>NSSupportsLiveActivities</key><true/>
    <key>UIStatusBarStyle</key><string>UIStatusBarStyleLightContent</string>
    <key>UIViewControllerBasedStatusBarAppearance</key><true/>
    <key>NSAppTransportSecurity</key><dict>
      <key>NSAllowsLocalNetworking</key><true/>
      <key>NSAllowsArbitraryLoadsInWebContent</key><true/>
    </dict>
    <key>CFBundleURLTypes</key><array><dict>
      <key>CFBundleURLName</key><string>Deep Music</string>
      <key>CFBundleURLSchemes</key><array><string>deepmusic</string></array>
    </dict></array>
  </dict></plist>
PLIST

File.write('Live/Info.plist', <<~PLIST)
  <?xml version="1.0" encoding="UTF-8"?>
  <!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
  <plist version="1.0"><dict>
    <key>CFBundleDevelopmentRegion</key><string>it</string>
    <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
    <key>CFBundleIdentifier</key><string>$(PRODUCT_BUNDLE_IDENTIFIER)</string>
    <key>CFBundleName</key><string>DeepLive</string>
    <key>CFBundleDisplayName</key><string>Deep Music</string>
    <key>CFBundlePackageType</key><string>XPC!</string>
    <key>CFBundleShortVersionString</key><string>#{ver}</string>
    <key>CFBundleVersion</key><string>#{ver}</string>
    <key>NSExtension</key><dict>
      <key>NSExtensionPointIdentifier</key><string>com.apple.widgetkit-extension</string>
    </dict>
  </dict></plist>
PLIST

live.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.deep.music.ios.live'
  s['PRODUCT_NAME'] = 'DeepLive'
  s['INFOPLIST_FILE'] = 'Live/Info.plist'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.1'
  s['TARGETED_DEVICE_FAMILY'] = '1'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = '$(inherited) @executable_path/Frameworks @executable_path/../../Frameworks'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['MARKETING_VERSION'] = ver
  s['CURRENT_PROJECT_VERSION'] = '1'
end

t.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = 'com.deep.music.ios'
  s['INFOPLIST_FILE'] = 'Info.plist'
  s['SWIFT_VERSION'] = '5.0'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '15.0'
  s['TARGETED_DEVICE_FAMILY'] = '1'
  s['ASSETCATALOG_COMPILER_APPICON_NAME'] = 'AppIcon'
  s['CODE_SIGN_STYLE'] = 'Automatic'
  s['LD_RUNPATH_SEARCH_PATHS'] = '$(inherited) @executable_path/Frameworks'
  s['ENABLE_BITCODE'] = 'NO'
  # iOS 15 non ha questi framework: si caricano solo se ci sono
  s['OTHER_LDFLAGS'] = '$(inherited) -weak_framework ActivityKit -weak_framework AppIntents'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['MARKETING_VERSION'] = ver
  s['CURRENT_PROJECT_VERSION'] = '1'
end
proj.save
puts "progetto creato (v#{ver})"
