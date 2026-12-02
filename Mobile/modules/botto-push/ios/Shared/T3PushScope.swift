// Vendored from Sources/BottoCore/T3/T3PushObserver.swift.
import Foundation

public struct T3PushScope: Codable, Equatable, Sendable {
    public let environmentID: String
    public let projectID: String

    public init(environmentID: String, projectID: String) {
        self.environmentID = environmentID
        self.projectID = projectID
    }

    public static func == (lhs: Self, rhs: Self) -> Bool {
        lhs.environmentID.utf8.elementsEqual(rhs.environmentID.utf8) &&
            lhs.projectID.utf8.elementsEqual(rhs.projectID.utf8)
    }

    public func destination(spaceID: String) -> PushDestination {
        PushDestination(profileID: projectID, rootID: spaceID, storedID: spaceID)
    }
}
