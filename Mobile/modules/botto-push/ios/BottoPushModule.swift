import ExpoModulesCore
import Foundation

public final class BottoPushModule: Module {
    public func definition() -> ModuleDefinition {
        Name("BottoPush")

        Function("loadPairings") { () throws -> String in
            try Self.withVault { try Self.encode(PushPairingVault.loadT3()) }
        }

        Function("savePairings") { (json: String) in
            let pairings = try Self.decode([T3PushPairing].self, json)
            try Self.withVault { try PushPairingVault.saveT3(pairings) }
        }

        Function("retireLegacyPairing") {
            try Self.withVault { try PushPairingVault.retireLegacyPairing() }
        }

        Function("parseInvitation") { (code: String) throws -> String in
            do {
                return try Self.encode(T3PushInvitation(code: code))
            } catch let error as T3PushRegistrationError {
                throw Self.registrationException(error)
            }
        }

        Function("registrationTarget") { (token: String) throws -> String in
            let environment = Bundle.main.object(forInfoDictionaryKey: "BottoPushEnvironment") as? String
            let target = T3PushRegistration.Target(
                token: token,
                bundleID: Bundle.main.bundleIdentifier ?? "com.sree.botto",
                environment: PushEnvironment(rawValue: environment ?? "") ?? .sandbox
            )
            guard target.isValid else { throw Self.pushException(.tokenUnavailable) }
            return try Self.encode(target)
        }

        AsyncFunction("sendRegistration") { (registrationJSON: String, invitationJSON: String) async throws -> String in
            let registration = try Self.decode(T3PushRegistration.self, registrationJSON)
            let invitation = try Self.decode(T3PushInvitation.self, invitationJSON)
            guard invitation.isValid else {
                throw Self.registrationException(.invalidCode)
            }
            guard registration.scope == invitation.scope else {
                throw Self.registrationException(.wrongMac)
            }
            guard registration.generation > 0, registration.target?.isValid != false else {
                throw Self.pushException(.invalidPayload)
            }
            do {
                return try Self.encode(await T3PushRegistrationChannel.send(registration, invitation: invitation))
            } catch let error as T3PushRegistrationError {
                throw Self.registrationException(error)
            }
        }

        Function("decryptNotification") { (payloadJSON: String, scopeJSON: String, allowExpired: Bool) throws -> String? in
            guard let userInfo = (try? JSONSerialization.jsonObject(with: Data(payloadJSON.utf8))) as? [String: Any],
                  let envelope = try? PushEnvelope.parse(userInfo: userInfo),
                  let pairings = try? PushPairingVault.loadT3() else { return nil }
            let scope = try Self.decode(T3PushScope.self, scopeJSON)
            guard let pairing = pairings.first(where: { $0.invitation.scope == scope && $0.registration.target != nil }),
                  let preview = pairing.preview(envelope, allowExpired: allowExpired) else { return nil }
            return try Self.encode(NotificationDestination(
                installationID: envelope.installationID, deviceID: envelope.deviceID, destination: preview.destination
            ))
        }
    }

    private static func encode(_ value: some Encodable) throws -> String {
        String(decoding: try JSONEncoder().encode(value), as: UTF8.self)
    }

    private static func decode<Value: Decodable>(_ type: Value.Type, _ json: String) throws -> Value {
        do { return try JSONDecoder().decode(type, from: Data(json.utf8)) }
        catch { throw pushException(.invalidPayload) }
    }

    private static func withVault<Value>(_ operation: () throws -> Value) throws -> Value {
        do { return try operation() }
        catch let error as PushError { throw pushException(error) }
    }

    private static func pushException(_ error: PushError) -> Exception {
        Exception(name: "BottoPushError", description: error.localizedDescription, code: error.rawValue)
    }

    private static func registrationException(_ error: T3PushRegistrationError) -> Exception {
        Exception(name: "BottoPushRegistrationError", description: error.localizedDescription, code: error.rawValue)
    }

    private struct NotificationDestination: Encodable {
        let installationID: String
        let deviceID: String
        let destination: PushDestination
    }
}
