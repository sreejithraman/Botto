#if os(macOS)
import Foundation
import Testing
import WebKit
@testable import BottoCore

@MainActor struct OpenBotAvatarMaterialTests {
    private func renderer() async throws -> WKWebView {
        let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 320, height: 320))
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
        return web
    }

    @Test func stateUpdatePreservesMaterialAndMood() async throws {
        let web = try await renderer()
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
            return Boolean(first && first === expected);
            """, contentWorld: .page)
        #expect(matches as? Bool == true)
    }

    @Test func stillUsesTheMountedCanvasRectangleAtExportScale() async throws {
        let web = try await renderer()
        let matches = try await web.callAsyncJavaScript("""
            const copy = CanvasRenderingContext2D.prototype.drawImage;
            let matches = false;
            CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
                if (this.canvas.width === 320 && source.parentElement) {
                    const host = source.parentElement.getBoundingClientRect();
                    const box = source.getBoundingClientRect();
                    const expected = [box.left - host.left, box.top - host.top, box.width, box.height].map(n => n * 2);
                    matches = expected.some((n, i) => n !== [0, 0, 320, 320][i]) &&
                        args.length === 4 && args.every((n, i) => n === expected[i]);
                }
                return copy.call(this, source, ...args);
            };
            const png = await BottoAvatarMaterial.render({definition, texture: 'fluffy', size: 160, scale: 2});
            return matches && png.startsWith('iVBOR');
            """, contentWorld: .page)
        #expect(matches as? Bool == true)
    }
}
#endif
