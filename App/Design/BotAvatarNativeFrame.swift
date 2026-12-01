import SwiftUI
import Observation
import BottoCore

extension BotAvatarAffine {
    var native: CGAffineTransform { .init(a: a, b: b, c: c, d: d, tx: tx, ty: ty) }
}

extension BotAvatarVectorPath {
    var native: Path { Path(cgPath) }
}

nonisolated final class BotAvatarNativeAsset: Sendable {
    let source: BotAvatarDrawingAsset
    let paths: [String: Path]
    let restingBounds: CGRect
    @MainActor private(set) lazy var restingBodyPath = mergedBodyPath(in: source.restingFrame)
    /// Where the resting eyes sit, so artwork worn on the body can stay clear of them.
    @MainActor private(set) lazy var restingEyeBounds = eyeBounds(in: source.restingFrame)

    init(_ asset: BotAvatarDrawingAsset) {
        source = asset
        paths = asset.paths.mapValues(\.native)
        let bounds = asset.restingBounds
        restingBounds = CGRect(x: bounds.minX, y: bounds.minY,
                               width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY)
    }

    func bodyPaths(in frame: BotAvatarRenderFrame) -> [(path: Path, evenOdd: Bool)] {
        frame.shapes.compactMap { shape in
            guard case .slice(_, let identifier, let matrix) = shape,
                  let path = paths[identifier], let source = source.paths[identifier] else { return nil }
            return (path.applying(matrix.native).applying(frame.root.native), source.evenOdd)
        }
    }

    private func eyeBounds(in frame: BotAvatarRenderFrame) -> CGRect? {
        let bounds = frame.shapes.reduce(CGRect.null) { bounds, shape in
            guard case .eye(_, let matrix, let mark) = shape else { return bounds }
            let rect: CGRect = switch mark {
            case .path(let path): path.native.boundingRect
            case .pill(let x, let y, let width, let height, _): CGRect(x: x, y: y, width: width, height: height)
            case .arc(let x0, let y0, let cx, let cy, let x1, let y1, _):
                CGRect(x: min(x0, x1, cx), y: min(y0, y1, cy), width: 0, height: 0)
                    .union(CGRect(x: max(x0, x1, cx), y: max(y0, y1, cy), width: 0, height: 0))
            }
            return bounds.union(rect.applying(matrix.native).applying(frame.root.native))
        }
        return bounds.isNull ? nil : bounds
    }

    private func mergedBodyPath(in frame: BotAvatarRenderFrame) -> Path {
        var path = Path()
        for item in bodyPaths(in: frame) {
            path = path.union(item.path.normalized(eoFill: item.evenOdd))
        }
        return path
    }
}

@MainActor @Observable final class BotAvatarRenderCache {
    static let shared = BotAvatarRenderCache()
    private var assets: [String: BotAvatarNativeAsset] = [:]
    @ObservationIgnored private var bundled: [String: BotAvatarNativeAsset] = [:]
    @ObservationIgnored private var order: [String] = []

    /// Assets at another depth than the bundled 6 are kept apart: their slices differ.
    static func key(_ geometry: BotAvatarGeometry, depth: Double) -> String {
        depth == 6 ? geometry.json : "\(geometry.json)|\(depth)"
    }

    func asset(for geometry: BotAvatarGeometry, depth: Double = 6) -> BotAvatarNativeAsset? {
        if let asset = assets[Self.key(geometry, depth: depth)] { return asset }
        guard depth == 6 else { return nil }
        if let asset = bundled[geometry.json] { return asset }
        guard let baked = BotAvatarEngine.bundledAsset(for: geometry) else { return nil }
        let asset = BotAvatarNativeAsset(baked)
        bundled[geometry.json] = asset
        return asset
    }

    @discardableResult func insert(_ source: BotAvatarDrawingAsset, for requested: BotAvatarGeometry? = nil, depth: Double = 6,
                                   compiled: BotAvatarNativeAsset? = nil) -> BotAvatarNativeAsset {
        let key = Self.key(requested ?? source.geometry, depth: depth)
        if let asset = assets[key] { return asset }
        let asset = compiled ?? BotAvatarNativeAsset(source)
        assets[key] = asset
        order.append(key)
        if order.count > 64 { assets.removeValue(forKey: order.removeFirst()) }
        return asset
    }

    func prepare(_ geometry: BotAvatarGeometry, depth: Double = 6) async throws -> BotAvatarNativeAsset {
        if let cached = assets[Self.key(geometry, depth: depth)] { return cached }
        let source = try await BotAvatarEngine.shared.prepare(geometry, depth: depth)
        let compiled = await Task.detached(priority: .userInitiated) { BotAvatarNativeAsset(source) }.value
        return insert(source, for: geometry, depth: depth, compiled: compiled)
    }
}

/// Paints an Open Bot Avatar 0.5.2 frame natively, in the engine's paint order: back ribbons, the
/// body's slices, front ribbons, then any state marks (thinking's dots, blocked's "!", asking's "?").
/// Marks are filled in the body colour, ribbons with their own gradient, and eyes in contrasting ink.
struct BotAvatarCanvas: View {
    let asset: BotAvatarNativeAsset
    let frame: BotAvatarRenderFrame
    let color: String
    var drawsEyes = true
    /// Neon lights the eyes in the bot's colour; otherwise they contrast with the body.
    var eyeColor: Color? = nil
    /// Sticker's white die-cut edge around the silhouette and any state mark.
    var outline = false
    /// A small light face's rim, one device pixel wide, inside any die-cut edge (`BotLook.smallEdge`).
    var edge: Color? = nil
    @Environment(\.displayScale) private var displayScale

