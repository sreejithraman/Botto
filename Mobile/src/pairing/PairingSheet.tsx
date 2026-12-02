import {
  pairingLinkCode, PhonePairingError, reviewPairing, type ConnectionConfiguration, type PairingReview,
} from "@botto/core/pairing";
import { WireError } from "@botto/core/t3";
import { color } from "@botto/core/tokens";
import { SymbolView } from "expo-symbols";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState, Keyboard, StyleSheet, Switch, Text, View } from "react-native";
import { BotAvatar } from "../avatar";
import type { PairingRuntime } from "./connection";
import { welcomeFaces } from "./brand";
import { LinkField, PasteLink } from "./pairingFields";
import { PairingScanner } from "./PairingScanner";
import { SetupButton, SetupNotice, SetupPage, SetupText, useSetupTone } from "./setupUI";

const pairingProblem = "Couldn’t connect. Check that Botto is awake on your Mac and try again.";

function isLink(input: string) {
  return /^t3code:/iu.test(input.trim()) || pairingLinkCode(input.trim()) !== undefined;
}

function message(error: unknown) {
  if (error instanceof PhonePairingError) {
    switch (error.code) {
      case "invalidOrigin": return "That doesn’t look like a pairing link from Botto on your Mac.";
      case "missingCredential": return "That link is missing its pairing code. Copy a fresh link from Botto on your Mac.";
      case "insecureHTTP": return "That address isn’t protected, and it isn’t on your own network. Use your Mac’s LAN or Tailscale link, or an HTTPS address.";
      default: return error.message;
    }
  }
  if (WireError.is(error) && error.failure.kind === "remote" && error.failure.tag === "IncompatibleProtocol") {
    return "Botto on your Mac needs an update before this phone can pair.";
  }
  if (error instanceof Error && error.name === "UnreachablePairingRoutes") return error.message;
  return pairingProblem;
}

function prepareReview(value: string, code?: string): { review?: PairingReview; problem?: string } {
  try { return { review: reviewPairing(value, code) }; }
  catch (error) { return { problem: message(error) }; }
}

export function PairingSheet({ initialLink, savedAddress = "", olderSetup, unavailable, exchange, onConnect, onConnectingChange }: {
  initialLink?: string;
  savedAddress?: string;
  olderSetup?: boolean;
  unavailable?: boolean;
  exchange: PairingRuntime["exchange"];
  onConnect: (candidate: ConnectionConfiguration, signal: AbortSignal) => Promise<void>;
  onConnectingChange?: (connecting: boolean) => void;
}) {
  const [input, setInput] = useState(initialLink ?? savedAddress);
  const [typed, setTyped] = useState(Boolean(initialLink));
  const [code, setCode] = useState("");
  const [page, setPage] = useState(() => initialLink ? prepareReview(initialLink) : {});
  const [scanner, setScanner] = useState(false);
  const [allowHTTP, setAllowHTTP] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [candidate, setCandidate] = useState<ConnectionConfiguration>();
  const attempt = useRef<AbortController | undefined>(undefined);
  const mounted = useRef(false);
  const tone = useSetupTone();
  const link = isLink(input);
  const { review, problem } = page;

  useEffect(() => {
    mounted.current = true;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") attempt.current?.abort();
    });
    return () => {
      mounted.current = false;
      attempt.current?.abort();
      subscription.remove();
    };
  }, []);

  useLayoutEffect(() => {
    onConnectingChange?.(connecting);
    return () => onConnectingChange?.(false);
  }, [connecting, onConnectingChange]);

  function showReview(value: string, credential?: string) {
    Keyboard.dismiss();
    const result = prepareReview(value, credential);
    if (!result.review) setTyped(true);
    setPage(result);
  }

  function receive(value: string) {
    setScanner(false);
    setInput(value);
    setCode("");
    showReview(value);
  }

  function edit() {
    if (candidate) {
      if (link) setInput("");
      setCode("");
    }
    setCandidate(undefined);
    setAllowHTTP(false);
    setTyped(true);
    setPage(candidate ? { problem: message(new PhonePairingError("codeMayBeUsed")) } : {});
  }

  async function connect() {
    if (!review || unavailable || attempt.current || AppState.currentState === "background") return;
    const controller = new AbortController();
    const { signal } = controller;
    attempt.current = controller;
    setConnecting(true);
    setPage({ review });
    try {
      const redeemed = candidate ?? await exchange(review, { allowHTTP, signal, clientLabel: "Botto" });
      if (!mounted.current) return;
      setCandidate(redeemed);
      if (!signal.aborted) await onConnect(redeemed, signal);
    } catch (error) {
      if (!mounted.current) return;
      if (error instanceof PhonePairingError && (error.code === "codeMayBeUsed" || error.code === "credentialRefused")) {
        setCandidate(undefined);
        setAllowHTTP(false);
        setTyped(true);
        if (link) setInput("");
        setCode("");
        setPage({ problem: message(error) });
      } else if (!signal.aborted) {
        setPage({ review, problem: message(error) });
      }
    } finally {
      attempt.current = undefined;
      if (mounted.current) setConnecting(false);
    }
  }

  return (
    <SetupPage navigation>
      {review ? (
        <ReviewPage review={review} problem={problem} olderSetup={olderSetup} allowHTTP={allowHTTP}
          setAllowHTTP={setAllowHTTP} unavailable={unavailable} connecting={connecting} redeemed={Boolean(candidate)}
          connect={() => void connect()} edit={edit} />
      ) : (
        <View style={styles.content}>
          <View style={{ alignItems: "center" }}>
            <BotAvatar size={96} look={welcomeFaces[0]?.look} motion="still" />
          </View>
          <SetupText kind="title1">Find Botto on your Mac</SetupText>
          <SetupText tone="inkSecondary">
            Open Botto there and choose Pair Phone from the Engine menu. Then scan the code it shows.
          </SetupText>
          {problem && <SetupNotice message={problem} />}
          <SetupButton label="Scan the code" icon="qrcode.viewfinder" testID="t3-pair-scan" onPress={() => setScanner(true)} />
          <View style={styles.paste}>
            <SetupText kind="subheadline" tone="inkSecondary">Have the link?</SetupText>
            <PasteLink onPaste={receive} />
          </View>
          <SetupButton label="Type it instead" kind="secondary" testID="t3-pair-type" onPress={() => setTyped(!typed)} />
          {typed && (
            <View style={{ gap: 10 }}>
              <LinkField label="Pairing link or address" value={input} onChangeText={setInput} testID="t3-pair-address" />
              {!link && <LinkField label="Pairing code" value={code} onChangeText={setCode} secret testID="t3-pair-code" />}
              <SetupButton label="Review address" kind="secondary" testID="t3-pair-review" disabled={!input.trim()}
                onPress={() => showReview(input, link ? undefined : code)} />
            </View>
          )}
          <SetupText kind="footnote" tone="inkSecondary" style={{ marginTop: 4 }}>
            Your phone talks straight to your Mac over Wi-Fi, Tailscale, or your own tunnel. No account needed.
          </SetupText>
        </View>
      )}
      {scanner && <PairingScanner onScan={receive} onClose={() => setScanner(false)} />}
    </SetupPage>
  );
}

