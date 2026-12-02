import { applyEvent, type Bot, type BottoEvent, type BottoService, type ServiceSnapshot } from "@botto/core/contract";
import { BotProse, proseParts, proseTitle } from "@botto/core/presentation";
import { space } from "@botto/core/tokens";
import { Link } from "expo-router";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { Advanced } from "./Advanced";
import { Routines } from "./Routines";
import { Outputs } from "./Outputs";
import { Skills } from "./Skills";
import { ProseEditor } from "./ProseEditor";
import { Action, Detail, errorMessage, Field, useBotColors } from "./ui";

// The route can unmount while a save settles. Each service keeps its own drafts.
const proseByService = new WeakMap<BottoService, BotProse>();

function proseFor(service: BottoService) {
  const existing = proseByService.get(service);
  if (existing) return existing;
  const prose = new BotProse();
  proseByService.set(service, prose);
  return prose;
}

export function BotPage({ service, onClose }: { readonly service: BottoService; readonly onClose?: () => void }) {
  const colors = useBotColors();
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ service: BottoService; snapshot: ServiceSnapshot }>();
  const [error, setError] = useState<string>();
  const snapshot = loaded?.service === service ? loaded.snapshot : undefined;
  const bot = snapshot?.bot;
  const retry = () => setAttempt((value) => value + 1);

  useEffect(() => {
    let current = true;
    let pending: BottoEvent[] | undefined = [];
    const release = service.subscribe((event) => {
      if (event.type !== "bot" && event.type !== "connection" && event.type !== "spaces") return;
      if (pending) pending.push(event);
      else setLoaded((before) => before?.service === service
        ? { service, snapshot: applyEvent(before.snapshot, event) }
        : before);
    });
    setError(undefined);
    void service.snapshot().then(
      (initial) => {
        if (!current) return;
        setLoaded({ service, snapshot: (pending ?? []).reduce(applyEvent, initial) });
        pending = undefined;
      },
      (failure: unknown) => { if (current) setError(errorMessage(failure)); },
    );
    return () => {
      current = false;
      release();
    };
  }, [service, attempt]);

  return (
    <SafeAreaView style={[styles.page, { backgroundColor: colors.paper }]}>
      <ScrollView
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.scroll}
      >
        <View style={styles.content}>
          {bot && snapshot ? (
            <WorkspacePage key={bot.id} service={service} bot={bot} snapshot={snapshot} onClose={onClose} />
          ) : (
            <>
              {onClose && <Action label="Done" onPress={onClose} />}
              <Text accessibilityRole="header" style={[textStyle("largeTitle"), { color: colors.ink }]}>Botto</Text>
            </>
          )}
          {error && (
            <>
              <Detail error>{error}</Detail>
              <Action label="Try again" onPress={retry} />
            </>
          )}
          {!snapshot && !error && <Detail>Opening Botto’s page…</Detail>}
          {snapshot && !bot && <Detail>Open a workspace to see your bot’s page.</Detail>}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function WorkspacePage({
  service, bot, snapshot, onClose,
}: {
  readonly service: BottoService;
  readonly bot: Bot;
  readonly snapshot: ServiceSnapshot;
  readonly onClose?: () => void;
}) {
  const connected = snapshot.connection.state === "connected";
  const prose = proseFor(service);
  const stored = useSyncExternalStore(prose.subscribe, prose.current);
  const drafts = stored?.botId === bot.id ? stored : undefined;
  const [loadError, setLoadError] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const botId = bot.id;

  useEffect(() => {
    void prose.follow(service);
    if (!connected) return;
    let current = true;
    const revisions = prose.revisions();
    setLoadError(undefined);
    void service.loadBrain().then(
      (brain) => { if (current) prose.take(service, botId, brain, revisions); },
      (error: unknown) => { if (current) setLoadError(errorMessage(error)); },
    );
    return () => { current = false; };
  }, [service, prose, connected, botId, attempt]);

  const soul = drafts?.soul;
  const memory = drafts?.memory;
  useEffect(() => () => {
    // A waiting edit still gets its first attempt. Failed writes stay with the
    // draft until the person returns and chooses how to resolve them.
    for (const draft of [soul, memory]) {
      if (draft?.state.kind === "pending") void draft.flush();
    }
  }, [soul, memory]);

  return (
    <>
      <BotHeader bot={bot} service={service} connected={connected} onClose={onClose} />
      {drafts && proseParts.map((part) => (
        <ProseEditor
          key={part}
          title={part === "memory" ? "Memory" : proseTitle(part, bot.name)}
          draft={drafts[part]}
          read={async () => (await service.loadBrain())[part === "soul" ? "soulMarkdown" : "memoryMarkdown"]}
          connected={connected}
        />
      ))}
      {loadError && (
        <>
          <Detail error>Couldn’t load Personality, Memory and Skills. {loadError}</Detail>
          <Action label="Try again" disabled={!connected} onPress={() => setAttempt((value) => value + 1)} />
        </>
      )}
      {!drafts && !loadError && <Detail>{connected ? "Loading Personality and Memory…" : "Connect to load Personality and Memory."}</Detail>}
      <Routines service={service} spaces={snapshot.spaces} connected={connected} />
      {drafts && <Skills service={service} paths={drafts.skills} connected={connected} />}
      <Outputs service={service} botName={bot.name} connected={connected} />
      <Advanced service={service} bot={bot} folder={drafts?.workspaceRoot} connected={connected} />
    </>
  );
}

