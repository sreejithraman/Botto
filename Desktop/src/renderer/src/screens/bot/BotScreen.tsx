/**
 * The bot's page: its name and look, personality, memory, skills, routines,
 * what it has made, and its default model, in one place (W12, W35). Every
 * edit saves itself.
 *
 * Reached at `/bot`, from the bot's own menu on Main's face (W26-M2).
 */
import { type ReactNode, useCallback, useEffect, useState, useSyncExternalStore } from "react";

import { Button, EmptyState, LoadingState } from "../../../../ui/components/index.ts";
import { type Place, type ScreenRoute, useShell } from "../../../../ui/shell/index.ts";
import { service as rendererService } from "../../service.ts";
import { BotHero } from "./BotHero.tsx";
import { DefaultModel } from "./DefaultModel.tsx";
import { askBeforeLeaving } from "./leave.tsx";
import { MadeByBotto } from "./MadeByBotto.tsx";
import { proseTitle } from "@botto/core/presentation";
import { botProse } from "./proseDrafts.ts";
import { ProseEditor } from "./ProseEditor.tsx";
import { Routines } from "./Routines.tsx";
import { Skills } from "./Skills.tsx";
import "./bot.css";

export const botPlace: Place = { route: "bot", params: {} };

export const botRoute: ScreenRoute = {
  id: "bot",
  path: "/bot",
  kind: "page",
  title: (_params, snapshot) => `${snapshot.bot?.name ?? "Botto"}’s page`,
  render: () => <BotScreen />,
};

// Quitting or closing the window waits for this window's unsaved prose (leave.tsx).
// The drafts follow the host's bot from the start, page open or not.
if (window.botto) void botProse.follow(rendererService);
let botName = "Botto";
window.botto?.onLeaveRequest((reason) => askBeforeLeaving(reason, () => botName));

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function BotScreen(): ReactNode {
  const { service, bot, snapshot, look } = useShell();
  botName = bot?.name ?? "Botto";
  const connected = snapshot.connection.state === "connected";
  const stored = useSyncExternalStore(botProse.subscribe, botProse.current);
  const [failure, setFailure] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const botId = bot?.id;
  // Another bot's drafts never show here; this bot's come with its own read.
  const drafts = stored?.botId === botId ? stored : undefined;

  // Read the brain on opening and on every reconnect. Clean drafts take what the
  // host holds; one being edited keeps the person's text.
  useEffect(() => {
    // Asks for the host's bot again if the first snapshot failed; otherwise the same wait.
    void botProse.follow(service);
    if (!connected || !botId) return;
    let current = true;
    const revisions = botProse.revisions();
    setFailure(undefined);
    service.loadBrain().then(
      (loaded) => {
        if (!current) return;
        botProse.take(service, botId, loaded, revisions);
      },
      (error: unknown) => current && setFailure(message(error)),
    );
    return () => {
      current = false;
    };
  }, [service, connected, botId, attempt]);

  // Leaving the page saves what's waiting, as closing BottoMac's editor does, without
  // holding the person up. The drafts outlive the page, so a save that fails keeps its
  // text and why, shown here on return; Quit, closing the window and Restart ask first.
  useEffect(() => () => void botProse.flush(), []);

  const read = useCallback(
    (part: "soulMarkdown" | "memoryMarkdown") => async () => (await service.loadBrain())[part],
    [service],
  );
  const name = bot?.name ?? "Botto";

  let body: ReactNode;
  if (drafts) {
    body = (
      <>
        <ProseEditor
          title={proseTitle("soul", name)}
          blurb={`How ${name} talks and works, in every Space. ${name} reads this before every reply.`}
          placeholder={`Tell ${name} who to be.`}
          draft={drafts.soul}
          read={read("soulMarkdown")}
        />
        <ProseEditor
          title={proseTitle("memory", name)}
          blurb={`Things ${name} keeps in mind across Spaces. ${name} adds to this as you talk; edit anything here.`}
          placeholder={`Nothing yet. Tell ${name} “remember that…” in any Space.`}
          draft={drafts.memory}
          read={read("memoryMarkdown")}
        />
        <Skills skills={drafts.skills} />
        <Routines connected={connected} />
        <MadeByBotto connected={connected} folder={drafts.workspaceRoot || undefined} />
        <DefaultModel connected={connected} />
      </>
    );
  } else if (failure) {
    body = (
      <EmptyState
        title={`${name}’s page didn’t open`}
        look={look}
        compact
        actions={
          <Button variant="primary" onClick={() => setAttempt((n) => n + 1)} disabled={!connected}>
            Try again
          </Button>
        }
      >
        <p>{failure}</p>
      </EmptyState>
    );
  } else if (connected) {
    body = <LoadingState label={`Opening ${name}’s page…`} />;
  } else {
    body = (
      <EmptyState title={`${name}’s page opens once ${name} is connected`} compact>
        <p>Nothing here changes until then.</p>
      </EmptyState>
    );
  }

  return (
    <div className="bot-page">
      <h1 className="b-visually-hidden">{name}’s page</h1>
      <div className="bot-page__wrap">
        <BotHero connected={connected} />
        <div className="bot-page__main">{body}</div>
      </div>
    </div>
  );
}
