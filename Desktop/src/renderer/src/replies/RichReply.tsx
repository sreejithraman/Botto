/**
 * Rich replies: what fills the conversation's reply-content slot. A reply's
 * Markdown reads as prose, its code as highlighted blocks with Copy, its HTML
 * and SVG fences as pages that open in the isolated preview, and every file it
 * delivers or names as a card. The message's text is never rewritten.
 */
import { type ReactNode, useMemo, useState } from "react";

import type { Message } from "../../../contract/model.ts";
import type { BottoService } from "../../../contract/service.ts";
import { Button, cx } from "../../../ui/components/index.ts";
import { useShell } from "../../../ui/shell/index.ts";
import { fenceFile } from "../previews/host.ts";
import type { ReplyContentProps } from "../slots/ReplyContent.tsx";
import { CodeBlock, languageLabel } from "./CodeBlock.tsx";
import { FileCard, FileCards, FileChip, FileFailure, type FileActions, type ReplyFile, useFileActions } from "./FileCards.tsx";
import { KindGlyph } from "./KindGlyph.tsx";
import { Markdown } from "./Markdown.tsx";
import { referencesIn } from "./references.ts";
import { type ReplyBlock, replyBlocks } from "./replyBlocks.ts";
import "./replies.css";

/** The slot's renderer: rich for assistant replies, plain text for every other role. */
export function RichReplyContent(props: ReplyContentProps): ReactNode {
  const { service, snapshot } = useShell();
  const conversation = snapshot.conversation;
  // ADR 0015: a message whose ID repeats shows, but its actions are withdrawn.
  const repeated = (conversation?.messages.filter((message) => message.id === props.message.id).length ?? 0) > 1;
  return (
    <RichReply
      {...props}
      service={service}
      spaceId={conversation?.spaceId}
      withdrawn={repeated}
      filesSettled={!props.isStreaming && !(conversation?.isWorking ?? false)}
    />
  );
}

export interface RichReplyProps extends ReplyContentProps {
  readonly service: BottoService;
  /** The Space whose conversation shows this reply. Its files download only while it is open. */
  readonly spaceId: string | undefined;
  /** Show files without their actions, as for a message whose ID repeats. */
  readonly withdrawn?: boolean;
  /** Files a reply asks to preview can open: its turn is over. Defaults to not streaming. */
  readonly filesSettled?: boolean;
}

export function RichReply(props: RichReplyProps): ReactNode {
  const { message, isStreaming, service, spaceId, withdrawn = false } = props;
  const actions = useFileActions(service, spaceId);
  const filesSettled = props.filesSettled ?? !isStreaming;
  const blocks = useMemo(() => replyBlocks(message, isStreaming, filesSettled), [message.role, message.text, isStreaming, filesSettled]);
  const files = useMemo(() => replyFiles(message, blocks), [message, blocks]);
  if (message.role !== "assistant") return <p className="reply-text">{message.text}</p>;
  const disabled = withdrawn || spaceId === undefined;
  return (
    <div className={cx("rich-reply", isStreaming && "rich-reply--streaming")}>
      {blocks.map((block) => (
        <Block key={block.id} block={block} files={files} actions={actions} disabled={disabled} />
      ))}
      <FileCards files={files.listed} actions={actions} disabled={disabled} label={files.listed.length === 1 ? "File in this reply" : "Files in this reply"} />
      {withdrawn && (
        <p className="rich-reply__note">Botto got this reply twice, so its files can’t open from here.</p>
      )}
    </div>
  );
}

interface Files {
  /** Every file by path, first naming wins; a delivery outranks a mention. */
  readonly byPath: ReadonlyMap<string, ReplyFile>;
  /** The cards under the reply: everything but files it previews in place. */
  readonly listed: readonly ReplyFile[];
}

