/**
 * File cards: the files a reply delivered (Outputs) or named (References),
 * each one click from its isolated preview, and Save for any file.
 */
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";

import type { Attachment, DownloadedFile } from "../../../contract/model.ts";
import type { BottoService } from "../../../contract/service.ts";
import { cx, LinkButton, MenuButton, useToast } from "../../../ui/components/index.ts";
import { previewFile, saveFile } from "../previews/host.ts";
import { kindLabels, previewKind, sizeLabel } from "./fileKinds.ts";
import { KindGlyph } from "./KindGlyph.tsx";
import type { Provenance } from "./references.ts";

export interface ReplyFile {
  readonly attachment: Attachment;
  readonly provenance: Provenance;
}

type Busy = "opening" | "saving";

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
}

/**
 * Opens and saves the files of one Space's conversation. Every download names
 * that Space, so a click that races a Space switch is refused, never resolved
 * in the other Space. Nothing retries on its own.
 */
export function useFileActions(service: BottoService, spaceId: string | undefined): FileActions {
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
  }, [service, spaceId]);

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

  const download = useCallback(
    (attachment: Attachment) => {
      if (spaceId === undefined) return Promise.reject(new Error("Open this Space again to reach its files."));
      return service.downloadAttachment(attachment, { spaceId });
    },
    [service, spaceId],
  );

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

  return { busy, failure, open, save, openBytes };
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
}

/** One file: click to preview it, or the menu to save it. */
export function FileCard(props: FileCardProps): ReactNode {
  const { file, actions, disabled, feature } = props;
  const { name, path, mimeType } = file.attachment;
  const kind = previewKind(name, mimeType);
  const state = actions.busy.get(path);
  const previewable = kind !== "none";
  const verb = previewable ? "Preview" : "Save";
  return (
    <div className={cx("file-card", feature && "file-card--feature", `file-card--${kind}`)} aria-busy={state !== undefined}>
      <button
        type="button"
        className="file-card__open"
        disabled={disabled}
        onClick={() => actions.open(file.attachment)}
        aria-label={state === "opening" ? `Opening ${name}` : state === "saving" ? `Saving ${name}` : `${verb} ${name}`}
      >
        <span className="file-card__thumb" aria-hidden="true">
          <KindGlyph kind={kind} large />
          <span className="file-card__lines">
            <i />
            <i />
            <i className="file-card__line--short" />
          </span>
        </span>
        <span className="file-card__text">
          <span className="file-card__name">{name}</span>
          <span className="file-card__detail">
            {state === "opening" ? "Opening…" : state === "saving" ? "Saving…" : detail(file)}
          </span>
        </span>
      </button>
      <MenuButton
        className="file-card__menu"
        label={`More for ${name}`}
        icon="more"
        align="end"
        items={[
          ...(previewable ? [{ id: "preview", label: "Preview", disabled: disabled ?? false, onSelect: () => actions.open(file.attachment) }] : []),
          { id: "save", label: "Save…", disabled: disabled ?? false, onSelect: () => actions.save(file.attachment) },
        ]}
      />
    </div>
  );
}

/** A reply's files, as a row of cards, and what went wrong with the last one. */
export function FileCards(props: {
  readonly files: readonly ReplyFile[];
  readonly actions: FileActions;
  readonly disabled?: boolean;
  readonly label?: string;
}): ReactNode {
  const { files, actions, disabled } = props;
  if (files.length === 0) return null;
  return (
    <div className="file-cards">
      <ul className="file-cards__list" aria-label={props.label ?? (files.length === 1 ? "File" : `${files.length} files`)}>
        {files.map((file) => (
          <li key={file.attachment.path}>
            <FileCard file={file} actions={actions} {...(disabled ? { disabled } : {})} />
          </li>
        ))}
      </ul>
      <FileFailure actions={actions} paths={files.map((file) => file.attachment.path)} />
    </div>
  );
}

/** Says why a file didn't open, with the one fix: try again. */
export function FileFailure(props: { readonly actions: FileActions; readonly paths: readonly string[] }): ReactNode {
  const { failure } = props.actions;
  if (!failure || !props.paths.includes(failure.path)) return null;
  return (
    <p className="file-cards__failure" role="alert">
      {failure.name} didn’t {failure.action === "saving" ? "save" : "open"}. {failure.message}{" "}
      <LinkButton onClick={failure.retry}>Try again</LinkButton>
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
