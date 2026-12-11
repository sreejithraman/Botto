import { type Attachment, attachmentLimits, BottoServiceError, type ModelOption } from "@botto/core/contract";
import { displayTitle, greeting, needsYou, whileYouWereAway } from "@botto/core/domain";
import { shortTime } from "@botto/core/presentation";
import { color, radius, space } from "@botto/core/tokens";
import { Button, Host, Menu } from "@expo/ui/swift-ui";
import { disabled, frame, tint } from "@expo/ui/swift-ui/modifiers";
import { setStringAsync } from "expo-clipboard";
import { SymbolView } from "expo-symbols";
import { type ComponentRef, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Image, Keyboard, KeyboardAvoidingView, Pressable, ScrollView,
  StyleSheet, Text, TextInput, View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { textStyle } from "../design/fonts";
import { AttachControls } from "../space/attachments/AttachControls";
import {
  attachmentBudgetNotice, type AttachmentInput, type AttachmentSource, pickAttachments,
} from "../space/attachments/attachmentSources";
import { setSpaceDraft } from "../space/drafts";
import { emptyFreshDraft, type FreshAttachment } from "./freshDraft";
import { useShell } from "./Shell";
import { useTone } from "./ShellControls";
import { useStillFace } from "./shellIcons";

/** The greeting's face, drawn at the size it shows so its edges stay smooth. */
const faceSize = 96;

export function FreshSpace({ focused, onOpenBotPage }: { focused: boolean; onOpenBotPage: () => void }) {
  const {
    service, workspace, workspaceScope, openSpace, openCreatedSpace, fresh, openMain, retryWorkspace,
    withFreshOpening, navigationVersion, opening, openError, ready, groups, connected,
  } = useShell();
  const { draft: { name, text, model, files, pending, error, created, uncertain, connectionBlocked }, lock, update } = fresh;
  const tone = useTone();
  const { top: topInset } = useSafeAreaInsets();
  const [models, setModels] = useState<readonly ModelOption[]>([]);
  const exposure = useRef<object | undefined>(undefined);
  const message = useRef<ComponentRef<typeof TextInput>>(null);
  const botName = workspace.bot?.name ?? "Botto";
  const face = useStillFace(workspace.bot?.look, faceSize);
  const defaultModel = workspace.bot?.defaultModel;
  const defaultLabel = models.find((option) =>
    option.providerInstanceId === defaultModel?.providerInstanceId && option.modelId === defaultModel.model,
  )?.label;
  const notes = whileYouWereAway(workspace.spaces);
  const hasMessage = Boolean(text.trim() || files.length);
  const canEdit = pending === undefined && !created && !uncertain;

  useLayoutEffect(() => {
    exposure.current = focused ? {} : undefined;
    return () => { exposure.current = undefined; };
  }, [focused, lock]);

  const needsMain = ready && !groups.main;
  useEffect(() => {
    if (focused && connected && needsMain && !lock.operation) openMain();
  }, [connected, focused, lock, needsMain, openMain]);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    void service.listModels().then((choices) => {
      if (active) setModels(choices);
    }, () => {});
    return () => { active = false; };
  }, [focused, service]);

  useEffect(() => {
    if (connected && connectionBlocked) update({ connectionBlocked: false });
  }, [connected, connectionBlocked, update]);

  // The Space composer's picker and Paste. The draft holds each file's bytes until send (at most one message's
  // 50 MB), so no copy outlives the add.
  async function pick(source: AttachmentSource) {
    if (!exposure.current || !canEdit || lock.operation) return;
    lock.operation = { kind: "pick" };
    update({ pending: "pick", error: undefined });
    let inputs: readonly AttachmentInput[] = [];
    try {
      const picked = await pickAttachments(source, attachmentLimits.count - files.length);
      inputs = picked.inputs;
      if (picked.text) update((draft) => ({ text: draft.text + picked.text }));
      if (files.length + inputs.length > attachmentLimits.count) throw new Error(attachmentBudgetNotice);
      let remaining = attachmentLimits.totalBytes - files.reduce((bytes, file) => bytes + file.data.byteLength, 0);
      const added: FreshAttachment[] = [];
      for (const input of inputs) {
        const { data, name = input.name, mimeType = input.mimeType } = await input.read(remaining);
        remaining -= data.byteLength;
        added.push({ id: String(nextFile++), name, mimeType, data });
      }
      update((draft) => ({ files: [...draft.files, ...added] }));
    } catch (failure) {
      update({ error: failure instanceof Error ? failure.message : "Couldn’t add the attachment." });
    } finally {
      for (const input of inputs) input.discard();
      lock.operation = undefined;
      update({ pending: undefined });
    }
  }

  async function start(existing?: string) {
    const startedHere = exposure.current;
    if (!startedHere || lock.operation || (existing ? uncertain : !canSend)) return;
    if (!connected) {
      update({ connectionBlocked: true, error: undefined });
      return;
    }
    const operation = { kind: "start" as const, navigationVersion: navigationVersion() };
    const stillHere = () => exposure.current === startedHere && navigationVersion() === operation.navigationVersion;
    const title = name.trim();
    const messageText = text.trim();
    let id = existing;

    lock.operation = operation;
    update({ pending: "start", error: undefined });
    Keyboard.dismiss();
    try {
      if (!id) {
        const space = await service.createSpace(title ? { title } : undefined);
        id = space.id;
        update({ created: id });
      }
      if (!stillHere()) return;
      if (model) await service.setSpaceModel(id, model);
      if (!stillHere()) return;
      if (hasMessage) {
        await withFreshOpening(id, stillHere, async ({ spaceId, selection }) => {
          const attachments: Attachment[] = [];
          for (const file of files) {
            if (!stillHere()) return;
            attachments.push(await service.uploadAttachment({ spaceId, name: file.name, mimeType: file.mimeType, data: file.data }));
          }
          if (!stillHere()) return;
          await service.send({ spaceId, selection, text: messageText, attachments });
          update(emptyFreshDraft);
        });
      } else {
        update(emptyFreshDraft);
      }
      if (stillHere()) openCreatedSpace(id, operation.navigationVersion);
    } catch (failure) {
      const code = failure instanceof BottoServiceError ? failure.code : undefined;
      const lostAcknowledgment = code === "uncertain";
      update({
        uncertain: lostAcknowledgment,
        connectionBlocked: code === "disconnected",
        error: code === "disconnected" ? undefined
          : lostAcknowledgment && !id ? "The Space may have been created. Check Spaces before starting another."
          : failure instanceof Error ? failure.message : "Couldn’t start the Space.",
      });
    } finally {
      lock.operation = undefined;
      update({ pending: undefined });
    }
  }

  function recover(id: string) {
    if (!uncertain && files.length === 0) {
      if (text.trim()) setSpaceDraft(workspaceScope, id, text);
      update(emptyFreshDraft);
    }
    openSpace(id);
  }

  const ink = { color: color.ink[tone] };
  const secondary = { color: color.inkSecondary[tone] };
  const inputProps = { editable: canEdit, placeholderTextColor: color.inkTertiary[tone] };
  const canSend = focused && canEdit && !openError && !(needsMain && opening) && (hasMessage || Boolean(name.trim()));
  const sendLabel = pending === "start" ? "Starting space" : hasMessage || !name.trim() ? "Send message" : "Create space";
  return (
    <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={topInset} style={styles.page} testID="t3-fresh-page">
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.greeting}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Open ${botName}’s page`} onPress={onOpenBotPage}>
            {face ? <Image accessible={false} source={face} style={styles.face} /> :
              <SymbolView accessible={false} name="face.smiling.fill" size={80} tintColor={color.action[tone]} />}
          </Pressable>
          <Text accessibilityRole="header" style={[styles.title, ink]}>{greeting(new Date().getHours())}</Text>
          <Text style={[styles.body, secondary]}>What are we getting into?</Text>
        </View>
        {notes.length > 0 && (
          <View style={styles.notes}>
            <Text accessibilityRole="header" style={[styles.caption, secondary]}>While you were away</Text>
            {notes.map((item) => {
              const waiting = needsYou(item);
              const detail = waiting ? "waiting on you" : shortTime(item.updatedAt, new Date());
              return (
                <Pressable
                  key={item.id} accessibilityRole="button" onPress={() => openSpace(item.id)}
                  testID={`t3-away-${item.id}`}
                  style={[styles.note, { backgroundColor: color.surface[tone] }]}
                >
                  <SymbolView accessible={false} name={waiting ? "questionmark.circle.fill" : "circle.fill"}
                    size={waiting ? 22 : 8} tintColor={color.action[tone]} />
                  <View style={styles.noteText}>
                    <Text numberOfLines={2} style={[styles.body, ink]}>
                      {item.preview.split(/\r?\n/u).find((line) => line.trim())?.trim() ||
                        (waiting ? "Botto has a question" : "Something new")}
                    </Text>
                    <Text style={[styles.caption, secondary]}>{[displayTitle(item), detail].filter(Boolean).join(" · ")}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}
      </ScrollView>
      <View style={styles.form}>
        {connectionBlocked && !connected && (
          <Text style={[styles.caption, secondary]}>
            {workspace.connection?.state === "connecting" ? "Connecting… Your message is kept." : "Reconnect to send. Your message is kept."}
          </Text>
        )}
        {(error ?? openError) && (
          <Text accessibilityRole="alert" style={[styles.caption, { color: color.error[tone] }]}>{error ?? openError}</Text>
        )}
        {openError && <RecoveryButton label="Retry opening" onPress={workspace.error ? retryWorkspace : openMain} />}
        {created && pending === undefined && (
          <Text style={[styles.caption, secondary]}>The Space was created. Open it to continue.</Text>
        )}
        {(created || uncertain) && pending === undefined && (
          <View style={styles.controls}>
            {created && <RecoveryButton label="Open Space" onPress={() => recover(created)} />}
            {created && !uncertain && files.length > 0 && (
              <RecoveryButton label="Retry first message" onPress={() => void start(created)} />
            )}
            {Boolean(text.trim()) && <RecoveryButton label="Copy Text" onPress={() => void setStringAsync(text)} />}
            <RecoveryButton label="Start Another Space" onPress={() => update({ created: undefined, uncertain: false, error: undefined })} />
          </View>
        )}
        <TextInput
          {...inputProps}
          accessibilityLabel="Name this space (optional)"
          placeholder="Name this space (optional)"
          testID="t3-space-name"
          style={[styles.name, ink]}
          value={name}
          onChangeText={(value) => update({ name: value })}
          returnKeyType="next"
          onSubmitEditing={() => message.current?.focus()}
        />
        <View style={[styles.composer, { backgroundColor: color.raised[tone], borderColor: color.line[tone] }]}>
          <TextInput
            {...inputProps}
            ref={message}
            testID="t3-fresh-message"
            accessibilityLabel={`Message ${botName}`}
            placeholder={`Message ${botName}`}
            style={[styles.message, ink]}
            value={text}
            onChangeText={(value) => update({ text: value })}
            multiline
          />
          {files.length > 0 && (
            <ScrollView style={styles.attachments} keyboardShouldPersistTaps="handled">
              {files.map((file) => (
                <Pressable
                  key={file.id} accessibilityRole="button" accessibilityLabel={`Remove ${file.name}`}
                  disabled={!canEdit} onPress={() => update({ files: files.filter(({ id }) => id !== file.id) })}
                  style={styles.file}
                >
                  <Text numberOfLines={1} style={[styles.noteText, styles.caption, ink]}>{file.name}</Text>
                  <SymbolView accessible={false} name="xmark.circle" size={18} tintColor={color.inkSecondary[tone]} />
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View style={styles.composerControls}>
            <AttachControls enabled={canEdit} tone={tone} onPick={pick} />
            <View style={styles.model}>
              <Host matchContents>
                <Menu label={model?.label ?? defaultLabel ?? "Model"}
                  modifiers={[frame({ minHeight: 44 }), tint(color.action[tone]), disabled(!canEdit)]}>
                  {models.length ? (
                    <>
                      <Button label="Use bot default" onPress={() => update({ model: undefined })} />
                      {models.map((option) => (
                        <Button key={option.id} label={option.label}
                          systemImage={option.id === model?.id ? "checkmark" : undefined}
                          onPress={() => update({ model: option })} />
                      ))}
                    </>
                  ) : <Button label="No models available" modifiers={[disabled(true)]} />}
                </Menu>
              </Host>
            </View>
            <Pressable
              accessibilityRole="button" accessibilityLabel={sendLabel} accessibilityState={{ busy: pending === "start" }}
              testID="t3-fresh-send" disabled={!canSend} onPress={() => void start()}
              style={[styles.send, { backgroundColor: canSend || pending === "start" ? color.action[tone] : color.surface[tone] }]}
            >
              {pending === "start" ? <ActivityIndicator color={color.onAction[tone]} /> :
                <SymbolView accessible={false} name="arrow.up" size={19} tintColor={canSend ? color.onAction[tone] : color.inkTertiary[tone]} />}
            </Pressable>
          </View>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

let nextFile = 0;

function RecoveryButton({ label, onPress }: { label: string; onPress: () => void }) {
  const tone = useTone();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.recoveryButton}>
      <Text style={[styles.caption, { color: color.action[tone] }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  scroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: space[5], paddingTop: 60, gap: space[6] },
  greeting: { alignItems: "center", gap: space[2] },
  face: { width: faceSize, height: faceSize },
  title: textStyle("largeTitle"),
  body: textStyle("body"),
  caption: textStyle("footnote"),
  notes: { maxWidth: 520, width: "100%", gap: space[2] },
  note: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: space[3], padding: space[3], borderRadius: radius.card },
  noteText: { flex: 1 },
  form: { alignSelf: "center", width: "100%", maxWidth: 780, paddingHorizontal: space[3], paddingBottom: space[2] },
  name: { ...textStyle("callout"), minHeight: 44, paddingHorizontal: space[3] },
  composer: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 26, padding: space[2] },
  message: { ...textStyle("body"), paddingHorizontal: space[2], paddingVertical: space[2], minHeight: 44, maxHeight: 100 },
  controls: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space[2] },
  // As the Space composer's row (SpaceComposer.tsx).
  composerControls: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space[2] },
  model: { flex: 1, alignItems: "flex-start" },
  attachments: { maxHeight: 100 },
  file: { minHeight: 44, paddingHorizontal: space[2], flexDirection: "row", alignItems: "center", gap: space[2] },
  recoveryButton: { minHeight: 44, justifyContent: "center" },
  send: { width: 44, height: 44, borderRadius: 22, justifyContent: "center", alignItems: "center" },
});
