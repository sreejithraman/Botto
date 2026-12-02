import ExpoModulesCore
import Foundation

public final class BottoDemoLaunchModule: Module {
    public func definition() -> ModuleDefinition {
        Name("BottoDemoLaunch")
        Constant("isDemoLaunch") {
            #if targetEnvironment(simulator)
            ProcessInfo.processInfo.arguments.contains("--demo")
            #else
            false
            #endif
        }
    }
}
