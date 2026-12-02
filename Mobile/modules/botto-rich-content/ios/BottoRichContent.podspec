Pod::Spec.new do |s|
  s.name = 'BottoRichContent'
  s.version = '0.0.0'
  s.summary = 'Botto rich content module'
  s.homepage = 'https://github.com/sreejithraman/Botto'
  s.license = { :type => 'MIT' }
  s.author = 'Botto'
  s.source = { :git => s.homepage + '.git' }
  s.platform = :ios, '18.0'
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '*.swift', 'Renderer/*.swift'
  s.resources = 'RichContent'
end
