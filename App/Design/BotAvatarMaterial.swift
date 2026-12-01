import CryptoKit
import OSLog
import SwiftUI
import WebKit
import BottoCore

/// A look's texture as this device draws it (ADR 0018). Unknown or unsupported textures draw flat
/// without changing the stored look.
enum BotAvatarTexture: String, CaseIterable {
    case flat, fluffy, glass, sticker, neon

    init(_ look: BotLook?) {
        self = look?.texture.flatMap(Self.init(rawValue:)) ?? .flat
    }

    /// Fluffy and glass are the engine's WebGL2 materials; the rest are drawn natively.
    var isMaterial: Bool { self == .fluffy || self == .glass }
    /// Sticker is a die-cut: no depth.
    var depth: Double { self == .sticker ? 0 : 6 }

    var name: String {
        switch self {
        case .flat: String(localized: "Flat")
        case .fluffy: String(localized: "Fluffy")
        case .glass: String(localized: "Glass")
        case .sticker: String(localized: "Sticker")
        case .neon: String(localized: "Neon")
        }
    }
}

/// The host treatments for the native textures, with the catalog's constants
/// (`textures[].host` in `BottoAvatarCatalog.json`). `u` is one edge unit: the avatar's size × 0.025.
struct BotAvatarFinish: Equatable {
    var body: String
    var eyes: Color?
    var outline = false

    static let unit = 0.025
    static let neonBody = "#0b0d14", neonBodyAmount = 0.8, neonEyeAmount = 0.35
    static let stickerShadow = Color.black.opacity(0.28)

    init(texture: BotAvatarTexture, color: String) {
        switch texture {
        case .neon:
            body = Self.mix(color, Self.neonBody, Self.neonBodyAmount)
            eyes = Color(botHex: Self.mix(color, "#ffffff", Self.neonEyeAmount))
        case .sticker:
            body = color
            outline = true
        default:
            body = color
        }
    }

    /// Per-channel sRGB byte interpolation, `a + (b − a)·t`, rounded, as the catalog defines `mix`.
    static func mix(_ a: String, _ b: String, _ t: Double) -> String {
        func channels(_ hex: String) -> [Double]? {
            let value = hex.trimmingCharacters(in: .whitespaces)
            guard value.count == 7, value.first == "#", let rgb = UInt32(value.dropFirst(), radix: 16) else { return nil }
            return [Double((rgb >> 16) & 0xff), Double((rgb >> 8) & 0xff), Double(rgb & 0xff)]
        }
        guard let x = channels(a), let y = channels(b) else { return a }
        return "#" + zip(x, y).map { String(format: "%02x", Int(($0 + ($1 - $0) * t).rounded())) }.joined()
    }
}

extension View {
    /// A small light face's rim (`BotLook.smallEdge`) around a drawn image: four unblurred copies
    /// one device pixel out, as desktop draws it.
    @ViewBuilder func botAvatarEdge(_ edge: Color?, hairline: CGFloat) -> some View {
        if let edge {
            shadow(color: edge, radius: 0, x: hairline, y: 0).shadow(color: edge, radius: 0, x: -hairline, y: 0)
                .shadow(color: edge, radius: 0, x: 0, y: hairline).shadow(color: edge, radius: 0, x: 0, y: -hairline)
        } else {
            self
        }
    }

    /// Sticker's soft shadow and neon's glow, drawn around the whole face.
    @ViewBuilder func botAvatarFinish(_ texture: BotAvatarTexture, color: String, size: CGFloat) -> some View {
        let u = size * BotAvatarFinish.unit
        switch texture {
        case .sticker:
            // CSS blur radii are two standard deviations; SwiftUI's radius is about one.
            shadow(color: BotAvatarFinish.stickerShadow, radius: u * 0.75, x: 0, y: u * 1.5)
        case .neon:
            let glow = Color(botHex: color) ?? .purple
            shadow(color: glow, radius: u * 0.4).shadow(color: glow, radius: u * 1.25)
        default:
            self
        }
    }
}

