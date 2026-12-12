import {
  decodeConnectionConfiguration, finalizePairing, PhonePairingError, type ConnectionConfiguration,
} from "@botto/core/pairing";
import type { CredentialStore } from "@botto/core/t3";
import { createContext, type PropsWithChildren, useCallback, useContext, useEffect, useRef, useState } from "react";
import type { LegacyData } from "../../modules/botto-continuity";
import { forgetSpaceDrafts } from "../space/drafts";
import { spaceCache } from "../space/spaceCache";
import { artifactCaptures } from "../space/files/artifactCaptures";
import { workspaceDirectory } from "../space/workspaceDirectory";
import { openPairing, type MountedConnection, type PairingRuntime } from "./connection";

interface Session {
  readonly loading: boolean;
  readonly saved?: ConnectionConfiguration;
  readonly mounted?: MountedConnection;
  readonly restored?: boolean;
  readonly problem?: string;
  readonly initialDrafts?: ReadonlyMap<string, string>;
}

interface Connection extends Session {
  readonly runtime: PairingRuntime;
  readonly retry: () => void;
  readonly pair: (candidate: ConnectionConfiguration, signal: AbortSignal) => Promise<void>;
  readonly forget: () => Promise<void>;
}

const ConnectionContext = createContext<Connection | undefined>(undefined);

export function ConnectionProvider({ credentials, runtime, importLegacyData, children }: PropsWithChildren<{
  credentials: CredentialStore;
  runtime: PairingRuntime;
  importLegacyData?: (setupID: string) => Promise<LegacyData>;
}>) {
  const [session, setSession] = useState<Session>({ loading: true });
  const mounted = useRef<MountedConnection | undefined>(undefined);
  const restoring = useRef<AbortController | undefined>(undefined);
  const active = useRef(false);
  const pairing = useRef(false);
  const clearing = useRef(false);
  const savedID = session.saved?.id;
  const mount = useCallback((next: MountedConnection | undefined) => {
    const previous = mounted.current;
    mounted.current = next;
    workspaceDirectory.setActiveScope(next?.configuration.id);
    if (previous && previous !== next) void previous.service.disconnect().catch(() => {});
  }, []);

  const retry = useCallback(async () => {
    if (restoring.current || pairing.current || clearing.current || mounted.current) return;
    const attempt = new AbortController();
    restoring.current = attempt;
    const { signal } = attempt;
    let saved: ConnectionConfiguration | undefined;
    setSession({ loading: true });
    try {
      const source = await credentials.load();
      if (signal.aborted) return;
      if (source !== undefined) {
        saved = decodeConnectionConfiguration(source);
        if (!saved) throw new Error("Invalid saved setup");
      }
      if (!saved?.t3) {
        setSession({ loading: false, saved });
        return;
      }
      const connection = { configuration: saved, service: runtime.service(saved) };
      // A readable pairing owns the shell immediately. The Mac can be offline
      // and the shell still needs its Settings and reconnection entry points.
      mount(connection);
      setSession({ loading: false, saved, mounted: connection, restored: true });
    } catch {
      if (!signal.aborted) setSession({ loading: false, problem: "Try again to open your saved connection." });
    } finally {
      if (restoring.current === attempt) restoring.current = undefined;
    }
  }, [credentials, mount, runtime]);

  useEffect(() => {
    active.current = true;
    void retry();
    return () => {
      active.current = false;
      restoring.current?.abort();
      restoring.current = undefined;
      mount(undefined);
    };
  }, [mount, retry]);

  const restored = session.restored ? session.mounted : undefined;
  useEffect(() => {
    if (!restored) return;
    const connection = restored;
    const { configuration, service } = connection;
    let active = true;
    let confirmed = false;

    async function hydrate() {
      const confirmation = service.pairingConfirmation();
      if (!active || confirmed || !confirmation) return;
      const saved = finalizePairing(configuration, confirmation, configuration);
      confirmed = true;
      const initialDrafts = await importedDrafts(connection, confirmation.projectID, importLegacyData);
      if (active) setSession((current) => current.mounted === restored ? { ...current, saved, initialDrafts } : current);
    }

    const unsubscribe = service.subscribe((event) => {
      if (event.type === "connection" && event.connection.state === "connected") {
        void hydrate().catch(() => {});
      }
    });
    void service.connect().then(hydrate).catch(() => {});
    return () => {
      active = false;
      unsubscribe();
    };
  }, [importLegacyData, restored]);

  async function pair(candidate: ConnectionConfiguration, signal: AbortSignal) {
    if (restoring.current || pairing.current || clearing.current || (session.problem && !session.saved)) {
      throw new PhonePairingError("inProgress");
    }
    pairing.current = true;
    try {
      const opened = await openPairing(runtime, credentials, candidate, session.saved, signal);
      if (!active.current) {
        void opened.service.disconnect();
        return;
      }
      const previousID = mounted.current?.configuration.id ?? session.saved?.id;
      if (previousID && previousID !== opened.configuration.id) workspaceDirectory.forget();
      mount(opened);
      setSession({ loading: false, saved: opened.configuration, mounted: opened });
    } finally {
      pairing.current = false;
    }
  }

  const forget = useCallback(async () => {
    if (pairing.current || restoring.current || clearing.current) throw new PhonePairingError("inProgress");
    const scope = mounted.current?.configuration.id ?? savedID ?? workspaceDirectory.storedScope();
    clearing.current = true;
    workspaceDirectory.setActiveScope(undefined);
    try {
      async function clearPairing() {
        await credentials.clear();
        if (await credentials.load() !== undefined) {
          throw new Error("Botto couldn’t confirm that saved setup was removed. Try again.");
        }
      }
      if (scope) await spaceCache.forget(scope, clearPairing);
      else await clearPairing();
      mount(undefined);
      setSession({ loading: false });
      workspaceDirectory.forget();
      if (scope) {
        void artifactCaptures.forget(scope).catch(() => {});
        forgetSpaceDrafts(scope);
      }
    } finally {
      workspaceDirectory.setActiveScope(mounted.current?.configuration.id);
      clearing.current = false;
    }
  }, [credentials, mount, savedID]);

  return (
    <ConnectionContext value={{ ...session, runtime, retry, pair, forget }}>
      {children}
    </ConnectionContext>
  );
}

async function importedDrafts(
  { configuration, service }: MountedConnection,
  projectID: string,
  read: ((setupID: string) => Promise<LegacyData>) | undefined,
) {
  // A damaged history remains independent of the mounted connection.
  const drafts = (await read?.(configuration.id).catch(() => undefined))?.drafts ?? [];
  const hasCandidates = drafts.some(({ profileID, candidateSpaceID }) => profileID === projectID && candidateSpaceID);
  const main = hasCandidates
    ? (await service.snapshot().catch(() => undefined))?.spaces.find((space) => space.isMain)?.id
    : undefined;
  const identified = new Map<string, string>();
  for (const { profileID, spaceID, candidateSpaceID, text } of drafts) {
    if (profileID !== projectID) continue;
    if (spaceID) identified.set(spaceID, text);
    else if (main && candidateSpaceID === main && !identified.has(main)) identified.set(main, text);
  }
  return identified;
}

export function useConnection() {
  const connection = useContext(ConnectionContext);
  if (!connection) throw new Error("The pairing routes need connection state.");
  return connection;
}
