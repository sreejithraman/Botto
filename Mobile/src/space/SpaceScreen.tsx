import type { BotLook, BottoService, Space } from "@botto/core/contract";
import { displayTitle, resolveLook } from "@botto/core/domain";
import { color, radius, space as spacing } from "@botto/core/tokens";
import { renderAvatarSvg, validateAvatar, type AvatarState } from "open-bot-avatar";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, AppState, Pressable, StyleSheet, Text, useColorScheme, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { textStyle } from "../design/fonts";
import { useSpaceSelectionGate } from "../shell/Shell";
import { SpaceIcon } from "../shell/SpaceIcon";
import { SpaceIconSheet } from "../shell/SpaceIconPicker";
import { SpaceTranscript } from "./SpaceTranscript";
import { useSpaceReader } from "./useSpaceReader";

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
  const reader = useSpaceReader(service, workspaceScope, space.id, focused, canOpenSpace);
  const { liveConversation, history } = reader;
  const [laidOut, setLaidOut] = useState(false);
  const [atLatest, setAtLatest] = useState(true);
  const [appActive, setAppActive] = useState(() => AppState.currentState === "active");
  const [pickingIcon, setPickingIcon] = useState(false);
  const marked = useRef<string>(undefined);
  const tone = useColorScheme() === "dark" ? "dark" : "light";
  // T16b can pair this visibility with liveConversation.selection for conversation haptics.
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

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => { setAppActive(state === "active"); });
    return () => subscription.remove();
  }, []);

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
    <View style={[styles.page, { backgroundColor: color.paper[tone] }]}>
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
        <SpaceIconSheet item={space} service={service} botName={botName} onClose={() => setPickingIcon(false)} />
      )}

      {reader.failed && (
        <View style={styles.opening}>
          <Pressable testID="chat-opening-retry" accessibilityRole="button" onPress={reader.retry} style={styles.retry}>
            <Text style={[styles.body, { color: color.action[tone] }]}>Retry opening this space</Text>
          </Pressable>
        </View>
      )}
      {history ? (
        <SpaceTranscript
          messages={history.messages}
          requests={liveConversation?.pendingRequests}
          hasEarlierMessages={history.hasEarlierMessages}
          isWorking={working && !waiting}
          isTyping={isTyping}
          botName={botName}
          tone={tone}
          onAtLatestChange={setAtLatest}
          onLayout={() => setLaidOut(true)}
        />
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
    </View>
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
