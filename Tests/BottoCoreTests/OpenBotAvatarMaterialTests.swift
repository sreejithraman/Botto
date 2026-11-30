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
            // Include the failing operation when WebKit drops the JavaScript stack at the Swift boundary.
            for (const [prototype, name] of [[CanvasRenderingContext2D.prototype, 'getImageData'],
                                             [CanvasRenderingContext2D.prototype, 'drawImage'],
                                             [HTMLCanvasElement.prototype, 'toDataURL']]) {
                const original = prototype[name];
                prototype[name] = function(...args) {
                    try { return original.apply(this, args); }
                    catch (error) {
                        const canvas = this.canvas ?? this, source = args[0];
                        throw new Error(name + ' on ' + canvas.width + 'x' + canvas.height +
                            ', source ' + source?.width + 'x' + source?.height + ': ' + error + ' ' + error.stack);
                    }
                };
            }
            const copy = CanvasRenderingContext2D.prototype.drawImage;
            let matches = 0;
            CanvasRenderingContext2D.prototype.drawImage = function(source, ...args) {
                if (this.canvas.width === 320 && source.style?.position === 'absolute') {
                    const dpr = window.devicePixelRatio;
                    const expected = [parseFloat(source.style.left) * dpr, parseFloat(source.style.top) * dpr,
                                      source.width, source.height];
                    const actual = args.length === 2 ? [...args, source.width, source.height] : args;
                    const pixels = source.getContext('2d').getImageData(0, 0, source.width, source.height).data;
                    if (expected.some((n, i) => n !== [0, 0, 320, 320][i]) &&
                        actual.every((n, i) => n === expected[i]) &&
                        pixels.some((byte, i) => i % 4 === 3 && byte > 0)) matches++;
                }
                return copy.call(this, source, ...args);
            };
            const renders = ['fluffy', 'glass'].map(texture =>
                BottoAvatarMaterial.render({definition, texture, size: 160, scale: 2})
                    .catch(error => { throw new Error(texture + ': ' + error + ' ' + error.stack); }));
            const images = await Promise.all(renders);
            return matches === 2 && images.every(png => png.startsWith('iVBOR'));
            """, contentWorld: .page)
        #expect(matches as? Bool == true)
    }
}
#endif
