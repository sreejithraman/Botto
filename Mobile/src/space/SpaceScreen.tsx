import type { BotLook, BottoService, ConnectionState, Conversation, Space } from "@botto/core/contract";
import { displayTitle, resolveLook } from "@botto/core/domain";
import { color, radius, space as spacing } from "@botto/core/tokens";
import { renderAvatarSvg, validateAvatar, type AvatarState } from "open-bot-avatar";
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, KeyboardAvoidingView, Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { SvgXml } from "react-native-svg";
import { textStyle } from "../design/fonts";
import { createConversationHaptics, haptics } from "../haptics";
import { useSpaceSelectionGate } from "../shell/Shell";
import { SpaceIcon } from "../shell/SpaceIcon";
import { SpaceIconSheet } from "../shell/SpaceIconPicker";
import { RichReplyOriginContext } from "./RichReply";
import { SpaceComposer } from "./SpaceComposer";
import { SpaceTranscript } from "./SpaceTranscript";
import type { StagedAttachment } from "./attachments/AttachmentImports";
import { rememberSentAttachmentPreviews, type SentAttachmentPreview } from "./attachments/sentAttachmentPreviews";
import { useSpaceReader } from "./useSpaceReader";
import { useSpaceRequests } from "./useSpaceRequests";

export interface SpaceScreenProps {
  readonly service: BottoService;
  /** Stable pairing/environment + workspace identity, with a separate scope for demo. */
  readonly workspaceScope: string;
  readonly space: Space;
  readonly focused: boolean;
  readonly onOpenBotPage: () => void;
}

export function SpaceScreen(props: SpaceScreenProps) {
  return <SelectedSpace key={JSON.stringify([props.workspaceScope, props.space.id])} {...props} />;
}

