import type { ConnectionConfiguration } from "./connectionConfiguration.ts";
import { PhonePairingError } from "./review.ts";
import { orderedRoutes, samePairingRoute, uniqueRoutes } from "./routes.ts";

/** The route and workspace verified by a completed service connection. */
export interface PairingConfirmation {
  readonly route: string;
  readonly environmentID: string;
  readonly projectID: string;
  readonly workspaceRoot: string;
}

function savedRoutes(configuration: ConnectionConfiguration): string[] {
  return [configuration.serverURL, ...(configuration.alternateRoutes ?? [])];
}

export function connectionRoutes(configuration: ConnectionConfiguration): string[] {
  return orderedRoutes(savedRoutes(configuration), configuration.lastReachedRoute);
}

function includesRoute(routes: readonly string[], origin: string): boolean {
  return routes.some((route) => samePairingRoute(route, origin));
}

/** Updates the pairing from the service before it can replace the saved setup. */
export function finalizePairing(
  candidate: ConnectionConfiguration,
  confirmation: PairingConfirmation,
  saved?: ConnectionConfiguration,
): ConnectionConfiguration {
  const { route, environmentID, projectID, workspaceRoot } = confirmation;
  const { t3, alternateRoutes: _, lastReachedRoute: _last, artifactCacheOrigin, ...configuration } = candidate;
  if (!environmentID || t3?.environmentID !== environmentID) throw new PhonePairingError("differentEnvironment");
  if (!projectID || !workspaceRoot) throw new PhonePairingError("invalidWorkspace");
  const reviewed = uniqueRoutes(savedRoutes(candidate));
  if (!includesRoute(reviewed, route)) throw new PhonePairingError("unreviewedRoute");

  const keepsSetup = saved !== undefined && saved.installID === environmentID &&
    saved.t3?.environmentID === environmentID && saved.t3.projectID === projectID &&
    saved.t3.workspaceRoot === workspaceRoot && includesRoute(savedRoutes(saved), route);
  const serverURL = keepsSetup && includesRoute(reviewed, saved.serverURL) ? saved.serverURL : candidate.serverURL;
  const alternates = reviewed.filter((origin) => !samePairingRoute(origin, serverURL));
  const cacheOrigin = keepsSetup ? saved.artifactCacheOrigin ?? saved.serverURL : artifactCacheOrigin;

  return {
    ...configuration,
    id: keepsSetup ? saved.id : candidate.id,
    serverURL,
    installID: environmentID,
    t3: { ...t3, projectID, workspaceRoot },
    ...(alternates.length > 0 && { alternateRoutes: alternates, lastReachedRoute: route }),
    ...(cacheOrigin !== undefined && cacheOrigin !== serverURL && { artifactCacheOrigin: cacheOrigin }),
  };
}
