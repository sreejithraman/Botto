import SwiftUI
import Testing
import UIKit
import WebKit
import BottoCore
@testable import Botto

/// As W21-D10 settled for the core material tests: skipped only where WebKit can't read a canvas back.
private let canvasReadback = ConditionTrait.enabled("Canvas readback unavailable in this WKWebView host (plain-canvas control failed)") { @MainActor in
    let web = WKWebView(frame: CGRect(x: 0, y: 0, width: 320, height: 320))
    let result = try await web.callAsyncJavaScript("""
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 320;
        const ctx = canvas.getContext('2d');
        if (!ctx) return false;
        ctx.fillRect(0, 0, 320, 320);
        try { return ctx.getImageData(160, 160, 1, 1).data[3] === 255; }
        catch (error) { if (error.name === 'InvalidStateError') return false; throw error; }
        """, contentWorld: .page)
    return try #require(result as? Bool)
}

@Suite(.serialized) @MainActor
struct BotAvatarMaterialTests {
    @Test func texturesMatchTheCatalog() throws {
        let script = try #require(BotAvatarEngine.materialScriptURL)
        let url = script.deletingLastPathComponent().appendingPathComponent("BottoAvatarCatalog.json")
        let catalog = try #require(JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
        let textures = try #require(catalog["textures"] as? [[String: Any]])
        func texture(_ id: String) throws -> [String: Any] { try #require(textures.first { $0["id"] as? String == id }) }
        #expect(textures.compactMap { $0["id"] as? String } == BotAvatarTexture.allCases.map(\.rawValue))
        #expect(BotLook.textures == BotAvatarTexture.allCases.map(\.rawValue))
        let neon = try #require(try texture("neon")["host"] as? [String: Any])
        let body = try #require(neon["body"] as? [String: Any]), eyes = try #require(neon["eyes"] as? [String: Any])
        #expect(body["mix"] as? String == BotAvatarFinish.neonBody && body["amount"] as? Double == BotAvatarFinish.neonBodyAmount)
        #expect(eyes["mix"] as? String == "#ffffff" && eyes["amount"] as? Double == BotAvatarFinish.neonEyeAmount)
        #expect(neon["glowUnit"] as? Double == BotAvatarFinish.unit)
        #expect((neon["glow"] as? [[String: Double]])?.compactMap { $0["radius"] } == [0.8, 2.5])
        let sticker = try texture("sticker")
        let host = try #require(sticker["host"] as? [String: Any]), shadow = try #require(host["shadow"] as? [String: Any])
        #expect(host["outline"] as? String == "#ffffff" && host["outlineUnit"] as? Double == BotAvatarFinish.unit)
        #expect(shadow["y"] as? Double == 1.5 && shadow["blur"] as? Double == 1.5 && shadow["color"] as? String == "rgba(0,0,0,0.28)")
        #expect((sticker["engine"] as? [String: Any])?["depth"] as? Double == 0 && BotAvatarTexture.sticker.depth == 0)
    }

    @Test func neonMixesPerChannelAndUnknownTexturesDrawFlat() {
        // mix(#8b5cf6, #0b0d14, 0.8): 139 + (11 − 139)·0.8 = 36.6 → 0x25, and so on.
        #expect(BotLook.mix("#8b5cf6", "#0b0d14", 0.8) == "#251d41")
        #expect(BotAvatarFinish(texture: .neon, color: "#8b5cf6").body == "#251d41")
        #expect(BotAvatarFinish(texture: .flat, color: "#8b5cf6").body == "#8b5cf6")
        var look = testLook(shape: "bot")
        for stored in ["pixel", "holo", "", "FLUFFY"] {
            look.texture = stored
            #expect(BotAvatarTexture(look) == .flat)
        }
        look.texture = nil
        #expect(BotAvatarTexture(look) == .flat)
        look.texture = "glass"
        #expect(BotAvatarTexture(look) == .glass && BotAvatarTexture(look).isMaterial)
    }

    @Test func stickerDrawsAWhiteEdgeOutsideTheBody() async throws {
        let geometry = BotLook.definition(for: "bot")
        let asset = try await BotAvatarRenderCache.shared.prepare(geometry, depth: 0)
        let frame = try await BotAvatarEngine.shared.frame(geometry, options: .init(reducedMotion: true, depth: 0))
        let plain = try pixels(BotAvatarCanvas(asset: asset, frame: frame, color: "#1f7cf2"))
        let sticker = try pixels(BotAvatarCanvas(asset: asset, frame: frame, color: "#1f7cf2", outline: true))
        var edge = 0
        for offset in stride(from: 0, to: plain.count, by: 4) where plain[offset + 3] == 0 && sticker[offset + 3] > 200 {
            if (0..<3).allSatisfy({ sticker[offset + $0] > 240 }) { edge += 1 }
        }
        #expect(edge > 200, "A white edge surrounds the sticker's body")
        let depth6 = try await BotAvatarRenderCache.shared.prepare(geometry)
        #expect(depth6.source.key != asset.source.key, "Depth 0 is prepared apart from the bundled depth")
    }

    @Test func atMostTwoLiveMaterialFacesPlay() {
        let slots = BotAvatarLiveMaterialSlots()
        let ids = (0..<3).map { _ in UUID() }
        #expect(slots.claim(ids[0]) && slots.claim(ids[1]))
        #expect(!slots.claim(ids[2]))
        #expect(slots.claim(ids[0]), "A holder keeps its slot")
        slots.release(ids[0])
        #expect(slots.claim(ids[2]))
    }

    @Test(canvasReadback, .timeLimit(.minutes(2))) func materialStillsRenderOnceAndComeFromTheCache() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        // Cold WebKit startup is fixture setup. Cache assertions use the real draw
        // from the prepared page with a test-owned draw deadline.
        let page = MaterialStillPage()
        defer { page.close() }
        let web = try await page.load()
        var draws = 0
        let renderer = BotAvatarMaterialRenderer(directory: directory, drawStill: { request in
            draws += 1
            return await page.draw(request, in: web)
        })
        defer { renderer.close() }
        var bodies: [[UInt8]] = []
        for texture in [BotAvatarTexture.fluffy, .glass] {
            let request = BotAvatarMaterialStill(definition: BotLook.definition(for: "bear"), color: "#a8693f",
                                                 texture: texture, state: .idle, mood: .neutral, points: 64, scale: 3)
            #expect(renderer.cached(request) == nil)
            let image = try #require(await renderer.still(request), "\(texture) still")
            let cg = try #require(image.cgImage)
            #expect(cg.width == 192 && cg.height == 192 && image.size == CGSize(width: 64, height: 64))
            if let png = image.pngData() { Attachment.record(png, named: "bear-\(texture.rawValue)-64pt.png") }
            // Fur is opaque; glass lets the ground through, but never vanishes.
            let center = try alpha(of: cg, x: 96, y: 110), corner = try alpha(of: cg, x: 2, y: 2)
            #expect(center > (texture == .fluffy ? 200 : 40), "\(texture): the bear's body covers the middle of its still")
            #expect(corner == 0, "\(texture): the still is transparent around the face")
            // The engine falls back to a flat fill without WebGL2; a material shades its body.
            let body = try patch(of: cg, x: 84, y: 98, size: 24)
            #expect(Set(stride(from: 0, to: body.count, by: 4).map { Array(body[$0..<$0 + 4]) }).count > 40,
                    "\(texture): the body is shaded, not a flat fill")
            bodies.append(body)
            #expect(await renderer.still(request) === image, "A repeated request reuses the in-memory image")
            #expect(draws == bodies.count, "Each material is drawn exactly once")
            #expect(FileManager.default.fileExists(atPath: directory.appendingPathComponent("\(request.key).png").path))
            let fresh = BotAvatarMaterialRenderer(directory: directory)
            #expect(fresh.cached(request) != nil, "A still drawn once is read from disk")
        }
        #expect(bodies[0] != bodies[1], "Fluffy and glass draw differently")
    }

    @Test(canvasReadback) func everyShapeRendersInEveryMaterial() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let renderer = BotAvatarMaterialRenderer(directory: directory)
        defer { renderer.close() }
        for texture in [BotAvatarTexture.fluffy, .glass] {
            for shape in BotLook.catalog {
                let request = BotAvatarMaterialStill(definition: BotLook.definition(for: shape.id), color: "#1f7cf2",
                                                     texture: texture, state: .idle, mood: .neutral, points: 44, scale: 2)
                _ = try #require(await renderer.still(request), "\(shape.id) \(texture)")
            }
        }
    }

    @Test func requestsDifferByEverythingTheyDraw() {
        let base = BotAvatarMaterialStill(definition: BotLook.definition(for: "bot"), color: "#8b5cf6", texture: .fluffy,
                                          state: .idle, mood: .neutral, points: 64, scale: 3)
        let variants = [
            BotAvatarMaterialStill(definition: BotLook.definition(for: "cat"), color: "#8b5cf6", texture: .fluffy, state: .idle, mood: .neutral, points: 64, scale: 3),
            BotAvatarMaterialStill(definition: base.definition, color: "#1f7cf2", texture: .fluffy, state: .idle, mood: .neutral, points: 64, scale: 3),
            BotAvatarMaterialStill(definition: base.definition, color: "#8b5cf6", texture: .glass, state: .idle, mood: .neutral, points: 64, scale: 3),
            BotAvatarMaterialStill(definition: base.definition, color: "#8b5cf6", texture: .fluffy, state: .thinking, mood: .neutral, points: 64, scale: 3),
            BotAvatarMaterialStill(definition: base.definition, color: "#8b5cf6", texture: .fluffy, state: .idle, mood: .happy, points: 64, scale: 3),
            BotAvatarMaterialStill(definition: base.definition, color: "#8b5cf6", texture: .fluffy, state: .idle, mood: .neutral, points: 28, scale: 3),
        ]
        #expect(Set(variants.map(\.key) + [base.key]).count == variants.count + 1)
    }

    private func pixels(_ view: some View, size: CGFloat = 96) throws -> [UInt8] {
        let renderer = ImageRenderer(content: view.frame(width: size, height: size))
        renderer.scale = 2
        let image = try #require(renderer.cgImage)
        return try bytes(of: image)
    }

    private func bytes(of image: CGImage) throws -> [UInt8] {
        var bytes = [UInt8](repeating: 0, count: image.width * image.height * 4)
        try bytes.withUnsafeMutableBytes { buffer in
            let context = try #require(CGContext(data: buffer.baseAddress, width: image.width, height: image.height,
                bitsPerComponent: 8, bytesPerRow: image.width * 4, space: CGColorSpaceCreateDeviceRGB(),
                bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue | CGBitmapInfo.byteOrder32Big.rawValue))
            context.draw(image, in: CGRect(x: 0, y: 0, width: image.width, height: image.height))
        }
        return bytes
    }

    /// RGBA bytes of a square of the image.
    private func patch(of image: CGImage, x: Int, y: Int, size: Int) throws -> [UInt8] {
        let all = try bytes(of: image)
        return (y..<y + size).flatMap { row in all[(row * image.width + x) * 4..<(row * image.width + x + size) * 4] }
    }

    private func alpha(of image: CGImage, x: Int, y: Int) throws -> UInt8 {
        try bytes(of: image)[(y * image.width + x) * 4 + 3]
    }
}