function ReviewPage({ review, problem, olderSetup, allowHTTP, setAllowHTTP, unavailable, connecting, redeemed, connect, edit }: {
  review: PairingReview;
  problem?: string;
  olderSetup?: boolean;
  allowHTTP: boolean;
  setAllowHTTP: (value: boolean) => void;
  unavailable?: boolean;
  connecting: boolean;
  redeemed: boolean;
  connect: () => void;
  edit: () => void;
}) {
  const tone = useSetupTone();
  const secure = (route: string) => route.startsWith("https:");
  const allSecure = review.routes.every(secure);
  const hasSecure = review.routes.some(secure);

  return (
    <View style={styles.content}>
      <View style={[styles.medallion, { backgroundColor: color.selection[tone] }]}>
        <SymbolView name={allSecure ? "lock.fill" : "network"} size={30} tintColor={color.action[tone]} accessible={false} />
      </View>
      <SetupText kind="title1">Is this your Mac?</SetupText>
      <View style={[styles.card, { backgroundColor: color.surface[tone] }]}>
        {review.routes.map((route, index) => (
          <View key={route} style={{ gap: 4 }}>
            {index > 0 && <View style={[styles.divider, { backgroundColor: color.line[tone] }]} />}
            <Text selectable testID={index === 0 ? "t3-pair-destination" : "t3-pair-route"}
              style={{ fontWeight: "600", fontSize: 17, textAlign: "center", color: color.ink[tone] }}>
              {route}
            </Text>
            <SetupText kind="subheadline" tone="inkSecondary">
              {routeDescription(route, secure(route))}
            </SetupText>
          </View>
        ))}
      </View>
      <SetupText kind="callout" tone="inkSecondary">
        {review.routes.length > 1
          ? "Continue only if you recognize these addresses. Your pairing code is sent to the first one that answers, secure ones first."
          : "Continue only if you recognize this address. Your pairing code is sent there."}
      </SetupText>
      {olderSetup && <SetupText kind="callout" tone="inkSecondary">
        Pairing replaces the older setup on this device.
      </SetupText>}
      {!allSecure && (
        <View style={[styles.card, { backgroundColor: color.surface[tone], gap: 8 }]}>
          <View style={styles.consent}>
            <View style={{ flex: 1 }}><SetupText kind="headline" center={false}>Allow an HTTP connection</SetupText></View>
            <Switch accessibilityLabel="Allow an HTTP connection" testID="t3-pair-allow-http"
              value={allowHTTP} onValueChange={setAllowHTTP} disabled={connecting || redeemed} trackColor={{ true: color.action[tone] }} />
          </View>
          <SetupText kind="footnote" tone="inkSecondary" center={false}>
            {hasSecure
              ? "HTTP sends pairing details and messages without encryption. Turn it on only if the LAN and Tailscale addresses above are yours. Otherwise Botto uses only the secure address."
              : "HTTP sends pairing details and messages without encryption. Turn it on only for a trusted LAN or Tailscale address."}
          </SetupText>
        </View>
      )}
      {problem && <SetupNotice message={problem} />}
      <SetupButton label={connecting ? "Connecting…" : "Connect"} onPress={connect}
        testID="t3-pair-connect" disabled={connecting || unavailable || !(hasSecure || allowHTTP)} />
      <SetupButton label="Change address" kind="secondary" onPress={edit} testID="t3-pair-change-address" disabled={connecting} />
    </View>
  );
}

function routeDescription(route: string, secure: boolean) {
  // Descriptive copy for routes that core already validated.
  const host = route.split("://")[1]?.split(":")[0] ?? "";
  const tailscale = host.endsWith(".ts.net") || /^100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\./u.test(host);
  if (secure) return tailscale ? "Tailscale, secure connection" : "Secure connection";
  return tailscale ? "Tailscale, not encrypted" : "Local connection, not encrypted";
}

const styles = StyleSheet.create({
  content: { gap: 15, paddingBottom: 12 },
  card: { borderRadius: 20, borderCurve: "continuous", gap: 12, padding: 16 },
  divider: { height: StyleSheet.hairlineWidth, marginBottom: 8 },
  paste: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 12 },
  medallion: { width: 76, height: 76, borderRadius: 38, alignSelf: "center", alignItems: "center", justifyContent: "center" },
  consent: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
});
