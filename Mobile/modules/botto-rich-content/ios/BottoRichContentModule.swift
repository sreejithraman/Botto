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
            Prop("paused") { (view, paused: Bool) in view.paused = paused }
            Prop("document") { (view, document: PreviewDocument?) in view.document = document }
            Prop("expanded") { (view, expanded: Bool) in view.expanded = expanded }
            OnViewDidUpdateProps { (view: BottoRichView) in view.applyDocument() }
        }
        View(FileViewportView.self) { Events("onExposure") }
    }
}
