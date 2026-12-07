import { BottoServiceError, type Bot, type BottoService, type ConnectionState, type Conversation, type ModelOption, type Space } from "@botto/core/contract";
import { currentModel, hasArrived, unconfirmedSend } from "@botto/core/presentation";
import { color, space } from "@botto/core/tokens";
import { Button, Host, Image, Menu } from "@expo/ui/swift-ui";
import {
  accessibilityHidden, accessibilityHint, accessibilityIdentifier, accessibilityLabel, background, buttonStyle, clipShape,
  disabled, font, frame, menuIndicator, menuStyle, tint as tintColor,
} from "@expo/ui/swift-ui/modifiers";
import { SymbolView } from "expo-symbols";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, AppState, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { textStyle } from "../design/fonts";
import nativeAttachments, { AttachmentPasteButton } from "../../modules/botto-attachments/BottoAttachments";
import type { createConversationHaptics } from "../haptics";
import { useCovered } from "./covering";
import { useSpaceDraft, type DraftCaret } from "./drafts";
import { QueuedMessages, type QueuedEdit } from "./QueuedMessages";
import { AttachmentImports, type StagedAttachment } from "./attachments/AttachmentImports";
import { AttachmentTiles } from "./attachments/AttachmentTiles";
import { pickAttachments, type AttachmentSource } from "./attachments/attachmentSources";

interface Props {
  readonly workspaceScope: string;
  readonly selectedSpace: Space;
  readonly bot?: Bot;
  readonly botName: string;
  readonly tone: "light" | "dark";
  readonly service: BottoService;
  readonly conversation?: Conversation;
  readonly connection?: ConnectionState;
  readonly active: boolean;
  readonly attachmentVisible?: boolean;
  readonly recordSentAttachmentPreviews: (files: readonly StagedAttachment[]) => void;
  readonly canOpenSpace?: () => boolean;
  readonly feedback: ReturnType<typeof createConversationHaptics>;
}

interface Operation {
  readonly busy: boolean;
  readonly stopping: boolean;
  readonly notice?: string | { readonly reconnect: string; readonly keepDraft: boolean };
  readonly editing?: QueuedEdit;
}

const idle: Operation = { busy: false, stopping: false };
const operations = new Map<string, Operation>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function publish(key: string, patch: Partial<Operation>) {
  const operation = { ...(operations.get(key) ?? idle), ...patch };
  if (!operation.busy && !operation.stopping && !operation.notice && !operation.editing) operations.delete(key);
  else operations.set(key, operation);
  listeners.forEach((listener) => listener());
}

type Delivery = "queue" | "steer" | "stop";

