import type { ConnectionConfiguration } from "@botto/core/pairing";
import type { CredentialStore } from "@botto/core/t3";
import * as Notifications from "expo-notifications";
import {
  createContext, type PropsWithChildren, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore,
} from "react";
import { AppState } from "react-native";
import BottoPush, { type PushScope } from "../../modules/botto-push";
import { NotificationCoordinator, sameScope } from "./coordinator";
import { NotificationNavigation, type NotificationWorkspace } from "./navigation";

export interface NotificationConnection {
  readonly configuration?: ConnectionConfiguration;
  readonly credentials: CredentialStore;
  /** The setup owner can leave the old service once its credential has been cleared. */
  onForget(): void;
}

function apnsToken(token: Notifications.DevicePushToken): string | undefined {
  const data = token.data;
  return token.type === "ios" && typeof data === "string" && /^(?:[0-9a-f]{2}){16,256}$/i.test(data)
    ? data.toLowerCase()
    : undefined;
}

async function deviceToken(): Promise<string> {
  const unavailable = "Botto couldn’t get an APNs device token. Try again.";
  let deadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_, reject) => {
      deadline = setTimeout(() => reject(new Error(unavailable)), 15_000);
    });
    const token = apnsToken(await Promise.race([Notifications.getDevicePushTokenAsync(), timeout]));
    if (!token) throw new Error(unavailable);
    return token;
  } catch {
    throw new Error(unavailable);
  } finally {
    clearTimeout(deadline);
  }
}

function createCoordinator() {
  return new NotificationCoordinator({
    load: BottoPush.loadPairings,
    save: BottoPush.savePairings,
    parseInvitation: BottoPush.parseInvitation,
    registrationTarget: BottoPush.registrationTarget,
    send: BottoPush.sendRegistration,
    requestPermission: async () => (await Notifications.requestPermissionsAsync()).granted,
    deviceToken,
  });
}

function pushPayload({ trigger }: Notifications.NotificationRequest) {
  // SDK 58 serializes the full APNs userInfo here; content.data contains only userInfo.body.
  return trigger && typeof trigger === "object" && "type" in trigger && trigger.type === "push" ? trigger.payload : undefined;
}

function authenticate(payload: Record<string, unknown>, scope: PushScope, allowExpired: boolean) {
  try {
    return BottoPush.decryptNotification(payload, scope, allowExpired)?.destination;
  } catch {
    return undefined;
  }
}

interface NotificationContextValue {
  readonly coordinator: NotificationCoordinator;
  readonly connection?: NotificationConnection;
  readonly scope?: PushScope;
  forgetConnection(): Promise<boolean>;
  showSpace(id: string): () => void;
}

const NotificationContext = createContext<NotificationContextValue | null>(null);

