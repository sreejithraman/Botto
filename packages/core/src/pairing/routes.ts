import { runtime, parseAddress, type WebAddress } from "../runtime.ts";
import type { EngineRoutes, PairingRoute, PairingRouteKind } from "../contract/model.ts";

/**
 * Moves a T3 pairing URL onto another route, keeping its credential. Undefined
 * when the URL carries no token or either side isn't a plain web origin.
 */
export function routePairingURL(rawPairingURL: string, routeOrigin: string): string | undefined {
  const pairing = parseAddress(rawPairingURL);
  const route = parseAddress(routeOrigin);
  if (!pairing || !route || !isWebAuthority(pairing) || !isWebAuthority(route)) return undefined;
  if (!new runtime.URLSearchParams(pairing.hash.slice(1)).get("token")) return undefined;
  if (route.pathname !== "/" || route.search || route.hash || routeOrigin.includes("?") || routeOrigin.includes("#")) {
    return undefined;
  }
  return route.origin + pairing.pathname + pairing.search + pairing.hash;
}

function isWebAuthority(url: WebAddress): boolean {
  return (
    (url.protocol === "http:" || url.protocol === "https:") &&
    url.hostname !== "" &&
    url.username === "" &&
    url.password === "" &&
    url.port !== "0"
  );
}

/**
 * A pairing address as BottoCore's `PairingAddress.parse` reads it, normalized
 * the same way (lowercase scheme and host, no path), or undefined when a phone
 * would refuse it. Plain HTTP passes only with `allowHTTP` and only for a local
 * network, link-local, loopback or Tailscale host, as on the phone.
 */
export function pairingOrigin(input: string, options: { readonly allowHTTP?: boolean } = {}): string | undefined {
  if (new runtime.TextEncoder().encode(input).length > 4_096 || input === "" || input.includes("\\")) return undefined;
  // No whitespace or control characters, and every percent sign starts an escape.
  if (/[\s\p{Cc}]/u.test(input) || /%(?![0-9A-Fa-f]{2})/u.test(input)) return undefined;
  const match = /^([A-Za-z][A-Za-z0-9+.-]*):\/\/([^/?#]*)([^?#]*)$/u.exec(input);
  if (!match) return undefined;
  const scheme = match[1]!.toLowerCase();
  const authority = match[2]!;
  const path = match[3]!;
  if ((scheme !== "http" && scheme !== "https") || authority.includes("@") || (path !== "" && path !== "/")) return undefined;
  let host: string;
  let port: string | undefined;
  if (authority.startsWith("[")) {
    const end = authority.indexOf("]");
    if (end < 0) return undefined;
    host = authority.slice(0, end + 1);
    const rest = authority.slice(end + 1);
    if (rest !== "" && !rest.startsWith(":")) return undefined;
    if (rest !== "") port = rest.slice(1);
    if (!isIPv6(host.slice(1, -1))) return undefined;
  } else {
    const colon = authority.lastIndexOf(":");
    host = colon < 0 ? authority : authority.slice(0, colon);
    if (colon >= 0) port = authority.slice(colon + 1);
    if (!isDNSHost(host)) return undefined;
  }
  if (port !== undefined && (!/^\d+$/u.test(port) || Number(port) < 1 || Number(port) > 65_535)) return undefined;
  host = host.toLowerCase();
  if (scheme === "http" && !(options.allowHTTP === true && isLocalHost(host))) return undefined;
  return `${scheme}://${host}${port !== undefined ? `:${Number(port)}` : ""}`;
}

/**
 * The routes a phone pairing offers: this computer's LAN and Tailscale
 * addresses, as plain HTTP a phone allows only with consent, then the saved
 * HTTPS tunnel. Each is in the link or says why it isn't.
 */
export function phonePairingRoutes(routes: EngineRoutes, tunnel: string): PairingRoute[] {
  const route = (kind: PairingRouteKind, address: string | undefined, allowHTTP: boolean): PairingRoute => {
    if (!address) return { kind, problem: "missing" };
    const origin = pairingOrigin(address, { allowHTTP });
    return origin ? { kind, origin } : { kind, problem: "unusable" };
  };
  return [route("lan", routes.lan, true), route("tailscale", routes.tailscale, true), route("tunnel", tunnel.trim(), false)];
}

/**
 * The link a phone scans: the T3 pairing URL moved onto the first route, with
 * every other route after the credential as a `route` item, written the way
 * BottoCore's `PairingRoutes.link` writes it. Older phone builds read only the
 * first route.
 */
export function phonePairingLink(rawPairingURL: string, origins: readonly string[]): string | undefined {
  const [primary, ...others] = origins;
  const link = primary === undefined ? undefined : routePairingURL(rawPairingURL, primary);
  if (link === undefined) return undefined;
  return [link, ...others.map((origin) => `route=${encodeUnreserved(origin)}`)].join("&");
}

/** The one-time code a pairing link carries. */
export function pairingLinkCode(link: string): string | undefined {
  const url = parseAddress(link);
  return (url && new runtime.URLSearchParams(url.hash.slice(1)).get("token")) || undefined;
}

/** Percent-encodes all but RFC 3986's unreserved characters, as Swift's `addingPercentEncoding` does with them allowed. */
function encodeUnreserved(text: string): string {
  return [...new runtime.TextEncoder().encode(text)]
    .map((byte) => {
      const character = String.fromCharCode(byte);
      return /[A-Za-z0-9\-._~]/u.test(character) ? character : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
    })
    .join("");
}

/** DNS labels in ASCII (international names in their IDNA spelling), or a strict dotted IPv4 address. */
function isDNSHost(host: string): boolean {
  if (host === "" || new runtime.TextEncoder().encode(host).length > 253) return false;
  const labels = host.toLowerCase().split(".");
  if (!labels.every((label) => label.length > 0 && label.length <= 63 && /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/u.test(label))) {
    return false;
  }
  if (!/^[0-9.]+$/u.test(host)) return true;
  return labels.length === 4 && labels.every((label) => (label.length === 1 || !label.startsWith("0")) && Number(label) <= 255);
}

function isIPv6(address: string): boolean {
  return ipv6Bytes(address) !== undefined;
}

/** The sixteen bytes of an IPv6 address, as `inet_pton` reads it, or undefined. */
function ipv6Bytes(address: string): number[] | undefined {
  let text = address;
  let tail: number[] = [];
  const lastColon = text.lastIndexOf(":");
  if (text.slice(lastColon + 1).includes(".")) {
    const octets = text.slice(lastColon + 1).split(".");
    if (octets.length !== 4 || !octets.every((octet) => /^(?:0|[1-9]\d{0,2})$/u.test(octet) && Number(octet) <= 255)) {
      return undefined;
    }
    tail = octets.map(Number);
    text = `${text.slice(0, lastColon + 1)}0:0`;
  }
  const halves = text.split("::");
  if (halves.length > 2) return undefined;
  const groups = (part: string) => (part === "" ? [] : part.split(":"));
  const head = groups(halves[0]!);
  const rest = halves.length === 2 ? groups(halves[1]!) : [];
  if (![...head, ...rest].every((group) => /^[0-9A-Fa-f]{1,4}$/u.test(group))) return undefined;
  const missing = 8 - head.length - rest.length;
  if (halves.length === 2 ? missing < 1 : missing !== 0) return undefined;
  const words = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...rest].map((group) => parseInt(group, 16));
  const bytes = words.flatMap((word) => [word >> 8, word & 0xff]);
  if (tail.length === 4) bytes.splice(12, 4, ...tail);
  return bytes;
}

/** `PairingAddress.isLocalHost`: where plain HTTP may go with consent. */
function isLocalHost(host: string): boolean {
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local")) return true;
  if (host.startsWith("[")) {
    const bytes = ipv6Bytes(host.slice(1, -1));
    if (!bytes) return false;
    const loopback = bytes.slice(0, 15).every((byte) => byte === 0) && bytes[15] === 1;
    return loopback || (bytes[0]! & 0xfe) === 0xfc || (bytes[0] === 0xfe && (bytes[1]! & 0xc0) === 0x80);
  }
  const parts = host.split(".");
  if (parts.length !== 4 || !parts.every((part) => /^\d+$/u.test(part))) return false;
  const [a, b] = parts.map(Number) as [number, number];
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    (a === 100 && b >= 64 && b <= 127)
  );
}

