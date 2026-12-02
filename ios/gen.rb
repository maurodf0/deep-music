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
t.add_file_references([src.new_file('AppDelegate.swift')])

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
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['MARKETING_VERSION'] = ver
  s['CURRENT_PROJECT_VERSION'] = '1'
end
proj.save
puts "progetto creato (v#{ver})"
