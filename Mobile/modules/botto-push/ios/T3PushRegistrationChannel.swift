// Vendored from Sources/BottoCore/T3/T3PushRegistration.swift.
import CryptoKit
import Foundation
import Network

/// One length-prefixed exchange with a device-bound AES-GCM capability. Responses
/// authenticate the request nonce, so an old acknowledgment can't confirm a new write.
public enum T3PushRegistrationChannel {
    private static let queue = DispatchQueue(label: "botto.t3.push-registration")
    private static let frameLimit = 4_096

    public static func send(_ value: T3PushRegistration, invitation: T3PushInvitation) async throws -> T3PushRegistrationReply {
        guard let port = NWEndpoint.Port(rawValue: invitation.port) else { throw T3PushRegistrationError.invalidCode }
        let connection = NWConnection(host: NWEndpoint.Host(invitation.host), port: port, using: .tcp)
        let request = try seal(value, secret: invitation.secret, context: requestContext(invitation.deviceID))
        let expiry = UInt32(clamping: invitation.expiresAt).bigEndian
        let header = Data(invitation.deviceID.utf8) + withUnsafeBytes(of: expiry) { Data($0) }
        let frame = header + request
        connection.start(queue: queue)
        return try await exchange(connection) {
            try await write(frame, to: connection)
            let reply = try await read(from: connection)
            return try open(reply, as: T3PushRegistrationReply.self, secret: invitation.secret,
                            context: responseContext(invitation.deviceID, request: request))
        }
    }

    private static func requestContext(_ id: String) -> Data { Data("botto-t3-push-request-v1:\(id)".utf8) }

    private static func responseContext(_ id: String, request: Data) -> Data {
        Data("botto-t3-push-response-v1:\(id):".utf8) + request.prefix(12)
    }

    private static func seal(_ value: some Encodable, secret: Data, context: Data) throws -> Data {
        let encoded = try JSONEncoder().encode(value)
        guard let combined = try AES.GCM.seal(encoded, using: SymmetricKey(data: secret),
                                              authenticating: context).combined else { throw PushError.invalidPayload }
        return combined
    }

    private static func open<Value: Decodable>(_ data: Data, as type: Value.Type, secret: Data, context: Data) throws -> Value {
        let clear = try AES.GCM.open(AES.GCM.SealedBox(combined: data), using: SymmetricKey(data: secret), authenticating: context)
        return try JSONDecoder().decode(type, from: clear)
    }

    private static func exchange<Value: Sendable>(_ connection: NWConnection,
                                                   operation: () async throws -> Value) async throws -> Value {
        let timeout = Task {
            try await Task.sleep(for: .seconds(15))
            connection.cancel()
        }
        defer { timeout.cancel(); connection.cancel() }
        return try await withTaskCancellationHandler {
            do { return try await operation() }
            catch { throw T3PushRegistrationError.bridgeUnavailable }
        } onCancel: {
            connection.cancel()
        }
    }

    private static func read(from connection: NWConnection) async throws -> Data {
        let header = try await receive(2, from: connection)
        let size = header.reduce(0) { ($0 << 8) | Int($1) }
        guard (28...frameLimit).contains(size) else { throw PushError.invalidPayload }
        return try await receive(size, from: connection)
    }

    private static func receive(_ length: Int, from connection: NWConnection) async throws -> Data {
        try await withCheckedThrowingContinuation { continuation in
            connection.receive(minimumIncompleteLength: length, maximumLength: length) { data, _, _, error in
                if let data, data.count == length { continuation.resume(returning: data) }
                else { continuation.resume(throwing: error ?? T3PushRegistrationError.bridgeUnavailable) }
            }
        }
    }

    private static func write(_ frame: Data, to connection: NWConnection) async throws {
        guard frame.count <= frameLimit else { throw PushError.invalidPayload }
        let bytes = Data([UInt8(frame.count >> 8), UInt8(frame.count & 255)]) + frame
        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            connection.send(content: bytes, completion: .contentProcessed { error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume() }
            })
        }
    }
}