export function SpaceComposer({
  workspaceScope, selectedSpace, bot, botName, tone, service, conversation, connection, active,
  attachmentVisible: visible = active, canOpenSpace, feedback, recordSentAttachmentPreviews,
}: Props) {
  const covered = useCovered();
  const attachmentVisible = visible && !covered;
  const spaceId = selectedSpace.id;
  const { draft, edit, pasteText, caretAt, beginSend, finishSend } = useSpaceDraft(workspaceScope, spaceId);
  const label = `Message ${botName}`;
  const key = JSON.stringify([workspaceScope, spaceId]);
  const { busy, stopping, notice, editing } = useSyncExternalStore(subscribe, () => operations.get(key) ?? idle);
  const [imports] = useState(() => new AttachmentImports());
  // The field's last caret while focused. UIKit keeps it after the Paste control takes the tap.
  const field = useRef<{ focused: boolean; caret?: DraftCaret }>({ focused: false });
  const [placedCaret, placeCaret] = useState<{ start: number; end: number }>();
  const attachments = useSyncExternalStore(imports.subscribe, imports.snapshot);
  const selection = conversation?.selection;
  function needsReattachment({ opening }: StagedAttachment) {
    return opening.service !== service || opening.spaceId !== spaceId ||
      (selection !== undefined && opening.selection !== selection);
  }
  const hasStaleFiles = attachments.ready.some(needsReattachment);
  const unconfirmed = draft.pending?.send;
  const hasContent = draft.text.trim().length > 0 || attachments.ready.length > 0;
  const turnId = conversation?.activeTurnId;
  const working = conversation?.isWorking === true;
  const offersStop = working && (!hasContent || stopping || Boolean(unconfirmed) || attachments.busy || hasStaleFiles);
  const [modelList, setModelList] = useState<{ service: BottoService; options: readonly ModelOption[] }>();
  const models = modelList?.service === service ? modelList.options : [];
  const model = currentModel(models, selectedSpace.model, bot?.defaultModel);
  // A Space keeps showing its model while the list of models to choose from is unavailable, as in SwiftUI.
  const showsModel = models.length > 0 || Boolean(selectedSpace.model ?? bot?.defaultModel);

  // The field applies a placed caret as it commits. Holding it would move the caret on a later text change.
  useEffect(() => { if (placedCaret) placeCaret(undefined); }, [placedCaret]);

  useLayoutEffect(() => {
    imports.bind({ service, spaceId }, attachmentVisible && AppState.currentState !== "background" ? selection : undefined);
  }, [active, attachmentVisible, imports, selection, service, spaceId]);

  useLayoutEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "background") imports.hide();
    });
    return () => { subscription.remove(); imports.hide(); };
  }, [imports]);

  useEffect(() => {
    if (conversation && typeof operations.get(key)?.notice === "object") publish(key, { notice: undefined });
  }, [conversation, key]);

  useEffect(() => {
    if (!active || connection !== "connected") return;
    let current = true;
    void service.listModels().then((options) => {
      if (current) setModelList({ service, options });
    }, () => {
      // A refresh that fails keeps the list it had. A first load that fails leaves nothing to pick, rather than
      // loading for ever.
      if (current) setModelList((previous) => (previous?.service === service ? previous : { service, options: [] }));
    });
    return () => { current = false; };
  }, [active, connection, service]);

  async function perform(
    action: (opening: Conversation) => Promise<void>,
    failure: string,
    options: {
      reconnect: string;
      keepDraft?: boolean;
      onUncertain?: () => void;
      stopTurn?: string;
      quiet?: boolean;
    },
  ) {
    const reservation = options.stopTurn ? "stopping" : "busy";
    if (!active || operations.get(key)?.[reservation]) return;
    const blocked = { reconnect: options.reconnect, keepDraft: options.keepDraft === true };
    if (!conversation || canOpenSpace?.() === false) {
      publish(key, { notice: blocked });
      return;
    }
    publish(key, { [reservation]: true, notice: undefined });
    const finish = options.quiet ? undefined : options.stopTurn
      ? feedback.beginStop(conversation.selection, options.stopTurn)
      : feedback.beginAction(conversation.selection);
    try {
      await action(conversation);
      finish?.("accepted");
    } catch (error) {
      const code = error instanceof BottoServiceError ? error.code : undefined;
      if (code === "uncertain") options.onUncertain?.();
      finish?.(code === "uncertain" ? "uncertain" : code === "disconnected" ? "cancelled" : "failed");
      publish(key, {
        notice: code === "disconnected" ? blocked : code === "uncertain"
          ? "Botto couldn’t confirm the action. Check the conversation before trying again."
          : failure,
      });
    } finally {
      publish(key, { [reservation]: false });
    }
  }

  function checkMessage() {
    if (!unconfirmed || operations.get(key)?.stopping) return;
    void perform(async () => {
      const fresh = await service.selectSpace(spaceId);
      if (fresh?.spaceId !== spaceId) {
        throw new BottoServiceError({ code: "disconnected", message: "Open this Space again to check." });
      }
      const arrived = hasArrived(unconfirmed, fresh);
      finishSend(unconfirmed, arrived);
      if (arrived) {
        imports.consume(unconfirmed.attachments);
        AccessibilityInfo.announceForAccessibility("Your message arrived.");
      } else {
        publish(key, { notice: "The message didn’t arrive." });
      }
    }, "Couldn’t check your message.", { reconnect: "check the message", keepDraft: true, quiet: true });
  }

  async function pick(source: AttachmentSource) {
    const operation = operations.get(key);
    if (!active || !attachmentVisible || operation?.busy || operation?.stopping || unconfirmed || imports.snapshot().busy) return;
    if (!conversation || canOpenSpace?.() === false) {
      publish(key, { notice: { reconnect: "attach files", keepDraft: false } });
      return;
    }
    publish(key, { notice: undefined });
    // A batch only pastes while this Space still owns it.
    await imports.start((room) => pickAttachments(source, room), (text) => {
      const caret = pasteText(text, field.current.caret);
      field.current.caret = caret;
      if (caret) placeCaret({ start: caret.start, end: caret.end });
    });
  }

  function saveQueued() {
    const text = editing?.text.trim();
    if (!editing || !text || editing.uncertain || text === editing.message.text) return;
    void perform(async ({ selection }) => {
      await service.replaceQueuedMessage({ spaceId, selection, message: editing.message, text });
      publish(key, { editing: undefined });
      AccessibilityInfo.announceForAccessibility("Queued message updated.");
    }, "Couldn’t update the queued message. Your edits are still here.", {
      reconnect: "save the queued edit",
      onUncertain: () => publish(key, { editing: { ...editing, uncertain: true } }),
    });
  }

  function deliver(delivery: Delivery) {
    if (delivery === "stop") {
      if (!turnId) return;
      void perform(({ selection }) => service.stopTurn({ spaceId, selection, turnId }), "Couldn’t stop the response.",
        { reconnect: "stop the response", stopTurn: turnId });
      return;
    }
    const staged = imports.snapshot();
    if (!hasContent || unconfirmed || operations.get(key)?.stopping || staged.busy ||
        staged.ready.some(needsReattachment) || (delivery === "steer" && (!turnId || staged.ready.length))) return;
    const text = draft.text.trim();
    const files = staged.ready.map((item) => item.file);
    void perform(async (opening) => {
      const { selection } = opening;
      const send = unconfirmedSend(text, files, opening);
      beginSend(send);
      recordSentAttachmentPreviews(staged.ready);
      try {
        if (delivery === "steer" && turnId) await service.steer({ spaceId, selection, turnId, text });
        else await service.send({ spaceId, selection, text, attachments: files });
      } catch (error) {
        if (!(error instanceof BottoServiceError && error.code === "uncertain")) finishSend(send, false);
        throw error;
      }
      imports.consume(files);
      finishSend(send, true);
    }, "That didn’t send. Your message is still here.", {
      reconnect: "send", keepDraft: true,
    });
  }

  const primary: Delivery = offersStop ? "stop" : turnId && !attachments.ready.length ? "steer" : "queue";
  const actionLabel = offersStop ? "Stop response" : working ? (primary === "steer" ? "Steer message" : "Queue message") : "Send message";
  const symbol = offersStop ? "stop.fill" : primary === "steer" ? "arrow.turn.up.right" : "arrow.up";
  const canSend = !busy && !stopping && hasContent && !unconfirmed && !attachments.busy && !hasStaleFiles;
  const canStop = !stopping && Boolean(turnId);
  const canAct = active && (offersStop ? canStop : canSend);
  const canAttach = active && attachmentVisible && !busy && !stopping && !attachments.busy && !unconfirmed;
  const fill = !canAct ? color.surface[tone] : offersStop ? color.ink[tone] : color.action[tone];
  const tint = !canAct ? color.inkTertiary[tone] : offersStop ? color.paper[tone] : color.onAction[tone];
  const noticeText = typeof notice === "object"
    ? (connection === "disconnected" ? `Reconnect to ${notice.reconnect}.` :
      connection === "connected" ? "Opening this Space…" : "Connecting…") +
      (notice.keepDraft ? " Your message is kept." : "")
    : notice ?? (unconfirmed && !busy ? "Botto couldn’t confirm your message." : attachments.notice);
  return (
    <View>
      <QueuedMessages messages={conversation?.queuedMessages ?? []} editing={editing} connected={Boolean(conversation)} busy={busy} tone={tone}
        onEdit={(message) => publish(key, { editing: { message, text: message.text }, notice: undefined })}
        onChange={(text) => editing && publish(key, { editing: { ...editing, text } })}
        onCancel={() => publish(key, { editing: undefined, notice: undefined })}
        onKeep={() => {
          if (!editing) return;
          edit(draft.text.trim() && draft.text !== editing.text ? `${draft.text}\n\n${editing.text}` : editing.text);
          publish(key, { editing: undefined, notice: undefined });
          AccessibilityInfo.announceForAccessibility("Kept as draft.");
        }}
        onSave={saveQueued}
      />
      {noticeText && (
        <Text accessibilityRole={typeof notice === "object" ? "text" : "alert"}
          style={[styles.notice, { color: color.inkSecondary[tone] }]}>{noticeText}</Text>
      )}
      {unconfirmed && !busy && (
        <Pressable accessibilityRole="button" disabled={stopping} onPress={checkMessage} style={styles.check}>
          <Text style={[styles.notice, { color: color.action[tone] }]}>Check message</Text>
        </Pressable>
      )}
      {hasStaleFiles && (
        <Text accessibilityRole="alert" style={[styles.notice, { color: color.inkSecondary[tone] }]}>
          Remove and attach these files again before sending.
        </Text>
      )}
      <AttachmentTiles ready={attachments.ready} pending={attachments.pending} locked={busy || Boolean(unconfirmed)} tone={tone}
        needsReattachment={needsReattachment}
        onRemove={(path) => {
          if (!operations.get(key)?.busy && !unconfirmed) imports.remove(path);
        }} onCancel={(id) => imports.cancel(id)} onCancelAll={() => imports.cancelAll()} />
      <View style={[styles.composer, { backgroundColor: color.raised[tone], borderColor: color.line[tone] }]}>
        <TextInput
          testID="t3-space-message"
          accessibilityLabel={label}
          placeholder={label}
          placeholderTextColor={color.inkTertiary[tone]}
          style={[styles.message, { color: color.ink[tone] }]}
          value={draft.text}
          selection={placedCaret}
          onChangeText={(text) => {
            edit(text);
            // Fabric reports the new selection after the text. Without one, the old caret no longer applies.
            field.current.caret = undefined;
          }}
          onFocus={() => { field.current.focused = true; }}
          onBlur={() => { field.current.focused = false; }}
          onSelectionChange={({ nativeEvent: { selection: range } }) => {
            if (field.current.focused) field.current.caret = caretAt(range);
          }}
          multiline
        />
        <View style={styles.controls}>
          <Host matchContents>
            <Menu label={<Image systemName="plus" color={color.inkSecondary[tone]}
              modifiers={[font({ size: 17, weight: "medium" }), frame({ width: 44, height: 44 }), accessibilityHidden()]} />}
              modifiers={[menuStyle("button"), buttonStyle("plain"), menuIndicator("hidden"),
                accessibilityLabel("Add attachment"), accessibilityIdentifier("composer-add-attachment"),
                disabled(!canAttach)]}>
              <Button label="Photo library" systemImage="photo" onPress={() => void pick("photos")} />
              <Button label="Choose a file" systemImage="doc" onPress={() => void pick("files")} />
            </Menu>
          </Host>
          <AttachmentPasteButton style={styles.paste} testID="composer-paste-attachment" enabled={canAttach}
            tint={color.inkSecondary[tone]} fill={color.raised[tone]}
            onPaste={({ nativeEvent: { offer } }) => {
              void pick({ paste: offer }).finally(() => nativeAttachments.discardPaste(offer));
            }} />
          <View style={styles.model}>
            {showsModel && (
              <Host matchContents>
                <Menu label={model.label} modifiers={[
                  frame({ minHeight: 44 }), tintColor(color.action[tone]), accessibilityLabel(`Model: ${model.label}`),
                ]}>
                  {models.length === 0 && (
                    <Button modifiers={[disabled(true)]} label={connection !== "connected" ? "Connect to switch models" :
                      modelList?.service === service ? "No models available" : "Loading models…"} />
                  )}
                  {models.map((option) => (
                    <Button key={option.id} label={option.label} systemImage={option.id === model.option?.id ? "checkmark" : undefined}
                      onPress={() => void perform(() => service.setSpaceModel(spaceId, option), "The model didn’t change.",
                        { reconnect: "change the model", quiet: true })} />
                  ))}
                </Menu>
              </Host>
            )}
          </View>
          {working ? (
            <Host matchContents>
              <Menu
                label={<Image systemName={symbol} size={offersStop ? 14 : 19} color={tint}
                  modifiers={[frame({ width: 44, height: 44 }), background(fill), clipShape("circle")]} />}
                modifiers={[
                  menuStyle("button"), buttonStyle("plain"), menuIndicator("hidden"), disabled(!canAct),
                  accessibilityLabel(actionLabel), accessibilityIdentifier("t3-space-send"),
                  accessibilityHint("Touch and hold for message options."),
                ]}
                onPrimaryAction={() => deliver(primary)}
              >
                <Button label="Steer" systemImage="arrow.turn.up.right" modifiers={[disabled(!canSend || !turnId || attachments.ready.length > 0)]}
                  onPress={() => deliver("steer")} />
                <Button label="Queue" systemImage="text.badge.plus" modifiers={[disabled(!canSend)]}
                  onPress={() => deliver("queue")} />
                <Button label="Stop response" systemImage="stop.fill" role="destructive" modifiers={[disabled(!canStop)]}
                  onPress={() => deliver("stop")} />
              </Menu>
            </Host>
          ) : (
            <Pressable testID="t3-space-send" accessibilityRole="button" accessibilityLabel={actionLabel}
              accessibilityState={{ busy }} disabled={!canAct} onPress={() => deliver(primary)}
              style={[styles.send, { backgroundColor: fill }]}>
              <SymbolView accessible={false} name={symbol} size={19} tintColor={tint} />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  composer: {
    alignSelf: "center", width: "100%", maxWidth: 780, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 26, padding: space[2],
  },
  message: { ...textStyle("body"), padding: space[2], minHeight: 44, maxHeight: 100 },
  notice: { ...textStyle("footnote"), marginBottom: space[2], marginHorizontal: space[2] },
  check: { alignSelf: "flex-start", minHeight: 44, justifyContent: "center" },
  controls: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] },
  model: { flex: 1, alignItems: "flex-start" },
  paste: { width: 44, height: 44 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
});
