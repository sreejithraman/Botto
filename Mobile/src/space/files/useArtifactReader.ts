import { attachmentLimits, type Attachment, type Message } from "@botto/core/contract";
import {
  artifactTextPreview, artifactTextPreviewBytes, decodeArtifactText, isTextPreview, previewKind,
  safeArtifactFilename, type TextPreviewKind,
} from "@botto/core/presentation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import BottoFiles from "../../../modules/botto-files";
import { artifactCaptures } from "./artifactCaptures";
import { captureKey, currentFileOrigin, type ArtifactSource } from "./artifactSource";

export type PreparedArtifact = {
  readonly name: string;
  readonly uri: string;
} & (
  | {
    readonly kind: "text";
    readonly textKind: TextPreviewKind;
    readonly mimeType: string;
    readonly decoded?: ArtifactPreviewText;
  }
  | { readonly kind: "image" | "pdf" | "quickLook" | "empty" | "unsupported" }
);

export type ArtifactPreviewText = ReturnType<typeof decodeArtifactText> | ReturnType<typeof artifactTextPreview>;

interface ReadRequest {
  readonly index: number;
  readonly force: boolean;
}

interface ReadStatus {
  readonly request: ReadRequest;
  readonly loading: boolean;
  readonly error?: string;
}

const reconnect = "Reconnect to open this file, then try again.";
const changed = "This message changed. Reopen the file from its Space.";

function release(file: PreparedArtifact) {
  void BottoFiles.release(file.uri).catch(() => {});
}

/** Keeps the selected file and its immediate neighbors staged for the native readers. */
export function useArtifactReader(
  source: ArtifactSource, producer: Message, transient: boolean, files: readonly Attachment[], request: ReadRequest,
  holding: (uri: string) => boolean,
) {
  const { index, force } = request;
  const latest = useRef(source);
  const local = useRef(new Map<number, PreparedArtifact>());
  const [prepared, setPrepared] = useState<ReadonlyMap<number, PreparedArtifact>>(new Map());
  const [status, setStatus] = useState<ReadStatus>();
  const pending = useRef<{ cancelIfRetired: () => void }>(undefined);

  useLayoutEffect(() => {
    latest.current = source;
    pending.current?.cancelIfRetired();
  }, [source]);

  useEffect(() => {
    const held = local.current;
    return () => {
      for (const file of held.values()) if (!holding(file.uri)) release(file);
      held.clear();
    };
  }, [holding]);

  useEffect(() => {
    const controller = new AbortController();
    const owner = latest.current;
    const retained = artifactCaptures.retention(owner.scope);
    const current = () => !controller.signal.aborted && retained();
    const origin = currentFileOrigin(owner, producer);
    const originIsCurrent = () => origin && currentFileOrigin(latest.current, producer)?.selection === origin.selection;
    let readingRemotely = false;
    let loadingCurrent = true;

    function cancel(message: string) {
      if (!current()) return;
      controller.abort();
      if (loadingCurrent) setStatus({ request, loading: false, error: message });
    }

    function publish(page: number, next: PreparedArtifact) {
      const visible = local.current;
      const previous = visible.get(page);
      visible.set(page, next);
      setPrepared(new Map(visible));
      if (previous) release(previous);
    }

    async function loadPage(page: number, overwrite = false) {
      const file = files[page]!;
      let staged: string | undefined;
      try {
        const key = await captureKey(owner, producer, file.path, transient).catch(() => undefined);
        const saved = !overwrite && key ? await artifactCaptures.load(key).catch(() => undefined) : undefined;
        if (!current()) return;
        if (!saved) {
          if (!originIsCurrent()) throw new Error(latest.current.conversation ? changed : reconnect);
          if (AppState.currentState === "background") throw new Error("Try again when Botto is open.");
          if (file.byteCount !== undefined && file.byteCount > attachmentLimits.fileBytes) {
            throw new Error("Files can be up to 25 MiB.");
          }
        }
        readingRemotely = !saved;
        const options = { spaceId: owner.spaceId, origin, signal: controller.signal };
        const result = saved ?? await owner.service.downloadAttachment(file, options);
        if (!current()) return;
        if (!saved && !originIsCurrent()) {
          throw new Error(latest.current.conversation ? changed : reconnect);
        }
        if (result.data.byteLength > attachmentLimits.fileBytes) throw new Error("Files can be up to 25 MiB.");

        const name = safeArtifactFilename(result.name || file.name);
        staged = await BottoFiles.stage(name, result.data);
        if (!current()) return;
        const identity = { name, uri: staged };
        const type = previewKind(name, result.mimeType);
        let prepared: PreparedArtifact;
        if (result.data.byteLength === 0) {
          prepared = { ...identity, kind: "empty" };
        } else if (isTextPreview(type)) {
          // Small neighboring files can be ready before the user's swipe.
          // Large text stays on disk until selected.
          let decoded: ArtifactPreviewText | undefined;
          if (result.data.byteLength <= artifactTextPreviewBytes) {
            decoded = type === "markdown"
              ? decodeArtifactText(result.data, result.mimeType)
              : artifactTextPreview(result.data, result.mimeType, type);
          }
          prepared = { ...identity, kind: "text", textKind: type, mimeType: result.mimeType, decoded };
        } else if (type === "image" &&
          result.mimeType.split(";", 1)[0]?.trim().toLowerCase() !== "image/gif" && !/\.gif$/i.test(name)) {
          prepared = { ...identity, kind: "image" };
        } else {
          const available = await BottoFiles.canPreview(staged);
          prepared = { ...identity, kind: available ? (type === "pdf" ? "pdf" : "quickLook") : "unsupported" };
        }
        if (!current()) return;
        if (!saved && key) await artifactCaptures.save(key, result, current).catch(() => {});
        if (!current()) return;
        publish(page, prepared);
        staged = undefined;
      } finally {
        readingRemotely = false;
        if (staged) void BottoFiles.release(staged).catch(() => {});
      }
    }

    const visible = local.current;
    for (const [page, value] of visible) {
      if (Math.abs(page - index) > 1) {
        visible.delete(page);
        release(value);
      }
    }
    setPrepared(new Map(visible));
    const hasCurrent = visible.has(index) && !force;
    setStatus({ request, loading: !hasCurrent });

    async function load() {
      try {
        if (!hasCurrent) await loadPage(index, force);
        if (!current()) return;
        setStatus({ request, loading: false });
      } catch (error) {
        if (!current()) return;
        setStatus({ request, loading: false, error: error instanceof Error ? error.message : "Couldn’t open this file." });
      }
      loadingCurrent = false;
      // Load the two pages the user can reach next in the same pager, one read at a time.
      for (const page of [index + 1, index - 1]) {
        if (!current()) return;
        if (files[page] && !visible.has(page)) await loadPage(page).catch(() => {});
      }
    }

    const ticket = {
      cancelIfRetired: () => {
        if (readingRemotely && !originIsCurrent()) {
          cancel(latest.current.conversation ? changed : reconnect);
        }
      },
    };
    pending.current = ticket;
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "background" && readingRemotely) cancel("The download stopped. Try again to open this file.");
    });
    void load().finally(() => {
      if (pending.current === ticket) pending.current = undefined;
      appState.remove();
    });
    return () => {
      controller.abort();
      if (pending.current === ticket) pending.current = undefined;
      appState.remove();
    };
  }, [files, force, index, producer, request, transient]);

  return {
    prepared,
    active: prepared.get(index),
    loading: status?.request !== request || status.loading,
    error: status?.request === request ? status.error : undefined,
  };
}
