const assert = require('node:assert/strict');
const { readFileSync, readdirSync } = require('node:fs');
const { join } = require('node:path');
const xcode = require('xcode');

const mobile = join(__dirname, '..');
const ios = join(mobile, 'ios');
const project = xcode.project(join(ios, 'Botto.xcodeproj/project.pbxproj')).parseSync();
const objects = project.hash.project.objects;
const { target: app } = project.getTarget('com.apple.product-type.application');
const { target: extension, uuid } = project.getTarget('com.apple.product-type.app-extension');
const fileRefs = (phase) => phase.files.map(({ value }) => objects.PBXBuildFile[value].fileRef);

const embedPhases = app.buildPhases.map(({ value }) => objects.PBXCopyFilesBuildPhase[value]).filter(Boolean);
assert.equal(embedPhases.filter((phase) => Number(phase.dstSubfolderSpec) === 13
  && fileRefs(phase).includes(extension.productReference)).length, 1);
assert.equal(app.dependencies.filter(({ value }) => objects.PBXTargetDependency[value].target === uuid).length, 1);

const shared = join(mobile, 'modules/botto-push/ios/Shared');
const sources = new Map([['NotificationService.swift', join(mobile, 'targets/notification-service')]]);
for (const file of readdirSync(shared).filter((name) => name.endsWith('.swift'))) {
  sources.set(file, shared);
}
const extensionSources = extension.buildPhases
  .map(({ value }) => objects.PBXSourcesBuildPhase[value])
  .filter(Boolean)
  .flatMap(fileRefs)
  .map((id) => objects.PBXFileReference[id].path.replace(/^"|"$/g, ''));
assert.deepEqual(extensionSources.sort(), [...sources.keys()].map((name) => `BottoNotifications/${name}`).sort());
for (const [file, directory] of sources) {
  assert.deepEqual(readFileSync(join(directory, file)), readFileSync(join(ios, 'BottoNotifications', file)));
}
console.log('Botto depends on and embeds one notification extension with the expected Swift sources.');
