import type { Message, PendingRequest } from "@botto/core/contract";
import { color, radius, space } from "@botto/core/tokens";
import { createContext, memo, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import {
  FlatList, Pressable, StyleSheet, Text, View,
  type FlatListProps, type LayoutRectangle, type ListRenderItemInfo, type NativeScrollEvent, type NativeSyntheticEvent,
} from "react-native";
import { textStyle } from "../design/fonts";
import { ReplyText, type SpaceTone } from "./ReplyText";
import { attentionChanged, offsetAfterCellResize, sameMessage, type TranscriptContent, TranscriptScrollPolicy } from "./transcriptPolicy";

export interface SpaceTranscriptProps {
  readonly messages: readonly Message[];
  /** Undefined while the host's current requests are unavailable. */
  readonly requests?: readonly PendingRequest[];
  readonly hasEarlierMessages: boolean;
  readonly isWorking: boolean;
  readonly isTyping: boolean;
  readonly botName: string;
  readonly tone: SpaceTone;
  readonly onAtLatestChange: (atLatest: boolean) => void;
  readonly onLayout: () => void;
}

type Row = {
  readonly key: string;
  readonly message: Message;
  readonly ambiguous: boolean;
};
const keyExtractor = (item: Row) => item.key;
const noRequests = [] as const;
const maintainPosition = { minIndexForVisible: 0 };

type CellProps = ComponentProps<NonNullable<FlatListProps<Row>["CellRendererComponent"]>>;
const CellLayout = createContext<(key: string, frame: LayoutRectangle) => void>(() => {});

function TranscriptCell({ item, onLayout, children, ...props }: CellProps) {
  const record = useContext(CellLayout);
  return (
    <View style={props.style} onFocusCapture={props.onFocusCapture} onLayout={(event) => {
      onLayout?.(event);
      record(item.key, event.nativeEvent.layout);
    }}>
      {children}
    </View>
  );
}

export function SpaceTranscript({
  messages, requests, hasEarlierMessages, isWorking, isTyping, botName, tone, onAtLatestChange, onLayout,
}: SpaceTranscriptProps) {
  const list = useRef<FlatList<Row>>(null);
  const policy = useRef(new TranscriptScrollPolicy());
  const previous = useRef<TranscriptContent>({ messages, requests: requests ?? noRequests });
  const reading = useRef(false);
  const offset = useRef(0);
  const frames = useRef(new Map<string, LayoutRectangle>());
  const [showsLatest, setShowsLatest] = useState(false);
  const { rows, hasAmbiguity } = useMemo(() => transcriptRows(messages), [messages]);
  const tail = messages.at(-1);
  const streamedMessage = isWorking && tail?.role === "assistant" && rows[0]?.message === tail ? rows[0].key : undefined;

  const recordCell = useCallback((key: string, frame: LayoutRectangle) => {
    const previousFrame = frames.current.get(key);
    frames.current.set(key, frame);
    if (!previousFrame || policy.current.shouldFollowLatest) return;
    const next = offsetAfterCellResize(offset.current, previousFrame, frame);
    if (next === offset.current) return;
    offset.current = next;
    list.current?.scrollToOffset({ offset: next, animated: false });
  }, []);

  const follow = useCallback(() => {
    if (policy.current.shouldFollowLatest) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, []);

  useLayoutEffect(() => {
    const content = { messages, requests: requests ?? previous.current.requests };
    const keys = new Set(rows.map((row) => row.key));
    for (const key of frames.current.keys()) if (!keys.has(key)) frames.current.delete(key);
    if (attentionChanged(previous.current, content)) {
      policy.current.contentChanged();
      setShowsLatest(policy.current.showsLatest);
      follow();
    }
    previous.current = content;
  }, [messages, requests, follow, rows]);

  function updatePosition(event: NativeSyntheticEvent<NativeScrollEvent>, scrolling: boolean) {
    offset.current = event.nativeEvent.contentOffset.y;
    policy.current.readerChanged(scrolling, offset.current);
    onAtLatestChange(policy.current.shouldFollowLatest);
    setShowsLatest(policy.current.showsLatest);
  }

  function latest() {
    reading.current = false;
    offset.current = 0;
    policy.current.requestLatest();
    setShowsLatest(false);
    follow();
    onAtLatestChange(true);
  }

  const renderItem = useCallback(({ item }: ListRenderItemInfo<Row>) => (
    <TranscriptRow message={item.message} ambiguous={item.ambiguous} streaming={streamedMessage === item.key} tone={tone} />
  ), [streamedMessage, tone]);

  return (
    <View style={styles.transcript}>
      <CellLayout value={recordCell}>
        <FlatList
          ref={list}
          testID="chat-transcript"
          accessibilityLabel="Conversation"
          inverted
          initialNumToRender={12}
          data={rows}
          renderItem={renderItem}
          CellRendererComponent={TranscriptCell}
          keyExtractor={keyExtractor}
          style={styles.transcript}
          contentContainerStyle={styles.content}
          contentInsetAdjustmentBehavior="never"
          automaticallyAdjustContentInsets={false}
          keyboardShouldPersistTaps="handled"
          maintainVisibleContentPosition={maintainPosition}
          onContentSizeChange={follow}
          onLayout={() => { follow(); onLayout(); }}
          scrollEventThrottle={16}
          onScrollBeginDrag={(event) => { reading.current = true; updatePosition(event, true); }}
          onScroll={(event) => {
            offset.current = event.nativeEvent.contentOffset.y;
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
          ListEmptyComponent={!isWorking ? (
            <Text style={[styles.notice, { color: color.inkSecondary[tone] }]}>Hello, {botName}.</Text>
          ) : undefined}
          ListHeaderComponent={isWorking ? (
            <View accessible accessibilityLabel={isTyping ? `${botName} is replying` : `${botName} is working`}
              testID={isTyping ? "chat-typing-indicator" : "chat-working-indicator"}
              style={[styles.indicator, { backgroundColor: color.surface[tone] }]}>
              <Text style={[styles.caption, { color: color.inkSecondary[tone] }]}>
                {isTyping ? "•••" : "Working…"}
              </Text>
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
          ) : undefined}
        />
      </CellLayout>
      {showsLatest && (
        <Pressable testID="chat-latest-messages" accessibilityRole="button" onPress={latest}
          style={[styles.latest, { backgroundColor: color.raised[tone], borderColor: color.line[tone] }]}>
          <Text style={[styles.caption, { color: color.action[tone] }]}>Latest messages</Text>
        </Pressable>
      )}
    </View>
  );
}

function transcriptRows(messages: readonly Message[]) {
  const counts = new Map<string, number>();
  for (const message of messages) counts.set(message.id, (counts.get(message.id) ?? 0) + 1);
  const occurrences = new Map<string, number>();
  const rows: Row[] = [];
  let hasAmbiguity = false;
  for (const message of messages) {
    // Work results and system notes feed the work-details reader in T16c.
    if (message.role === "tool" || message.role === "system") continue;
    const occurrence = occurrences.get(message.id) ?? 0;
    const ambiguous = (counts.get(message.id) ?? 0) > 1;
    hasAmbiguity ||= ambiguous;
    occurrences.set(message.id, occurrence + 1);
    rows.push({ key: JSON.stringify([message.id, occurrence]), message, ambiguous });
  }
  return { rows: rows.reverse(), hasAmbiguity };
}

interface TranscriptRowProps {
  readonly message: Message;
  readonly ambiguous: boolean;
  readonly streaming: boolean;
  readonly tone: SpaceTone;
}

const TranscriptRow = memo(function TranscriptRow({ message, ambiguous, streaming, tone }: TranscriptRowProps) {
  if (!message.text && !message.attachments.length && message.role !== "failure") return null;
  const outgoing = message.role === "user";
  return (
    <View testID={`transcript-message-${message.id}`}
      style={outgoing && [styles.outgoing, { backgroundColor: color.outgoing[tone] }]}>
      <ReplyText message={message} streaming={streaming} tone={tone} ambiguous={ambiguous} />
      {message.attachments.map((file, index) => (
        <Text key={`${index}:${file.path}`} style={[styles.caption, { color: outgoing ? color.onOutgoing[tone] : color.inkSecondary[tone] }]}>
          {file.name}
        </Text>
      ))}
    </View>
  );
}, (a, b) => a.ambiguous === b.ambiguous && a.streaming === b.streaming && a.tone === b.tone && sameMessage(a.message, b.message));

const styles = StyleSheet.create({
  transcript: { flex: 1 },
  content: { paddingHorizontal: space[4], paddingVertical: space[3], gap: space[4], width: "100%", maxWidth: 720, alignSelf: "center" },
  outgoing: { alignSelf: "flex-end", maxWidth: "86%", paddingHorizontal: space[4], paddingVertical: space[3], borderRadius: radius.card },
  caption: textStyle("caption"),
  notices: { gap: space[2], paddingVertical: space[3] },
  notice: { ...textStyle("caption"), textAlign: "center" },
  indicator: { borderRadius: radius.pill, alignSelf: "flex-start", paddingHorizontal: space[4], paddingVertical: space[2] },
  latest: {
    position: "absolute", alignSelf: "center", bottom: space[3], minHeight: 44, justifyContent: "center",
    paddingHorizontal: space[4], borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth,
  },
});