    private var bodyHex: String {
        let literal = color.trimmingCharacters(in: .whitespacesAndNewlines)
        return Color(botHex: literal) != nil ? literal : BotAvatarColors.presentation(color) ?? "#8b5cf6"
    }
    private var bodyAlpha: Double {
        bodyHex.count == 9 ? Double(UInt8(bodyHex.suffix(2), radix: 16) ?? 255) / 255 : 1
    }

    var body: some View {
        if bodyAlpha < 1 {
            // A translucent body is drawn as one layer so its slices don't stack, and the
            // eyes cut through it to the surface behind.
            ZStack {
                Color.clear
                if bodyAlpha > 0 {
                    Canvas { context, size in
                        paint(in: &context, size: size, body: .color(Color(botHex: String(bodyHex.prefix(7))) ?? .purple), eyes: false)
                    }
                    .compositingGroup()
                    .opacity(bodyAlpha)
                }
                if drawsEyes {
                    Canvas { context, size in
                        context.drawLayer { layer in
                            paint(in: &layer, size: size, body: .color(.black), eyes: true, cutsBody: true)
                        }
                    }
                }
            }
            .accessibilityHidden(true)
        } else {
            Canvas { context, size in
                paint(in: &context, size: size, body: .color(Color.botBody(color)), eyes: drawsEyes)
            }
            .accessibilityHidden(true)
        }
    }

    /// `cutsBody` erases the body's own pixels from the layer so only the eyes remain.
    private func paint(in context: inout GraphicsContext, size: CGSize, body: GraphicsContext.Shading,
                       eyes: Bool, cutsBody: Bool = false) {
        context.scaleBy(x: size.width / 100, y: size.height / 100)
        context.concatenate(frame.root.native)
        if !cutsBody {
            // Stroked under the fill, so only the outer half shows. Sticker's edge is one edge unit
            // (2.5 viewBox units); the rim inside it is one device pixel.
            let hairline = 2 * 100 / (max(size.width, 1) * max(displayScale, 1))
            for (ink, width) in [(outline ? Color.white : nil, 5.0), (edge, hairline)] {
                guard let ink else { continue }
                for case .slice(_, let identifier, let matrix) in frame.shapes {
                    guard let (path, _) = slice(identifier) else { continue }
                    var painter = context
                    painter.concatenate(matrix.native)
                    painter.stroke(path, with: .color(ink), style: StrokeStyle(lineWidth: width, lineCap: .round, lineJoin: .round))
                }
            }
        }
        for shape in frame.shapes {
            var painter = context
            switch shape {
            case .ribbon(_, let matrix, let ribbon):
                guard !cutsBody else { continue }
                painter.concatenate(matrix.native)
                painter.fill(ribbon.path.native, with: Self.shading(ribbon.gradient, fallback: ribbon.fill))
            case .slice(_, let identifier, let matrix):
                guard let (path, evenOdd) = slice(identifier) else { continue }
                painter.concatenate(matrix.native)
                if cutsBody { painter.blendMode = .destinationOut }
                painter.fill(path, with: body, style: FillStyle(eoFill: evenOdd))
            case .eye(_, let matrix, let mark):
                guard eyes else { continue }
                painter.concatenate(matrix.native)
                paint(mark, in: &painter)
            }
        }
    }

    /// Body slices come from the prepared asset; a state mark's parts travel with the frame.
    private func slice(_ identifier: String) -> (Path, Bool)? {
        if let path = asset.paths[identifier], let source = asset.source.paths[identifier] {
            return (path, source.evenOdd)
        }
        guard let source = frame.paths?[identifier] else { return nil }
        return (source.native, source.evenOdd)
    }

    static func shading(_ gradient: BotAvatarRenderFrame.Ribbon.Gradient, fallback: String) -> GraphicsContext.Shading {
        let colors = gradient.stops.compactMap { Color(botHex: $0) }
        guard colors.count == gradient.stops.count, colors.count > 1 else {
            return .color(Color(botHex: fallback) ?? colors.first ?? .clear)
        }
        let stops = colors.enumerated().map { index, color in
            Gradient.Stop(color: color, location: Double(index) / Double(colors.count - 1))
        }
        return .linearGradient(Gradient(stops: stops),
                               startPoint: CGPoint(x: gradient.x1, y: gradient.y1),
                               endPoint: CGPoint(x: gradient.x2, y: gradient.y2))
    }

    private func paint(_ mark: BotAvatarRenderFrame.EyeMark, in context: inout GraphicsContext) {
        let ink = GraphicsContext.Shading.color(eyeColor ?? Color.botEyes(on: color))
        switch mark {
        case .path(let path):
            // Waiting's slits and other filled eye outlines.
            context.fill(path.native, with: ink)
        case .pill(let x, let y, let width, let height, let radius):
            let rect = CGRect(x: x, y: y, width: width, height: height)
            context.fill(Path(roundedRect: rect, cornerRadius: min(radius, height / 2, width / 2)), with: ink)
        case .arc(let x0, let y0, let cx, let cy, let x1, let y1, let strokeWidth):
            var path = Path()
            path.move(to: CGPoint(x: x0, y: y0))
            path.addQuadCurve(to: CGPoint(x: x1, y: y1), control: CGPoint(x: cx, y: cy))
            context.stroke(path, with: ink, style: StrokeStyle(lineWidth: strokeWidth, lineCap: .round))
        }
    }
}