function replyFiles(message: Message, blocks: readonly ReplyBlock[]): Files {
  const byPath = new Map<string, ReplyFile>();
  const featured = new Set<string>();
  const add = (file: ReplyFile) => {
    const known = byPath.get(file.attachment.path);
    if (!known) byPath.set(file.attachment.path, file);
    else if (known.provenance === "referenced" && file.provenance === "delivered") byPath.set(file.attachment.path, { ...known, provenance: "delivered" });
  };
  for (const attachment of message.attachments) add({ attachment, provenance: "delivered" });
  for (const block of blocks) {
    if (block.kind === "text") {
      for (const reference of referencesIn(block.source)) add({ attachment: reference.attachment, provenance: reference.provenance });
    } else if (block.kind === "file") {
      add({ attachment: block.file.attachment, provenance: "delivered" });
      featured.add(block.file.attachment.path);
    }
  }
  // Outputs first, then the files it only mentioned, each in reply order.
  const listed = [...byPath.values()].filter((file) => !featured.has(file.attachment.path));
  const delivered = listed.filter((file) => file.provenance === "delivered");
  return { byPath, listed: [...delivered, ...listed.filter((file) => file.provenance === "referenced")] };
}

function Block(props: { readonly block: ReplyBlock; readonly files: Files; readonly actions: FileActions; readonly disabled: boolean }): ReactNode {
  const { block, files, actions, disabled } = props;
  switch (block.kind) {
    case "text":
      return <TextBlock source={block.source} files={files} actions={actions} disabled={disabled} />;
    case "code":
      return <CodeBlock code={block.source} language={block.language} partial={!block.isComplete} />;
    case "preview":
      return block.format === "mermaid" ? (
        <CodeBlock code={block.source} language="mermaid" label="Mermaid diagram" />
      ) : (
        <FencePreview id={`fence:${block.id}`} format={block.format} source={block.source} actions={actions} disabled={disabled} />
      );
    case "file": {
      const file = files.byPath.get(block.file.attachment.path) ?? { attachment: block.file.attachment, provenance: "delivered" as const };
      return (
        <div className="rich-reply__feature">
          <FileCard file={file} actions={actions} feature disabled={disabled || !block.isComplete} />
          {!block.isComplete && <p className="rich-reply__note">It opens once this work finishes.</p>}
          <FileFailure actions={actions} paths={[file.attachment.path]} disabled={disabled || !block.isComplete} />
        </div>
      );
    }
  }
}

function TextBlock(props: { readonly source: string; readonly files: Files; readonly actions: FileActions; readonly disabled: boolean }): ReactNode {
  const { source, files, actions, disabled } = props;
  const references = useMemo(() => referencesIn(source), [source]);
  return (
    <Markdown
      className="rich-reply__prose"
      source={source}
      references={references}
      omitFileOnlyParagraphs
      renderFile={(reference) => {
        const file = files.byPath.get(reference.attachment.path) ?? { attachment: reference.attachment, provenance: reference.provenance };
        return <FileChip file={file} actions={actions} disabled={disabled} />;
      }}
      openLink={(url) => void window.botto.openExternal(url)}
    />
  );
}

/** An HTML or SVG fence: a page to open in the isolated preview, with its source a click away. */
function FencePreview(props: {
  readonly id: string;
  readonly format: "html" | "svg";
  readonly source: string;
  readonly actions: FileActions;
  readonly disabled: boolean;
}): ReactNode {
  const { id, format, source, actions, disabled } = props;
  const [showSource, setShowSource] = useState(false);
  const file = useMemo(() => fenceFile(format, source), [format, source]);
  const title = file.name.replace(/\.(html|svg)$/u, "");
  const busy = actions.busy.get(id) !== undefined;
  return (
    <section className={cx("fence-preview", `fence-preview--${format}`)} aria-label={`${format === "html" ? "Web page" : "Drawing"}: ${title}`}>
      <div className="fence-preview__head">
        <KindGlyph kind={format} large />
        <span className="fence-preview__text">
          <span className="fence-preview__title">{title}</span>
          <span className="fence-preview__detail">
            {format === "html" ? "Web page" : "Drawing"} · opens isolated, with no internet
          </span>
        </span>
        <span className="fence-preview__actions">
          <Button variant="ghost" size="small" aria-expanded={showSource} onClick={() => setShowSource(!showSource)}>
            {showSource ? "Hide source" : "Source"}
          </Button>
          <Button variant="soft" size="small" busy={busy} disabled={disabled} onClick={() => actions.openBytes(id, file.name, file)}>
            Open preview
          </Button>
        </span>
      </div>
      {showSource && <CodeBlock className="fence-preview__source" code={source} language={format} label={languageLabel(format)} />}
      <FileFailure actions={actions} paths={[id]} disabled={disabled} />
    </section>
  );
}