function BotHeader({ bot, service, connected, onClose }: {
  readonly bot: Bot;
  readonly service: BottoService;
  readonly connected: boolean;
  readonly onClose?: () => void;
}) {
  const colors = useBotColors();
  const [draft, setDraft] = useState<string>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const submitting = useRef(false);
  const text = draft ?? bot.name;

  async function commit(value: string): Promise<boolean> {
    if (submitting.current) return false;
    const name = value.trim();
    if (!name || name === bot.name) {
      setDraft(undefined);
      setError(undefined);
      return true;
    }
    if (!connected) {
      setError("Connect to change the name.");
      return false;
    }
    submitting.current = true;
    setSaving(true);
    setError(undefined);
    try {
      await service.renameBot(name);
      setDraft(undefined);
      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  }

  return (
    <>
      {onClose && (
        <Action label="Done" disabled={saving} onPress={async () => {
          if (await commit(text)) onClose();
        }} />
      )}
      <View style={styles.hero}>
        <Text accessibilityRole="header" style={[textStyle("title2"), { color: colors.ink }]}>Botto’s page</Text>
        <View style={styles.name}>
          <Field
            accessibilityLabel="Name"
            autoComplete="nickname"
            editable={!saving}
            maxLength={40}
            returnKeyType="done"
            style={[textStyle("largeTitle"), styles.nameField]}
            value={text}
            onChangeText={setDraft}
            onEndEditing={({ nativeEvent }) => void commit(nativeEvent.text)}
          />
          {error && (
            <>
              <Detail error>{error}</Detail>
              <Action label="Retry name change" disabled={!connected || saving} onPress={() => void commit(text)} />
              <Action label="Discard name change" onPress={() => {
                setDraft(undefined);
                setError(undefined);
              }} />
            </>
          )}
        </View>
        <Link href="/bot/look" style={[textStyle("headline"), styles.link, { color: colors.action }]}>Change look</Link>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { alignItems: "center", paddingHorizontal: space[5], paddingBottom: space[8] },
  content: { width: "100%", maxWidth: 620, gap: space[6] },
  hero: { alignItems: "center", gap: space[2], paddingTop: space[4] },
  name: { width: "100%", gap: space[2] },
  nameField: { textAlign: "center" },
  link: { minHeight: 44, paddingVertical: space[3] },
});
