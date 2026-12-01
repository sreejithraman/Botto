import SwiftUI
import BottoCore

/// The whole T3 app: one conversation surface, a spaces drawer over it, and Botto's page.
/// On iPhone a native tab bar holds the bot and its pinned spaces; tapping one opens it in place.
/// On iPad a floating rail holds them instead and widens into the sidebar; narrower than 600 pt, the iPad uses tabs.
/// There is no list to land on; launch opens the main space, or one that needs attention.
struct T3Workspace: View {
    let store: AppStore
    let presentation: WorkspacePresentation
    let rootCovered: Bool
    let onSettings: () -> Void

    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var editing = ComposerEditingHandle()
    @State private var outputs = T3OutputsModel()
    @State private var brainDrafts = T3BrainDrafts()
    @State private var freshDraft = T3FreshDraft()
    @State private var drawerOpen = false
    @GestureState private var drawerDrag: CGFloat = 0
    @State private var showsFresh = true
    @State private var showsBotto = false
    @State private var openedOutput: T3OutputFile?
    @State private var chatCovered = false
    @State private var openingChat: String?
    /// Which open owns `openingChat`: a superseded open, even of the same space, leaves the screen alone.
    @State private var openRequest: UUID?
    @State private var openingError: String?
    @State private var tabSelection: T3SpaceTab = .main
    /// The tab tapped last while another space was still opening; it opens next.
    @State private var nextTab: T3SpaceTab?
    /// The iPad's rail is showing, and whether its open sidebar sits beside the content rather than over it.
    @State private var railShown = false
    @State private var sidebarPushes = false
    @State private var launched = false
    @State private var pendingBottoDestination: (workspace: ObjectIdentifier, destination: BottoDestination)?
    /// First run holds the window until the bot is set up, through any reconnect in between.
    @State private var introducing = false

    private enum BottoDestination { case space(T3ChannelSummary), settings }

    private var artifactShown: Bool { presentation.artifact != nil }
    /// Anything above the conversation that should stop its reading, editing and toolbar actions.
    private var conversationCovered: Bool {
        drawerCovers || coveredOutsideDrawer
    }
    /// A sidebar that sits beside the content leaves it usable.
    private var drawerCovers: Bool { (drawerOpen || drawerDrag != 0) && !(railShown && sidebarPushes) }
    private var coveredOutsideDrawer: Bool { rootCovered || showsBotto || artifactShown || openedOutput != nil }
    private var chatActionsAvailable: Bool { !conversationCovered && !chatCovered && scenePhase == .active }
    private var showsChat: Bool { !showsFresh && store.selectedBot != nil && store.selectedT3ChannelID != nil }

    var body: some View {
        Group {
            if introducing, let bot = store.primaryT3Bot {
                T3FirstBotPage(store: store, bot: bot, onSettings: onSettings).transition(.opacity)
            } else {
                workspace
            }
        }
        .onChange(of: introduction, initial: true) { _, introduction in
            withAnimation(reduceMotion ? nil : .easeInOut(duration: 0.25)) {
                // Only a settled connection knows whether another device already set the bot up.
                introducing = introduction.needed && (introducing || introduction.settled)
            }
        }
        .background(BottoTheme.paper.ignoresSafeArea())
        .sheet(isPresented: $showsBotto, onDismiss: routeFromBotto) {
            BottoPage(store: store, outputs: outputs, drafts: brainDrafts, onOpenChat: { channel in
                store.retireHeldNotification()
                pendingBottoDestination = (ObjectIdentifier(store.chats), .space(channel))
                showsBotto = false
            }, onSettings: {
                store.retireHeldNotification()
                pendingBottoDestination = (ObjectIdentifier(store.chats), .settings)
                showsBotto = false
            })
        }
        .sheet(item: $openedOutput) { T3OutputPreview(store: store, output: $0) }
        .sheet(isPresented: artifactBinding) { artifactReader }
        .task(id: launchMode) {
            await decideLaunch()
        }
        .task(id: mayPreload) {
            guard mayPreload else { return }
            await outputs.load(store)
        }
        .task(id: mayPreload) {
            guard mayPreload else { return }
            await store.loadT3ModelsIfNeeded()
        }
        .onChange(of: store.notificationNavigationRevision) { _, _ in
            pendingBottoDestination = nil
            showsBotto = false
            openedOutput = nil
            nextTab = nil
            openRequest = nil
            openingChat = nil
            showConversation()
            // A sidebar beside the content stays, as it does for any space it opens.
            if !(railShown && sidebarPushes) { closeDrawerImmediately() }
        }
        .onChange(of: rootCovered) { _, covered in if covered { editing.cancel() } }
        .onChange(of: scenePhase) { _, phase in if phase != .active { editing.cancel() } }
    }

