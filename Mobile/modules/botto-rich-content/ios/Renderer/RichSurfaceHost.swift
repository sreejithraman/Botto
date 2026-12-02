import SwiftUI
import WebKit

@MainActor @Observable private final class SurfaceState {
    var visible = false
    var retired = false
}

final class RichSurfaceHost: UIHostingController<AnyView> {
    let exact: ExactReplyBlock
    let occurrence: Data
    let expanded: Bool
    let hint: CGFloat?
    private let scope: RichReplyPresentations
    private let state = SurfaceState()
    private let renderer = RichContentRenderer()
    var heightChanged: ((CGFloat) -> Void)?
    var visible: Bool {
        get { state.visible }
        set {
            guard state.visible != newValue else { return }
            state.visible = newValue
            if !newValue { renderer.deactivate() }
        }
    }

    init(block: ReplyContent.Block, scope: RichReplyPresentations, occurrence: Data, expanded: Bool, hint: CGFloat?, retainedHeight: CGFloat?) {
        self.scope = scope
        exact = ExactReplyBlock(block)
        scope.install(exact, occurrence: occurrence)
        self.occurrence = occurrence
        self.expanded = expanded
        self.hint = hint
        super.init(rootView: AnyView(EmptyView()))
        safeAreaRegions = []
        rootView = AnyView(RichSurface(block: block, context: .chat(scope, occurrence, exact), renderer: renderer,
                                       state: state, expanded: expanded, hint: hint, retainedHeight: retainedHeight) { [weak self] height in
            self?.heightChanged?(height)
        })
        view.backgroundColor = .clear
    }

    @available(*, unavailable) required init?(coder: NSCoder) { fatalError() }

    func retire() {
        state.retired = true
        scope.remove(exact, occurrence: occurrence)
        renderer.stop()
        heightChanged = nil
    }
}

private struct RichSurface: View {
    let block: ReplyContent.Block
    let context: RichReplyContext
    let renderer: RichContentRenderer
    let state: SurfaceState
    let expanded: Bool
    let hint: CGFloat?
    let retainedHeight: CGFloat?
    let heightChanged: (CGFloat) -> Void
    @State private var started = false
    @Environment(\.colorScheme) private var scheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private struct Request: Equatable {
        let active: Bool
        let dark: Bool
        let reduceMotion: Bool
        let width: CGFloat
        let viewport: CGFloat?
    }

    var body: some View {
        GeometryReader { geometry in
            let diagram = block.previewFormat != .html
            let controls = diagram ? DiagramImageView.controlsHeight : 0
            let request = Request(active: state.visible && !state.retired,
                                  dark: scheme == .dark, reduceMotion: reduceMotion, width: geometry.size.width,
                                  viewport: expanded ? max(1, geometry.size.height - controls) : nil)
            let layout = diagram ? DiagramLayout(dark: request.dark, reduceMotion: reduceMotion, width: request.width,
                                                 viewportHeight: request.viewport) : nil
            let pixels = layout.flatMap { context.lookup(block, layout: $0) }
                ?? renderer.diagramPresentation(for: block, dark: request.dark, reduceMotion: reduceMotion,
                                                width: request.width, viewportHeight: request.viewport)
            let height = pixels.map { $0.height + controls } ?? (!started && renderer.state == .idle
                ? retainedHeight ?? ((hint ?? renderer.height) + controls)
                : renderer.height + controls)
            ZStack(alignment: .topLeading) {
                if let pixels {
                    DiagramImageView(presentation: pixels, block: block).id(ObjectIdentifier(pixels))
                } else {
                    if let web = renderer.webView {
                        RichWebView(web: web).id(ObjectIdentifier(web))
                            .frame(height: max(1, geometry.size.height - controls))
                    }
                    if renderer.state != .ready || diagram {
                        VStack(alignment: .leading, spacing: 8) {
                            if case .failed(let message) = renderer.state { Text(message).font(.callout) }
                            else if expanded && renderer.state == .loading { ProgressView("Loading preview") }
                            Text(block.source).font(.system(.caption, design: .monospaced)).lineLimit(6).textSelection(.enabled)
                        }
                        .padding().frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                        .background(.background)
                    }
                }
            }
            .frame(width: geometry.size.width, height: geometry.size.height)
            .background(.background, in: RoundedRectangle(cornerRadius: 12))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(.secondary.opacity(0.2)))
            .onChange(of: height, initial: true) { _, next in if request.width > 0 { heightChanged(next) } }
            .task(id: request) {
                guard request.active, !state.retired, request.width > 0 else { renderer.deactivate(); return }
                started = true
                await renderer.load(block, context: context, dark: request.dark, reduceMotion: reduceMotion,
                                    diagramWidth: diagram ? request.width : nil, diagramViewportHeight: request.viewport,
                                    initialHeight: retainedHeight ?? hint)
            }
        }
    }
}

private struct RichWebView: UIViewRepresentable {
    let web: WKWebView
    func makeUIView(context: Context) -> WKWebView { web }
    func updateUIView(_ view: WKWebView, context: Context) {}
}
