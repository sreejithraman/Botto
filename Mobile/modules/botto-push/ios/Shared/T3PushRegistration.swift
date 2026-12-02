// Vendored from Sources/BottoCore/T3/T3PushRegistration.swift.
import CryptoKit
import Foundation

public enum T3PushRegistrationError: String, LocalizedError, Sendable {
    case invalidCode, wrongMac, bridgeUnavailable, relayUnavailable, expiredCode, targetRetired

    public var errorDescription: String? {
        switch self {
        case .invalidCode: "Copy a notification code from Botto on your Mac."
        case .wrongMac: "This code belongs to a different Botto workspace."
        case .bridgeUnavailable: "Botto couldn’t reach the notification bridge. Check that your Mac is awake and reachable."
        case .relayUnavailable: "Your Mac couldn’t confirm the notification change with the relay. Try again."
        case .expiredCode: "Copy a fresh notification code from Botto on your Mac."
        case .targetRetired: "This iPhone’s notification address is no longer active. Use a fresh code to turn notifications back on."
        }
    }
}

public struct T3PushInvitation: Codable, Equatable, Sendable {
    public let host: String
    public let port: UInt16
    public let scope: T3PushScope
    public let deviceID: String
    public let expiresAt: Int
    public let secret: Data

    public init(host: String, port: UInt16, scope: T3PushScope, deviceID: String, expiresAt: Int, secret: Data) {
        self.host = host
        self.port = port
        self.scope = scope
        self.deviceID = deviceID
        self.expiresAt = expiresAt
        self.secret = secret
    }

    public init(code: String) throws {
        let code = code.trimmingCharacters(in: .whitespacesAndNewlines)
        let prefix = "botto-push-v1."
        guard code.utf8.count <= 4_096, code.hasPrefix(prefix),
              let data = Data(base64Encoded: String(code.dropFirst(prefix.count))),
              let value = try? JSONDecoder().decode(Self.self, from: data), value.isValid else {
            throw T3PushRegistrationError.invalidCode
        }
        self = value
    }

    var isValid: Bool {
        PushEnvelope.validHex(deviceID, count: 32) && secret.count == 32
            && (1...Int(UInt32.max)).contains(expiresAt)
            && port != 0 && !host.isEmpty && host.utf8.count <= 253
    }

    public func code() throws -> String {
        "botto-push-v1." + (try JSONEncoder().encode(self)).base64EncodedString()
    }

    // Domain separation keeps the AES key shared with the extension independent of the wire key.
    public var previewKey: Data { Self.previewKey(secret: secret) }

    public static func previewKey(secret: Data) -> Data {
        let key = HKDF<SHA256>.deriveKey(inputKeyMaterial: SymmetricKey(data: secret),
            info: Data("botto-t3-apns-preview-v1".utf8), outputByteCount: 32)
        return key.withUnsafeBytes { Data($0) }
    }
}

public struct T3PushRegistration: Codable, Equatable, Sendable {
    public struct Target: Codable, Equatable, Sendable {
        public let token: String
        public let bundleID: String
        public let environment: PushEnvironment

        public init(token: String, bundleID: String, environment: PushEnvironment) {
            self.token = token
            self.bundleID = bundleID
            self.environment = environment
        }

        public var isValid: Bool {
            (32...512).contains(token.utf8.count) && token.utf8.count.isMultiple(of: 2)
                && PushEnvelope.validHex(token, count: token.utf8.count)
                && bundleID.utf8.count <= 200
                && bundleID.range(of: #"^[A-Za-z0-9][A-Za-z0-9.-]+$"#, options: .regularExpression) != nil
        }
    }

    public let scope: T3PushScope
    public let generation: Int
    /// Nil revokes this device ID permanently.
    public let target: Target?

    public init(scope: T3PushScope, generation: Int, target: Target?) {
        self.scope = scope
        self.generation = generation
        self.target = target
    }
}

public struct T3PushRegistrationReply: Codable, Equatable, Sendable {
    public enum Status: String, Codable, Sendable { case registered, removed, retry, differentWorkspace, retired }
    public let status: Status
    public let installationID: String
    public init(_ status: Status, installationID: String) {
        self.status = status
        self.installationID = installationID
    }
}