    private struct Introduction: Equatable {
        let needed: Bool
        let settled: Bool
    }

    private var introduction: Introduction {
        Introduction(needed: store.needsT3BotSetup, settled: store.isConnected && !store.isRefreshing)
    }

    private var workspace: some View {
        GeometryReader { geometry in
            let layout = T3ShellLayout(idiom: UIDevice.current.userInterfaceIdiom, width: geometry.size.width)
            Group {
                if layout == .tabs { phoneWorkspace(geometry) } else { railWorkspace }
            }
            .onChange(of: layout, initial: true) { _, layout in
                // The rail has no tabs, so a tab waiting to open would otherwise replay on a later open.
                if layout != .tabs { nextTab = nil }
                railShown = layout != .tabs
                sidebarPushes = layout == .rail(pushes: true)
            }
        }
    }

    // MARK: iPad

    private var railWorkspace: some View {
        T3SpaceRailShell(store: store, open: sidebarBinding, shownID: showsChat ? store.selectedT3ChannelID : nil,
                         openingID: openingChat, onOpen: openFromRail, onUnpin: unpin, onPinDrop: applyPinDrop) {
            NavigationStack { surface }
                .environment(\.t3Chrome, chrome(drawerButton: false))
                .environment(\.composerEditing, editing)
                .overlay(alignment: .top) {
                    if showsChat, !drawerOpen, let openingError {
                        InlineNotice(message: openingError) { self.openingError = nil }
                            .padding(.horizontal, 16).padding(.top, 56)
                    }
                }
        } sidebar: {
            T3ChatsDrawer(store: store, outputs: outputs, openingChatID: openingChat, error: $openingError,
                          isExposed: drawerOpen && !rootCovered && !showsBotto,
                          onOpen: open, onNewSpace: startFresh, onOpenFile: openFile,
                          // The shell animates its own fold, and moves nothing under Reduce Motion.
                          onBotto: { presentBotto() }, onSettings: openSettings, onClose: { drawerOpen = false },
                          style: .sidebar, onHome: startFresh, homeSelected: !showsChat)
        }
    }

    private var sidebarBinding: Binding<Bool> {
        Binding(get: { drawerOpen }, set: { open in
            if open {
                guard !rootCovered, !showsBotto, !chatCovered else { return }
                store.retireHeldNotification()
            }
            drawerOpen = open
        })
    }

    /// A rail pin for the space already showing does nothing, as its tab would; reopening it would cancel imports.
    private func openFromRail(_ channel: T3ChannelSummary) {
        if showsChat, store.selectedT3ChannelID == channel.id { return }
        open(channel)
    }

    private func applyPinDrop(_ id: String, _ drop: T3PinDrop) {
        BottoHaptics.shared.play(.selection)
        // A new try replaces an earlier pin notice.
        if openingError == T3ServiceError.pinOrderUnconfirmed.errorDescription { openingError = nil }
        Task {
            do { try await store.applyPinDrop(drop, to: id) }
            catch { openingError = error.localizedDescription }
        }
    }

    private func unpin(_ channel: T3ChannelSummary) {
        applyPinDrop(channel.id, .unpin)
    }

    // MARK: iPhone

