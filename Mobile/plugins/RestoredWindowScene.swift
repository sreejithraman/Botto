  public override func application(
    _ application: UIApplication,
    willFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NotificationCenter.default.addObserver(
      self, selector: #selector(connectRestoredWindow(_:)), name: UIScene.willConnectNotification, object: nil
    )
    return super.application(application, willFinishLaunchingWithOptions: launchOptions)
  }

  // On each cold launch UIKit reconnects the saved session with its archived delegate.
  // That delegate receives the original launch inputs before this notification (W101).
  @objc private func connectRestoredWindow(_ notification: Notification) {
    guard let scene = notification.object as? UIWindowScene,
          scene.session.role == .windowApplication,
          !(scene.delegate is ExpoAppSceneDelegate),
          let factory = reactNativeFactory else { return }

    let delegate = RestoredSceneDelegate()
    scene.delegate = delegate
    let restoredWindow = UIWindow(windowScene: scene)
    delegate.window = restoredWindow
    window = restoredWindow
    factory.startReactNative(
      withModuleName: reactNativeFactoryModuleName,
      in: restoredWindow,
      initialProperties: delegate.initialProperties,
      launchOptions: nil
    )
  }

  private final class RestoredSceneDelegate: SceneDelegate {
    override func scene(
      _ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions
    ) {
      // The notification may already have started React in this window.
      guard window == nil else { return }
      super.scene(scene, willConnectTo: session, options: connectionOptions)
    }
  }
