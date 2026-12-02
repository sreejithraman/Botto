import ExpoModulesCore

struct PreviewDocument: Record {
    @Field var occurrence = ""
    @Field var offset = 0
    @Field var format = ""
    @Field var source = ""
    @Field var raw = ""
    @Field var initialHeight: Double?
}

public final class BottoRichContentModule: Module {
    public func definition() -> ModuleDefinition {
        Name("BottoRichContent")
        View(BottoRichView.self) {
            Prop("document") { (view, document: PreviewDocument?) in
                view.preview.document = document.map {
                    NativeReplyDocument(occurrence: $0.occurrence, offset: $0.offset, format: $0.format,
                                        source: $0.source, raw: $0.raw, initialHeight: $0.initialHeight)
                }
            }
            Prop("expanded") { (view, expanded: Bool) in view.preview.expanded = expanded }
            OnViewDidUpdateProps { (view: BottoRichView) in view.preview.applyDocument() }
        }
        View(FileViewportView.self) { Events("onExposure") }
    }
}