    private func phoneWorkspace(_ geometry: GeometryProxy) -> some View {
        Group {
            let width = min(geometry.size.width * 0.86, 340)
            let progress = drawerProgress(width: width)
            ZStack(alignment: .leading) {
                shell
                    .environment(\.t3Chrome, chrome(drawerButton: true))
                    .environment(\.composerEditing, editing)
                    .accessibilityHidden(progress > 0)
                // Dragging the dimmed space closes the drawer; rows keep their own swipe actions.
                Color.black.opacity(0.28 * progress)
                    .ignoresSafeArea()
                    .allowsHitTesting(progress > 0)
                    .onTapGesture { setDrawer(open: false) }
                    .gesture(closeDrag(width: width))
                    .accessibilityHidden(true)
                T3ChatsDrawer(store: store, outputs: outputs, openingChatID: openingChat, error: $openingError,
                              isExposed: drawerOpen && !rootCovered && !showsBotto,
                              onOpen: open, onNewSpace: startFresh, onOpenFile: openFile,
                              onBotto: { presentBotto() }, onSettings: openSettings, onClose: { setDrawer(open: false) })
                    .frame(width: width)
                    .background(BottoTheme.paper.ignoresSafeArea())
                    .compositingGroup()
                    .shadow(color: .black.opacity(progress > 0 ? 0.12 : 0), radius: 24, x: 8)
                    .offset(x: (progress - 1) * (width + 32))
                    .accessibilityHidden(progress == 0)
                    // A closed drawer must not claim modality, or XCTest snapshots keep only it.
                    .accessibilityAddTraits(progress > 0 ? .isModal : [])
                    .accessibilityAction(.escape) { setDrawer(open: false) }
                // Keep the strip mounted until the drag settles or is cancelled.
                Color.clear.frame(width: 18).contentShape(Rectangle())
                    .gesture(openDrag(width: width))
                    .padding(.top, 110).padding(.bottom, 140)
                    .allowsHitTesting(!drawerOpen && !coveredOutsideDrawer)
                    .accessibilityHidden(true)
            }
        }
    }

    // MARK: Tabs

    private var spaceTabs: T3SpaceTabSet { T3SpaceTabSet(store.t3Channels) }
    /// The tab for what the surface shows: a pinned space's own tab, else the bot's.
    private var shownTab: T3SpaceTab { showsChat ? spaceTabs.tab(showing: store.selectedT3ChannelID) : .main }

    @ViewBuilder private var shell: some View {
        Group {
            let tabs = spaceTabs
            T3SpaceTabView(store: store, tabs: tabs, selection: $tabSelection, opening: coveredChannel(tabs),
                           onSelect: selectTab) {
                NavigationStack { surface }
            }
            .overlay(alignment: .top) {
                if showsChat, !drawerOpen, let openingError {
                    InlineNotice(message: openingError) { self.openingError = nil }
                        .padding(.horizontal, 16).padding(.top, 56)
                }
            }
            .onChange(of: shownTab, initial: true) { _, tab in
                if openingChat == nil { tabSelection = tab }
            }
            .onChange(of: openingChat) { _, id in
                guard id == nil else { return }
                if let tab = nextTab {
                    nextTab = nil
                    tabSelection = tab
                    selectTab(tab)
                } else {
                    tabSelection = shownTab
                }
            }
            // A pin removed elsewhere takes its tab away, perhaps the selected one or the one waiting to open.
            .onChange(of: tabs.pins.map(\.id)) { _, _ in
                let tabs = spaceTabs
                if let tab = nextTab, tabs.channel(for: tab) == nil { nextTab = nil }
                if tabs.channel(for: tabSelection) == nil {
                    tabSelection = nextTab ?? openingChat.map { tabs.tab(showing: $0) } ?? shownTab
                }
            }
        }
    }

    /// The space a tab is waiting on, so the surface under that tab is covered until it opens.
    private func coveredChannel(_ tabs: T3SpaceTabSet) -> T3ChannelSummary? {
        if let nextTab, let channel = tabs.channel(for: nextTab) { return channel }
        return openingChat.flatMap { id in store.t3Channels.first { $0.id == id } }
    }

    /// A tab tap opens its space. The bot's tab, tapped while it holds another space, returns to the main space.
    /// A tap while a space is still opening waits its turn; the latest one wins.
    private func selectTab(_ tab: T3SpaceTab) {
        if let openingChat {
            // Compare where the tap leads, not the tab: the bot's tab also holds unpinned spaces.
            nextTab = spaceTabs.channel(for: tab)?.id == openingChat ? nil : tab
            return
        }
        guard let channel = spaceTabs.channel(for: tab) else {
            tabSelection = shownTab
            return
        }
        if showsChat, store.selectedT3ChannelID == channel.id { return }
        open(channel)
    }

    // MARK: Surface

