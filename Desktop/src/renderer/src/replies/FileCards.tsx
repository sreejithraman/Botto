/**
 * File cards: the files a reply delivered (Outputs) or named (References), a
 * message carried, or the bot made, each one click from its isolated preview.
 * Their menu saves or shares any file, and shows or opens the bot's own
 * outputs where they are on this computer.
 */
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";

import { type LocalFile, type MenuAnchor, opensWithDefaultApp } from "../../../contract/bridge.ts";
import type { Attachment, DownloadedFile, OutputFile } from "@botto/core/contract";
import type { BottoService } from "@botto/core/contract";
import { cx, LinkButton, type MenuEntry, MenuButton, useToast } from "../../../ui/components/index.ts";
import {
  canShare,
  previewFile,
  saveFile,
  shareFile,
  openLocalFile,
  showInFolderLabel,
  showLocalFile,
} from "../previews/host.ts";
import { kindLabels, previewKind, sizeLabel } from "@botto/core/presentation";
import { KindGlyph } from "./KindGlyph.tsx";
import type { Provenance } from "@botto/core/presentation";

export interface ReplyFile {
  readonly attachment: Attachment;
  readonly provenance: Provenance;
}

type Busy = "opening" | "saving" | "sharing" | "showing";

/** Where a set of files comes from: their bytes, and for the bot's own outputs, the file on this computer. */
interface FileSource {
  readonly download: (file: Attachment) => Promise<DownloadedFile>;
  /** The file on this computer, for Show in Finder and Open with Default App. Only the bot's outputs have one. */
  readonly local?: (file: Attachment) => LocalFile;
}

export interface FileActions {
  /** Which file is busy, by path. */
  readonly busy: ReadonlyMap<string, Busy>;
  /** The last failure, said in plain words, with the action that failed. */
  readonly failure:
    | { readonly path: string; readonly name: string; readonly action: Busy; readonly message: string; readonly retry: () => void }
    | undefined;
  /** Previews a file, or saves it when it can't be previewed. */
  readonly open: (attachment: Attachment) => void;
  readonly save: (attachment: Attachment) => void;
  /** Previews bytes the reply itself holds, such as an HTML fence. `key` names its busy and failure state. */
  readonly openBytes: (key: string, title: string, file: DownloadedFile) => void;
  /** Offers the system's share menu for a copy, at `at`. Absent where the system has none. */
  readonly share?: (attachment: Attachment, at?: MenuAnchor) => void;
  /** Only for files on this computer. */
  readonly showInFolder?: (attachment: Attachment) => void;
  /** Only for files on this computer, and only when the person picks it: the default app may run what it opens. */
  readonly openWithDefaultApp?: (attachment: Attachment) => void;
}

/**
 * Opens and saves the files of one Space's conversation. Every download names
 * that Space, so a click that races a Space switch is refused, never resolved
 * in the other Space. Nothing retries on its own.
 */
export function useFileActions(service: BottoService, spaceId: string | undefined): FileActions {
  const source = useMemo<FileSource>(
    () => ({
      download: (attachment) =>
        spaceId === undefined
          ? Promise.reject(new Error("Open this Space again to reach its files."))
          : service.downloadAttachment(attachment, { spaceId }),
    }),
    [service, spaceId],
  );
  return useFileSource(source);
}

/** An output as a file card shows it: its `relativePath` is its path. */
export function outputAttachment(output: OutputFile): Attachment {
  return { name: output.name, path: output.relativePath, mimeType: output.mimeType };
}

/**
 * Opens, saves and shows the bot's outputs, which live in its folder on this
 * computer. A failure from before a reconnect goes once `connected` is back.
 */
export function useOutputActions(service: BottoService, connected: boolean): FileActions {
  const source = useMemo<FileSource>(
    () => ({
      download: (file) => service.downloadOutput(file.path),
      local: (file) => ({ kind: "output", relativePath: file.path }),
    }),
    [service],
  );
  const actions = useFileSource(source);
  const { clearFailure } = actions;
  useEffect(() => {
    if (connected) clearFailure();
  }, [connected, clearFailure]);
  return actions;
}

