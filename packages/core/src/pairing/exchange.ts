import type { Platform, RequestSignal } from "../platform.ts";
import { Http, phoneClient, WireError } from "../t3/wire.ts";
import type { ConnectionConfiguration } from "./connectionConfiguration.ts";
import { maximumPairingRoutes, PhonePairingError, type PairingReview } from "./review.ts";
import { describeRoute, orderedRoutes, pairingOrigin, routeProbeTimeout, uniqueRoutes } from "./routes.ts";

type RouteFailure =
  | { readonly route: string; readonly reason: "noAnswer" | "needsUpdate" | "unexpectedReply" | "wouldNotConnect" }
  | { readonly route: string; readonly reason: "httpError"; readonly status: number };

const routeProblems = {
  noAnswer: "didn’t answer",
  needsUpdate: "needs a newer Botto",
  unexpectedReply: "isn’t Botto",
  wouldNotConnect: "answered but wouldn’t connect",
};

class UnreachablePairingRoutes extends Error {
  constructor(readonly attempts: readonly RouteFailure[]) {
    const details = attempts.map((attempt) => {
      const problem = attempt.reason === "httpError"
        ? `answered with an error (HTTP ${attempt.status})`
        : routeProblems[attempt.reason];
      return `${describeRoute(attempt.route)} ${problem}`;
    });
    super(`Couldn’t reach your Mac. ${details.join("; ")}. Check that Botto is running on your Mac, then try again.`);
    this.name = "UnreachablePairingRoutes";
  }
}

interface ExchangeOptions {
  /** Applies only to the local HTTP destinations in this review. */
  readonly allowHTTP?: boolean;
  readonly clientLabel?: string;
  readonly signal?: RequestSignal;
}

/** Keep one instance per app session so a code that may have been spent stays retired. */
export class PhonePairingExchange {
  private readonly http: Http;
  private readonly spent = new Set<string>();
  private pending = false;

  constructor(private readonly platform: Pick<Platform, "fetchWithTimeout" | "randomUUID">) {
    this.http = new Http(platform.fetchWithTimeout);
  }

  async exchange(review: PairingReview, options: ExchangeOptions = {}): Promise<ConnectionConfiguration> {
    const { signal } = options;
    if (this.pending) throw new PhonePairingError("inProgress");
    const credential = review.credential.trim();
    if (!credential) throw new PhonePairingError("missingCredential");
    if (this.spent.has(credential)) throw new PhonePairingError("codeMayBeUsed");
    if (review.routes.length > maximumPairingRoutes) throw new PhonePairingError("tooManyRoutes");
    const approved = uniqueRoutes(review.routes.flatMap((route) =>
      pairingOrigin(route, { allowHTTP: options.allowHTTP === true }) ?? []));
    const [serverURL, ...alternateRoutes] = approved;
    if (!serverURL) throw new PhonePairingError("insecureHTTP");
    const id = this.platform.randomUUID().toUpperCase();

    this.pending = true;
    try {
      const ordered = orderedRoutes(approved);
      const failures: RouteFailure[] = [];
      for (const [index, route] of ordered.entries()) {
        let answered = false;
        try {
          const environment = await abortable(signal, () => this.http.environment(route, {
            timeoutMs: routeProbeTimeout(route, index === ordered.length - 1),
            requireDescriptor: true,
            signal,
          }));
          checkCancellation(signal);
          answered = true;
          const accessToken = await abortable(signal, () => this.http.exchange(route, credential, {
            ...phoneClient,
            label: options.clientLabel ?? phoneClient.label,
          }, signal));
          checkCancellation(signal);
          this.spent.add(credential);
          return {
            id, serverURL, username: "", password: "", connectionHeaders: {},
            installID: environment.environmentId,
            t3: { environmentID: environment.environmentId, label: environment.label, accessToken },
            ...(alternateRoutes.length === 0 ? {} : { alternateRoutes, lastReachedRoute: route }),
          };
        } catch (error) {
          if (answered) {
            const failure = WireError.is(error) ? error.failure : undefined;
            if (failure?.kind !== "transport" || failure.sent) {
              this.spent.add(credential);
              throw new PhonePairingError(failure?.kind === "credentialRefused" ? "credentialRefused" : "codeMayBeUsed");
            }
          }
          checkCancellation(signal);
          if (ordered.length === 1) throw error;
          failures.push(routeFailure(route, error, answered));
        }
      }
      throw new UnreachablePairingRoutes(failures);
    } finally {
      this.pending = false;
    }
  }
}

function checkCancellation(signal: RequestSignal | undefined): void {
  if (signal?.aborted) throw new PhonePairingError("cancelled");
}

/** Settles cancellation at the pairing boundary even with a deadline-only adapter. */
async function abortable<T>(signal: RequestSignal | undefined, request: () => Promise<T>): Promise<T> {
  if (!signal) return request();
  checkCancellation(signal);
  let cancel!: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    cancel = () => reject(new PhonePairingError("cancelled"));
  });
  signal.addEventListener("abort", cancel);
  try {
    return await Promise.race([cancelled, request()]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

function routeFailure(route: string, error: unknown, answered: boolean): RouteFailure {
  const failure = WireError.is(error) ? error.failure : undefined;
  if (failure?.kind === "http") return { route, reason: "httpError", status: failure.status };
  if (answered) return { route, reason: "wouldNotConnect" };
  if (failure?.kind === "timeout" || failure?.kind === "transport") return { route, reason: "noAnswer" };
  if (failure?.kind === "remote" && failure.tag === "IncompatibleProtocol") return { route, reason: "needsUpdate" };
  return { route, reason: "unexpectedReply" };
}
