  public override func application(
    _ application: UIApplication,
    willFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    NotificationCenter.default.addObserver(
      self, selector: #selector(connectRestoredWindow(_:)), name: UIScene.willConnectNotification, object: nil
    )
    return super.application(application, willFinishLaunchingWithOptions: launchOptions)
  }

  // UIKit reconnects saved sessions with their archived delegate, bypassing the scene manifest.
  @objc private func connectRestoredWindow(_ notification: Notification) {
    guard let scene = notification.object as? UIWindowScene,
          scene.session.role == .windowApplication,
          !(scene.delegate is ExpoAppSceneDelegate),
          let factory = reactNativeFactory else { return }

    let delegate = SceneDelegate()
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