/** The actions for files from one source. A new source retires what the last one had under way. */
function useFileSource(source: FileSource): FileActions & { readonly clearFailure: () => void } {
  const toast = useToast();
  const [busy, setBusy] = useState<ReadonlyMap<string, Busy>>(new Map());
  const [failure, setFailure] = useState<FileActions["failure"]>();
  const running = useRef(new Set<string>());
  // Leaving the Space (or the window) retires what was under way: a download that
  // finishes later opens nothing, saves nothing and reports nothing.
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    setFailure(undefined);
    return () => {
      if (generation.current === current) generation.current += 1;
    };
  }, [source]);

  const run = useCallback(
    (key: string, name: string, kind: Busy, work: (live: () => boolean) => Promise<void>, retry: () => void) => {
      if (running.current.has(key)) return;
      running.current.add(key);
      const started = generation.current;
      const live = () => generation.current === started;
      setBusy((current) => new Map(current).set(key, kind));
      setFailure((current) => (current?.path === key ? undefined : current));
      work(live)
        .catch((error: unknown) => {
          if (!live()) return;
          const message = error instanceof Error && error.message ? error.message : "Something went wrong.";
          setFailure({ path: key, name, action: kind, message, retry });
        })
        .finally(() => {
          running.current.delete(key);
          setBusy((current) => {
            const next = new Map(current);
            next.delete(key);
            return next;
          });
        });
    },
    [],
  );

  const clearFailure = useCallback(() => setFailure(undefined), []);

  const { download, local } = source;

  const save = useCallback(
    (attachment: Attachment) => {
      const retry = () => save(attachment);
      run(attachment.path, attachment.name, "saving", async (live) => {
        const file = await download(attachment);
        if (live() && (await saveFile(file))) toast.show({ text: `Saved ${attachment.name}` });
      }, retry);
    },
    [download, run, toast],
  );

  const open = useCallback(
    (attachment: Attachment) => {
      if (previewKind(attachment.name, attachment.mimeType) === "none") {
        save(attachment);
        return;
      }
      const retry = () => open(attachment);
      run(attachment.path, attachment.name, "opening", async (live) => {
        const file = await download(attachment);
        if (live()) await previewFile(attachment.name, file);
      }, retry);
    },
    [download, run, save],
  );

  const openBytes = useCallback(
    (key: string, title: string, file: DownloadedFile) => {
      const retry = () => openBytes(key, title, file);
      run(key, title, "opening", () => previewFile(title, file), retry);
    },
    [run],
  );

  const share = useCallback(
    (attachment: Attachment, at?: MenuAnchor) => {
      const retry = () => share(attachment, at);
      run(attachment.path, attachment.name, "sharing", async (live) => {
        const file = await download(attachment);
        if (live()) await shareFile(file, at);
      }, retry);
    },
    [download, run],
  );

  const showInFolder = useCallback(
    (attachment: Attachment) => {
      if (!local) return;
      const retry = () => showInFolder(attachment);
      run(attachment.path, attachment.name, "showing", () => showLocalFile(local(attachment)), retry);
    },
    [local, run],
  );

  const openWithDefaultApp = useCallback(
    (attachment: Attachment) => {
      if (!local) return;
      const retry = () => openWithDefaultApp(attachment);
      run(attachment.path, attachment.name, "opening", () => openLocalFile(local(attachment)), retry);
    },
    [local, run],
  );

  return {
    busy,
    failure,
    open,
    save,
    openBytes,
    ...(canShare ? { share } : {}),
    ...(local ? { showInFolder, openWithDefaultApp } : {}),
    clearFailure,
  };
}

function detail(file: ReplyFile): string {
  const kind = kindLabels[previewKind(file.attachment.name, file.attachment.mimeType)];
  const size = sizeLabel(file.attachment.byteCount);
  return size ? `${kind} · ${size}` : kind;
}

export interface FileCardProps {
  readonly file: ReplyFile;
  readonly actions: FileActions;
  /** Actions are withdrawn: the card shows, but nothing opens or saves. */
  readonly disabled?: boolean;
  /** A larger card, for a file the reply asked to preview. */
  readonly feature?: boolean;
  /** A one-line card, for a file a message carries. */
  readonly compact?: boolean;
}

/** What a card says while busy, and what didn't happen when it fails. */
const busyWords: Readonly<Record<Busy, { readonly label: string; readonly detail: string; readonly verb: string }>> = {
  opening: { label: "Opening", detail: "Opening…", verb: "open" },
  saving: { label: "Saving", detail: "Saving…", verb: "save" },
  sharing: { label: "Sharing", detail: "Getting it ready to share…", verb: "share" },
  showing: { label: "Finding", detail: "Finding it…", verb: showInFolderLabel.replace(/^Show/u, "show") },
};