function SelectedSpace({ service, workspaceScope, space, focused, onOpenBotPage }: SpaceScreenProps) {
  const canOpenSpace = useSpaceSelectionGate();
  const feedback = useMemo(() => createConversationHaptics(haptics), [service]);
  const visibility = useRef(false);
  const feedbackSelection = useRef<string | null>(null);
  const [laidOut, setLaidOut] = useState(false);
  const [atLatest, setAtLatest] = useState(true);
  const [appActive, setAppActive] = useState(() => AppState.currentState === "active");
  const [pickingIcon, setPickingIcon] = useState(false);
  const [showingDetails, setShowingDetails] = useState(false);
  const [sentPreviews, setSentPreviews] = useState<{
    service: BottoService;
    entries: ReadonlyMap<string, SentAttachmentPreview>;
  }>();
  const recordSentAttachmentPreviews = useCallback((files: readonly StagedAttachment[]) => {
    if (!files.some(({ thumbnail, excerpt }) => thumbnail || excerpt)) return;
    setSentPreviews((previous) => ({
      service,
      entries: rememberSentAttachmentPreviews(previous?.service === service ? previous.entries : undefined, files),
    }));
  }, [service]);
  const requestCards = useSpaceRequests({
    service, scope: workspaceScope, spaceId: space.id, active: focused && appActive,
    covered: pickingIcon || showingDetails, archived: space.isArchived, canOpenSpace,
  });
  const { observeConversation: observeRequests, observeRoutines } = requestCards;
  const observeConversation = useCallback((
    conversation: Conversation | undefined, connection?: ConnectionState, unavailable?: boolean,
  ) => {
    observeRequests(conversation, connection, unavailable);
    const selection = conversation?.selection ?? null;
    feedbackSelection.current = selection;
    feedback.setReader(selection);
    if (selection === null) return;
    feedback.setVisible(selection, visibility.current);
    const signal = conversation?.signal;
    if (signal?.kind === "succeeded" || signal?.kind === "failed") {
      feedback.observe(selection, { lineage: selection, reaction: { id: signal.id, kind: signal.kind } });
    } else {
      feedback.observe(selection, { lineage: selection, signal });
    }
  }, [feedback, observeRequests]);
  const reader = useSpaceReader(service, workspaceScope, space.id, focused, canOpenSpace,
    observeConversation, observeRoutines);
  const { liveConversation, history } = reader;
  const marked = useRef<string>(undefined);
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  const { top } = useSafeAreaInsets();
  const transcriptVisible = focused && appActive && laidOut;
  const working = liveConversation?.isWorking === true;
  const waiting = (liveConversation?.pendingRequests.length ?? 0) > 0;
  const phase = liveConversation?.activity?.phase;
  const isTyping = working && phase === "replying";
  const previousStatus = history?.status ?? space.status;
  const status = waiting ? "Needs you" : working ? workCue[phase ?? "working"] :
    reader.offline || reader.failed ? (
      previousStatus === "working" ? "Previously working" :
        previousStatus === "waiting" ? "Previously waiting" : undefined
    ) : undefined;
  const title = displayTitle(space);
  const botName = reader.bot?.name ?? "Botto";
  const canPickIcon = !space.isMain && !space.isArchived;

  useEffect(() => {
    if (!focused || !canPickIcon) setPickingIcon(false);
  }, [canPickIcon, focused]);

  useLayoutEffect(() => {
    visibility.current = transcriptVisible;
    const selection = feedbackSelection.current;
    if (selection !== null) feedback.setVisible(selection, transcriptVisible);
    return () => {
      if (selection !== null) feedback.setVisible(selection, false);
    };
  }, [feedback, transcriptVisible]);

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state !== "active") {
        visibility.current = false;
        if (feedbackSelection.current !== null) feedback.setVisible(feedbackSelection.current, false);
      }
      setAppActive(state === "active");
    });
    return () => subscription.remove();
  }, [feedback]);

  useEffect(() => {
    const through = liveConversation?.visitMark;
    if (!transcriptVisible || !atLatest || working || !space.isUnread || !liveConversation || !through) return;
    const { selection, spaceId } = liveConversation;
    const mark = JSON.stringify([selection, through]);
    if (marked.current === mark) return;
    marked.current = mark;
    void service.markSpaceReadThrough({ spaceId, selection, through }).catch(() => {});
  }, [service, liveConversation, transcriptVisible, atLatest, working, space.isUnread]);

  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={top} style={[styles.page, { backgroundColor: color.paper[tone] }]}>
      <View style={styles.header}>
        <View style={[styles.pill, { backgroundColor: color.raised[tone], borderColor: color.lineSubtle[tone] }]}>
          <Pressable testID="t3-chat-header" accessibilityRole="button" accessibilityLabel={status ? `${title}, ${status}` : title}
            accessibilityHint={`Open ${botName}’s page.`} onPress={onOpenBotPage} style={styles.headerLink}>
            <HeaderFace look={reader.bot?.look} state={waiting ? "waiting" : working ? (phase === "thinking" ? "thinking" : "working") : "idle"} />
            <View style={styles.headerWords}>
              <Text testID="space-title" numberOfLines={1} style={[styles.title, { color: color.ink[tone] }]}>{title}</Text>
              {status && <Text style={[styles.caption, { color: color.action[tone] }]}>{status}</Text>}
            </View>
          </Pressable>
          {canPickIcon ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`Change icon for ${title}`} testID="space-header-icon"
              style={styles.iconButton} onPress={() => setPickingIcon(true)}>
              <SpaceIcon space={space} size={18} />
            </Pressable>
          ) : !space.isMain && <View style={styles.iconButton}><SpaceIcon space={space} size={18} /></View>}
        </View>
      </View>
      {focused && canPickIcon && pickingIcon && (
        <SpaceIconSheet item={space} botName={botName} onClose={() => setPickingIcon(false)} />
      )}

      {reader.failed && (
        <View style={styles.opening}>
          <Pressable testID="chat-opening-retry" accessibilityRole="button" onPress={reader.retry} style={styles.retry}>
            <Text style={[styles.body, { color: color.action[tone] }]}>Retry opening this space</Text>
          </Pressable>
        </View>
      )}
      {history ? (
        <RichReplyOriginContext.Provider value={transcriptVisible && (liveConversation || reader.offline) ? { service, spaceId: space.id, conversation: liveConversation } : undefined}>
          <SpaceTranscript
            artifactSource={{ service, scope: workspaceScope, spaceId: space.id, focused, conversation: liveConversation }}
            messages={history.messages}
            sentAttachmentPreviews={sentPreviews?.service === service ? sentPreviews.entries : undefined}
            requests={liveConversation?.pendingRequests}
            requestCards={requestCards}
            canOpenDetails={focused && appActive && !pickingIcon && !requestCards.confirmation}
            onDetailsChange={setShowingDetails}
            hasEarlierMessages={history.hasEarlierMessages}
            isWorking={working && !waiting}
            isTyping={isTyping}
            botName={botName}
            tone={tone}
            onAtLatestChange={setAtLatest}
            onLayout={() => setLaidOut(true)}
          />
        </RichReplyOriginContext.Provider>
      ) : reader.opening ? (
        <View style={styles.opening}>
          <ActivityIndicator color={color.action[tone]} />
          <Text style={[styles.body, { color: color.inkSecondary[tone] }]}>Opening your space…</Text>
        </View>
      ) : reader.offline && (
        <Text style={[styles.opening, styles.body, { color: color.inkSecondary[tone] }]}>
          No saved messages yet. Reconnect to pick this space up.
        </Text>
      )}
      {!space.isArchived && (
        <View style={styles.footer}>
          <SpaceComposer workspaceScope={workspaceScope} selectedSpace={space} bot={reader.bot} botName={botName} tone={tone}
            service={service} conversation={liveConversation} connection={reader.connection}
            active={focused && appActive} attachmentVisible={focused} canOpenSpace={canOpenSpace} feedback={feedback}
            recordSentAttachmentPreviews={recordSentAttachmentPreviews} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}


const workCue = { working: "Working…", thinking: "Thinking…", tools: "Using tools…", replying: "Replying…" };

const HeaderFace = memo(function HeaderFace({ look, state }: { look?: BotLook; state: AvatarState }) {
  const xml = useMemo(() => {
    const face = resolveLook(look, { validate: (definition) => {
      const result = validateAvatar(definition);
      return result.ok ? result.value : undefined;
    } });
    return renderAvatarSvg(face.definition, { color: face.color, mood: face.mood, state, size: 32, reducedMotion: true });
  }, [look, state]);
  return <SvgXml xml={xml} width={32} height={32} accessible={false} />;
});

const styles = StyleSheet.create({
  page: { flex: 1 },
  footer: { marginTop: "auto", paddingHorizontal: spacing[3], paddingBottom: spacing[2] },
  header: { alignItems: "center", paddingHorizontal: 60, paddingVertical: spacing[2] },
  pill: {
    flexDirection: "row", alignItems: "center", minHeight: 44,
    paddingStart: spacing[2], paddingEnd: spacing[3], paddingVertical: spacing[1],
    borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth, maxWidth: "100%",
  },
  headerLink: { flexShrink: 1, flexDirection: "row", alignItems: "center", minHeight: 44, gap: spacing[2] },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginEnd: -spacing[2] },
  headerWords: { flexShrink: 1 },
  title: textStyle("headline"),
  body: textStyle("body"),
  caption: textStyle("caption"),
  opening: { alignItems: "center", gap: spacing[2], padding: spacing[4], textAlign: "center" },
  retry: { minHeight: 44, justifyContent: "center" },
});
