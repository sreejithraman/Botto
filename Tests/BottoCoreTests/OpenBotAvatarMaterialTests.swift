#if os(macOS)
import AppKit
import Testing
import WebKit
@testable import BottoCore

@MainActor struct OpenBotAvatarMaterialTests {
    private func renderer() async throws -> (WKWebView, NSWindow) {
        _ = NSApplication.shared
        let bounds = CGRect(x: 0, y: 0, width: 320, height: 320)
        let window = NSWindow(contentRect: bounds, styleMask: .borderless, backing: .buffered, defer: false)
        let web = WKWebView(frame: bounds)
        window.contentView = web
        window.orderBack(nil)
        web.loadHTMLString("<!doctype html><body id='material-test'></body>", baseURL: nil)
        let deadline = ContinuousClock.now + .seconds(45)
        while web.isLoading, ContinuousClock.now < deadline {
            try await Task.sleep(for: .milliseconds(20))
        }
        try #require(!web.isLoading)
        let body = try await web.evaluateJavaScript("document.body.id")
        try #require(body as? String == "material-test")
        // Temporary hosted-runner diagnostic using only the standard canvas APIs.
        let control = try await web.callAsyncJavaScript("""
            const c = document.createElement('canvas');
            c.width = c.height = 320;
            const ctx = c.getContext('2d');
            ctx.fillRect(0, 0, 320, 320);
            const probe = fn => { try { return fn(); } catch (e) { return String(e); } };
            return JSON.stringify({readAlpha: probe(() => ctx.getImageData(160,160,1,1).data[3]),
                png: probe(() => c.toDataURL().slice(0,32)), dpr: devicePixelRatio,
                webgl2: Boolean(document.createElement('canvas').getContext('webgl2'))});
            """, contentWorld: .page)
        print("W21 standalone canvas before loading Botto", control ?? "nil")
        let script = try String(contentsOf: #require(BotAvatarEngine.materialScriptURL), encoding: .utf8)
        let fixture = try #require(Bundle.module.url(forResource: "cat", withExtension: "json", subdirectory: "Fixtures/OpenBotAvatar"))
        let definition = try String(contentsOf: fixture, encoding: .utf8)
        // Drive the bundled renderer's clock even when the test has no visible window.
        try await web.evaluateJavaScript("""
            Object.defineProperty(document, 'hidden', {value: false});
            window.requestAnimationFrame = fn => setTimeout(() => fn(performance.now()), 0);
            window.cancelAnimationFrame = clearTimeout;
            window.definition = \(definition);
            \(script)
            """)
        return (web, window)
    }

    @Test func stateUpdatePreservesMaterialAndMood() async throws {
        let (web, window) = try await renderer()
        defer { window.orderOut(nil) }
        let matches = try await web.callAsyncJavaScript("""
            const host = document.body.appendChild(document.createElement('div'));
            host.style.width = host.style.height = '160px';
            const avatar = BottoAvatarMaterial.mount(host, {definition, still: true, texture: 'fluffy', mood: 'happy'});
            const pixels = async () => {
                await new Promise(requestAnimationFrame);
                return host.querySelector('canvas')?.toDataURL();
            };
            avatar.update({state: 'working'});
            const first = await pixels();
            avatar.update({state: 'working', mood: 'happy', texture: 'fluffy'});
            const expected = await pixels();
            avatar.destroy();
            return Boolean(first?.startsWith('data:image/png;base64,iVBOR') && first === expected);
            """, contentWorld: .page)
        #expect(matches as? Bool == true)
    }

    @Test func stillUsesTheMountedCanvasRectangleAtExportScale() async throws {
        let (web, window) = try await renderer()
        defer { window.orderOut(nil) }
        let result = try await web.callAsyncJavaScript("""
            const copy = CanvasRenderingContext2D.prototype.drawImage;
            let matches = 0;
            CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
                if (this.canvas.width === 320 && source.style?.position === 'absolute') {
                    const dpr = window.devicePixelRatio;
                    const expected = [parseFloat(source.style.left) * dpr, parseFloat(source.style.top) * dpr,
                                      source.width, source.height];
                    const actual = args.length === 2 ? [...args, source.width, source.height] : args;
                    if (expected.some((n, i) => n !== [0, 0, 320, 320][i]) &&
                        actual.every((n, i) => n === expected[i])) matches++;
                }
                return copy.call(this, source, ...args);
            };
            const renders = ['fluffy', 'glass'].map(texture =>
                BottoAvatarMaterial.render({definition, texture, size: 160, scale: 2}));
            const images = await Promise.all(renders);
            if (matches !== 2) throw new Error('Expected both stills at their fitted offsets, got ' + matches);
            return images;
            """, contentWorld: .page)
        let images = try #require(result as? [String])
        try #require(images.count == 2)
        for png in images {
            try #require(png.hasPrefix("iVBOR"))
            let data = try #require(Data(base64Encoded: png))
            let image = try #require(NSBitmapImageRep(data: data))
            try #require(image.pixelsWide == 320 && image.pixelsHigh == 320)
            // The cat's body covers the center of each exported still.
            #expect((image.colorAt(x: 160, y: 160)?.alphaComponent ?? 0) > 0)
        }
    }
}
#endif