    @ViewBuilder private var surface: some View {
        if showsChat, let bot = store.selectedBot {
            ChatView(store: store, bot: bot, presentation: presentation,
                     isExposed: !conversationCovered, isEditingExposed: !conversationCovered,
                     importPaneVisible: !artifactShown, rootCovered: conversationCovered,
                     onLocalModalPresentation: { [renderedBotID = bot.id] covered in
                         guard store.selectedBotID == renderedBotID else { return }
                         chatCovered = covered
                     },
                     canPresentToolbar: { chatActionsAvailable }, canContinueEditing: { chatActionsAvailable })
                .id(bot.id)
                .bottoNavigationChrome()
                .navigationBarTitleDisplayMode(.inline)
        } else {
            T3FreshPage(store: store, form: freshDraft, namesSpace: launched,
                        isExposed: !conversationCovered && scenePhase == .active,
                        onOpenChat: open, onDraft: {
                            store.retireHeldNotification()
                            launched = true
                        }, onStarted: showConversation)
                .safeAreaInset(edge: .top) {
                    if !drawerOpen, let openingError {
                        InlineNotice(message: openingError) { self.openingError = nil }.padding(.horizontal, 20)
                    }
                }
                .safeAreaInset(edge: .bottom) {
                    if let notice = store.notice {
                        InlineNotice(message: notice) { store.notice = nil }
                            .padding(.horizontal, 16)
                    }
                }
                .bottoNavigationChrome()
                .navigationBarTitleDisplayMode(.inline)
        }
    }

    /// The iPad's rail opens the sidebar itself, so its conversations carry no Spaces button.
    private func chrome(drawerButton: Bool) -> T3ChromeActions {
        var openDrawer: (@MainActor () -> Void)?
        if drawerButton { openDrawer = { setDrawer(open: true) } }
        return T3ChromeActions(openDrawer: openDrawer, newSpace: startFresh, openBotto: { presentBotto() })
    }

    // MARK: Drawer motion

    private func drawerProgress(width: CGFloat) -> CGFloat {
        let base: CGFloat = drawerOpen ? 1 : 0
        return min(1, max(0, base + drawerDrag / width))
    }

    private var drawerAnimation: Animation {
        reduceMotion ? .easeOut(duration: 0.16) : .spring(duration: 0.38, bounce: 0.12)
    }

    private func setDrawer(open: Bool) {
        if open {
            guard !rootCovered, !showsBotto, !chatCovered else { return }
            store.retireHeldNotification()
            editing.cancel()
            BottoHaptics.shared.play(.surface)
        }
        withAnimation(drawerAnimation) {
            drawerOpen = open
        }
    }

    private func closeDrawerImmediately() {
        drawerOpen = false
    }

