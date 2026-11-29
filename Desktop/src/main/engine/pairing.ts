/** Reads the pairing lines that `t3 serve` and `t3 pair` print. */
export class PairingOutput {
  pairingURL: string | undefined;
  appLink: string | undefined;

  /** Takes one output line. True when it was a pairing line, which never belongs in the log. */
  consume(line: string): boolean {
    const text = line.trim();
    const value = (prefix: string) => (text.startsWith(prefix) ? text.slice(prefix.length).trim() : undefined);
    const pairingURL = value("Pairing URL:");
    if (pairingURL !== undefined) {
      this.pairingURL = pairingURL;
      return true;
    }
    const appLink = value("App link:");
    if (appLink !== undefined) {
      this.appLink = appLink;
      return true;
    }
    return false;
  }
}

/**
 * Moves a T3 pairing URL onto another route, keeping its credential. Undefined
 * when the URL carries no token or either side isn't a plain web origin.
 */
export function routePairingURL(rawPairingURL: string, routeOrigin: string): string | undefined {
  const pairing = URL.parse(rawPairingURL);
  const route = URL.parse(routeOrigin);
  if (!pairing || !route || !isWebAuthority(pairing) || !isWebAuthority(route)) return undefined;
  if (!new URLSearchParams(pairing.hash.slice(1)).get("token")) return undefined;
  if (route.pathname !== "/" || route.search || route.hash || routeOrigin.includes("?") || routeOrigin.includes("#")) {
    return undefined;
  }
  pairing.protocol = route.protocol;
  pairing.hostname = route.hostname;
  pairing.port = route.port;
  return pairing.toString();
}

function isWebAuthority(url: URL): boolean {
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.hostname !== "" &&
    url.username === "" &&
    url.password === "" &&
    url.port !== "0"
  );
}
