/**
 * What the bot has made: its first files as cards, See all for the rest, and
 * its folder on this computer (BottoMac's inspector "Made by Botto" and "Files
 * on your Mac"). Each file previews, and shows or opens where it is.
 */
import { type ReactNode, useCallback, useEffect, useId, useRef, useState } from "react";

import type { OutputFile } from "../../../../contract/model.ts";
import { Button, LinkButton, Sheet } from "../../../../ui/components/index.ts";
import { useShell } from "../../../../ui/shell/index.ts";
import { showInFolderLabel, showLocalFile } from "../../previews/host.ts";
import { FileCards, outputAttachment, type ReplyFile, useOutputActions } from "../../replies/index.ts";

/** How many files the section shows before See all. */
const shown = 4;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const cards = (outputs: readonly OutputFile[]): readonly ReplyFile[] =>
  outputs.map((output) => ({ attachment: outputAttachment(output), provenance: "delivered" }));

export function MadeByBotto(props: {
  readonly connected: boolean;
  /** The bot's folder on this computer, from the page's last read of the brain. */
  readonly folder: string | undefined;
}): ReactNode {
  const { connected, folder } = props;
  const { service, botName, bot } = useShell();
  const heading = useId();
  const actions = useOutputActions(service, connected);
  const [outputs, setOutputs] = useState<readonly OutputFile[]>();
  const [failure, setFailure] = useState<string>();
  const [seeingAll, setSeeingAll] = useState(false);

  // Only the latest read shows; one that finishes after the page closes shows nowhere.
  const reads = useRef(0);
  const load = useCallback(async () => {
    const read = ++reads.current;
    setFailure(undefined);
    try {
      const listed = await service.listOutputs();
      if (read === reads.current) setOutputs(listed);
    } catch (error) {
      if (read === reads.current) setFailure(message(error));
    }
  }, [service]);

  const botId = bot?.id;
  useEffect(() => {
    if (connected && botId) void load();
    return () => void (reads.current += 1);
  }, [connected, botId, load]);

  const files = outputs ?? [];
  return (
    <section className="bot-section bot-files" aria-labelledby={heading}>
      <div className="bot-section__head">
        <h2 id={heading} className="bot-section__title">
          Made by {botName}
        </h2>
        {files.length > 0 && (
          <LinkButton onClick={() => setSeeingAll(true)} aria-label={`See all ${files.length} files made by ${botName}`}>
            See all
          </LinkButton>
        )}
      </div>
      {/* What was read last stays in view; a failed refresh says so beneath it. */}
      {files.length > 0 ? (
        <FileCards className="bot-files__strip" files={cards(files.slice(0, shown))} actions={actions} label={`Made by ${botName}`} />
      ) : outputs === undefined ? (
        !failure && <p className="bot-section__quiet">{connected ? "Looking…" : `${botName}’s files show here once ${botName} is connected.`}</p>
      ) : (
        <p className="bot-section__quiet">Things {botName} makes for you show up here.</p>
      )}
      {failure && (
        <div className="bot-section__error" role="alert">
          <p>
            {botName}’s files didn’t load: {failure}
          </p>
          <Button variant="soft" size="small" disabled={!connected} onClick={() => void load()}>
            Try again
          </Button>
        </div>
      )}
      {folder && <BotFolder folder={folder} connected={connected} />}
      <Sheet
        open={seeingAll}
        onClose={() => setSeeingAll(false)}
        title={`Made by ${botName}`}
        subtitle={files.length === 1 ? "1 file" : `${files.length} files`}
        width="wide"
      >
        {seeingAll && <EveryFile files={files} connected={connected} />}
      </Sheet>
    </section>
  );
}

/** Every file, in the See all sheet. Its own actions, so a failure here says so here, once. */
function EveryFile(props: { readonly files: readonly OutputFile[]; readonly connected: boolean }): ReactNode {
  const { service, botName } = useShell();
  const actions = useOutputActions(service, props.connected);
  return <FileCards className="bot-files__all" files={cards(props.files)} actions={actions} label={`Every file made by ${botName}`} />;
}

/** Where the bot keeps its files, and a way to see them in the file browser. */
function BotFolder(props: { readonly folder: string; readonly connected: boolean }): ReactNode {
  const { botName } = useShell();
  const [showing, setShowing] = useState(false);
  const [failure, setFailure] = useState<string>();
  // Feedback from before a reconnect goes once it's back (App/Views/AGENTS.md).
  useEffect(() => {
    if (props.connected) setFailure(undefined);
  }, [props.connected]);
  const show = () => {
    setShowing(true);
    setFailure(undefined);
    showLocalFile({ kind: "botFolder" })
      .catch((error: unknown) => setFailure(message(error)))
      .finally(() => setShowing(false));
  };
  return (
    <div className="bot-folder">
      <div className="bot-folder__text">
        <span className="bot-folder__label">{botName}’s folder</span>
        <code className="bot-folder__path">{props.folder}</code>
      </div>
      <Button variant="soft" size="small" busy={showing} onClick={show} aria-label={`${showInFolderLabel}: ${botName}’s folder`}>
        {showInFolderLabel}
      </Button>
      {failure && (
        <p className="bot-section__error bot-folder__error" role="alert">
          {botName}’s folder didn’t {showInFolderLabel.replace(/^Show/u, "show")}. {failure}
        </p>
      )}
    </div>
  );
}