    private func openDrag(width: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 12, coordinateSpace: .global)
            .updating($drawerDrag) { value, drag, _ in
                guard value.translation.width > 0, abs(value.translation.width) > abs(value.translation.height) else { return }
                drag = min(width, value.translation.width)
            }
            .onEnded { value in
                guard abs(value.translation.width) > abs(value.translation.height) else { return }
                let open = value.predictedEndTranslation.width > width * 0.4 || value.translation.width > width * 0.5
                if open { setDrawer(open: true) }
            }
    }

    private func closeDrag(width: CGFloat) -> some Gesture {
        DragGesture(minimumDistance: 16, coordinateSpace: .global)
            .updating($drawerDrag) { value, drag, _ in
                guard drawerOpen, value.translation.width < 0,
                      abs(value.translation.width) > abs(value.translation.height) else { return }
                drag = max(-width, value.translation.width)
            }
            .onEnded { value in
                guard drawerOpen else { return }
                let close = value.predictedEndTranslation.width < -width * 0.35 || value.translation.width < -width * 0.5
                setDrawer(open: !close)
            }
    }

    // MARK: Navigation

    private var mayPreload: Bool { store.isConnected && !rootCovered }

    private var launchReady: Bool {
        guard !conversationCovered, openingChat == nil, store.primaryT3Bot != nil else { return false }
        // First run ends here too, once the bot has a name.
        guard !(store.isConnected && store.needsT3BotSetup) else { return false }
        return T3ChatShelf.spaces(store.t3Channels).main != nil || introduction.settled
            || (store.link == .offline && !store.t3Channels.isEmpty)
    }

    private enum LaunchMode { case waiting, automatic, notification }

    private var launchMode: LaunchMode {
        guard store.hasStarted || store.isDemo else { return .waiting }
        if store.t3NotificationOwnsLaunch { return .notification }
        return launchReady ? .automatic : .waiting
    }

    /// Open a space that needs you or is busy, otherwise the main space. The new-space page only stands in
    /// while a first connection finds the main space, or when the host can't hold one yet.
    private func decideLaunch() async {
        guard !launched else { return }
        switch launchMode {
        case .waiting: return
        case .notification:
            launched = true
            if store.selectedT3ChannelID != nil { showConversation() }
            return
        case .automatic: break
        }
        guard let initial = T3ChatShelf.initialSpace(store.t3Channels) else {
            launched = true
            return
        }
        let opened = await store.openT3Channel(initial)
        guard !Task.isCancelled, !launched, freshDraft.message.isEmpty else { return }
        if opened { showConversation() }
        else { reportOpenFailure() }
    }

    private func open(_ channel: T3ChannelSummary) {
        guard openingChat == nil else { return }
        store.retireHeldNotification()
        let workspace = store.chats
        store.t3ComposerRequest = nil
        let request = UUID()
        openRequest = request
        openingChat = channel.id
        openingError = nil
        Task {
            let opened = await store.openT3Channel(channel)
            guard openRequest == request, openingChat == channel.id else { return }
            openRequest = nil
            openingChat = nil
            guard store.chats === workspace else { return }
            if opened {
                showConversation()
                closeCoveringDrawer()
            } else {
                reportOpenFailure()
            }
        }
    }

    private func showConversation() {
        launched = true
        showsFresh = false
        openingError = nil
        presentation.didChooseConversation()
    }

    private func reportOpenFailure() {
        openingError = store.isConnected ? String(localized: "That space didn’t open. Try again.")
            : String(localized: "Connect to open this space.")
    }

    private func routeFromBotto() {
        guard let pending = pendingBottoDestination else { return }
        pendingBottoDestination = nil
        guard pending.workspace == ObjectIdentifier(store.chats), !rootCovered, !store.showsConnection else { return }
        switch pending.destination {
        case .space(let channel): open(channel)
        case .settings: onSettings()
        }
    }

    private func startFresh() {
        store.retireHeldNotification()
        editing.cancel()
        store.t3ComposerRequest = nil
        // While a space opens, navigation waits for it, as the panel's rows do: an abandoned open would still
        // select and mark read a space nobody saw.
        guard openingChat == nil else { return }
        launched = true
        openingError = nil
        showsFresh = true
        closeCoveringDrawer()
    }

    /// A panel over the content closes once it has done its job; a sidebar beside it stays.
    private func closeCoveringDrawer() {
        if !(railShown && sidebarPushes) { setDrawer(open: false) }
    }

    private func presentBotto() {
        guard !rootCovered else { return }
        store.retireHeldNotification()
        editing.cancel()
        closeDrawerImmediately()
        showsBotto = true
    }

    private func openFile(_ output: T3OutputFile) {
        store.retireHeldNotification()
        editing.cancel()
        openedOutput = output
    }

    private func openSettings() {
        closeDrawerImmediately()
        onSettings()
    }

    // MARK: Files from a space

    private var artifactBinding: Binding<Bool> {
        Binding(get: { presentation.artifact != nil }, set: { shown in
            guard !shown, let session = presentation.artifact else { return }
            presentation.closeArtifact(id: session.id)
        })
    }

    @ViewBuilder private var artifactReader: some View {
        if let session = presentation.artifact {
            let revision = presentation.revision
            let active = scenePhase == .active && !rootCovered
            ArtifactPreview(session: session, isActive: active, holdsOutput: scenePhase != .background,
                onClose: {
                    guard presentation.acceptsArtifactCallback(id: session.id, revision: revision) else { return }
                    presentation.closeArtifact(id: session.id)
                }, onRetry: {
                    presentation.retryArtifact(id: session.id, revision: revision, canPresent: { active })
                }, canPresentOutput: {
                    active && presentation.acceptsArtifactCallback(id: session.id, revision: revision)
                }, connectionFeedback: session.requiresConnection && !store.isConnected
                    ? AnyView(ConnectionStatusView(store: store)) : nil,
                pages: session.page.map { page in
                    ArtifactPages(index: page.index, count: page.count, session: presentation.artifactSession(atPage:)) { step in
                        guard active, presentation.acceptsArtifactCallback(id: session.id, revision: revision) else { return false }
                        return presentation.moveArtifact(by: step, id: session.id, store: store)
                    }
                })
                .id(session.readerID)
                .background(BottoTheme.paper)
                .interactiveDismissDisabled(session.isPresentingOutput)
                .presentationDetents([.large])
        }
    }
}
