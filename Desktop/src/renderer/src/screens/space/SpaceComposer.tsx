/**
 * The Space's composer and everything a send does: the draft kept per Space,
 * files dropped or picked and uploaded before sending, the Space's model, stop,
 * and the outcome of a send. A failed send keeps the draft. A send whose
 * acknowledgment is lost becomes an unconfirmed message (ADR 0005); checking
 * reads what the host holds, and only the person sends it again.
 */
import { type DragEvent, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";

import type { Attachment, Conversation, ModelOption, Space } from "@botto/core/contract";
import { ComposerFrame, IconButton, MenuButton } from "../../../../ui/components/index.ts";
import { cx } from "../../../../ui/components/cx.ts";
import { Icon } from "../../../../ui/icons.tsx";
import { useShell } from "../../../../ui/shell/index.ts";
import { useWindowProviders } from "../providers/useProviders.tsx";
import { currentModel, hasArrived, restoredDraft, type Unconfirmed, unconfirmedSend } from "@botto/core/presentation";
import { kept } from "./composerDrafts.ts";

/** A file on its way into the next message. */
interface PendingFile {
  readonly key: number;
  readonly name: string;
  readonly state: "uploading" | "ready" | "failed";
  readonly attachment?: Attachment;
  readonly problem?: string;
  /** The opening it was uploaded in. The host keeps an upload only while that opening lasts. */
  readonly selection?: string;
}

/** Why the composer can't do what was asked, beside the send button. */
type Note =
  | { readonly kind: "offline" }
  /** Connected, but the Space hasn't opened again yet. */
  | { readonly kind: "opening" }
  | { readonly kind: "problem"; readonly text: string } | { readonly kind: "info"; readonly text: string };

export type Composer = ReturnType<typeof useComposer>;

let nextFileKey = 1;

const codeOf = (error: unknown): string | undefined => (error as { code?: string } | null)?.code;
const messageOf = (error: unknown): string => {
  const text = error instanceof Error ? error.message : String(error);
  return /[.!?]$/.test(text) ? text : `${text}.`;
};

/**
 * `live` is false while the Space shows its last-seen conversation: offline,
 * or until it opens again. Nothing is sent from a conversation that isn't live.
 * `takesDrops` is false while the room takes no files: archived, or held.
 */
export function useComposer(space: Space, conversation: Conversation, live: boolean, takesDrops: boolean) {
  const { service, snapshot, bot, botName } = useShell();
  // A provider that just started working brings its models.
  const { becameReady, canReadModels } = useWindowProviders();
  const spaceId = space.id;
  const connected = snapshot.connection.state === "connected";
  const draft = useSyncExternalStore(kept.subscribe, () => kept.draft(spaceId));
  const unconfirmed = useSyncExternalStore(kept.subscribe, () => kept.unconfirmed(spaceId));
  const [uploads, setFiles] = useState<readonly PendingFile[]>([]);
  const [sending, setSending] = useState(false);
  const [stopping, setStopping] = useState(false);
  const [note, setNote] = useState<Note>();
  const [checking, setChecking] = useState(false);
  const [checkProblem, setCheckProblem] = useState<string>();
  const [announcement, setAnnouncement] = useState("");
  const [dropping, setDropping] = useState(false);
  // A room that stops following along, or stops taking drops (archived or held), mid-drag gets no leave or drop;
  // don't leave it looking ready.
  useEffect(() => {
    if (!live || !takesDrops) setDropping(false);
  }, [live, takesDrops]);
  const [models, setModels] = useState<readonly ModelOption[]>([]);
  const field = useRef<HTMLTextAreaElement>(null);
  const inFlight = useRef(false);

  // Both live in the store, so a send that settles after this room has gone reaches the one showing the Space.
  const setDraft = (update: string | ((current: string) => string)) =>
    kept.setDraft(spaceId, typeof update === "function" ? update(kept.draft(spaceId)) : update);
  const setUnconfirmed = (value: Unconfirmed | undefined) => kept.setUnconfirmed(spaceId, value);

  /** Why nothing can be sent right now: offline, or the Space is opening again. */
  const notLive = (): Note => (connected ? { kind: "opening" } : { kind: "offline" });
  // Guidance about the connection clears once the Space is live again; a later drop needs a new attempt.
  useEffect(() => {
    if (connected && live) setNote((current) => (current?.kind === "offline" || current?.kind === "opening" ? undefined : current));
  }, [connected, live]);

  // The host showing the message settles an unconfirmed send without sending anything.
  useEffect(() => {
    if (live && unconfirmed && hasArrived(unconfirmed, conversation)) {
      // The notice goes; keep keyboard focus in the room.
      if (document.activeElement?.closest(".room__notice")) field.current?.focus();
      setUnconfirmed(undefined);
      setCheckProblem(undefined);
      setAnnouncement(`${botName} got your message.`);
    }
  }, [conversation, unconfirmed, live]);

  useEffect(() => {
    if (!canReadModels) return;
    let current = true;
    service.listModels().then(
      (list) => current && setModels(list),
      () => current && setModels([]),
    );
    return () => {
      current = false;
    };
  }, [canReadModels, service, becameReady]);

  // An upload from an earlier opening of the Space (after a reconnect or a check) has to be attached again.
  const files = uploads.map((file): PendingFile =>
    file.state === "ready" && file.selection !== conversation.selection
      ? { ...file, state: "failed", problem: "Attach it again: the Space opened again since." }
      : file,
  );
  const uploading = files.some((file) => file.state === "uploading");
  const ready = files.flatMap((file) => (file.state === "ready" && file.attachment ? [file.attachment] : []));

  /**
   * Sends once. `failed` runs when it certainly didn't go, for a message that
   * isn't the draft (Send again) to come back to the composer.
   */
  const send = async (text: string, attachments: readonly Attachment[], failed?: () => void) => {
    // A ref, so two presses before the next render still send once.
    if (inFlight.current) return;
    if (!connected || !live) {
      failed?.();
      return setNote(notLive());
    }
    // The opening this message was written in; the host refuses it once the Space opens again (W3-F11).
    const before = conversation;
    inFlight.current = true;
    setSending(true);
    setNote(undefined);
    setAnnouncement("");
    const clearSent = () => {
      setDraft((current) => (current === text ? "" : current));
      setFiles((current) => current.filter((file) => !file.attachment || !attachments.includes(file.attachment)));
    };
    try {
      await service.send({ spaceId, selection: before.selection, text: text.trim(), attachments });
      clearSent();
    } catch (error) {
      if (codeOf(error) === "uncertain") {
        clearSent();
        setCheckProblem(undefined);
        setUnconfirmed(unconfirmedSend(text, attachments, before));
      } else {
        failed?.();
        setNote(
          codeOf(error) === "disconnected"
            ? { kind: "offline" }
            : { kind: "problem", text: `That didn’t send. ${messageOf(error)} Your message is still here.` },
        );
      }
    } finally {
      inFlight.current = false;
      setSending(false);
    }
  };

  const submit = () => {
    if (unconfirmed) {
      return setNote({ kind: "problem", text: `First check the message ${botName} may not have received, or send it again.` });
    }
    if (uploading) return setNote({ kind: "info", text: "Your files are still attaching. Send once they’re ready." });
    if (files.some((file) => file.state === "failed")) {
      return setNote({ kind: "problem", text: "Remove the files that didn’t attach, or attach them again, then send." });
    }
    void send(draft, ready);
  };

  /** Reads the Space as the host holds it now, to see whether the unconfirmed message arrived. */
  const check = () => {
    const pending = unconfirmed;
    if (!pending || checking) return;
    setChecking(true);
    setCheckProblem(undefined);
    service
      .selectSpace(spaceId)
      .then((fresh) => {
        setUnconfirmed(undefined);
        field.current?.focus();
        if (fresh && hasArrived(pending, fresh)) {
          setAnnouncement(`${botName} got your message. Nothing was sent twice.`);
          return;
        }
        // Checking opened the Space again, so the lost message's uploads are gone with the old opening.
        setDraft((current) => restoredDraft(pending, current));
        setNote({ kind: "info", text: `${botName} didn’t get that message. It’s back here for you to send.${attachAgain(pending.attachments)}` });
      })
      .catch((error: unknown) =>
        setCheckProblem(
          codeOf(error) === "disconnected"
            ? `${botName} can check once it’s connected again.`
            : `That check didn’t finish. ${messageOf(error)}`,
        ),
      )
      .finally(() => setChecking(false));
  };

  /** The person chose to send the unconfirmed message again, knowing it may arrive twice. Only that message goes. */
  const sendAgain = () => {
    const pending = unconfirmed;
    if (!pending || checking || inFlight.current) return;
    // Offline it stays unconfirmed, so it can still be checked once the connection is back.
    if (!connected || !live) return setNote(notLive());
    setUnconfirmed(undefined);
    setCheckProblem(undefined);
    field.current?.focus();
    const backToDraft = () => setDraft((current) => restoredDraft(pending, current));
    // Its uploads belong to the opening it was sent in; once the Space has opened again, they need attaching again.
    if (pending.attachments.length > 0 && pending.selection !== conversation.selection) {
      backToDraft();
      return setNote({ kind: "info", text: `Your message is back here.${attachAgain(pending.attachments)}` });
    }
    void send(pending.text, pending.attachments, backToDraft);
  };

  const stop = () => {
    if (stopping) return;
    if (!connected || !live) return setNote(notLive());
    setStopping(true);
    setNote(undefined);
    service
      .stop(spaceId, conversation.selection)
      .catch((error: unknown) =>
        setNote(
          codeOf(error) === "disconnected"
            ? { kind: "offline" }
            : codeOf(error) === "uncertain"
              ? { kind: "problem", text: `${botName} may have stopped already. Watch the conversation before stopping again.` }
              : { kind: "problem", text: `That didn’t stop. ${messageOf(error)}` },
        ),
      )
      .finally(() => setStopping(false));
  };

  const attach = (list: readonly File[]) => {
    for (const file of list) {
      const key = nextFileKey++;
      const update = (fields: Partial<PendingFile>) =>
        setFiles((current) => current.map((candidate) => (candidate.key === key ? { ...candidate, ...fields } : candidate)));
      setFiles((current) => [...current, { key, name: file.name, state: "uploading", selection: conversation.selection }]);
      void file
        .arrayBuffer()
        .then((buffer) =>
          service.uploadAttachment({
            spaceId,
            name: file.name,
            mimeType: file.type || "application/octet-stream",
            data: new Uint8Array(buffer),
          }),
        )
        .then(
          (attachment) => update({ state: "ready", attachment }),
          (error: unknown) =>
            update({
              state: "failed",
              problem: codeOf(error) === "disconnected" ? `Not attached: ${botName} isn’t connected.` : `Not attached. ${messageOf(error)}`,
            }),
        );
    }
    setNote(undefined);
  };

  const hasFiles = (event: DragEvent) => event.dataTransfer.types.includes("Files");
  const drag = {
    enter: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDropping(true);
    },
    over: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "copy";
      setDropping(true);
    },
    leave: (event: DragEvent) => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropping(false);
    },
    drop: (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setDropping(false);
      attach([...event.dataTransfer.files]);
    },
  };

  const chooseModel = (option: ModelOption) => {
    setNote(undefined);
    service
      .setSpaceModel(spaceId, option)
      .then(() => setAnnouncement(`${spaceNameFor(space, botName)} now uses ${option.label}.`))
      .catch((error: unknown) =>
        setNote(codeOf(error) === "disconnected" ? { kind: "offline" } : { kind: "problem", text: `The model didn’t change. ${messageOf(error)}` }),
      );
  };

  return {
    space,
    conversation,
    connected,
    draft,
    setDraft,
    files,
    removeFile: (key: number) => setFiles((current) => current.filter((file) => file.key !== key)),
    attach,
    drag,
    dropping,
    sending,
    stopping,
    note,
    submit,
    stop,
    unconfirmed,
    checking,
    checkProblem,
    check,
    sendAgain,
    announcement,
    models,
    model: currentModel(models, space.model, bot?.defaultModel),
    chooseModel,
    field,
    botName,
    connection: snapshot.connection.state,
  };
}

