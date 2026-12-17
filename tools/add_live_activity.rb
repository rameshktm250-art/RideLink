# Adds the Gen3 Connect Live Activity widget extension to ios/App/App.xcodeproj (run on the CI Mac before building).
# Safe to run twice: it does nothing if the target is already there.
require 'xcodeproj'

project_path = File.expand_path('../ios/App/App.xcodeproj', __dir__)
project = Xcodeproj::Project.open(project_path)
if project.targets.any? { |t| t.name == 'Gen3LiveActivity' }
  puts 'Gen3LiveActivity already in the project'
  exit 0
end

app = project.targets.find { |t| t.name == 'App' } or abort('App target not found')
bundle_id = app.build_configurations.first.build_settings['PRODUCT_BUNDLE_IDENTIFIER'] or abort('no bundle id')

ext = project.new_target(:app_extension, 'Gen3LiveActivity', :ios, '16.2', nil, :swift)

group = project.main_group.find_subpath('LiveActivity', true)
group.set_source_tree('<group>')
group.set_path('LiveActivity')
%w[Gen3LiveActivity.swift Gen3NavAttributes.swift].each do |f|
  ext.source_build_phase.add_file_reference(group.new_reference(f))
end
group.new_reference('Info.plist')

ext.build_configurations.each do |c|
  s = c.build_settings
  s['PRODUCT_BUNDLE_IDENTIFIER'] = "#{bundle_id}.LiveActivity"
  s['PRODUCT_NAME'] = '$(TARGET_NAME)'
  s['INFOPLIST_FILE'] = 'LiveActivity/Info.plist'
  s['GENERATE_INFOPLIST_FILE'] = 'NO'
  s['SWIFT_VERSION'] = '5.0'
  s['TARGETED_DEVICE_FAMILY'] = '1,2'
  s['IPHONEOS_DEPLOYMENT_TARGET'] = '16.2'
  s['SKIP_INSTALL'] = 'YES'
  s['APPLICATION_EXTENSION_API_ONLY'] = 'YES'
  s['LD_RUNPATH_SEARCH_PATHS'] = ['$(inherited)', '@executable_path/Frameworks', '@executable_path/../../Frameworks']
  s['CODE_SIGN_STYLE'] = 'Manual'
  s['DEVELOPMENT_LANGUAGE'] = 'en'
end
ext.add_system_framework(%w[WidgetKit SwiftUI ActivityKit])

# The app still runs on iOS 15, where ActivityKit does not exist: link it weakly.
app.build_configurations.each do |c|
  flags = Array(c.build_settings['OTHER_LDFLAGS'] || ['$(inherited)'])
  flags += ['-weak_framework', 'ActivityKit'] unless flags.include?('ActivityKit')
  c.build_settings['OTHER_LDFLAGS'] = flags
end

app.add_dependency(ext)
phase = app.copy_files_build_phases.find { |b| b.symbol_dst_subfolder_spec == :plug_ins } ||
        app.new_copy_files_build_phase('Embed Foundation Extensions')
phase.symbol_dst_subfolder_spec = :plug_ins
bf = phase.add_file_reference(ext.product_reference, true)
bf.settings = { 'ATTRIBUTES' => ['RemoveHeadersOnCopy'] }

project.save
puts "Added Gen3LiveActivity (#{bundle_id}.LiveActivity)"