export function NotificationsProvider({ connection, workspace, children }: PropsWithChildren<{
  connection?: NotificationConnection;
  workspace: Omit<NotificationWorkspace, "scope">;
}>) {
  const [coordinator] = useState(createCoordinator);
  const [active, setActive] = useState(AppState.currentState === "active");
  const visible = useRef<{ id: string } | undefined>(undefined);
  const pairing = connection?.configuration?.t3;
  const environmentID = pairing?.environmentID;
  const projectID = pairing?.projectID;
  const scope = environmentID && projectID ? { environmentID, projectID } : undefined;
  const current = useRef({ connection, workspace: { ...workspace, scope, ready: workspace.ready && active } });
  useLayoutEffect(() => {
    current.current = { connection, workspace: { ...workspace, scope, ready: workspace.ready && active } };
    return () => {
      current.current = { connection: undefined, workspace: { ...workspace, scope: undefined, ready: false } };
    };
  });

  const [navigation] = useState(() => new NotificationNavigation(
    () => current.current.workspace,
    (payload, scope) => authenticate(payload, scope, true),
  ));

  useEffect(() => {
    let lastRequest: string | undefined;
    const receive = (response: Notifications.NotificationResponse) => {
      const { request } = response.notification;
      if (request.identifier === lastRequest) return;
      lastRequest = request.identifier;
      if (Notifications.getLastNotificationResponse()?.notification.request.identifier === request.identifier) {
        Notifications.clearLastNotificationResponse();
      }
      const payload = pushPayload(request);
      if (payload && response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER) {
        navigation.admit(payload);
        void navigation.resume();
      }
    };

    Notifications.setNotificationHandler({
      async handleNotification({ request }) {
        const { scope, ready } = current.current.workspace;
        const payload = pushPayload(request);
        const destination = payload && scope && authenticate(payload, scope, false);
        const showingSpace = ready && destination && destination.stored_id === visible.current?.id;
        const present = Boolean(destination && !showingSpace);
        return { shouldShowBanner: present, shouldShowList: present, shouldPlaySound: present, shouldSetBadge: false };
      },
    });
    const responses = Notifications.addNotificationResponseReceivedListener(receive);
    const last = Notifications.getLastNotificationResponse();
    if (last) receive(last);
    const tokens = Notifications.addPushTokenListener((token) => {
      const raw = apnsToken(token);
      if (raw) void coordinator.didRegister(raw, current.current.workspace.scope);
    });
    const state = AppState.addEventListener("change", (value) => setActive(value === "active"));
    return () => {
      navigation.cancel();
      state.remove();
      tokens.remove();
      responses.remove();
      Notifications.setNotificationHandler(null);
    };
  }, [coordinator, navigation]);

  useEffect(() => {
    if (active) void navigation.resume();
  }, [active, workspace.ready, workspace.service, environmentID, projectID, navigation]);

  const credentials = connection?.credentials;
  useEffect(() => {
    if (!active || !credentials) return;
    try { BottoPush.retireLegacyPairing(); } catch { /* The Keychain may still be locked. Retry on activation. */ }
    void coordinator.resume(current.current.workspace.scope);
  }, [active, coordinator, credentials, environmentID, projectID]);

  const showSpace = useCallback((id: string) => {
    const handle = { id };
    visible.current = handle;
    return () => {
      if (visible.current === handle) visible.current = undefined;
    };
  }, []);

  async function forgetConnection() {
    if (!connection) return false;
    const currentConnection = () => {
      const live = current.current.connection;
      return live?.credentials === connection.credentials && live.configuration === connection.configuration &&
        current.current.workspace.service === workspace.service ? live : undefined;
    };
    const forgotten = await coordinator.forgetConnection(
      connection.credentials, Boolean(connection.configuration), () => Boolean(currentConnection()),
    );
    const owner = currentConnection();
    if (!forgotten || !owner) return false;
    navigation.cancel();
    owner.onForget();
    return true;
  }

  return (
    <NotificationContext value={{ connection, coordinator, scope, forgetConnection, showSpace }}>
      {children}
    </NotificationContext>
  );
}

function useNotificationContext() {
  const context = useContext(NotificationContext);
  if (!context) throw new Error("Notifications need the Botto shell.");
  return context;
}

export function useNotifications() {
  const { coordinator, connection, scope, forgetConnection } = useNotificationContext();
  const { pairings, busy, notice } = useSyncExternalStore(coordinator.subscribe, coordinator.snapshot);
  return {
    scope,
    busy: Boolean(connection && busy),
    notice: connection ? notice : undefined,
    pairing: pairings.find(({ invitation, registration }) => sameScope(invitation.scope, scope) && registration.target),
    hasPendingRemoval: pairings.some(({ invitation, registration }) => sameScope(invitation.scope, scope) && !registration.target),
    hasOtherMacs: Boolean(connection && pairings.some(({ invitation, registration }) =>
      !sameScope(invitation.scope, scope) && registration.target)),
    enable: (code: string) => scope ? coordinator.enable(code, scope) : Promise.resolve(false),
    disable: () => scope ? coordinator.disable(scope) : Promise.resolve(false),
    updateMacAddress: (code: string) => scope ? coordinator.updateMacAddress(code, scope) : Promise.resolve(false),
    retry: () => connection ? coordinator.resume(scope) : Promise.resolve(false),
    turnOffOtherMacs: () => connection ? coordinator.turnOffOtherMacs(scope) : Promise.resolve(false),
    forgetConnection,
  };
}

export function useVisibleNotificationSpace(id?: string) {
  const { showSpace } = useNotificationContext();
  useLayoutEffect(() => id ? showSpace(id) : undefined, [id, showSpace]);
}