/** One file: click to preview it, or the menu for everything else. */
export function FileCard(props: FileCardProps): ReactNode {
  const { file, actions, disabled = false, feature, compact } = props;
  const { attachment } = file;
  const { name, path, mimeType } = attachment;
  const kind = previewKind(name, mimeType);
  const state = actions.busy.get(path);
  const previewable = kind !== "none";
  const verb = previewable ? "Preview" : "Save";
  const card = useRef<HTMLDivElement>(null);
  // The share menu opens under the card's menu button, wherever the pointer is.
  const anchor = (): MenuAnchor | undefined => {
    const rect = card.current?.querySelector(".file-card__menu")?.getBoundingClientRect();
    return rect ? { x: rect.left, y: rect.bottom + 4 } : undefined;
  };
  const items: MenuEntry[] = [
    ...(previewable ? [{ id: "preview", label: "Preview", disabled, onSelect: () => actions.open(attachment) }] : []),
    ...(actions.openWithDefaultApp && opensWithDefaultApp(name)
      ? [{ id: "open", label: "Open with Default App", disabled, onSelect: () => actions.openWithDefaultApp?.(attachment) }]
      : []),
    ...(actions.showInFolder ? [{ id: "show", label: showInFolderLabel, disabled, onSelect: () => actions.showInFolder?.(attachment) }] : []),
    // A line between what shows the file and what sends it on.
    ...(previewable || actions.showInFolder ? ["separator" as const] : []),
    ...(actions.share ? [{ id: "share", label: "Share…", disabled, onSelect: () => actions.share?.(attachment, anchor()) }] : []),
    { id: "save", label: "Save…", disabled, onSelect: () => actions.save(attachment) },
  ];
  return (
    <div
      ref={card}
      className={cx("file-card", feature && "file-card--feature", compact && "file-card--compact", `file-card--${kind}`)}
      aria-busy={state !== undefined}
    >
      <button
        type="button"
        className="file-card__open"
        disabled={disabled}
        onClick={() => actions.open(attachment)}
        aria-label={state ? `${busyWords[state].label} ${name}` : `${verb} ${name}`}
      >
        <span className="file-card__thumb" aria-hidden="true">
          <KindGlyph kind={kind} large={!compact} />
          {!compact && (
            <span className="file-card__lines">
              <i />
              <i />
              <i className="file-card__line--short" />
            </span>
          )}
        </span>
        <span className="file-card__text">
          <span className="file-card__name">{name}</span>
          <span className="file-card__detail">{state ? busyWords[state].detail : detail(file)}</span>
        </span>
      </button>
      <MenuButton className="file-card__menu" label={`More for ${name}`} icon="more" align="end" items={items} />
    </div>
  );
}

/** A reply's files, as a row of cards, and what went wrong with the last one. */
export function FileCards(props: {
  readonly files: readonly ReplyFile[];
  readonly actions: FileActions;
  readonly disabled?: boolean;
  readonly label?: string;
  /** One-line cards, as a message carries them. */
  readonly compact?: boolean;
  readonly className?: string;
}): ReactNode {
  const { files, actions, disabled, compact } = props;
  if (files.length === 0) return null;
  return (
    <div className={cx("file-cards", compact && "file-cards--compact", props.className)}>
      <ul className="file-cards__list" aria-label={props.label ?? (files.length === 1 ? "File" : `${files.length} files`)}>
        {files.map((file, index) => (
          // A message may carry two files of one name; each keeps its own card.
          <li key={`${file.attachment.path}#${index}`}>
            <FileCard file={file} actions={actions} {...(disabled ? { disabled } : {})} {...(compact ? { compact } : {})} />
          </li>
        ))}
      </ul>
      <FileFailure actions={actions} paths={files.map((file) => file.attachment.path)} {...(disabled ? { disabled } : {})} />
    </div>
  );
}

/** Says why a file didn't open, with the one fix: try again, unless the file's actions are withdrawn. */
export function FileFailure(props: { readonly actions: FileActions; readonly paths: readonly string[]; readonly disabled?: boolean }): ReactNode {
  const { failure } = props.actions;
  if (!failure || !props.paths.includes(failure.path)) return null;
  return (
    <p className="file-cards__failure" role="alert">
      {failure.name} didn’t {busyWords[failure.action].verb}. {failure.message}
      {!props.disabled && (
        <>
          {" "}
          <LinkButton onClick={failure.retry}>Try again</LinkButton>
        </>
      )}
    </p>
  );
}

/** A file named in a sentence: its name, as a link to its preview. */
export function FileChip(props: { readonly file: ReplyFile; readonly actions: FileActions; readonly disabled?: boolean }): ReactNode {
  const { attachment } = props.file;
  const kind = previewKind(attachment.name, attachment.mimeType);
  return (
    <button
      type="button"
      className="file-chip"
      disabled={props.disabled}
      onClick={() => props.actions.open(attachment)}
      aria-label={`${kind === "none" ? "Save" : "Preview"} ${attachment.name}`}
    >
      <KindGlyph kind={kind} />
      {attachment.name}
    </button>
  );
}