function attachAgain(attachments: readonly Attachment[]): string {
  if (attachments.length === 0) return "";
  const names = attachments.map((attachment) => attachment.name);
  const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
  return ` Attach ${list} again before sending.`;
}

function spaceNameFor(space: Space, botName: string): string {
  return space.isMain ? `${botName}’s Main Space` : "This Space";
}

export function SpaceComposer(props: { readonly composer: Composer; readonly onSent: () => void }): ReactNode {
  const { composer, onSent } = props;
  const { botName, note, files, conversation } = composer;
  const picker = useRef<HTMLInputElement>(null);
  const working = conversation.isWorking;

  const quiet = note?.kind === "info" || note?.kind === "opening";
  const noteText =
    // A held send is described by the connection as it is now: offline, reconnecting, or opening again.
    (note?.kind === "offline" || note?.kind === "opening") && composer.connection !== "connected"
      ? composer.connection === "connecting"
        ? "Reconnecting…"
        : `Not connected to ${botName}. Your message is kept.`
      : note?.kind === "opening" || note?.kind === "offline"
        ? "This Space is opening again. Your message is kept."
        : note?.text;

  return (
    <>
      <ComposerFrame
        className="room__composer"
        size="pill"
        value={composer.draft}
        onChange={composer.setDraft}
        onSubmit={() => {
          composer.submit();
          onSent();
        }}
        label={`Message ${botName}`}
        fieldRef={composer.field}
        hasAttachments={files.length > 0}
        sending={composer.sending}
        dropping={composer.dropping}
        {...(working ? { onStop: composer.stop } : {})}
        note={
          noteText && (
            <span className={cx(quiet && "room__note--info")} role={quiet ? "status" : "alert"}>
              {noteText}
            </span>
          )
        }
        top={
          files.length > 0 && (
            <ul className="room__attaching" aria-label="Files to send">
              {files.map((file) => (
                <li key={file.key} className={cx("room__chip", `room__chip--${file.state}`)}>
                  <Icon name={file.state === "failed" ? "alert" : "file"} size={13} />
                  <span className="room__chip-name">{file.name}</span>
                  {file.state === "uploading" && <span className="room__chip-state">Attaching…</span>}
                  {file.problem && <span className="room__chip-state">{file.problem}</span>}
                  <IconButton icon="close" size="small" label={`Remove ${file.name}`} onClick={() => composer.removeFile(file.key)} />
                </li>
              ))}
            </ul>
          )
        }
        leading={
          <>
            <IconButton icon="plus" label="Attach files" title="Attach files, or drop them on the conversation" onClick={() => picker.current?.click()} />
            <input
              ref={picker}
              type="file"
              multiple
              hidden
              aria-hidden="true"
              tabIndex={-1}
              onChange={(event) => {
                composer.attach([...(event.target.files ?? [])]);
                event.target.value = "";
              }}
            />
          </>
        }
        trailing={
          composer.models.length > 0 && (
            <MenuButton
              className="room__model"
              label="Model for this Space"
              upward
              align="end"
              text={
                <>
                  <span className="b-visually-hidden">Model: </span>
                  {composer.model.label}
                </>
              }
              items={composer.models.map((option) => ({
                id: option.id,
                label: option.label,
                checked: option.id === composer.model.option?.id,
                disabled: !composer.connected,
                onSelect: () => composer.chooseModel(option),
              }))}
            />
          )
        }
      />
      <p className="b-visually-hidden" role="status">
        {composer.announcement}
      </p>
    </>
  );
}
