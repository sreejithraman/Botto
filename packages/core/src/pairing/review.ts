import { canonicalRoute, pairingOrigin, uniqueRoutes } from "./routes.ts";

export interface PairingReview {
  readonly credential: string;
  /** Every destination shown for review, primary first. */
  readonly routes: readonly string[];
}

const messages = {
  invalidOrigin: "Enter a valid HTTP or HTTPS environment address.",
  missingCredential: "Enter a T3 Code pairing credential.",
  insecureHTTP: "HTTP requires the explicit trusted local network option.",
  tooManyRoutes: "That pairing link lists more addresses than Botto accepts. Get a fresh link from Botto on your Mac.",
  cancelled: "Pairing was cancelled.",
  inProgress: "A pairing attempt is still in progress.",
  codeMayBeUsed: "Your Mac may already have used this pairing code. Get a fresh link from Botto on your Mac, then try again.",
  credentialRefused: "That link has expired or was already used. Get a fresh one on your Mac.",
  differentEnvironment: "That address belongs to a different Mac.",
  invalidWorkspace: "Your Mac didn’t confirm a Botto workspace.",
  unreviewedRoute: "The connection used an address outside this pairing.",
} as const;

export class PhonePairingError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
    this.name = "PhonePairingError";
  }
}

export const maximumPairingRoutes = 4;

type Parameter = readonly [name: string, value: string | undefined];

/** URLComponents decodes percent escapes but treats a literal plus as part of the value. */
function parameters(query: string): Parameter[] {
  return query.split("&").flatMap((item): Parameter[] => {
    const separator = item.indexOf("=");
    const name = decoded(separator < 0 ? item : item.slice(0, separator));
    if (name === undefined) return [];
    return [[name, separator < 0 ? undefined : decoded(item.slice(separator + 1))]];
  });
}

function decoded(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function first(items: readonly Parameter[], name: string): string | undefined {
  return items.find(([key]) => key === name)?.[1];
}

function fragment(link: string): Parameter[] {
  const start = link.indexOf("#");
  return start < 0 ? [] : parameters(link.slice(start + 1));
}

function linkOrigin(link: string): string | undefined {
  // Validate the authority as written, before a URL implementation can normalize it.
  const authority = /^https?:\/\/[^/?#]*/iu.exec(link)?.[0];
  return authority && pairingOrigin(authority, { allowHTTP: true });
}

/** Prepares a link or typed address and code for review without sending anything. */
export function reviewPairing(input: string, code?: string): PairingReview {
  const link = input.trim();
  let address = link;
  let items: Parameter[] = [];
  let credential = code;
  if (/^t3code:/iu.test(link)) {
    if (code !== undefined) throw new PhonePairingError("invalidOrigin");
    const deepLink = /^t3code:\/\/pair(?::\d+)?(?:\/[^?#]*)?\?([^#]*)/iu.exec(link);
    if (!deepLink) throw new PhonePairingError("invalidOrigin");
    const query = parameters(deepLink[1]!);
    const nested = first(query, "pairingUrl");
    address = nested ?? first(query, "url") ?? "";
    items = nested === undefined ? query : fragment(nested);
    credential = (nested === undefined ? undefined : first(items, "token")) ??
      first(query, "token") ?? first(query, "credential");
  } else if (code === undefined) {
    items = fragment(link);
    credential = first(items, "token");
  }
  const origin = linkOrigin(address);
  if (!origin) {
    const authority = /^http:\/\/[^/?#]*/iu.exec(address)?.[0];
    // The same authority on HTTPS distinguishes forbidden HTTP from malformed input.
    if (authority && pairingOrigin("https" + authority.slice(4))) throw new PhonePairingError("insecureHTTP");
    throw new PhonePairingError("invalidOrigin");
  }
  const trimmed = credential?.trim();
  if (!trimmed) throw new PhonePairingError("missingCredential");
  const alternates = items.filter(([key]) => key === "route");
  if (alternates.length >= maximumPairingRoutes) throw new PhonePairingError("tooManyRoutes");
  const routes = alternates.flatMap(([, value]) => {
    const alternate = value === undefined ? undefined : linkOrigin(value);
    return alternate ? [canonicalRoute(alternate)] : [];
  });
  return { credential: trimmed, routes: uniqueRoutes([origin, ...routes]) };
}