/** A route is one scheme, host and effective port. Its saved spelling is kept. */
export function samePairingRoute(left: string, right: string): boolean {
  return canonicalRoute(left) === canonicalRoute(right);
}

export function canonicalRoute(route: string): string {
  const normalized = pairingOrigin(route, { allowHTTP: true });
  if (!normalized) return route;
  return normalized.startsWith("https:") ? normalized.replace(/:443$/u, "") : normalized.replace(/:80$/u, "");
}

export function uniqueRoutes(routes: readonly string[]): string[] {
  const unique = new Map<string, string>();
  for (const route of routes) {
    const key = canonicalRoute(route);
    if (!unique.has(key)) unique.set(key, route);
  }
  return [...unique.values()];
}

export function orderedRoutes(routes: readonly string[], lastReached?: string): string[] {
  const unique = uniqueRoutes(routes);
  const index = lastReached === undefined ? -1 : unique.findIndex((route) => samePairingRoute(route, lastReached));
  if (index > 0) unique.unshift(...unique.splice(index, 1));
  return [...unique.filter(isSecureRoute), ...unique.filter((route) => !isSecureRoute(route))];
}

export function isSecureRoute(route: string): boolean {
  return /^https:\/\//iu.test(route);
}

export function routeProbeTimeout(route: string, isLast: boolean): number {
  if (isLast) return 30_000;
  return isSecureRoute(route) ? 15_000 : 5_000;
}

export function describeRoute(route: string): string {
  const host = parseAddress(route)?.hostname ?? route;
  const tailscale = host.endsWith(".ts.net") || /^100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./u.test(host);
  if (tailscale) return `Tailscale (${host})`;
  return isSecureRoute(route) ? host : `Local network (${host})`;
}