/// Owns one attached, bundled material page and waits for navigation to finish.
@MainActor private final class MaterialStillPage: NSObject, WKNavigationDelegate {
    private let loaded = AsyncThrowingStream<Void, Error>.makeStream()
    private var view: WKWebView?

    func load() async throws -> WKWebView {
        let keyWindow = UIApplication.shared.connectedScenes.lazy.compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows).first { $0.isKeyWindow }
        let window = try #require(keyWindow)
        let web = try #require(BotAvatarMaterialRenderer.makeWebView(live: false, delegate: self))
        view = web
        web.alpha = 0
        window.insertSubview(web, at: 0)
        web.loadHTMLString(BotAvatarMaterialRenderer.page, baseURL: nil)
        for try await _ in loaded.stream { return web }
        throw CancellationError()
    }

    func draw(_ request: BotAvatarMaterialStill, in web: WKWebView) async -> UIImage? {
        let result = AsyncStream<UIImage?>.makeStream()
        // WebKit may keep running a script after cancellation. The stream can finish
        // independently so a stalled draw still fails the cache test promptly.
        let draw = Task {
            result.continuation.yield(await BotAvatarMaterialRenderer.draw(request, in: web))
            result.continuation.finish()
        }
        let deadline = Task {
            try? await Task.sleep(for: .seconds(30))
            result.continuation.finish()
        }
        defer {
            deadline.cancel()
            draw.cancel()
        }
        for await image in result.stream { return image }
        return nil
    }

    func close() {
        loaded.continuation.finish()
        view?.navigationDelegate = nil
        view?.stopLoading()
        view?.removeFromSuperview()
        view = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        loaded.continuation.yield(())
        loaded.continuation.finish()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        loaded.continuation.finish(throwing: error)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        loaded.continuation.finish(throwing: error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        loaded.continuation.finish(throwing: LoadError.contentProcessTerminated)
    }

    private enum LoadError: Error { case contentProcessTerminated }
}