/// What a material still shows. Equal requests share one cached image.
struct BotAvatarMaterialStill: Equatable, Sendable {
    let definition: BotAvatarGeometry
    let color: String
    let texture: BotAvatarTexture
    let state: BotAvatarFrameOptions.State
    let mood: BotAvatarFrameOptions.Mood
    let points: Double
    let scale: Double

    var key: String {
        let text = [definition.json, color, texture.rawValue, state.rawValue, mood.rawValue,
                    String(Int((points * scale).rounded()))].joined(separator: "|")
        return SHA256.hash(data: Data(text.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    fileprivate var input: [String: Any] {
        ["definition": definition.json, "color": color, "texture": texture.rawValue,
         "state": state.rawValue, "mood": mood.rawValue, "size": points, "scale": scale]
    }
}

/// One hidden `WKWebView` that runs the unmodified engine's material bundle and answers with PNG
/// stills of fluffy and glass faces (ADR 0018). It loads no network content and allows no
/// navigation. Stills render one at a time, and only while a face still wants them. A still that
/// fails or takes longer than two seconds, twice, is drawn flat and tried again on an appearance at
/// least 30 seconds later. A page startup timeout pauses all new renders for the same interval.
/// The view sits invisibly in the key window, because WebKit barely loads a page outside one.
@MainActor final class BotAvatarMaterialRenderer: NSObject, WKNavigationDelegate {
    static let shared = BotAvatarMaterialRenderer()
    static let world = WKContentWorld.world(name: "BottoAvatarMaterial")
    static let timeout: Duration = .seconds(2)
    static let retryAfter: Duration = .seconds(30)
    private static let navigationTimeout: Duration = .seconds(45)
    private static let logger = Logger(subsystem: Bundle.main.bundleIdentifier ?? "Botto", category: "AvatarMaterial")

    private let memory = NSCache<NSString, UIImage>()
    private let directory: URL?
    private var pending: [String: Task<UIImage?, Never>] = [:]
    /// Each waiting face, by still: a queued still nobody waits for any more is skipped.
    private var waiting: [String: Set<UUID>] = [:]
    private var failedAt: [String: ContinuousClock.Instant] = [:]
    private var startupFailedAt: ContinuousClock.Instant?
    private var queue: Task<Void, Never>?
    private var web: WKWebView?
    private var ready: Task<WKWebView?, Never>?
    private var navigated = false

    init(directory: URL? = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask).first?
            .appendingPathComponent("AvatarStills", isDirectory: true)) {
        self.directory = directory
        memory.countLimit = 256
        super.init()
    }

    /// A still already drawn, from memory or disk, without starting any work.
    func cached(_ request: BotAvatarMaterialStill) -> UIImage? {
        let key = request.key
        if let image = memory.object(forKey: key as NSString) { return image }
        guard let url = directory?.appendingPathComponent("\(key).png"),
              let data = try? Data(contentsOf: url), let image = UIImage(data: data, scale: request.scale) else { return nil }
        memory.setObject(image, forKey: key as NSString)
        return image
    }

    /// The still for `request`, or nil when it can't be drawn now (draw flat instead).
    func still(_ request: BotAvatarMaterialStill) async -> UIImage? {
        if let image = cached(request) { return image }
        guard !Task.isCancelled else { return nil }
        let key = request.key
        if let failed = failedAt[key], ContinuousClock.now - failed < Self.retryAfter { return nil }
        let waiter = UUID()
        waiting[key, default: []].insert(waiter)
        let task = pending[key] ?? enqueue(request)
        let image = await withTaskCancellationHandler {
            await task.value
        } onCancel: {
            Task { @MainActor in self.stopWaiting(waiter, for: key) }
        }
        stopWaiting(waiter, for: key)
        return image
    }

    private func stopWaiting(_ waiter: UUID, for key: String) {
        waiting[key]?.remove(waiter)
        if waiting[key]?.isEmpty == true { waiting[key] = nil }
    }

    /// One still at a time: the timeout measures a render, not its wait behind a full grid.
    private func enqueue(_ request: BotAvatarMaterialStill) -> Task<UIImage?, Never> {
        let key = request.key
        let previous = queue
        let task = Task { () -> UIImage? in
            await previous?.value
            defer { pending[key] = nil }
            guard waiting[key] != nil else { return nil }
            // A fresh renderer's first frame can outlast the timeout, so one retry comes at once.
            var image = await render(request)
            if image == nil {
                // Nobody waits any more: no retry, and no failure held against the next appearance.
                guard waiting[key] != nil else { return nil }
                image = await render(request)
            }
            if let image {
                failedAt[key] = nil
                memory.setObject(image, forKey: key as NSString)
                store(image, key: key)
            } else if waiting[key] != nil {
                failedAt[key] = .now
            }
            return image
        }
        pending[key] = task
        queue = Task { _ = await task.value }
        return task
    }

    private func render(_ request: BotAvatarMaterialStill) async -> UIImage? {
        guard let web = await renderer() else { return nil }
        // WebKit doesn't stop a script for a cancelled task, so whichever finishes first answers.
        let base64: String? = await withCheckedContinuation { continuation in
            let answer = FirstAnswer(continuation)
            Task { @MainActor in
                let value = try? await web.callAsyncJavaScript("""
                    const value = JSON.parse(JSON.stringify(input));
                    value.definition = JSON.parse(value.definition);
                    return await BottoAvatarMaterial.render(value);
                    """, arguments: ["input": request.input], in: nil, contentWorld: Self.world)
                answer.give(value as? String)
            }
            Task { @MainActor [weak self] in
                try? await Task.sleep(for: Self.timeout)
                if answer.give(nil) {
                    Self.logger.error("Avatar material frame timed out after the page loaded.")
                    self?.reset()
                }
            }
        }
        guard let base64, let data = Data(base64Encoded: base64) else { return nil }
        return UIImage(data: data, scale: request.scale)
    }

    /// Resumes once, with the first value given.
    @MainActor private final class FirstAnswer {
        private var continuation: CheckedContinuation<String?, Never>?
        init(_ continuation: CheckedContinuation<String?, Never>) { self.continuation = continuation }
        /// True when this value was the answer.
        @discardableResult func give(_ value: String?) -> Bool {
            guard let continuation else { return false }
            self.continuation = nil
            continuation.resume(returning: value)
            return true
        }
    }

    private func store(_ image: UIImage, key: String) {
        guard let directory, let data = image.pngData() else { return }
        try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        try? data.write(to: directory.appendingPathComponent("\(key).png"), options: .atomic)
    }

    private func renderer() async -> WKWebView? {
        if let failed = startupFailedAt, ContinuousClock.now - failed < Self.retryAfter { return nil }
        if let ready {
            let view = await ready.value
            return view === web ? view : nil
        }
        let task = Task { @MainActor () -> WKWebView? in
            guard let view = Self.makeWebView(live: false, delegate: self) else { return nil }
            navigated = false
            web = view
            // WebKit throttles a web view outside any window until it barely loads, so the renderer
            // sits in the key window: one invisible point that takes no touches and no accessibility.
            if let window = UIApplication.shared.connectedScenes.lazy.compactMap({ $0 as? UIWindowScene })
                .flatMap(\.windows).first(where: \.isKeyWindow) {
                view.alpha = 0
                window.insertSubview(view, at: 0)
            }
            let started = ContinuousClock.now
            let deadline = started + Self.navigationTimeout
            view.loadHTMLString(Self.page, baseURL: nil)
            // A cold WebKit process must finish loading the bundled page before the frame budget starts.
            while web === view && (!navigated || view.isLoading) && ContinuousClock.now < deadline {
                do { try await Task.sleep(for: .milliseconds(20)) }
                catch { return nil }
            }
            guard web === view else { return nil }
            let elapsed = started.duration(to: .now)
            guard navigated && !view.isLoading else {
                startupFailedAt = .now
                Self.logger.error("Avatar material page did not load in \(String(describing: elapsed), privacy: .public). Attached: \(view.window != nil).")
                return nil
            }
            startupFailedAt = nil
            if elapsed > .seconds(5) {
                Self.logger.notice("Avatar material page took \(String(describing: elapsed), privacy: .public) to load.")
            }
            return view
        }
        ready = task
        let view = await task.value
        // Only the attempt still in charge cleans up; a reset may already have started another.
        if view == nil, ready == task { reset() }
        // A reset while this caller waited leaves the view detached; it must not be used.
        return view === web ? view : nil
    }

    /// Takes the renderer out of the window; the next still starts a fresh one.
    func close() { reset() }

    private func reset() {
        web?.navigationDelegate = nil
        web?.stopLoading()
        web?.removeFromSuperview()
        web = nil
        ready = nil
        navigated = false
    }

    // MARK: Isolation

    static let page = """
        <!doctype html><meta charset="utf-8">\
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'">\
        <meta name="viewport" content="width=device-width,initial-scale=1"><body></body>
        """

    /// A web view that runs only the bundled engine, in its own content world.
    static func makeWebView(live: Bool, delegate: WKNavigationDelegate) -> WKWebView? {
        guard let url = BotAvatarEngine.materialScriptURL,
              let script = try? String(contentsOf: url, encoding: .utf8) else { return nil }
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .nonPersistent()
        configuration.suppressesIncrementalRendering = false
        configuration.allowsInlineMediaPlayback = false
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.preferences.javaScriptCanOpenWindowsAutomatically = false
        configuration.defaultWebpagePreferences.allowsContentJavaScript = false
        // A hidden renderer gets no display frames, so its single frame wait runs on a timer.
        let clock = live ? "" : """
            window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 0);
            window.cancelAnimationFrame = clearTimeout;
            Object.defineProperty(document, 'hidden', {value: false});
            """
        // The page allows no style sheets, so the script clears the margins itself.
        let layout = """
            for (const element of [document.documentElement, document.body])
                element.style.cssText = 'margin:0;background:transparent;overflow:hidden';
            """
        configuration.userContentController.addUserScript(WKUserScript(source: layout + clock + script,
            injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: world))
        let view = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: configuration)
        view.navigationDelegate = delegate
        view.isOpaque = false
        view.backgroundColor = .clear
        view.scrollView.backgroundColor = .clear
        view.scrollView.isScrollEnabled = false
        view.scrollView.contentInsetAdjustmentBehavior = .never
        view.isUserInteractionEnabled = false
        view.isInspectable = false
        view.accessibilityElementsHidden = true
        return view
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
        // Only the renderer's own blank page loads; nothing navigates anywhere.
        guard webView === web, !navigated, navigationAction.request.url?.absoluteString == "about:blank" else { return .cancel }
        return .allow
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === web { navigated = true }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if webView === web { reset() }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if webView === web { reset() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === web { reset() }
    }
}

/// At most two live material faces play at once (ADR 0018); every other material face is a still.
@MainActor final class BotAvatarLiveMaterialSlots {
    static let shared = BotAvatarLiveMaterialSlots()
    static let limit = 2
    private var holders: [UUID] = []

    func claim(_ id: UUID) -> Bool {
        if holders.contains(id) { return true }
        guard holders.count < Self.limit else { return false }
        holders.append(id)
        return true
    }

    func release(_ id: UUID) { holders.removeAll { $0 == id } }
}

/// A visible, transparent web view that plays a fluffy or glass face with the unmodified engine.
struct BotAvatarLiveMaterial: UIViewRepresentable {
    let definition: BotAvatarGeometry
    let color: String
    let texture: BotAvatarTexture
    let state: BotAvatarFrameOptions.State
    let mood: BotAvatarFrameOptions.Mood
    var onReady: () -> Void = {}
    var onFailure: () -> Void = {}

    private var input: [String: Any] {
        ["definition": definition.json, "color": color, "texture": texture.rawValue,
         "state": state.rawValue, "mood": mood.rawValue]
    }

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> UIView {
        let host = UIView()
        host.isUserInteractionEnabled = false
        host.backgroundColor = .clear
        context.coordinator.onFailure = onFailure
        context.coordinator.onReady = onReady
        guard let web = BotAvatarMaterialRenderer.makeWebView(live: true, delegate: context.coordinator) else {
            DispatchQueue.main.async(execute: onFailure)
            return host
        }
        web.frame = host.bounds
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        host.addSubview(web)
        context.coordinator.web = web
        context.coordinator.input = input
        web.loadHTMLString(BotAvatarMaterialRenderer.page, baseURL: nil)
        return host
    }

    func updateUIView(_ view: UIView, context: Context) {
        context.coordinator.onFailure = onFailure
        context.coordinator.onReady = onReady
        context.coordinator.update(input)
    }

    static func dismantleUIView(_ view: UIView, coordinator: Coordinator) {
        coordinator.destroy()
    }

    @MainActor final class Coordinator: NSObject, WKNavigationDelegate {
        weak var web: WKWebView?
        var input: [String: Any] = [:]
        var onFailure: () -> Void = {}
        var onReady: () -> Void = {}
        private var mounted = false
        private var navigated = false
        private var destroyed = false
        private var tornDown = false
        private var mounting: Task<Void, Never>?
        private var sent = ""

        func update(_ next: [String: Any]) {
            input = next
            guard mounted, let web else { return }
            let key = Self.signature(next)
            guard key != sent else { return }
            sent = key
            Task { _ = try? await web.callAsyncJavaScript("""
                const value = JSON.parse(JSON.stringify(input));
                value.definition = JSON.parse(value.definition);
                window.bottoAvatar?.update(value);
                """, arguments: ["input": next], in: nil, contentWorld: BotAvatarMaterialRenderer.world) }
        }

        func destroy() {
            destroyed = true
            mounting?.cancel()
            if let web { tearDown(web) }
        }

        /// Stops the engine, then replaces its page with a blank one that runs no engine, so no
        /// pending script keeps the view alive. Runs once.
        private func tearDown(_ web: WKWebView) {
            guard !tornDown else { return }
            tornDown = true
            // Sent before the blank page loads, so the engine stops while its page still exists.
            web.evaluateJavaScript("window.bottoAvatar?.destroy(); window.bottoAvatar = null;",
                                   in: nil, in: BotAvatarMaterialRenderer.world) { _ in }
            web.navigationDelegate = nil
            web.configuration.userContentController.removeAllUserScripts()
            web.stopLoading()
            web.loadHTMLString("", baseURL: nil)
        }

        private static func signature(_ input: [String: Any]) -> String {
            ["definition", "color", "texture", "state", "mood"].map { "\(input[$0] ?? "")" }.joined(separator: "|")
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction) async -> WKNavigationActionPolicy {
            guard !navigated, navigationAction.request.url?.absoluteString == "about:blank" else { return .cancel }
            return .allow
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fail() }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { fail() }

        private func fail() {
            guard !destroyed else { return }
            mounted = false
            onFailure()
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            guard !destroyed else { return }
            navigated = true
            let initial = input
            sent = Self.signature(initial)
            mounting = Task {
                // Taken down before this task began: mounting now would play on a torn-down page.
                guard !destroyed else { return }
                do {
                    _ = try await webView.callAsyncJavaScript("""
                        const value = JSON.parse(JSON.stringify(input));
                        value.definition = JSON.parse(value.definition);
                        const host = document.body.appendChild(document.createElement('div'));
                        host.style.cssText = 'position:fixed;inset:0';
                        window.bottoAvatar = BottoAvatarMaterial.mount(host, value);
                        """, arguments: ["input": initial], in: nil, contentWorld: BotAvatarMaterialRenderer.world)
                    // Taken down while mounting: undo the mount rather than leave it playing.
                    guard !destroyed else { return tearDown(webView) }
                    mounted = true
                    if Self.signature(input) != sent { update(input) }
                    // Shown once the engine has painted, so the face never blinks out while it loads.
                    let painted = try await webView.callAsyncJavaScript("""
                        // Timers keep running offscreen, where animation frames pause.
                        const end = performance.now() + 3000;
                        while (window.bottoAvatar && !document.querySelector('canvas')?.width && performance.now() < end)
                            await new Promise(resolve => setTimeout(resolve, 50));
                        return Boolean(window.bottoAvatar && document.querySelector('canvas')?.width);
                        """, arguments: [:], in: nil, contentWorld: BotAvatarMaterialRenderer.world)
                    guard !destroyed else { return tearDown(webView) }
                    if painted as? Bool == true { onReady() } else { fail() }
                } catch {
                    fail()
                }
            }
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { fail() }
    }
}
