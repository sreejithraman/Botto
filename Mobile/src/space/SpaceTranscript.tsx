import type { BotLook, Message, PendingRequest } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import { memo, useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FlatList, Pressable, StyleSheet, Text, View,
  type ListRenderItemInfo, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";
import { BotAvatar } from "../avatar";
import { textStyle } from "../design/fonts";
import { useCovering } from "./covering";
import { RequestCards, RequestConfirmation } from "./RequestCard";
import type { SpaceRequests } from "./useSpaceRequests";
import { WorkDetailsRow, WorkDetailsSheet } from "./WorkDetails";
import { SentAttachmentDeck } from "./attachments/SentAttachmentDeck";
import type { SentAttachmentPreview } from "./attachments/sentAttachmentPreviews";
import { ArtifactCard } from "./files/ArtifactCard";
import { ArtifactReader, type ArtifactSelection } from "./files/ArtifactReader";
import { messageFiles, type ArtifactSource } from "./files/artifactSource";
import { ReplyText, type SpaceTone } from "./ReplyText";
import { attentionChanged, sameMessage, type TranscriptContent, TranscriptScrollPolicy } from "./transcriptPolicy";

export interface SpaceTranscriptProps {
  readonly messages: readonly Message[];
  readonly artifactSource?: ArtifactSource;
  readonly sentAttachmentPreviews?: ReadonlyMap<string, SentAttachmentPreview>;
  /** Undefined while the host's current requests are unavailable. */
  readonly requests?: readonly PendingRequest[];
  readonly requestCards?: SpaceRequests;
  readonly canOpenDetails?: boolean;
  readonly onDetailsChange?: (open: boolean) => void;
  readonly hasEarlierMessages: boolean;
  readonly isWorking: boolean;
  readonly isTyping: boolean;
  readonly botName: string;
  readonly botLook?: BotLook;
  /** No connection: an empty Space says it has nothing saved rather than inviting a first message. */
  readonly offline?: boolean;
  readonly tone: SpaceTone;
  readonly onAtLatestChange: (atLatest: boolean) => void;
  readonly onLayout: () => void;
}

type MessageRow = {
  readonly kind: "message";
  readonly key: string;
  readonly message: Message;
  readonly ambiguous: boolean;
};
type WorkRow = { readonly kind: "work"; readonly key: string; readonly messages: readonly Message[] };
type Row = MessageRow | WorkRow;
const keyExtractor = (item: Row) => item.key;
const noRequests = [] as const;
const anchorLatest = { minIndexForVisible: 0 };
const anchorHistory = { minIndexForVisible: 1 };

export function SpaceTranscript({
  messages, artifactSource, sentAttachmentPreviews, requests, requestCards, canOpenDetails = true, onDetailsChange,
  hasEarlierMessages, isWorking, isTyping, botName, botLook, offline, tone, onAtLatestChange, onLayout,
}: SpaceTranscriptProps) {
  const list = useRef<FlatList<Row>>(null);
  const [fileReader, setFileReader] = useState<{ source: ArtifactSource; selection: ArtifactSelection }>();
  const fileSource = useRef(artifactSource);
  useLayoutEffect(() => { fileSource.current = artifactSource; }, [artifactSource]);
  const openFile = useCallback((selection: ArtifactSelection) => {
    const source = fileSource.current;
    if (source?.focused) setFileReader((open) => open ?? { source, selection });
  }, []);
  const readerCurrent = artifactSource?.focused && fileReader?.source.service === artifactSource.service &&
    fileReader.source.scope === artifactSource.scope && fileReader.source.spaceId === artifactSource.spaceId;
  useCovering(Boolean(readerCurrent && fileReader));
  useLayoutEffect(() => {
    if (!readerCurrent && fileReader) setFileReader(undefined);
  }, [readerCurrent, fileReader]);

  const policy = useRef(new TranscriptScrollPolicy());
  const previous = useRef<TranscriptContent>({ messages, requests: requests ?? noRequests });
  const previousRoutines = useRef(requestCards?.routines);
  const reading = useRef(false);
  const [anchoringHistory, setAnchoringHistory] = useState(false);
  const [showsLatest, setShowsLatest] = useState(false);
  const { rows, hasAmbiguity } = useMemo(() => transcriptRows(messages), [messages]);
  const tail = rows[0];
  const streamedMessage = isWorking && tail?.kind === "message" && tail.message === messages.at(-1) &&
    tail.message.role === "assistant" ? tail.key : undefined;
  const activeWork = isWorking && tail?.kind === "work" && tail.messages.at(-1) === messages.at(-1) &&
    tail.messages[0].role === "tool" ? tail.key : undefined;
  const routines = requestCards?.routines;
  const hasRequestCards = requestCards && (
    requestCards.requests.length > 0 || requestCards.routines.length > 0 || requestCards.routineResults.length > 0
  );
  const [details, setDetails] = useState<WorkRow>();
  const currentDetails = canOpenDetails && details && rows.find((row): row is WorkRow =>
    row.kind === "work" && row.key === details.key && details.messages.every((original, index) => {
      const current = row.messages[index];
      return current?.id === original.id && current.role === original.role && current.toolName === original.toolName;
    }));
  useLayoutEffect(() => {
    onDetailsChange?.(Boolean(currentDetails));
    if (details && !currentDetails) setDetails(undefined);
  }, [details, currentDetails, onDetailsChange]);

  // An inverted row grows toward the newest edge while its origin stays fixed.
  // Anchor beyond the newest row so UIKit adjusts during the same layout pass.
  // FlatList already accounts for the work indicator in ListHeaderComponent.
  const anchor = anchoringHistory && rows.length > 0 ? anchorHistory : anchorLatest;

  const follow = useCallback(() => {
    if (policy.current.shouldFollowLatest) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  useLayoutEffect(() => {
    const content = { messages, requests: requests ?? previous.current.requests };
    const previousKeys = previousRoutines.current;
    const newRoutineQuestion = routines?.some((row) => !previousKeys?.some(({ key }) => key === row.key));
    if (newRoutineQuestion || attentionChanged(previous.current, content)) {
      policy.current.contentChanged();
      setShowsLatest(policy.current.showsLatest);
      follow();
    }
    previous.current = content;
    previousRoutines.current = routines;
  }, [messages, requests, routines, follow]);

  function updatePosition(event: NativeSyntheticEvent<NativeScrollEvent>, scrolling: boolean) {
    policy.current.readerChanged(scrolling, event.nativeEvent.contentOffset.y);
    const atLatest = policy.current.shouldFollowLatest;
    setAnchoringHistory(!atLatest);
    onAtLatestChange(atLatest);
    setShowsLatest(policy.current.showsLatest);
  }

  function latest() {
    reading.current = false;
    policy.current.requestLatest();
    setAnchoringHistory(false);
    setShowsLatest(false);
    follow();
    onAtLatestChange(true);
  }

  const renderItem = useCallback(({ item }: ListRenderItemInfo<Row>) => (
    item.kind === "work" ? (
      <WorkDetailsRow messages={item.messages} tone={tone}
        working={item.key === activeWork}
        onOpen={() => { if (canOpenDetails) setDetails(item); }} />
    ) : <TranscriptRow message={item.message} ambiguous={item.ambiguous} streaming={streamedMessage === item.key}
      tone={tone} openFile={artifactSource?.focused ? openFile : undefined}
      sentAttachmentPreviews={item.message.role === "user" ? sentAttachmentPreviews : undefined} />
  ), [artifactSource?.focused, openFile, sentAttachmentPreviews, streamedMessage, tone, activeWork, canOpenDetails]);

  return (
    <View style={styles.transcript}>
      <FlatList
        ref={list}
        testID="chat-transcript"
        accessibilityLabel="Conversation"
        inverted
        initialNumToRender={12}
        data={rows}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        style={styles.transcript}
        contentContainerStyle={[styles.content, rows.length === 0 && styles.empty]}
        contentInsetAdjustmentBehavior="never"
        automaticallyAdjustContentInsets={false}
        keyboardShouldPersistTaps="handled"
        maintainVisibleContentPosition={anchor}
        onContentSizeChange={follow}
        onLayout={() => { follow(); onLayout(); }}
        scrollEventThrottle={16}
        onScrollBeginDrag={(event) => { reading.current = true; updatePosition(event, true); }}
        onScroll={(event) => {
          if (reading.current) updatePosition(event, true);
        }}
        onScrollEndDrag={(event) => {
          const target = event.nativeEvent.targetContentOffset?.y;
          // iOS gives the predicted stop when a drag will coast.
          reading.current = target !== undefined && Math.abs(target - event.nativeEvent.contentOffset.y) > 1;
          updatePosition(event, reading.current);
        }}
        onMomentumScrollBegin={(event) => {
          if (reading.current) updatePosition(event, true);
        }}
        onMomentumScrollEnd={(event) => {
          if (reading.current) updatePosition(event, false);
          reading.current = false;
        }}
        ListEmptyComponent={!isWorking && !hasRequestCards ? (
          <View style={styles.greeting}>
            <BotAvatar look={botLook} size={90} motion={artifactSource?.focused === false ? "still" : "live"} />
            <Text accessibilityRole="header" style={[styles.greetingTitle, { color: color.ink[tone] }]}>Hello, {botName}.</Text>
            <Text style={[styles.greetingBody, { color: color.inkSecondary[tone] }]}>
              {offline ? "No saved messages yet.\nReconnect to pick this space up." : "A thought, a question, a little job.\nThis is a good place to start."}
            </Text>
          </View>
        ) : undefined}
        ListHeaderComponent={isWorking || hasRequestCards ? (
          <View style={styles.notices}>
            {isWorking && (
              <View accessible accessibilityLabel={isTyping ? `${botName} is replying` : `${botName} is working`}
                testID={isTyping ? "chat-typing-indicator" : "chat-working-indicator"}
                style={[styles.indicator, { backgroundColor: color.surface[tone] }]}>
                <Text style={[styles.caption, { color: color.inkSecondary[tone] }]}>
                  {isTyping ? "•••" : "Working…"}
                </Text>
              </View>
            )}
            {requestCards && <RequestCards items={requestCards} tone={tone} />}
          </View>
        ) : undefined}
        ListFooterComponent={hasEarlierMessages || hasAmbiguity ? (
          <View style={styles.notices}>
            {hasEarlierMessages && (
              <Text testID="chat-earlier-history" style={[styles.notice, { color: color.inkSecondary[tone] }]}>
                Some earlier history isn’t available on this device yet.
              </Text>
            )}
            {hasAmbiguity && (
              <Text style={[styles.notice, { color: color.inkSecondary[tone] }]}>
                Some messages have duplicate identities.
              </Text>
            )}
          </View>
        ) : <View collapsable={false} />}
      />
      {/* Text scrolling out at the top fades away, so no cut line of it shows under the header. */}
      <Svg pointerEvents="none" width="100%" height={space[4]} style={styles.fade}>
        <Defs>
          <LinearGradient id="transcript-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color.paper[tone]} stopOpacity={1} />
            <Stop offset="1" stopColor={color.paper[tone]} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#transcript-fade)" />
      </Svg>
      {readerCurrent && fileReader && artifactSource && (
        <ArtifactReader selection={fileReader.selection} source={artifactSource} tone={tone}
          onClose={() => setFileReader(undefined)} />
      )}
      {showsLatest && (
        <Pressable testID="chat-latest-messages" accessibilityRole="button" onPress={latest}
          style={[styles.latest, { backgroundColor: color.raised[tone], borderColor: color.line[tone] }]}>
          <Text style={[styles.caption, { color: color.action[tone] }]}>Latest messages</Text>
        </Pressable>
      )}
      {currentDetails && <WorkDetailsSheet messages={currentDetails.messages} tone={tone} close={() => setDetails(undefined)} />}
      {requestCards && <RequestConfirmation items={requestCards} tone={tone} />}
    </View>
  );
}

function transcriptRows(messages: readonly Message[]) {
  const counts = new Map<string, number>();
  for (const message of messages) counts.set(message.id, (counts.get(message.id) ?? 0) + 1);
  const occurrences = new Map<string, number>();
  const rows: Row[] = [];
  let hasAmbiguity = false;
  let tools: Message[] = [];
  function flushTools() {
    if (tools.length === 0) return;
    rows.push({ kind: "work", key: JSON.stringify(["work", tools[0].id]), messages: tools });
    tools = [];
  }

  for (const message of messages) {
    const occurrence = occurrences.get(message.id) ?? 0;
    const ambiguous = (counts.get(message.id) ?? 0) > 1;
    hasAmbiguity ||= ambiguous;
    occurrences.set(message.id, occurrence + 1);
    if (message.role === "tool" && !ambiguous) {
      tools.push(message);
      continue;
    }
    flushTools();
    if (message.role === "system" && !ambiguous) {
      rows.push({ kind: "work", key: JSON.stringify(["work", message.id]), messages: [message] });
    } else {
      rows.push({ kind: "message", key: JSON.stringify([message.id, occurrence]), message, ambiguous });
    }
  }
  flushTools();
  return { rows: rows.reverse(), hasAmbiguity };
}

interface TranscriptRowProps {
  readonly message: Message;
  readonly ambiguous: boolean;
  readonly streaming: boolean;
  readonly tone: SpaceTone;
  readonly openFile?: (selection: ArtifactSelection) => void;
  readonly sentAttachmentPreviews?: ReadonlyMap<string, SentAttachmentPreview>;
}

const TranscriptRow = memo(function TranscriptRow({ message, ambiguous, streaming, tone, openFile, sentAttachmentPreviews }: TranscriptRowProps) {
  if (!message.text && !message.attachments.length && message.role !== "failure") return null;
  const outgoing = message.role === "user";
  const files = messageFiles(message, streaming);
  const originals = message.attachments;
  // The ordinary cards already consolidate repeated paths. The deck keeps every original index.
  if (outgoing && message.id && message.id !== "inflight-user" && originals.length === files.length &&
      (originals.length > 1 || originals.some((file) => sentAttachmentPreviews?.has(file.path)))) {
    return (
      <View testID={`transcript-message-${message.id}`} style={styles.outgoingDeck}>
        <SentAttachmentDeck key={JSON.stringify(originals.map(({ path }) => path))}
          files={originals} previews={sentAttachmentPreviews} tone={tone}
          onOpen={!ambiguous && openFile ? (index) => openFile({ producer: message, files: originals, index, transient: false }) : undefined} />
        {message.text && (
          <View style={[styles.outgoing, { backgroundColor: color.outgoing[tone] }]}>
            <ReplyText message={message} streaming={streaming} tone={tone} ambiguous={ambiguous} originalFiles={files} />
          </View>
        )}
      </View>
    );
  }
  return (
    <View testID={`transcript-message-${message.id}`}
      style={outgoing && [styles.outgoing, { backgroundColor: color.outgoing[tone] }]}>
      {ambiguous && (message.role === "tool" || message.role === "system") && (
        <Text style={[styles.caption, { color: color.inkSecondary[tone] }]}>
          {message.toolName ?? (message.role === "tool" ? "Tool" : "System")}
        </Text>
      )}
      <ReplyText message={message} streaming={streaming} tone={tone} ambiguous={ambiguous} originalFiles={files} />
      {files.length > 0 && (
        <View style={[styles.files, outgoing && styles.outgoingFiles]}>
          {files.map((file, index) => (
            <ArtifactCard key={file.path} file={file} tone={tone} outgoing={outgoing}
              onOpen={!ambiguous && openFile ? () => openFile({ producer: message, files, index, transient: streaming }) : undefined} />
          ))}
        </View>
      )}
    </View>
  );
}, (a, b) => a.ambiguous === b.ambiguous && a.streaming === b.streaming && a.tone === b.tone && a.openFile === b.openFile &&
  a.sentAttachmentPreviews === b.sentAttachmentPreviews && sameMessage(a.message, b.message));

const styles = StyleSheet.create({
  transcript: { flex: 1 },
  fade: { position: "absolute", top: 0, left: 0 },
  content: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[4], width: "100%", maxWidth: 720, alignSelf: "center" },
  outgoing: { alignSelf: "flex-end", maxWidth: "86%", paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: radius.card },
  outgoingDeck: { alignItems: "flex-end", gap: space[2] },
  caption: textStyle("caption"),
  files: { gap: space[2], marginTop: space[2] },
  outgoingFiles: { width: 220, maxWidth: "100%" },
  notices: { gap: space[2], paddingVertical: space[3] },
  empty: { flexGrow: 1 },
  greeting: { flexGrow: 1, alignItems: "center", justifyContent: "center", gap: space[4], paddingVertical: 44 },
  greetingTitle: { ...textStyle("title2"), textAlign: "center" },
  greetingBody: { ...textStyle("subheadline"), textAlign: "center" },
  notice: { ...textStyle("caption"), textAlign: "center" },
  indicator: { borderRadius: radius.pill, alignSelf: "flex-start", paddingHorizontal: space[4], paddingVertical: space[2] },
  latest: {
    position: "absolute", alignSelf: "center", bottom: space[3], minHeight: 44, justifyContent: "center",
    paddingHorizontal: space[4], borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth,
  },
});
