/**
 * What this Mac can think with, for the whole window: first run's provider
 * step and the provider help on Home and in a Space read the same checks, so
 * the help goes away everywhere the moment one provider works (W34).
 *
 * Ported from BottoMac's `MacBottoStore.loadProviders`: each connection looks
 * once, and while nothing works yet, coming back to the window looks again,
 * since that is usually right after someone signed in or installed one.
 */
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";

import type { ProviderStatus } from "../../../../contract/model.ts";
import type { BottoService } from "../../../../contract/service.ts";
import { providersNeedingSetup } from "../first-run/rules.ts";

/** What the provider guide needs from the desktop beyond the service. */
export interface ProviderHost {
  readonly openExternal: (url: string) => void;
  readonly openTerminal: () => void;
}

export interface Providers {
  /** The last check's answer for this connection; undefined before one has answered, or while disconnected. */
  readonly providers: readonly ProviderStatus[] | undefined;
  readonly checking: boolean;
  /** Model lists can load after the first provider check on this connection has settled. */
  readonly canReadModels: boolean;
  /** Why the last check didn't answer, in the host's words. */
  readonly problem: string | undefined;
  /** Looks again, or joins the look already running. Resolves with what it found, or undefined when it couldn't look. */
  readonly check: () => Promise<readonly ProviderStatus[] | undefined>;
  /**
   * Counts checks that found a working provider after none worked on this
   * connection. Model lists load again when it changes, since a provider that
   * just became ready brings its models (and, with them, the Main Space).
   */
  readonly becameReady: number;
  readonly host: ProviderHost;
}

const anyReady = (providers: readonly ProviderStatus[] | undefined) => providers?.some((provider) => provider.state === "ready") === true;

export function useProviders(service: BottoService, connected: boolean, host: ProviderHost): Providers {
  const [providers, setProviders] = useState<readonly ProviderStatus[]>();
  const [checking, setChecking] = useState(false);
  const [checked, setChecked] = useState(false);
  const [problem, setProblem] = useState<string>();
  const [becameReady, setBecameReady] = useState(0);
  // What the last check on this connection found, read when the next answers.
  const latest = useRef<readonly ProviderStatus[]>(undefined);
  // A second ask while a look runs shares that look's answer.
  const running = useRef<Promise<readonly ProviderStatus[] | undefined>>(undefined);
  // A check that answers after the connection it asked on has ended says nothing about the next one.
  const connection = useRef(0);

  const check = useCallback((): Promise<readonly ProviderStatus[] | undefined> => {
    if (running.current) return running.current;
    const asked = connection.current;
    setChecking(true);
    setProblem(undefined);
    const look: Promise<readonly ProviderStatus[] | undefined> = Promise.resolve()
      .then(() => service.checkProviders())
      .then(
        (found) => {
          if (asked !== connection.current) return undefined;
          // BottoMac's loadProviders: a provider that just became ready brings its models, and the
          // engine's model read also restores the Main Space a bot without a model couldn't have.
          if (latest.current !== undefined && !anyReady(latest.current) && anyReady(found)) {
            setBecameReady((count) => count + 1);
            void service.listModels().catch(() => {});
          }
          latest.current = found;
          setProviders(found);
          return found;
        },
        (error: unknown) => {
          if (asked !== connection.current) return undefined;
          setProblem(error instanceof Error ? error.message : String(error));
          // A look that couldn't answer knows of nothing that works, so one that later finds a provider brings its models.
          latest.current ??= [];
          return undefined;
        },
      )
      .finally(() => {
        if (running.current !== look) return;
        running.current = undefined;
        setChecking(false);
        setChecked(true);
      });
    running.current = look;
    return look;
  }, [service]);

  // Each connection looks once.
  useEffect(() => {
    connection.current += 1;
    // A look from the last connection answers for nobody, so this one starts its own.
    running.current = undefined;
    setChecking(false);
    setChecked(false);
    latest.current = undefined;
    setProviders(undefined);
    setProblem(undefined);
    if (connected) void check();
  }, [connected, check]);

  // Coming back from Terminal or a download page is when a provider has usually just been set up.
  const wantsCheck = connected && (providers === undefined || providersNeedingSetup(providers).length > 0);
  useEffect(() => {
    if (!wantsCheck) return;
    const again = () => void check();
    window.addEventListener("focus", again);
    return () => window.removeEventListener("focus", again);
  }, [wantsCheck, check]);

  // Until the effect above clears it, the last connection's answer would still show for a render
  // after the connection drops; nothing may read it as this connection's.
  return { providers: connected ? providers : undefined, checking, canReadModels: connected && checked, problem, check, becameReady, host };
}

const ProvidersContext = createContext<Providers | undefined>(undefined);

export function ProvidersProvider(props: { readonly value: Providers; readonly children: ReactNode }): ReactNode {
  return <ProvidersContext.Provider value={props.value}>{props.children}</ProvidersContext.Provider>;
}

/** The window's providers; screens read them under `ProvidersProvider`. */
export function useWindowProviders(): Providers {
  const providers = useContext(ProvidersContext);
  if (!providers) throw new Error("useWindowProviders needs a ProvidersProvider.");
  return providers;
}
