---
status: accepted
---

# Build the iPhone and iPad app with Expo and share Desktop’s TypeScript rules

The iPhone, iPad and Desktop apps all read the same T3 workspace. Duplicating
look encoding, pin ordering and pairing rules across Swift and TypeScript makes
a change on one device easy to miss on another. We will build the iPhone and
iPad app in Expo and React Native under `Mobile/`. This supersedes the decision
in [ADR 0016](0016-electron-desktop-with-typescript-t3-client.md) to keep those
apps on SwiftUI. BottoMac continues to use BottoCore while it ships.

The private npm workspace `@botto/core` supplies TypeScript source to both
bundlers. It owns the service contract and shared rules. The clients supply
their transport and platform capabilities. Vitest and BottoCore read the same
fixtures so existing workspace files, pairing data and looks remain readable.

The Expo app will keep the existing bundle identities, notification extension
and App Store record. A Swift module will read the existing Keychain items.
Appearance and haptics settings stay in place and unsent drafts carry forward.
CI will prebuild the native workspace and use the existing signing workflow.
SwiftUI feature development is frozen. Publishing the replacement build and
removing the SwiftUI app each require a separate release decision.

## Avatar materials

This amends [ADR 0018](0018-ios-material-renderer.md) for Expo. The DOM-free
Open Bot Avatar engine runs on the Hermes JavaScript engine. Skia paints flat,
sticker and neon. Fluffy and glass use the bundled WebGL materials in an
isolated web view. The still cache, live-face limits, reduced-motion and
low-power behavior, and flat fallback continue to apply.

## Interactive replies

The Expo form of [ADR 0004](0004-isolated-rich-content.md) is a local native
view wrapping the isolated WKWebView. It retains the nonpersistent data store,
compiled network-blocking rules, strict content security policy, isolated
content world and snapshot support. The view exposes no credentials or
privileged native actions to assistant content.
